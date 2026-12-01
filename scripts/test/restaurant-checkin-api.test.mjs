import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { createHandler } from '../../proxy/api/checkins.js';
import { createCheckinService, productionCheckinService, readChange, readIds } from '../../proxy/lib/checkins.js';

const id = 'v-DpGJEDKsf1o-화목순대국';
const other = 'menu-dandan-starfield-goyang';
const device = '0f'.repeat(32);
const origin = 'https://nallae-app.github.io';

async function request(handler, { method = 'GET', ids = id, body, headers = {} } = {}) {
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; return this; },
    end() { return this; }
  };
  return handler({ method, headers: { origin, 'content-type': 'application/json', ...headers }, query: { ids }, body }, res);
}

test('public check allowlist matches both current restaurant catalogs', () => {
  execFileSync(process.execPath, ['scripts/build-checkin-catalog.mjs', '--check']);
  assert.deepEqual(readIds([id,other,id].join(',')), [id,other]);
  for (const ids of ['', 'never-registered', Array(31).fill(id).join(','), [id]]) assert.equal(readIds(ids), null);
  const value = { id, device, checked: true };
  assert.deepEqual(readChange(value), value);
  for (const invalid of [{ ...value, device: '1234' }, { ...value, id: 'unlisted' }, { ...value, checked: 1 }, { ...value, lat: 37.3 }]) assert.equal(readChange(invalid), null);
});

test('public check endpoint rejects foreign writes and malformed inputs before hitting storage', async () => {
  let calls = 0;
  const handler = createHandler(() => { calls++; throw Error(); });
  const body = { id, checked: true, device };
  assert.equal((await request(handler, { method: 'POST', body, headers: { origin: 'https://other.test' } })).code, 403);
  assert.equal((await request(handler, { method: 'POST', body, headers: { origin: undefined } })).code, 403);
  assert.equal((await request(handler, { method: 'POST', body, headers: { 'content-type': 'text/plain' } })).code, 415);
  assert.equal((await request(handler, { method: 'POST', body: 'x'.repeat(2000) })).code, 413);
  assert.equal((await request(handler, { method: 'POST', body: '{' })).code, 400);
  assert.equal((await request(handler, { method: 'DELETE' })).code, 405);
  assert.equal((await request(handler, { method: 'OPTIONS' })).code, 204);
  assert.equal(calls, 0);
  assert.equal((await request(handler, { method: 'POST', body: JSON.stringify(body) })).code, 503);
  assert.equal(calls, 1);
});

test('check service sends bounded per-network quotas and per-venue digests to storage', async () => {
  const commands = [];
  const service = createCheckinService({
    secret: 'only-for-testing', now: () => 5,
    command: async cmd => { commands.push(cmd); return cmd[2] === 3 ? [2,4] : 1; }
  });
  assert.deepEqual(await service.list([id,other], '192.0.2.1'), { counts: { [id]: 2, [other]: 4 } });
  const changed = { id, device, checked: true };
  assert.deepEqual(await service.change(changed, '2001:db8:2::1'), { id, checked: true, count: 1 });
  await service.change({ ...changed, id: other }, '2001:db8:2::2');
  assert.equal(commands[1][3], commands[2][3]);
  assert.notEqual(commands[1].at(-1), commands[2].at(-1));
  assert.ok(!JSON.stringify(commands).includes(device) && !JSON.stringify(commands).includes('192.0.2.1'));
});

test('storage loss does not manufacture a zero count or successful check', async () => {
  for (const response of [null, '0', [], {}, -2]) {
    const service = createCheckinService({ secret: 'test', command: async () => response });
    await assert.rejects(service.list([id], ''), /unavailable/);
    await assert.rejects(service.change({ id, checked: false, device }, ''), /unavailable/);
  }
  assert.throws(() => productionCheckinService({}), /unavailable/);
  const handler = createHandler(() => createCheckinService({ secret: 'test', command: async () => -1 }));
  const limited = await request(handler);
  assert.equal(limited.code, 429);
  assert.ok(+limited.headers['Retry-After'] > 0);
  assert.equal(limited.headers['Cache-Control'], 'no-store');
});
