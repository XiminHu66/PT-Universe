import {activate, api, button, byId, element, openManager, status} from './ui.mjs';

let current;
let popupWindowId;
let working = false;

async function run(work, message = '') {
  if (working) return;
  working = true;
  status(message);
  try {
    const result = await work();
    await render();
    status(result?.warnings?.join(' ') ?? '');
  } catch (error) {
    status(error.message, true);
  } finally {
    working = false;
  }
}

async function render() {
  current = await api('list');
  byId('empty').hidden = current.layouts.length > 0;
  byId('close').hidden = !current.active;
  byId('undo').hidden = !current.undo;
  const isMain = Boolean(current.main && current.main.id === current.active);
  const mainAction = byId('main-action');
  const candidate = current.candidates.find(window => window.id === popupWindowId);
  mainAction.disabled = false;
  mainAction.textContent = current.main ? '回到主空间' : '设当前窗口为主空间';
  byId('main-state').textContent = isMain ? '使用中' : current.main ? '已保存 ' + current.main.windowCount + ' 扇窗口' : '未设置';
  byId('main-add').hidden = !isMain || !candidate || Boolean(candidate.owner);
  byId('close').textContent = isMain ? '关闭主空间' : '关闭当前布局';
  byId('layouts').replaceChildren(...current.layouts.map(layout => {
    const count = layout.windows.length;
    const running = current.opened[layout.id];
    const active = current.active === layout.id;
    const link = button('', () => run(() => activate('activate', {layoutId: layout.id}), current.active && !active ? '正在保存并切换…' : '正在打开布局…'), 'layout-link');
    link.append(element('strong', {text: layout.name}), element('small', {text: count + ' 扇窗口'}));
    if (active) link.append(element('span', {className: 'badge', text: '使用中'}));
    else if (running) link.append(element('span', {className: 'badge parked', text: '已打开'}));

    const menu = element('details', {className: 'menu'});
    const summary = element('summary', {text: '···', 'aria-label': layout.name + '的操作'});
    const actions = [
      button('编辑布局', () => openManager({layout: layout.id})),
      button('重新排版', () => run(() => activate('activate', {layoutId: layout.id, mode: 'arrange'}), '正在重新排版…')),
      button('复制布局', () => run(() => api('duplicate', {layoutId: layout.id}))),
    ];
    if (running) actions.push(button('关闭此布局', () => run(() => api('close', {layoutId: layout.id}), '正在保存并关闭…')));
    else actions.push(button('从模板打开', () => run(() => activate('activate', {layoutId: layout.id, mode: 'template'}), '正在打开模板…')));
    menu.append(summary, element('div', {className: 'menu-panel'}, actions));
    return element('li', {className: active ? 'layout-row selected' : 'layout-row'}, [link, menu]);
  }));
}

async function attachCurrentWindow() {
  const window = await chrome.windows.getCurrent();
  await api('attach-main', {windowId: window.id});
}

byId('main-action').onclick = () => {
  if (!current) return;
  if (current.main) {
    run(() => activate('activate', {layoutId: current.main.id}), '正在打开主空间…');
  } else {
    run(attachCurrentWindow, '正在设置主空间…');
  }
};
byId('main-add').onclick = () => run(attachCurrentWindow, '正在加入主空间…');
byId('capture').onclick = () => openManager({mode: 'capture'});
byId('new').onclick = () => openManager({mode: 'new'});
byId('manage').onclick = () => openManager();
byId('close').onclick = () => run(() => api('close', {layoutId: current.active}), '正在保存并关闭…');
byId('undo').onclick = () => run(() => activate('undo'), '正在撤销…');
run(async () => {
  popupWindowId = (await chrome.windows.getCurrent().catch(() => null))?.id;
});
