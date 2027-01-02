// Build the site that gets deployed.
//   node scripts/build-site.js <output folder> [masjidal_iqamah.json] [--test-release=1.2.3]
//
//   <output>/               the latest version, from this folder
//   <output>/v/1.0.0/       each release (v* tag), for the version picker
//   <output>/version.json   which build is live, so open pages notice a new one
//   <output>/releases.json  what the picker and "What's new" show
//
// A release keeps its own pages and code, but never its own times: every deploy gives all of them today's
// timetable, Masjidal copy and masjid settings. --test-release adds this folder as a release, for tests.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readChangelog } from './changelog.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SITE = /^(src|vendor|CNAME|sw\.js|salah_timings\.csv|[\w-]+\.(html|css))$/;
const CONFIG = 'src/masjid-config.js';
const TIMES = ['salah_timings.csv', 'masjidal_iqamah.json', CONFIG];
const MAX_RELEASES = 20;

const options = process.argv.slice(2).filter(a => a.startsWith('--'));
const [outputArg, masjidalCopy] = process.argv.slice(2).filter(a => !a.startsWith('--'));
if (!outputArg) throw new Error('Usage: node scripts/build-site.js <output folder> [masjidal_iqamah.json]');
const output = resolve(outputArg);
const testRelease = options.find(o => o.startsWith('--test-release='))?.split('=')[1];
const git = (...args) => execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();

function copySite(from, to) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from).filter(n => SITE.test(n))) cpSync(join(from, name), join(to, name), { recursive: true });
}

/** Name the build in each page, so browsers can cache its files until they change. */
function stamp(folder, build, version) {
  for (const name of readdirSync(folder).filter(n => n.endsWith('.html'))) {
    const page = readFileSync(join(folder, name), 'utf8')
      .replaceAll('?v=dev', `?v=${build}`)
      .replace("version = 'dev';", `version = '${build}';`)
      .replace('<meta name="version" content="dev">', `<meta name="version" content="${version}">`);
    if (/\?v=dev|version = 'dev'|content="dev"/.test(page) || !page.includes(`version = '${build}';`) || !page.includes(`content="${version}"`)) {
      throw new Error(`${name} could not be stamped with its version.`);
    }
    writeFileSync(join(folder, name), page);
  }
}

/** Tell the service worker which files make up the build. Releases before 1.1.0 have none. */
function listFiles(folder, build) {
  const path = join(folder, 'sw.js');
  if (!existsSync(path)) return;
  const files = [
    ...readdirSync(folder).filter(n => n.endsWith('.html')),
    ...[...readdirSync(folder).filter(n => n.endsWith('.css')), ...['src', 'vendor'].flatMap(d => readdirSync(join(folder, d)).map(n => `${d}/${n}`))].map(n => `${n}?v=${build}`),
  ];
  const worker = readFileSync(path, 'utf8').replace("const BUILD = 'dev';", `const BUILD = '${build}';`).replace('const FILES = [];', `const FILES = ${JSON.stringify(files)};`);
  if (!worker.includes(`'${build}'`) || worker.includes('const FILES = [];')) throw new Error('sw.js could not be given its files.');
  writeFileSync(path, worker);
}

const exportsOf = file => [...readFileSync(file, 'utf8').matchAll(/^export const (\w+)/gm)].map(m => m[1]);

// --- The latest version ---
rmSync(output, { recursive: true, force: true });
copySite(ROOT, output);
if (masjidalCopy && existsSync(masjidalCopy)) cpSync(masjidalCopy, join(output, 'masjidal_iqamah.json'));

const log = readChangelog(readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8'));
const build = git('rev-parse', '--short', 'HEAD');
const number = readFileSync(join(ROOT, 'VERSION'), 'utf8').trim();
const order = tag => tag.slice(1).split('.').map(Number);
const tags = git('tag', '--list', 'v*').split('\n').filter(t => /^v\d+\.\d+\.\d+$/.test(t))
  .sort((a, b) => order(b).reduce((found, n, i) => found || n - order(a)[i], 0)).slice(0, MAX_RELEASES);
const released = tags.includes(`v${number}`) && git('rev-list', '-n', '1', `v${number}`) === git('rev-parse', 'HEAD');
const version = released ? number : `${number}+${build}`;
stamp(output, build, version);
listFiles(output, build);

// --- Releases ---
const releases = [];
function addRelease(id, source, commit) {
  const missing = exportsOf(join(source, CONFIG)).filter(name => !exportsOf(join(ROOT, CONFIG)).includes(name));
  if (missing.length) {
    // It could not use today's settings, and with its own it might show the wrong Iqamah
    console.log(`::warning title=Version ${id} left out::It needs ${missing.join(', ')}, which ${CONFIG} no longer has.`);
    return;
  }
  const path = `v/${id}/`;
  const folder = join(output, path);
  copySite(source, folder);
  rmSync(join(folder, 'CNAME'), { force: true });
  for (const name of TIMES) {
    rmSync(join(folder, name), { force: true });
    if (existsSync(join(output, name))) cpSync(join(output, name), join(folder, name));
  }
  const config = createHash('sha256').update(readFileSync(join(folder, CONFIG))).digest('hex').slice(0, 7);
  stamp(folder, `${commit}-${config}`, id);
  listFiles(folder, `${commit}-${config}`);
  releases.push({ version: id, path, date: log.find(e => e.version === id)?.date ?? '' });
}
if (testRelease) addRelease(testRelease, ROOT, build);
for (const tag of tags) {
  const source = mkdtempSync(join(tmpdir(), 'release-'));
  try {
    execFileSync('tar', ['-x', '-C', source], { input: execFileSync('git', ['archive', tag], { cwd: ROOT, maxBuffer: 1e9 }) });
    addRelease(tag.slice(1), source, git('rev-parse', '--short', `${tag}^{commit}`));
  } catch (e) {
    // An old release must never stop today's times from being published
    rmSync(join(output, 'v', tag.slice(1)), { recursive: true, force: true });
    console.log(`::warning title=Version ${tag.slice(1)} left out::${e.message}`);
  } finally {
    rmSync(source, { recursive: true, force: true });
  }
}

const write = (name, value) => writeFileSync(join(output, name), `${JSON.stringify(value)}\n`);
write('version.json', { build, version });
write('releases.json', { latest: version, releases, notes: log });
console.log(`Built ${version} (${build}) and ${releases.length} release(s): ${releases.map(r => r.version).join(', ') || 'none'}.`);
