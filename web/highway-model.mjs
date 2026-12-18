export function byDay(rows,kind) {
  const days=new Map();
  for(const row of rows){
    if(kind!=='all' && !(kind==='closed'?row[4]:row[2]===kind))continue;
    if(!days.has(row[0]))days.set(row[0],[]);
    days.get(row[0]).push(row);
  }
  return days;
}
export function coverageGap(provincial,road){
  return !provincial?'No provincial records':!road?'No reports for this road':'';
}
export function monthsFor(year,days,coverage,roadDays){
  return Array.from({length:12},(_,m)=>{
    const dates=Array.from({length:new Date(Date.UTC(year,m+1,0)).getUTCDate()},(_,d)=>
      String(m+1).padStart(2,'0')+'-'+String(d+1).padStart(2,'0'));
    const observed=dates.filter(d=>coverage.has(d)).length;
    const firstReport=dates.find(d=>roadDays.has(d));
    return {dates,observed,firstReport,gap:coverageGap(observed,firstReport),matches:dates.filter(d=>days.has(d))};
  });
}
export function cameraUrl(road,site){
  return 'https://coolcode.ca/highwayframe/#'+new URLSearchParams({area:'bc',q:road+' '+site});
}

// Each receipt groups one road, local update date and publisher ID. The same
// ID can change category or appear on more than one date or road.
export function summary(rows,kind){
  const days=byDay(rows,kind);
  const ids=new Set();
  let revisions=0;
  for(const receipts of days.values())for(const row of receipts){
    ids.add(row[1]);
    revisions+=row[6]??0;
  }
  return {days,ids:ids.size,revisions};
}

export function timeline(rows,id){
  return rows.filter(row=>row[1]===id).sort(([a],[b])=>a.localeCompare(b));
}

export function matchingYears(index,road,kind){
  return Object.keys(index.years).sort().map(year=>{
    const info=index.years[year];
    const counts=info.counts[road]?.[kind];
    const status=counts?'recorded':road.startsWith('route:')&&!info.expanded?'corridors only':'no matching road label';
    return {year,coverage:info.coverage,days:counts?.[0]??null,ids:counts?.[1]??null,status};
  });
}

export function annualCsv(years,road,kind,meta){
  const header=['year','area','filter','coverage','provincial_dates','matching_dates','distinct_ids','catalogue_edition','view','source_csv'];
  const rows=years.map(({year,coverage,days,ids,status})=>{
    const query=new URLSearchParams({view:'history',year,road,kind});
    const place=road.startsWith('route:')?road.slice(6):meta.segments[road].label;
    return [year,place,kind,status,coverage,days,ids,meta.edition,'https://coolcode.ca/roadpulse/?'+query,meta.sources[year]];
  });
  return csvRows([header,...rows]);
}
function csvRows(table){
  function cell(value){
    const s=String(value??'');
    const safe=/^\s*[=+@-]/.test(s)||/^[\r\n\t]/.test(s)?"'"+s:s;
    return '"'+safe.replaceAll('"','""')+'"';
  }
  return table.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}

export function findReports(rows,query,sites=[]){
  const matches=new Map();
  const key=query.trim().toLowerCase();
  if(!key)return [];
  for(const row of rows){
    const [,id,,headline,,site]=row;
    if([id,headline,sites[site]?.[0],row[9]].some(v=>v?.toLowerCase().includes(key))
       && !matches.has(id)) matches.set(id,row);
  }
  return Array.from(matches.values());
}

// Restrict comparisons to the same month. An absent road is not a measured zero.
export function seasonalRows(data,meta,road,kind,month) {
  if(data.edition!==meta.edition || !/^(0[1-9]|1[0-2])$/.test(month) ||
      Object.keys(data.years).length!==Object.keys(meta.sources).length) throw Error('Archive edition mismatch');
  return Object.keys(meta.sources).sort().map(year=>{
    const source=data.years[year],url=meta.sources[year];
    if(!source?.id || !url.includes('/'+source.id+'/'))throw Error('Resource mismatch');
    const coverage=source.coverage[month]||0;
    const roadDates=source.roads[road]?.[month];
    const [days,ids,first]=roadDates ? roadDates[kind]||[0,0,null] : [null,null,null];
    const status=coverageGap(coverage,roadDates)||'Recorded';
    const view=first?'https://coolcode.ca/roadpulse/?'+new URLSearchParams({view:'history',year,road,kind,day:first})+'#hh-calendar':'';
    return {year,month,coverage,status,days,ids,view,url,first,resource:source.id,
      roadDays:roadDates?.all[0]??null,created:source.created,modified:source.modified};
  });
}
export function seasonalCsv(rows,road,kind,meta){
  const place=road.startsWith('route:')?road.slice(6):meta.segments[road].label;
  const fields=['year','month','area','filter','coverage','provincial_dates','road_dates','matching_dates',
    'distinct_ids','view_first_match','source_csv','resource_id','resource_created','resource_modified','catalogue_edition'];
  const table=rows.map(r=>[r.year,r.month,place,kind,r.status,r.coverage,r.roadDays,r.days,r.ids,r.view,r.url,
    r.resource,r.created,r.modified,meta.edition]);
  return csvRows([fields,...table]);
}
