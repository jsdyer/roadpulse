import gzip
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from highway_history import reduce_csv, write_year, fetch_annual, SOURCE
from urllib.error import HTTPError
from archive_index import summarize


HEADER = "route,head_latitude,head_longitude,id,localupdatetime,type,cause,trafficpattern,advisorymessage"
ROWS = [
    'Highway 5 Both directions,49.6,-121.09,7,01/01/2010 09:00:00,Incident,Debris,Closed,',
    'Highway 5 Both directions,49.6,-121.09,7,01/01/2010 10:00:00,Incident,Cleared,,',
    'Highway 5A,49.6,-121.09,8,01/01/2010 09:00:00,Incident,Debris,,',
    'Highway 1,49.7,-121.45,1,01/01/2010 10:00:00,Road Condition,Ice,,',
]


def reduce(rows):
    return reduce_csv(io.StringIO('\n'.join([HEADER, *rows])), 2010)


class TestHistory(unittest.TestCase):
    def test_same_month_receipts_and_annual_reconciliation(self):
        from monthly_history import split_months
        rows = [['01-02','1','incident','Ice',True],['01-02','2','incident','Other',True],
                ['01-04','2','work','Work',False],['02-15','1','incident','Ice',True]]
        coverage = {r[0] for r in rows}
        out = split_months(rows, coverage)
        self.assertEqual(out, split_months(reversed(rows),coverage))
        self.assertEqual(out['01']['all'],[2,2,'01-02'])
        self.assertEqual(out['01']['closed'],[1,2,'01-02'])
        self.assertEqual(out['02']['closed'],[1,1,'02-15'])
        with self.assertRaises(ValueError):
            split_months(rows, {'01-02'})
        folder = ROOT / 'web/data/highways'
        monthly = json.loads((folder/'months.json').read_text())
        index = json.loads((folder/'index.json').read_text())
        self.assertEqual(monthly['edition'],index['edition'])
        self.assertEqual(monthly['years'].keys(),index['sources'].keys())
        for year, item in monthly['years'].items():
            self.assertIn(item['id'],index['sources'][year])
            annual=json.loads((folder/(year+'.json')).read_text())
            self.assertEqual(sum(item['coverage'].values()),len(annual['coverage']))
            for name, road in item['roads'].items():
                totals=annual['routeCounts'][name] if name.startswith('route:') else summarize(annual['roads'][name])
                for kind, (days,ids) in totals.items():
                    self.assertEqual(days, sum(m.get(kind,[0])[0] for m in road.values()))
                    self.assertLessEqual(ids,sum(m.get(kind,[0,0])[1] for m in road.values()))

    def test_revisions(self):
        result = reduce(ROWS)
        self.assertEqual(result['roads']['5'], [
            ['01-01','7','incident','Cleared',True,4,2,'09:00:00','10:00:00','']])
        self.assertEqual(set(result['routes']), {'route:Highway 1','route:Highway 5','route:Highway 5A'})
        self.assertEqual(result, reduce(reversed(ROWS)))

    def test_mixed_legacy_clock_width_keeps_last_revision(self):
        result = reduce([ROWS[0].replace('09:00:00','9:58'), *ROWS[1:]])
        self.assertEqual(result['roads']['5'][0][3], 'Cleared')
        self.assertEqual(result['roads']['5'][0][7:9], ['09:58','10:00:00'])

    def test_unknowns_and_ties(self):
        rows = ROWS + [
            ROWS[1].replace('Cleared','Earlier'),
            ROWS[0].replace('2010','2009'),
            ROWS[2].replace(',8,',',,'),
            ROWS[3].replace('Highway 1',''),
            ROWS[0].replace('49.6',''),
            'bad,width',
        ]
        result = reduce(rows)
        self.assertEqual(result, reduce(reversed(rows)))
        self.assertEqual(result['audit'],dict(rows=10,wrongWidth=1,outsideYear=1,
                         missingID=1,missingRoad=1,missingCoordinates=1))
        self.assertEqual(result['routes']['route:Highway 5'][0][6],4)
        self.assertEqual(result['roads']['5'][0][6],3)

    def test_missing_corridor_rejected(self):
        with self.assertRaises(ValueError):
            reduce(ROWS[:3])

    def test_short_download_does_not_enter_cache(self):
        resource = {'url':'https://catalogue.data.gov.bc.ca/sample','size':100}
        sample = io.BytesIO(b'wrong')
        sample.headers = {'Content-Length': '5'}
        sample.status = 200
        with tempfile.TemporaryDirectory() as folder, patch('highway_history.urlopen', return_value=sample):
            fn = Path(folder)/'2020.csv'
            with self.assertRaisesRegex(ValueError,'Incomplete file'):
                fetch_annual(resource,fn)
            self.assertFalse(fn.exists())
            self.assertFalse(fn.with_suffix('.tmp').exists())

    def test_retry_same_bc_resource_with_dataset_slug_after_server_error(self):
        path = 'https://catalogue.data.gov.bc.ca/dataset/'
        tail = '/resource/annual-file/download/2010.csv'
        url = path + SOURCE.split('=')[-1] + tail
        payload = io.BytesIO(b'archive')
        payload.status = 200
        payload.headers = {'Content-Length': '7'}
        with tempfile.TemporaryDirectory() as folder, patch('highway_history.urlopen',
                side_effect=[HTTPError(url,500,'Server error',{},None),payload]) as download:
            fn = Path(folder)/'2010.csv'
            fetch_annual({'url':url},fn,'historical-drivebc-events')
            self.assertEqual(fn.read_bytes(),b'archive')
            self.assertEqual([c.args[0] for c in download.call_args_list],
                             [url,path+'historical-drivebc-events'+tail])
        with tempfile.TemporaryDirectory() as folder, patch('highway_history.urlopen',
                side_effect=HTTPError(url,403,'Forbidden',{},None)) as download:
            with self.assertRaises(HTTPError):
                fetch_annual({'url':url},Path(folder)/'2010.csv','historical-drivebc-events')
            self.assertEqual(download.call_count,1)

    def test_published_summaries_match_compressed_calendar_rows(self):
        data = ROOT / 'web/data/highways'
        catalogue = json.loads((data / 'index.json').read_text())
        self.assertEqual(set(catalogue['sources']), {p.stem for p in data.glob('20??.bin')})
        for path in sorted(data.glob('20??.bin')):
            with self.subTest(year=path.stem):
                year = json.loads(path.with_suffix('.json').read_text())
                with gzip.open(path) as file:
                    routes = json.load(file)
                self.assertEqual(year['routeCounts'], {k:summarize(v) for k,v in routes.items()})
                audit = year['audit']
                self.assertEqual(audit['rows']-audit['wrongWidth']-audit['outsideYear']-audit['missingID'],
                                 sum(row[6] for rows in routes.values() for row in rows))

    def test_modern_estimates_stay_separate_from_reopening(self):
        text = """ID,UPDATED,HEADLINE,DESCRIPTION,EVENT_TYPE,AREA_NAME,HEAD_LATITUDE,HEAD_LONGITUDE,ROAD_NAME,ROAD_STATE
drivebc.ca/A,2025-05-01 10:40:00,Cleared,,INCIDENT,East,49.6,-121.09,Highway 5,
drivebc.ca/A,2025-05-01 10:00:00,Slide,Road closed. Estimated time of re-opening at 2pm.,INCIDENT,East,49.6,-121.09,Highway 5,
drivebc.ca/B,2025-05-01 10:05:00,Ice,,ROAD_CONDITION,West,49.7,-121.45,Highway 1,
"""
        data = reduce_csv(io.StringIO(text), 2025)
        row = data['roads']['5'][0]
        self.assertEqual(row[1:5], ['A','incident','Cleared',True])
        self.assertEqual(row[9:], ['East',[('10:00:00','at 2pm')]])
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(ValueError, 'Incomplete date'):
                write_year(Path(folder),'2025',data)
            data['coverage'] = list(range(365))
            write_year(Path(folder),'2025',data)
            self.assertEqual(data['routeCounts']['route:Highway 5']['closed'], [1,1])
