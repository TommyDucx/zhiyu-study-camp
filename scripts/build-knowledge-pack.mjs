#!/usr/bin/env node
/*
 * Build a local knowledge-point pack from the private review HTML library.
 *
 * The generated pack is intentionally ignored by git. It requires
 * playwright-core and a Chromium executable:
 *
 *   PLAYWRIGHT_CORE_PATH=/path/to/playwright-core \
 *   CHROMIUM_PATH="/path/to/Google Chrome for Testing" \
 *   node scripts/build-knowledge-pack.mjs --source .. --out knowledge-pack
 *
 * Reruns skip documents whose sidecar JSON already exists. Pass --force to
 * regenerate everything.
 */
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const library = require('../src/library.js');

function arg(name, fallback = '') {
  const index = process.argv.indexOf('--' + name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const sourceRoot = resolve(arg('source', join(root, '..')));
const outRoot = resolve(arg('out', join(root, 'knowledge-pack')));
const only = arg('only');
const limit = Number(arg('limit', '0')) || 0;
const force = process.argv.includes('--force');
const concurrency = Math.max(1, Math.min(4, Number(arg('concurrency', '1')) || 1));

const PLAYWRIGHT_CORE = process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core';

function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(base)) return null;
  const versions = [];
  try {
    for (const entry of require('node:fs').readdirSync(base)) {
      if (/^chromium-\d+$/.test(entry)) versions.push(entry);
    }
  } catch {}
  versions.sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const version of versions) {
    for (const relative of [
      'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-linux/chrome',
      'chrome-win/chrome.exe',
    ]) {
      const candidate = join(base, version, relative);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function sha(value, size = 12) {
  return createHash('sha1').update(value).digest('hex').slice(0, size);
}

async function walkHtml(dir, prefix = '') {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (['_work', '绘图工具', '原稿备份', 'node_modules', 'pdf_pages'].includes(entry.name)) continue;
      files.push(...await walkHtml(join(dir, entry.name), nextPrefix));
    } else if (entry.name.toLowerCase().endsWith('.html')) {
      files.push(nextPrefix);
    }
  }
  return files;
}

function safeTitle(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function validDocTitle(path) {
  const raw = basename(path).replace(/\.html?$/i, '');
  return library.cleanDocumentTitle(raw);
}

function isTocTitle(title) {
  return /^(?:\d{1,2}[.、\s-]*)?(?:〇\s*)?目录(?:结构|与|$)/.test(String(title || '').trim());
}

function pointPage(title, cssRelative, sectionHtml) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="${cssRelative}">
</head>
<body>
<main class="zy-point">
${sectionHtml}
</main>
</body>
</html>
`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function resetCss() {
  return `
html,body{margin:0!important;padding:0!important;min-height:100%;overflow-x:hidden!important}
body{display:block!important}
.zy-point{max-width:980px;margin:0 auto;padding:30px clamp(16px,4vw,44px) 72px;box-sizing:border-box}
.zy-point img,.zy-point svg,.zy-point table,.zy-point iframe{max-width:100%}
.zy-point .shell,.zy-point .wrap,.zy-point .layout,.zy-point .page-shell{display:block!important;width:auto!important;max-width:none!important;margin:0!important;padding:0!important;background:none!important}
.zy-point nav,.zy-point aside,.zy-point header,.zy-point footer,.zy-point script{display:none!important}
`;
}

async function loadPlaywright() {
  try {
    return require(PLAYWRIGHT_CORE);
  } catch (error) {
    throw new Error(`Cannot load playwright-core. Set PLAYWRIGHT_CORE_PATH. ${error.message}`);
  }
}

let browserInstance = null;
let chromiumModule = null;
let chromiumPath = null;

async function browser() {
  if (!chromiumModule) {
    chromiumModule = await loadPlaywright();
    chromiumPath = findChromium();
    if (!chromiumPath) throw new Error('No Chromium found. Set CHROMIUM_PATH.');
  }
  if (!browserInstance || !browserInstance.isConnected()) {
    browserInstance = await chromiumModule.chromium.launch({
      headless: true,
      executablePath: chromiumPath,
      args: ['--no-sandbox', '--allow-file-access-from-files', '--disable-dev-shm-usage'],
    });
  }
  return browserInstance;
}

async function closeBrowser() {
  if (browserInstance) {
    try { await browserInstance.close(); } catch {}
    browserInstance = null;
  }
}

async function processDocument(relativePath) {
  const sourcePath = join(sourceRoot, relativePath);
  const info = await stat(sourcePath);
  const docId = 'd-' + sha(relativePath, 10);
  const sidecarPath = join(outRoot, 'documents', `${docId}.json`);
  if (!force && existsSync(sidecarPath)) {
    const existing = JSON.parse(await readFile(sidecarPath, 'utf8'));
    if (existing.sourceModified === info.mtimeMs) return existing;
  }

  const page = await (await browser()).newPage({ viewport: { width: 1280, height: 900 } });
  page.on('dialog', (dialog) => dialog.dismiss());
  const url = pathToFileURL(sourcePath).href;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.evaluate(async () => {
    try { await document.fonts?.ready; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 350));
  });

  const setup = await page.evaluate(() => {
    const blocked = (el) => el.closest('nav,aside,header,footer') || /toc|rail|sidebar|menu/i.test(String(el.className || '') + ' ' + String(el.id || ''));
    const headings = [...document.querySelectorAll('h1,h2,h3,h4')]
      .filter((heading) => !blocked(heading) && heading.textContent.trim());
    const levels = headings.map((heading) => Number(heading.tagName[1]));
    const leaves = headings.map((heading, index) => levels[index + 1] === undefined || levels[index + 1] <= levels[index]);
    function chain(element) {
      const items = [];
      while (element) { items.unshift(element); element = element.parentElement; }
      return items;
    }
    const chains = headings.map(chain);
    let common = chains[0] || [document.body];
    for (const current of chains.slice(1)) {
      let index = 0;
      while (index < common.length && index < current.length && common[index] === current[index]) index += 1;
      common = common.slice(0, index);
    }
    const contentRoot = common[common.length - 1] || document.body;
    const styleTexts = [...document.querySelectorAll('style')].map((style) => style.textContent || '');
    const uniqueStyles = [...new Set(styleTexts.filter((text) => text.trim()))];
    const style = uniqueStyles.join('\n');
    window.__ZY_PACK = {
      headings,
      levels,
      leaves,
      contentRoot,
      extract(index, whole = false) {
        const heading = headings[index];
        const range = document.createRange();
        if (whole || !heading) {
          range.selectNodeContents(contentRoot);
        } else {
          range.setStartBefore(heading);
          const next = headings[index + 1];
          if (next && Number(next.tagName[1]) <= Number(heading.tagName[1])) range.setEndBefore(next);
          else range.setEnd(contentRoot, contentRoot.childNodes.length);
        }
        const holder = document.createElement('div');
        holder.appendChild(range.cloneContents());
        holder.querySelectorAll('script,nav,aside,header,footer,[class*="toc"],[id*="toc"],[class*="rail"],[class*="sidebar"],[class*="backtop"],[class*="back-top"]').forEach((node) => node.remove());
        holder.querySelectorAll('.shell,.wrap,.layout,.page-shell').forEach((node) => {
          node.style.display = 'block';
          node.style.width = 'auto';
          node.style.maxWidth = 'none';
          node.style.margin = '0';
          node.style.padding = '0';
        });
        return { html: holder.innerHTML, text: (holder.textContent || '').replace(/\s+/g, ' ').trim() };
      },
    };
    return {
      title: document.title || '',
      headings: headings.map((heading, index) => ({
        index,
        level: levels[index],
        title: (heading.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
        leaf: leaves[index],
      })),
      style,
      rootTag: contentRoot.tagName,
      rootId: contentRoot.id || '',
      rootClass: String(contentRoot.className || ''),
    };
  });

  let headings = setup.headings;
  let skippedTitleHeading = false;
  if (headings.length && headings[0].level === 1 && !headings[0].leaf &&
      headings.filter((heading) => heading.level === 1).length === 1) {
    skippedTitleHeading = true;
  }

  const branchStack = [];
  const points = [];
  let pointIndex = 0;
  for (const heading of headings) {
    if (skippedTitleHeading && heading.index === headings[0].index) continue;
    if (isTocTitle(heading.title)) continue;
    while (branchStack.length && branchStack.at(-1).level >= heading.level) branchStack.pop();
    if (heading.leaf) {
      const extracted = await page.evaluate((index) => window.__ZY_PACK.extract(index, false), heading.index);
      const pointId = 'p-' + sha(`${relativePath}#${heading.index}:${heading.title}`, 14);
      const file = `points/${pointId}.html`;
      const cssRelative = `../styles/${docId}.css`;
      await writeFile(join(outRoot, file), pointPage(heading.title, cssRelative, extracted.html), 'utf8');
      points.push({
        id: pointId,
        title: heading.title,
        level: heading.level,
        order: pointIndex,
        file,
        headingPath: branchStack.map((branch) => branch.title),
        excerpt: extracted.text.slice(0, 260),
      });
      pointIndex += 1;
    } else {
      branchStack.push({ level: heading.level, title: heading.title });
    }
  }

  if (!points.length) {
    const extracted = await page.evaluate(() => window.__ZY_PACK.extract(-1, true));
    const pointId = 'p-' + sha(`${relativePath}#whole`, 14);
    const file = `points/${pointId}.html`;
    await writeFile(join(outRoot, file), pointPage(validDocTitle(relativePath), `../styles/${docId}.css`, extracted.html), 'utf8');
    points.push({
      id: pointId,
      title: validDocTitle(relativePath),
      level: 1,
      order: 0,
      file,
      headingPath: [],
      excerpt: extracted.text.slice(0, 260),
    });
  }

  const cssPath = join(outRoot, 'styles', `${docId}.css`);
  await writeFile(cssPath, `${setup.style}\n${resetCss()}`, 'utf8');
  const folderParts = relativePath.split('/');
  const subject = folderParts[0];
  const folderPath = folderParts.slice(1, -1).join('/');
  const record = {
    id: docId,
    source: relativePath,
    fileName: basename(relativePath),
    title: validDocTitle(relativePath),
    pageTitle: setup.title,
    subject,
    folderPath,
    sourceModified: info.mtimeMs,
    css: `styles/${docId}.css`,
    points,
  };
  await writeFile(sidecarPath, JSON.stringify(record, null, 2), 'utf8');
  await page.close();
  return record;
}

async function main() {
  await mkdir(join(outRoot, 'documents'), { recursive: true });
  await mkdir(join(outRoot, 'points'), { recursive: true });
  await mkdir(join(outRoot, 'styles'), { recursive: true });

  const allHtml = [];
  for (const subject of library.KNOWN_SUBJECTS) {
    const dir = join(sourceRoot, subject);
    if (!existsSync(dir)) continue;
    allHtml.push(...await walkHtml(dir, subject));
  }
  let files = allHtml
    .filter((path) => library.isReviewHtml(path))
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true }));
  if (only) files = files.filter((file) => file.includes(only));
  if (limit) files = files.slice(0, limit);
  console.log(`Knowledge pack: ${files.length} documents -> ${outRoot}`);

  const records = [];
  let count = 0;
  for (const file of files) {
    count += 1;
    const started = Date.now();
    try {
      const record = await processDocument(file);
      records.push(record);
      console.log(`[${count}/${files.length}] ${file} · ${record.points.length} points · ${((Date.now() - started) / 1000).toFixed(1)}s`);
    } catch (error) {
      console.error(`[${count}/${files.length}] FAILED ${file}: ${error.message}`);
    }
    if (count % 6 === 0) {
      await closeBrowser();
      if (global.gc) global.gc();
    }
  }
  await closeBrowser();

  const allSidecars = (await readdir(join(outRoot, 'documents'))).filter((name) => name.endsWith('.json'));
  const documents = [];
  for (const name of allSidecars) {
    documents.push(JSON.parse(await readFile(join(outRoot, 'documents', name), 'utf8')));
  }
  documents.sort((a, b) => a.source.localeCompare(b.source, 'zh-Hans-CN', { numeric: true }));
  const points = documents.flatMap((doc) => doc.points.map((point) => ({
    ...point,
    docId: doc.id,
    documentPath: doc.source,
    documentTitle: doc.title,
    subject: doc.subject,
    folderPath: doc.folderPath,
  })));
  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    sourceName: basename(sourceRoot),
    documents: documents.map(({ points: docPoints, ...doc }) => ({ ...doc, pointCount: docPoints.length })),
    points,
    stats: {
      documents: documents.length,
      points: points.length,
      bySubject: Object.fromEntries(library.KNOWN_SUBJECTS.map((subject) => [subject, points.filter((point) => point.subject === subject).length])),
    },
  };
  await writeFile(join(outRoot, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log(JSON.stringify(manifest.stats, null, 2));
}

main().catch(async (error) => {
  console.error(error);
  await closeBrowser();
  process.exit(1);
});
