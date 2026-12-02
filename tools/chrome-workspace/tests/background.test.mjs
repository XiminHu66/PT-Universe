import assert from 'node:assert/strict';
import test from 'node:test';
import {blankWindow} from '../model.mjs';

function setup() {
  const listeners = {};
  const windows = new Map();
  const groups = new Map();
  let nextId = 1;
  let deniedRemoval = null;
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
      create: async ({url, focused, type, ...bounds}) => ({id: createWindow(url, bounds)}),
      update: async (id, settings) => {
        if (settings.focused) windows.forEach(window => { window.focused = false; });
        return clone(Object.assign(windows.get(id), settings));
      },
      remove: async id => {
        if (id === deniedRemoval) throw new Error('Test: removal denied');
        windows.delete(id);
      },
      onRemoved: event('windowRemoved'), onBoundsChanged: event('bounds'), onFocusChanged: event('focus'),
    },
    tabs: {
      query: async ({windowId}) => clone(windows.get(windowId).tabs),
      create: async ({windowId, ...params}) => clone(makeTab(windowId, true, params)),
      update: async (id, settings) => {
        const tab = allTabs().find(candidate => candidate.id === id);
        if (settings.active) windows.get(tab.windowId).tabs.forEach(other => { other.active = false; });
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
    local, session, windows, groups, request, createWindow,
    addTab: (id, url) => makeTab(id, true, {url}),
    rejectRemoval: id => { deniedRemoval = id; },
  };
}

test('serializes switching, preserves live windows, and only closes the current layout after a durable snapshot', async () => {
  const env = setup();
  await import('../background.mjs?integration');
  const action = async (type, payload) => {
    const response = await env.request(type, payload);
    assert.equal(response.ok, true, response.error);
    return response.result;
  };

  const a = env.createWindow('https://example.com/invest');
  const normal = env.createWindow('https://example.com/ordinary');
  const [captured] = await action('collect', {selected: [a]});
  const invest = await action('save', {name: '投资', windows: [captured.definition],
    bindings: [{slot: captured.definition.id, windowId: a}]});
  const devWindow = {...blankWindow(), tabs: [
    {url: 'https://example.com/dev', pinned: true},
    {url: 'https://example.com/dev', group: 'research'},
  ], groups: [{id: 'research', color: 'green', title: 'Research'}]};
  const devSecond = {...blankWindow(), monitorRole: 'secondary', tabs: [{url: 'https://example.com/github'}]};
  const dev = await action('save', {name: '开发', windows: [devWindow, devSecond]});
  await Promise.all([
    action('activate', {layoutId: dev.layoutId}),
    action('activate', {layoutId: dev.layoutId}),
  ]);
  const browserDev = [...env.windows.values()].find(window => window.tabs[0].url.endsWith('/dev'));
  assert.equal(env.windows.size, 4);
  assert.equal(browserDev.tabs.length, 2);
  const browserSecond = [...env.windows.values()].find(window => window.tabs[0].url.endsWith('/github'));
  assert.ok(browserSecond);
  assert.ok(browserSecond.left > browserDev.left);
  assert.equal(env.windows.get(a).state, 'minimized');
  assert.equal(env.windows.get(normal).state, 'normal');
  assert.equal(browserDev.tabs[0].pinned, true);
  assert.equal(env.groups.get(browserDev.tabs[1].groupId).title, 'Research');

  env.addTab(a, 'https://example.com/one-off');
  await action('activate', {layoutId: invest.layoutId});
  assert.equal(env.windows.get(a).tabs[1].url, 'https://example.com/one-off');
  assert.equal(env.windows.get(browserSecond.id).state, 'minimized');

  env.local.reject(true);
  const failed = await env.request('close', {layoutId: invest.layoutId});
  assert.equal(failed.ok, false);
  assert.ok(env.windows.has(a));
  assert.ok(env.windows.has(normal));
  env.local.reject(false);

  env.rejectRemoval(a);
  const partial = await action('close', {layoutId: invest.layoutId});
  assert.ok(partial.warnings.length > 0);
  assert.ok(env.windows.has(a));
  assert.equal((await action('list')).opened[invest.layoutId], 1);
  env.rejectRemoval(null);

  await action('close', {layoutId: invest.layoutId});
  assert.ok(!env.windows.has(a));
  assert.ok(env.windows.has(browserDev.id));
  assert.ok(env.windows.has(normal));
  await action('undo');
  const restored = [...env.windows.values()].find(window => window.tabs[0].url.endsWith('/invest'));
  assert.ok(restored);
  assert.equal(restored.tabs[1].url, 'https://example.com/one-off');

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
  assert.equal(env.windows.size, 4);
  assert.equal((await action('list')).active, invest.layoutId);
});
