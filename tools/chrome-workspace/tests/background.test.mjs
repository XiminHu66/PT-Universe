import assert from 'node:assert/strict';
import test from 'node:test';
import {blankWindow} from '../model.mjs';

function setup() {
  const listeners = {};
  const windows = new Map();
  const groups = new Map();
  const events = [];
  let nextId = 1;
  let deniedRemoval = null;
  let deniedOpen = null;
  let deniedTab = null;
  const primary = {left: 0, top: 0, width: 1920, height: 1080};
  const displayInfo = [{id: 'main', isPrimary: true, bounds: primary, workArea: primary}];
  let removalDelay = 0;
  const event = name => ({addListener: listener => { listeners[name] = listener; }});
  const storage = () => {
    const contents = {};
    let rejectWrite = false;
    return {
      get: async key => ({[key]: structuredClone(contents[key])}),
      set: async payload => {
        if (rejectWrite) throw new Error('Test: disk full');
        Object.assign(contents, structuredClone(payload));
      },
      clear: () => Object.keys(contents).forEach(key => delete contents[key]),
      reject: value => { rejectWrite = value; },
    };
  };
  const local = storage();
  const session = storage();
  function makeTab(windowId, errorIfMissing, {url, pinned = false, active = false}) {
    const window = windows.get(windowId);
    if (!window && errorIfMissing) throw new Error('No such window');
    const tab = {id: nextId++, windowId, url, title: url, pinned, active, groupId: -1};
    window.tabs.push(tab);
    return tab;
  }
  function createWindow(url, bounds = {}) {
    const id = nextId++;
    const window = {id, type: 'normal', state: 'normal', focused: false, incognito: false,
      left: 0, top: 0, width: 1000, height: 700, ...bounds, tabs: []};
    windows.set(id, window);
    makeTab(id, true, {url, active: true});
    return id;
  }
  const allTabs = () => [...windows.values()].flatMap(window => window.tabs);
  const clone = object => structuredClone(object);

  globalThis.chrome = {
    runtime: {id: 'test', getURL: path => 'chrome-extension://test/' + path, onMessage: event('message')},
    storage: {local, session},
    system: {display: {getInfo: async () => clone(displayInfo)}},
    windows: {
      getAll: async () => clone([...windows.values()]),
      get: async id => {
        if (!windows.has(id)) throw new Error('No such window');
        return clone(windows.get(id));
      },
      create: async ({url, focused, type, ...bounds}) => {
        if (url === deniedOpen) throw new Error('Test: creation denied');
        const windowId = createWindow(url, bounds);
        events.push(['open', url]);
        return {id: windowId};
      },
      update: async (id, settings) => {
        if (settings.focused) windows.forEach(window => { window.focused = false; });
        return clone(Object.assign(windows.get(id), settings));
      },
      remove: async id => {
        if (id === deniedRemoval) throw new Error('Test: removal denied');
        const finish = () => {
          windows.delete(id);
          events.push(['close', id]);
        };
        if (removalDelay) setTimeout(finish, removalDelay);
        else finish();
      },
      onCreated: event('windowCreated'), onRemoved: event('windowRemoved'), onBoundsChanged: event('bounds'), onFocusChanged: event('focus'),
    },
    tabs: {
      query: async ({windowId}) => clone(windows.get(windowId).tabs),
      create: async ({windowId, ...params}) => {
        if (params.url === deniedTab) throw new Error('Test: tab creation denied');
        return clone(makeTab(windowId, true, params));
      },
      update: async (id, settings) => {
        const tab = allTabs().find(candidate => candidate.id === id);
        if (settings.active) windows.get(tab.windowId).tabs.forEach(other => { other.active = false; });
        if (settings.url) events.push(['navigate', settings.url]);
        return clone(Object.assign(tab, settings));
      },
      group: async ({tabIds}) => {
        const id = nextId++;
        const tabs = tabIds.map(tabId => allTabs().find(tab => tab.id === tabId));
        groups.set(id, {id, windowId: tabs[0].windowId, title: '', color: 'grey'});
        tabs.forEach(tab => { tab.groupId = id; });
        return id;
      },
      ...Object.fromEntries(['Created', 'Removed', 'Moved', 'Activated', 'Attached', 'Detached', 'Replaced', 'Updated']
        .map(name => ['on' + name, event('tab' + name)])),
    },
    tabGroups: {
      query: async ({windowId}) => clone([...groups.values()].filter(group => group.windowId === windowId)),
      update: async (id, settings) => clone(Object.assign(groups.get(id), settings)),
      ...Object.fromEntries(['Created', 'Moved', 'Removed', 'Updated'].map(name => ['on' + name, event('group' + name)])),
    },
  };

  const request = (type, payload = {}) => new Promise(resolve =>
    listeners.message({type, ...payload}, {id: 'test', url: 'chrome-extension://test/popup.html'}, resolve));
  return {
    local, session, windows, groups, events, request, createWindow,
    addDisplay: display => displayInfo.push(display),
    rejectTab: url => { deniedTab = url; },
    addTab: (id, url) => makeTab(id, true, {url}),
    rejectRemoval: id => { deniedRemoval = id; },
    rejectOpen: url => { deniedOpen = url; },
    delayRemoval: milliseconds => { removalDelay = milliseconds; },
    emit: (name, ...args) => listeners[name](...args),
  };
}

const page = name => 'https://example.com/' + name;
const windowAt = (env, name) => [...env.windows.values()].find(window => window.tabs[0].url === page(name));

function actions(env) {
  return async (type, payload) => {
    const response = await env.request(type, payload);
    assert.equal(response.ok, true, response.error);
    return response.result;
  };
}

async function openNamed(action, name, url) {
  const saved = await action('save', {name, windows: [{...blankWindow(), tabs: [{url}]}]});
  await action('activate', {layoutId: saved.layoutId});
  return saved;
}

test('saves and closes the previous layout before opening the next, then restores it without affecting ordinary windows', async () => {
  const env = setup();
  await import('../background.mjs?switch');
  const action = actions(env);
  const normal = env.createWindow(page('ordinary'));
  const invest = await openNamed(action, '投资', page('invest'));
  const a = windowAt(env, 'invest').id;
  env.events.length = 0;
  const devWindow = {...blankWindow(), tabs: [
    {url: page('dev'), pinned: true},
    {url: page('dev'), group: 'research'},
  ], groups: [{id: 'research', color: 'green', title: 'Research'}]};
  const devSecond = {...blankWindow(), monitorRole: 'secondary', tabs: [{url: page('github')}]};
  const dev = await action('save', {name: '开发', windows: [devWindow, devSecond]});
  env.addTab(a, page('one-off'));

  env.local.reject(true);
  assert.equal((await env.request('activate', {layoutId: dev.layoutId})).ok, false);
  assert.ok(env.windows.has(a));
  assert.deepEqual(env.events, []);
  env.local.reject(false);

  env.rejectRemoval(a);
  assert.equal((await env.request('activate', {layoutId: dev.layoutId})).ok, false);
  assert.ok(env.windows.has(a));
  assert.deepEqual(env.events, []);
  env.rejectRemoval(null);

  env.delayRemoval(50);
  await Promise.all([
    action('activate', {layoutId: dev.layoutId}),
    action('activate', {layoutId: dev.layoutId}),
  ]);
  env.delayRemoval(0);
  assert.deepEqual(env.events, [['close', a], ['open', page('dev')], ['open', page('github')]]);
  const browserDev = windowAt(env, 'dev');
  const browserSecond = windowAt(env, 'github');
  assert.equal(env.windows.size, 3);
  assert.equal(browserDev.tabs.length, 2);
  assert.ok(browserSecond.left > browserDev.left);
  assert.ok(!env.windows.has(a));
  assert.equal(env.windows.get(normal).state, 'normal');
  assert.equal(browserDev.tabs[0].pinned, true);
  assert.equal(env.groups.get(browserDev.tabs[1].groupId).title, 'Research');

  await action('activate', {layoutId: invest.layoutId});
  assert.deepEqual(env.events.slice(-3), [['close', browserDev.id], ['close', browserSecond.id], ['open', page('invest')]]);
  const reopened = windowAt(env, 'invest');
  assert.notEqual(reopened.id, a);
  assert.equal(reopened.tabs[1].url, page('one-off'));
  assert.equal(env.windows.size, 2);

  env.rejectRemoval(reopened.id);
  const partial = await action('close', {layoutId: invest.layoutId});
  assert.ok(partial.warnings.length > 0);
  assert.ok(env.windows.has(reopened.id));
  assert.equal((await action('list')).opened[invest.layoutId], 1);
  env.rejectRemoval(null);

  await action('close', {layoutId: invest.layoutId});
  assert.ok(!env.windows.has(reopened.id));
  assert.ok(env.windows.has(normal));
  await action('undo');
  const restored = windowAt(env, 'invest');
  assert.equal(restored.tabs[1].url, page('one-off'));

  env.session.clear();
  await action('activate', {layoutId: invest.layoutId});
  assert.equal(env.windows.size, 2);
  assert.ok(env.windows.has(restored.id));
  assert.equal((await action('list')).candidates.find(window => window.id === restored.id).owner, invest.layoutId);
  await action('close', {layoutId: invest.layoutId});
  assert.ok(!env.windows.has(restored.id));
  await action('activate', {layoutId: invest.layoutId});
  assert.equal((await action('list')).active, invest.layoutId);
});

test('uses an empty bridge when switching would otherwise close every Chrome window', async () => {
  const env = setup();
  await import('../background.mjs?bridge');
  const action = actions(env);
  const invest = await openNamed(action, '投资', page('invest'));
  const a = windowAt(env, 'invest').id;
  env.events.length = 0;
  const dev = await action('save', {name: '开发', windows: [{...blankWindow(), tabs: [{url: page('dev')}]}]});

  env.rejectOpen('about:blank');
  assert.equal((await env.request('activate', {layoutId: dev.layoutId})).ok, false);
  assert.ok(env.windows.has(a));
  env.rejectOpen(null);

  await action('activate', {layoutId: dev.layoutId});
  assert.deepEqual(env.events, [['open', 'about:blank'], ['close', a], ['navigate', page('dev')]]);
  const browserDev = windowAt(env, 'dev');
  assert.equal(env.windows.size, 1);
  await action('undo');
  assert.deepEqual(env.events.slice(-3), [['open', 'about:blank'], ['close', browserDev.id], ['navigate', page('invest')]]);
  assert.notEqual(windowAt(env, 'invest').id, a);
  assert.equal((await action('list')).active, invest.layoutId);
});

test('undo can recover the saved layout if opening the target fails after close', async () => {
  const env = setup();
  await import('../background.mjs?failed-open');
  const action = actions(env);
  const normal = env.createWindow(page('ordinary'));
  const invest = await openNamed(action, '投资', page('invest'));
  const a = windowAt(env, 'invest').id;
  env.events.length = 0;
  const dev = await action('save', {name: '开发', windows: [{...blankWindow(), tabs: [{url: page('dev')}]}]});
  env.rejectOpen(page('dev'));
  assert.equal((await env.request('activate', {layoutId: dev.layoutId})).ok, false);
  assert.deepEqual(env.events, [['close', a]]);
  const failed = await action('list');
  assert.equal(failed.active, null);
  assert.equal(failed.undo, true);
  await action('undo');
  assert.equal((await action('list')).active, invest.layoutId);
  assert.ok(env.windows.has(normal));
});

test('main space restores its latest tabs and bounds after switching through other layouts', async () => {
  const env = setup();
  await import('../background.mjs?main-multiple-switches');
  const action = actions(env);
  const ordinary = env.createWindow(page('unrelated'));
  const mainWindow = env.createWindow(page('main'));
  const secondMain = env.createWindow(page('second-main'));
  assert.equal((await action('list')).main, null);
  await action('attach-main', {windowId: mainWindow});
  await action('attach-main', {windowId: secondMain});
  const start = await action('list');
  const mainId = start.main.id;
  assert.equal(start.active, mainId);
  assert.equal(start.main.windowCount, 2);
  assert.deepEqual(start.layouts, []);

  env.addTab(mainWindow, page('new-main-tab'));
  env.windows.get(mainWindow).left = 180;
  const b = await action('save', {name: '研究', windows: [{...blankWindow(), tabs: [{url: page('research')}]}]});
  const c = await action('save', {name: '投资', windows: [{...blankWindow(), tabs: [{url: page('stocks')}]}]});
  await action('activate', {layoutId: b.layoutId});
  assert.deepEqual(env.events.slice(0, 3), [['close', mainWindow], ['close', secondMain], ['open', page('research')]]);
  env.addTab(windowAt(env, 'research').id, page('only-in-research'));
  await action('activate', {layoutId: c.layoutId});
  assert.equal((await action('list')).active, c.layoutId);
  assert.equal((await action('list')).candidates.find(window => window.id === ordinary).owner, null);
  assert.equal((await env.request('duplicate', {layoutId: mainId})).ok, false);
  assert.equal((await env.request('delete', {layoutId: mainId})).ok, false);

  await action('activate', {layoutId: mainId});
  const returned = await action('list');
  assert.equal(returned.active, mainId);
  assert.equal(returned.main.windowCount, 2);
  assert.ok(env.windows.has(ordinary));
  const reopened = windowAt(env, 'main');
  assert.deepEqual(reopened.tabs.map(tab => tab.url), [page('main'), page('new-main-tab')]);
  assert.equal(reopened.left, 180);
  assert.ok(windowAt(env, 'second-main'));
  assert.ok(!windowAt(env, 'stocks'));

  await action('activate', {layoutId: b.layoutId});
  assert.deepEqual(windowAt(env, 'research').tabs.map(tab => tab.url), [page('research'), page('only-in-research')]);
});

test('automatically saves main tabs and forgets a manually closed secondary window when the primary survives', async () => {
  const env = setup();
  await import('../background.mjs?main-refresh');
  const action = actions(env);
  const a = env.createWindow(page('main'));
  const b = env.createWindow(page('second'));
  await action('attach-main', {windowId: a});
  await action('attach-main', {windowId: b});
  const mainId = (await action('list')).main.id;
  const added = env.addTab(a, page('new-tab'));
  env.emit('tabCreated', added);
  env.windows.delete(b);
  env.emit('windowRemoved', b);
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal((await action('list')).main.windowCount, 1);

  // A new browser session has no trusted runtime IDs, but the snapshot lives on disk.
  env.windows.delete(a);
  env.session.clear();
  await action('activate', {layoutId: mainId});
  assert.equal(env.windows.size, 1);
  assert.deepEqual(windowAt(env, 'main').tabs.map(tab => tab.url), [page('main'), page('new-tab')]);

  // A manual close of the last window keeps the latest snapshot available.
  const last = windowAt(env, 'main').id;
  env.windows.delete(last);
  env.emit('windowRemoved', last);
  await new Promise(resolve => setTimeout(resolve, 450));
  await action('activate', {layoutId: mainId});
  assert.equal(windowAt(env, 'main').tabs.length, 2);
});

test('main space opens directly and protects unowned windows and unsupported tabs', async () => {
  const env = setup();
  await import('../background.mjs?main-direct');
  const action = actions(env);
  const a = env.createWindow(page('main'));
  await action('attach-main', {windowId: a});
  const mainId = (await action('list')).main.id;
  const work = await action('save', {name: '研究', windows: [{...blankWindow(), tabs: [{url: page('research')}]}]});
  const ordinary = env.createWindow(page('main'));
  env.session.clear();
  await action('activate', {layoutId: mainId});
  assert.equal(env.windows.size, 2);
  const fresh = env.windows.get(a);
  assert.equal((await action('list')).candidates.find(window => window.id === ordinary).owner, null);
  const unsupported = env.addTab(fresh.id, 'file:///private/draft.pdf');
  const blocked = await env.request('activate', {layoutId: work.layoutId});
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /无法恢复/);
  assert.deepEqual(env.events, []);
  assert.ok(env.windows.has(fresh.id));

  fresh.tabs = fresh.tabs.filter(tab => tab.id !== unsupported.id);
  env.addTab(fresh.id, 'chrome://newtab/');
  env.local.reject(true);
  assert.equal((await env.request('activate', {layoutId: work.layoutId})).ok, false);
  assert.deepEqual(env.events, []);
  env.local.reject(false);
  await action('activate', {layoutId: work.layoutId});
  assert.ok(env.windows.has(ordinary));
  assert.ok(!env.windows.has(fresh.id));
  assert.equal(windowAt(env, 'research').state, 'maximized');
});

test('switching closes all tracked non-target spaces, including one explicitly attached while away', async () => {
  const env = setup();
  await import('../background.mjs?exclusive-spaces');
  const action = actions(env);
  const ordinary = env.createWindow(page('ordinary'));
  const home = env.createWindow(page('main'));
  await action('attach-main', {windowId: home});
  const mainId = (await action('list')).main.id;
  const a = await openNamed(action, '开发', page('project'));
  const secondMain = env.createWindow(page('second-main'));
  await action('attach-main', {windowId: secondMain});
  const b = await action('save', {name: '投资', windows: [{...blankWindow(), tabs: [{url: page('stocks')}]}]});
  await action('activate', {layoutId: b.layoutId});
  assert.ok(!env.windows.has(secondMain));
  assert.ok(!windowAt(env, 'project'));
  assert.ok(env.windows.has(ordinary));
  assert.deepEqual((await action('list')).opened, {[b.layoutId]: 1});
  await action('activate', {layoutId: mainId});
  assert.ok(windowAt(env, 'main'));
  assert.ok(windowAt(env, 'second-main'));
  assert.ok(!windowAt(env, 'stocks'));
  assert.notEqual((await action('list')).active, a.layoutId);
});

test('tracks new windows, remembers removals in a named space, and does not resurrect deleted pages', async () => {
  const env = setup();
  await import('../background.mjs?new-window-tracking');
  const action = actions(env);
  const main = env.createWindow(page('main'));
  await action('attach-main', {windowId: main});
  const mainId = (await action('list')).main.id;
  const a = await openNamed(action, '开发', page('base'));
  const base = windowAt(env, 'base');
  const added = env.createWindow('about:blank');
  env.emit('windowCreated', env.windows.get(added));
  assert.equal((await action('list')).opened[a.layoutId], 2);
  env.windows.get(added).tabs[0].url = page('keep-window');

  const temporary = env.createWindow(page('close-window'));
  env.emit('windowCreated', env.windows.get(temporary));
  assert.equal((await action('list')).opened[a.layoutId], 3);
  env.windows.delete(temporary);
  env.addTab(base.id, page('final-tab'));
  base.tabs.shift();
  await action('activate', {layoutId: mainId});
  assert.ok(!env.windows.has(added));

  await action('activate', {layoutId: a.layoutId});
  assert.equal((await action('list')).opened[a.layoutId], 2);
  assert.ok(windowAt(env, 'final-tab'));
  assert.ok(windowAt(env, 'keep-window'));
  assert.ok(!windowAt(env, 'base') && !windowAt(env, 'close-window'));
});

test('saving ordinary windows into a new space adopts them, and applying edits replaces the old pages', async () => {
  const env = setup();
  await import('../background.mjs?adopt-and-edit');
  const action = actions(env);
  const source = env.createWindow(page('first'));
  const other = env.createWindow(page('ordinary'));
  const windows = await action('collect', {selected: [source]});
  const a = await action('save', {name: '开发', windows, open: true, members: [{slot: windows[0].id, windowId: source}]});
  assert.deepEqual(env.events, []);
  assert.equal((await action('list')).opened[a.layoutId], 1);
  assert.equal((await action('list')).candidates.find(window => window.id === source).owner, a.layoutId);

  const edited = {...windows[0], tabs: [{url: page('replacement')}]};
  await action('save', {layoutId: a.layoutId, name: '开发', windows: [edited], open: true});
  assert.ok(!env.windows.has(source));
  assert.ok(windowAt(env, 'replacement'));
  assert.ok(env.windows.has(other));
  assert.equal(env.windows.size, 2);
});

test('a fork captures both managed main windows and keeps the main checkpoint and source ownership separate', async () => {
  const env = setup();
  await import('../background.mjs?fork-from-main');
  const action = actions(env);
  const right = {left: 1920, top: 0, width: 1280, height: 900};
  env.addDisplay({id: 'right', isPrimary: false, bounds: right, workArea: right});
  const work = env.createWindow(page('main-focus'));
  const reference = env.createWindow(page('main-reference'), {left: 1920, width: 640, height: 900});
  const priorActive = env.addTab(work, page('main-active'));
  env.windows.get(work).tabs[0].active = false;
  priorActive.active = true;
  await action('attach-main', {windowId: work});
  await action('attach-main', {windowId: reference});
  const mainId = (await action('list')).main.id;
  const manager = env.addTab(work, 'chrome-extension://test/manager.html');
  priorActive.active = false;
  manager.active = true;
  const checkpoint = await action('collect', {selected: [work, reference]});
  assert.deepEqual(checkpoint.map(window => window.monitorRole), ['primary', 'secondary']);
  const saved = await action('save', {name: '旁支', windows: checkpoint});
  assert.equal((await action('list')).active, mainId);
  assert.ok(env.windows.has(work) && env.windows.has(reference));

  env.addTab(work, page('main-change-before-switch'));
  await action('activate', {layoutId: saved.layoutId});
  assert.ok(!env.windows.has(work) && !env.windows.has(reference));
  const branch = windowAt(env, 'main-focus');
  assert.equal(branch.tabs.length, 2);
  assert.equal(branch.tabs.find(tab => tab.active).url, page('main-active'));
  env.addTab(branch.id, page('branch-only'));
  const nestedWindows = await action('collect', {selected: [branch.id]});
  const nested = await action('save', {name: '第二个旁支', windows: nestedWindows});
  await action('activate', {layoutId: nested.layoutId});
  assert.equal(windowAt(env, 'main-focus').tabs[2].url, page('branch-only'));

  await action('activate', {layoutId: mainId});
  assert.deepEqual(windowAt(env, 'main-focus').tabs.map(tab => tab.url),
    [page('main-focus'), page('main-active'), page('main-change-before-switch')]);
  assert.equal(windowAt(env, 'main-focus').tabs.find(tab => tab.active).url, page('main-active'));
  assert.deepEqual(windowAt(env, 'main-reference').tabs.map(tab => tab.url), [page('main-reference')]);
});

test('sends only selected branch pages to main, dedupes, and retries pages whose opening failed', async () => {
  const env = setup();
  await import('../background.mjs?branch-send');
  const action = actions(env);
  const main = env.createWindow(page('home'));
  const ordinary = env.createWindow(page('ordinary'));
  await action('attach-main', {windowId: main});
  const mainId = (await action('list')).main.id;
  const branch = await openNamed(action, '旁支', page('research'));
  const work = windowAt(env, 'research');
  const unselected = env.addTab(work.id, page('unselected'));
  const first = env.addTab(work.id, page('first-result'));
  const second = env.addTab(work.id, page('second-result'));
  const existing = env.addTab(work.id, page('home'));

  const picker = await action('branch-pages');
  assert.equal(picker.layoutId, branch.layoutId);
  assert.deepEqual(picker.windows.map(window => window.id), [work.id]);
  assert.ok(picker.windows[0].tabs.find(tab => tab.id === unselected.id));
  const picked = ({id, url}) => ({id, url});
  const send = tabs => action('send-to-main', {layoutId: picker.layoutId, pages: tabs.map(picked)});
  const unowned = await env.request('send-to-main', {
    layoutId: picker.layoutId, pages: [picked(env.windows.get(ordinary).tabs[0])],
  });
  assert.equal(unowned.ok, false);
  const stale = await env.request('send-to-main', {
    layoutId: picker.layoutId, pages: [{id: first.id, url: page('before-navigation')}],
  });
  assert.equal(stale.ok, false);

  env.local.reject(true);
  assert.equal((await env.request('send-to-main', {layoutId: picker.layoutId, pages: [picked(first)]})).ok, false);
  env.local.reject(false);
  assert.equal((await action('list')).main.pendingPages, 0);
  assert.deepEqual(await send([first, second, existing]), {added: 2, skipped: 1});
  assert.deepEqual(await send([first]), {added: 0, skipped: 1});
  assert.equal((await action('list')).main.pendingPages, 2);
  assert.equal(work.tabs.length, 5);
  assert.equal(env.windows.size, 2);

  env.rejectTab(page('second-result'));
  const restored = await action('activate', {layoutId: mainId});
  assert.ok(restored.warnings.length);
  assert.equal((await action('list')).main.pendingPages, 1);
  assert.deepEqual(windowAt(env, 'home').tabs.map(tab => tab.url), [page('home'), page('first-result')]);
  env.rejectTab(null);
  await action('activate', {layoutId: mainId});
  assert.equal((await action('list')).main.pendingPages, 0);
  assert.deepEqual(windowAt(env, 'home').tabs.map(tab => tab.url),
    [page('home'), page('first-result'), page('second-result')]);
  assert.ok(env.windows.has(ordinary));
});

test('recovers previous windows when Chrome restores them after the extension has already started', async () => {
  const env = setup();
  await import('../background.mjs?late-restore');
  const action = actions(env);
  const main = env.createWindow(page('main'));
  await action('attach-main', {windowId: main});
  const mainId = (await action('list')).main.id;
  env.addTab(main, page('last-main-tab'));
  await action('activate', {layoutId: mainId});
  env.windows.delete(main);
  env.session.clear();
  assert.equal((await action('list')).active, null);

  const restored = env.createWindow(page('main'));
  env.addTab(restored, page('last-main-tab'));
  env.emit('windowCreated', env.windows.get(restored));
  assert.equal((await action('list')).active, mainId);
  await action('activate', {layoutId: mainId});
  assert.equal(env.windows.size, 1);

  const next = await openNamed(action, '临时', page('branch'));
  assert.ok(!env.windows.has(restored));
  await action('activate', {layoutId: mainId});
  assert.equal(env.windows.size, 1);
  assert.deepEqual(windowAt(env, 'main').tabs.map(tab => tab.url), [page('main'), page('last-main-tab')]);
  assert.equal((await action('list')).opened[next.layoutId], undefined);
});

test('upgrades an existing space from its latest state without bringing template tabs back', async () => {
  const env = setup();
  await import('../background.mjs?legacy-state');
  const action = actions(env);
  const mainWindow = env.createWindow(page('main'));
  const work = env.createWindow(page('latest-work'));
  const main = {...blankWindow(), tabs: [{url: page('main')}]};
  const oldTemplate = {...blankWindow(), tabs: [{url: page('discarded-template-tab')}]};
  const latestWork = {...oldTemplate, tabs: [{url: page('latest-work')}]};
  await env.local.set({chromeWorkspaceV1: {
    layouts: [{id: 'work', name: '开发', windows: [oldTemplate], recent: [latestWork]}],
    main: {id: 'main-space', windows: [main], focus: main.id}, undo: null,
  }});
  assert.deepEqual((await action('list')).opened, {'main-space': 1, work: 1});
  await action('activate', {layoutId: 'work'});
  assert.ok(!env.windows.has(mainWindow));
  assert.ok(env.windows.has(work));
  assert.ok(!windowAt(env, 'discarded-template-tab'));
  await action('activate', {layoutId: 'main-space'});
  assert.ok(!env.windows.has(work));
  assert.equal(env.windows.size, 1);
});

test('does not create a third copy when a legacy snapshot matches two indistinguishable windows', async () => {
  const env = setup();
  await import('../background.mjs?ambiguous-legacy');
  const action = actions(env);
  const first = env.createWindow(page('main'));
  const second = env.createWindow(page('main'));
  const main = {...blankWindow(), tabs: [{url: page('main')}]};
  await env.local.set({chromeWorkspaceV1: {layouts: [], main: {id: 'main-space', windows: [main]}}});
  assert.equal((await env.request('activate', {layoutId: 'main-space'})).ok, false);
  assert.equal(env.windows.size, 2);
  env.windows.delete(second);
  await action('activate', {layoutId: 'main-space'});
  assert.equal(env.windows.size, 1);
  assert.ok(env.windows.has(first));
});
