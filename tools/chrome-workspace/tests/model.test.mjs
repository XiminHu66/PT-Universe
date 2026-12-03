import assert from 'node:assert/strict';
import test from 'node:test';
import {blankWindow, capturePlacement, cleanWindows, missingTabs, planPlacement, presets, webUrl} from '../model.mjs';

const main = {
  id: 'main', isPrimary: true, bounds: {left: 0, top: 0, width: 1920, height: 1080},
  workArea: {left: 0, top: 32, width: 1920, height: 1048},
};
const left = {
  id: 'left', isPrimary: false, bounds: {left: -1280, top: -100, width: 1280, height: 1024},
  workArea: {left: -1280, top: -100, width: 1280, height: 984},
};
const tab = (number, extra = {}) => ({url: 'https://example.com/' + number, ...extra});

test('captures a negative-coordinate secondary display and maps its window back after a DPI change', () => {
  const original = {left: -1280, top: -100, width: 640, height: 984, state: 'normal'};
  const captured = capturePlacement(original, [main, left]);
  assert.equal(captured.monitorId, 'left');
  assert.deepEqual(captured.rect, presets['左半']);
  const resized = {...left, workArea: {left: -1600, top: 12, width: 1600, height: 900}};
  assert.deepEqual(planPlacement([captured], [main, resized])[0].bounds,
    {left: -1600, top: 12, width: 800, height: 900});
});

test('a missing secondary screen falls back without mutating original geometry', () => {
  const windows = [blankWindow(), {...blankWindow(), monitorId: 'left', monitorRole: 'secondary', state: 'maximized'}];
  const fallback = planPlacement(windows, [main]);
  assert.equal(fallback[0].bounds.width, fallback[1].bounds.left);
  assert.equal(fallback[1].state, 'normal');
  assert.equal(windows[1].monitorId, 'left');
  assert.equal(planPlacement(windows, [main, left])[1].state, 'maximized');
});

test('preserves repeated URLs, groups adjacent tabs, and keeps exactly one active tab', () => {
  const [window] = cleanWindows([{
    ...blankWindow(),
    tabs: [tab(1, {group: 'g', active: true}), tab(2), tab(1, {group: 'g'}),
      tab(3, {pinned: true, group: 'g', active: true})],
    groups: [{id: 'g', title: 'News', color: 'blue'}],
  }]);
  assert.deepEqual(window.tabs.map(item => item.url), [tab(3).url, tab(1).url, tab(1).url, tab(2).url]);
  assert.equal(window.tabs[0].group, null);
  assert.equal(window.tabs.filter(item => item.active).length, 1);
  assert.equal(window.tabs[1].active, true);
  assert.deepEqual(missingTabs([tab(1), tab(2)], [tab(1), tab(1), tab(2)]), [tab(1)]);
});

test('filters restricted schemes and token-bearing callbacks while retaining query and fragment on normal pages', () => {
  assert.equal(webUrl('chrome://settings'), null);
  assert.equal(webUrl('https://name:secret@example.com/'), null);
  assert.equal(webUrl('https://example.com/?code=secret'), null);
  assert.equal(webUrl('https://example.com/#access_token=secret'), null);
  assert.equal(webUrl('https://example.com/?ticker=NVDA#chart'), 'https://example.com/?ticker=NVDA#chart');
  assert.throws(() => cleanWindows([{...blankWindow(), tabs: [{url: 'javascript:alert(1)'}]}]), /网址/);
});

test('imported window IDs cannot shadow keys in the runtime ownership table', () => {
  const [window] = cleanWindows([{...blankWindow(), id: '__proto__', tabs: [tab(1)]}]);
  assert.notEqual(window.id, '__proto__');
});

test('maximizes full and near-full saved layouts on the intended display while split windows stay normal', () => {
  const onLeft = {...blankWindow(), monitorId: 'left', monitorRole: 'secondary'};
  const [full, almost, half] = planPlacement([
    onLeft, {...onLeft, rect: [.006, 0, .988, 1]}, {...onLeft, rect: presets['右半']},
  ], [main, left]);
  assert.deepEqual(full, {bounds: left.workArea, state: 'maximized'});
  assert.deepEqual(almost, full);
  assert.equal(half.state, 'normal');
  assert.deepEqual(half.bounds, {left: -640, top: -100, width: 640, height: 984});

  const framed = {left: -1272, top: -100, width: 1264, height: 984, state: 'normal'};
  const captured = capturePlacement(framed, [main, left]);
  assert.equal(captured.monitorId, 'left');
  assert.deepEqual(captured.rect, presets['整屏']);
  assert.equal(captured.state, 'maximized');
});
