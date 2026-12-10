// Assemble source-slides.html (bons en SVG insérés, identifiants rendus
// uniques) et exporte chaque slide en PNG 1080 × 1350.
//
//   node build.mjs                          (carrousel : slides.template.html)
//   node build.mjs stories.template.html    (stories 1080 × 1920)
// Depuis ce dossier ; Playwright de galerie/tools.
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "..", "..", "tools", "x.js"));
const { chromium } = require("playwright");

const template = process.argv[2] || "slides.template.html";
const output = template.replace(".template.html", "") === "slides" ? "source-slides.html" : "source-" + template.replace(".template.html", ".html");
let html = await readFile(join(here, template), "utf8");
let n = 0;
html = await replaceAsync(html, /\{\{([a-z-]+)\}\}/g, async (all, name) => {
  const svg = await readFile(join(here, `${name}.svg`), "utf8");
  const p = `s${++n}`;
  return svg.replace(/id="c(\d+)"/g, `id="${p}c$1"`).replace(/url\(#c(\d+)\)/g, `url(#${p}c$1)`);
});
await writeFile(join(here, output), html);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium", args: ["--allow-file-access-from-files"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 2000 }, deviceScaleFactor: 1 });
await page.goto("file://" + join(here, output));
await page.evaluate(() => document.fonts.ready);
await page.waitForFunction(() => [...document.images].every((i) => i.complete) && [...document.querySelectorAll("svg image")].every((i) => i.getBBox().width > 0));
await page.waitForTimeout(600);
for (const id of await page.$$eval(".slide", (els) => els.map((e) => e.id))) {
  await page.locator(`#${id}`).screenshot({ path: join(here, `${id}.png`) });
  console.log(id);
}
await browser.close();

async function replaceAsync(text, re, fn) {
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    parts.push(text.slice(last, m.index), await fn(...m));
    last = m.index + m[0].length;
  }
  parts.push(text.slice(last));
  return parts.join("");
}
