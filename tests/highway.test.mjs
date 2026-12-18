import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {byDay,monthsFor,cameraUrl,matchingYears,annualCsv} from '../web/highway-model.mjs';
test('receipts count calendar days, keeping closure mentions separate',()=>{
  const d=JSON.parse(readFileSync(new URL('../web/data/highways/2025.json',import.meta.url)));
  assert.equal(byDay(d.roads[5],'incident').size,100);
  assert.equal(byDay(d.roads[1],'incident').size,55);
  assert.equal(byDay(d.roads[5],'closed').size,32);
  assert.equal(monthsFor(2024,new Map(),new Set(),new Set())[1].dates.length,29);
  assert.equal(cameraUrl('5','Mine Creek'),'https://coolcode.ca/highwayframe/#area=bc&q=5+Mine+Creek');
});

import {summary,timeline} from '../web/highway-model.mjs';
test('one ID can span dates, change headline and occur alongside other IDs',()=>{
  const rows=[['11-17','1','work','New',true,0,2],['11-16','1','incident','Old',true,0,3],['11-16','2','work','',false,0,1]];
  const matches=summary(rows,'closed');
  assert.equal(matches.days.size,2);
  assert.equal(matches.ids,1);
  assert.equal(matches.revisions,5);
  assert.equal(summary(rows,'all').ids,2);
  assert.equal(summary(rows,'incident').days.size,1);
  assert.deepEqual(timeline(rows,'1').map(row=>row[3]),['Old','New']);
});
test('November 2021 archive follows one publisher ID through gaps in reporting',()=>{
  const data=JSON.parse(readFileSync(new URL('../web/data/highways/2021.json',import.meta.url)));
  const updates=timeline(data.roads['5'],'DBC-35063');
  assert.equal(updates.length,16);
  assert.equal(updates[0][0],'11-14');
  assert.equal(updates.at(-1)[0],'12-20');
  assert.equal(updates.find(row=>row[0]==='11-17')[3],'Washout');
});
test('a missing road differs from a year with no matching dates',async()=>{
  const {matchingYears,findReports}=await import('../web/highway-model.mjs');
  const index={years:{2024:{coverage:366,counts:{}},2025:{coverage:365,counts:{road:{work:[0,0]}}}}};
  assert.deepEqual(matchingYears(index,'road','work').map(e=>e.days),[null,0]);
  const rows=[['01-01','ABC','work','',false,null,2,'','','East District'],['01-02','ABC','work','',false,null,2,'','','East District']];
  assert.equal(findReports(rows,'east').length,1);
  assert.equal(findReports(rows,'abc').length,1);
});

test('the annual download preserves blanks, zeroes, units, source and links to the same query',()=>{
  const road='route: =x, "A"';
  const results=matchingYears({years:{
    2012:{coverage:366,counts:{[road]:{incident:[0,0]}},expanded:true},
    2011:{coverage:365,counts:{},expanded:true},
    2010:{coverage:365,counts:{},expanded:false},
  }},road,'incident');
  const lines=annualCsv(results,road,'incident',{edition:'2026-05-21',sources:{2012:'https://example.org/2012.csv'}}).trimEnd().split('\r\n');
  assert.equal(lines.length,4);
  assert.ok(lines[1].includes('"corridors only","365","",""'));
  assert.ok(lines[2].includes('"no matching road label","365","",""'));
  assert.ok(lines[3].includes('"recorded","366","0","0","2026-05-21"'));
  assert.ok(lines[3].includes(`"' =x, ""A"""`));
  assert.ok(lines[3].includes('https://coolcode.ca/roadpulse/?view=history&year=2012&road=route%3A+%3Dx%2C+%22A%22&kind=incident'));
  assert.ok(lines[3].endsWith('"https://example.org/2012.csv"'));
});

import {estimateHistory} from '../web/estimates.mjs';
import {gunzipSync} from 'node:zlib';
const extract=(day,pairs,id='same')=>[day,id,'incident','',true,0,pairs.length,'','','',pairs];
test('Highway 1 keeps four timestamped extracts, three times and two revisions',()=>{
  const data=JSON.parse(gunzipSync(readFileSync(new URL('../web/data/highways/2025.bin',import.meta.url))));
  const reports=estimateHistory(data['route:Highway 1'],'2025');
  assert.equal(reports.length,41);
  assert.deepEqual(reports.filter(r=>r.revisions>=2).map(r=>r.id),['DBC-73417','DBC-84904']);
  const march=reports.find(r=>r.id==='DBC-73417');
  assert.equal(march.revisions,2);
  assert.deepEqual(march.entries.map(e=>[e.day,e.time,e.text,e.label]),[
    ['03-01','11:44:13','Sat Mar 1 at 1:00 PM PST','First in series'],
    ['03-01','12:21:48','Sat Mar 1 at 1:00 PM PST','Seen before'],
    ['03-01','12:34:42','Sat Mar 1 at 2:00 PM PST','New estimate'],
    ['03-01','12:46:41','Sat Mar 1 at 6:00 PM PST','New estimate']
  ]);
  const december=reports.find(r=>r.id==='DBC-84732');
  assert.equal(december.revisions,1);
  assert.equal(december.entries.find(e=>e.day==='12-18').break,'Gap in dated estimates');
});
test('edited casing, an earlier value and equivalent time zones add no distinct revision',()=>{
  const rows=[extract('03-01',[
    ['13:00','Mar 1 at 1:00 PM PST'],['09:00','Mar 1 at 1:00 PM PST'],
    ['10:00','Sat Mar 1 at 02:00 PM MST'],['11:00','mar 1 at 1pm pst'],['12:00','Mar 1 at 4pm pst']])];
  assert.equal(estimateHistory(rows,'2025')[0].revisions,1);
});
test('unknowns, conflicts, missing times and changes in precision break the series',()=>{
  for(const s of ['not available','Between 2 and 3pm','Next update 4:00 pm','3:67 pm','03:05','Feb 31 at 3pm']){
    const pairs=[['10:00','1pm'],['11:00',s],['12:00','2pm']];
    const [r]=estimateHistory([extract('03-01',pairs)],2025);
    assert.equal(r.revisions,0);
    assert.equal(r.entries[1].label,'Estimate missing or unclear');
  }
  const [r]=estimateHistory([extract('03-01',[['','1pm'],['11:00','2pm'],['11:00:00','3pm'],['11:00:00','3:00pm'],['12:00','4pm'],['13:00','Mar 1 at 6pm']])],2025);
  assert.equal(r.revisions,0);
  assert.match(r.entries[0].label,/missing/);
  assert.match(r.entries[1].label,/Conflicting/);
  assert.match(r.entries[3].label,/Conflicting/);
  assert.match(r.entries[5].break,/detail/);
});
test('dated extracts can span consecutive days, unqualified clocks and unrelated IDs cannot',()=>{
  const rows=[extract('12-31',[['01:00','Dec 31 at 4pm']]),extract('12-30',[['01:00','Dec 31 at 2pm'],['02:00','Dec 31 at 3pm']]),
    extract('12-30',[['01:00','3pm']],'other'),extract('12-31',[['02:00','4pm']],'other')];
  const data=estimateHistory(rows,'2025');
  assert.equal(data.find(r=>r.id==='same').revisions,2);
  assert.equal(data.find(r=>r.id==='other').revisions,0);
  assert.equal(estimateHistory([],2025).length,0);
});

import {seasonalRows,seasonalCsv} from '../web/highway-model.mjs';
test('calendar distinguishes road gaps from a filter with no matches, like the same-month download',()=>{
 const archive=name=>JSON.parse(readFileSync(new URL('../web/data/highways/'+name+'.json',import.meta.url)));
 const data=archive('months'),meta=archive('index');
 for(const year of ['2006','2017']){
   const edition=archive(year),rows=edition.roads['1'];
   const calendar=monthsFor(year,byDay(rows,'incident'),new Set(edition.coverage),new Set(rows.map(r=>r[0])));
   for(const month of calendar){
     const comparison=seasonalRows(data,meta,'1','incident',month.dates[0].slice(0,2)).find(r=>r.year===year);
     assert.equal(month.gap||'Recorded',comparison.status);
     assert.equal(month.gap?null:month.matches.length,comparison.days);
   }
   if(year==='2017'){
     assert.equal(calendar[7].gap,'No reports for this road');
     assert.equal(calendar[2].firstReport,'03-03');
     assert.equal(calendar[2].matches.length,0);
   } else assert.equal(calendar[1].observed,1);
 }
 assert.equal(monthsFor(2006,new Map(),new Set(),new Set())[1].gap,'No provincial records');
});
test('same-month counts distinguish missing road coverage, no provincial dates, and zero matches',()=>{
 const archive=name=>JSON.parse(readFileSync(new URL('../web/data/highways/'+name+'.json',import.meta.url)));
 const d=archive('months'),meta=archive('index');
 const n=seasonalRows(d,meta,'route:Highway 3','closed','11');
 assert.equal(n.length,20);
 for(const [year,count,ids] of [['2017',9,10],['2021',13,13],['2025',4,4]]){
   const r=n.find(x=>x.year===year);
   assert.equal(r.days,count);assert.equal(r.ids,ids);
   assert.equal(r.coverage,30);
   assert.ok(r.view.includes('day='+r.first));
 }
 const absent=seasonalRows(d,meta,'route:Unknown','closed','01');
 assert.equal(absent[0].coverage,1);
 const synthetic=structuredClone(d); delete synthetic.years['2006'].coverage['01'];
 assert.equal(seasonalRows(synthetic,meta,'route:Unknown','closed','01')[0].status,'No provincial records');
 assert.equal(absent.at(-1).status,'No reports for this road');
 assert.ok(absent.every(r=>r.days===null));
 const noMatches=seasonalRows(d,meta,'route:Highway 3','other','11');
 assert.ok(noMatches.some(r=>r.days===0 && r.roadDays>0 && !r.view));
 const csv=seasonalCsv(n,'route:Highway 3','closed',meta);
 assert.equal(csv.trim().split('\r\n').length,21);
 assert.ok(csv.includes(n[0].url) && csv.includes(n.at(-1).resource));
 assert.throws(()=>seasonalRows(d,meta,'5','closed','00'));
 d.years['2025'].id='wrong-id';
 assert.throws(()=>seasonalRows(d,meta,'5','closed','11'));
});
