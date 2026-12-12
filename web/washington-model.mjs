export const crossings = [
  ['005', 'Peace Arch', 'Blaine · Surrey', 'I5'],
  ['543', 'Pacific Highway', 'Blaine · Surrey', 'SR543'],
  ['539', 'Lynden', 'Aldergrove', 'SR539'],
  ['009', 'Sumas', 'Abbotsford', 'SR9']
];
export const lanes = {'':'General purpose', Nexus:'NEXUS', Trucks:'Trucks', TrucksFast:'FAST trucks'};

export function highway(value) {
  const n=Number(value);
  if (!Number.isInteger(n)||n<1) return String(value||'');
  if ([5,82,90,182,205,405,705].includes(n)) return 'I-'+n;
  if ([2,12,97,101,195,395,730].includes(n)) return 'US '+n;
  return 'SR '+n;
}

export function laneReadings(doc) {
  const result = new Map();
  if (doc?.exceededTransferLimit || !Array.isArray(doc?.features)) throw Error();
  for (const {attributes:row} of doc.features) {
    const id=crossings.find(([code])=>code===row?.StateRouteID)?.[3];
    const desc=row?.BorderCrossingDescription||'';
    const status=row?.WaitTimeText, time=row?.BorderReadingTime;
    const kind=/FAST/i.test(desc)?'TrucksFast':/truck/i.test(desc)?'Trucks':/nexus/i.test(desc)?'Nexus':/general purpose/i.test(desc)?'':null;
    if (!id || kind===null || !Number.isSafeInteger(time) || time<1200000000000 || time>4200000000000 ||
        typeof status!=='string' || !status.trim() || status.length>80) continue;
    if (result.has(id+kind)) throw Error();
    result.set(id+kind,{status,time});
  }
  if (!result.size) throw Error();
  return result;
}

export function compareRoutes(archive,sample,search,order) {
  const tokens=search.toLowerCase().trim().split(/\s+/);
  const result=[];
  for (const [id,[time,current,average]] of Object.entries(sample.times)) {
    const [name,description,km,road]=archive.routes[id];
    const words=[id,name,description,road,highway(road)].join(' ').toLowerCase();
    if (!tokens.every(t=>words.includes(t))) continue;
    const delta=Number.isFinite(current)&&Number.isFinite(average)?current-average:null;
    result.push({id,name,description,km,road,time,current,average,delta});
  }
  return result.sort((a,b)=>{
    if (order==='name') return a.name.localeCompare(b.name);
    const key=order==='longest'?'current':'delta';
    if (a[key]===null||b[key]===null) return Number(a[key]===null)-Number(b[key]===null);
    return (order==='fastest'?1:-1)*(a[key]-b[key])||a.name.localeCompare(b.name);
  });
}

export function workRecords(doc) {
  const stamp=Date.parse(doc?.road_event_feed_info?.update_date);
  if (!Number.isFinite(stamp)||doc?.type!=='FeatureCollection'||!Array.isArray(doc.features)) throw Error();
  const records=[];
  for (const feature of doc.features) {
    const props=feature?.properties, info=props?.core_details;
    const geometry=feature?.geometry, coords=geometry?.coordinates;
    if (!Array.isArray(info?.road_names) || !info.road_names.length ||
        geometry?.type!=='LineString' || !Array.isArray(coords)||!coords.length ||
        !coords.every(c=>Array.isArray(c)&&Number.isFinite(c[0])&&Number.isFinite(c[1])&&
          c[0]>=-125.5&&c[0]<=-116&&c[1]>=45&&c[1]<=49.1)) continue;
    const road=String(info.road_names[0]), direction=String(info.direction||'unspecified');
    const text=String(info.description||'Work zone '+feature.id);
    const marker=Number.isFinite(props.beginning_milepost)&&Number.isFinite(props.ending_milepost)?
      'Mileposts '+props.beginning_milepost+'–'+props.ending_milepost:'ID '+feature.id;
    records.push({id:String(feature.id),road,direction,text,marker,status:String(props.event_status||'unknown'),
      start:Date.parse(props.start_date),end:Date.parse(props.end_date),
      line:coords.map(([lon,lat])=>[lat,lon]),
      words:[text,feature.id,marker,highway(road),...info.road_names,direction].join(' ').toLowerCase()});
  }
  if (!records.length) throw Error();
  return {stamp,records:records.sort((a,b)=>a.status.localeCompare(b.status)||a.start-b.start)};
}

export function filterWork(records,{query='',road='',direction='',status='',date=''}) {
  const tokens=query.toLowerCase().trim().split(/\s+/);
  const days=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'});
  return records.filter(r=>(!road||r.road===road)&&(!direction||r.direction===direction)&&
    (!status||r.status===status)&&tokens.every(t=>r.words.includes(t))&&
    (!date||(Number.isFinite(r.start)&&Number.isFinite(r.end)&&days.format(r.start)<=date&&days.format(r.end)>=date)));
}
