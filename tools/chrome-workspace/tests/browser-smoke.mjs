import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const {chromium} = require(runtime ? join(runtime, 'playwright') : 'playwright');
const extensionDir = fileURLToPath(new URL('..', import.meta.url)).replace(/[/\\]$/, '');
const profile = await mkdtemp(join(tmpdir(), 'chrome-workspace-smoke-'));
const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>Workspace fixture</title><label>Draft <input id="draft"></label>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = (path) => 'http://127.0.0.1:' + server.address().port + '/' + path;
let context;

async function eventually(read, predicate) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const result = await read();
    if (predicate(result)) return result;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Expected browser state did not appear');
}

try {
  context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.WORKSPACE_TEST_CHROME || undefined,
    channel: process.env.WORKSPACE_TEST_CHROME ? undefined : 'chromium',
    headless: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--disable-extensions-except=' + extensionDir, '--load-extension=' + extensionDir],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const origin = 'chrome-extension://' + new URL(worker.url()).host;
  const control = context.pages()[0] ?? await context.newPage();
  await control.goto(origin + '/manager.html');
  await control.getByText('选一个布局开始编辑', {exact: false}).waitFor();
  const fixtures = await control.evaluate(async urls => {
    const a = await chrome.windows.create({url: [urls.a, urls.extra, urls.third]});
    const outside = await chrome.windows.create({url: urls.outside});
    const [, ...grouped] = await chrome.tabs.query({windowId: a.id});
    const groupId = await chrome.tabs.group({tabIds: grouped.map(tab => tab.id)});
    await chrome.tabGroups.update(groupId, {title: 'Research', color: 'blue'});
    return {a: a.id, outside: outside.id};
  }, {a: url('invest'), extra: url('research'), third: url('reference'), outside: url('outside')});
  const fixture = await eventually(() => Promise.resolve(context.pages().find(page => page.url() === url('invest'))), Boolean);
  await fixture.locator('#draft').fill('unsaved input');

  // Capture an existing window through the management interface.
  await control.locator('#capture').click();
  const candidates = control.locator('#capture-list input');
  await candidates.first().waitFor();
  for (const control of await candidates.all()) {
    await control.setChecked(await control.getAttribute('value') === String(fixtures.a));
  }
  await control.locator('#collect').click();
  await control.locator('#name').fill('投资');
  await control.getByRole('button', {name: '保存', exact: true}).click();
  await control.getByText('已保存布局。', {exact: true}).waitFor();

  // Create a second layout using the page editor and apply it.
  await control.locator('#new').click();
  await control.locator('#name').fill('开发');
  await control.getByRole('button', {name: '添加标签', exact: false}).click();
  await control.locator('.tab-row input[type=url]').fill(url('dev'));
  await control.locator('#save-apply').click();
  await eventually(() => Promise.resolve(context.pages().some(page => page.url() === url('dev'))), Boolean);

  const popupReady = context.waitForEvent('page');
  await control.evaluate(() => chrome.tabs.create({url: chrome.runtime.getURL('popup.html')}));
  const popup = await popupReady;
  await popup.waitForURL(origin + '/popup.html');
  const popupLayout = name => popup.locator('.layout-link').filter({hasText: name});
  await popupLayout('投资').click();
  await popupLayout('投资').getByText('使用中', {exact: true}).waitFor();
  assert.ok(fixture.isClosed(), 'switching must close the original live page');
  const reopenedPage = await eventually(() => Promise.resolve(context.pages().find(page => page.url() === url('invest'))), Boolean);
  assert.equal(await reopenedPage.locator('#draft').inputValue(), '');
  await popupLayout('投资').click();
  const read = () => control.evaluate(async () => {
    const state = await chrome.runtime.sendMessage({type: 'list'});
    return {state: state.result, windows: await chrome.windows.getAll({populate: true})};
  });
  let observed = await read();
  const activeA = observed.state.active;
  assert.equal(observed.windows.flatMap(window => window.tabs).filter(tab => tab.url === url('invest')).length, 1);
  assert.ok(!observed.windows.some(window => window.tabs.some(tab => tab.url === url('dev'))));
  const reopened = observed.windows.find(window => window.tabs.some(tab => tab.url === url('invest')));
  assert.notEqual(reopened.id, fixtures.a);

  await popup.locator('#close').click();
  await popup.locator('#close').waitFor({state: 'hidden'});
  observed = await read();
  assert.ok(!observed.windows.some(window => window.id === reopened.id));
  assert.ok(observed.windows.some(window => window.id === fixtures.outside));

  await popup.locator('#undo').click();
  await popupLayout('投资').getByText('使用中', {exact: true}).waitFor();
  observed = await read();
  assert.equal(observed.state.active, activeA);
  const restored = observed.windows.find(window => window.tabs.some(tab => tab.url === url('invest')));
  assert.ok(restored);
  const groups = await control.evaluate(windowId => chrome.tabGroups.query({windowId}), restored.id);
  assert.equal(groups[0].title, 'Research');
  assert.equal(groups[0].color, 'blue');

  // Simulate the loss of session-scoped IDs after a browser restart.
  await control.evaluate(() => chrome.storage.session.clear());
  await popup.reload();
  await popupLayout('投资').click();
  await popup.getByRole('dialog').waitFor();
  await popup.locator('#match-confirm').click();
  await popupLayout('投资').getByText('使用中', {exact: true}).waitFor();
  observed = await read();
  assert.equal(observed.windows.filter(window => window.tabs.some(tab => tab.url === url('invest'))).length, 1);
  assert.ok(observed.windows.some(window => window.id === restored.id));
  const mainPopupReady = context.waitForEvent('page');
  await control.evaluate(windowId => chrome.tabs.create({windowId, url: chrome.runtime.getURL('popup.html')}), fixtures.outside);
  const mainPopup = await mainPopupReady;
  await mainPopup.getByRole('button', {name: '设当前窗口为主空间'}).click();
  await mainPopup.getByRole('button', {name: '回到主空间'}).click();
  await mainPopup.locator('#main-state').getByText('使用中').waitFor();
  await popup.reload();
  await popupLayout('开发').click();
  await popupLayout('开发').getByText('使用中', {exact: true}).waitFor();
  assert.ok(mainPopup.isClosed(), 'the original main window should be closed while another layout is active');
  await popup.getByRole('button', {name: '回到主空间'}).click();
  await popup.locator('#main-state').getByText('使用中').waitFor();
  observed = await read();
  const restoredMain = observed.windows.find(window => window.tabs.some(tab => tab.url === url('outside')));
  assert.ok(restoredMain);
  assert.notEqual(restoredMain.id, fixtures.outside);
  assert.ok(!observed.windows.some(window => window.tabs.some(tab => tab.url === url('dev'))));

  console.log('PASS: capture, edit, apply, close-before-open switching, window isolation, close/undo, groups and main space');
} finally {
  await context?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(profile, {recursive: true, force: true});
}
