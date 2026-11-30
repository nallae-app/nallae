import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {sanitizePublishedData} from '../lib/published-scope.mjs';
import {correctFestivalDates} from '../lib/festival-date-corrections.mjs';

const stale = {id:'fest-12820-2026-12-01-1vshgkg',name:'겨울빛축제',sgg:'12820',place:'함평엑스포공원',start:'2026-12-01',end:'2027-01-01'};
const other = {...stale,id:'other-region',sgg:'11440'};
const next = {...stale,id:'next-edition',start:'2027-12-01',end:'2028-01-01'};
const now = new Date('2026-11-30T15:00:00Z'); // Dec 1 KST
const source = {updated:'2026-11-30T03:56:59.501Z',items:[stale,other,next]};

test('publication corrects a newly collected or retained feed without affecting other editions',t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'jippi-festival-dates-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const file=path.join(directory,'festivals.json');
  fs.writeFileSync(file,JSON.stringify(source));
  sanitizePublishedData(directory,{now});
  const saved=fs.readFileSync(file,'utf8');
  const result=JSON.parse(saved);
  assert.equal(result.updated,source.updated);
  const [first,corrected,last]=result.items;
  assert.deepEqual(first,other);
  assert.deepEqual(last,next);
  assert.deepEqual(corrected,{...stale,start:'2026-12-18',end:'2026-12-31',
    url:'https://www.hpftf.or.kr/contentsView.do?pageId=www259'});
  sanitizePublishedData(directory,{now});
  assert.equal(fs.readFileSync(file,'utf8'),saved);
});

test('prefers a source-fixed record and never shows the stale listing in January KST',()=>{
  const fixed={...stale,id:'source-fixed',start:'2026-12-18',end:'2026-12-31'};
  assert.deepEqual(correctFestivalDates({items:[stale,fixed]},now).items,[fixed]);
  assert.equal(correctFestivalDates(source,new Date('2026-12-31T14:59:59Z')).items.length,3);
  assert.deepEqual(correctFestivalDates(source,new Date('2026-12-31T15:00:00Z')).items,[other,next]);
});
