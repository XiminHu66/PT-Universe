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
    system: {display: {getInfo: async () => {
      const bounds = {left: 0, top: 0, width: 1920, height: 1080};
      return [{id: 'main', isPrimary: true, bounds, workArea: bounds}];
    }}},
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
      onRemoved: event('windowRemoved'), onBoundsChanged: event('bounds'), onFocusChanged: event('focus'),
    },
    tabs: {
      query: async ({windowId}) => clone(windows.get(windowId).tabs),
      create: async ({windowId, ...params}) => clone(makeTab(windowId, true, params)),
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

async function capture(action, name, windowId) {
  const [captured] = await action('collect', {selected: [windowId]});
  return action('save', {name, windows: [captured.definition],
    bindings: [{slot: captured.definition.id, windowId}]});
}

test('saves and closes the previous layout before opening the next, then restores it without affecting ordinary windows', async () => {
  const env = setup();
  await import('../background.mjs?switch');
  const action = actions(env);
  const a = env.createWindow(page('invest'));
  const normal = env.createWindow(page('ordinary'));
  const invest = await capture(action, '投资', a);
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
  const prompt = await action('activate', {layoutId: invest.layoutId});
  assert.equal(prompt.conflicts[0].matches[0].id, restored.id);
  const invalid = await env.request('activate', {
    layoutId: invest.layoutId, matchPolicy: 'select', selected: {[prompt.conflicts[0].slot]: normal},
  });
  assert.equal(invalid.ok, false);
  await action('activate', {
    layoutId: invest.layoutId, matchPolicy: 'select', selected: {[prompt.conflicts[0].slot]: restored.id},
  });
  assert.equal(env.windows.size, 2);
  assert.equal((await action('list')).active, invest.layoutId);
});

test('uses an empty bridge when switching would otherwise close every Chrome window', async () => {
  const env = setup();
  await import('../background.mjs?bridge');
  const action = actions(env);
  const a = env.createWindow(page('invest'));
  const invest = await capture(action, '投资', a);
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
  const a = env.createWindow(page('invest'));
  const normal = env.createWindow(page('ordinary'));
  const invest = await capture(action, '投资', a);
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
  assert.equal((await env.request('attach-main', {windowId: ordinary})).ok, false);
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

test('returning main space asks before adopting Chrome-restored windows and protects unsupported tabs', async () => {
  const env = setup();
  await import('../background.mjs?main-reassociate');
  const action = actions(env);
  const a = env.createWindow(page('main'));
  await action('attach-main', {windowId: a});
  const mainId = (await action('list')).main.id;
  const work = await action('save', {name: '研究', windows: [{...blankWindow(), tabs: [{url: page('research')}]}]});
  env.session.clear();
  const conflict = await action('activate', {layoutId: mainId});
  assert.equal(conflict.conflicts[0].matches[0].id, a);
  await action('activate', {layoutId: mainId, matchPolicy: 'select', selected: {[conflict.conflicts[0].slot]: a}});
  assert.equal(env.windows.size, 1);

  const unsupported = env.addTab(a, 'file:///private/draft.pdf');
  const blocked = await env.request('activate', {layoutId: work.layoutId});
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /无法恢复/);
  assert.deepEqual(env.events, []);
  assert.ok(env.windows.has(a));

  env.windows.get(a).tabs = env.windows.get(a).tabs.filter(tab => tab.id !== unsupported.id);
  env.addTab(a, 'chrome://newtab/');
  env.local.reject(true);
  assert.equal((await env.request('activate', {layoutId: work.layoutId})).ok, false);
  assert.deepEqual(env.events, []);
  env.local.reject(false);
  await action('activate', {layoutId: work.layoutId});
  assert.ok(!env.windows.has(a));
  assert.ok(windowAt(env, 'research'));
});
