import {activate, api, button, byId, element, openManager, status} from './ui.mjs';

let current;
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

byId('capture').onclick = () => openManager({mode: 'capture'});
byId('new').onclick = () => openManager({mode: 'new'});
byId('manage').onclick = () => openManager();
byId('close').onclick = () => run(() => api('close', {layoutId: current.active}), '正在保存并关闭…');
byId('undo').onclick = () => run(() => activate('undo'), '正在撤销…');
run(async () => {});
