import {crossings, lanes} from './washington-model.mjs';

const minute = 60000;
const validMinutes = n => Number.isInteger(n) && n >= 0 && n <= 1440;

// Keep the WSDOT text when the sensor gives a bound or a status.
// An open upper bound is rounded outwards to avoid promising a saving.
export function waitRange(value) {
  if (validMinutes(value)) return [value, value];
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(?:(Less than|<)\s*)?(\d{1,4})(?:\s*(?:-|–|to)\s*(\d{1,4}))?\s*min(?:ute)?s?\.?$/i);
  if (!match || (match[1] && match[3])) return null;
  const low = match[1] ? 0 : Number(match[2]);
  const high = Number(match[3] ?? match[2]);
  return high >= low && validMinutes(high) && !(match[1] && !high) ? [low, high] : null;
}

export function laneWait(id, {saved, live, now = Date.now()}) {
  const [stamp, value] = saved?.waits[id] || [];
  const current = live?.get(id);
  const time = live ? current?.time : stamp * 1000;
  const reference = live ? now : Date.parse(saved?.checked);
  const status = live ? current?.status : value;
  const row = {time, label: live ? status || 'No update' : validMinutes(value) ? value+' min' : 'No estimate'};
  if (!Number.isFinite(time) || !time || !Number.isFinite(reference)) return {...row, time: null};
  if (reference - time > 60 * minute) return {...row, label: 'Older report'};
  if (time - reference > 5 * minute) return {...row, label: 'Future report'};
  const range = live || validMinutes(value) ? waitRange(status) : null;
  return {...row, range};
}

export function laneCrossings(lane, {saved, live}) {
  return crossings.filter(([, , , stem]) =>
    live?.has(stem + lane) || Object.hasOwn(saved?.waits ?? {}, stem + lane));
}

export function readDetour(params, samples) {
  const lane = params.get('lane') ?? '';
  const index = params.has('check') ? samples.findIndex(s =>
    String(Date.parse(s.checked) / 1000) === params.get('check')) : 0;
  if (index < 0) return {error: 'That check is no longer in the archive.'};
  if (!Object.hasOwn(lanes, lane)) return {error: 'Unknown lane type.'};
  const ids = laneCrossings(lane, {saved: samples[index]}).map(c => c[3]);
  const from = params.get('from') ?? ids[0];
  const to = params.get('to') ?? ids.find(id => id !== from);
  const extra = params.get('extra') ?? '10';
  if ((params.has('from') || params.has('to')) && (!ids.includes(from) || !ids.includes(to) || from === to))
    return {error: 'That crossing pair is unavailable for this lane.'};
  if (!/^\d{1,4}$/.test(extra) || !validMinutes(Number(extra))) return {error: 'Invalid extra driving time.'};
  return {lane, index, from, to, extra: Number(extra)};
}

export function detour({from, to, lane, extra, ...source}) {
  const options = laneCrossings(lane, source);
  if (!Object.hasOwn(lanes, lane) || options.length < 2)
    return {error: 'Fewer than two crossings report this lane. Try another lane above.'};
  if (from === to || ![from, to].every(id => options.some(c => c[3] === id)))
    return {error: 'Choose two different crossings for this lane.'};
  const rows = [from, to].map(id => laneWait(id + lane, source));
  if (!validMinutes(extra)) return {error: 'Enter a whole number of extra minutes from 0 to 1440.'};
  if (!rows.every(row => row.range))
    return {rows, error: 'Both crossings need a timed estimate within an hour of the check. Try another pair or date.'};
  if (Math.abs(rows[0].time - rows[1].time) > 15 * minute)
    return {rows, error: 'These readings are over 15 minutes apart. Try another check.'};
  const [[a, b], [c, d]] = rows.map(row => row.range);
  const gap = [a - d, b - c];
  return {rows, gap, saving: gap.map(n => n - extra)};
}
