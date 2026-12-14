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
