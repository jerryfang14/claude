// Screenshot pass: opens the app from file:// and captures each screen in both themes.
// Usage: node shots.cjs <outDir> [widths=1440,768,375] [views=today,journal,settings] [themes=dark,light]
const { chromium } = require('playwright');
const path = require('path');
const FILE = 'file://' + path.resolve(__dirname, '../../daily-devos.html');
const out = process.argv[2] || '.';
const widths = (process.argv[3] || '1440,768,375').split(',').map(Number);
const views = (process.argv[4] || 'today,journal,settings').split(',');
const themes = (process.argv[5] || 'dark,light').split(',');
(async () => {
  const browser = await chromium.launch();
  const problems = [];
  for (const theme of themes) {
    for (const w of widths) {
      const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 812 : 900 }, deviceScaleFactor: 1, colorScheme: theme, timezoneId: 'America/Toronto', locale: 'en-CA', reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${theme} ${w}] console.${m.type()}: ${m.text()}`); });
      page.on('pageerror', (e) => problems.push(`[${theme} ${w}] pageerror: ${e.message}`));
      for (const v of views) {
        await page.goto(FILE + '#' + v);
        await page.waitForSelector('main h1');
        await page.waitForTimeout(250);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow > 0) problems.push(`[${theme} ${w} ${v}] horizontal overflow ${overflow}px`);
        await page.screenshot({ path: `${out}/${v}-${theme}-${w}.png`, fullPage: true });
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log(problems.length ? problems.join('\n') : 'no console errors, no overflow');
})().catch((e) => { console.error(e); process.exit(1); });
