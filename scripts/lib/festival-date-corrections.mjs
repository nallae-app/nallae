// Preserve the source ID; correct only the confirmed stale record for the 2026 edition.
const hampyeong = {
  id: 'fest-12820-2026-12-01-1vshgkg',
  name: '겨울빛축제',
  sgg: '12820',
  start: '2026-12-18',
  end: '2026-12-31',
  url: 'https://www.hpftf.or.kr/contentsView.do?pageId=www259',
};

function correctHampyeongDates(data, now) {
  if (!Array.isArray(data?.items)) return data;
  const isEvent = item => item?.sgg === hampyeong.sgg && item.name === hampyeong.name;
  const isStale = item => isEvent(item) && item.id === hampyeong.id;
  if (!data.items.some(isStale)) return data;
  const hasCorrectedSource = data.items.some(item => isEvent(item) && !isStale(item)
    && item.start === hampyeong.start && item.end === hampyeong.end);
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'}).format(now);
  const items = data.items.flatMap(item => !isStale(item) ? [item]
    : hasCorrectedSource || today > hampyeong.end ? []
    : [{...item, start:hampyeong.start, end:hampyeong.end, url:hampyeong.url}]);
  return {...data, items:items.sort((a,b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name,'ko'))};
}

// Geoje City moved this edition to Christmas Day. Keep the source ID and map pin.
const geoje = {
  id: 'fest-48310-2026-12-31-jfrsgi',
  name: '장승포항송년불꽃축제',
  sgg: '48310',
  date: '2026-12-25',
};

export function correctFestivalDates(data, now) {
  const corrected = correctHampyeongDates(data, now);
  if (!Array.isArray(corrected?.items)) return corrected;
  const isEvent = item => item?.sgg === geoje.sgg && item.name === geoje.name;
  const isStale = item => isEvent(item) && item.id === geoje.id;
  if (!corrected.items.some(isStale)) return corrected;
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'}).format(now);
  const isDuplicate = item => isEvent(item) && item.start === geoje.date && item.end === geoje.date;
  const items = corrected.items.flatMap(item => isStale(item)
    ? today > geoje.date ? [] : [{...item, start:geoje.date, end:geoje.date}]
    : isDuplicate(item) && today <= geoje.date ? [] : [item]);
  return {...corrected, items:items.sort((a,b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name,'ko'))};
}
