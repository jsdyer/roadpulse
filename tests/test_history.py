import unittest,sys,io
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from highway_history import reduce_csv
class TestHistory(unittest.TestCase):
 def test_revisions(self):
  rows="""route,head_latitude,head_longitude,id,localupdatetime,type,cause,trafficpattern,advisorymessage
Highway 5 Both directions,49.6,-121.09,7,01/01/2010 09:00:00,Incident,Debris,Closed,
Highway 5 Both directions,49.6,-121.09,7,01/01/2010 10:00:00,Incident,Cleared,,
Highway 5A,49.6,-121.09,8,01/01/2010 09:00:00,Incident,Debris,,
Highway 1,49.7,-121.45,1,01/01/2010 10:00:00,Road Condition,Ice,,
"""
  self.assertEqual(reduce_csv(io.StringIO(rows),2010)['roads']['5'],[['01-01','7','incident','Cleared',True,4]])
