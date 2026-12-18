"""Reconcile same-month comparisons against the retained annual DriveBC files."""
from collections import Counter, defaultdict
from datetime import date
import gzip
import json
from pathlib import Path
import sys

KINDS = ('all','incident','work','conditions','closed','other')


def split_months(rows, coverage):
    days = defaultdict(set)
    ids = defaultdict(set)
    for day, ident, kind, _, closed, *_ in rows:
        if day not in coverage or kind not in KINDS or kind in ('closed','all'):
            raise ValueError('Source date or classification outside annual coverage')
        for name in ['all', kind] + (['closed'] if closed else []):
            key = day[:2], name
            days[key].add(day)
            ids[key].add(ident)
    months = {}
    for m, kind in sorted(days):
        d = days[m,kind]
        months.setdefault(m,{})[kind] = [len(d),len(ids[m,kind]),min(d)]
    return months


def compile_data(folder, catalogue):
    meta = json.loads((folder / 'index.json').read_text())
    if catalogue['metadata_modified'][:10] != meta['edition']:
        raise ValueError('Catalogue differs from retained archive')
    resources = {r['url']: r for r in catalogue['resources'] if r['format'].lower()=='csv'}
    if set(resources) != set(meta['sources'].values()):
        raise ValueError('Annual resource list changed')
    result = {}
    for year, url in sorted(meta['sources'].items()):
        resource = resources[url]
        if resource['id'] not in url or year not in resource['name']:
            raise ValueError('Unexpected file metadata')
        data = json.loads((folder / (year+'.json')).read_text())
        roads = dict(data['roads'])
        if 'routeCounts' in data:
            with gzip.open(folder/(year+'.bin'),'rt',encoding='utf-8') as source:
                routes = json.load(source)
            if routes.keys()!=data['routeCounts'].keys():
                raise ValueError('Route inventory mismatch')
            roads.update(routes)
        coverage = set(data['coverage'])
        for day in coverage:
            date.fromisoformat(year+'-'+day)
        summaries = {key:split_months(rows,coverage) for key,rows in roads.items() if rows}
        for key, counts in data.get('routeCounts',{}).items():
            for name, (n, _) in counts.items():
                if n != sum(item.get(name,[0])[0] for item in summaries[key].values()):
                    raise ValueError('Monthly and annual day totals disagree')
        result[year] = dict(id=resource['id'], created=resource['created'][:10],
                            modified=(resource.get('last_modified') or '')[:10],
                            coverage=Counter(d[:2] for d in sorted(coverage)), roads=summaries)
    content = json.dumps(dict(edition=meta['edition'],years=result),ensure_ascii=False,separators=(',',':'))+'\n'
    (folder/'months.json').write_text(content,encoding='utf-8')


if __name__=='__main__':
    compile_data(Path(__file__).resolve().parents[1]/'web/data/highways',json.loads(Path(sys.argv[1]).read_text())['result'])
