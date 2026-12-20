// Cross-platform prepack script to make zeltra-mcp 100% standalone when published to npm
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(pkgRoot, '../..');
const vendorRoot = path.join(pkgRoot, 'vendor');

fs.rmSync(vendorRoot, { recursive: true, force: true });
fs.mkdirSync(vendorRoot, { recursive: true });

for (const dir of ['schema', 'engine', 'components', 'web']) {
  const src = path.join(repoRoot, 'packages', dir);
  const dst = path.join(vendorRoot, dir);
  fs.cpSync(src, dst, {
    recursive: true,
    filter: (p) => !/(?:^|[\\/])(?:test|.*\.test)\.js$/.test(p) && !p.includes('node_modules') && !p.endsWith('native-index.json'),
  });
}

const {writeNativeIndex}=await import('../../components/native-assets.js');
const index=writeNativeIndex(path.join(vendorRoot,'components','native-index.json'),undefined,{log:line=>console.log(line)});
console.log('Prepared vendor bundle with '+index.total+' validated native assets across '+Object.keys(index.collections).length+' collections; '+index.skipped+' unsupported.');

