// An estimate is an extract from a description. Only compare single clock
// readings in supported formats. Preserve every source string for review.
const updateClock=/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const opening=/^(?:IS )?(?:(?:(?:MON|TUE|WED|THU|FRI|SAT|SUN) )?([A-Z]{3}) (\d{1,2})(?:, (\d{4}))? )?(?:AT )?(0?[1-9]|1[012])(?::([0-5]\d))? *(AM|PM)(?: *(PST|PDT|MST|MDT))?$/;
const months='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const offsets={PST:8,PDT:7,MST:7,MDT:6};

function reading(text,day,year){
  const match=opening.exec(text.trim().replace(/\s+/g,' ').toUpperCase());
  if(!match)return null;
  const [,month,date,explicit,h,m='0',period,zone]=match;
  const minutes=(Number(h)%12+(period==='PM'?12:0))*60+Number(m);
  // No date means we only compare clocks recorded on one update day.
  // Keep unzoned clocks separate. Never add an inferred date or zone to a label.
  const scope=(month?(explicit?'dated with year':'dated'):day)+(zone?' zoned':' local');
  let base=0;
  if(month){
    const i=months.indexOf(month);
    base=Date.UTC(Number(explicit||year),i,Number(date));
    if(i<0||new Date(base).getUTCDate()!==Number(date))return null;
  }
  const key=base/60000+minutes+(offsets[zone]||0)*60;
  return {key,scope};
}

// One road and file year per call. Count the largest uninterrupted set
// of distinct times per ID. A return to an earlier time isn't a new value.
export function estimateHistory(rows,year){
  const groups=new Map();
  for(const [day,id,,,,,,,,,pairs] of rows){
    if(!pairs?.length)continue;
    if(!groups.has(id))groups.set(id,[]);
    const entries=groups.get(id);
    for(const [time,text] of pairs)entries.push({day,time:time||'',text:text||''});
  }
  return [...groups].map(([id,entries])=>{
    entries.sort((a,b)=>a.day.localeCompare(b.day)||a.time.localeCompare(b.time));
    const seen=new Set();
    let revisions=0,scope,previous;
    const values=entries.map(e=>reading(e.text,e.day,year));
    const stamp=e=>e.day+' '+e.time.padEnd(8,':00');
    const collisions=new Set();
    for(let i=1;i<entries.length;i++){
      const a=entries[i-1],b=entries[i];
      if(stamp(a)===stamp(b)&&
         (values[i-1]?.key!==values[i]?.key||values[i-1]?.scope!==values[i]?.scope)){
        collisions.add(stamp(a));
      }
    }
    for(const [i,e] of entries.entries()){
      const next=Date.parse(year+'-'+e.day);
      const point=values[i];
      if(next-previous>86400000)e.break='Gap in dated estimates';
      else if(scope&&point&&scope!==point.scope)e.break='Different date or zone detail';
      previous=next;
      if(!updateClock.test(e.time))e.label='Update time missing or unclear';
      else if(collisions.has(stamp(e)))e.label='Conflicting update timestamp';
      else if(!point)e.label='Estimate missing or unclear';
      if(e.break||e.label){seen.clear();scope=null}
      if(e.label)continue;
      scope=point.scope;
      e.label=!seen.size?'First in series':seen.has(point.key)?'Seen before':'New estimate';
      seen.add(point.key);
      revisions=Math.max(revisions,seen.size-1);
    }
    return {id,entries,revisions};
  }).sort((a,b)=>a.entries[0].day.localeCompare(b.entries[0].day)||a.id.localeCompare(b.id));
}
