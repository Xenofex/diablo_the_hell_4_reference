#!/usr/bin/env node
/**
 * publish-agent.mjs — write the agent catalogue into dist/web after the web build.
 *
 *   node scripts/publish-agent.mjs
 *
 * Builds th4.sqlite, server-renders droprules.html, and copies QUERY.md, llms.txt, and SKILL.md from the repo root.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(root, 'dist', 'web');

if (!fs.existsSync(path.join(web, 'index.html'))) {
  console.error('dist/web/index.html is missing; run the web build first');
  process.exit(1);
}

function run(script, args) {
  const built = spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], {
    cwd: root,
    stdio: 'inherit',
  });
  if (built.status !== 0) process.exit(built.status ?? 1);
}

run('build-sqlite.mjs', ['--out', path.join(web, 'th4.sqlite')]);
run('build-droprules.mjs', ['--out', web]);

for (const name of ['QUERY.md', 'llms.txt', 'SKILL.md']) {
  const src = path.join(root, name);
  if (!fs.existsSync(src)) {
    console.error(`${name} is missing from the repo root`);
    process.exit(1);
  }
  fs.copyFileSync(src, path.join(web, name));
  console.log(`copied ${name} to ${path.join(web, name)}`);
}
