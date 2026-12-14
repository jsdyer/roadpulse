import {byDay,monthsFor,cameraUrl} from './highway-model.mjs';
const el=id=>document.getElementById('hh-'+id);
const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
const names=['January','February','March','April','May','June','July','August','September','October','November','December'];
const labels={incident:'Incident',work:'Planned work',conditions:'Road or weather',other:'Other'};
const cache=new Map();
let token=0,meta;
async function read(key){
  if(!cache.has(key)){
    const r=await fetch(new URL('./data/highways/'+key+'.json',import.meta.url));
    if(!r.ok)throw Error();
    cache.set(key,await r.json());
  }
  return cache.get(key);
}
function setValue(id,v,fall){
  const select=el(id);
  select.value=v;
  if(!select.value)select.value=fall;
}
function go(changes){
  const url=new URL(location.href);
  for(const [k,v] of Object.entries(changes))v?url.searchParams.set(k,v):url.searchParams.delete(k);
  history.replaceState(null,'',url);
  show();
}
for(const id of ['year','kind','road'])el(id).onchange=()=>go({[id]:el(id).value,day:null});
export async function show(){
  const turn=++token;
  const params=new URLSearchParams(location.search);
  const focus=document.activeElement.closest('#hh-compare,#hh-months,#hh-days')?.id;
  try{
    if(!meta){
      meta=await read('index');
      const years=Object.keys(meta.sources).sort().reverse();
      el('year').replaceChildren(...years.map(y=>new Option(y,y)));
      el('road').replaceChildren(...Object.keys(meta.segments).map(r=>new Option('Hwy '+r+' · '+meta.segments[r].label,r)));
    }
    setValue('road',params.get('road'),'5');
    setValue('kind',params.get('kind'),'incident');
    setValue('year',params.get('year'),el('year').options[0].value);
    const year=el('year').value,road=el('road').value,kind=el('kind').value;
    if(!cache.has(year)){el('data').hidden=true;el('status').textContent='Loading '+year+'…'}
    const edition=await read(year);
    if(turn!==token)return;
    const days=byDay(edition.roads[road],kind),coverage=new Set(edition.coverage);
    const months=monthsFor(year,days,coverage);
    const day=params.get('day');
    const chosen=months.some(m=>m.dates.includes(day))?day:days.keys().next().value||edition.coverage[0];
    const m=Number(chosen.slice(0,2))-1;
    const selected=days.get(chosen)||[];
    const site=meta.segments[road];
    el('status').textContent=year+' · '+el('kind').selectedOptions[0].text+' · '+coverage.size+' calendar dates with provincial records';
    el('compare').replaceChildren();
    for(const r of ['5','1']){
      const b=make('button','Hwy '+r+' · '+meta.segments[r].label);
      b.append(make('strong',byDay(edition.roads[r],kind).size+' days'));
      b.setAttribute('aria-pressed',String(r===road));b.onclick=()=>go({road:r,day:null});
      el('compare').append(b);
    }
    el('title').textContent='Highway '+road+' · '+year;
    el('months').replaceChildren();
    months.forEach((month,i)=>{
      const b=make('button',names[i].slice(0,3));
      b.setAttribute('aria-pressed',String(i===m));
      b.setAttribute('aria-label',names[i]+', '+month.matches.length+' matching days, '+month.observed+' dates with provincial data');
      b.append(make('strong',month.observed?month.matches.length:'–'),make('i',''));
      b.lastChild.style.width=(100*month.matches.length/month.dates.length)+'%';
      b.onclick=()=>go({day:month.matches[0]||month.dates.find(d=>coverage.has(d))||month.dates[0]});
      el('months').append(b);
    });
    el('subtitle').textContent=names[m]+' '+year+' · '+months[m].matches.length+' matching days';
    el('days').replaceChildren(...['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(t=>make('span',t)));
    months[m].dates.forEach((d,i)=>{
      const count=days.get(d)?.length||0;
      const b=make('button',coverage.has(d)?i+1:'–');
      if(i===0)b.style.gridColumnStart=(new Date(Date.UTC(year,m,1)).getUTCDay()+6)%7+1;
      b.classList.toggle('hit',count>0);b.setAttribute('aria-pressed',String(d===chosen));
      b.setAttribute('aria-label',year+'-'+d+', '+(coverage.has(d)?count+' matching reports':'no provincial records'));
      b.onclick=()=>go({day:d});el('days').append(b);
    });
    el('day-title').textContent=year+'-'+chosen+' · '+selected.length+' matching update'+(selected.length===1?'':'s');
    const records=el('records');records.replaceChildren();
    if(!selected.length)records.append(make('p',coverage.has(chosen)?'No matching updates in this file. Try another filter or day.':'No provincial records on this date in the annual file.'));
    for(const [,id,type,headline,closed,idx] of selected){
      const item=make('div','');
      const place=site.sites[idx][0];
      const camera=make('a','See today’s camera · '+place+' →');camera.href=cameraUrl(road,place);
      item.append(make('strong',headline||labels[type]),make('p',labels[type]+(closed?' · Closure mentioned':'')+' · ID '+id),camera);
      records.append(item);
    }
    const selectedUrl=new URL(location.href);
    selectedUrl.search=new URLSearchParams({view:'history',year,road,kind,day:chosen});
    el('link').href=selectedUrl;
    el('recent').href='?highway='+road+'#explorer';
    const src=make('a','DriveBC '+year+' CSV ↗');src.href=meta.sources[year];
    const [s,n,w,e]=site.bounds;
    el('source').replaceChildren(src,' · Catalogue revised '+meta.edition+'. Find the ID and date in '+(+year<2018?'id and localupdatetime':'ID and UPDATED')+'. Start points within '+s+'–'+n+'° N and '+(-e)+'–'+(-w)+'° W. Large source download.');
    el('data').hidden=false;
    if(focus)document.querySelector('#'+focus+' [aria-pressed=true]')?.focus({preventScroll:true});
  }catch{
    if(turn===token){el('data').hidden=true;el('status').textContent='This archive could not be opened. Choose another year or reload.'}
  }
}
