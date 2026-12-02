import {MAX_WINDOW_TABS, blankWindow, capturePlacement, cleanWindows, id, missingTabs, planPlacement, webUrl} from './model.mjs';

const LOCAL_KEY = 'chromeWorkspaceV1';
const SESSION_KEY = 'chromeWorkspaceLiveV1';
const MAIN_ID = 'main-space';
let pending = Promise.resolve();
let refreshTimer;

function queue(work) {
  const result = pending.then(work);
  pending = result.catch(() => {});
  return result;
}

const normalWindows = async () => (await chrome.windows.getAll({windowTypes: ['normal'], populate: true}))
  .filter(window => !window.incognito);
const displays = () => chrome.system.display.getInfo();
const layoutOf = ({db}, layoutId) => layoutId === MAIN_ID ? db.main : db.layouts.find(layout => layout.id === layoutId);
const handles = (context, layoutId) => context.live.windows[layoutId] ??= {};
const owned = (context, windowId) => Object.entries(context.live.windows)
  .find(([, slots]) => Object.values(slots).includes(windowId))?.[0];
const saveLocal = context => chrome.storage.local.set({[LOCAL_KEY]: context.db});
const saveLive = context => chrome.storage.session.set({[SESSION_KEY]: context.live});
const tabUrl = tab => webUrl(tab.pendingUrl || tab.url);

async function load() {
  const [local, session, windows] = await Promise.all([
    chrome.storage.local.get(LOCAL_KEY), chrome.storage.session.get(SESSION_KEY), normalWindows(),
  ]);
  const db = local[LOCAL_KEY] ?? {layouts: [], undo: null};
  const live = session[SESSION_KEY] ?? {windows: {}, active: null};
  const real = new Set(windows.map(window => window.id));
  const closedMainSlots = new Set();
  for (const [layoutId, slots] of Object.entries(live.windows)) {
    const knownSlots = new Set(layoutOf({db}, layoutId)?.windows.map(window => window.id));
    for (const [slot, windowId] of Object.entries(slots)) {
      if (!real.has(windowId) && layoutId === MAIN_ID && knownSlots.has(slot)) closedMainSlots.add(slot);
      if (!real.has(windowId) || !knownSlots.has(slot)) delete slots[slot];
    }
    if (!Object.keys(slots).length) delete live.windows[layoutId];
  }
  if (!live.windows[live.active]) live.active = null;
  return {db, live, windows, closedMainSlots};
}

async function captureWindow(window, screenInfo, previous) {
  const descriptors = (await chrome.tabGroups.query({windowId: window.id}))
    .map(group => ({id: String(group.id), title: group.title ?? '', color: group.color, collapsed: group.collapsed}));
  const groups = new Set(descriptors.map(group => group.id));
  const tabs = window.tabs.flatMap(tab => {
    const url = tabUrl(tab);
    if (!url) return [];
    const group = String(tab.groupId);
    return [{url, title: tab.title, pinned: tab.pinned, active: tab.active, group: groups.has(group) ? group : null}];
  });
  if (!tabs.length) return null;
  if (!tabs.some(tab => tab.active) && previous) {
    const prior = previous.tabs.findIndex(tab => tab.active);
    const priorUrl = previous.tabs[prior]?.url;
    const match = tabs[prior]?.url === priorUrl ? tabs[prior] : tabs.find(tab => tab.url === priorUrl);
    if (match) match.active = true;
  }
  return cleanWindows([{
    id: previous?.id ?? id(), ...capturePlacement(window, screenInfo, previous), tabs, groups: descriptors,
  }])[0];
}

async function snapshot(context, layout, windows, screenInfo) {
  const slots = handles(context, layout.id);
  const previous = new Map((layout.recent ?? layout.windows).map(window => [window.id, window]));
  const checkpoints = new Map();
  for (const template of layout.windows) {
    const window = windows.find(candidate => candidate.id === slots[template.id]);
    const baseline = previous.get(template.id) ?? template;
    const saved = window ? await captureWindow(window, screenInfo, baseline) : null;
    if (window) checkpoints.set(window.id, saved ?? (layout.id === MAIN_ID ? baseline : null));
    if (saved && layout.id === MAIN_ID && baseline.monitorRole === 'secondary'
        && !screenInfo.some(display => !display.isPrimary)) {
      const {monitorId, monitorRole, rect, state} = baseline;
      Object.assign(saved, {monitorId, monitorRole, rect, state});
    }
    previous.set(template.id, saved ?? baseline);
    if (window?.focused) layout.focus = template.id;
  }
  if (layout.id === MAIN_ID) {
    // Known live IDs disappear when the user closes windows. Preserve the last full snapshot
    // if none survive, so closing Chrome does not erase the main space.
    const closed = context.closedMainSlots;
    if (checkpoints.size) {
      for (const [slot, windowId] of Object.entries(slots)) {
        if (!checkpoints.has(windowId)) {
          closed.add(slot);
          delete slots[slot];
        }
      }
      layout.windows = layout.windows.filter(window => !closed.has(window.id));
      if (!layout.windows.some(window => window.id === layout.focus)) layout.focus = null;
    }
    layout.windows = layout.windows.map(window => previous.get(window.id));
  } else {
    layout.recent = layout.windows.map(template => previous.get(template.id));
  }
  return checkpoints;
}

async function list(context) {
  const screenInfo = await displays();
  return {
    layouts: context.db.layouts,
    main: context.db.main ? {
      id: MAIN_ID, windowCount: context.db.main.windows.length, pendingPages: context.db.main.inbox?.length ?? 0,
    } : null,
    active: context.live.active,
    opened: Object.fromEntries(Object.entries(context.live.windows).map(([key, slots]) => [key, Object.keys(slots).length])),
    undo: Boolean(context.db.undo),
    monitors: screenInfo.map(({id, name, isPrimary, bounds, workArea}) => ({id, name, isPrimary, bounds, workArea})),
    candidates: context.windows.filter(window => window.tabs.some(tabUrl))
      .sort((a, b) => Number(b.focused) - Number(a.focused))
      .map(window => ({
        id: window.id, focused: window.focused, owner: owned(context, window.id) ?? null,
        title: window.tabs.find(tab => tab.active && tabUrl(tab))?.title ?? window.tabs.find(tabUrl).title,
        count: window.tabs.filter(tabUrl).length, skipped: window.tabs.length - window.tabs.filter(tabUrl).length,
        ...capturePlacement(window, screenInfo),
      })),
  };
}

async function attachMainWindow(context, windowId) {
  const main = context.db.main;
  const window = context.windows.find(candidate => candidate.id === windowId);
  const owner = owned(context, windowId);
  if (owner === MAIN_ID) return {};
  if (!window || owner) throw new Error('请在未加入其他布局的普通 Chrome 窗口中操作。');
  if (main && context.live.active !== MAIN_ID) throw new Error('请先回到主空间，再添加窗口。');

  const screenInfo = await displays();
  if (main) await snapshot(context, main, context.windows, screenInfo);
  if (main?.windows.length >= 30) throw new Error('主空间最多可加入 30 扇窗口。');
  const definition = await captureWindow(window, screenInfo);
  if (!definition) throw new Error('请先在这个窗口打开一个普通网页。');
  const layout = main ?? {id: MAIN_ID, windows: [], focus: null};
  layout.windows.push(definition);
  layout.focus = definition.id;
  context.db.main = layout;
  await saveLocal(context);
  handles(context, MAIN_ID)[definition.id] = windowId;
  if (!context.live.active) context.live.active = MAIN_ID;
  await saveLive(context);
  return {};
}

async function saveMain(context) {
  const main = context.db.main;
  const slots = context.live.windows[MAIN_ID];
  if (!main || !slots || !Object.keys(slots).length) {
    throw new Error('请先回到主空间，再保存快照。');
  }
  await snapshot(context, main, context.windows, await displays());
  await saveLocal(context);
  if (context.closedMainSlots.size) await saveLive(context);
  return {};
}

async function resetMain(context, windowId) {
  const window = context.windows.find(candidate => candidate.id === windowId);
  if (!window) throw new Error('请在要设为主空间的普通 Chrome 窗口中操作。');
  const screenInfo = await displays();
  const owner = owned(context, windowId);
  const formerLayout = owner && owner !== MAIN_ID ? layoutOf(context, owner) : null;
  if (formerLayout) await snapshot(context, formerLayout, context.windows, screenInfo);
  const previous = context.db.main?.windows.find(definition => handles(context, MAIN_ID)[definition.id] === windowId);
  const definition = await captureWindow(window, screenInfo, previous);
  if (!definition) throw new Error('当前窗口没有可保存的网页。');
  context.db.main = {id: MAIN_ID, windows: [definition], focus: definition.id, inbox: context.db.main?.inbox ?? []};
  await saveLocal(context);

  if (formerLayout) {
    const slots = handles(context, owner);
    const assigned = Object.keys(slots).find(slot => slots[slot] === windowId);
    delete slots[assigned];
  }
  context.live.windows[MAIN_ID] = {[definition.id]: windowId};
  context.live.active = MAIN_ID;
  await saveLive(context);
  return {};
}

function ensureMainCanClose(context, windows) {
  const mainIds = new Set(Object.values(handles(context, MAIN_ID)));
  const ownUrl = chrome.runtime.getURL('');
  const hasUnsupported = windows.some(window => mainIds.has(window.id) && window.tabs.some(tab => {
    const url = tab.pendingUrl || tab.url;
    return !tabUrl(tab) && url !== 'about:blank' && !/^chrome:\/\/newtab\/?$/.test(url ?? '')
      && !url?.startsWith(ownUrl);
  }));
  if (hasUnsupported) {
    throw new Error('主空间有无法恢复的页面。请先把这些标签移到其他窗口，或自行关闭后再切换。');
  }
}

async function collect(context, selected) {
  if (!Array.isArray(selected) || !selected.length || selected.length > 30
      || new Set(selected).size !== selected.length) {
    throw new Error('请选择 1 到 30 扇要复制到新布局的窗口。');
  }
  const screenInfo = await displays();
  return Promise.all(selected.map(async windowId => {
    const candidate = context.windows.find(window => window.id === windowId);
    if (!candidate?.tabs.some(tabUrl)) throw new Error('窗口列表已变化，请刷新后重新选择。');
    const owner = owned(context, windowId);
    const slot = owner && Object.keys(context.live.windows[owner]).find(key => context.live.windows[owner][key] === windowId);
    const layout = owner && layoutOf(context, owner);
    const baseline = layout && (layout.recent ?? layout.windows).find(window => window.id === slot);
    const definition = await captureWindow(candidate, screenInfo, baseline);
    return {...definition, id: id()};
  }));
}

function branchPages(context, layoutId = context.live.active) {
  if (!context.db.main) throw new Error('请先设置主空间。');
  if (!layoutId || layoutId === MAIN_ID || layoutId !== context.live.active) {
    throw new Error('请先打开一个旁支布局。');
  }
  const tracked = new Set(Object.values(context.live.windows[layoutId] ?? {}));
  return {
    layoutId,
    windows: context.windows.filter(window => tracked.has(window.id)).map(window => ({
      id: window.id,
      tabs: window.tabs.flatMap(tab => {
        const url = tabUrl(tab);
        return url ? [{id: tab.id, title: tab.title, url, active: tab.active}] : [];
      }),
    })).filter(window => window.tabs.length),
  };
}

async function sendPagesToMain(context, request) {
  if (typeof request.layoutId !== 'string') throw new Error('请重新打开选页。');
  const source = branchPages(context, request.layoutId);
  const tabs = new Map(source.windows.flatMap(window => window.tabs.map(tab => [tab.id, tab])));
  const selection = request.pages;
  if (!Array.isArray(selection) || !selection.length) throw new Error('请选择要送回主空间的页面。');
  const ids = selection.map(tab => tab?.id);
  if (new Set(ids).size !== ids.length || selection.some(tab => typeof tab?.url !== 'string' || tabs.get(tab.id)?.url !== tab.url)) {
    throw new Error('标签已变化，请重新选择。');
  }
  const main = context.db.main;
  const inbox = main.inbox ?? [];
  const knownUrls = new Set([...inbox, ...main.windows.flatMap(window => window.tabs)].map(tab => tab.url));
  const added = [];
  for (const tabId of ids) {
    const {url, title} = tabs.get(tabId);
    if (knownUrls.has(url)) continue;
    added.push({url, title: String(title ?? '').slice(0, 300)});
    knownUrls.add(url);
  }
  if (inbox.length + added.length > MAX_WINDOW_TABS) {
    throw new Error('待接收列表已满，请先回到主空间接收页面。');
  }
  if (added.length) {
    main.inbox = [...inbox, ...added];
    await saveLocal(context);
  }
  return {added: added.length, skipped: ids.length - added.length};
}

async function save(context, request) {
  if (request.layoutId === MAIN_ID) throw new Error('主空间会自动保存。');
  const existing = layoutOf(context, request.layoutId);
  if (request.layoutId && !existing) throw new Error('该布局已删除，请刷新管理页。');
  const name = String(request.name ?? '').trim().slice(0, 60);
  if (!name) throw new Error('请填写布局名称。');
  const windows = cleanWindows(request.windows);
  const layout = {id: existing?.id ?? id(), name, windows, recent: null, focus: existing?.focus ?? null};
  if (existing) {
    const previous = new Map(existing.recent?.map(window => [window.id, window]) ?? []);
    layout.recent = windows.map(definition => {
      const recent = previous.get(definition.id);
      return recent ? {...definition, tabs: recent.tabs, groups: recent.groups} : definition;
    });
    context.db.layouts[context.db.layouts.indexOf(existing)] = layout;
  } else {
    context.db.layouts.push(layout);
  }
  await saveLocal(context);
  const liveSlots = context.live.windows[layout.id];
  if (liveSlots) {
    for (const slot of Object.keys(liveSlots)) {
      if (!windows.some(window => window.id === slot)) delete liveSlots[slot];
    }
    await saveLive(context);
  }
  return {layoutId: layout.id};
}

async function populate(windowId, definitions, warnings) {
  const tabIds = new Map();
  for (const tab of definitions) {
    try {
      const created = await chrome.tabs.create({windowId, url: tab.url, pinned: tab.pinned, active: false});
      tabIds.set(tab, created.id);
    } catch {
      warnings.push('有标签未能打开。');
    }
  }
  return tabIds;
}

async function restoreGroups(definition, tabIds, warnings) {
  for (const group of definition.groups) {
    const ids = definition.tabs.filter(tab => tab.group === group.id && tabIds.has(tab)).map(tab => tabIds.get(tab));
    if (!ids.length) continue;
    try {
      const groupId = await chrome.tabs.group({tabIds: ids});
      await chrome.tabGroups.update(groupId, {title: group.title, color: group.color, collapsed: group.collapsed});
    } catch {
      warnings.push('有标签组未能恢复。');
    }
  }
}

async function arrange(windowId, placement, warnings) {
  try {
    await chrome.windows.update(windowId, {state: 'normal'});
    if (Object.keys(placement.bounds).length) {
      const placed = await chrome.windows.update(windowId, placement.bounds);
      if (Object.entries(placement.bounds).some(([key, value]) => Math.abs(placed[key] - value) > 48)) {
        warnings.push('系统调整了部分窗口的实际位置或尺寸。');
      }
    }
    if (placement.state !== 'normal') await chrome.windows.update(windowId, {state: placement.state});
  } catch {
    warnings.push('有窗口未能按保存的位置排列。');
  }
}

async function emptyBridge(windowId) {
  if (windowId == null) return null;
  const window = await chrome.windows.get(windowId, {populate: true}).catch(() => null);
  const tab = window?.tabs[0];
  return window?.tabs.length === 1 && (tab.pendingUrl || tab.url) === 'about:blank' ? tab : null;
}

async function createWindow(context, layoutId, definition, placement, warnings, bridgeId) {
  const [first, ...rest] = definition.tabs;
  const blank = await emptyBridge(bridgeId);
  const window = blank
    ? {id: bridgeId}
    : await chrome.windows.create({url: first.url, focused: false, type: 'normal', ...placement.bounds});
  if (window?.id == null) throw new Error('Chrome 未能打开目标窗口。');
  if (blank) await chrome.tabs.update(blank.id, {url: first.url, pinned: first.pinned});
  handles(context, layoutId)[definition.id] = window.id;
  await saveLive(context);
  const [firstTab] = await chrome.tabs.query({windowId: window.id});
  if (!firstTab) throw new Error('目标窗口没有可用标签。');
  if (first.pinned && !blank) await chrome.tabs.update(firstTab.id, {pinned: true});
  const tabIds = await populate(window.id, rest, warnings);
  tabIds.set(first, firstTab.id);
  await restoreGroups(definition, tabIds, warnings);
  const activeTabId = tabIds.get(definition.tabs.find(tab => tab.active)) ?? firstTab.id;
  await chrome.tabs.update(activeTabId, {active: true});
  await arrange(window.id, placement, warnings);
  return window.id;
}

async function deliverMainPages(context, layout, target, screenInfo, warnings) {
  if (!layout.inbox?.length) return;
  const slots = new Set(Object.values(handles(context, MAIN_ID)));
  const windows = (await normalWindows()).filter(window => slots.has(window.id));
  windows.sort((a, b) => Number(b.id === target) - Number(a.id === target));
  const urls = new Set(windows.flatMap(window => window.tabs.map(tabUrl)));
  const pending = [];
  for (const tab of layout.inbox) {
    if (urls.has(tab.url)) continue;
    const destination = windows.find(window => window.tabs.length < MAX_WINDOW_TABS);
    if (!destination) {
      pending.push(tab);
      continue;
    }
    try {
      const created = await chrome.tabs.create({windowId: destination.id, url: tab.url, active: false});
      destination.tabs.push({...created, pendingUrl: tab.url});
      urls.add(tab.url);
    } catch {
      pending.push(tab);
    }
  }
  await snapshot(context, layout, windows, screenInfo);
  layout.inbox = pending;
  await saveLocal(context);
  if (pending.length) warnings.push(pending.length + ' 个页面待接收，稍后可再点「回到主空间」。');
}

async function activate(context, request) {
  const layout = layoutOf(context, request.layoutId);
  if (!layout) throw new Error('找不到要打开的空间或布局。');
  const slots = handles(context, layout.id);
  const screenInfo = await displays();
  if (layout.id === MAIN_ID && context.live.active === MAIN_ID) {
    await snapshot(context, layout, context.windows, screenInfo);
    await saveLocal(context);
  }
  if (request.mode === 'template' && Object.keys(slots).length) {
    throw new Error('请先关闭这个布局，再从模板打开。');
  }
  const fromTemplate = layout.id !== MAIN_ID && ['apply', 'arrange', 'template'].includes(request.mode);
  const source = fromTemplate ? layout.windows : (layout.recent ?? layout.windows);
  const templates = new Map(layout.windows.map(window => [window.id, window]));
  const definitions = source.map(window => {
    const template = templates.get(window.id) ?? window;
    return {...template, tabs: window.tabs, groups: window.groups};
  });
  const previous = context.live.active;
  const old = previous && previous !== layout.id ? layoutOf(context, previous) : null;
  const warnings = [];
  let bridgeId;
  try {
    if (old) {
      const current = await normalWindows();
      if (old.id === MAIN_ID) ensureMainCanClose(context, current);
      const checkpoints = await checkpoint(context, old, current, screenInfo, request.type !== 'undo');
      if ([...checkpoints.values()].some(saved => !saved)) {
        throw new Error('上一布局含有无法保存的窗口。请先检查这些窗口，再重新切换。');
      }
      if (checkpoints.size && current.every(window => checkpoints.has(window.id))) {
        // Keep Chrome running when the previous layout owns every browser window.
        bridgeId = (await chrome.windows.create({url: 'about:blank', focused: false, type: 'normal'}))?.id;
        if (bridgeId == null) throw new Error('Chrome 未能打开用于切换的窗口。');
      }
      warnings.push(...await closeWindows(context, old.id, checkpoints));
      if (Object.keys(handles(context, old.id)).length) {
        throw new Error(warnings.join(' ') || '上一布局仍有窗口打开，请处理后重试。');
      }
    }

    context.live.active = layout.id;
    await saveLive(context);
    const placements = planPlacement(definitions, screenInfo);
    for (const [index, definition] of definitions.entries()) {
      const windowId = slots[definition.id];
      if (windowId == null) {
        await createWindow(context, layout.id, definition, placements[index], warnings, bridgeId);
        bridgeId = undefined;
        continue;
      }
      const existing = await chrome.windows.get(windowId, {populate: true});
      if (fromTemplate && request.mode === 'apply') {
        const missing = missingTabs(existing.tabs, definition.tabs);
        const tabIds = await populate(windowId, missing, warnings);
        await restoreGroups(definition, tabIds, warnings);
      }
      if (fromTemplate || existing.state === 'minimized' || previous !== layout.id) {
        await arrange(windowId, placements[index], warnings);
      }
    }
    const target = slots[layout.focus] ?? slots[definitions[0].id];
    if (layout.id === MAIN_ID) await deliverMainPages(context, layout, target, screenInfo, warnings);
    await chrome.windows.update(target, {focused: true});
    return {warnings: [...new Set(warnings)]};
  } finally {
    // A blank bridge is only kept if it is Chrome's last window, so the popup can still retry.
    if (await emptyBridge(bridgeId) && (await normalWindows().catch(() => [])).some(window => window.id !== bridgeId)) {
      await chrome.windows.remove(bridgeId).catch(() => {});
    }
  }
}

async function checkpoint(context, layout, current, screenInfo, rememberUndo = true) {
  const checkpoints = await snapshot(context, layout, current, screenInfo);
  if (rememberUndo) context.db.undo = {layoutId: layout.id};
  await saveLocal(context);
  return checkpoints;
}

async function requestClose(windowId) {
  const accepted = await chrome.windows.remove(windowId).then(() => true, () => false);
  // Chromium can acknowledge remove() before the native window finishes closing.
  const retries = accepted ? 20 : 0;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (!await chrome.windows.get(windowId).catch(() => null)) return true;
    if (attempt < retries) await new Promise(resolve => setTimeout(resolve, 100));
  }
  return false;
}

async function closeWindows(context, layoutId, checkpoints) {
  const slots = handles(context, layoutId);
  const warnings = new Set();
  await Promise.all(Object.entries(slots).map(async ([slot, windowId]) => {
    if (!checkpoints.has(windowId)) {
      delete slots[slot];
      return;
    }
    // A manually repurposed window containing only unsupported pages cannot be recovered from a URL snapshot.
    if (!checkpoints.get(windowId)) {
      warnings.add('有窗口的页面无法保存，已保留该窗口。');
      return;
    }
    if (await requestClose(windowId)) {
      delete slots[slot];
    } else {
      warnings.add('有窗口仍打开，请检查网页的离开确认后重试。');
    }
  }));
  if (!Object.keys(slots).length && context.live.active === layoutId) context.live.active = null;
  await saveLive(context);
  return [...warnings];
}

async function close(context, layoutId) {
  const layout = layoutOf(context, layoutId);
  const slots = layout && handles(context, layoutId);
  if (!slots || !Object.keys(slots).length) throw new Error('这个布局目前没有打开的窗口。');
  const current = await normalWindows();
  if (layoutId === MAIN_ID) ensureMainCanClose(context, current);
  const checkpoints = await checkpoint(context, layout, current, await displays());
  return {warnings: await closeWindows(context, layoutId, checkpoints)};
}

async function dispatch(request) {
  const context = await load();
  switch (request.type) {
    case 'list':
      return list(context);
    case 'attach-main':
      return attachMainWindow(context, request.windowId);
    case 'save-main':
      return saveMain(context);
    case 'reset-main':
      return resetMain(context, request.windowId);
    case 'collect':
      return collect(context, request.selected);
    case 'branch-pages':
      return branchPages(context);
    case 'send-to-main':
      return sendPagesToMain(context, request);
    case 'save':
      return save(context, request);
    case 'activate':
      return activate(context, request);
    case 'close':
      return close(context, request.layoutId);
    case 'undo': {
      if (!context.db.undo) throw new Error('没有可撤销的布局操作。');
      const result = await activate(context, {...request, layoutId: context.db.undo.layoutId});
      context.db.undo = null;
      await saveLocal(context);
      return result;
    }
    case 'duplicate': {
      const original = layoutOf(context, request.layoutId);
      if (!original || original.id === MAIN_ID) throw new Error('找不到可复制的布局。');
      const copy = {...original, id: id(), name: (original.name + '（副本）').slice(0, 60), recent: null};
      context.db.layouts.push(copy);
      await saveLocal(context);
      return {layoutId: copy.id};
    }
    case 'delete':
      if (request.layoutId === MAIN_ID) throw new Error('主空间独立于已保存布局。');
      context.db.layouts = context.db.layouts.filter(layout => layout.id !== request.layoutId);
      if (context.db.undo?.layoutId === request.layoutId) context.db.undo = null;
      delete context.live.windows[request.layoutId];
      if (context.live.active === request.layoutId) context.live.active = null;
      await saveLocal(context);
      await saveLive(context);
      return {};
    case 'reorder': {
      const index = context.db.layouts.findIndex(layout => layout.id === request.layoutId);
      const next = index + (request.direction === -1 ? -1 : 1);
      if (index >= 0 && next >= 0 && next < context.db.layouts.length) {
        [context.db.layouts[index], context.db.layouts[next]] = [context.db.layouts[next], context.db.layouts[index]];
        await saveLocal(context);
      }
      return {};
    }
    case 'import': {
      if (request.document?.version !== 1 || !Array.isArray(request.document.layouts)
          || request.document.layouts.length > 50) throw new Error('此文件不是受支持的布局备份。');
      const layouts = request.document.layouts.map(layout => ({
        id: id(), name: String(layout.name || '导入布局').slice(0, 60),
        windows: cleanWindows(layout.windows), recent: null, focus: null,
      }));
      context.db.layouts.push(...layouts);
      await saveLocal(context);
      return {count: layouts.length};
    }
    default:
      throw new Error('无法识别此操作。');
  }
}

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return false;
  queue(() => dispatch(request)).then(result => respond({ok: true, result}), error => respond({ok: false, error: error.message}));
  return true;
});

function refresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    queue(async () => {
      const context = await load();
      const layouts = [...context.db.layouts, context.db.main]
        .filter(layout => layout && Object.keys(context.live.windows[layout.id] ?? {}).length);
      if (!layouts.length) return;
      const screenInfo = await displays();
      const previous = JSON.stringify(layouts);
      for (const layout of layouts) await snapshot(context, layout, context.windows, screenInfo);
      if (previous !== JSON.stringify(layouts)) await saveLocal(context);
      if (context.closedMainSlots.size) await saveLive(context);
    }).catch(error => console.warn('Chrome 布局：保存现场失败', error));
  }, 400);
}

for (const event of [
  chrome.tabs.onCreated, chrome.tabs.onRemoved, chrome.tabs.onMoved, chrome.tabs.onActivated,
  chrome.tabs.onAttached, chrome.tabs.onDetached, chrome.tabs.onReplaced, chrome.windows.onRemoved,
  chrome.windows.onBoundsChanged, chrome.windows.onFocusChanged, chrome.tabGroups.onCreated,
  chrome.tabGroups.onMoved, chrome.tabGroups.onRemoved, chrome.tabGroups.onUpdated,
]) {
  event.addListener(refresh);
}
chrome.tabs.onUpdated.addListener((_id, change) => {
  if (change.url || change.status === 'complete' || change.pinned !== undefined || change.groupId !== undefined) refresh();
});
