"""Build small per-year summaries from the same daily receipts as the calendar."""
from collections import defaultdict
import json
from pathlib import Path


def summarize(rows):
    days = defaultdict(set)
    ids = defaultdict(set)
    for day, ident, kind, _, closed, *_ in rows:
        filters = ['all', kind]
        if closed:
            filters.append('closed')
        for key in filters:
            days[key].add(day)
            ids[key].add(ident)
    return {key: [len(days[key]), len(ids[key])]
            for key in ('all', 'incident', 'work', 'conditions', 'closed', 'other')}


def build_index(root: Path):
    meta = json.loads((root / 'index.json').read_text())
    years = {}
    for year in sorted(meta['sources']):
        data = json.loads((root / (year + '.json')).read_text())
        counts = {road: summarize(rows) for road, rows in data['roads'].items() if rows}
        expanded = 'routeCounts' in data
        if expanded != (root / (year + '.bin')).is_file():
            raise ValueError(f'Incomplete road archive for {year}')
        counts.update(data.get('routeCounts', {}))
        years[year] = {'coverage': len(data['coverage']), 'expanded': expanded, 'counts': counts}
    (root / 'comparison.json').write_text(
        json.dumps({'years': years}, separators=(',', ':')) + '\n')
