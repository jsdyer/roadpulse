"""Reduce annual DriveBC CSV editions to dated update receipts for all roads and two camera corridors."""
import argparse
import calendar
import csv
import gzip
from http.client import IncompleteRead
from datetime import date
import json
import math
from pathlib import Path
import re
import shutil
import tempfile
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

from archive_index import summarize

SOURCE = 'https://catalogue.data.gov.bc.ca/api/3/action/package_show?id=cdf6ab31-fa03-479a-b6e0-f9a0c71edf91'
TARGET = Path(__file__).resolve().parents[1] / 'web/data/highways'
# Fixed examples from the BC Highway Frame directory. The nearest head-point
# reference helps visitors find a camera, never a distance along the highway.
SEGMENTS = {
    '5': {'label': 'Coquihalla · Hope to Merritt', 'bounds': [49.35,50.12,-121.48,-120.72],
          'sites': [['Portia',49.50842,-121.19894],['Box Canyon',49.57559,-121.17985],
                    ['Great Bear Snowshed',49.59637,-121.15983],['Zopkios',49.59505,-121.11962],
                    ['Coquihalla Summit',49.59477,-121.0819],['Coquihalla Lakes',49.61476,-121.04725],
                    ['Britton Creek',49.64795,-121.00269],['Mine Creek',49.68641,-121.01376],
                    ['Larson Hill',49.83,-120.93583],['Comstock',50.01972,-120.82043]]},
    '1': {'label': 'Fraser Canyon · Hope to Lytton', 'bounds': [49.40,50.24,-121.60,-121.27],
          'sites': [['Yale',49.56334,-121.43346],['Alexandra Bridge',49.69983,-121.41098],
                    ['Hells Gate',49.75703,-121.41814],['Boston Bar',49.96384,-121.48214],
                    ['Jackass Mountain',50.0592,-121.54371]]}
}
TYPES = {'Incident':'incident','INCIDENT':'incident','Current Planned':'work','Future Planned':'work',
         'CONSTRUCTION':'work','Road Condition':'conditions','ROAD_CONDITION':'conditions',
         'WEATHER_CONDITION':'conditions'}
CLOSED = re.compile(r'\b(?:road closed|highway closed|closed in both directions|all lanes (?:are )?closed)\b',re.I)
ROAD = re.compile(r'^Highway\s+([15])\b',re.I)

# Keep suffixes (5A vs 5). Older routes often carry a direction after the name.
DIRECTION = re.compile(r'\s+(?:both directions|(?:north|south|east|west)bound)$', re.I)
ESTIMATE = re.compile(r'\bestimated (?:time of (?:re-?)?opening|(?:re-?)?opening time)\b([^.!?\n]{1,85})[.!?\n]', re.I)


def reduce_csv(file, year):
    """Keep one receipt per road, ID and date, independent of CSV ordering."""
    year = str(year)
    reader = csv.reader(file)
    cols = next(reader)
    old = 'localupdatetime' in cols
    keys = (['route','head_latitude','head_longitude','id','localupdatetime','type','cause','trafficpattern','advisorymessage']
            if old else ['ROAD_NAME','HEAD_LATITUDE','HEAD_LONGITUDE','ID','UPDATED','EVENT_TYPE','HEADLINE','ROAD_STATE','DESCRIPTION'])
    road,lat,lon,ident,stamp,kind,title,state,desc = (cols.index(k) for k in keys)
    area = 'district' if old else 'AREA_NAME'
    district = cols.index(area) if area in cols else None
    groups = {}
    dates = set()
    stats = dict(rows=0, wrongWidth=0, outsideYear=0, missingID=0, missingRoad=0, missingCoordinates=0)
    for row in reader:
        stats['rows'] += 1
        if len(row) != len(cols):
            stats['wrongWidth'] += 1
            continue
        ts = row[stamp].strip()
        if old:
            ts = ts[6:10]+'-'+ts[:2]+'-'+ts[3:5]+ts[10:]
        # Some legacy years mix H:MM, HH:MM and HH:MM:SS.
        if ts[12:13] == ':':
            ts = ts[:11]+'0'+ts[11:]
        if not ts.startswith(year+'-'):
            stats['outsideYear'] += 1
            continue
        day = ts[:10]
        date.fromisoformat(day)
        dates.add(day[5:])
        key = row[ident].strip().removeprefix('drivebc.ca/')
        if not key:
            stats['missingID'] += 1
            continue
        name = DIRECTION.sub('', row[road].strip()).strip()
        if not name:
            stats['missingRoad'] += 1
        locations = [('route:' + (name or '(unreported road)'), None)]
        match = ROAD.match(name)
        if match:
            number = match[1]
            info = SEGMENTS[number]
            s,n,w,e = info['bounds']
            try:
                y,x = float(row[lat]), float(row[lon])
            except ValueError:
                stats['missingCoordinates'] += 1
            else:
                if s <= y <= n and w <= x <= e:
                    site = min(range(len(info['sites'])), key=lambda i: (info['sites'][i][1]-y)**2+((info['sites'][i][2]-x)*math.cos(math.radians(y)))**2)
                    locations.append((number, site))
        closed = row[state].upper() == 'CLOSED' or bool(CLOSED.search(row[desc]))
        estimate = ESTIMATE.search(row[desc])
        area_name = row[district].strip() if district is not None else ''
        for route, site in locations:
            group = groups.setdefault(route, {})
            event = (day[5:], key)
            record = (ts, TYPES.get(row[kind], 'other'), row[title][:120], site, area_name)
            if event not in group:
                group[event] = [record, closed, 1, ts, set()]
            else:
                current = group[event]
                current[0] = max(current[0], record)
                current[1] |= closed
                current[2] += 1
                current[3] = min(current[3], ts)
            if estimate:
                group[event][4].add((ts[11:19], estimate[1].strip()))
    if not dates or not all(groups.get(k) for k in SEGMENTS):
        raise ValueError(f'No corridor data for {year}')
    routes, roads = {}, {}
    for name, group in sorted(groups.items()):
        rows = []
        for (day,key), ((ts,kind,title,site,area),closed,count,first,estimates) in sorted(group.items()):
            receipt = [day,key,kind,title,closed,site,count,first[11:19],ts[11:19],area]
            if estimates:
                receipt.append(sorted(estimates))
            rows.append(receipt)
        (roads if name in SEGMENTS else routes)[name] = rows
    return {'coverage': sorted(dates), 'roads': roads, 'routes': routes, 'audit': stats}


def write_year(root, year, result):
    expected_days = 231 if str(year)=='2006' else 365 + calendar.isleap(int(year))
    if len(result['coverage']) != expected_days:
        raise ValueError(f'Incomplete date coverage for {year}')
    # A visitor opening a camera corridor never has to parse the full province.
    routes = result.pop('routes')
    result['routeCounts'] = {k: summarize(v) for k,v in routes.items()}
    data = json.dumps(routes,ensure_ascii=False,separators=(',',':')).encode()
    (root/(year+'.bin')).write_bytes(gzip.compress(data,compresslevel=5,mtime=0))
    save(root/(year+'.json'),result)

def save(path, data):
    path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')

def fetch_annual(resource, fn, catalogue_name=None):
    expected = int(resource.get('size') or 0)
    if not fn.exists():
        temporary = fn.with_suffix('.tmp')
        urls = [resource['url']]
        # BC also serves a resource under its dataset slug. Only substitute
        # that path component, leaving the resource ID and filename intact.
        prefix = 'https://catalogue.data.gov.bc.ca/dataset/'
        canonical = prefix + SOURCE.rsplit('=', 1)[-1] + '/resource/'
        if resource['url'].startswith(canonical) and re.fullmatch('[a-z0-9-]+', catalogue_name or ''):
            urls.append(prefix + catalogue_name + '/resource/' + resource['url'][len(canonical):])
        for url in urls:
            try:
                with urlopen(url, timeout=120) as src, temporary.open('wb') as f:
                    size = int(src.headers.get('Content-Length') or 0)
                    if src.status != 200 or not (expected or size):
                        raise ValueError(f'Unverified download for {fn.name}')
                    shutil.copyfileobj(src, f)
                if temporary.stat().st_size != (expected or size):
                    raise ValueError(f'Incomplete file for {fn.name}')
                temporary.replace(fn)
                break
            except HTTPError as e:
                e.close()
                if e.code < 500 or url == urls[-1]:
                    raise
            except (TimeoutError, ConnectionError, IncompleteRead, URLError):
                if url == urls[-1]:
                    raise
            finally:
                temporary.unlink(missing_ok=True)
    if expected and fn.stat().st_size != expected:
        raise ValueError(f'Incomplete file for {fn.name}')


def build(cache, selected=None):
    catalog=cache/'cat.json'
    if not catalog.exists():
        with urlopen(SOURCE,timeout=60) as source: catalog.write_bytes(source.read())
    data=json.loads(catalog.read_text())['result']
    info={'edition':data['metadata_modified'][:10], 'segments':SEGMENTS, 'sources':{}}
    if selected:
        current=json.loads((TARGET/'index.json').read_text())
        if current['edition'] != info['edition'] or current['segments'] != SEGMENTS:
            raise ValueError('Archive changed. Rebuild all years together.')
    with tempfile.TemporaryDirectory() as temp:
        root=Path(temp)
        for r in data['resources']:
            if r['format'].lower()!='csv': continue
            year=re.search(r'20\d\d',r['name'])[0]
            if not r['url'].startswith('https://catalogue.data.gov.bc.ca/'): raise ValueError('Review archive URL')
            if year in info['sources']:
                raise ValueError(f'Duplicate CSV for {year}')
            info['sources'][year]=r['url']
            if selected and year not in selected:
                continue
            fn=cache/(year+'.csv')
            fetch_annual(r,fn,data.get('name'))
            with fn.open(encoding='utf-8-sig',errors='replace',newline='') as f:
                result=reduce_csv(f,year)
            print(year,len(result['coverage']),[len(v) for v in result['roads'].values()],flush=True)
            write_year(root,year,result)
        if not set(map(str,range(2006,2026)))<=info['sources'].keys(): raise ValueError('Incomplete catalogue')
        if selected:
            if not set(selected) <= info['sources'].keys() or info['sources'] != current['sources']:
                raise ValueError('Check requested years and catalogue URLs before publishing.')
        else:
            save(root/'index.json',info)
        from monthly_history import compile_data
        if selected:
            # Recompute the complete comparison before replacing any files.
            for path in TARGET.iterdir():
                if path.is_file() and path.name != 'months.json' and not (root/path.name).exists():
                    shutil.copyfile(path,root/path.name)
        compile_data(root,data)
        shutil.copytree(root,TARGET,dirs_exist_ok=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--cache',type=Path)
    parser.add_argument('--year',action='append',help='Expand an existing year in the same edition, repeat as needed.')
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        cache=args.cache or Path(tmp)
        cache.mkdir(exist_ok=True)
        build(cache,args.year)
