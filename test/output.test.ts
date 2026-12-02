import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const snapshot = process.env.RADAR_SNAPSHOT ?? join(root, '../../kits/token-radar-01/token-radar-01-kit/input/snapshot.json');

test('entrypoint resolves explicit file and directory inputs without writing in the source tree', async () => {
  const { resolveOptions } = await import('../main.ts');
  assert.deepEqual(resolveOptions(['--input', snapshot, '--output', '/sandbox/radar'], {}), { input: snapshot, output: '/sandbox/radar', prepare: false });
  assert.deepEqual(resolveOptions([], { MAKEFUN_INPUT_DIR: dirname(snapshot), MAKEFUN_OUTPUT_DIR: '/sandbox/default' }), { input: snapshot, output: '/sandbox/default', prepare: false });
  assert.throws(() => resolveOptions(['--output'], {}), /requires a value/);
  assert.throws(() => resolveOptions(['--unknown'], {}), /Unknown argument/);
  assert.throws(() => resolveOptions(['--input', snapshot, '--output', root], {}), /source/);
});

test('output paths cannot overwrite copied sources or recurse into their own destination', async () => {
  const { resolveOptions } = await import('../main.ts');
  for (const relative of ['dashboard', 'dashboard/nested', 'screenshots', 'screenshots/nested']) {
    assert.throws(() => resolveOptions(['--input', snapshot, '--output', join(root, relative)], {}), /source/, relative);
  }
  if (process.platform === 'linux') {
    assert.throws(() => resolveOptions(['--input', snapshot, '--output', '/proc/self/cwd/dashboard/nested'], {}), /source/, 'symlink ancestor alias');
  }
});

test('board data script preserves all ranking numbers and escapes script-sensitive characters', async () => {
  const { dataScript } = await import('../main.ts');
  const data = { rows: [{ slug: 'example', name: '</script><script>bad()</script>', implied_value_usd: 123, launch_odds: 0.5 }] };
  const code = dataScript(data);
  assert.equal(code.includes('</script>'), false);
  const context = { window: {} };
  runInNewContext(code, context);
  assert.equal(JSON.stringify(context.window.RADAR), JSON.stringify(data));
});

test('dashboard is local and ships complete views and accessible controls', () => {
  const html = readFileSync(join(root, 'dashboard/index.html'), 'utf8');
  assert.ok(html.includes('../data.js'));
  for (const file of ['app.css', 'app.js', 'MODEL.md']) assert.equal(existsSync(join(root, 'dashboard', file)), true, file);
  assert.equal(/(?:src|href)\s*=\s*['"]https?:/i.test(html), false);
});
