// Preserve the source ID; correct only the confirmed stale record for the 2026 edition.
const hampyeong = {
  id: 'fest-12820-2026-12-01-1vshgkg',
  name: '겨울빛축제',
  sgg: '12820',
  start: '2026-12-18',
  end: '2026-12-31',
  url: 'https://www.hpftf.or.kr/contentsView.do?pageId=www259',
};

export function correctFestivalDates(data, now) {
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
