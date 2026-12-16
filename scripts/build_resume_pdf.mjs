#!/usr/bin/env node
/* build_resume_pdf.mjs — print resume.html to resume.pdf with headless Chromium.
 * Usage: node scripts/build_resume_pdf.mjs
 */
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(os.homedir(), ".100x/node_modules/playwright"));

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(path.join(ROOT, "resume.html")).href, { waitUntil: "load" });
await page.pdf({
  path: path.join(ROOT, "resume.pdf"),
  printBackground: true,
  preferCSSPageSize: true,
});
await browser.close();
console.log("wrote resume.pdf");
