import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Execute the CLI's actual parsing block without invoking Auth or database operations.
const source = await readFile(new URL('../scripts/manage-admin.mjs', import.meta.url), 'utf8');
const start = source.indexOf('const input = {};');
const end = source.indexOf('const databaseUrl =', start);
assert.ok(start >= 0 && end > start, 'CLI parsing block must exist');
const parse = new Function('inputText', source.slice(start, end) + '\nreturn input;');

for (const [name, newline] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  test(`admin CLI parses ${name} multi-line payloads and trailing blank lines`, () => {
    const expected = { action: 'update', id: 'example-id', name: 'Nama = Baru', password: 'example=+/123', email: '' };
    const lines = Object.entries(expected).map(([key, value]) => `${key}=${Buffer.from(value).toString('base64')}`);
    assert.deepEqual(parse(lines.join(newline) + newline + newline), expected);
    assert.deepEqual(parse(lines.join(newline)), expected);
    assert.deepEqual(parse(newline + newline), {});
  });
}

test('admin CLI accepts a single action line and empty input', () => {
  assert.deepEqual(parse('action=bGlzdA==\n'), { action: 'list' });
  assert.deepEqual(parse(''), {});
});
