import {
  applyProject, categories, fields, importProjects, matchesProject, normalizeBoard, reviseProject, statuses
} from './model.mjs';
const $ = id => document.getElementById(id);
const emptyBoard = () => ({version: 1, projects: []});
const storageKey = 'pt.project-tracker.board.v1';
const pacific = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles'});
const pacificDay = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'medium', timeZone: 'America/Los_Angeles'});
const names = new Intl.Collator('zh-CN', {numeric: true});
let board = emptyBoard();
let preview = null;
let busy = false;
let category = '';
let selected = null;
let editing = null;


function el(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value != null) node.textContent = value;
  return node;
}

function dateLabel(value, withTime = false) {
  if (value.length === 10) return value;
  if (withTime) return pacific.format(new Date(value));
  return pacificDay.format(new Date(value));
}

function when(value, withTime) {
  const time = el('time', '', dateLabel(value, withTime));
  time.dateTime = value;
  return time;
}

function option(key, label) {
  const item = el('option', '', label);
  item.value = key;
  return item;
}

function badge(project) {
  const node = el('span', 'tag', statuses[project.status]);
  node.dataset.status = project.status;
  return node;
}

function categoryLabel(project) {
  return el('span', 'kind', categories[project.category]);
}

function notify(message = '') {
  $('banner').textContent = message;
  $('banner').hidden = !message;
}

function renderCard(project) {
  const card = el('article', 'card');
  card.dataset.project = project.id;
  const meta = el('div', 'card-meta');
  meta.append(categoryLabel(project), badge(project));
  const title = el('h2');
  const open = el('button', 'card-open', project.name);
  open.type = 'button';
  open.onclick = () => showDetail(project.id);
  title.append(open);
  const lines = el('dl', 'card-lines');
  for (const [label, value] of [['进展', project.progress], ['成果', project.outcome], ['下一步', project.next]]) {
    const row = el('div', 'card-line');
    const description = el('dd');
    description.append(el('p', '', value || '待补充'));
    row.append(el('dt', '', label), description);
    lines.append(row);
  }
  const footer = el('div', 'card-foot');
  footer.append(when(project.updatedAt), el('span', '', '详情 ›'));
  card.append(meta, title);
  if (project.summary) card.append(el('p', 'card-summary', project.summary));
  card.append(lines, footer);
  return card;
}

function render() {
  const projects = board.projects;
  const counts = Object.fromEntries(Object.keys(categories).map(key => [key, 0]));
  projects.forEach(p => counts[p.category]++);
  const active = projects.filter(p => ['active', 'verification'].includes(p.status)).length;
  const delivered = projects.filter(p => p.status === 'live').length;
  $('overview').textContent = projects.length ? projects.length + ' 个项目 · ' + active + ' 个推进中 · ' + delivered + ' 个已交付' : '';
  const currentFilter = document.activeElement?.dataset.category;
  $('categories').replaceChildren(...Object.entries({'': '全部', ...categories}).map(([key, label]) => {
    const button = el('button', '', label);
    button.type = 'button';
    button.dataset.category = key;
    button.setAttribute('aria-pressed', String(category === key));
    button.append(el('span', 'count', key ? counts[key] : projects.length));
    button.onclick = () => { category = key; render(); };
    return button;
  }));
  if (currentFilter !== undefined) {
    [...$('categories').children].find(button => button.dataset.category === currentFilter)?.focus({preventScroll: true});
  }
  const wanted = $('status').value;
  const items = projects.filter(p => (!category || p.category === category) && (!wanted || p.status === wanted) && matchesProject(p, $('query').value));
  items.sort((a, b) => $('order').value === 'name'
    ? names.compare(a.name, b.name) : Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || names.compare(a.name, b.name));
  $('cards').replaceChildren(...items.map(renderCard));
  $('result').textContent = '显示 ' + items.length + ' 个项目';
  $('empty').hidden = !!items.length;
  $('emptyTitle').textContent = projects.length ? '没有符合条件的项目' : '暂无项目';
  $('emptyText').textContent = projects.length ? '清除筛选或试试其他关键词。' : '导入已有项目备份，或新增项目。';
  $('emptyAction').textContent = projects.length ? '清除筛选' : '导入项目备份';
  setBusy(busy);
}

function showDetail(id) {
  const project = board.projects.find(p => p.id === id);
  if (!project) return;
  selected = id;
  $('detailCategory').textContent = categories[project.category];
  $('detailTitle').textContent = project.name;
  const body = $('detailBody');
  body.replaceChildren();
  if (project.summary) body.append(el('p', '', project.summary));
  const meta = el('div', 'detail-meta');
  meta.append(badge(project), el('span', '', '最后更新'), when(project.updatedAt, true));
  body.append(meta);
  for (const key of ['progress', 'outcome', 'next']) {
    const section = el('section', 'detail-block');
    section.append(el('h3', '', fields[key][0]), el('p', '', project[key] || '待补充'));
    body.append(section);
  }
  if (project.links.length) {
    const section = el('section', 'detail-block');
    const links = el('div', 'detail-links');
    for (const link of project.links) {
      const anchor = el('a', '', link.label);
      anchor.href = link.url;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      links.append(anchor);
    }
    section.append(el('h3', '', '相关链接'), links);
    body.append(section);
  }
  const section = el('section', 'detail-block');
  const history = el('ol', 'history');
  for (const entry of [...project.history].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    const item = el('li');
    item.append(when(entry.at, true), el('p', '', entry.note));
    history.append(item);
  }
  section.append(el('h3', '', '更新历史'), history.children.length ? history : el('p', 'muted', '暂无记录'));
  body.append(section);
  body.scrollTop = 0;
  if (!$('detail').open) $('detail').showModal();
}

function makeField(label, name, control) {
  const wrapper = el('label', '', label);
  control.name = name;
  wrapper.append(control);
  return wrapper;
}

function editProject(project = null) {
  editing = project;
  $('editorTitle').textContent = project ? '编辑项目' : '新增项目';
  $('formError').textContent = '';
  const target = $('editorFields');
  const name = el('input');
  name.required = true;
  name.maxLength = fields.name[1];
  name.value = project?.name || '';
  target.replaceChildren(makeField(fields.name[0], 'name', name));
  const row = el('div', 'editor-grid');
  for (const [key, label, choices, fallback] of [['category', '分类', categories, 'web'], ['status', '状态', statuses, 'planned']]) {
    const select = el('select');
    for (const [value, text] of Object.entries(choices)) select.append(option(value, text));
    select.value = project?.[key] || fallback;
    row.append(makeField(label, key, select));
  }
  target.append(row);
  for (const key of ['summary', 'progress', 'outcome', 'next', 'links', 'note']) {
    const textarea = el('textarea');
    textarea.rows = key === 'summary' || key === 'note' ? 2 : 3;
    textarea.maxLength = fields[key]?.[1] || (key === 'links' ? 10320 : 500);
    textarea.value = key === 'links' ? (project?.links || []).map(link => link.label + ' | ' + link.url).join('\n') : project?.[key] || '';
    if (key === 'links') textarea.placeholder = '每行一条，如：代码仓库 | https://github.com/…';
    if (key === 'note') textarea.placeholder = '可选。保存时会记录发生变化的字段。';
    target.append(makeField(fields[key]?.[0] || (key === 'links' ? '相关链接' : '本次更新说明'), key, textarea));
  }
  $('editor').showModal();
  name.focus();
}

function parseLinks(value) {
  return value.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const separator = line.indexOf('|');
    if (separator < 1) throw Error('链接请按「名称 | 网址」填写，每行一条。');
    return {label: line.slice(0, separator).trim(), url: line.slice(separator + 1).trim()};
  });
}

function setBusy(value) {
  busy = value;
  for (const id of ['add', 'edit', 'save', 'workspace', 'importButton', 'applyImport']) $(id).disabled = value;
  for (const button of $('editor').querySelectorAll('[data-close]')) button.disabled = value;
}

function readBoard() {
  const saved = localStorage.getItem(storageKey);
  return saved ? normalizeBoard(JSON.parse(saved)) : emptyBoard();
}

async function transaction(update) {
  const saveLocal = () => {
    const next = update(readBoard());
    localStorage.setItem(storageKey, JSON.stringify(next));
    board = next;
    notify();
    render();
  };
  if (navigator.locks) await navigator.locks.request('pt-project-tracker', saveLocal);
  else saveLocal();
}

for (const [key, label] of Object.entries(statuses)) $('status').append(option(key, label));
for (const id of ['query', 'status', 'order']) $(id).addEventListener(id === 'query' ? 'input' : 'change', render);
$('add').onclick = () => editProject();
$('edit').onclick = () => editProject(board.projects.find(p => p.id === selected));
$('detail').addEventListener('close', () => {
  [...$('cards').querySelectorAll('.card')].find(card => card.dataset.project === selected)?.querySelector('button')?.focus();
});
$('workspace').onclick = () => {
  $('settingsMessage').textContent = '';
  $('importPreview').hidden = true;
  preview = null;
  $('workspaceDialog').showModal();
};
$('emptyAction').onclick = () => {
  if (!board.projects.length) return $('workspace').click();
  category = '';
  $('status').value = '';
  $('query').value = '';
  render();
  $('query').focus();
};
for (const button of $('editor').querySelectorAll('[data-close]')) button.onclick = () => $('editor').close();
$('editor').addEventListener('cancel', event => { if (busy) event.preventDefault(); });
$('projectForm').onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  setBusy(true);
  $('formError').textContent = '';
  try {
    const input = Object.fromEntries(new FormData(event.currentTarget));
    const project = reviseProject(editing, {
      ...input, id: editing?.id || crypto.randomUUID(), links: parseLinks(input.links)
    }, input.note.trim());
    await transaction(state => applyProject(state, editing, project));
    if (!editing) {
      category = '';
      $('query').value = '';
      $('status').value = '';
      render();
    }
    $('editor').close();
    showDetail(project.id);
  } catch (error) {
    $('formError').textContent = error.message;
  } finally {
    setBusy(false);
  }
};

function onSettings(action) {
  return async event => {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    $('settingsMessage').textContent = '';
    try { await action(event); } catch (error) { $('settingsMessage').textContent = error.message; }
    finally { setBusy(false); }
  };
}

$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(board, null, 2)], {type: 'application/json'}));
  const link = el('a');
  link.href = url;
  link.download = 'project-tracker-backup.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('importButton').onclick = () => $('import').click();
$('import').onchange = onSettings(async event => {
  const file = event.target.files[0];
  event.target.value = '';
  preview = null;
  $('importPreview').hidden = true;
  if (!file) return;
  if (file.size > 2_000_000) throw Error('备份文件超过 2 MB。');
  const incoming = normalizeBoard(JSON.parse(await file.text()));
  const result = importProjects(readBoard(), incoming);
  preview = {incoming, result};
  $('importSummary').textContent = importSummary(result);
  $('importPreview').hidden = false;
});
function importSummary({added, updated, kept}) {
  return '新增 ' + added + ' 个，更新 ' + updated + ' 个，保留 ' + kept + ' 个本机版本。';
}
$('applyImport').onclick = onSettings(async () => {
  if (!preview) return;
  let applied;
  await transaction(current => {
    applied = importProjects(current, preview.incoming);
    if (JSON.stringify(applied.board) !== JSON.stringify(preview.result.board)) {
      preview.result = applied;
      $('importSummary').textContent = importSummary(applied);
      throw Error('本机记录已变化，请复核预览后再次应用。');
    }
    return applied.board;
  });
  $('importPreview').hidden = true;
  $('settingsMessage').textContent = '导入完成。' + importSummary(applied);
  preview = null;
});
addEventListener('storage', event => {
  if (busy || event.key !== storageKey) return;
  try { board = readBoard(); render(); }
  catch { notify('无法读取此设备上的项目记录。'); }
});

try { board = readBoard(); }
catch { notify('无法读取此设备上的项目记录。请先保留原有备份。'); }
render();
