import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('app address-header configuration matches the executable Docker healthcheck', async () => {
  const lines = (await readFile(new URL('../compose.yml', import.meta.url), 'utf8')).split(/\r?\n/);
  const start = lines.indexOf('  app:');
  assert.ok(start >= 0, 'app service must exist');
  const end = lines.findIndex((line, index) => index > start && /^  [\w-]+:$/.test(line));
  const app = lines.slice(start, end < 0 ? undefined : end).join('\n');
  const addressHeader = app.match(/^      ADDRESS_HEADER: (\S+)$/m)?.[1];
  assert.equal(addressHeader, 'x-real-ip');
  assert.doesNotMatch(app, /^\s*XFF_DEPTH:/m);
  assert.match(app, /^      PROTOCOL_HEADER: x-forwarded-proto$/m);
  assert.match(app, /^      HOST_HEADER: x-forwarded-host$/m);

  const command = JSON.parse(app.match(/^      test: (\[.+\])$/m)[1]);
  assert.deepEqual(command.slice(0, 3), ['CMD', 'node', '-e']);
  for (const status of [200, 500]) {
    const exits = [];
    // Execute the actual healthcheck expression without networking or exiting the test process.
    await new Function('fetch', 'process', `return ${command[3]}`)(async (url, options) => {
      assert.equal(url, 'http://127.0.0.1:3000/login');
      const headers = new Headers(options.headers);
      assert.equal(headers.get(addressHeader), '127.0.0.1');
      assert.equal(headers.get('x-forwarded-host'), '127.0.0.1');
      assert.equal(headers.get('x-forwarded-proto'), 'http');
      return { status };
    }, { exit: (code) => exits.push(code) });
    assert.deepEqual(exits, [status < 500 ? 0 : 1]);
  }
});
