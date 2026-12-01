import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const program = readFileSync(new URL('../../web/restaurant-checks.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
function client(fetch, ids = ['place-a'], data = new Map()) {
  function element() {
    const attributes = new Map(), children = [];
    return {
      dataset:{}, textContent:'', children, hidden:false,
      setAttribute:(key, value) => attributes.set(key, value), getAttribute:key => attributes.get(key),
      append(...nodes) { children.push(...nodes); },
      querySelector(selector) { return selector === 'button' ? children[0] : children[1]; },
      closest() { return null; },
    };
  }
  const slots = ids.map(id => Object.assign(element(), {dataset:{publicPlace:id}, hidden:true}));
  const listeners = new Map();
  const root = {addEventListener:(type, fn) => listeners.set(type, fn), closest:() => null, querySelectorAll:() => slots};
  const ctx = vm.createContext({window:{addEventListener() {}}, document:{addEventListener() {}, createElement:element, getElementById:() => null},
    navigator:{}, crypto:webcrypto, fetch, setInterval() {}, setTimeout, clearTimeout, AbortController,
    localStorage:{getItem:key => data.get(key) ?? null, setItem:(key, value) => data.set(key,value), removeItem:key => data.delete(key)}});
  vm.runInContext(program, ctx);
  return {
    data, slots, root,
    refresh:() => ctx.JippiRestaurantChecks.refresh(root),
    click(i = 0) {
      const button = slots[i].children[0];
      button.closest = selector => selector === '.public-check-button' ? button : slots[i];
      return listeners.get('click')({target:button});
    },
  };
}
const ok = value => ({ok:true, json:async () => value});
function api() {
  const votes = new Map(), reads = [], writes = [];
  async function fetch(url, options) {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    if (options.method !== 'POST') {
      const query = new URL(url).searchParams;
      assert.deepEqual([...query.keys()], ['ids']);
      const ids = query.get('ids').split(',');
      reads.push(ids);
      return ok({counts:Object.fromEntries(ids.map(id => [id, votes.get(id)?.size || 0]))});
    }
    const req = JSON.parse(options.body);
    writes.push(req);
    assert.deepEqual(Object.keys(req).sort(), ['checked','device','id']);
    assert.match(req.device, /^[a-f0-9]{64}$/);
    if (!votes.has(req.id)) votes.set(req.id, new Set());
    const set = votes.get(req.id);
    if (req.checked) set.add(req.device); else set.delete(req.device);
    return ok({id:req.id, checked:req.checked, count:set.size});
  }
  return {fetch, reads, writes, votes};
}
test('다른 기기의 체크와 취소를 공개 합계로 읽고, 단순 열람에는 기기 키가 없다', async () => {
  const server = api(), first = client(server.fetch), second = client(server.fetch);
  first.refresh(); await tick();
  assert.equal(first.data.size, 0);
  assert.equal(first.slots[0].children[0].textContent, '✓ 공개 추천 · 0건');
  await first.click();
  assert.equal(first.slots[0].children[0].getAttribute('aria-pressed'), 'true');
  second.refresh(); await tick();
  assert.equal(second.slots[0].children[0].textContent, '✓ 공개 추천 · 1건');
  assert.equal(second.data.size, 0);
  await second.click();
  assert.notEqual(server.writes[0].device, server.writes[1].device);
  assert.equal(second.slots[0].children[0].textContent, '✓ 공개 추천함 · 2건');
  await first.click();
  assert.equal(first.slots[0].children[0].textContent, '✓ 공개 추천 · 1건');
  assert.equal(first.data.size, 0);
});
test('응답을 잃어도 재실행 후 같은 키·의도로 재전송해 추천이 중복되지 않는다', async () => {
  const server = api(); let drop = true;
  async function fetch(url, options) {
    const reply = await server.fetch(url, options);
    if (drop && options.method === 'POST') { drop = false; throw Error('connection-lost'); }
    return reply;
  }
  const first = client(fetch);
  first.refresh(); await tick(); await first.click();
  assert.match(first.slots[0].children[0].textContent, /다시 보내기/);
  const reopened = client(fetch, ['place-a'], first.data);
  reopened.refresh(); await tick(); await reopened.click();
  assert.equal(reopened.slots[0].children[0].textContent, '✓ 공개 추천함 · 1건');
  assert.deepEqual(server.writes[0], server.writes[1]);
  await reopened.click();
  assert.equal(reopened.slots[0].children[0].textContent, '✓ 공개 추천 · 0건');
});
test('식당마다 키가 다르고 조회는 30개씩 나누며 미확인·장애는 0건으로 표시하지 않는다', async () => {
  const server = api();
  const ids = Array.from({length:41}, (_, i) => 'place-' + i);
  const ui = client(server.fetch, ids);
  ui.refresh(); ui.refresh(); await tick();
  assert.deepEqual(server.reads.map(x => x.length), [30,11]);
  await ui.click(0); await ui.click(1);
  assert.notEqual(server.writes[0].device, server.writes[1].device);
  for (const fetch of [async () => ({ok:false,status:503}), async () => ok({counts:{'place-a':null}})]) {
    const unavailable = client(fetch);
    unavailable.refresh(); await tick(); assert.equal(unavailable.slots[0].hidden, true);
    assert.equal(unavailable.slots[0].children.length, 0);
  }
});
