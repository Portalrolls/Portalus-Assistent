'use strict';
const { readdirSync, statSync } = require('node:fs');
const { join } = require('node:path');
const root = join(__dirname, '..');
const files = [];
function walk(dir) { for (const name of readdirSync(dir)) { if (name === 'node_modules' || name === 'dist') continue; const file = join(dir, name); if (statSync(file).isDirectory()) walk(file); else if (/\.(cjs|js)$/.test(name)) files.push(file); } }
walk(join(root, 'src'));
for (const file of files) { const result = require('node:child_process').spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }); if (result.status !== 0) { process.stderr.write(result.stderr); process.exit(result.status || 1); } }
console.log(`Checked ${files.length} JavaScript files.`);
