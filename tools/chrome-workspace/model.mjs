export const MAX_WINDOW_TABS = 200;
export const colors = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];
export const presets = {
  '整屏': [0, 0, 1, 1],
  '左半': [0, 0, .5, 1],
  '右半': [.5, 0, .5, 1],
  '上半': [0, 0, 1, .5],
  '下半': [0, .5, 1, .5],
  '左侧 ⅔': [0, 0, 2 / 3, 1],
  '右侧 ⅓': [2 / 3, 0, 1 / 3, 1],
};
export const id = () => crypto.randomUUID();

export function webUrl(value) {
  if (typeof value !== 'string' || value.length > 8192) return null;
  try {
    const url = new URL(value.trim());
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    for (const key of [...url.searchParams.keys(), ...new URLSearchParams(url.hash.slice(1)).keys()]) {
      if (/^(code|access_token|refresh_token|id_token|client_secret|samlresponse|session_token)$/i.test(key)) return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

export function blankWindow() {
  return {
    id: id(), monitorId: null, monitorRole: 'primary', rect: [...presets['整屏']],
    state: 'normal', groups: [], tabs: [],
  };
}

export function cleanWindows(input) {
  if (!Array.isArray(input) || !input.length || input.length > 30) {
    throw new Error('每个布局需要 1 到 30 扇窗口。');
  }
  const usedIds = new Set();
  return input.map(window => {
    const validId = typeof window.id === 'string' && /^[0-9a-f-]{36}$/i.test(window.id);
    const windowId = validId && !usedIds.has(window.id) ? window.id : id();
    usedIds.add(windowId);
    const groups = (window.groups ?? []).slice(0, 100).map(g => ({
      id: String(g.id),
      title: String(g.title ?? '').slice(0, 80),
      color: colors.includes(g.color) ? g.color : 'grey',
      collapsed: Boolean(g.collapsed),
    }));
    const groupIds = new Set(groups.map(g => g.id));
    if (!Array.isArray(window.tabs) || !window.tabs.length || window.tabs.length > MAX_WINDOW_TABS) {
      throw new Error('每扇窗口需要 1 到 200 个标签。');
    }
    const tabs = window.tabs.map(tab => {
      const url = webUrl(tab.url);
      if (!url) throw new Error('请检查网址。请使用完整的 http 或 https 网址，并移除登录回调参数。');
      return {
        url, title: String(tab.title ?? '').slice(0, 300), pinned: Boolean(tab.pinned),
        active: Boolean(tab.active), group: !tab.pinned && groupIds.has(tab.group) ? tab.group : null,
      };
    });
    const active = Math.max(0, tabs.findIndex(tab => tab.active));
    tabs.forEach((tab, index) => { tab.active = index === active; });
    const ordered = tabs.filter(tab => tab.pinned);
    const usedGroups = new Set();
    for (const tab of tabs.filter(tab => !tab.pinned)) {
      if (!tab.group) ordered.push(tab);
      else if (!usedGroups.has(tab.group)) {
        usedGroups.add(tab.group);
        ordered.push(...tabs.filter(member => member.group === tab.group));
      }
    }
    const rect = window.rect;
    if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite)
        || rect[0] < 0 || rect[1] < 0 || rect[2] < .05 || rect[3] < .05
        || rect[0] + rect[2] > 1.001 || rect[1] + rect[3] > 1.001) {
      throw new Error('窗口尺寸或位置超出显示器范围。');
    }
    return {
      id: windowId, monitorId: typeof window.monitorId === 'string' ? window.monitorId : null,
      monitorRole: window.monitorRole === 'secondary' ? 'secondary' : 'primary',
      rect, state: window.state === 'maximized' ? 'maximized' : 'normal',
      tabs: ordered, groups: groups.filter((group, index) => groups.findIndex(g => g.id === group.id) === index),
    };
  });
}

const intersection = (a, b) => Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left))
  * Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function isFullArea(rect) {
  return presets['整屏'].every((part, index) => Math.abs(rect[index] - part) < .0001);
}

export function capturePlacement(window, displays, previous) {
  if (window.state === 'minimized' && previous) {
    const {monitorId, monitorRole, rect, state} = previous;
    return {monitorId, monitorRole, rect, state};
  }
  const display = [...displays].sort((a, b) => intersection(window, b.bounds) - intersection(window, a.bounds))[0];
  if (!display || !Number.isFinite(window.width) || !Number.isFinite(window.left)) {
    return {monitorId: null, monitorRole: 'primary', rect: [...presets['整屏']], state: 'normal'};
  }
  const area = display.workArea;
  // Window frames can straddle the work area edges by a few logical pixels.
  const relativeEdges = [window.left - area.left, window.top - area.top,
    window.left + window.width - (area.left + area.width),
    window.top + window.height - (area.top + area.height)];
  if (window.state === 'maximized' || relativeEdges.every(gap => Math.abs(gap) <= 12)) {
    return {monitorId: display.id, monitorRole: display.isPrimary ? 'primary' : 'secondary',
      rect: [...presets['整屏']], state: 'maximized'};
  }
  const width = clamp(window.width / area.width, .05, 1);
  const height = clamp(window.height / area.height, .05, 1);
  return {
    monitorId: display.id, monitorRole: display.isPrimary ? 'primary' : 'secondary',
    rect: [clamp((window.left - area.left) / area.width, 0, 1 - width),
      clamp((window.top - area.top) / area.height, 0, 1 - height), width, height],
    state: 'normal',
  };
}

export function planPlacement(windows, displays) {
  const primary = displays.find(d => d.isPrimary) ?? displays[0];
  const secondary = displays.find(d => d.id !== primary?.id);
  const singleMonitor = windows.length > 1 && windows.some(w => w.monitorRole === 'secondary') && !secondary;
  return windows.map((window, index) => {
    const display = displays.find(d => d.id === window.monitorId)
      ?? (window.monitorRole === 'secondary' ? secondary : primary) ?? primary;
    const maximize = window.state === 'maximized' || isFullArea(window.rect);
    if (!display) return {bounds: {}, state: maximize ? 'maximized' : 'normal'};
    const area = display.workArea;
    const slots = Math.min(windows.length, area.width >= 1550 ? 3 : 2);
    const rect = singleMonitor ? [(index % slots) / slots, 0, 1 / slots, 1] : window.rect;
    const [x, y, w, h] = rect;
    // Older saved layouts may include a small margin around a work-area-sized window.
    const closeToFullArea = [x * area.width, y * area.height, (1 - x - w) * area.width,
      (1 - y - h) * area.height].every(gap => Math.abs(gap) <= 12);
    if (!singleMonitor && (maximize || closeToFullArea)) return {bounds: {...area}, state: 'maximized'};
    const width = clamp(Math.round(w * area.width), Math.min(480, area.width), area.width);
    const height = clamp(Math.round(h * area.height), Math.min(300, area.height), area.height);
    return {
      bounds: {
        left: area.left + clamp(Math.round(x * area.width), 0, area.width - width),
        top: area.top + clamp(Math.round(y * area.height), 0, area.height - height), width, height,
      },
      state: 'normal',
    };
  });
}

export function missingTabs(actual, desired) {
  const count = new Map();
  for (const tab of actual) {
    const url = webUrl(tab.pendingUrl || tab.url);
    if (url) count.set(url, (count.get(url) ?? 0) + 1);
  }
  return desired.filter(tab => {
    const available = count.get(tab.url) ?? 0;
    if (!available) return true;
    count.set(tab.url, available - 1);
    return false;
  });
}
