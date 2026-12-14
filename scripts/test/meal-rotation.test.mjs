import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source = (file) => readFileSync(new URL('../../web/' + file, import.meta.url), 'utf8');
const calendar = vm.createContext({});
vm.runInContext(source('meals/menu-calendar.js'), calendar);
const epochDay = date => Date.parse(date + 'T00:00:00Z') / 86400000;
const firstMonday = epochDay('2026-11-23');
const meal = day => calendar.mealForDay(day);

test('첫 4주에는 서로 다른 집밥 28개·외식 28개와 각각에 맞는 이미지가 있다', () => {
  const cooks = new Set(), dining = new Set(), images = new Set();
  for (let offset = 0; offset < 28; offset++) {
    const {cook, dine} = meal(firstMonday + offset);
    cooks.add(cook.name);
    dining.add(dine.name);
    for (const item of [cook, dine]) {
      assert.ok(item.image.endsWith('.webp'));
      images.add(item.image);
    }
    assert.equal(cook.steps.length, 3);
    assert.ok(cook.steps.every(step => step.length > 10));
    assert.match(cook.ingredients, /[0-9¼⅓½]/);
    assert.ok(cook.intro && cook.tip && dine.note);
  }
  assert.equal(cooks.size, 28);
  assert.equal(dining.size, 28);
  assert.equal(images.size, 56);
  assert.equal(meal(epochDay('2026-11-28')).cook.name, '대파간장 두부덮밥');
  assert.equal(meal(epochDay('2026-11-29')).cook.name, '두부된장국');
  assert.equal(meal(epochDay('2026-11-30')).cook.name, '토마토달걀볶음');
});

test('과거·연말·윤일 포함 4년 동안 연속 4개 같은 요일에 중복이 없고 다음 4주의 조합은 바뀐다', () => {
  for (let day = epochDay('2025-01-01'); day < epochDay('2029-01-01'); day++) {
    const current = meal(day);
    for (const kind of ['cook', 'dine']) {
      assert.notEqual(current[kind].name, meal(day + 1)[kind].name);
      assert.equal(new Set([0, 7, 14, 21].map(delta => meal(day + delta)[kind].name)).size, 4);
      assert.notEqual(current[kind].name, meal(day + 28)[kind].name);
    }
    assert.equal(meal(day).cook.name, current.cook.name);
  }
  const pairs = new Set();
  for (let offset = 0; offset < 196; offset++) {
    const {cook, dine} = meal(firstMonday + offset);
    pairs.add(cook.name + '/' + dine.name);
  }
  assert.equal(pairs.size, 196);
});

test('한국 자정과 복귀에서 오늘·내일 및 실제 메뉴의 장보기가 함께 바뀐다', () => {
  const app = source('meals/app.js');
  const functions = ['issue', 'renderShopping', 'refreshDate'].map(name => {
    const match = app.match(new RegExp('function ' + name + '\\([^]*?\\n}'));
    assert.ok(match, name);
    return match[0];
  }).join('\n');
  const displayedOffsets = [];
  let shopping = [];
  let now = Date.parse('2026-11-28T14:59:59.950Z');
  let delay;
  let timer;
  class Clock extends Date { static now() { return now; } }
  const context = vm.createContext({
    Date: Clock, clearTimeout() {}, alternates: {close() {}}, twoMeals: {close() {}}, shared: null,
    setTimeout(callback, duration) {timer = callback; delay = duration;},
    selectDay(offset) {displayedOffsets.push(offset);},
    document: {
      querySelector: () => ({replaceChildren(...rows){shopping = rows.map(row => row.textContent);}}),
      createElement: () => ({}),
    },
  });
  vm.runInContext(source('meals/menu-calendar.js'), context);
  const timeConstants = app.slice(app.indexOf('const dayMs ='), app.indexOf('const shortDate ='));
  vm.runInContext(source('meals/meal-plan.js'), context);
  vm.runInContext(timeConstants + '\nlet baseDay = koreaDay(Date.now()), midnightTimer;\n' + functions, context);
  assert.equal(context.issue(0).cook.name, '대파간장 두부덮밥');
  assert.equal(context.issue(1).cook.name, '두부된장국');
  context.renderShopping();
  assert.ok(shopping.some(row => row.includes('두부 1모(300g)')));
  context.refreshDate();
  assert.equal(delay, 100);
  now += 100;
  timer();
  assert.equal(context.issue(0).cook.name, '두부된장국');
  assert.equal(context.issue(1).dine.name, '쌀국수');
  assert.deepEqual(displayedOffsets, [0]);
  context.renderShopping();
  assert.ok(shopping.includes('내일 · 토마토달걀볶음'));
  now = Date.parse('2026-12-05T03:00:00Z');
  context.refreshDate();
  context.renderShopping();
  assert.ok(shopping.includes('오늘 · 양배추달걀토스트'));
  assert.ok(!shopping.some(row => row.includes('두부 1모(300g)')));
  assert.match(app, /addEventListener\('pageshow', refreshDate\)/);
  assert.match(app, /if \(!document\.hidden\) refreshDate\(\)/);
  assert.ok(source('index.html').indexOf('meals/menu-calendar.js') < source('index.html').indexOf('meals/app.js'));
});

function planFixture(denied = false) {
  let value;
  const context = vm.createContext({
    URL, URLSearchParams, location: {href: 'https://example.com/nallae/?secret=unused'},
    localStorage: {
      getItem() { if (denied) throw Error(); return value; },
      setItem(key, data) { if (denied) throw Error(); value = data; },
    },
  });
  vm.runInContext(source('meals/menu-calendar.js'), context);
  return vm.runInContext(source('meals/meal-plan.js') + '\nMealPlan', context);
}

test('감자로 두 끼 결정, 다음 날 레시피 유지, 이미 결정한 내일 덮어쓰기 방지', () => {
  const plan = planFixture();
  const day = epochDay('2026-12-14');
  const {cook, dine} = plan.pair(day);
  const follow = plan.continuation(cook, day+1);
  assert.equal(follow.name, '감자');
  assert.equal(follow.item.name, '감자채전');
  assert.ok(plan.decide(day, day, 'cook', cook, follow.item));
  assert.equal(plan.pair(day+1).cook, follow.item);
  assert.ok(plan.decide(day, day+1, 'dine', dine));
  assert.equal(plan.decide(day, day, 'cook', cook, follow.item), false);
  assert.equal(plan.selected(day+1).item, dine);
  assert.ok(plan.decide(day+1, day+1, 'dine', null));
  assert.equal(plan.selected(day+1), undefined);
  assert.equal(plan.pair(day+1).cook, follow.item);
});

test('두 끼 제안에는 실제 공통 재료가 있고 다른 버섯이나 연두부를 잘못 짝짓지 않는다', () => {
  const plan = planFixture();
  for (const cook of plan.choices.cook) {
    for (let day=0;day<28;day++) {
      const next = plan.continuation(cook,day);
      if (!next) continue;
      assert.notEqual(next.item,cook);
      const portions = [cook,next.item].map(menu => plan.portion(menu,next.name));
      assert.ok(portions.every(Boolean));
      if (next.name === '버섯') assert.ok(portions.some(p=>p.startsWith('버섯 ')));
      if (next.name === '두부') assert.ok(portions.every(p=>!p.startsWith('연두부')));
    }
  }
});

test('같이 고르기 링크는 날짜와 두 메뉴, 선택만 전달하며 저장을 강제하지 않는다', () => {
  const plan = planFixture(true);
  const day = firstMonday;
  const pair = plan.pair(day);
  const url = new URL(plan.link(day,pair,'dine'));
  assert.equal(url.search,'?home=1');
  assert.deepEqual([...new URLSearchParams(url.hash.slice(1)).keys()],['pick','cook','dine','mode']);
  const invite = plan.invitation(url.hash,day);
  assert.equal(invite.dine,pair.dine);
  assert.equal(invite.kind,'dine');
  assert.ok(plan.invitation(url.hash,day+1).expired);
  assert.ok(plan.invitation(url.hash.replace(pair.cook.image,'bad.webp'),day).expired);
  assert.equal(plan.decide(day,day,'dine',pair.dine),false);
  assert.equal(plan.selected(day),undefined);
});

test('장보기는 같은 재료와 단위만 합산하며 다른 단위와 가감 표기를 보존한다', () => {
  const plan = planFixture();
  const day = (label,ingredients) => ({label,cook:{name:label,ingredients}});
  const rows = plan.shopping(day('오늘','감자 1개(약 180g), 대파 ¼대, 물 220mL, 간장 1큰술, 소금 한 꼬집'),
    day('내일','감자 1개(약 200g), 대파 ¼대, 물 1큰술, 간장 1큰술부터, 소금 한 꼬집'));
  assert.equal(rows[0][1],'감자 2개(약 380g), 대파 ½대');
  assert.equal(rows[1][1],'물 220mL, 간장 1큰술, 소금 한 꼬집');
  assert.equal(rows[2][1],'물 1큰술, 간장 1큰술부터, 소금 한 꼬집');
});
