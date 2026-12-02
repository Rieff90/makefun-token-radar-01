import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRadar } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const ROOT = dirname(fileURLToPath(import.meta.url));
function physicalPath(path: string): string {
  if (existsSync(path)) return realpathSync(path);
  const parent = dirname(path);
  return parent === path ? path : join(physicalPath(parent), relative(parent, path));
}
function protectSources(output: string) {
  const target = physicalPath(resolve(output)), source = physicalPath(ROOT);
  const within = (parent: string, child: string) => {
    const rel = relative(parent, child);
    return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !rel.startsWith(sep));
  };
  if (within(target, source) || ['dashboard', 'screenshots'].some(name => within(physicalPath(join(ROOT, name)), target))) {
    throw new Error('Output cannot overlap the source directory or copied source folders');
  }
}
export function resolveOptions(args: string[], env: Record<string, string | undefined>) {
  let input = env.MAKEFUN_INPUT_DIR ?? '/input';
  let output = env.MAKEFUN_OUTPUT_DIR ?? '/output';
  let prepare = false;
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === '--prepare') { prepare = true; continue; }
    if (key !== '--input' && key !== '--output') throw new Error(`Unknown argument: ${key}`);
    const value = args[++i];
    if (!value || value.startsWith('--')) throw new Error(`${key} requires a value`);
    if (key === '--input') input = value; else output = value;
  }
  input = resolve(input); output = resolve(output);
  if (existsSync(input) && statSync(input).isDirectory()) input = join(input, 'snapshot.json');
  protectSources(output);
  return { input, output, prepare };
}
export function dataScript(data: unknown): string {
  return `window.RADAR=${JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')};\n`;
}
function copyTree(from: string, to: string) {
  mkdirSync(to, { recursive: true, mode: 0o755 });
  for (const e of readdirSync(from, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) copyTree(join(from, e.name), join(to, e.name));
    else if (e.isFile()) writeFileSync(join(to, e.name), readFileSync(join(from, e.name)), { mode: 0o644 });
    else throw new Error(`Non-regular source: ${e.name}`);
  }
}
export function generate(options: ReturnType<typeof resolveOptions>) {
  protectSources(options.output);
  const snapshot = JSON.parse(readFileSync(options.input, 'utf8'));
  const radar = buildRadar(snapshot);
  mkdirSync(options.output, { recursive: true, mode: 0o755 });
  writeFileSync(join(options.output, 'board.json'), JSON.stringify(radar) + '\n', { mode: 0o644 });
  writeFileSync(join(options.output, 'data.js'), dataScript(radar), { mode: 0o644 });
  copyTree(join(ROOT, 'dashboard'), join(options.output, 'dashboard'));
  if (!options.prepare) {
    copyTree(join(ROOT, 'screenshots'), join(options.output, 'screenshots'));
    writeFileSync(join(options.output, 'dossier.json'), buildDossier(options.output, {
      text_max_bytes: 65536, screenshots: { max: 4, max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4194304 },
    }), { mode: 0o644 });
  }
  return { ...radar.integrity, output: options.output, dossier: !options.prepare };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(generate(resolveOptions(process.argv.slice(2), process.env)))); }
  catch (e) { console.error(e instanceof Error ? e.message : String(e)); process.exitCode = 1; }
}
