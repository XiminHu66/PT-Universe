import {blankWindow, colors, id, isFullArea, presets} from './model.mjs';
import {api, button, byId, element, status} from './ui.mjs';

const palette = {
  grey: '灰色', blue: '蓝色', red: '红色', yellow: '黄色', green: '绿色',
  pink: '粉色', purple: '紫色', cyan: '青色', orange: '橙色',
};

let state;
let draft;
let dirty = false;
let working = false;
let captureWindowId;
const percent = value => String(Number((value * 100).toFixed(2)));
const label = (text, control) => element('label', {className: 'stack'}, [text, control]);
const option = (value, text) => element('option', {value, text});
const displayName = monitor => (monitor.isPrimary ? '主屏' : '副屏') + ' · ' + monitor.name;

function select(items, value, update) {
  const node = element('select', {}, items.map(([key, text]) => option(key, text)));
  node.value = value;
  node.onchange = () => update(node.value);
  return node;
}

function textInput(value, update, props = {}) {
  const node = element('input', {value, ...props});
  node.oninput = () => { update(node.value); dirty = true; };
  return node;
}

function checkbox(text, checked, update) {
  const node = element('input', {type: 'checkbox', checked});
  node.onchange = () => { update(node.checked); dirty = true; };
  return element('label', {className: 'check'}, [node, text]);
}

function allowDiscard() {
  return !dirty || confirm('放弃当前未保存的编辑？');
}

function change(work) {
  work();
  dirty = true;
  renderEditor();
}

async function run(work, message = '') {
  if (working) return;
  working = true;
  status(message);
  try {
    await work();
  } catch (error) {
    status(error.message, true);
  } finally {
    working = false;
  }
}

async function load() {
  state = await api('list');
  renderList();
}

function renderList() {
  const list = byId('layout-list');
  list.replaceChildren(...state.layouts.map((layout, index) => {
    const open = button(layout.name, () => {
      if (allowDiscard()) choose(layout);
    }, draft?.id === layout.id ? 'nav-item current' : 'nav-item');
    if (draft?.id === layout.id) open.setAttribute('aria-current', 'page');
    const menu = element('details', {className: 'menu'}, [
      element('summary', {text: '···', 'aria-label': layout.name + '的管理操作'}),
    ]);
    function shift(direction) {
      run(async () => {
        await api('reorder', {layoutId: layout.id, direction});
        await load();
      });
    }
    const up = button('上移', () => shift(-1));
    const down = button('下移', () => shift(1));
    up.disabled = index === 0;
    down.disabled = index === state.layouts.length - 1;
    const copy = button('复制', () => {
      if (!allowDiscard()) return;
      run(async () => {
        const result = await api('duplicate', {layoutId: layout.id});
        await load();
        choose(state.layouts.find(item => item.id === result.layoutId));
      });
    });
    const remove = button('删除布局', () => {
      if (!confirm('删除「' + layout.name + '」？已经打开的窗口会保持打开。')) return;
      run(async () => {
        await api('delete', {layoutId: layout.id});
        if (draft?.id === layout.id) choose(null);
        await load();
        status('已删除布局。');
      });
    }, 'quiet danger');
    menu.append(element('div', {className: 'menu-panel'}, [up, down, copy, remove]));
    return element('div', {className: 'layout-row'}, [open, menu]);
  }));
}

function choose(layout) {
  draft = layout ? structuredClone({id: layout.id, name: layout.name, windows: layout.windows}) : null;
  dirty = false;
  byId('capture-panel').hidden = true;
  byId('welcome').hidden = Boolean(draft);
  byId('editor').hidden = !draft;
  renderList();
  if (draft) renderEditor();
}

function captureList(selection) {
  const candidates = [...state.candidates].sort((a, b) => Number(b.monitorRole === 'primary') - Number(a.monitorRole === 'primary'));
  const origin = candidates.find(window => window.id === captureWindowId);
  const owner = origin ? origin.owner : state.active;
  const defaults = owner
    ? candidates.filter(window => window.owner === owner).map(window => window.id)
    : [origin?.id ?? candidates.find(window => window.focused)?.id ?? candidates[0]?.id];
  const checked = new Set(selection ?? defaults);
  const list = byId('capture-list');
  list.replaceChildren(...candidates.map(window => {
    const screen = state.monitors.find(monitor => monitor.id === window.monitorId);
    const check = element('input', {type: 'checkbox', value: window.id, checked: checked.has(window.id)});
    const source = window.owner === state.main?.id ? '主空间' : state.layouts.find(layout => layout.id === window.owner)?.name;
    const parts = [screen ? displayName(screen) : '当前屏幕', window.count + ' 个网页'];
    if (source) parts.push(source);
    if (window.skipped) parts.push('跳过 ' + window.skipped + ' 个受限标签');
    return element('label', {className: 'candidate'}, [check, element('span', {}, [
      element('strong', {text: window.title}), element('small', {text: parts.join(' · ')}),
    ])]);
  }));
  if (!candidates.length) list.append(element('p', {text: '没有可保存的网页窗口。'}));
  updateCaptureControls();
}

function captureSelection() {
  return [...byId('capture-list').querySelectorAll('input:checked')].map(node => Number(node.value));
}

function updateCaptureControls() {
  const disabled = !captureSelection().length;
  byId('collect').disabled = disabled;
  byId('capture-open').disabled = disabled;
}

function showCapture() {
  byId('welcome').hidden = true;
  byId('editor').hidden = true;
  byId('capture-panel').hidden = false;
  byId('capture-name').value = '';
  captureList();
  byId('capture-name').focus();
}

function renderMap() {
  const map = byId('map');
  const monitors = state.monitors.length ? state.monitors : [
    {id: 'primary', name: '当前屏幕', isPrimary: true, bounds: {width: 1920, height: 1080}},
  ];
  map.replaceChildren(...[...monitors].sort((a, b) => (a.bounds.left ?? 0) - (b.bounds.left ?? 0)).map(monitor => {
    const positions = draft.windows.flatMap((window, index) => {
      const selected = state.monitors.find(candidate => candidate.id === window.monitorId)
        ?? state.monitors.find(candidate => candidate.isPrimary === (window.monitorRole === 'primary'));
      if ((selected ?? monitors.find(candidate => candidate.isPrimary) ?? monitors[0]).id !== monitor.id) return [];
      const region = element('div', {className: 'region', text: '窗口 ' + (index + 1)});
      const [x, y, width, height] = window.rect.map(value => value * 100);
      Object.assign(region.style, {left: x + '%', top: y + '%', width: width + '%', height: height + '%'});
      return [region];
    });
    const screen = element('div', {className: 'screen'}, positions);
    screen.style.aspectRatio = monitor.bounds.width + ' / ' + monitor.bounds.height;
    return element('figure', {}, [element('figcaption', {text: displayName(monitor)}), screen]);
  }));
}

function windowEditor(window, index) {
  const heading = element('h2', {text: '窗口 ' + (index + 1)});
  const title = element('div', {className: 'section-header'}, [
    heading,
    button('移除窗口', () => change(() => {
      draft.windows.splice(index, 1);
      draft.bindings = draft.bindings.filter(binding => binding.slot !== window.id);
    }), 'quiet danger'),
  ]);
  title.lastChild.disabled = draft.windows.length === 1;

  const monitors = [
    ['primary', '主屏'],
    ['secondary', '副屏'],
    ...state.monitors.map(monitor => [monitor.id, displayName(monitor)]),
  ];
  if (window.monitorId && !state.monitors.some(monitor => monitor.id === window.monitorId)) {
    monitors.push([window.monitorId, '原显示器（当前未连接）']);
  }
  const screen = select(monitors, window.monitorId ?? window.monitorRole, value => {
    const monitor = state.monitors.find(item => item.id === value);
    window.monitorId = monitor?.id ?? (['primary', 'secondary'].includes(value) ? null : value);
    window.monitorRole = monitor ? (monitor.isPrimary ? 'primary' : 'secondary') : value === 'primary' ? 'primary' : 'secondary';
    dirty = true;
    renderMap();
  });
  const presetEntries = Object.entries(presets);
  const currentPreset = presetEntries.find(([, rect]) => rect.every((part, i) => Math.abs(part - window.rect[i]) < .0001))?.[0] ?? '';
  const layout = select([['', '自定义'], ...presetEntries.map(([name]) => [name, name])], currentPreset, value => {
    if (value) change(() => {
      window.rect = [...presets[value]];
      window.state = value === '整屏' ? 'maximized' : 'normal';
    });
  });
  const maximize = checkbox('最大化', window.state === 'maximized' || isFullArea(window.rect),
    value => { window.state = value ? 'maximized' : 'normal'; });
  const maximizeInput = maximize.querySelector('input');
  maximizeInput.disabled = isFullArea(window.rect);
  const controls = element('div', {className: 'window-controls'}, [label('显示器', screen), label('位置预设', layout), maximize]);
  const rect = element('div', {className: 'rect'}, ['左边距 %', '上边距 %', '宽度 %', '高度 %'].map((name, i) =>
    label(name, textInput(percent(window.rect[i]), value => {
      const usedFullArea = isFullArea(window.rect);
      window.rect[i] = value === '' ? NaN : Number(value) / 100;
      if (usedFullArea && !isFullArea(window.rect)) window.state = 'normal';
      maximizeInput.disabled = isFullArea(window.rect);
      maximizeInput.checked = maximizeInput.disabled || window.state === 'maximized';
      layout.value = '';
      renderMap();
    }, {type: 'number', min: i < 2 ? 0 : 5, max: 100, step: 'any', required: true}))));

  const tabSection = element('section', {className: 'tab-section'}, [
    element('div', {className: 'section-header'}, [
      element('h3', {text: '标签页'}),
      button('＋ 添加标签', () => change(() => window.tabs.push({
        url: '', title: '', pinned: false, group: null, active: window.tabs.length === 0,
      }))),
    ]),
  ]);
  if (!window.tabs.length) tabSection.append(element('p', {className: 'muted', text: '为这个窗口添加至少一个网页。'}));
  for (const [tabIndex, tab] of window.tabs.entries()) tabSection.append(tabEditor(window, tab, tabIndex));

  const groups = element('details', {className: 'groups', open: window.groups.length > 0}, [
    element('summary', {text: '标签组'}),
  ]);
  for (const group of window.groups) {
    const name = textInput(group.title, value => { group.title = value; }, {maxLength: 80, placeholder: '分组名称'});
    name.onchange = renderEditor;
    const color = select(colors.map(value => [value, palette[value]]), group.color, value => { group.color = value; dirty = true; });
    groups.append(element('div', {className: 'group-row'}, [
      label('名称', name), label('颜色', color), checkbox('折叠', group.collapsed, checked => { group.collapsed = checked; }),
      button('移除', () => change(() => {
        window.groups = window.groups.filter(item => item.id !== group.id);
        for (const tab of window.tabs) if (tab.group === group.id) tab.group = null;
      }), 'quiet danger'),
    ]));
  }
  groups.append(button('＋ 添加标签组', () => change(() => {
    window.groups.push({id: id(), title: '新分组', color: 'blue', collapsed: false});
  })));
  return element('article', {className: 'panel window-card'}, [title, controls, rect, tabSection, groups]);
}

function tabEditor(window, tab, index) {
  const url = textInput(tab.url, value => { tab.url = value; tab.title = ''; }, {
    type: 'url', required: true, placeholder: 'https://', ariaLabel: '标签 ' + (index + 1) + ' 的网址',
  });
  const group = select([['', '无分组'], ...window.groups.map(item => [item.id, item.title || '未命名分组'])],
    tab.group ?? '', value => { tab.group = value || null; dirty = true; });
  group.disabled = tab.pinned || !window.groups.length;
  group.setAttribute('aria-label', '标签 ' + (index + 1) + ' 的分组');
  const active = element('input', {type: 'radio', name: 'active-' + window.id, checked: tab.active});
  active.onchange = () => {
    window.tabs.forEach(item => { item.active = item === tab; });
    dirty = true;
  };
  const controls = element('div', {className: 'tab-controls'}, [
    checkbox('固定', tab.pinned, value => {
      tab.pinned = value;
      if (value) { tab.group = null; group.value = ''; }
      group.disabled = value || !window.groups.length;
    }),
    element('label', {className: 'check'}, [active, '打开时显示']),
  ]);
  function move(direction) {
    const next = index + direction;
    change(() => { [window.tabs[index], window.tabs[next]] = [window.tabs[next], window.tabs[index]]; });
  }
  const up = button('↑', () => move(-1), 'quiet');
  up.disabled = index === 0;
  up.setAttribute('aria-label', '上移标签 ' + (index + 1));
  const down = button('↓', () => move(1), 'quiet');
  down.disabled = index === window.tabs.length - 1;
  down.setAttribute('aria-label', '下移标签 ' + (index + 1));
  const remove = button('删除', () => change(() => {
    window.tabs.splice(index, 1);
    if (tab.active && window.tabs.length) window.tabs[0].active = true;
  }), 'quiet danger');
  return element('div', {className: 'tab-row'}, [url, group, controls, element('div', {className: 'actions tab-actions'}, [up, down, remove])]);
}

function renderEditor() {
  byId('name').value = draft.name;
  byId('save-only').hidden = Boolean(draft.id && state.opened[draft.id]);
  byId('save-only').textContent = draft.captured ? '仅保存' : '保存';
  byId('save-apply').textContent = draft.captured ? '保存并打开' : '保存并应用';
  byId('windows').replaceChildren(...draft.windows.map(windowEditor));
  renderMap();
}

byId('name').oninput = event => { draft.name = event.target.value; dirty = true; };
byId('capture').onclick = () => {
  if (allowDiscard()) run(async () => { await load(); showCapture(); });
};
byId('capture-list').onchange = updateCaptureControls;
byId('refresh').onclick = () => run(async () => {
  const selection = captureSelection();
  await load();
  captureList(selection.length ? selection : undefined);
});
byId('cancel-capture').onclick = () => {
  byId('capture-panel').hidden = true;
  byId('editor').hidden = !draft;
  byId('welcome').hidden = Boolean(draft);
};
byId('capture-open').onclick = () => {
  const name = byId('capture-name');
  if (!name.reportValidity()) return;
  run(async () => {
    const selected = captureSelection();
    const windows = await api('collect', {selected});
    const members = windows.map((window, index) => ({slot: window.id, windowId: selected[index]}));
    await saveLayout({name: name.value, windows, members}, true);
  }, '正在保存布局…');
};
byId('capture-name').onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing) byId('capture-open').click();
};
byId('collect').onclick = () => run(async () => {
  const selected = captureSelection();
  const windows = await api('collect', {selected});
  const members = windows.map((window, index) => ({slot: window.id, windowId: selected[index]}));
  draft = {id: null, name: byId('capture-name').value, windows, members, captured: true};
  dirty = true;
  byId('capture-panel').hidden = true;
  byId('editor').hidden = false;
  renderList();
  renderEditor();
  byId('name').focus();
});
byId('new').onclick = () => {
  if (allowDiscard()) {
    choose({id: null, name: '', windows: [blankWindow()]});
    byId('name').focus();
  }
};
byId('add-window').onclick = () => change(() => draft.windows.push(blankWindow()));
async function saveLayout({id, name, windows, members}, open) {
  const pendingEdits = dirty;
  dirty = false;
  try {
    const {layoutId, warnings} = await api('save', {layoutId: id, name, windows, members, open});
    await load();
    choose(state.layouts.find(layout => layout.id === layoutId));
    status(['已保存空间。', ...(warnings ?? [])].join(' '));
  } catch (error) {
    dirty = pendingEdits;
    throw error;
  }
}

byId('editor').onsubmit = event => {
  event.preventDefault();
  const apply = event.submitter?.id === 'save-apply' || (draft.captured && !event.submitter);
  run(() => saveLayout(draft, apply), '正在保存…');
};
byId('import').onclick = () => byId('import-file').click();
byId('import-file').onchange = event => run(async () => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  if (file.size > 5 * 1024 * 1024) throw new Error('备份文件不得超过 5 MB。');
  const backup = JSON.parse(await file.text());
  const {count} = await api('import', {document: backup});
  await load();
  status('已导入 ' + count + ' 个布局。');
});
byId('export').onclick = () => run(async () => {
  await load();
  if (!state.layouts.length) throw new Error('请先保存一个布局。');
  const layouts = state.layouts.map(({name, windows}) => ({name, windows}));
  const blob = new Blob([JSON.stringify({version: 1, layouts}, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const link = element('a', {href: url, download: 'chrome-workspace-layouts.json'});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status('已导出空间。备份包含保存的网页地址。');
});
window.addEventListener('beforeunload', event => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = '';
  }
});
run(async () => {
  await load();
  const params = new URLSearchParams(location.search);
  captureWindowId = Number(params.get('window')) || (await chrome.windows.getCurrent().catch(() => null))?.id;
  if (params.get('mode') === 'capture') showCapture();
  else if (params.get('mode') === 'new') byId('new').click();
  else choose(state.layouts.find(layout => layout.id === params.get('layout')) ?? state.layouts[0] ?? null);
});
