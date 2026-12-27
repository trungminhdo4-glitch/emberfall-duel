// Parse-check every game/*.js module (recursive) with vm.SourceTextModule.
// Run: node --experimental-vm-modules scripts/parse-check.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const root = new URL('../game/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
let checked = 0;
let bad = 0;

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.js')) {
      const src = readFileSync(full, 'utf8');
      checked += 1;
      try {
        new vm.SourceTextModule(src);
        console.log('OK', full.slice(root.length), 'CRLF=' + (src.match(/\r\n/g) || []).length);
      } catch (error) {
        bad += 1;
        console.log('FAIL', full, error.message);
      }
    }
  }
}

walk(root);
console.log(`parse-check: ${checked} files, ${bad} failed`);
process.exit(bad ? 1 : 0);
