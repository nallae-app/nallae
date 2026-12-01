// 공개 추천 수는 서버 응답에서만 읽는다. 식당별 취소 키는 직접 누른 뒤에만 만든다.
(() => {
  'use strict';
  const endpoint = 'https://nallae-proxy.vercel.app/api/checkins';
  const prefix = 'jippi-public-recommendation-v1:';
  const roots = new Set();
  const states = new Map();
  const refreshAfter = 60000;
  const batchSize = 30;

  function state(id) {
    if (!states.has(id)) states.set(id, {count:null, readAt:0, loading:false, writing:false, revision:0, message:''});
    return states.get(id);
  }
  function local(id) {
    const raw = localStorage.getItem(prefix + id);
    if (raw === null) return null;
    const entry = JSON.parse(raw);
    if (!/^[a-f0-9]{64}$/.test(entry?.device) || typeof entry.checked !== 'boolean' ||
        !(entry.pending === null || typeof entry.pending === 'boolean')) throw Error('local-record');
    return entry;
  }
  function newDevice() {
    return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  function paint(slot) {
    const id = slot.dataset.publicPlace;
    const s = state(id);
    if (s.count === null) { slot.hidden = true; return; }
    slot.hidden = false;
    let button = slot.querySelector('button');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'public-check-button';
      button.setAttribute('aria-describedby', 'restaurant-check-note');
      button.dataset.diningAction = 'public-check';
      const status = document.createElement('span');
      status.className = 'public-check-message';
      status.setAttribute('role', 'status');
      slot.append(button, status);
    }
    let record, storageError = false;
    try { record = local(id); } catch { storageError = true; }
    const pending = record?.pending;
    const selected = record?.checked === true;
    const number = s.count.toLocaleString('ko-KR');
    const action = typeof pending === 'boolean' && !s.writing ? (pending ? '추천 다시 보내기' : '취소 다시 보내기') :
      (selected ? '공개 추천함' : '공개 추천');
    const name = slot.closest('li')?.querySelector('h3, .dining-place-title strong')?.textContent || '';
    button.textContent = '✓ ' + action + ' · ' + number + '건';
    button.setAttribute('aria-label', name + ' ' + action + ', 공개 추천 ' + number + '건');
    button.setAttribute('aria-pressed', String(selected));
    button.setAttribute('aria-disabled', String(s.writing || storageError));
    const msg = storageError ? '이 기기의 저장공간을 확인하면 공개 추천을 할 수 있어요.' : s.message;
    const status = slot.querySelector('[role="status"]');
    if (status.textContent !== msg) status.textContent = msg;
  }
  function slots() {
    return [...roots].flatMap(root => [...root.querySelectorAll('[data-public-place]')]);
  }
  function updateNote() {
    const note = document.getElementById('restaurant-check-note');
    if (note) note.hidden = !slots().some(slot => !slot.hidden);
  }
  function update(id) {
    for (const slot of slots()) if (slot.dataset.publicPlace === id) paint(slot);
  }
  async function request(url, options) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7500);
    try {
      const response = await fetch(url, {...options, signal:controller.signal, credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store'});
      if (!response.ok) throw Object.assign(Error('http'), {status:response.status});
      return await response.json();
    } finally { clearTimeout(timeout); }
  }
  const validCount = n => Number.isSafeInteger(n) && n >= 0;
  async function readBatch(ids) {
    const revisions = ids.map(id => state(id).revision);
    for (const id of ids) state(id).loading = true;
    try {
      const {counts} = await request(endpoint + '?ids=' + encodeURIComponent(ids.join(',')));
      ids.forEach((id, i) => {
        const s = state(id);
        if (s.revision === revisions[i] && !s.writing && validCount(counts?.[id])) s.count = counts[id];
      });
    } catch { /* 첫 조회에 실패하면 공개 추천 버튼과 미확인 수치는 표시하지 않는다. */ }
    finally {
      for (const id of ids) {
        const s = state(id);
        s.readAt = Date.now();
        s.loading = false;
      }
      for (const slot of slots()) if (ids.includes(slot.dataset.publicPlace)) paint(slot);
      updateNote();
    }
  }
  function refresh(root) {
    if (!roots.has(root)) {
      roots.add(root);
      root.addEventListener('click', click);
    }
    if (document.hidden || root.closest('[hidden]')) return;
    const ids = new Set();
    for (const slot of root.querySelectorAll('[data-public-place]')) {
      paint(slot);
      const id = slot.dataset.publicPlace;
      const s = state(id);
      if (!s.loading && !s.writing && Date.now() - s.readAt >= refreshAfter) ids.add(id);
    }
    updateNote();
    const list = [...ids];
    for (let start = 0; start < list.length; start += batchSize) void readBatch(list.slice(start, start + batchSize));
  }
  async function write(id, desired) {
    const s = state(id);
    let record;
    try {
      record = local(id) || {device:newDevice(), checked:false, pending:null};
      record.pending = desired;
      localStorage.setItem(prefix + id, JSON.stringify(record));
    } catch {
      s.message = '기기에 추천 취소용 키를 저장할 수 없어요. 저장공간을 확인해 주세요.';
      return;
    }
    try {
      const reply = await request(endpoint, {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id, device:record.device, checked:desired})});
      if (reply.id !== id || reply.checked !== desired || !validCount(reply.count)) throw Error('response');
      s.count = reply.count;
      s.readAt = Date.now();
    } catch (error) {
      s.message = error.status === 429 ? '요청이 많아요. 잠시 후 다시 눌러 주세요.' : '서버 응답을 확인하지 못했어요. 다시 눌러 확인해 주세요.';
      return;
    }
    try {
      if (desired) localStorage.setItem(prefix + id, JSON.stringify({...record, checked:true, pending:null}));
      else localStorage.removeItem(prefix + id);
      s.message = desired ? '모두에게 보이는 추천 수에 반영했어요. 다시 누르면 취소해요.' : '공개 추천을 취소했어요.';
    } catch {
      s.message = '서버에 반영했어요. 다시 눌러 기기의 상태를 맞춰 주세요.';
    }
  }
  async function click(event) {
    const button = event.target.closest('.public-check-button');
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    const id = button.closest('[data-public-place]').dataset.publicPlace;
    const s = state(id);
    if (s.writing || s.count === null) return;
    let record;
    try { record = local(id); } catch { update(id); return; }
    const desired = record?.pending ?? !record?.checked;
    s.writing = true;
    s.revision++;
    s.message = desired ? '공개 추천을 보내고 있어요.' : '공개 추천을 취소하고 있어요.';
    update(id);
    try {
      if (navigator.locks) await navigator.locks.request(prefix + id, () => write(id, desired));
      else await write(id, desired);
    } catch { s.message = '다시 눌러 추천 상태를 확인해 주세요.'; }
    finally { s.writing = false; update(id); }
  }
  function refreshVisible() { if (!document.hidden) for (const root of roots) refresh(root); }
  window.addEventListener('pageshow', refreshVisible);
  window.addEventListener('online', () => {
    for (const s of states.values()) s.readAt = 0;
    refreshVisible();
  });
  document.addEventListener('visibilitychange', refreshVisible);
  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(prefix)) {
      for (const [id,s] of states) if (event.key === null || prefix + id === event.key) {
        s.readAt = 0;
        s.revision++;
        s.message = '';
      }
      refreshVisible();
    }
  });
  setInterval(refreshVisible, refreshAfter);
  globalThis.JippiRestaurantChecks = Object.freeze({refresh});
})();
