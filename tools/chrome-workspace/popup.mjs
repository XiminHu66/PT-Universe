import {api, button, byId, element, openManager, status} from './ui.mjs';

let current;
let popupWindowId;
let working = false;
let openMenu;
let sendSource;

function closeMenu() {
  if (!openMenu) return;
  openMenu.toggle.setAttribute('aria-expanded', 'false');
  openMenu.panel.hidden = true;
  openMenu = null;
}

function toggleMenu(toggle, panel) {
  const wasOpen = openMenu?.toggle === toggle;
  closeMenu();
  if (wasOpen) return;
  toggle.setAttribute('aria-expanded', 'true');
  panel.hidden = false;
  openMenu = {toggle, panel};
}

async function run(work, message = '') {
  if (working) return;
  closeMenu();
  working = true;
  status(message);
  try {
    const result = await work();
    await render();
    status(result?.warnings?.join(' ') || result?.message || '');
  } catch (error) {
    status(error.message, true);
  } finally {
    working = false;
  }
}

function renderLayout(layout) {
  const running = current.opened[layout.id];
  const active = current.active === layout.id;
  const link = button('', () => run(() => api('activate', {layoutId: layout.id}), '正在切换…'), 'layout-link');
  link.append(element('strong', {text: layout.name}),
    element('small', {text: active ? '使用中' : layout.windows.length + ' 窗口'}));
  if (active) link.setAttribute('aria-current', 'true');

  const actions = [
    button('编辑', () => openManager({layout: layout.id}), 'quiet'),
    button('重新排版', () => run(() => api('activate', {layoutId: layout.id, mode: 'arrange'}), '正在排版…'), 'quiet'),
    button('复制', () => run(() => api('duplicate', {layoutId: layout.id})), 'quiet'),
  ];
  if (running) actions.push(button('关闭', () => run(() => api('close', {layoutId: layout.id}), '正在保存并关闭…'), 'quiet'));
  else actions.push(button('从模板打开', () => run(() => api('activate', {layoutId: layout.id, mode: 'template'}), '正在打开…'), 'quiet'));
  const panel = element('div', {className: 'popup-menu', id: 'menu-' + layout.id, hidden: true}, actions);
  const toggle = button('⋯', () => toggleMenu(toggle, panel), 'more');
  toggle.setAttribute('aria-label', layout.name + '的操作');
  toggle.setAttribute('aria-controls', panel.id);
  toggle.setAttribute('aria-expanded', 'false');
  return element('li', {className: active ? 'layout-row selected' : 'layout-row'}, [link, toggle, panel]);
}

async function render() {
  current = await api('list');
  closeMenu();
  const isMain = Boolean(current.main && current.main.id === current.active);
  const candidate = current.candidates.find(window => window.id === popupWindowId);
  byId('main-action').disabled = false;
  byId('main-label').textContent = current.main ? '回到主空间' : '设当前窗口为主空间';
  byId('main-state').hidden = !current.main;
  let mainState = '';
  if (isMain) mainState = '使用中';
  else if (current.main?.pendingPages) mainState = current.main.pendingPages + ' 页待收';
  else if (current.main) mainState = current.main.windowCount + ' 窗口';
  byId('main-state').textContent = mainState;
  byId('main-more').hidden = !current.main;
  const save = byId('main-save');
  save.disabled = !current.opened[current.main?.id];
  save.title = save.disabled ? '先回到主空间，就能保存快照' : '';
  byId('main-add').hidden = !isMain || !candidate || Boolean(candidate.owner);
  byId('main-reset').disabled = !candidate;
  byId('close').hidden = !current.active;
  byId('close').textContent = isMain ? '关闭主空间' : '关闭布局';
  byId('undo').hidden = !current.undo;
  byId('send-main').hidden = !current.main || !current.active || isMain;
  byId('layouts').replaceChildren(...current.layouts.map(renderLayout));
}

async function fromCurrentWindow(type) {
  return api(type, {windowId: popupWindowId});
}

byId('main-action').onclick = () => {
  if (!current) return;
  if (current.main) {
    run(() => api('activate', {layoutId: current.main.id}), '正在打开主空间…');
  } else {
    run(() => fromCurrentWindow('attach-main'), '正在设置主空间…');
  }
};
byId('main-more').onclick = () => toggleMenu(byId('main-more'), byId('main-menu'));
byId('main-add').onclick = () => run(() => fromCurrentWindow('attach-main'), '正在加入主空间…');
byId('main-save').onclick = () => run(async () => {
  await api('save-main');
  return {message: '主空间快照已保存。'};
});
const resetDialog = byId('reset-dialog');
byId('main-reset').onclick = () => {
  closeMenu();
  resetDialog.returnValue = '';
  resetDialog.showModal();
};
resetDialog.addEventListener('close', () => {
  if (resetDialog.returnValue === 'reset') {
    run(async () => {
      await fromCurrentWindow('reset-main');
      return {message: '主空间已重设。'};
    });
  }
});
const sendDialog = byId('send-dialog');
const sendList = byId('send-pages');
const sendError = byId('send-error');
const sendConfirm = byId('send-confirm');
let sending = false;

function selectedPages() {
  return [...sendList.querySelectorAll('input:checked')].map(input => Number(input.value));
}

byId('send-main').onclick = () => run(async () => {
  sendSource = await api('branch-pages');
  if (!sendSource.windows.length) throw new Error('当前布局没有可以发送的网页。');
  const currentWindow = sendSource.windows.find(window => window.id === popupWindowId) ?? sendSource.windows[0];
  const preselected = currentWindow.tabs.find(tab => tab.active) ?? currentWindow.tabs[0];
  sendList.replaceChildren(...sendSource.windows.map((window, index) => {
    const tabs = window.tabs.map(tab => {
      const input = element('input', {type: 'checkbox', value: tab.id, checked: tab.id === preselected.id});
      const title = element('span', {className: 'send-tab-name', text: tab.title || tab.url, title: tab.url});
      return element('label', {className: 'send-tab'}, [input, title]);
    });
    return element('fieldset', {}, [element('legend', {text: '窗口 ' + (index + 1)}), ...tabs]);
  }));
  sendError.hidden = true;
  sendConfirm.disabled = false;
  sendDialog.showModal();
});
sendList.onchange = () => { sendConfirm.disabled = sending || !selectedPages().length; };
byId('send-cancel').onclick = () => sendDialog.close();
byId('send-form').onsubmit = async event => {
  event.preventDefault();
  if (sending || !sendSource) return;
  sending = true;
  sendConfirm.disabled = true;
  sendError.hidden = true;
  try {
    const selected = new Set(selectedPages());
    const pages = sendSource.windows.flatMap(window => window.tabs)
      .filter(tab => selected.has(tab.id)).map(({id, url}) => ({id, url}));
    const {added, skipped} = await api('send-to-main', {layoutId: sendSource.layoutId, pages});
    sendDialog.close();
    await render();
    const notes = [];
    if (added) notes.push(added + ' 个页面将随主空间打开。');
    if (skipped) notes.push(skipped + ' 个页面已在主空间或待接收列表。');
    status(notes.join(' '));
  } catch (error) {
    if (!sendDialog.open) status(error.message, true);
    else {
      sendError.textContent = error.message;
      sendError.hidden = false;
    }
  } finally {
    sending = false;
    sendConfirm.disabled = !selectedPages().length;
  }
};

byId('capture').onclick = () => openManager({mode: 'capture', window: popupWindowId ?? ''});
byId('new').onclick = () => openManager({mode: 'new'});
byId('manage').onclick = () => openManager();
byId('close').onclick = () => run(() => api('close', {layoutId: current.active}), '正在保存并关闭…');
byId('undo').onclick = () => run(() => api('undo'), '正在撤销…');
document.addEventListener('click', event => {
  if (openMenu && !openMenu.toggle.contains(event.target) && !openMenu.panel.contains(event.target)) closeMenu();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && openMenu) {
    const {toggle} = openMenu;
    closeMenu();
    toggle.focus();
  }
});
run(async () => {
  popupWindowId = (await chrome.windows.getCurrent().catch(() => null))?.id;
});
