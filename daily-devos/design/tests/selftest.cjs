// Daily Devos self-test. Runs the real file from file:// in Chromium.
// Usage: node selftest.cjs            (needs Playwright with Chromium)
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const FILE = 'file://' + path.resolve(__dirname, '../../daily-devos.html');
const TODAY = '2026-11-28';
const TZ = 'America/Toronto';
const results = [];
const consoleProblems = [];
let current = '';

function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `  -> ${detail}` : ''}`);
}
function watch(page, allowNetworkErrors) {
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (allowNetworkErrors && /Failed to load resource/.test(m.text())) return;
    consoleProblems.push(`[${current}] console.${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => consoleProblems.push(`[${current}] pageerror: ${e.message}`));
}
async function freshContext(browser, opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, timezoneId: TZ, locale: 'en-CA', acceptDownloads: true }, opts || {}));
  return ctx;
}
// Full page load every time (a hash-only goto would not reload the document).
async function open(page, hash) {
  await page.goto('about:blank');
  await page.goto(FILE + (hash || '#today'));
  await page.waitForSelector('main h1');
}
const settle = (page, ms) => page.waitForTimeout(ms || 150);
async function lsEntry(page, date) {
  return page.evaluate((d) => JSON.parse(localStorage.getItem('dailyDevos.entry.' + d) || 'null'), date);
}
async function idbEntry(page, date) {
  return page.evaluate((d) => new Promise((resolve) => {
    const r = indexedDB.open('daily-devos', 1);
    r.onsuccess = () => { const db = r.result; const tx = db.transaction('entries', 'readonly'); const g = tx.objectStore('entries').get(d); g.onsuccess = () => { resolve(g.result || null); db.close(); }; g.onerror = () => resolve(null); };
    r.onerror = () => resolve(null);
  }), date);
}
async function setSettings(page, patch) {
  // Writes settings into both stores, the same way the app does, then reloads.
  await page.evaluate((p) => new Promise((resolve) => {
    const cur = JSON.parse(localStorage.getItem('dailyDevos.settings') || '{}');
    const next = Object.assign(cur, p, { updatedAt: new Date().toISOString() });
    localStorage.setItem('dailyDevos.settings', JSON.stringify(next));
    const r = indexedDB.open('daily-devos', 1);
    r.onsuccess = () => { const db = r.result; const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ key: 'settings', value: next }); tx.oncomplete = () => { db.close(); resolve(); }; };
  }), patch);
}
async function removeDevo(page, date) {
  await page.evaluate((d) => new Promise((resolve) => {
    localStorage.removeItem('dailyDevos.devo.' + d);
    const r = indexedDB.open('daily-devos', 1);
    r.onsuccess = () => { const db = r.result; const tx = db.transaction('devos', 'readwrite'); tx.objectStore('devos').delete(d); tx.oncomplete = () => { db.close(); resolve(); }; };
  }), date);
}
async function clearAll(page) {
  await page.evaluate(() => new Promise((resolve) => {
    localStorage.clear();
    const r = indexedDB.deleteDatabase('daily-devos');
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  }));
}

/* ---------- API mocks ---------- */
const CORE = {
  context: 'Context sentence from the mock.',
  summary: 'Summary sentence from the mock.',
  reflect: ['Mock question one?', 'Mock question two?'],
  pray: 'Mock prayer prompt.',
  today: 'Mock action for today.',
  deeper: ['1 John 4:7-21', 'John 13:34-35']
};
function corsHeaders(extra) {
  return Object.assign({ 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'content-type': 'application/json' }, extra || {});
}
async function reply(route, status, body) {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders() });
  return route.fulfill({ status, headers: corsHeaders(), body: typeof body === 'string' ? body : JSON.stringify(body) });
}
function passageHTML(n, text) {
  return `<div class="p"><span class="yv-v" v="${n}"></span><span class="yv-vlbl">${n}</span><span class="content">${text}</span></div>`;
}
async function mockAPIs(page, opts) {
  const o = Object.assign({ votd: '1JN.4.11', forbidNIV: false, yvStatus: 200, claude: [] }, opts || {});
  const log = { yv: [], claude: [] };
  await page.route('https://api.youversion.com/**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== 'OPTIONS') log.yv.push({ url: url.pathname + url.search, headers: route.request().headers() });
    if (o.yvStatus !== 200) return reply(route, o.yvStatus, { fault: { faultstring: 'Invalid ApiKey' } });
    if (url.pathname.startsWith('/v1/verse-of-the-days/')) return reply(route, 200, { day: Number(url.pathname.split('/').pop()), passage_id: o.votd, image_id: null });
    const m = url.pathname.match(/^\/v1\/bibles\/(\d+)(\/passages\/(.+))?$/);
    if (m) {
      const id = Number(m[1]);
      if (o.forbidNIV && id === 111) return reply(route, 403, { message: 'Forbidden' });
      if (!m[2]) return reply(route, 200, { id, abbreviation: id === 111 ? 'NIV' : 'BSB', localized_abbreviation: id === 111 ? 'NIV' : 'BSB', title: id === 111 ? 'New International Version' : 'Berean Standard Bible', localized_title: '', copyright: id === 111 ? 'NIV copyright line.' : 'BSB copyright line.', language_tag: 'en', books: [], youversion_deep_link: 'https://www.bible.com' });
      const pid = decodeURIComponent(m[3]);
      if (pid === '1JN.4.11') return reply(route, 200, { id: pid, reference: '1 John 4:11', content: passageHTML(11, 'Dear friends, since God so loved us, we also ought to love one another.') });
      if (pid === 'PSA.23.1') return reply(route, 200, { id: pid, reference: 'Psalm 23:1', content: passageHTML(1, 'The Lord is my shepherd, I lack nothing.') });
      return reply(route, 404, { message: 'not found' });
    }
    if (url.pathname === '/v1/bibles') return reply(route, 200, { data: [{ id: 3034, abbreviation: 'BSB', localized_abbreviation: 'BSB', title: 'Berean Standard Bible', localized_title: 'Berean Standard Bible' }, ...(o.forbidNIV ? [] : [{ id: 111, abbreviation: 'NIV', localized_abbreviation: 'NIV', title: 'New International Version', localized_title: 'New International Version' }])], next_page_token: null });
    return reply(route, 404, { message: 'unknown' });
  });
  let claudeCalls = 0;
  await page.route('https://api.anthropic.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return reply(route, 204, '');
    const url = new URL(req.url());
    if (url.pathname.startsWith('/v1/models')) return reply(route, 200, { id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' });
    let body = null;
    try { body = JSON.parse(req.postData() || 'null'); } catch (e) { body = null; }
    log.claude.push({ headers: req.headers(), body });
    const plan = o.claude[claudeCalls++] || 'ok';
    if (plan === '401') return reply(route, 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    if (plan === 'garbage') return reply(route, 200, { content: [{ type: 'text', text: 'not json at all' }], stop_reason: 'end_turn' });
    return reply(route, 200, { id: 'msg_mock', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(CORE) }], stop_reason: 'end_turn', usage: { input_tokens: 400, output_tokens: 300 } });
  });
  return log;
}

(async () => {
  const browser = await chromium.launch();

  /* T1 + T2: first open, autosave, close immediately, reopen in a new browser process */
  current = 'persist';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-profile-'));
  let pctx = await chromium.launchPersistentContext(dir, { viewport: { width: 1280, height: 900 }, timezoneId: TZ, locale: 'en-CA' });
  let page = pctx.pages()[0] || await pctx.newPage();
  watch(page);
  await open(page);
  check('Opens on today with the seed devo', (await page.textContent('#day-title')).trim() === 'November 28' && (await page.textContent('.verse-text')).includes('Dear friends'));
  check('Window title is Daily Devos', (await page.title()) === 'Daily Devos');
  await page.fill('#f-answer-0', 'A kind word from my lab partner.');
  await page.fill('#f-reflection', 'Reflection written at five in the morning.');
  await page.fill('#f-prayer', 'Thank you for this quiet morning.');
  await page.check('[data-field="didAction"]');
  await page.waitForTimeout(40);
  await pctx.close();
  pctx = await chromium.launchPersistentContext(dir, { viewport: { width: 1280, height: 900 }, timezoneId: TZ, locale: 'en-CA' });
  page = pctx.pages()[0] || await pctx.newPage();
  watch(page);
  await open(page);
  check('Answer survives closing the browser right after typing', (await page.inputValue('#f-answer-0')) === 'A kind word from my lab partner.');
  check('Reflection survives', (await page.inputValue('#f-reflection')) === 'Reflection written at five in the morning.');
  check('Prayer survives', (await page.inputValue('#f-prayer')) === 'Thank you for this quiet morning.');
  check('"I did this" survives', await page.isChecked('[data-field="didAction"]'));
  const ls = await lsEntry(page, TODAY);
  const idb = await idbEntry(page, TODAY);
  check('Entry is in localStorage mirror', ls && ls.reflection === 'Reflection written at five in the morning.');
  check('Entry is in IndexedDB', idb && idb.reflection === 'Reflection written at five in the morning.');

  /* T4: IndexedDB wiped, localStorage still has it */
  await page.evaluate(() => new Promise((res) => { const r = indexedDB.deleteDatabase('daily-devos'); r.onsuccess = r.onerror = r.onblocked = () => res(); }));
  await page.reload();
  await page.waitForSelector('main h1');
  await settle(page, 300);
  check('Restores from localStorage when IndexedDB is empty', (await page.inputValue('#f-reflection')) === 'Reflection written at five in the morning.');
  check('Repopulates IndexedDB from the mirror', ((await idbEntry(page, TODAY)) || {}).reflection === 'Reflection written at five in the morning.');
  /* T5: localStorage wiped, IndexedDB still has it */
  await page.evaluate(() => { Object.keys(localStorage).filter((k) => k.indexOf('dailyDevos.') === 0).forEach((k) => localStorage.removeItem(k)); });
  await page.reload();
  await page.waitForSelector('main h1');
  await settle(page, 300);
  check('Restores from IndexedDB when localStorage is empty', (await page.inputValue('#f-prayer')) === 'Thank you for this quiet morning.');
  check('Repopulates the localStorage mirror', ((await lsEntry(page, TODAY)) || {}).prayer === 'Thank you for this quiet morning.');
  await pctx.close();
  fs.rmSync(dir, { recursive: true, force: true });

  /* T6-T8: export, clear, import, merge without dropping text */
  current = 'export-import';
  let ctx = await freshContext(browser);
  page = await ctx.newPage();
  watch(page);
  await open(page);
  await page.fill('#f-reflection', 'Original reflection text.');
  await page.fill('#f-answer-1', 'My roommate.');
  await page.click('[data-act="finish"]');
  await settle(page, 500);
  await setSettings(page, { yvKey: 'yv-secret-key-123', anthropicKey: 'sk-ant-secret-456' });
  await open(page, '#settings');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="export-json"]')]);
  const exportPath = path.join(os.tmpdir(), 'dd-export.json');
  await dl.saveAs(exportPath);
  const exported = fs.readFileSync(exportPath, 'utf8');
  const data = JSON.parse(exported);
  check('Export file is version 1 with devos and entries', data.version === 1 && Array.isArray(data.devos) && Array.isArray(data.entries) && data.entries.some((e) => e.reflection === 'Original reflection text.'));
  check('Export never contains API keys', !/yv-secret-key-123|sk-ant-secret-456/.test(exported));
  check('Export filename is dated', /^daily-devos-journal-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()));
  const [dlmd] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="export-md"]')]);
  const mdPath = path.join(os.tmpdir(), 'dd-export.md');
  await dlmd.saveAs(mdPath);
  const md = fs.readFileSync(mdPath, 'utf8');
  check('Markdown export has the verse, answers and reflection', md.includes('1 John 4:11') && md.includes('My roommate.') && md.includes('Original reflection text.') && md.includes('Finished'));
  await clearAll(page);
  await open(page);
  await settle(page, 300);
  check('After clearing storage the writing is gone', (await page.inputValue('#f-reflection')) === '');
  await open(page, '#settings');
  await page.setInputFiles('#import-file', exportPath);
  await page.waitForFunction(() => /Imported/.test(document.querySelector('#toast').textContent));
  await open(page);
  check('Import brings the reflection back', (await page.inputValue('#f-reflection')) === 'Original reflection text.');
  check('Import brings answers and finished state back', (await page.inputValue('#f-answer-1')) === 'My roommate.' && (await page.isVisible('.finished')));
  // Merge: an older copy with different text must not erase or be erased
  const older = JSON.parse(exported);
  older.entries = older.entries.map((e) => (e.date === TODAY ? Object.assign({}, e, { reflection: 'Text written on my phone.', updatedAt: '2026-11-27T10:00:00.000Z' }) : e));
  const olderPath = path.join(os.tmpdir(), 'dd-older.json');
  fs.writeFileSync(olderPath, JSON.stringify(older));
  await open(page, '#settings');
  await page.setInputFiles('#import-file', olderPath);
  await page.waitForFunction(() => /both were kept|Imported/.test(document.querySelector('#toast').textContent));
  await open(page);
  const merged = await page.inputValue('#f-reflection');
  check('Merging keeps both versions of conflicting text', merged.includes('Original reflection text.') && merged.includes('Text written on my phone.'), merged);
  await ctx.close();

  /* T9: Mode A with mocked YouVersion + Claude */
  current = 'mode-a';
  ctx = await freshContext(browser);
  page = await ctx.newPage();
  watch(page, true);
  let log = await mockAPIs(page);
  await open(page);
  await removeDevo(page, TODAY);
  await setSettings(page, { mode: 'A', yvKey: 'yv-test', anthropicKey: 'sk-ant-test', bibleId: 111, bibleAbbr: 'NIV' });
  await open(page);
  await page.waitForSelector('#h-context', { timeout: 10000 });
  check('Mode A shows YouVersion verse text', (await page.textContent('.verse-text')).includes('since God so loved us'));
  check('Mode A shows Claude context', (await page.textContent('#slot-read')).includes('Context sentence from the mock.'));
  const vot = log.yv.find((r) => r.url.startsWith('/v1/verse-of-the-days/'));
  check('VOTD uses the local day of year (332 on Nov 28)', vot && vot.url === '/v1/verse-of-the-days/332', vot && vot.url);
  check('YouVersion gets the X-YVP-App-Key header', vot && vot.headers['x-yvp-app-key'] === 'yv-test');
  const call = log.claude[0];
  check('Claude call uses claude-sonnet-5-5 with JSON schema output', call && call.body.model === 'claude-sonnet-5-5' && call.body.output_config && call.body.output_config.format && call.body.output_config.format.type === 'json_schema');
  check('Claude call sends browser-access, version and fallback headers', call && call.headers['anthropic-dangerous-direct-browser-access'] === 'true' && call.headers['anthropic-version'] === '2026-10-21' && call.headers['anthropic-beta'] === 'server-side-fallback-2026-07-01' && call.body.fallbacks === 'default');
  check('Prompt includes the verse text and reference', call && call.body.messages[0].content.includes('1 John 4:11') && call.body.messages[0].content.includes('Dear friends, since God so loved us'));
  check('Copyright attribution is shown', (await page.textContent('#slot-verse')).includes('NIV copyright line.'));
  const nCalls = log.claude.length + log.yv.length;
  await open(page, '#journal');
  await open(page);
  await settle(page, 400);
  check('Revisiting a cached day makes no new API calls', log.claude.length + log.yv.length === nCalls);
  await ctx.close();

  /* T10: NIV not licensed, falls back to BSB */
  current = 'niv-403';
  ctx = await freshContext(browser);
  page = await ctx.newPage();
  watch(page, true);
  log = await mockAPIs(page, { forbidNIV: true });
  await open(page);
  await removeDevo(page, TODAY);
  await setSettings(page, { mode: 'A', yvKey: 'yv-test', anthropicKey: 'sk-ant-test', bibleId: 111, bibleAbbr: 'NIV' });
  await open(page);
  await page.waitForSelector('#h-context', { timeout: 10000 });
  check('Falls back to BSB when NIV is not licensed', (await page.textContent('.verse-trans')).trim() === 'BSB');
  await ctx.close();

  /* T11: YouVersion rejects the key */
  current = 'yv-401';
  ctx = await freshContext(browser);
  page = await ctx.newPage();
  watch(page, true);
  log = await mockAPIs(page, { yvStatus: 401 });
  await open(page);
  await removeDevo(page, TODAY);
  await setSettings(page, { mode: 'A', yvKey: 'bad', anthropicKey: 'sk-ant-test' });
  await open(page);
  await page.waitForSelector('.notice.error', { timeout: 10000 });
  check('Bad YouVersion key shows a friendly error', (await page.textContent('.notice.error')).includes('didn’t accept the app key'));
  check('Error offers retry, settings and paste', (await page.isVisible('[data-act="retry"]')) && (await page.isVisible('.notice.error a[href="#settings"]')) && (await page.isVisible('[data-act="paste-instead"]')));
  await page.fill('#f-reflection', 'Still writing while the API is down.');
  await settle(page, 600);
  check('Writing still saves during an API error', ((await lsEntry(page, TODAY)) || {}).reflection === 'Still writing while the API is down.');
  await page.click('[data-act="paste-instead"]');
  check('"Paste the verse instead" shows the manual form', await page.isVisible('#vf-text'));
  await ctx.close();

  /* T12: Claude returns junk once, then a good devo */
  current = 'claude-retry';
  ctx = await freshContext(browser);
  page = await ctx.newPage();
  watch(page, true);
  log = await mockAPIs(page, { claude: ['garbage', 'ok'] });
  await open(page);
  await removeDevo(page, TODAY);
  await setSettings(page, { mode: 'A', yvKey: 'yv-test', anthropicKey: 'sk-ant-test' });
  await open(page);
  await page.waitForSelector('#h-context', { timeout: 15000 });
  check('Retries when Claude returns invalid JSON', log.claude.length === 2);
  await ctx.close();

  /* T13: Mode C copy prompt and paste reply on a past day */
  current = 'mode-c';
  ctx = await freshContext(browser, { permissions: ['clipboard-read', 'clipboard-write'] });
  page = await ctx.newPage();
  watch(page);
  await open(page);
  await setSettings(page, { mode: 'C' });
  await open(page, '#today/2026-11-27');
  check('Past day without a devo shows the paste form', (await page.isVisible('#vf-ref')) && (await page.isVisible('#vf-text')) && (await page.isVisible('#vf-reply')));
  await page.click('[data-act="copy-prompt"]');
  check('Copy prompt without a verse shows an inline error', (await page.textContent('#vf-err')).includes('reference'));
  await page.fill('#vf-ref', 'ps 23 1');
  await page.fill('#vf-text', 'The Lord is my shepherd, I lack nothing.');
  await page.click('[data-act="copy-prompt"]');
  await settle(page, 200);
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  check('Copied prompt has the verse and the JSON keys', clip.includes('Verse: Psalm 23:1 (NIV)') && clip.includes('"deeper"') && clip.includes('The Lord is my shepherd'), clip.slice(0, 120));
  await page.fill('#vf-reply', 'Here you go:\n```json\n' + JSON.stringify(Object.assign({}, CORE, { context: 'David \u2014 a shepherd himself \u2014 wrote this.' })) + '\n```');
  await page.click('[data-submit="paste"]');
  await page.waitForSelector('#h-context');
  check('Pasted devo renders', (await page.textContent('.verse-text')).includes('The Lord is my shepherd'));
  check('Em dashes from pasted prose become commas', !(await page.textContent('#slot-read')).includes('\u2014'));
  const pasted = await page.evaluate(() => JSON.parse(localStorage.getItem('dailyDevos.devo.2026-11-27')));
  check('Pasted devo is saved with source "pasted"', pasted && pasted.source === 'pasted' && pasted.ref === 'Psalm 23:1');
  await page.fill('#vf-reply', '').catch(() => {});
  await ctx.close();

  /* T14: custom verse moves answers into My reflection */
  current = 'custom';
  ctx = await freshContext(browser);
  page = await ctx.newPage();
  watch(page, true);
  log = await mockAPIs(page);
  await open(page);
  await page.fill('#f-answer-0', 'Answer to the old question.');
  await settle(page, 500);
  await setSettings(page, { mode: 'A', yvKey: 'yv-test', anthropicKey: 'sk-ant-test' });
  await open(page);
  await page.click('[data-act="custom"]');
  await page.fill('#cf-ref', 'Psalm 23:1');
  await page.click('[data-submit="generate"]');
  await page.waitForFunction(() => document.querySelector('.verse-text') && document.querySelector('.verse-text').textContent.includes('shepherd'), null, { timeout: 10000 });
  await settle(page, 300);
  const refl = await page.inputValue('#f-reflection');
  check('Custom verse replaces the devo', (await page.textContent('.verse-ref')).includes('Psalm 23:1'));
  check('Old answers move into My reflection', refl.includes('From 1 John 4:11') && refl.includes('Answer to the old question.'), refl);
  const cust = await page.evaluate(() => JSON.parse(localStorage.getItem('dailyDevos.devo.2026-11-28')));
  check('Custom devo is saved with source "custom"', cust && cust.source === 'custom');
  await ctx.close();

  /* T15-T17: finish, streak, keyboard, journal search and calendar */
  current = 'streak';
  ctx = await freshContext(browser);
  page = await ctx.newPage();
  watch(page);
  await open(page, '#today/2026-11-26');
  await page.fill('#f-reflection', 'Wednesday thoughts about grace.');
  await open(page, '#today/2026-11-27');
  await page.fill('#f-prayer', 'Thursday prayer.');
  await open(page);
  check('Streak counts back from yesterday before today is done', (await page.textContent('#streak')).includes('2 days in a row'));
  await page.click('[data-act="finish"]');
  await settle(page, 300);
  check('Finishing shows the finished state', (await page.textContent('.finished-title')).startsWith('Finished at'));
  check('Streak updates to 3 after finishing today', (await page.textContent('#streak')).includes('3 days in a row') && (await page.textContent('.finished-sub')).includes('3 days in a row'));
  await page.click('[data-act="unfinish"]');
  check('Undo returns the Finish button', await page.isVisible('[data-act="finish"]'));
  await page.click('[data-act="finish"]');
  await page.locator('body').click({ position: { x: 5, y: 600 } });
  await page.keyboard.press('ArrowLeft');
  await settle(page);
  check('Left arrow goes to the previous day', page.url().endsWith('#today/2026-11-27') && (await page.textContent('#day-title')).trim() === 'November 27');
  await page.keyboard.press('ArrowRight');
  await settle(page);
  check('Right arrow comes back to today', page.url().endsWith('#today'));
  await page.keyboard.press('ArrowRight');
  await settle(page);
  check('No navigation past today', page.url().endsWith('#today') && (await page.isDisabled('[data-act="next"]')));
  await page.focus('#f-reflection');
  await page.keyboard.press('ArrowLeft');
  await settle(page);
  check('Arrows do nothing while typing', page.url().endsWith('#today'));
  await open(page, '#today/2026-12-25');
  check('Future dates open today instead', (await page.textContent('#day-title')).trim() === 'November 28' && page.url().endsWith('#today'));
  await open(page, '#journal');
  check('Journal streak hero shows 3', (await page.textContent('.stat-hero .stat-value')).trim() === '3');
  check('Journal counts days journaled and finished', (await page.textContent('.stats')).includes('Days journaled') && (await page.$$eval('.stat .stat-value', (n) => n.map((x) => x.textContent.trim()))).join(',') === '3,2,1');
  check('Calendar marks finished and written days', (await page.getAttribute('[data-date="2026-11-28"]', 'class')).includes('done') && (await page.getAttribute('[data-date="2026-11-26"]', 'class')).includes('wrote'));
  await page.fill('#q', 'grace');
  await settle(page, 300);
  const rows = await page.$$eval('#entries .entry', (n) => n.length);
  check('Search finds text he wrote', rows === 1 && (await page.innerHTML('#entries')).includes('<mark>grace</mark>'));
  await page.fill('#q', 'zzzz');
  await settle(page, 300);
  check('Search shows an empty state', (await page.textContent('#entries')).includes('Nothing matches'));
  await page.fill('#q', '');
  await settle(page, 300);
  await page.click('[data-date="2026-11-24"]');
  await page.waitForSelector('#day-title');
  check('Calendar day opens that devo in Today', (await page.textContent('#day-title')).trim() === 'November 24' && (await page.textContent('.verse-ref')).includes('Joshua 1:8'));
  await page.goBack();
  await page.waitForSelector('.view-journal');
  check('Browser back returns to Journal', page.url().endsWith('#journal'));
  await ctx.close();

  /* T18: theme */
  current = 'theme';
  ctx = await freshContext(browser, { colorScheme: 'light' });
  page = await ctx.newPage();
  watch(page);
  await open(page, '#settings');
  await page.click('.seg label:has(input[value="dark"])');
  check('Dark theme applies', (await page.getAttribute('html', 'data-theme')) === 'dark');
  await page.reload();
  await page.waitForSelector('main h1');
  check('Theme choice persists after reload', (await page.getAttribute('html', 'data-theme')) === 'dark' && (await page.isChecked('input[name="theme"][value="dark"]')));
  await ctx.close();

  /* T19: storage blocked */
  current = 'no-storage';
  ctx = await freshContext(browser);
  await ctx.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { get() { return undefined; } });
    const deny = () => { throw new DOMException('blocked', 'SecurityError'); };
    try { Storage.prototype.setItem = deny; Storage.prototype.getItem = deny; } catch (e) {}
  });
  page = await ctx.newPage();
  watch(page);
  await open(page);
  check('Clear notice when storage is unavailable', (await page.textContent('#banners')).includes('This window can’t save.'));
  check('App still renders a devo without storage', (await page.textContent('.verse-text')).includes('Dear friends'));
  await ctx.close();

  /* T20: rolling over to a new day at midnight */
  current = 'rollover';
  ctx = await freshContext(browser);
  page = await ctx.newPage();
  watch(page);
  await page.clock.install({ time: new Date('2026-11-28T23:59:20-05:00') });
  await open(page);
  check('Before midnight shows November 28', (await page.textContent('#day-title')).trim() === 'November 28');
  await page.clock.fastForward('02:00');
  await settle(page, 200);
  check('After midnight Today moves to November 29', (await page.textContent('#day-title')).trim() === 'November 29');
  await ctx.close();

  /* T21: backup reminder and the auto-backup file (picker mocked) */
  current = 'backup';
  ctx = await freshContext(browser);
  await ctx.addInitScript(() => {
    window.__writes = [];
    const handle = {
      name: 'daily-devos-journal.json',
      kind: 'file',
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
      createWritable: async () => { let buf = ''; return { write: async (d) => { buf += d; }, close: async () => { window.__writes.push(buf); } }; }
    };
    window.showSaveFilePicker = async () => handle;
  });
  page = await ctx.newPage();
  watch(page);
  await open(page);
  await page.fill('#f-reflection', 'Needs a backup.');
  await settle(page, 600);
  await page.evaluate(() => new Promise((resolve) => {
    const meta = JSON.parse(localStorage.getItem('dailyDevos.meta'));
    meta.firstUseAt = new Date(Date.now() - 10 * 864e5).toISOString();
    meta.lastBackupAt = '';
    meta.updatedAt = new Date().toISOString();
    localStorage.setItem('dailyDevos.meta', JSON.stringify(meta));
    const r = indexedDB.open('daily-devos', 1);
    r.onsuccess = () => { const db = r.result; const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ key: 'meta', value: meta }); tx.oncomplete = () => { db.close(); resolve(); }; };
  }));
  await open(page);
  check('Backup reminder appears after 7 days without a backup', (await page.textContent('#banners')).includes('been a while since your last backup'));
  await page.click('[data-act="snooze"]');
  check('"Not now" hides the reminder', !(await page.textContent('#banners')).includes('last backup'));
  await open(page, '#settings');
  await page.click('[data-act="backup-connect"]');
  await page.waitForFunction(() => window.__writes.length >= 1);
  check('Connecting writes the backup file right away', await page.evaluate(() => JSON.parse(window.__writes[0]).entries.some((e) => e.reflection === 'Needs a backup.')));
  check('Settings shows the connected file', (await page.textContent('#backup-state')).includes('Backing up to daily-devos-journal.json'));
  // Same session: the mock handle can't be stored in IndexedDB like Chrome's real handle.
  await page.evaluate(() => { location.hash = '#today'; });
  await page.waitForSelector('#f-prayer');
  await page.fill('#f-prayer', 'Prayer after connecting.');
  await page.waitForFunction(() => window.__writes.some((w) => w.indexOf('Prayer after connecting.') >= 0), null, { timeout: 5000 });
  check('The backup file updates after a save', true);
  check('Backup file never contains keys', await page.evaluate(() => window.__writes.every((w) => !/anthropicKey|yvKey/.test(w))));
  await ctx.close();

  await browser.close();
  console.log('\nConsole problems:', consoleProblems.length ? '\n' + consoleProblems.join('\n') : 'none');
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  process.exit(failed.length || consoleProblems.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
