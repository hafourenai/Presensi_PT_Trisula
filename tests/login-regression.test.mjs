import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { getLatestPasswordResetNotice } from '../src/lib/server/password-requests.js';

test('login uses named actions consistently, including the device confirmation form', async () => {
  const server = await readFile(new URL('../src/routes/login/+page.server.js', import.meta.url), 'utf8');
  const page = await readFile(new URL('../src/routes/login/+page.svelte', import.meta.url), 'utf8');
  assert.doesNotMatch(server, /default:\s*async/);
  assert.match(server, /login:\s*async/);
  assert.match(page, /method="POST"\s+action="\?\/login"/);
});

test('optional reset notice fails soft on database errors and rejected queries', async () => {
  for (const rejects of [false, true]) {
    const query = { select() { return this; }, eq() { return this; }, order() { return this; }, limit() { return this; },
      async maybeSingle() { if (rejects) throw new Error('offline'); return { data: null, error: { message: 'missing notifications' } }; } };
    assert.equal(await getLatestPasswordResetNotice({ db: { from: () => query }, userId: 'employee', mustChangePassword: true }), null);
  }
});
