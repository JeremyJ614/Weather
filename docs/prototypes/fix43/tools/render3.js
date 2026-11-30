const { chromium } = require('playwright');
const fs = require('fs');
const [,, base, outDir, tokenFile, ...jobs] = process.argv;
const token = fs.readFileSync(tokenFile, 'utf8').split('\n').filter(Boolean)[Number(process.env.TOKEN_INDEX || 5)];
const scrub = (s) => String(s).replace(/access_token=[^&\s"]+/g, 'access_token=…');
(async () => {
  const browser = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' }, args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const job of jobs) {
    const [name, qs, w, h, dsf] = job.split('|');
    const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: Number(dsf || process.env.DSF || 2) });
    await page.addInitScript((t) => { window.__TOKEN = t; }, token);
    const logs = []; page.on('pageerror', e => logs.push(scrub(e)));
    const t0 = Date.now();
    await page.goto(`${base}/${process.env.PAGE || "pro.html"}?${qs}`);
    try { await page.waitForFunction('window.__done === true || (window.__errs||[]).some(e => /layers\\[|sources/.test(e))', null, { timeout: 900000 }); if (!(await page.evaluate(() => window.__done))) throw new Error('style'); }
    catch (e) { console.log('FAIL', name, scrub((await page.evaluate(() => window.__errs).catch(() => [])).slice(0, 2)), logs.slice(0, 2)); await page.close(); continue; }
    if (name.startsWith('proj')) { const pts = JSON.parse(fs.readFileSync(process.env.PTS, 'utf8')); fs.writeFileSync(`${outDir}/${name}.json`, JSON.stringify(await page.evaluate((p) => window.__project(p), pts))); }
    else await page.screenshot({ path: `${outDir}/${name}.png`, omitBackground: true });
    const errs = (await page.evaluate(() => window.__errs)).map(scrub);
    console.log(name, ((Date.now() - t0) / 1000).toFixed(1) + 's', errs.length ? 'ERR ' + errs.slice(0, 2).join(' | ') : '', logs.join(' '));
    await page.close();
  }
  await browser.close();
})();
