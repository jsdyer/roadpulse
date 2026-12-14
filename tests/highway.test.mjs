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
