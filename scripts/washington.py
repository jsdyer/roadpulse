"""Save bounded WSDOT observations. Never forward or print a credentialed URL."""
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import build_opener, HTTPRedirectHandler, Request

OUT = Path(__file__).resolve().parents[1] / 'web' / 'data' / 'wa'
BASE = 'https://apps.wsdot.wa.gov/traffic/api/'
WORK = 'https://wzdx.wsdot.wa.gov/api/v4/WorkZoneFeed'
HISTORY = 120


class Invalid(ValueError):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(feed, code):
    if feed == 'work':
        url = WORK
    elif feed in ('BorderCrossings', 'TravelTimes') and code:
        url = f'{BASE}{feed}/{feed}REST.svc/Get{feed}AsJson?' + urlencode({'AccessCode': code})
    else:
        raise Invalid('Missing WSDOT access code or invalid feed')
    request = Request(url, headers={'Accept':'application/json',
                                    'User-Agent':'Road Pulse archive (+https://coolcode.ca/roadpulse/)'})
    try:
        with build_opener(NoRedirect()).open(request, timeout=32) as response:
            raw = response.read(8_000_001)
    except HTTPError as err:
        raise Invalid('WSDOT HTTP ' + str(err.code)) from None
    except OSError:
        raise Invalid('WSDOT unavailable') from None
    if len(raw) > 8_000_000 or not raw:
        raise Invalid('Unexpected length')
    return json.loads(raw.decode('utf-8-sig'))


def observed(s):
    stamp = re.fullmatch(r'/Date\((-?\d+)(?:[+-]\d{4})?\)/', str(s))
    if not stamp:
        return None
    seconds = int(stamp[1]) // 1000
    return seconds if 1_200_000_000 < seconds < 4_200_000_000 else None


def minutes(n):
    return n if type(n) is int and 0 <= n <= 1440 else None


def label(value):
    if not isinstance(value,str):
        return ''
    return ' '.join(value.split())[:210]


def capture(crossings, routes, checked, previous):
    if not (isinstance(crossings, list) and isinstance(routes, list)):
        raise Invalid('Unexpected WSDOT feed format')
    crossing_meta, route_meta, waits, times = {}, {}, {}, {}
    for record in crossings:
        lane = label(record['CrossingName'])
        loc = record.get('BorderCrossingLocation') or {}
        if not lane or lane in waits:
            raise Invalid('Missing or repeated crossing ID')
        crossing_meta[lane] = [label(loc.get('Description')), label(loc.get('RoadName'))]
        waits[lane] = [observed(record['Time']), minutes(record['WaitTime'])]
    for record in routes:
        key = str(record['TravelTimeID'])
        if not key.isdigit() or key in times:
            raise Invalid('Missing or repeated travel time ID')
        miles = record.get('Distance')
        km = round(miles * 1.609344, 1) if type(miles) in (float,int) and 0 < miles < 1000 else None
        loc = record.get('StartPoint') or {}
        route_meta[key] = [label(record['Name']),label(record.get('Description')),km,label(loc.get('RoadName'))]
        times[key] = [observed(record['TimeUpdated']), minutes(record['CurrentTime']),minutes(record['AverageTime'])]
    if len(waits) < 4 or len(times) < 20:
        raise Invalid('Incomplete WSDOT data')
    if not all(any(row[0] and row[1] is not None for row in rows.values()) for rows in (waits,times)):
        raise Invalid('No timed observations')
    prior = previous.get('samples', [])
    if prior and any(len(rows) < 0.65 * len(prior[0][key]) for rows,key in [(times,'times'),(waits,'waits')]):
        raise Invalid('Unusually small WSDOT response')
    samples = [{'checked':checked, 'times':times, 'waits':waits}] + [p for p in prior if p['checked'] < checked][:HISTORY-1]
    def used(field, key, meta):
        merged = {**previous.get(field,{}), **meta}
        return {k:v for k,v in merged.items() if any(k in s[key] for s in samples)}
    return {'checked':checked,'crossings':used('crossings','waits',crossing_meta),
            'routes':used('routes','times',route_meta),'samples':samples}


def publish(path, doc, code):
    body = json.dumps(doc, ensure_ascii=False, separators=(',',':'), allow_nan=False)
    if 'accesscode=' in body.lower() or (code and code in body):
        raise Invalid('Unexpected protected field')
    path.parent.mkdir(exist_ok=True, parents=True)
    path.with_suffix('.tmp').write_text(body+'\n', encoding='utf-8')
    path.with_suffix('.tmp').replace(path)


def main():
    now = datetime.now(timezone.utc).isoformat(timespec='seconds')
    code = os.environ.get('WSDOT_ACCESS_CODE','').strip()
    path = OUT/'archive.json'
    try:
        prior = json.loads(path.read_text()) if path.exists() else {}
        result = capture(fetch('BorderCrossings',code),fetch('TravelTimes',code),now,prior)
        publish(path,result,code)
        print(len(result['samples'][0]['waits']), 'border lanes and',len(result['samples'][0]['times']),'travel routes retained.')
    except Exception as e:
        print('::warning::WSDOT history retained without change.', str(e) if isinstance(e,Invalid) else type(e).__name__)
    try:
        doc = fetch('work',None)
        info = doc['road_event_feed_info']
        if doc['type']!='FeatureCollection' or not doc['features'] or not info['version'].startswith('4.'):
            raise Invalid('Unexpected work zone data')
        datetime.fromisoformat(info['update_date'])
        previous = OUT/'work.json'
        if previous.exists():
            last = json.loads(previous.read_text())
            if datetime.fromisoformat(info['update_date']) < datetime.fromisoformat(last['road_event_feed_info']['update_date']):
                raise Invalid('Work zone feed regressed')
        publish(previous,doc,code)
        print(len(doc['features']), 'work zone records retained.')
    except Exception as e:
        print('::warning::WSDOT work zone capture retained without change.',str(e) if isinstance(e,Invalid) else type(e).__name__)
    if not path.exists() or not (OUT/'work.json').exists():
        raise SystemExit('Missing required initial WSDOT data. No incomplete publication.')


if __name__ == '__main__':
    main()
