import {MAX_WINDOW_TABS, blankWindow, capturePlacement, cleanWindows, id, planPlacement, webUrl} from './model.mjs';

const LOCAL_KEY = 'chromeWorkspaceV1';
const SESSION_KEY = 'chromeWorkspaceLiveV1';
const TRACKING_KEY = 'chromeWorkspaceTrackingV2';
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
const tabUrl = tab => webUrl(tab.pendingUrl || tab.url);
const windowsOf = context => [...context.db.layouts, context.db.main].filter(Boolean);
const tabsForTracking = window => window.tabs.flatMap(tab => {
  const url = tabUrl(tab);
  return url ? [{id: tab.id, url}] : [];
});
const signature = tabs => JSON.stringify(tabs.map(tab => tab.url));

async function saveLive(context, windows) {
  await chrome.storage.session.set({[SESSION_KEY]: context.live});
  const current = new Map((windows ?? await normalWindows()).map(window => [window.id, window]));
  const records = Object.entries(context.live.windows).flatMap(([layoutId, slots]) =>
    Object.entries(slots).flatMap(([slot, windowId]) => {
      const window = current.get(windowId);
      if (!window) return [];
      return [{layoutId, slot, windowId, tabs: tabsForTracking(window)}];
    }));
  const ambiguous = (context.live.ambiguous ?? []).filter(entry =>
    !owned(context, entry.id) && current.has(entry.id) && signature(tabsForTracking(current.get(entry.id))) === entry.key);
  context.live.ambiguous = ambiguous;
  const waiting = (context.live.recovery ?? []).filter(entry =>
    layoutOf(context, entry.layoutId)?.windows.some(window => window.id === entry.slot)
    && !records.some(record => record.layoutId === entry.layoutId && record.slot === entry.slot));
  const tracking = {active: context.live.active ?? (waiting.length ? context.tracking?.active : null),
    records: [...records, ...waiting], ambiguous};
  if (JSON.stringify(tracking) !== JSON.stringify(context.tracking)) {
    await chrome.storage.local.set({[TRACKING_KEY]: tracking});
    context.tracking = tracking;
  }
}

function recoverWindows(context) {
  const records = context.live.recovery;
  const candidates = context.windows.map(window => ({id: window.id, tabs: tabsForTracking(window)}));
  const assigned = new Set(candidates.filter(window => owned(context, window.id)).map(window => window.id));
  const matched = new Set();
  const assign = (record, window) => {
    handles(context, record.layoutId)[record.slot] = window.id;
    assigned.add(window.id);
    matched.add(record);
  };

  const valid = records.filter(record => context.live.windows[record.layoutId]?.[record.slot] == null
    && layoutOf(context, record.layoutId)?.windows.some(window => window.id === record.slot));
  for (const record of valid) {
    const window = candidates.find(candidate => candidate.id === record.windowId && !assigned.has(candidate.id)
      && candidate.tabs.some(tab => record.tabs.some(anchor => tab.id === anchor.id && tab.url === anchor.url && tab.url !== 'about:blank')));
    if (window) assign(record, window);
  }
  const unresolved = valid.filter(record => !matched.has(record) && record.tabs.some(tab => tab.url !== 'about:blank'));
  for (const record of unresolved) {
    const key = signature(record.tabs);
    const matches = candidates.filter(window => !assigned.has(window.id) && signature(window.tabs) === key);
    const competing = unresolved.filter(other => signature(other.tabs) === key);
    const preferred = context.live.recoveryActive;
    const preferredSlots = competing.filter(other => other.layoutId === preferred);
    if (matches.length === 1 && (competing.length === 1 || (preferredSlots.length === 1 && preferredSlots[0] === record))) {
      assign(record, matches[0]);
    }
  }
  const uncertain = new Set(unresolved.filter(record => !matched.has(record)).map(record => signature(record.tabs)));
  context.live.ambiguous = candidates.filter(window => !assigned.has(window.id) &&
    (uncertain.has(signature(window.tabs)) || context.tracking?.ambiguous?.some(entry => entry.id === window.id
      && entry.key === signature(window.tabs))))
    .map(window => ({id: window.id, key: signature(window.tabs)}));
  context.live.recovery = valid.filter(record => !matched.has(record));
  if (!context.live.recovery.length) delete context.live.recovery;
  const openIds = Object.keys(context.live.windows);
  const focusedOwner = owned(context, context.windows.find(window => window.focused)?.id);
  context.live.active = openIds.find(layoutId => layoutId === context.live.recoveryActive)
    ?? context.live.active ?? focusedOwner ?? openIds[0] ?? null;
}

async function load() {
  const [local, trackingStore, session, windows] = await Promise.all([
    chrome.storage.local.get(LOCAL_KEY), chrome.storage.local.get(TRACKING_KEY),
    chrome.storage.session.get(SESSION_KEY), normalWindows(),
  ]);
  const db = local[LOCAL_KEY] ?? {layouts: [], undo: null};
  let migrated = false;
  for (const layout of [...db.layouts, db.main].filter(Boolean)) {
    if (Object.hasOwn(layout, 'recent')) {
      layout.windows = layout.recent ?? layout.windows;
      delete layout.recent;
      migrated = true;
    }
  }
  const original = session[SESSION_KEY];
  const live = original ?? {windows: {}, active: null};
  const closedSlots = new Map();
  const context = {db, live, windows, closedSlots, tracking: trackingStore[TRACKING_KEY]};
  if (migrated) await saveLocal(context);
  if (!original) {
    live.recovery = context.tracking?.records ?? windowsOf(context).flatMap(layout =>
      layout.windows.map(window => ({layoutId: layout.id, slot: window.id, tabs: window.tabs})));
    live.recoveryActive = context.tracking?.active ?? (context.tracking ? null : MAIN_ID);
  }

  const real = new Set(windows.map(window => window.id));
  for (const [layoutId, slots] of Object.entries(live.windows)) {
    const knownSlots = new Set(layoutOf(context, layoutId)?.windows.map(window => window.id));
    const closed = new Set();
    for (const [slot, windowId] of Object.entries(slots)) {
      if (!real.has(windowId) && knownSlots.has(slot)) closed.add(slot);
      if (!real.has(windowId) || !knownSlots.has(slot)) delete slots[slot];
    }
    if (closed.size) closedSlots.set(layoutId, closed);
    if (!Object.keys(slots).length) delete live.windows[layoutId];
  }
  if (!live.windows[live.active]) live.active = Object.keys(live.windows)[0] ?? null;
  if (!original || live.recovery?.length) {
    const before = JSON.stringify(live);
    if (live.recovery?.length) recoverWindows(context);
    if (!original || before !== JSON.stringify(live)) await saveLive(context, windows);
  }
  return context;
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
  const closed = context.closedSlots.get(layout.id) ?? new Set();
  const checkpoints = new Map();
  const captured = [];
  for (const baseline of layout.windows) {
    if (closed.has(baseline.id)) continue;
    const window = windows.find(candidate => candidate.id === slots[baseline.id]);
    if (!window) {
      // Missing slots that the switch itself closed or has yet to reopen are recoverable.
      if (slots[baseline.id] == null) captured.push(baseline);
      else delete slots[baseline.id];
      continue;
    }
    const saved = await captureWindow(window, screenInfo, baseline);
    checkpoints.set(window.id, saved);
    if (saved && baseline.monitorRole === 'secondary' && !screenInfo.some(display => !display.isPrimary)) {
      const {monitorId, monitorRole, rect, state} = baseline;
      Object.assign(saved, {monitorId, monitorRole, rect, state});
    }
    captured.push(saved ?? baseline);
    if (window.focused) layout.focus = baseline.id;
  }
  if (checkpoints.size) {
    layout.windows = captured;
    if (!captured.some(window => window.id === layout.focus)) layout.focus = null;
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

async function addWindow(context, layout, window, screenInfo) {
  const slots = handles(context, layout.id);
  const key = signature(tabsForTracking(window));
  const matching = layout.windows.filter(definition => slots[definition.id] == null && signature(definition.tabs) === key);
  if (!matching.length && layout.windows.length >= 30) throw new Error('一个空间最多可追踪 30 扇窗口。');
  const previous = matching.length === 1 ? matching[0] : null;
  const definition = await captureWindow(window, screenInfo, previous);
  if (!definition) throw new Error('请先在这个窗口打开一个普通网页。');
  if (previous) layout.windows[layout.windows.indexOf(previous)] = definition;
  else layout.windows.push(definition);
  if (window.focused || !layout.focus) layout.focus = definition.id;
  slots[definition.id] = window.id;
}

async function attachWindow(context, layoutId, windowId) {
  const window = context.windows.find(candidate => candidate.id === windowId);
  const owner = owned(context, windowId);
  if (owner === layoutId) return {};
  if (!window || owner) throw new Error('请在未被其他空间追踪的普通 Chrome 窗口中操作。');
  const layout = layoutOf(context, layoutId) ?? (layoutId === MAIN_ID ? {id: MAIN_ID, windows: [], focus: null} : null);
  if (!layout) throw new Error('找不到要加入的空间。');
  const screenInfo = await displays();
  if (Object.keys(context.live.windows[layout.id] ?? {}).length) {
    await snapshot(context, layout, context.windows, screenInfo);
  }
  await addWindow(context, layout, window, screenInfo);
  if (layoutId === MAIN_ID) context.db.main = layout;
  await saveLocal(context);
  if (!context.live.active) context.live.active = layoutId;
  await saveLive(context);
  return {};
}

function ensureCanClose(context, layout, windows) {
  const tracked = new Set(Object.values(handles(context, layout.id)));
  const ownUrl = chrome.runtime.getURL('');
  const blocked = windows.some(window => tracked.has(window.id) && window.tabs.some(tab => {
    const url = tab.pendingUrl || tab.url;
    return !tabUrl(tab) && url && !url.startsWith(ownUrl);
  }));
  if (blocked) throw new Error('这个空间有无法恢复的标签，请先将它移出空间或关闭后再切换。');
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
    const baseline = layout && layout.windows.find(window => window.id === slot);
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
        return url && url !== 'about:blank' ? [{id: tab.id, title: tab.title, url, active: tab.active}] : [];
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
  if (!existing) {
    const layout = {id: id(), name, windows, focus: null};
    context.db.layouts.push(layout);
    if (request.open && Array.isArray(request.members)) {
      const claimed = new Set();
      for (const {slot, windowId} of request.members) {
        const window = context.windows.find(candidate => candidate.id === windowId);
        const definition = windows.find(candidate => candidate.id === slot);
        if (!window || !definition || owned(context, windowId) || claimed.has(windowId)) continue;
        if (signature(tabsForTracking(window)) !== signature(definition.tabs)) continue;
        handles(context, layout.id)[slot] = windowId;
        claimed.add(windowId);
      }
    }
    await saveLocal(context);
    if (context.live.windows[layout.id]) await saveLive(context);
    return request.open ? activate(context, {layoutId: layout.id}) : {layoutId: layout.id};
  }

  const live = context.live.windows[existing.id];
  if (live && Object.keys(live).length && request.open) {
    const result = await activate(context, {layoutId: existing.id, replacement: {name, windows}});
    return {...result, layoutId: existing.id};
  }
  existing.name = name;
  // An open space continues tracking its live tabs. The editor can explicitly apply changes.
  if (!live || !Object.keys(live).length) {
    existing.windows = windows;
    if (!windows.some(window => window.id === existing.focus)) existing.focus = null;
  }
  await saveLocal(context);
  return request.open ? activate(context, {layoutId: existing.id}) : {layoutId: existing.id};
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
  if (!layout) throw new Error('找不到要打开的空间。');
  if (context.live.ambiguous?.some(entry => !owned(context, entry.id)
      && context.windows.some(window => window.id === entry.id && signature(tabsForTracking(window)) === entry.key))) {
    throw new Error('发现旧版留下的同内容窗口。请在该窗口点「加入当前窗口」，或关闭多余窗口后再切换。');
  }
  const slots = handles(context, layout.id);
  const screenInfo = await displays();
  const current = context.windows;
  const closing = windowsOf(context).filter(space =>
    (space.id !== layout.id || request.replacement) && Object.keys(context.live.windows[space.id] ?? {}).length);
  const warnings = [];
  let bridgeId;
  try {
    if (closing.length) {
      const checkpoints = new Map();
      for (const space of closing) {
        ensureCanClose(context, space, current);
        const saved = await snapshot(context, space, current, screenInfo);
        if ([...saved.values()].some(window => !window)) throw new Error('有窗口无法保存，切换已暂停。');
        checkpoints.set(space.id, saved);
      }
      if (request.type !== 'undo') {
        const previous = closing.find(space => space.id === context.live.active) ?? closing[0];
        context.db.undo = {layoutId: previous.id};
      }
      await saveLocal(context);
      const closingIds = new Set([...checkpoints.values()].flatMap(saved => [...saved.keys()]));
      if (closingIds.size && current.every(window => closingIds.has(window.id))) {
        bridgeId = (await chrome.windows.create({url: 'about:blank', focused: false, type: 'normal'}))?.id;
        if (bridgeId == null) throw new Error('Chrome 未能打开用于切换的窗口。');
      }
      for (const space of closing) warnings.push(...await closeWindows(context, space.id, checkpoints.get(space.id)));
      if (closing.some(space => Object.keys(handles(context, space.id)).length)) {
        throw new Error(warnings.join(' ') || '旧空间仍有窗口打开，请处理后重试。');
      }
    }

    if (request.replacement) {
      Object.assign(layout, request.replacement);
      layout.focus = null;
      await saveLocal(context);
    } else if (Object.keys(slots).length) {
      await snapshot(context, layout, current, screenInfo);
      await saveLocal(context);
    }

    delete context.live.recovery;
    delete context.live.recoveryActive;
    context.live.active = layout.id;
    await saveLive(context);
    const definitions = layout.windows;
    const placements = planPlacement(definitions, screenInfo);
    for (const [index, definition] of definitions.entries()) {
      const windowId = slots[definition.id];
      if (windowId == null) {
        await createWindow(context, layout.id, definition, placements[index], warnings, bridgeId);
        bridgeId = undefined;
      } else if (request.mode === 'arrange' || current.find(window => window.id === windowId)?.state === 'minimized') {
        await arrange(windowId, placements[index], warnings);
      }
    }
    const target = slots[layout.focus] ?? slots[definitions[0].id];
    if (layout.id === MAIN_ID) await deliverMainPages(context, layout, target, screenInfo, warnings);
    await chrome.windows.update(target, {focused: true});
    await saveLive(context);
    return {layoutId: layout.id, warnings: [...new Set(warnings)]};
  } finally {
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
  ensureCanClose(context, layout, current);
  const checkpoints = await checkpoint(context, layout, current, await displays());
  return {warnings: await closeWindows(context, layoutId, checkpoints)};
}

async function dispatch(request) {
  const context = await load();
  switch (request.type) {
    case 'list':
      return list(context);
    case 'attach-main':
      return attachWindow(context, MAIN_ID, request.windowId);
    case 'attach-window':
      return attachWindow(context, request.layoutId, request.windowId);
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
      const copy = {...original, id: id(), name: (original.name + '（副本）').slice(0, 60)};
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
        windows: cleanWindows(layout.windows), focus: null,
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

chrome.windows.onCreated.addListener(window => {
  if (window.incognito || window.type !== 'normal') return;
  queue(async () => {
    const context = await load();
    const layout = layoutOf(context, context.live.active);
    const created = context.windows.find(candidate => candidate.id === window.id);
    if (!layout || !created || owned(context, created.id) || context.live.recovery?.length || !created.tabs.some(tabUrl)) return;
    if (layout.windows.length >= 30) return;
    await addWindow(context, layout, created, await displays());
    await saveLocal(context);
    await saveLive(context, context.windows);
  }).catch(error => console.warn('Chrome 布局：追踪新窗口失败', error));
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
      await saveLive(context, context.windows);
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
