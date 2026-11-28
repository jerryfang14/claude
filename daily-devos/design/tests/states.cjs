// Captures every UI state for visual review: loading, empty, error, manual, custom, finished, banners.
// Usage: node states.cjs <outDir> [theme=dark] [width=1440]
const { chromium } = require('playwright');
const path = require('path');
const FILE = 'file://' + path.resolve(__dirname, '../../daily-devos.html');
const out = process.argv[2] || '.';
const theme = process.argv[3] || 'dark';
const width = Number(process.argv[4] || 1440);
const TODAY = '2026-11-28';
const CORE = {
  context: 'Paul wrote to the church in Rome, a mix of Jewish and Gentile believers he hoped to visit. Chapter 8 moves from the struggle with sin to the security of life in the Spirit.',
  summary: 'God is at work in every part of life for people who love him, even in what hurts or makes no sense yet. That doesn’t mean everything is good, but that nothing is wasted in his hands.',
  reflect: ['What is something this semester that feels like it is not working for good?', 'How might God be at work in it, even quietly?'],
  pray: 'God, I trust that you are working even when I can’t see it. Help me love you in the middle of the stress of this week.',
  today: 'Before your first class, write down one hard thing and one way God might use it, then pray over it for a minute.',
  deeper: ['Romans 8:18-39', 'Genesis 50:20']
};
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'content-type': 'application/json' };
async function reply(route, status, body, delay) {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (delay) await new Promise((r) => setTimeout(r, delay));
  return route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
}
async function mock(page, o) {
  await page.route('https://api.youversion.com/**', async (route) => {
    const u = new URL(route.request().url());
    if (o.yv401) return reply(route, 401, { fault: { faultstring: 'Invalid ApiKey' } });
    if (u.pathname.startsWith('/v1/verse-of-the-days/')) return reply(route, 200, { day: 332, passage_id: 'ROM.8.28' }, o.yvDelay);
    if (/^\/v1\/bibles\/\d+$/.test(u.pathname)) return reply(route, 200, { id: 111, abbreviation: 'NIV', localized_abbreviation: 'NIV', title: 'New International Version', copyright: 'Scripture quotations taken from The Holy Bible, New International Version® NIV®. Copyright © 1973, 1978, 1984, 2011 by Biblica, Inc.™ Used by permission. All rights reserved worldwide.' });
    if (u.pathname.indexOf('/passages/') > 0) return reply(route, 200, { id: 'ROM.8.28', reference: 'Romans 8:28', content: '<div class="p"><span class="yv-v" v="28"></span><span class="yv-vlbl">28</span><span class="content">And we know that in all things God works for the good of those who love him, who have been called according to his purpose.</span></div>' }, o.yvDelay);
    if (u.pathname === '/v1/bibles') return reply(route, 200, { data: [{ id: 111, abbreviation: 'NIV', localized_abbreviation: 'NIV', title: 'New International Version' }, { id: 3034, abbreviation: 'BSB', localized_abbreviation: 'BSB', title: 'Berean Standard Bible' }] });
    return reply(route, 404, { message: 'nope' });
  });
  await page.route('https://api.anthropic.com/**', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith('/v1/models')) return reply(route, 200, { id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' });
    return reply(route, 200, { content: [{ type: 'text', text: JSON.stringify(CORE) }], stop_reason: 'end_turn' }, o.claudeDelay);
  });
}
async function prep(page, settings, dropToday) {
  await page.goto(FILE + '#today');
  await page.waitForSelector('main h1');
  await page.evaluate(({ s, drop, today }) => new Promise((resolve) => {
    const cur = JSON.parse(localStorage.getItem('dailyDevos.settings') || '{}');
    const next = Object.assign(cur, s, { updatedAt: new Date().toISOString() });
    localStorage.setItem('dailyDevos.settings', JSON.stringify(next));
    if (drop) localStorage.removeItem('dailyDevos.devo.' + today);
    const r = indexedDB.open('daily-devos', 1);
    r.onsuccess = () => { const db = r.result; const tx = db.transaction(['kv', 'devos'], 'readwrite'); tx.objectStore('kv').put({ key: 'settings', value: next }); if (drop) tx.objectStore('devos').delete(today); tx.oncomplete = () => { db.close(); resolve(); }; };
  }), { s: settings, drop: !!dropToday, today: TODAY });
}
async function go(page, hash) { await page.goto('about:blank'); await page.goto(FILE + hash); await page.waitForSelector('main h1'); }
async function shot(page, name, full) { await page.waitForTimeout(350); await page.screenshot({ path: `${out}/state-${name}-${theme}-${width}.png`, fullPage: !!full }); }

(async () => {
  const browser = await chromium.launch();
  const mk = async (opts) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, timezoneId: 'America/Toronto', locale: 'en-CA', reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('pageerror', e.message));
    await mock(page, opts || {});
    return { ctx, page };
  };
  let { ctx, page } = await mk({ yvDelay: 4000 });
  await prep(page, { mode: 'A', yvKey: 'k', anthropicKey: 'k' }, true);
  await go(page, '#today');
  await shot(page, 'loading-verse');
  await ctx.close();

  ({ ctx, page } = await mk({ claudeDelay: 5000 }));
  await prep(page, { mode: 'A', yvKey: 'k', anthropicKey: 'k' }, true);
  await go(page, '#today');
  await page.waitForSelector('.verse-text');
  await shot(page, 'loading-writing');
  await page.waitForSelector('#h-context', { timeout: 15000 });
  await shot(page, 'mode-a-done', true);
  await page.click('[data-act="custom"]');
  await shot(page, 'custom-panel');
  await ctx.close();

  ({ ctx, page } = await mk({ yv401: true }));
  await prep(page, { mode: 'A', yvKey: 'bad', anthropicKey: 'k' }, true);
  await go(page, '#today');
  await page.waitForSelector('.notice.error');
  await shot(page, 'error');
  await ctx.close();

  ({ ctx, page } = await mk({}));
  await prep(page, { mode: 'A', yvKey: '', anthropicKey: '' }, true);
  await go(page, '#today');
  await shot(page, 'missing-keys', true);
  await prep(page, { mode: 'C' }, true);
  await go(page, '#today/2026-11-27');
  await shot(page, 'mode-c-empty', true);
  await prep(page, { mode: 'A', yvKey: 'k', anthropicKey: 'k' }, false);
  await go(page, '#today/2026-11-20');
  await shot(page, 'mode-a-past-empty');
  await go(page, '#today/2026-11-24');
  await page.fill('#f-reflection', 'Joshua had to lead a whole nation. I just have to make it through midterms, but the same God is with me.');
  await page.click('[data-act="finish"]');
  await page.evaluate(() => document.querySelector('#slot-finish').scrollIntoView({ block: 'center' }));
  await shot(page, 'finished');
  await go(page, '#settings');
  await page.click('[data-act="test-yv"]');
  await page.click('[data-act="test-claude"]');
  await page.waitForTimeout(800);
  await shot(page, 'settings-tested', true);
  await go(page, '#journal');
  await shot(page, 'journal-data', true);
  await ctx.close();
  await browser.close();
  console.log('done');
})().catch((e) => { console.error(e); process.exit(1); });
