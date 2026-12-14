// 메뉴의 기존 파일 이름을 식별자로 사용한다. 달력이 회전해도 저장·공유한 메뉴는 그대로다.
const MealPlan = (() => {
  const catalog = editions.flat();
  const choices = {
    cook: catalog.map(pair => pair.cook),
    dine: catalog.map(pair => pair.dine),
  };
  const key = 'jippi-meal-decisions-v1';
  const byId = (kind, id) => choices[kind]?.find(item => item.image === id);
  const drafts = new Map();
  let invitationView = null;
  function viewInvitation(value) { invitationView = value; }
  function snapshot() { return JSON.stringify(read()); }
  const staples = [
    '감자', '두부', '달걀', '김치', '양배추', '참치', '식빵', '닭다리살',
    '스파게티', '버섯', '대파', '구운 김', '양파', '마늘', '버터', '밥',
  ];
  function portion(menu, name) {
    return menu.ingredients.split(', ').find(part => {
      if (name === '두부' && part.startsWith('연두부')) return false;
      return part.includes(name + ' ');
    });
  }
  function ingredients(menu) {
    return staples.filter(name => portion(menu, name));
  }
  // 재료명과 단위가 확실히 일치할 때만 한 줄로 합친다. 포장 기준과 가감 재료는 원문 유지.
  function shopping(first, second) {
    const rows = [first,second].map(day => day.cook.ingredients.split(', '));
    const shared = [];
    const amounts = /^(.+?) (\d+|½|¼|⅓)(g|mL|개|장|큰술|작은술|대|쪽|공기)(?:\(약 (\d+)g\))?$/;
    const fractions = {'½':6,'¼':3,'⅓':4};
    const units = n => fractions[n] || Number(n)*12;
    const quantity = n => (n>=12 ? String(Math.floor(n/12)) : '') + (['','','','¼','⅓','','½','','⅔','¾'][n%12] || '');
    for (const [i,part] of rows[0].entries()) {
      const a = amounts.exec(part);
      if (!a) continue;
      const j = rows[1].findIndex(other => {
        const b = amounts.exec(other);
        return b && a[1]===b[1] && a[3]===b[3] && !!a[4]===!!b[4];
      });
      if (j<0) continue;
      const b = amounts.exec(rows[1][j]);
      const sum = units(a[2])+units(b[2]);
      if (![0,3,4,6,8,9].includes(sum%12)) continue;
      const weight = a[4] ? '(약 ' + (Number(a[4])+Number(b[4])) + 'g)' : '';
      shared.push(a[1]+' '+quantity(sum)+a[3]+weight);
      rows[0][i] = rows[1][j] = '';
    }
    const result = shared.length ? [['두 끼 합계', shared.join(', ')]] : [];
    for (const [index,day] of [first,second].entries()) {
      const remaining = rows[index].filter(Boolean);
      if (remaining.length) result.push([day.label+' · '+day.cook.name,remaining.join(', ')]);
    }
    return result;
  }
  function read() {
    try {
      const data = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(data)) return data.filter(row =>
        Number.isSafeInteger(row?.day) && ['cook', 'dine'].includes(row.kind) &&
        byId(row.kind, row.id));
    } catch { /* 저장소를 사용할 수 없어도 기본 추천을 제공한다. */ }
    return [];
  }
  function selected(day) {
    const record = read().find(row => row.day === day);
    return record && {kind: record.kind, item: byId(record.kind, record.id)};
  }
  function decide(today, day, kind, item, nextCook) {
    const rows = read().filter(row =>
      row.day >= today - 1 && row.day <= today + 1 && row.day !== day);
    if (item) rows.push({day, kind, id: item.image});
    if (nextCook) {
      if (day !== today || kind !== 'cook' || rows.some(row => row.day === day + 1)) return false;
      rows.push({day: day + 1, kind: 'cook', id: nextCook.image});
    }
    try {
      localStorage.setItem(key, JSON.stringify(rows));
      return true;
    } catch { return false; }
  }
  function continuation(menu, day) {
    const list = choices.cook;
    for (const name of ingredients(menu)) {
      const matches = list.filter(item => {
        if (item === menu || !portion(item, name)) return false;
        if (name !== '버섯') return true;
        const [a,b] = [menu,item].map(recipe => portion(recipe, name).split(' ')[0]);
        return a === b || a === name || b === name;
      });
      if (matches.length) return {name, item: matches[modulo(day, matches.length)]};
    }
    return null;
  }
  function pair(day) {
    if (invitationView?.day === day) {
      return {cook:invitationView.cook, dine:invitationView.dine};
    }
    const result = mealForDay(day);
    const previous = selected(day - 1);
    if (previous?.kind === 'cook') {
      const linked = continuation(previous.item, day);
      if (linked) result.cook = linked.item;
    }
    const decision = selected(day);
    if (decision) result[decision.kind] = decision.item;
    return {...result, ...drafts.get(day)};
  }
  function preview(day, kind, item) {
    drafts.set(day, {...drafts.get(day), [kind]: item});
  }
  function clear(day) { drafts.delete(day); }
  function reset() { drafts.clear(); }
  function link(day, pair, kind) {
    const url = new URL('./?home=1', location.href);
    url.hash = new URLSearchParams({pick: day, cook: pair.cook.image, dine: pair.dine.image, mode: kind});
    return url.href;
  }
  function invitation(hash, today) {
    const params = new URLSearchParams(hash.slice(1));
    if (!params.has('pick')) return null;
    const day = Number(params.get('pick'));
    const cook = byId('cook', params.get('cook'));
    const dine = byId('dine', params.get('dine'));
    if (!cook || !dine || (day !== today && day !== today + 1)) return {expired:true};
    return {day, cook, dine, kind:params.get('mode') === 'dine' ? 'dine' : 'cook'};
  }
  return {choices, shopping, selected, decide, continuation, pair, preview, clear, reset, link, invitation, ingredients, portion, viewInvitation, snapshot};
})();
