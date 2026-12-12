import test from 'node:test';
import assert from 'node:assert/strict';
import {laneReadings,compareRoutes,workRecords,filterWork} from '../web/washington-model.mjs';

test('distinguish closed, unavailable and short queues by lane and direction',()=>{
  const rows=['General Purpose','NEXUS','Trucks','Trucks FAST'].map((type,i)=>({attributes:{
    BorderCrossingDescription:'SR 543 '+type,StateRouteID:'543',
    BorderReadingTime:1797057300000,WaitTimeText:['Less Than 5 Min','Out of Order','Closed','12 min'][i]}}));
  const map=laneReadings({features:rows});
  assert.equal(map.get('SR543Nexus').status,'Out of Order');
  assert.equal(map.get('SR543Trucks').status,'Closed');
  assert.equal(map.get('SR543TrucksFast').status,'12 min');
  assert.throws(()=>laneReadings({features:rows,exceededTransferLimit:true}));
  assert.throws(()=>laneReadings({features:rows.concat(rows)}));
});

test('use route-specific averages and put missing readings last',()=>{
  const data={routes:{1:['Tacoma','North',10,'005'],2:['Seattle','South',6,'005'],3:['Bellingham','North',12,'005']}};
  const sample={times:{1:[1,30,20],2:[1,null,38],3:[1,39,43]}};
  assert.deepEqual(compareRoutes(data,sample,'I-5','slowest').map(x=>x.delta),[10,-4,null]);
  assert.deepEqual(compareRoutes(data,sample,'','fastest').map(x=>x.delta),[-4,10,null]);
  assert.equal(compareRoutes(data,sample,'tacoma NORTH','longest').length,1);
  assert.equal(compareRoutes(data,sample,'bridge','longest').length,0);
});

test('filter work by Pacific date, direction, project and road. Invalid geometry is excluded',()=>{
  const project={id:'1',properties:{core_details:{road_names:['005'],direction:'southbound',description:'Bridge repair'},
    beginning_milepost:23,ending_milepost:25,event_status:'active',start_date:'2026-06-04T03:00:00Z',end_date:'2026-06-04T04:30:00Z'},
    geometry:{type:'LineString',coordinates:[[-122,48],[-122,47]]}};
  const {records}=workRecords({type:'FeatureCollection',road_event_feed_info:{update_date:'2026-06-03'},features:[project,{...project,geometry:null}]});
  assert.equal(records.length,1);
  assert.deepEqual(records[0].line[0],[48,-122]);
  assert.equal(filterWork(records,{query:'I-5 bridge',status:'active',direction:'southbound',date:'2026-06-03'}).length,1);
  for(const q of [{road:'405'},{direction:'northbound'},{date:'2026-06-04'}])assert.equal(filterWork(records,q).length,0);
});
