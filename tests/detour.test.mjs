import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detour, laneWait, waitRange, readDetour} from '../web/detour-model.mjs';

// A retained WSDOT observation. Keeping a copy here lets the live archive roll over.
const time = 1797715500;
const saved = {
  checked: '2026-12-19T21:27:15+00:00',
  waits: {
    I5: [time, 35], SR543: [time, 15], SR539: [time, null], SR9: [time, 5],
    I5Nexus: [time, 20], SR543Nexus: [time, 10], SR543TrucksFast: [time, 5]
  }
};
const pair = {from: 'I5', to: 'SR543', lane: '', extra: 10, saved};

test('subtract the extra driving once and expose the break-even gap and net saving', () => {
  const result = detour(pair);
  assert.deepEqual(result.gap, [20, 20]);
  assert.deepEqual(result.saving, [10, 10]);
  assert.deepEqual(detour({...pair, extra: 0}).saving, [20, 20]);
  assert.deepEqual(detour({...pair, extra: 21}).saving, [-1, -1]);
  assert.deepEqual(detour({...pair, from: 'SR543', to: 'I5'}).saving, [-30, -30]);
  assert.deepEqual(detour({...pair, lane: 'Nexus'}).saving, [0, 0]);
});

test('no substitution for missing waits or a non-comparable lane', () => {
  for (const change of [{to: 'SR539'}, {to: 'I5'}, {lane: 'TrucksFast'}, {lane: 'Unknown'},
    {from: 'SR9', lane: 'Nexus'}, {extra: -1}, {extra: 0.7}, {extra: NaN}, {extra: 1441}])
    assert.ok(detour({...pair, ...change}).error);
  assert.deepEqual(waitRange(0), [0, 0]);
  assert.deepEqual(waitRange('Less Than 5 Min'), [0, 5]);
  assert.deepEqual(waitRange('10–15 minutes'), [10, 15]);
  for (const input of [null, 'Closed', 'Out of Order', '0 min CLOSED', '15–10 min', -1, '1 h 5 min', '']) {
    assert.equal(waitRange(input), null);
  }
});

test('use a single source and carry WSDOT bounds through the comparison', () => {
  const now = time * 1000;
  const live = new Map([['I5', {time: now, status: '10 Min'}]]);
  assert.ok(detour({...pair, now, live}).error, 'cannot combine saved and requested readings');
  live.set('SR543', {time: now, status: 'Less Than 5 Min'});
  assert.deepEqual(detour({...pair, now, live}).saving, [-5, 0]);
  live.set('I5', {time: now, status: '20 to 25 min'});
  assert.deepEqual(detour({...pair, now, live}).saving, [5, 15]);
  live.set('I5', {time: now, status: 'Closed'});
  assert.equal(laneWait('I5', {now, live}).label, 'Closed');
  assert.ok(detour({...pair, now, live}).error);
  assert.ok(detour({...pair, now, live, lane: 'Nexus'}).error);
});

test('use the check clock for saved readings and the current clock for a fresh request', () => {
  const now = time * 1000;
  const live = new Map([['I5', {time: now, status: '15 min'}], ['SR543', {time: now, status: '5 min'}]]);
  assert.ok(detour({...pair, live, now: now + 3600001}).error);
  assert.ok(detour({...pair, live, now: now - 300001}).error);
  live.get('SR543').time -= 900001;
  assert.match(detour({...pair, live, now}).error, /15 minutes apart/);
  for (const badTime of [time + 1000, time - 3601, null, NaN, undefined]) {
    const stale = {...saved, waits:{...saved.waits, I5: [badTime, 50]}};
    assert.ok(detour({...pair, saved: stale}).error);
  }
});

test('an exact saved time survives reordered checks, expired or malformed links are flagged', () => {
  const params = new URLSearchParams('from=I5&to=SR543&extra=0&lane=Nexus&check=1797715635');
  assert.deepEqual(readDetour(params,[{checked:'2026-12-20'}, saved]), {
    from: 'I5', to: 'SR543', lane: 'Nexus', index: 1, extra: 0
  });
  for (const query of ['check=1797715634', 'check=', 'lane=constructor', 'from=SR999', 'extra=', 'extra=-1',
    'extra=1e2', 'extra=2000', 'from=I5&to=I5', 'lane=TrucksFast&from=I5&to=SR543'])
    assert.ok(readDetour(new URLSearchParams(query),[saved]).error, query);
});
