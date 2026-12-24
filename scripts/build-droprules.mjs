#!/usr/bin/env node
/**
 * build-droprules.mjs — server-render the Drop Rules page to static HTML.
 *
 *   node scripts/build-droprules.mjs [--out dist/web]
 *
 * The copy comes from src/components/DropRulesPage.tsx. The web build must
 * already have written dist/web/index.html so this file can reuse its CSS.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const OUT_DIR = path.resolve(arg('--out', path.join(root, 'dist', 'web')));
const webIndex = path.join(OUT_DIR, 'index.html');
if (!fs.existsSync(webIndex)) {
  console.error(`${webIndex} is missing; run the web build first`);
  process.exit(1);
}

const indexHtml = fs.readFileSync(webIndex, 'utf8');
const cssHrefs = [...indexHtml.matchAll(/\bhref="(\.\/assets\/[^"]+\.css)"/g)].map(match => match[1]);
if (!cssHrefs.length) {
  console.error('dist/web/index.html has no stylesheet link');
  process.exit(1);
}

const TOC = [
  ['kill', '1 · What a kill drops'],
  ['bosses', '2 · Bosses'],
  ['base', '3 · Which base can drop'],
  ['quality', '4 · White, magic, unique'],
  ['chests', '5 · Chests and objects'],
  ['shops', '6 · Shops'],
  ['equip', '7 · Finding vs wearing'],
  ['why', '8 · Why can’t I get X?'],
  ['example', '9 · Worked example'],
  ['not-modelled', '10 · Not modelled yet'],
];

function staticHtml(body) {
  let html = body
    .replaceAll(' href="/"', ' href="./"')
    .replaceAll(' href="/items"', ' href="./#/items"')
    .replaceAll(' data-discover="true"', '');

  const toc = `<nav class="rules-toc" aria-label="Sections">${TOC.map(
    ([id, label]) => `<a href="#${id}">${label}</a>`,
  ).join('')}</nav>`;
  html = html.replace(/<nav class="rules-toc"[\s\S]*?<\/nav>/, toc);
  return html;
}

const vite = await createServer({
  root,
  server: { middlewareMode: true },
  appType: 'custom',
  mode: 'web',
});

let body;
try {
  const mod = await vite.ssrLoadModule('/src/components/DropRulesPage.tsx');
  body = renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(mod.default)),
  );
} finally {
  await vite.close();
}

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#0c0a08" />
    <title>Drop Rules — The Hell 4 Reference</title>
    <meta
      name="description"
      content="How The Hell 4 decides what a monster, chest, or shop drops, including Magic Find and unique chance."
    />
    <link rel="describedby" href="./llms.txt" />
    ${cssHrefs.map(href => `<link rel="stylesheet" href="${href}" />`).join('\n    ')}
    <style>
      .rules-toc a{padding:3px 10px; border:1px solid var(--line2); border-radius:999px; font:600 12.5px var(--sans); color:var(--muted); background:var(--panel); text-decoration:none}
      .rules-toc a:hover{color:var(--gold2); border-color:#7a5e2f}
    </style>
  </head>
  <body>
    ${staticHtml(body)}
  </body>
</html>
`;

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const name of fs.readdirSync(OUT_DIR)) {
  if (name === 'droprules.md' || /^droprules-.+\.md$/.test(name)) {
    fs.unlinkSync(path.join(OUT_DIR, name));
  }
}
const outFile = path.join(OUT_DIR, 'droprules.html');
fs.writeFileSync(outFile, page);
console.log(`wrote ${outFile} (${fs.statSync(outFile).size} bytes)`);
