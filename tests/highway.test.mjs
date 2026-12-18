import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {byDay,monthsFor,cameraUrl,matchingYears,annualCsv} from '../web/highway-model.mjs';
test('receipts count calendar days, keeping closure mentions separate',()=>{
  const d=JSON.parse(readFileSync(new URL('../web/data/highways/2025.json',import.meta.url)));
  assert.equal(byDay(d.roads[5],'incident').size,100);
  assert.equal(byDay(d.roads[1],'incident').size,55);
  assert.equal(byDay(d.roads[5],'closed').size,32);
  assert.equal(monthsFor(2024,new Map(),new Set())[1].dates.length,29);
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
