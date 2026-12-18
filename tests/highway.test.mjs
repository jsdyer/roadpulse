import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {byDay,monthsFor,cameraUrl} from '../web/highway-model.mjs';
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
