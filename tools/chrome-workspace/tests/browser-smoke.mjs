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

  // Capture a main-space window as an independent branch through the management interface.
  const mainSetup = await control.evaluate(windowId => chrome.runtime.sendMessage({type: 'attach-main', windowId}), fixtures.a);
  assert.ok(mainSetup.ok);
  await control.locator('#capture').click();
  const candidates = control.locator('#capture-list input');
  await candidates.first().waitFor();
  const mainCandidate = control.locator('#capture-list input[value="' + fixtures.a + '"]');
  assert.ok(await mainCandidate.isChecked());
  assert.ok(await control.locator('#capture-list input[value="' + fixtures.outside + '"]').count());
  await control.locator('#capture-name').fill('投资');
  await control.locator('#capture-open').click();
  await control.getByText('已保存空间。', {exact: true}).waitFor();
  assert.ok(fixture.isClosed());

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

  // A cleared extension session must reuse the live window instead of opening another copy.
  await control.evaluate(() => chrome.storage.session.clear());
  await popup.reload();
  await popupLayout('投资').click();
  await popupLayout('投资').getByText('使用中', {exact: true}).waitFor();
  observed = await read();
  assert.equal(observed.windows.filter(window => window.tabs.some(tab => tab.url === url('invest'))).length, 1);
  assert.ok(observed.windows.some(window => window.id === restored.id));
  assert.equal(await popup.getByRole('dialog').count(), 0);
  const liveBranch = observed.state.candidates.find(window => window.owner === observed.state.active);
  await control.evaluate(({windowId, url}) => chrome.tabs.create({windowId, url, active: false}),
    {windowId: liveBranch.id, url: url('send-back')});
  await eventually(() => read(), result =>
    result.windows.find(window => window.id === liveBranch.id)?.tabs.some(tab => tab.url === url('send-back')));
  await popup.locator('#send-main').click();
  const choices = popup.locator('#send-pages input');
  for (const choice of await choices.all()) await choice.setChecked(false);
  const sendBack = popup.locator('.send-tab').filter({has: popup.locator('[title="' + url('send-back') + '"]')});
  await sendBack.getByRole('checkbox').check();
  await popup.locator('#send-confirm').click();
  await popup.locator('#main-state').getByText('1 页待收').waitFor();
  await popup.getByRole('button', {name: /回到主空间/}).click();
  await popup.locator('#main-state').getByText('使用中').waitFor();
  observed = await read();
  const owned = observed.state.candidates.find(window => window.owner === observed.state.main.id);
  const restoredMain = observed.windows.find(window => window.id === owned.id);
  assert.ok(restoredMain.tabs.some(tab => tab.url === url('send-back')));
  assert.ok(!observed.windows.some(window => window.id === liveBranch.id));
  assert.ok(observed.windows.some(window => window.id === fixtures.outside));

  console.log('PASS: capture, edit, apply, close-before-open switching, window isolation, close/undo, groups, independent fork and send-to-main');
} finally {
  await context?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(profile, {recursive: true, force: true});
}
