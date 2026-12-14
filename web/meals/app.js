const mealAssetBase = new URL('.', document.currentScript.src);
const buttons = [...document.querySelectorAll('[data-offset]')];
const dialog = document.querySelector('#recipe');
const modes = [...document.querySelectorAll('[data-mode]')];
const searchUrl = (term) =>
  'https://map.kakao.com/link/search/' + encodeURIComponent(term);
const action = document.querySelector('[data-open]');
const next = document.querySelector('[data-pair]');
const dayMs = 86400000;
const koreaOffset = 9 * 3600000;
const koreaDay = (time) => Math.floor((time + koreaOffset) / dayMs);
const shortDate = new Intl.DateTimeFormat('ko-KR', {
  month: 'numeric',
  day: 'numeric',
  weekday: 'short',
  timeZone: 'UTC',
});
let baseDay = koreaDay(Date.now());
let activeOffset = 0;
let activeMode = 'cook';
let origin;
const $ = selector => document.querySelector(selector);
const decisionStatus = $('.decision-status');
const alternates = $('#alternatives');
const twoMeals = $('#two-meals');
const invite = $('.invitation');
let shared = null;
let renderedPlan;
const adjustedPhotos = {'w4-mon-cook.webp':'potato-stew.webp', 'w4-mon-dine.webp':'shakshuka.webp'};
function imageFor(item) {
  return new URL(adjustedPhotos[item.image] || item.image, mealAssetBase).href;
}

let midnightTimer;
function issue(offset) {
  const date = new Date((baseDay + offset) * dayMs);
  return {
    date,
    label: offset ? '내일' : '오늘',
    weekday: date.getUTCDay(),
    ...MealPlan.pair(baseDay + offset),
  };
}
function chooseMode(mode, scroll = true) {
  activeMode = mode;
  renderDecision();
  modes.forEach((button) =>
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode)),
  );
  document.querySelector('#at-home').hidden = mode !== 'cook';
  const dining = document.querySelector('#eat-out');
  dining.hidden = mode !== 'dine';
  document.querySelector('.meal-nav a[href*="view=saved"]').href = dining.hidden ? 'explore.html?view=saved' : 'explore.html?view=saved&tab=restaurants';
  if (dining.hidden) JippiDiningList.hide();
  else {
    JippiDiningList.show(issue(activeOffset).dine.name);
    if (scroll && dining.getBoundingClientRect().top > window.innerHeight - 155) {
      $('.choice-detail').scrollIntoView({block: 'start'});
    }
  }
}
function renderShopping(second = issue(1)) {
  const first = issue(0);
  const pairs =
    first.cook === menus.bowl && second.cook === menus.soup
      ? [
          ['두 끼에 나눠 쓸 것', '두부 1모(300g) · 대파 ½대'],
          ['한 끼에만 쓸 것', '밥 1공기 · 양파 ¼개'],
          [
            '집에 있는지 확인',
            '간장 2작은술 · 식용유 1큰술 · 된장 2작은술부터 · 물',
          ],
        ]
      : MealPlan.shopping(first, second);
  document.querySelector('#shopping-list').replaceChildren(
    ...pairs.flatMap(([label, value]) => {
      const dt = document.createElement('dt'),
        dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}
// 선택한 두 요리가 같을 때만 표시한 재료를 복원한다. 다른 조합에 체크를 옮기지 않는다.
const basketKey = 'jippi-meal-basket-v1';
function setupBasket(second) {
  const pair = ['combined', baseDay, issue(0).cook.image, second.cook.image].join('/');
  const status = $('.basket-status');
  let checked = [];
  try {
    const stored = JSON.parse(localStorage.getItem(basketKey));
    if (stored?.pair === pair && Array.isArray(stored.checked)) checked = stored.checked;
  } catch { /* 저장을 막아도 목록을 사용할 수 있다. */ }
  const boxes = [];
  function update(write) {
    const marked = boxes.flatMap((box, index) => box.checked ? [index] : []);
    status.textContent = marked.length === boxes.length ? '장보기 끝! 모두 챙겼어요.'
      : marked.length ? marked.length + ' / ' + boxes.length + '개 챙겼어요.' : '이미 있거나 챙긴 재료를 눌러 보세요.';
    if (!write) return;
    try { localStorage.setItem(basketKey, JSON.stringify({pair, checked:marked})); }
    catch { status.textContent += ' 이 화면에서만 표시돼요.'; }
  }
  for (const group of document.querySelectorAll('#shopping-list dd')) {
    const parts = group.textContent.split(/, | · /);
    group.replaceChildren(...parts.map(part => {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = checked.includes(boxes.length);
      box.addEventListener('change', () => update(true));
      boxes.push(box);
      const text = document.createElement('span');
      text.textContent = part;
      label.append(box, text);
      return label;
    }));
  }
  update(false);
}
function renderChoice(button, item, label) {
  const photo = button.querySelector('img');
  const text = button.querySelector('.type-card');
  const source = imageFor(item);
  text.textContent = item.visual || item.short || item.name;
  const revealImage = () => {
    if (photo.getAttribute('src') !== source) return;
    const loaded = photo.complete && photo.naturalWidth > 0;
    photo.hidden = !loaded;
    text.hidden = loaded;
  };
  photo.onload = revealImage;
  photo.onerror = revealImage;
  if (photo.getAttribute('src') !== source) photo.src = source;
  revealImage();
  button.querySelector('strong').textContent = item.name;
  button.querySelector('.meal-label').textContent = label;
}
function selectDay(offset, requestedMode) {
  renderedPlan = MealPlan.snapshot();
  activeOffset = offset;
  decisionStatus.textContent = '';
  const day = issue(offset),
    other = issue(1 - offset),
    menu = day.cook,
    out = day.dine;
  for (const button of buttons) {
    const n = Number(button.dataset.offset);
    button.setAttribute('aria-pressed', String(n === offset));
  }
  const stamp = document.querySelector('#issue-date');
  stamp.textContent = shortDate.format(day.date);
  stamp.dateTime = day.date.toISOString().slice(0, 10);
  $('#title').textContent = day.label + ' 뭐 먹지?';
  renderChoice(modes[0], menu, '집밥');
  renderChoice(modes[1], out, '외식');
  const previous = MealPlan.selected(baseDay + offset - 1);
  const linked = previous?.kind === 'cook' && MealPlan.continuation(previous.item, baseDay + offset);
  $('#cook-title').textContent = linked?.item === menu
    ? (offset ? '오늘' : '어제') + ' 고른 메뉴와 ' + linked.name + ' 함께 쓰기'
    : '한 사람 분량 · ' + menu.steps.length + '단계';
  const yesterday = $('#yesterday-menu');
  yesterday.hidden = offset !== 0 || !linked || !!MealPlan.selected(baseDay) || !!shared || previous.item === menu;
  if (!yesterday.hidden) {
    yesterday.textContent = '어제 고른 ' + previous.item.name + ' 다시 보기';
    yesterday.onclick = () => {
      MealPlan.preview(baseDay, 'cook', previous.item);
      selectDay(0, 'cook');
    };
  }
  document.querySelector('#cook-note').textContent = menu.intro;
  document.querySelector('#out-title').textContent = out.name + ' 파는 곳';
  document.querySelector('#out-note').textContent = out.note;
  document.querySelector('#out-next').textContent =
    other.label + '의 외식 · ' + other.dine.name;
  const link = document.querySelector('#map-search');
  link.href = searchUrl(out.name);
  link.textContent = '카카오맵에서 ' + out.name + ' 찾기 ↗';

  action.querySelector('span').textContent =
    '조리법 보기';
  next.setAttribute(
    'aria-label',
    other.label + ' ' + other.cook.name + ' 조리법 보기',
  );
  const title = document.createElement('strong');
  const otherChoice = MealPlan.selected(baseDay + 1 - offset);
  title.textContent = other.label + (otherChoice?.kind === 'cook' ? ' 정한 집밥'
    : otherChoice ? ' 외식 대신 집밥을 먹는다면' : '의 기본 집밥 추천');
  document
    .querySelector('.next p')
    .replaceChildren(
      title,
      document.createElement('br'),
      document.createTextNode(other.cook.name + ' 조리법 보기'),
    );
  const otherPlan = MealPlan.selected(baseDay + 1);
  const follow = MealPlan.continuation(menu, baseDay + 1);
  const again = $('#use-again');
  again.hidden = !!offset || !follow || !!otherPlan || !!shared;
  const alternative = !again.hidden && other.cook !== follow.item;
  const swapBasket = $('#basket-switch');
  swapBasket.hidden = !alternative;
  if (alternative) title.textContent = '내일의 다른 집밥';
  function showBasket(usePair) {
    const second = issue(1);
    if (usePair) second.cook = follow.item;
    $('#basket-menu').textContent = issue(0).cook.name + ' · ' + second.cook.name;
    if (alternative) {
      swapBasket.textContent = '내일 ' + (usePair ? other.cook : follow.item).name + ' 재료로 바꿔 보기';
      swapBasket.onclick = () => showBasket(!usePair);
    }
    renderShopping(second);
    setupBasket(second);
  }
  showBasket(alternative);
  if (!again.hidden) {
    again.querySelector('img').src = imageFor(follow.item);
    again.querySelector('small').textContent = '같은 재료로 두 끼 · ' + follow.name;
    again.querySelector('strong').textContent = '내일은 ' + follow.item.name + ' 어때요?';
    again.onclick = () => openPair(menu, follow);
  }
  chooseMode(requestedMode || MealPlan.selected(baseDay + offset)?.kind || activeMode, false);
  document.querySelector('footer').hidden = !menu.image && !out.image;
}
function openPair(menu, follow) {
  if (syncStoredPlan()) return;
  $('#pair-title').textContent = '두 끼에 함께 쓰는 ' + follow.name;
  const rows = [menu, follow.item].map((item, offset) => {
    const article = document.createElement('article');
    const image = document.createElement('img');
    image.src = imageFor(item);
    image.alt = '';
    const title = document.createElement('h3');
    title.textContent = (offset ? '내일 · ' : '오늘 · ') + item.name;
    const portion = document.createElement('strong');
    portion.textContent = MealPlan.portion(item, follow.name);
    const remaining = document.createElement('p');
    remaining.textContent = item.ingredients.split(', ').filter(part => part !== portion.textContent).join(' · ');
    article.append(image, title, portion, remaining);
    return article;
  });
  $('#pair-dishes').replaceChildren(...rows);
  const picked = MealPlan.selected(baseDay);
  $('#pair-info').textContent = picked && picked.item !== menu
    ? '오늘 정한 ' + picked.item.name + '도 이 메뉴로 바뀌어요.'
    : '한 끼에 1인분씩, 이 기기에 저장해요.';
  $('#plan-both').onclick = () => {
    twoMeals.close();
    saveChoice(false, follow.item);
  };
  twoMeals.showModal();
  twoMeals.scrollTop = 0;
}
twoMeals.querySelector('.close').onclick = () => twoMeals.close();
function openRecipe(offset, trigger) {
  if (syncStoredPlan()) return;
  const day = issue(offset),
    menu = day.cook;
  origin = trigger;
  document.querySelector('#recipe-date').textContent =
    shortDate.format(day.date) + ' · 1인분';
  document.querySelector('#recipe-name').textContent = menu.name;
  document.querySelector('#recipe-intro').textContent = menu.intro;
  document.querySelector('#ingredients').textContent = menu.ingredients;
  document.querySelector('#steps').replaceChildren(
    ...menu.steps.map((step) => {
      const li = document.createElement('li');
      li.textContent = step;
      return li;
    }),
  );
  document.querySelector('#recipe-tip').textContent = menu.tip;
  dialog.showModal();
  dialog.scrollTop = 0;
}
buttons.forEach((button) =>
  button.addEventListener('click', () => {
    JippiDiningList.forgetReturn();
    const offset = Number(button.dataset.offset);
    if (shared && shared.day !== baseDay + offset) exitInvite();
    if (activeOffset !== offset) MealPlan.clear(baseDay + activeOffset);
    selectDay(offset);
  }),
);
modes.forEach((button) =>
  button.addEventListener('click', () => {
    JippiDiningList.forgetReturn();
    decisionStatus.textContent = '';
    chooseMode(button.dataset.mode);
  }),
);
action.addEventListener('click', () => openRecipe(activeOffset, action));
next.addEventListener('click', () => openRecipe(1 - activeOffset, next));
dialog.querySelector('.close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => origin?.focus({ preventScroll: true }));
function refreshDate() {
  const now = Date.now(),
    today = koreaDay(now);
  if (today !== baseDay) {
    baseDay = today;
    alternates.close();
    twoMeals.close();
    MealPlan.reset();
    if (shared && shared.day !== today) exitInvite();
    selectDay(0, shared?.kind || MealPlan.selected(today)?.kind || 'cook');
  }
  clearTimeout(midnightTimer);
  midnightTimer = setTimeout(
    refreshDate,
    (today + 1) * dayMs - koreaOffset - now + 50,
  );
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshDate();
});
window.addEventListener('pageshow', refreshDate);
function syncStoredPlan() {
  if (renderedPlan === MealPlan.snapshot()) return false;
  twoMeals.close();
  MealPlan.reset();
  selectDay(activeOffset, shared?.kind);
  decisionStatus.textContent = '다른 화면에서 바꾼 메뉴를 반영했어요.';
  return true;
}
window.addEventListener('storage', syncStoredPlan);
window.addEventListener('pageshow', syncStoredPlan);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) syncStoredPlan();
});
function renderDecision() {
  const day = baseDay + activeOffset;
  const picked = MealPlan.selected(day);
  const item = issue(activeOffset)[activeMode];
  const same = picked?.item === item;
  $('.plan-bar').hidden = !picked || same;
  if (picked) $('#return-plan').textContent = (activeOffset ? '내일' : '오늘') + '의 결정 · ' + picked.item.name;
  $('#decide').classList.toggle('undo', same);
  $('.active-dish').textContent = (activeOffset ? '내일' : '오늘') + (activeMode==='cook' ? '의 집밥' : '의 외식') + ' · ' + item.name;
  $('#decide').textContent = same ? '결정 취소' : picked ? '이걸로 변경' : (activeMode==='cook' ? '집밥으로 결정' : '외식으로 결정');
  $('#decide').setAttribute('aria-label', item.name + ' ' + $('#decide').textContent);
  $('#ask-friend span').textContent = shared?.day === day ? '답장 공유' : '같이 고르기';
  for (const button of modes) {
    const fixed = picked?.item === issue(activeOffset)[button.dataset.mode];
    button.classList.toggle('decided', fixed);
    button.querySelector('.meal-label').textContent =
      (button.dataset.mode === 'cook' ? '집밥' : '외식') + (fixed ? ' · 결정' : '');
  }
}
function saveChoice(clear, nextCook) {
  if (syncStoredPlan()) return;
  const day = baseDay + activeOffset;
  const item = issue(activeOffset)[activeMode];
  if (!MealPlan.decide(baseDay, day, activeMode, clear ? null : item, nextCook)) {
    decisionStatus.textContent = '이 기기에 저장할 수 없어요. 저장 공간을 확인해 주세요.';
    return;
  }
  JippiDiningList.forgetReturn();
  if (!clear) {
    MealPlan.clear(day);
    if (activeOffset === 0) MealPlan.clear(day + 1);
  }
  selectDay(activeOffset, activeMode);
  if (nextCook) {
    decisionStatus.textContent = '오늘과 내일 두 끼를 정했어요. 장보기에서 분량을 확인하세요.';
    const shopping = $('.shopping');
    shopping.open = true;
    shopping.querySelector('summary').focus({preventScroll:true});
    shopping.scrollIntoView({block:'center'});
  } else {
    decisionStatus.textContent = clear ? '결정을 취소했어요.' : '이 기기에 저장했어요. 다시 열면 바로 볼 수 있어요.';
  }
}
$('#decide').addEventListener('click', () => {
  saveChoice(MealPlan.selected(baseDay + activeOffset)?.item === issue(activeOffset)[activeMode]);
});
$('#cancel-plan').addEventListener('click', () => saveChoice(true));
$('#return-plan').addEventListener('click', () => {
  MealPlan.clear(baseDay + activeOffset);
  exitInvite();
  selectDay(activeOffset);
});
function exitInvite() {
  invite.hidden = true;
  shared = null;
  MealPlan.viewInvitation(null);
  history.replaceState(history.state, '', location.pathname + location.search);
  renderDecision();
}
$('#leave-invite').addEventListener('click', () => {
  exitInvite();
  selectDay(activeOffset);
});
async function shareChoice() {
  if (syncStoredPlan()) return;
  const pair = issue(activeOffset);
  const replying = shared && !shared.expired && shared.day === baseDay + activeOffset;
  const text = shortDate.format(pair.date) + ' ' + (replying
    ? '나는 ' + pair[activeMode].name + ' 먹고 싶어!'
    : pair.cook.name + ' 해 먹을까, ' + pair.dine.name + ' 먹으러 갈까?');
  const url = MealPlan.link(baseDay + activeOffset, pair, activeMode);
  if (navigator.share) {
    try { await navigator.share({title:'지삐 · 같이 고르기',text,url}); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  const message = text + '\n' + url;
  try {
    await navigator.clipboard.writeText(message);
    decisionStatus.textContent = '메뉴 링크를 복사했어요. 대화방에 붙여 넣어 보세요.';
  } catch {
    $('#copy-menu textarea').value = message;
    $('#copy-menu').showModal();
    $('#copy-menu textarea').select();
  }
}
$('#ask-friend').addEventListener('click',shareChoice);
$('#copy-menu .close').onclick = () => $('#copy-menu').close();
function openInvitation() {
  shared = MealPlan.invitation(location.hash, baseDay);
  MealPlan.viewInvitation(shared);
  invite.hidden = !shared;
  if (!shared) return selectDay(activeOffset);
  invite.querySelector('span').textContent = shared.expired
    ? '기간이 지났거나 열 수 없는 메뉴예요.' : '지기가 보낸 두 메뉴예요. 골라서 답장해요.';
  if (shared.expired) return selectDay(0);
  selectDay(shared.day - baseDay, shared.kind);
}
window.addEventListener('hashchange', openInvitation);
const previousDining = history.state?.jippiDining;
const restoreOffset = (Date.parse(previousDining?.date + 'T00:00:00Z') / dayMs) - baseDay;
const restoreDining = restoreOffset === 0 || restoreOffset === 1;
const restoreMenu = MealPlan.choices.dine.find(item => item.name === previousDining?.menu);
if (restoreDining && restoreMenu) MealPlan.preview(baseDay + restoreOffset,'dine',restoreMenu);
const dineLink = new URLSearchParams(location.search).get('meal') === 'dine';
if (location.hash.startsWith('#pick=')) openInvitation();
else selectDay(restoreDining ? restoreOffset : 0, restoreDining || dineLink ? 'dine' : undefined);
if (restoreDining && !shared) JippiDiningList.restore(previousDining);
refreshDate();
function syncMealTheme() {
  try {
    const theme = localStorage.getItem('nallae-theme');
    if (theme === 'dark' || theme === 'light') {
      document.documentElement.dataset.theme = theme;
    } else {
      delete document.documentElement.dataset.theme;
    }
  } catch (_) {
    /* The CSS follows the system when storage is unavailable. */
  }
}
syncMealTheme();
window.addEventListener('storage', (event) => {
  if (!event.key || event.key === 'nallae-theme') syncMealTheme();
});
window.addEventListener('pageshow', syncMealTheme);
const eggButtons = [...document.querySelectorAll('[data-egg]')];
function displayEgg(selected) {
  for (const button of eggButtons) {
    const open = button === selected;
    button.setAttribute('aria-expanded', String(open));
    document.getElementById(button.getAttribute('aria-controls')).hidden =
      !open;
  }
}
for (const button of eggButtons) {
  button.addEventListener('click', () =>
    displayEgg(button.getAttribute('aria-expanded') === 'true' ? null : button),
  );
}
document.addEventListener('click', (event) => {
  if (!event.target.closest('[data-egg], .little-note')) displayEgg(null);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') displayEgg(null);
});

let browsing;
let renderedOptions;
let filter;
const filterBar = $('#filters');
const optionList = $('#options-list');
const cookFilters = ['전체', ...new Set(MealPlan.choices.cook.flatMap(MealPlan.ingredients))];
function showOptions() {
  const items = MealPlan.choices[browsing];
  const cook = browsing === 'cook';
  const current = issue(activeOffset)[browsing];
  const near = cook ? null : JippiDiningList.nearbyMenus(items.map(item => item.name));
  const available = cook ? cookFilters : near?.size ? ['5km 이내','전체'] : ['전체'];
  const selectedFilter = available.includes(filter) ? filter : available[0];
  const focused = document.activeElement.closest('[data-filter], [data-option]')?.dataset;
  filterBar.hidden = available.length === 1;
  const candidates = items.filter(item => {
    if (selectedFilter === '전체') return true;
    if (cook) return MealPlan.ingredients(item).includes(selectedFilter);
    return near.has(item.name);
  });
  if (near?.size) candidates.sort((a,b) =>
    (near.get(a.name)?.distanceKm ?? Infinity) - (near.get(b.name)?.distanceKm ?? Infinity));
  let help = '집에 있는 재료를 골라 보세요.';
  if (cook && selectedFilter !== '전체') help = selectedFilter + ' · 집밥 ' + candidates.length + '가지';
  if (!cook) {
    help = near ? '직선 5km 안에 등록된 식당이 있는 메뉴 ' + near.size + '가지'
      : '메뉴를 고르면 해당 요리를 파는 식당을 보여줘요.';
    if (!near && !$('#dining-near').hidden) help = '가까운 메뉴를 찾으려면 내 주변을 확인해 보세요.';
    if (near?.size === 0) help = '직선 5km 안에 확인된 식당이 없어 전체 메뉴를 보여드려요.';
  }
  $('#options-location').hidden = cook || !!near || $('#dining-near').hidden;
  $('#options-location').textContent = $('#dining-near').textContent;
  $('#options-location').disabled = $('#dining-near').disabled;
  if (!cook && !near && $('#dining-status').textContent) help = $('#dining-status').textContent;
  $('#options-help').textContent = help;
  // 자료가 순서대로 도착해도 같은 목록의 버튼과 스크롤은 유지한다.
  const signature = JSON.stringify([browsing, current.image, available, selectedFilter,
    candidates.map(item => [item.image, near?.get(item.name)?.count])]);
  if (renderedOptions === signature) return;
  renderedOptions = signature;
  filterBar.replaceChildren(...available.map(name => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.filter = name;
    button.textContent = name;
    button.setAttribute('aria-pressed', String(selectedFilter === name));
    return button;
  }));
  optionList.replaceChildren(...candidates.map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.option = item.image;
    button.setAttribute('aria-pressed', String(item === current));
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.src = imageFor(item);
    const name = document.createElement('strong');
    name.textContent = item.name;
    button.append(image, name);
    const closeBy = near?.get(item.name);
    if (closeBy) {
      const count = document.createElement('small');
      count.textContent = '5km 내 ' + closeBy.count + '곳';
      button.append(count);
    }
    button.onclick = () => {
      JippiDiningList.forgetReturn();
      if (shared) exitInvite();
      MealPlan.preview(baseDay + activeOffset, browsing, item);
      alternates.close();
      selectDay(activeOffset, browsing);
      modes.find(button => button.dataset.mode === browsing).focus({preventScroll:true});
      window.scrollTo(0, 0);
    };
    return button;
  }));
  if (focused) {
    const controls = alternates.querySelectorAll('[data-filter],[data-option]');
    Array.from(controls).find(el => focused.filter ? el.dataset.filter === focused.filter
      : el.dataset.option === focused.option)?.focus({preventScroll:true});
  }
}
filterBar.addEventListener('click', event => {
  if (!event.target.dataset.filter) return;
  filter = event.target.dataset.filter;
  showOptions();
  alternates.scrollTop = 0;
});
for (const trigger of document.querySelectorAll('[data-alternatives]')) {
  trigger.onclick = () => {
    browsing = trigger.dataset.alternatives;
    if (browsing === 'dine' && activeMode !== 'dine') chooseMode('dine', false);
    filter = null;
    $('#options-title').textContent = browsing === 'cook' ? '집에 뭐가 있지?' : '뭐 먹으러 갈까?';
    showOptions();
    alternates.showModal();
    alternates.scrollTop = 0;
  };
}
document.addEventListener('jippi-dining-update', () => {
  if (alternates.open && browsing === 'dine') showOptions();
});
alternates.querySelector('.close').onclick = () => alternates.close();
$('#options-location').onclick = () => {
  filter = null;
  $('#dining-near').click();
};
