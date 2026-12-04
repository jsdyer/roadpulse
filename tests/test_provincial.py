import sys
import unittest
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from provincial import collect,read_layer


def feature(key, line=False):
    return {'properties':{'ID':key,'RoadwayName':'HWY-1','EventType':'roadwork','LastUpdated':'2026-01-01','Description':'Work'},
            'geometry':{'type':'LineString','coordinates':[[-99,50],[-98,50]]} if line else {'type':'Point','coordinates':[-99,50]}}


class Provinces(unittest.TestCase):
    def test_same_id_is_one_manitoba_event_but_two_ontario_layers(self):
        def fetch(url,timeout):
            if 'returnCountOnly' in url:return {'count':1}
            return {'type':'FeatureCollection','features':[feature(7,'/2/query' in url)]}
        mb=collect('mb',fetch=fetch)['events']
        self.assertEqual(len(mb),1)
        self.assertEqual(mb[0]['geography']['type'],'LineString')
        self.assertEqual(mb[0]['raw']['point']['type'],'Point')
        self.assertEqual(mb[0]['created'],'')
        self.assertEqual(mb[0]['updated'],'2026-01-01')
        self.assertEqual({x['id'] for x in collect('on',fetch=fetch)['events']},{'on511/events/7','on511/projects/7'})

    def test_pagination_and_duplicate_or_incomplete_results(self):
        def fetch(url,timeout):
            if 'returnCountOnly' in url:return {'count':2}
            return {'type':'FeatureCollection','features':[feature(int(parse_qs(urlsplit(url).query)['resultOffset'][0])+1)]}
        self.assertEqual(set(read_layer('https://example.org',fetch,1,[])),{'1','2'})
        for batch in ([],[feature(1),feature(1)]):
            with self.assertRaises(ValueError):
                read_layer('https://example.org',lambda url,t:{'count':2} if 'returnCountOnly' in url else {'type':'FeatureCollection','features':batch},1,[])
