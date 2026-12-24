/**
 * check-split.mjs — fails the build if the two bundles drift apart.
 *
 *   dist/index.html  must be one file, still contain every catalogue, and not
 *                    load Google Analytics.
 *   dist/web/        the shell (HTML + its static imports) must not contain
 *                    perk rows, spell text, or items. The home page chunk may
 *                    contain perks and synergies, and must not contain the
 *                    other catalogues.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const web = path.join(dist, 'web');
const failures = [];

function fail(msg) {
  failures.push(msg);
}

function kb(n) {
  return (n / 1024).toFixed(1) + ' KB';
}

function gzipSize(buf) {
  return zlib.gzipSync(buf).length;
}

/** A long plain string that occurs in `part` and in none of `others`. */
function exclusiveSnippet(part, others) {
  const haystacks = others.map(value => JSON.stringify(value));
  const found = [];
  const walk = value => {
    if (typeof value === 'string') found.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(part);
  const safe = /^[A-Za-z0-9][A-Za-z0-9 ,.'():+\-/]*[A-Za-z0-9.]$/;
  const unique = found.filter(text => text.length >= 28 && safe.test(text) && haystacks.every(hay => !hay.includes(text)));
  unique.sort((a, b) => b.length - a.length);
  return unique[0] ?? null;
}

function staticImports(code) {
  const specs = [];
  // Static `from "./x"` / `import "./x"`. Dynamic `import()` is matched separately.
  const re = /\bfrom\s*[`'"](\.[^`'"]+)[`'"]|(?<![(\w])\bimport\s*[`'"](\.[^`'"]+)[`'"]/g;
  let match;
  while ((match = re.exec(code))) specs.push(match[1] || match[2]);
  return specs;
}

function dynamicImports(code) {
  const specs = [];
  // Vite emits import(`./Page.js`) with backticks.
  const re = /\bimport\s*\(\s*[`'"](\.[^`'"]+)[`'"]\s*\)/g;
  let match;
  while ((match = re.exec(code))) specs.push(match[1]);
  return specs;
}

/** Follow only static imports, so a dynamic route chunk is not treated as part of the shell. */
function walkStatic(startFile) {
  const files = [];
  const seen = new Set();
  const visit = file => {
    const rel = path.relative(web, file);
    if (seen.has(rel)) return;
    seen.add(rel);
    const buf = fs.readFileSync(file);
    files.push({ rel: rel.replaceAll('\\', '/'), buf, text: buf.toString('utf8') });
    if (!file.endsWith('.js')) return;
    for (const spec of staticImports(buf.toString('utf8'))) {
      visit(path.resolve(path.dirname(file), spec.split('?')[0]));
    }
  };
  visit(startFile);
  return files;
}

function contains(files, needle) {
  return files.filter(file => file.text.includes(needle)).map(file => file.rel);
}

const perks = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'perks.json'), 'utf8'));
const items = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'items.json'), 'utf8'));

const perkMarker = 'PERK_STRONG_ARM';
if (!JSON.stringify(perks.perks).includes(perkMarker)) fail(`perk marker ${perkMarker} is not in perks.json`);

const itemMarker = "Griswold's Fencer";
if (!JSON.stringify(items.uniques ?? items).includes(itemMarker)) fail(`item marker ${itemMarker} is not in items.json`);

const spellMarker = exclusiveSnippet(perks.spells, [perks.perks, perks.synergies, perks.traits, perks.classInfo, perks.gameChangers]);
const traitMarker = exclusiveSnippet(perks.traits, [perks.perks, perks.synergies, perks.spells, perks.classInfo, perks.gameChangers]);
const classMarker = exclusiveSnippet(perks.classInfo, [perks.perks, perks.synergies, perks.spells, perks.traits, perks.gameChangers]);
const gcMarker = exclusiveSnippet(perks.gameChangers, [perks.perks, perks.synergies, perks.spells, perks.traits, perks.classInfo]);
for (const [name, marker] of [
  ['spells', spellMarker],
  ['traits', traitMarker],
  ['class info', classMarker],
  ['game changers', gcMarker],
]) {
  if (!marker) fail(`could not find an exclusive snippet for ${name}`);
}

const offlinePath = path.join(dist, 'index.html');
if (!fs.existsSync(offlinePath)) fail('dist/index.html is missing');
const offline = fs.existsSync(offlinePath) ? fs.readFileSync(offlinePath, 'utf8') : '';
if (offline) {
  if (/<script\b[^>]*\bsrc=/i.test(offline)) fail('offline index.html references an external script');
  if (offline.includes('googletagmanager')) fail('offline index.html loads Google Analytics');
  if (/<link\b[^>]*rel=["']stylesheet["'][^>]*href=/i.test(offline)) fail('offline index.html references an external stylesheet');
  for (const marker of [perkMarker, itemMarker, spellMarker, traitMarker, classMarker, gcMarker]) {
    if (marker && !offline.includes(marker)) fail(`offline index.html is missing ${JSON.stringify(marker)}`);
  }
  const distEntries = fs.readdirSync(dist).filter(name => name !== 'web');
  if (distEntries.some(name => name !== 'index.html')) {
    fail(`offline dist/ should only contain index.html beside web/: ${distEntries.join(', ')}`);
  }
  if (!offline.includes('name="description"')) fail('offline index.html is missing a meta description');
}

const webIndex = path.join(web, 'index.html');
if (!fs.existsSync(webIndex)) fail('dist/web/index.html is missing');

let shell = [];
let home = [];
if (fs.existsSync(webIndex)) {
  const html = fs.readFileSync(webIndex, 'utf8');
  if (!html.includes('name="description"')) fail('web index.html is missing a meta description');
  if (!fs.existsSync(path.join(web, 'robots.txt'))) fail('web build is missing robots.txt');
  if (!html.includes('href="./llms.txt"')) fail('web index.html is missing the llms.txt link');
  for (const name of ['llms.txt', 'QUERY.md', 'SKILL.md', 'th4.sqlite', 'droprules.html']) {
    if (!fs.existsSync(path.join(web, name))) fail(`web build is missing ${name}`);
  }
  if (fs.existsSync(path.join(web, 'llms.txt'))) {
    const llms = fs.readFileSync(path.join(web, 'llms.txt'), 'utf8');
    if (!llms.includes('th4.sqlite') || !llms.includes('QUERY.md')) fail('llms.txt does not point at the catalogue files');
    if (!llms.includes('droprules.html')) fail('llms.txt does not point at droprules.html');
    if (!llms.includes('SKILL.md')) fail('llms.txt does not point at SKILL.md');
  }
  for (const name of ['llms.txt', 'QUERY.md', 'SKILL.md']) {
    const src = path.join(root, name);
    const published = path.join(web, name);
    if (!fs.existsSync(src)) fail(`${name} is missing from the repo root`);
    else if (fs.existsSync(published) && fs.readFileSync(src, 'utf8') !== fs.readFileSync(published, 'utf8')) {
      fail(`dist/web/${name} does not match the repo ${name}`);
    }
  }
  if (fs.existsSync(path.join(web, 'droprules.html'))) {
    const drops = fs.readFileSync(path.join(web, 'droprules.html'), 'utf8');
    if (drops.includes('<script')) fail('droprules.html should be static HTML without scripts');
    if (!drops.includes('BaseSTAT + floor(clvl/2) + 25')) fail('droprules.html is missing the monster stat gate');
    if (!drops.includes('Broad Sword')) fail('droprules.html is missing the worked example');
    if (!drops.includes('Magic Find')) fail('droprules.html is missing Magic Find');
    if (!drops.includes('id="kill"') || !drops.includes('id="not-modelled"')) fail('droprules.html is missing Drop Rules sections');
  }
  if (fs.existsSync(path.join(web, 'th4.sqlite'))) {
    const db = new DatabaseSync(path.join(web, 'th4.sqlite'), { readOnly: true });
    const counts = {
      perks: db.prepare("SELECT COUNT(*) AS n FROM entry WHERE kind = 'perk'").get().n,
      items: db.prepare('SELECT COUNT(*) AS n FROM item').get().n,
      shrines: db.prepare('SELECT COUNT(*) AS n FROM shrine').get().n,
    };
    db.close();
    if (counts.perks !== 203) fail(`th4.sqlite perk count is ${counts.perks}, expected 203`);
    if (counts.items !== 2895) fail(`th4.sqlite item count is ${counts.items}, expected 2895`);
    if (counts.shrines !== 35) fail(`th4.sqlite shrine count is ${counts.shrines}, expected 35`);
  }
  const hrefs = [...html.matchAll(/\b(?:src|href)="(\.\/[^"]+)"/g)].map(match => match[1]);
  const linked = hrefs.filter(href => href.endsWith('.js') || href.endsWith('.css'));
  if (!linked.some(href => href.endsWith('.js'))) fail('web index.html has no module script');
  for (const href of linked) {
    for (const file of walkStatic(path.resolve(web, href))) {
      if (!shell.some(item => item.rel === file.rel)) shell.push(file);
    }
  }

  const shellJs = shell.filter(file => file.rel.endsWith('.js'));
  let homeFile = '';
  const dynamic = [];
  for (const file of shellJs) {
    for (const spec of dynamicImports(file.text)) {
      dynamic.push(spec);
      if (!homeFile && spec.includes('PerksSynergiesPage')) {
        homeFile = path.resolve(web, path.dirname(file.rel), spec);
      }
    }
  }
  if (!homeFile) fail(`shell does not dynamically import the perks page (found: ${dynamic.join(', ') || 'none'})`);
  else home = walkStatic(homeFile);

  const shellHas = (marker, label) => {
    const hits = marker ? contains(shell, marker) : [];
    if (hits.length) fail(`shell contains ${label} in ${hits.join(', ')}`);
  };
  shellHas(perkMarker, 'perk rows');
  shellHas(itemMarker, 'items');
  shellHas(spellMarker, 'spells');
  shellHas(traitMarker, 'traits');
  shellHas(classMarker, 'class info');
  shellHas(gcMarker, 'game changers');

  const homeHas = (marker, label) => {
    const hits = marker ? contains(home, marker) : [];
    if (hits.length) fail(`home route contains ${label} in ${hits.join(', ')}`);
  };
  if (!contains(home, perkMarker).length) fail('home route does not contain the perk catalogue');
  homeHas(itemMarker, 'items');
  homeHas(spellMarker, 'spells');
  homeHas(traitMarker, 'traits');
  homeHas(classMarker, 'class info');
  homeHas(gcMarker, 'game changers');

  const allJs = [];
  const walkDir = dir => {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (fs.statSync(file).isDirectory()) walkDir(file);
      else if (name.endsWith('.js')) allJs.push(file);
    }
  };
  walkDir(web);
  const allText = allJs.map(file => fs.readFileSync(file, 'utf8'));
  if (itemMarker && !allText.some(text => text.includes(itemMarker))) fail('web build dropped the item catalogue');
  if (spellMarker && !allText.some(text => text.includes(spellMarker))) fail('web build dropped the spell catalogue');
}

const shellBytes = shell.reduce((sum, file) => sum + file.buf.length, 0);
const shellGzip = shell.reduce((sum, file) => sum + gzipSize(file.buf), 0);
const homeExtra = home.filter(file => !shell.some(item => item.rel === file.rel));
const homeBytes = shellBytes + homeExtra.reduce((sum, file) => sum + file.buf.length, 0);
const homeGzip = shellGzip + homeExtra.reduce((sum, file) => sum + gzipSize(file.buf), 0);

console.log('Split build');
console.log(`  offline file     ${kb(Buffer.byteLength(offline))}`);
console.log(`  web shell        ${kb(shellBytes)} raw, ${kb(shellGzip)} gzip (${shell.map(file => file.rel).join(', ') || 'missing'})`);
console.log(`  web home route   ${kb(homeBytes)} raw, ${kb(homeGzip)} gzip (shell + ${homeExtra.map(file => file.rel).join(', ') || 'no extra chunks'})`);
if (spellMarker) console.log(`  spell snippet    ${JSON.stringify(spellMarker.slice(0, 60))}`);

if (failures.length) {
  console.error(failures.map(msg => `FAIL ${msg}`).join('\n'));
  process.exit(1);
}
console.log('  catalogues stay out of the shell, and out of the home route except perks.');
