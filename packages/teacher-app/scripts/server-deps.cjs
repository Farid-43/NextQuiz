// Collects the server's production dependencies for the installer (see extraResources
// in ../package.json). It copies the packages that npm installed from package-lock.json,
// so the installed teacher app runs the versions that the tests ran against.
//   node scripts/server-deps.cjs [output folder]
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../..');
const out = path.resolve(process.argv[2] || path.join(__dirname, '../server-deps'));
const bases = [path.join(root, 'node_modules'), path.join(root, 'packages/server/node_modules')];

const listed = execSync('npm ls --omit=dev --all --parseable --workspace=@nextquiz/server',
  { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split(/\r?\n/).filter(Boolean);

// Later bases win: a version installed for the server alone replaces a hoisted one.
const copies = bases.flatMap(base => listed
  .filter(dir => dir.startsWith(base + path.sep) && !fs.lstatSync(dir).isSymbolicLink())
  .map(dir => [dir, path.relative(base, dir)]));
const { dependencies } = require(path.join(root, 'packages/server/package.json'));
const missing = Object.keys(dependencies).filter(name => !copies.some(([, to]) => to === path.normalize(name)));
if (missing.length) throw new Error('Run npm install first. Missing: ' + missing.join(', '));

fs.rmSync(out, { recursive: true, force: true });
for (const [from, to] of copies) {
  fs.cpSync(from, path.join(out, to), { recursive: true,
    filter: file => !path.relative(from, file).split(path.sep).includes('node_modules') });
}
console.log(`Copied ${copies.length} packages to ${out}`);
