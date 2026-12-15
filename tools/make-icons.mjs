// Renders icons/icon.svg to the PNG sizes Chrome needs. Needs puppeteer, like test.mjs.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const puppeteer = createRequire(join(process.env.PUPPETEER_DIR || join(root, 'node_modules'), 'x.js'))('puppeteer');
const svg = readFileSync(join(root, 'icons/icon.svg'), 'utf8');
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage();
for (const size of [16, 32, 48, 128]) {
  await page.setViewport({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: join(root, `icons/${size}.png`), omitBackground: true });
}
await browser.close();
