export function byDay(rows,kind) {
  const days=new Map();
  for(const row of rows){
    if(kind!=='all' && !(kind==='closed'?row[4]:row[2]===kind))continue;
    if(!days.has(row[0]))days.set(row[0],[]);
    days.get(row[0]).push(row);
  }
  return days;
}
export function monthsFor(year,days,coverage){
  return Array.from({length:12},(_,m)=>{
    const dates=Array.from({length:new Date(Date.UTC(year,m+1,0)).getUTCDate()},(_,d)=>
      String(m+1).padStart(2,'0')+'-'+String(d+1).padStart(2,'0'));
    return {dates,observed:dates.filter(d=>coverage.has(d)).length,matches:dates.filter(d=>days.has(d))};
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
  function cell(value){
    const s=String(value??'');
    const safe=/^\s*[=+@-]/.test(s)||/^[\r\n\t]/.test(s)?"'"+s:s;
    return '"'+safe.replaceAll('"','""')+'"';
  }
  return [header,...rows].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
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
