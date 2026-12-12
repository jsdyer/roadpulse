import unittest
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import washington as wa

class WashingtonTests(unittest.TestCase):
    def test_times(self):
        self.assertEqual(wa.observed('/Date(1797057300000-0800)/'),1797057300)
        self.assertIsNone(wa.observed('Unknown'))
        self.assertEqual(wa.minutes(0),0)
        for value in [-1,None,'15',False,1_000_000]:
            self.assertIsNone(wa.minutes(value))

    def test_no_credentialed_urls(self):
        with TemporaryDirectory() as temp:
            path=Path(temp)/'sample.json'
            for data in [{'test':'sample-credential'},{'test':'?AccessCode=unexpected'}]:
                with self.assertRaises(wa.Invalid):
                    wa.publish(path,data,'sample-credential')
            self.assertFalse(path.exists())

    def test_history_and_extra_route(self):
        stamp='/Date(1797057300000-0800)/'
        lanes=[dict(CrossingName='lane'+str(i),Time=stamp,WaitTime=i) for i in range(6)]
        trips=[dict(TravelTimeID=i, Name='Route '+str(i),CurrentTime=i,AverageTime=i+5,TimeUpdated=stamp) for i in range(22)]
        saved=wa.capture(lanes,trips,'2026-12-01',{})
        trips.append(dict(trips[0],TravelTimeID=99))
        updated=wa.capture(lanes,trips,'2026-12-02',saved)
        self.assertNotIn('99',updated['samples'][1]['times'])
        self.assertEqual(updated['samples'][0]['times']['99'][1],0)
        with self.assertRaises(wa.Invalid):wa.capture(lanes,trips+trips,'2026-12-03',updated)
        with self.assertRaises(wa.Invalid):wa.capture(lanes,[],'2026-12-03',updated)
