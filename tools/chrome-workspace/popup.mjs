import {api, button, byId, element, openManager, status} from './ui.mjs';

let current;
let popupWindowId;
let working = false;
let openMenu;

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
  byId('main-state').textContent = isMain ? '使用中' : current.main ? current.main.windowCount + ' 窗口' : '';
  byId('main-more').hidden = !current.main;
  const save = byId('main-save');
  save.disabled = !current.opened[current.main?.id];
  save.title = save.disabled ? '先回到主空间，就能保存快照' : '';
  byId('main-add').hidden = !isMain || !candidate || Boolean(candidate.owner);
  byId('main-reset').disabled = !candidate;
  byId('close').hidden = !current.active;
  byId('close').textContent = isMain ? '关闭主空间' : '关闭布局';
  byId('undo').hidden = !current.undo;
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
byId('capture').onclick = () => openManager({mode: 'capture'});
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
