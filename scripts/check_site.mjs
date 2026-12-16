#!/usr/bin/env node
/* check_site.mjs — behaviour check for the portfolio site.
 * Usage: node scripts/check_site.mjs
 * Serves the repo on an ephemeral port, drives it with Playwright (chromium),
 * and asserts the DOM contract, filters, case dialog, hash routing, focus,
 * no-JS rendering, mobile width and console health.
 * Exit 0 = every check passed.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(os.homedir(), ".100x/node_modules/playwright"));

let failures = 0;
function check(name, ok, detail) {
  if (ok) console.log(`PASS  ${name}${detail ? " — " + detail : ""}`);
  else { failures++; console.log(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}

/* ---------- static document contract ---------- */
function contract(html) {
  const issues = [];
  const cardSlugs = [...html.matchAll(/data-case="([a-z0-9-]+)"/g)].map(m => m[1]);
  const dialogIds = [...html.matchAll(/<dialog class="case" id="case-([a-z0-9-]+)"/g)].map(m => m[1]);
  const cats = [...html.matchAll(/data-cat="([a-z]+)"/g)].map(m => m[1]);
  const uniqueSlugs = new Set(cardSlugs);
  if (uniqueSlugs.size !== cardSlugs.length) issues.push(`duplicate slugs: ${cardSlugs.length} cards, ${uniqueSlugs.size} unique`);
  const missing = cardSlugs.filter(s => !dialogIds.includes(s));
  if (missing.length) issues.push(`cards without a dialog: ${missing.join(",")}`);
  const orphan = dialogIds.filter(s => !cardSlugs.includes(s));
  if (orphan.length) issues.push(`orphan dialogs: ${orphan.join(",")}`);

  const dialogs = html.split(/<dialog class="case"/).slice(1);
  let complete = 0;
  dialogs.forEach(d => {
    const ok = /<h3>Problem<\/h3>/.test(d) && /<h3>What I built<\/h3>/.test(d) && /<h3>Evidence<\/h3>/.test(d) && /class="case-stack"/.test(d);
    if (ok) complete++;
  });
  if (complete !== dialogs.length) issues.push(`incomplete dialogs: ${complete}/${dialogs.length}`);

  const chips = [...html.matchAll(/data-filter="([a-z]+)"[^>]*>[^<]*<span class="count">(\d+)</g)]
    .map(m => ({ cat: m[1], n: parseInt(m[2], 10) }));
  const counts = { all: cats.length };
  cats.forEach(c => { counts[c] = (counts[c] || 0) + 1; });
  if (chips.length !== 5) issues.push(`expected 5 filter chips, found ${chips.length}`);
  chips.forEach(c => {
    if (counts[c.cat] !== c.n) issues.push(`chip ${c.cat}: ${c.n} vs ${counts[c.cat]} cards`);
  });

  const stat = html.match(/data-to="(\d+)"[^>]*>[\d,]+<\/div><div class="lbl">systems shipped/);
  if (!stat) issues.push("systems-shipped stat not found");
  else if (parseInt(stat[1], 10) !== cats.length) issues.push(`systems-shipped stat ${stat[1]} vs ${cats.length} cards`);

  const stale = ["Vault RAG v4", "1,000+ note"].filter(s => html.includes(s));
  if (stale.length) issues.push(`stale facts: ${stale.join(", ")}`);
  const fresh = ["Vault RAG v9", "34,351", "4,878", "99.4%", "AI Systems Engineer"].filter(s => !html.includes(s));
  if (fresh.length) issues.push(`missing facts: ${fresh.join(", ")}`);

  return { issues, cards: cardSlugs.length, dialogs: dialogIds, chips };
}

/* ---------- static server ---------- */
const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".pdf": "application/pdf",
  ".svg": "image/svg+xml", ".json": "application/json",
};
const server = http.createServer((req, res) => {
  const clean = decodeURIComponent((req.url || "/").split("?")[0].split("#")[0]);
  let file = path.join(ROOT, clean === "/" ? "index.html" : clean);
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(buf);
  });
});

/* ---------- run ---------- */
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const base = contract(html);
check("doc: cards, dialogs, chips and facts agree", base.issues.length === 0, base.issues.join("; ") || `${base.cards} cards · ${base.dialogs.length} dialogs`);
// planted defect: drop one dialog, the contract must notice
const planted = html.replace(/<dialog class="case" id="case-echo"[\s\S]*?<\/dialog>/, "");
const plantedIssues = contract(planted).issues;
check("PLANTED-BROKEN: contract catches a card with no dialog", plantedIssues.some(i => i.includes("echo")), plantedIssues.join("; ") || "no issue found");

await new Promise(r => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const url = `http://127.0.0.1:${port}/index.html`;

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", e => pageErrors.push(String(e)));
  page.on("requestfailed", r => { if (!r.url().includes("fonts.g")) consoleErrors.push("requestfailed " + r.url()); });

  await page.goto(url, { waitUntil: "load" });
  await page.waitForTimeout(400);

  check("load: no console errors", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | ") || "clean");
  check("load: no uncaught page errors", pageErrors.length === 0, pageErrors.slice(0, 2).join(" | ") || "clean");

  const total = await page.locator("#cards .card").count();
  check("render: all cards present", total === base.cards, `${total} cards`);
  const status0 = await page.locator("#filterStatus").innerText();
  check("render: status badge shows full count", status0.replace(/\s+/g, " ") === `${total} / ${total} shown`, status0);

  // hero above the fold at 1440x900
  const h1Box = await page.locator("h1").boundingBox();
  const statsBox = await page.locator("#stats").boundingBox();
  check("hero: name and stats visible at 1440x900", !!h1Box && !!statsBox && h1Box.y < 900 && statsBox.y < 900, `h1.y=${Math.round(h1Box?.y ?? -1)} stats.y=${Math.round(statsBox?.y ?? -1)}`);

  // filters
  const filters = await page.locator(".filter").all();
  let filterOk = true; const filterDetail = [];
  for (const f of filters) {
    const cat = await f.getAttribute("data-filter");
    const n = parseInt((await f.locator(".count").innerText()).trim(), 10);
    await f.click();
    const vis = await page.locator("#cards .card:not(.hidden)").count();
    const status = (await page.locator("#filterStatus").innerText()).replace(/\s+/g, " ");
    const pressed = await f.getAttribute("aria-pressed");
    const ok = vis === n && status === `${n} / ${total} shown` && pressed === "true";
    if (!ok) filterOk = false;
    filterDetail.push(`${cat}:${vis}/${n}`);
  }
  check("filter: every chip shows exactly its count and updates the badge", filterOk, filterDetail.join(" "));
  await page.locator('.filter[data-filter="all"]').click();
  check("filter: all restored", (await page.locator("#cards .card:not(.hidden)").count()) === total);

  // dialog open via click + hash + Esc + focus restore
  const firstBtn = page.locator('.card-btn[data-case="sophie"]');
  await firstBtn.scrollIntoViewIfNeeded();
  await firstBtn.click();
  await page.waitForTimeout(150);
  const open1 = await page.locator("#case-sophie").evaluate(d => d.open === true);
  const hash1 = await page.evaluate(() => location.hash);
  check("dialog: click opens the matching case", open1 && hash1 === "#case/sophie", `open=${open1} hash=${hash1}`);
  const caseSections = await page.locator("#case-sophie .case-sec h3").evaluateAll(els => els.map(e => e.textContent.trim()));
  check("dialog: case sections rendered", caseSections.join(",") === "Problem,What I built,Evidence", caseSections.join(","));
  const geom = await page.locator("#case-sophie").evaluate(d => {
    const r = d.getBoundingClientRect();
    const sec = d.querySelector(".case-sec");
    return { w: r.width, h: r.height, centred: Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 4 && Math.abs((r.top + r.bottom) / 2 - innerHeight / 2) < 6, padTop: getComputedStyle(sec).paddingTop };
  });
  check("dialog: centred, sized to content, no section padding bloat", geom.centred && geom.w <= 800 && geom.h < 700 && geom.padTop === "0px", `w=${Math.round(geom.w)} h=${Math.round(geom.h)} centred=${geom.centred} pad=${geom.padTop}`);
  await page.keyboard.press("Escape");
  const cleared = await page.waitForFunction(() => !location.hash.startsWith("#case/"), null, { timeout: 1500 }).then(() => true, () => false);
  const closed1 = await page.locator("#case-sophie").evaluate(d => d.open === false);
  const hash2 = await page.evaluate(() => location.hash);
  const focused = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-case"));
  check("dialog: Escape closes and clears the case hash", cleared && closed1 && !hash2.startsWith("#case/"), `open=${!closed1} hash=${hash2}`);
  check("dialog: focus returns to the card that opened it", focused === "sophie", `focused=${focused}`);

  // every card opens its own dialog
  let allOpen = true; const openErr = [];
  const slugs = await page.evaluate(() => [...document.querySelectorAll(".card-btn[data-case]")].map(b => b.getAttribute("data-case")));
  for (const slug of slugs) {
    await page.locator(`.card-btn[data-case="${slug}"]`).scrollIntoViewIfNeeded();
    await page.locator(`.card-btn[data-case="${slug}"]`).click();
    const isOpen = await page.locator(`#case-${slug}`).evaluate(d => d.open === true);
    const h = await page.evaluate(() => location.hash);
    if (!isOpen || h !== `#case/${slug}`) { allOpen = false; openErr.push(slug); }
    await page.locator(`#case-${slug} [data-close]`).click();
    await page.waitForTimeout(40);
  }
  check("dialog: every card opens its own case and closes", allOpen, openErr.length ? `failed: ${openErr.join(",")}` : `${slugs.length} opened`);

  // deep link
  const page2 = await ctx.newPage();
  await page2.goto(`${url}#case/vault-rag`, { waitUntil: "load" });
  await page2.waitForTimeout(200);
  const deepOpen = await page2.locator("#case-vault-rag").evaluate(d => d.open === true);
  check("routing: deep link opens the case", deepOpen);
  await page2.getByRole("button", { name: /close case study/i }).click();
  const deepCleared = await page2.waitForFunction(() => !location.hash.startsWith("#case/"), null, { timeout: 1500 }).then(() => true, () => false);
  check("routing: deep-linked case closes without leaving a case hash", deepCleared, await page2.evaluate(() => location.hash));

  // back/forward
  const page3 = await ctx.newPage();
  await page3.goto(url, { waitUntil: "load" });
  await page3.locator('.card-btn[data-case="echo"]').scrollIntoViewIfNeeded();
  await page3.locator('.card-btn[data-case="echo"]').click();
  await page3.waitForTimeout(150);
  await page3.goBack();
  await page3.waitForTimeout(250);
  const afterBack = await page3.locator("#case-echo").evaluate(d => d.open === false);
  check("routing: browser Back closes the case", afterBack);
  await page3.close();
  await page2.close();

  // mobile width
  const mctx = await browser.newContext({ viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true });
  const mpage = await mctx.newPage();
  await mpage.goto(url, { waitUntil: "load" });
  await mpage.waitForTimeout(400);
  const overflow = await mpage.evaluate(() => {
    const de = document.documentElement;
    const offenders = [...document.querySelectorAll("body *")].filter(el => el.getBoundingClientRect().right > de.clientWidth + 1 && el.offsetParent !== null)
      .slice(0, 5).map(el => el.className || el.tagName);
    return { scroll: de.scrollWidth, client: de.clientWidth, offenders };
  });
  check("mobile: no horizontal scroll at 375px", overflow.scroll <= overflow.client + 1, `scrollWidth=${overflow.scroll} clientWidth=${overflow.client} ${overflow.offenders.join(",")}`);
  const menuVisibleBefore = await mpage.locator("#navLinks").isVisible();
  await mpage.locator("#menuBtn").click();
  const menuVisibleAfter = await mpage.locator("#navLinks").isVisible();
  check("mobile: menu button opens nav", !menuVisibleBefore && menuVisibleAfter, `before=${menuVisibleBefore} after=${menuVisibleAfter}`);
  await mpage.screenshot({ path: path.join(ROOT, ".100x/shots/mobile-375.png"), fullPage: false });
  await mctx.close();

  // résumé PDF
  const pdfPath = path.join(ROOT, "resume.pdf");
  const pdfExists = fs.existsSync(pdfPath);
  const pdfPages = pdfExists ? (fs.readFileSync(pdfPath).toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length : 0;
  check("resume: resume.pdf exists and prints as 2 pages", pdfExists && pdfPages === 2, `${pdfExists ? pdfPages + " pages" : "missing"}`);
  const rpage = await ctx.newPage();
  await rpage.goto(`http://127.0.0.1:${port}/resume.html`, { waitUntil: "load" });
  const rSections = await rpage.locator("h2").count();
  const rHasPdfLink = await rpage.locator('a[href="resume.pdf"]').count();
  check("resume: resume.html renders with sections and a PDF link", rSections >= 6 && rHasPdfLink === 1, `${rSections} sections, pdf link ${rHasPdfLink}`);
  await rpage.close();

  // JS disabled
  const nctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
  const npage = await nctx.newPage();
  await npage.goto(url, { waitUntil: "load" });
  const nojsCards = await npage.locator("#cards .card").evaluateAll(els => els.filter(e => e.getBoundingClientRect().height > 40).length);
  check("no-JS: cards render visibly", nojsCards === total, `${nojsCards}/${total}`);
  await nctx.close();

  // screenshots for the record
  const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const spage = await sctx.newPage();
  await spage.goto(url, { waitUntil: "load" });
  await spage.waitForTimeout(700);
  await spage.screenshot({ path: path.join(ROOT, ".100x/shots/desktop-hero.png") });
  await spage.locator("#work").scrollIntoViewIfNeeded();
  await spage.waitForTimeout(500);
  await spage.screenshot({ path: path.join(ROOT, ".100x/shots/desktop-work.png") });
  await spage.locator('.card-btn[data-case="llm-qa-classifier"]').click();
  await spage.waitForTimeout(300);
  await spage.screenshot({ path: path.join(ROOT, ".100x/shots/desktop-case.png") });
  await sctx.close();
} finally {
  await browser.close();
  server.close();
}

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
