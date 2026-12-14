"""Reduce annual DriveBC CSV editions to dated update receipts for two corridors."""
import argparse
import csv
from datetime import date
import json
import math
from pathlib import Path
import re
import shutil
import tempfile
from urllib.request import urlopen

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

def reduce_csv(file, year):
    reader = csv.reader(file)
    cols = next(reader)
    old = 'localupdatetime' in cols
    keys = (['route','head_latitude','head_longitude','id','localupdatetime','type','cause','trafficpattern','advisorymessage']
            if old else ['ROAD_NAME','HEAD_LATITUDE','HEAD_LONGITUDE','ID','UPDATED','EVENT_TYPE','HEADLINE','ROAD_STATE','DESCRIPTION'])
    road,lat,lon,ident,stamp,kind,title,state,desc = (cols.index(k) for k in keys)
    out = {k:{} for k in SEGMENTS}
    dated = set()
    for row in reader:
        if len(row) != len(cols): continue
        ts = row[stamp].strip()
        if old: ts = ts[6:10]+'-'+ts[:2]+'-'+ts[3:5]+ts[10:]
        if not ts.startswith(str(year)+'-'): continue
        day=ts[:10]
        dated.add(day)
        match=ROAD.match(row[road].strip())
        if not match or not row[ident].strip(): continue
        number=match[1]
        try: y,x=float(row[lat]),float(row[lon])
        except ValueError: continue
        info=SEGMENTS[number]
        s,n,w,e=info['bounds']
        if not (s<=y<=n and w<=x<=e): continue
        date.fromisoformat(day)
        site=min(range(len(info['sites'])),key=lambda i: (info['sites'][i][1]-y)**2+((info['sites'][i][2]-x)*math.cos(math.radians(y)))**2)
        key=(day,row[ident].removeprefix('drivebc.ca/'))
        closed=row[state].upper()=='CLOSED' or bool(CLOSED.search(row[desc]))
        old_record=out[number].get(key)
        if old_record:
            if ts<old_record[0]:
                old_record[3] |= closed
                continue
            closed |= old_record[3]
        out[number][key]=[ts,TYPES.get(row[kind],'other'),row[title][:120],closed,site]
    if not dated or not all(out.values()): raise ValueError(f'No corridor data for {year}')
    return {'coverage':sorted(d[5:] for d in dated),
            'roads':{k:[[d[5:],i,*v[1:]] for (d,i),v in sorted(rows.items())] for k,rows in out.items()}}

def save(path, data):
    path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')

def build(cache):
    catalog=cache/'cat.json'
    if not catalog.exists():
        with urlopen(SOURCE,timeout=60) as source: catalog.write_bytes(source.read())
    data=json.loads(catalog.read_text())['result']
    info={'edition':data['metadata_modified'][:10], 'segments':SEGMENTS, 'sources':{}}
    with tempfile.TemporaryDirectory() as temp:
        root=Path(temp)
        for r in data['resources']:
            if r['format'].lower()!='csv': continue
            year=re.search(r'20\d\d',r['name'])[0]
            if not r['url'].startswith('https://catalogue.data.gov.bc.ca/'): raise ValueError('Review archive URL')
            fn=cache/(year+'.csv')
            if not fn.exists():
                with urlopen(r['url'],timeout=180) as src, fn.with_suffix('.tmp').open('wb') as f:
                    shutil.copyfileobj(src,f)
                fn.with_suffix('.tmp').replace(fn)
            if r.get('size') and int(r['size'])!=fn.stat().st_size: raise ValueError(f'Incomplete file for {year}')
            with fn.open(encoding='utf-8-sig',errors='replace',newline='') as f:
                result=reduce_csv(f,year)
            print(year,len(result['coverage']),[len(v) for v in result['roads'].values()],flush=True)
            save(root/(year+'.json'),result)
            info['sources'][year]=r['url']
        if not set(map(str,range(2006,2026)))<=info['sources'].keys(): raise ValueError('Incomplete catalogue')
        save(root/'index.json',info)
        shutil.copytree(root,TARGET,dirs_exist_ok=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--cache',type=Path)
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        cache=args.cache or Path(tmp)
        cache.mkdir(exist_ok=True)
        build(cache)
