// Cross-platform prepack script to make zeltra-mcp 100% standalone when published to npm
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(pkgRoot, '../..');
const vendorRoot = path.join(pkgRoot, 'vendor');
const sourceComponents=path.join(repoRoot,'packages','components');
const archiveFile=path.join(sourceComponents,'native-assets.zasset');
const credits=path.join(sourceComponents,'native-credits');
if(!fs.existsSync(archiveFile)||!fs.existsSync(path.join(credits,'build-metrics.json')))execFileSync(process.execPath,[path.join(repoRoot,'scripts','build-native-index.js')],{stdio:'inherit'});
const {openArchive}=await import('../../components/native-archive.js');
const {ICONIFY_VERSION,LOBE_VERSION}=await import('../../components/native-assets.js');
const verified=openArchive(archiveFile);
if(verified.index.iconify!==ICONIFY_VERSION||verified.index.lobe!==LOBE_VERSION||verified.index.total!==590479||Object.keys(verified.index.collections).length!==296||verified.index.skipped!==77670)throw Error('Incomplete native archive: rebuild with npm run assets:index');

fs.rmSync(vendorRoot, { recursive: true, force: true });
fs.mkdirSync(vendorRoot, { recursive: true });

for (const dir of ['schema', 'engine', 'components', 'web']) {
  const src = path.join(repoRoot, 'packages', dir);
  const dst = path.join(vendorRoot, dir);
  fs.cpSync(src, dst, {
    recursive: true,
    filter: (p) => !/(?:^|[\\/])(?:test|.*\.test)\.js$/.test(p) && !p.includes('node_modules') && !p.endsWith('native-index.json') && !p.includes('native-assets.zasset.tmp-'),
  });
}

console.log('Prepared standalone vendor bundle with '+verified.index.total+' compressed native entries. Archive bytes: '+fs.statSync(archiveFile).size);
