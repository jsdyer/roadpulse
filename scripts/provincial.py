"""Collect provincial 511 layers republished by Esri Canada, independently of DriveBC."""
import argparse
from datetime import date
from html import unescape
import json
import re
from urllib.parse import urlencode

from collect import ROOT, request_json, save_capture, timestamp

PROVINCES = json.loads((ROOT/'web/provinces.json').read_text())


def text(value):
    return unescape(re.sub(r'<[^>]+>', ' ', str(value or ''))).strip()


def read_layer(base, fetch, timeout, urls):
    def query(**params):
        url = base+'/query?'+urlencode(dict(where='1=1', **params))
        urls.append(url)
        return fetch(url, timeout)
    count = query(returnCountOnly='true', f='json').get('count')
    if type(count) is not int or not 0 <= count <= 50000:
        raise ValueError('Missing or invalid layer count')
    rows = {}
    while len(rows) < count:
        data = query(outFields='*', outSR=4326, orderByFields='OBJECTID ASC',
                     resultOffset=len(rows), resultRecordCount=500, f='geojson')
        if data.get('type') != 'FeatureCollection' or not data.get('features'):
            raise ValueError('Incomplete provincial feature collection')
        for feature in data['features']:
            attrs = feature['properties']
            key = str(attrs.get('ID') or '').strip()
            if not key or key in rows or not attrs.get('EventType'):
                raise ValueError('Missing or duplicate event ID, or missing event type')
            rows[key] = feature
    if len(rows) != count or query(returnCountOnly='true', f='json').get('count') != count:
        raise ValueError('Layer size changed during capture')
    return rows


def event(code, layer, key, feature, line=None):
    p = feature['properties']
    def road(attrs):
        return text(attrs.get('RoadwayName') or attrs.get('RodwayName'))
    name = road(p)
    if line and code=='ab' and not road(line['properties']):
        # Alberta's line layer omits road names. Only pair matching ID and category.
        if line['properties']['EventType'] != p['EventType']:
            raise ValueError('Point and line disagree on event type')
    elif line and road(line['properties']) != name:
        raise ValueError('Point and line disagree on road name')
    updated = p.get('LastUpdated') or p.get('Last_Updated')
    reported = p.get('Reported')
    for stamp in (updated, reported):
        if stamp:
            date.fromisoformat(stamp)
    if not updated:
        raise ValueError('Missing last update date')
    start = p.get('StartDate') or p.get('Start_Date') or ''
    end = p.get('PlannedEndDate') or ''
    schedule = {'intervals':[start+'/'+end] if start or end else []}
    repeat = text(p.get('Recurrence'))
    if repeat:
        schedule['recurring_schedule'] = repeat
    details = [text(p.get(k)) for k in ('Description','Comment','DetourInstructions','LanesAffected')]
    if code=='ab':
        details.append(text(p.get('Details')))
    if code=='nb':
        # Publish a factual summary. Direct readers to the original for instructions.
        details=[text(p.get('EventSubType')), text(p.get('DirectionOfTravel'))]
        repeat=''
    if p.get('IsFullClosure'):
        details.append('Full closure flag · '+text(p['IsFullClosure']))
    description = '\n'.join(dict.fromkeys(s for s in details if s and s!='No Data'))
    sub = text(p.get('EventSubType'))
    geometry = (line or feature).get('geometry')
    if line and (geometry or {}).get('type')!='LineString':
        geometry = feature.get('geometry')
    raw = {'attributes':p}
    if line:
        raw.update(point=feature.get('geometry'),lineAttributes=line['properties'])
    if code=='nb':
        raw={'fields':'Summary only. Check New Brunswick 511 for the full notice.'}
    return dict(id=f'{code}511/{layer}/{key}', status='PUBLISHED', created=reported or '', updated=updated,
                roads=[dict(name=name,direction=text(p.get('DirectionOfTravel')))] if name else [],
                areas=[], event_type=re.sub(r'(?<=[a-z])(?=[A-Z])','_',p['EventType']).upper(),
                event_subtypes=[sub] if sub else [], description=description, schedule=schedule,
                geography=geometry, raw=raw, url=PROVINCES[code]['catalog'])


def collect(code, timeout=45, fetch=request_json):
    info = PROVINCES[code]
    started = timestamp()
    urls = []
    layers = {name:read_layer(info['source']+'/'+number,fetch,timeout,urls)
              for number,name in info['layers'].items()}
    lines = layers.pop('lines',{})
    events = []
    for name, rows in layers.items():
        for key, feature in rows.items():
            events.append(event(code,name,key,feature,lines.pop(key,None)))
    events.extend(event(code,'events',key,feature) for key,feature in lines.items())
    scope = dict(source=info['source'],filters={'layers':', '.join(info['layers'].values())})
    return dict(schemaVersion=1,tool='roadpulse',capturedAt=timestamp(),collectionStartedAt=started,
                source=info['source'],scope=scope,complete=True,requestUrls=urls,
                license=info['licence'],publisher=info['publisher']+' via Esri Canada',
                events=sorted(events,key=lambda e:e['id']))


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('province',choices=[k for k in PROVINCES if k!='bc'])
    code=parser.parse_args().province
    config=json.loads((ROOT/'web/config.json').read_text())
    entry=save_capture(collect(code,config['timeoutSeconds']),config,ROOT/'web/data'/code)
    print(code,entry['count'],entry['capturedAt'])
