import {estimateHistory} from './estimates.mjs';
import {monthsFor,coverageGap,cameraUrl,matchingYears,summary,timeline,findReports,annualCsv,seasonalRows,seasonalCsv} from './highway-model.mjs';
const el=id=>document.getElementById('hh-'+id);
const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
const names=['January','February','March','April','May','June','July','August','September','October','November','December'];
const labels={incident:'Incident',work:'Planned work',conditions:'Road or weather',other:'Other'};
const cache=new Map();
let token=0,meta,roadsByYear;
async function routeRows(year,road){
  if(roadsByYear?.year!==year){
    const r=await fetch(new URL('./data/highways/'+year+'.bin',import.meta.url));
    if(!r.ok)throw Error();
    const stream=r.body.pipeThrough(new DecompressionStream('gzip'));
    roadsByYear={year,roads:await new Response(stream).json()};
  }
  return roadsByYear.roads[road];
}
function choices(index){
  const options=make('optgroup','');
  options.label='Province-wide road labels';
  const names=new Set(Object.values(index.years).flatMap(y=>Object.keys(y.counts)).filter(k=>k.startsWith('route:')));
  for(const key of [...names].sort((a,b)=>a.localeCompare(b,'en',{numeric:true})))
    options.append(new Option(key.slice(6),key));
  const corridors=make('optgroup','');
  corridors.label='Camera corridors';
  for(const [r,info] of Object.entries(meta.segments))
    corridors.append(new Option('Hwy '+r+' · '+info.label,r));
  el('road').replaceChildren(corridors,options);
}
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
  url.searchParams.delete('report');
  if(changes.road||changes.year)url.searchParams.delete('estimate');
  url.hash='';
  for(const [k,v] of Object.entries(changes))v?url.searchParams.set(k,v):url.searchParams.delete(k);
  history.replaceState(null,'',url);
  show();
}
for(const id of ['year','kind','road'])el(id).onchange=()=>go({[id]:el(id).value,day:null});
function renderYears(index,road,kind,year){
  const years=matchingYears(index,road,kind);
  const download=el('export');
  if(download.href.startsWith('blob:'))URL.revokeObjectURL(download.href);
  download.href=URL.createObjectURL(new Blob([annualCsv(years,road,kind,meta)],{type:'text/csv;charset=utf-8'}));
  download.download='drivebc-'+kind+'-'+years[0].year+'-'+years.at(-1).year+'.csv';
  const measured=years.filter(item=>item.days!==null).length;
  el('export-note').textContent=measured+' of '+years.length+' years include this '+(road.startsWith('route:')?'road label':'corridor')+
    '. The file includes matching dates, distinct ID counts and source links.'+
    (measured<years.length?' Blank counts indicate missing coverage.':'');
  el('years').replaceChildren();
  for(const legacy of [true,false]){
    const group=make('div',''),bars=make('div','');
    group.append(make('h3',legacy?'2006–17 · Earlier files':'2018 onwards · Format transition'),bars);
    for(const entry of years.filter(e=>(+e.year<2018)===legacy)){
      const {days,ids,coverage}=entry;
      const button=make('button','');
      const bar=make('i',''),fill=make('b','');
      const share=(100*(days??0)/366)+'%';
      fill.style.height=share;
      fill.style.setProperty('--share',share);
      bar.append(fill);
      button.append(make('strong',days??'–'),bar,entry.year);
      button.setAttribute('aria-pressed',String(entry.year===year));
      const stats=days===null?entry.status:days+' matching days, '+ids+' distinct IDs';
      button.title=entry.year+', '+stats+', '+coverage+' dates with provincial records';
      button.setAttribute('aria-label',button.title);
      button.onclick=()=>go({year:entry.year,day:null});
      bars.append(button);
    }
    el('years').append(group);
  }
}

let seasonalTurn=0;
async function showSeason(){
  const request=++seasonalTurn;
  if(!el('season').open||!meta)return;
  const road=el('road').value,kind=el('kind').value,month=el('season-month').value;
  const list=el('season-list'),label=el('season-label'),csv=el('month-export');
  if(csv.href.startsWith('blob:'))URL.revokeObjectURL(csv.href);
  csv.removeAttribute('href');
  list.replaceChildren();
  label.textContent='Opening monthly summaries…';
  try{
    const data=await read('months');
    if(request!==seasonalTurn)return;
    const rows=seasonalRows(data,meta,road,kind,month);
    const caption=names[Number(month)-1]+' · '+el('road').selectedOptions[0].text+' · '+el('kind').selectedOptions[0].text;
    label.textContent=caption+' · '+rows.filter(r=>r.days!==null).length+' of '+rows.length+' years with a road report that month.';
    for(const r of [...rows].reverse()){
      const article=make('div',''),title=make('strong',r.year);
      const count=make('span',r.days===null?r.status:r.days+' matching dates · '+r.ids+' distinct IDs');
      const gauge=make('span',''),fill=make('span','');
      gauge.className='hh-month-bar';
      if(r.days===null)gauge.classList.add('hh-absent');
      else fill.style.width=(100*r.days/31)+'%';
      gauge.append(fill);
      const detail=make('div','');
      detail.append(count,gauge,make('small',(r.roadDays===null?'':r.roadDays+' dates on road · ')+r.coverage+' province-wide'));
      const links=make('div','');
      if(r.view){
        const jump=make('a',r.year+'-'+r.first);
        jump.href=new URL(r.view).search+'#hh-calendar';
        links.append(jump,' · ');
      }
      const src=make('a','CSV ↗');
      src.href=r.url;
      src.setAttribute('aria-label','DriveBC '+r.year+' official CSV');
      links.append(src);
      article.append(title,detail,links);
      list.append(article);
    }
    csv.download='drivebc-'+month+'-'+kind+'.csv';
    csv.href=URL.createObjectURL(new Blob([seasonalCsv(rows,road,kind,meta)],{type:'text/csv;charset=utf-8'}));
  }catch{
    if(request===seasonalTurn){
      cache.delete('months');
      label.textContent='Could not read the monthly comparison. Close and reopen it to retry. The annual files remain available.';
    }
  }
}
el('season-month').replaceChildren(...names.map((s,i)=>new Option(s,String(i+1).padStart(2,'0'))));
const incoming=new URLSearchParams(location.search).get('season');
el('season-month').value=/^(0[1-9]|1[0-2])$/.test(incoming)?incoming:'11';
el('season-month').onchange=()=>{
  const url=new URL(location.href);
  url.searchParams.set('season',el('season-month').value);
  url.hash='hh-season';
  history.replaceState(null,'',url);
  showSeason();
};
el('season').ontoggle=showSeason;

function reportLink(year,road,day,id){
  return '?'+new URLSearchParams({view:'history',year,road,kind:'all',day,report:id})+'#hh-day-title';
}
function search(rows,site,year,road){
  const field=el('find');
  field.value='';
  field.oninput=()=>{
    const results=el('results');
    results.replaceChildren();
    const matches=findReports(rows,field.value,site.sites);
    el('found').textContent=field.value.trim()?matches.length+' matching IDs across all categories in '+year+(matches.length>12?' · first 12 shown. Refine your search.':''):'';
    for(const [day,id,type,headline] of matches.slice(0,12)){
      const a=make('a',day+' · '+(headline||labels[type])+' · '+id);
      a.href=reportLink(year,road,day,id);
      results.append(a);
    }
  };
  field.oninput();
}
function renderTimeline(item,rows,id,year,road,chosen,opened){
  const dates=timeline(rows,id);
  if(dates.length===1){
    item.append(make('p','Only update date for this ID in the selection.'));
    return;
  }
  const details=make('details','');
  details.open=opened;
  details.append(make('summary','Follow '+id+' · '+dates.length+' update dates in '+year));
  const list=make('ol','');
  for(const [day,,type,headline,closed] of dates){
    const li=make('li',''),a=make('a',year+'-'+day);
    a.href=reportLink(year,road,day,id);
    if(day===chosen)li.setAttribute('aria-current','date');
    li.append(a,' · '+(headline||labels[type])+(closed?' · Closure mentioned':''));
    list.append(li);
  }
  details.append(make('p','All categories for this ID and road. Dates without updates leave conditions unknown.'),list);
  item.append(details);
}

function renderEstimates(rows,year,road,params){
  const panel=el('estimates'),threshold=el('threshold'),picker=el('estimate');
  const records=estimateHistory(rows,year);
  const multiple=records.filter(r=>r.revisions>=2).length;
  el('badge').textContent=rows.length?multiple+' with 2+ revisions':'No coverage';
  el('scope').textContent=el('road').selectedOptions[0].text+' · '+year+' · All categories. Change the road or year above.';
  setValue('threshold',params.get('moves'),'2');
  const requested=params.get('estimate');
  if(location.hash==='#hh-estimates')panel.open=true;
  const link=()=>{
    const query=new URLSearchParams({view:'history',year,road,moves:threshold.value,estimate:picker.value});
    return '?'+query+'#hh-estimates';
  };
  function display(){
    const record=records.find(r=>r.id===picker.value);
    el('trace').hidden=!record;
    el('trace-list').replaceChildren();
    if(!record)return;
    const {id,entries,revisions}=record;
    el('trace-title').textContent=id+' · '+revisions+' distinct revision'+(revisions===1?'':'s')+' in one series';
    for(const entry of entries){
      const {day,time,text,label}=entry;
      const row=make('li',''),stamp=make('a',year+'-'+day+' '+(time||'time missing'));
      stamp.href=reportLink(year,road,day,id);
      if(entry.break)row.append(make('em',entry.break+' · New series'));
      row.append(stamp,make('strong',text||'No opening time'),make('span',label));
      row.classList.toggle('revised',label==='New estimate');
      el('trace-list').append(row);
    }
    el('trace-source').href=meta.sources[year];
    el('trace-link').href=link();
  }
  function filter(id){
    const matches=records.filter(r=>r.revisions>=Number(threshold.value));
    picker.replaceChildren(...matches.map(r=>new Option(r.entries[0].day+' · '+r.id,r.id)));
    picker.disabled=!matches.length;
    if(!matches.length)picker.append(new Option('No matches',''));
    if(matches.some(r=>r.id===id))picker.value=id;
    el('estimate-count').textContent=!rows.length?'No coverage for this road in '+year+'.':
      !records.length?'No opening extracts for this road and year.':
      matches.length+' of '+records.length+' report IDs with opening extracts match.'+
      (!matches.length?' Try another filter or year.':' Select an update timestamp to open the daily record.');
    display();
  }
  function sync(){
    const url=new URL(location.href);
    url.searchParams.set('moves',threshold.value);
    picker.value?url.searchParams.set('estimate',picker.value):url.searchParams.delete('estimate');
    url.hash='hh-estimates';
    history.replaceState(null,'',url);
  }
  picker.onchange=()=>{display();sync()};
  threshold.onchange=()=>{filter(picker.value);sync()};
  filter(requested);
}

export async function show(){
  const turn=++token;
  const params=new URLSearchParams(location.search);
  const focus=document.activeElement.closest('#hh-compare,#hh-months,#hh-days,#hh-years')?.id;
  try{
    const index=await read('comparison');
    if(turn!==token)return;
    if(!meta){
      meta=await read('index');
      const years=Object.keys(meta.sources).sort().reverse();
      el('year').replaceChildren(...years.map(y=>new Option(y,y)));
      choices(index);
      const expanded=years.filter(y=>index.years[y].expanded).reverse();
      el('coverage').textContent='Camera corridors cover '+years.at(-1)+'–'+years[0]+'. Province-wide files cover '+(expanded.length===years.length?'the same years':expanded.join(', '))+'.';
    }
    setValue('road',params.get('road'),'5');
    setValue('kind',params.get('kind'),'incident');
    setValue('year',params.get('year'),el('year').options[0].value);
    const year=el('year').value,road=el('road').value,kind=el('kind').value;
    const whole=road.startsWith('route:');
    if(!cache.has(year)||(whole&&roadsByYear?.year!==year&&index.years[year].expanded)){el('data').hidden=true;el('status').textContent='Loading '+year+'…'}
    const edition=await read(year);
    const exists=Boolean(index.years[year].counts[road]);
    const rows=!exists?[]:whole?await routeRows(year,road):edition.roads[road];
    if(turn!==token)return;
    const {days,ids,revisions}=summary(rows,kind),coverage=new Set(edition.coverage);
    const report=params.get('report');
    const roadDays=new Set(rows.map(row=>row[0]));
    const months=monthsFor(year,days,coverage,roadDays);
    const day=params.get('day');
    const chosen=months.some(m=>m.dates.includes(day))?day:days.keys().next().value||edition.coverage[0];
    const m=Number(chosen.slice(0,2))-1;
    const selected=[...(days.get(chosen)||[])].sort((a,b)=>Number(b[1]===report)-Number(a[1]===report));
    const site=whole?{label:road.slice(6),sites:[]}:meta.segments[road];
    el('status').textContent=year+' · '+el('kind').selectedOptions[0].text+' · '+coverage.size+' calendar dates with provincial records';
    el('compare').replaceChildren();
    const shortcuts=whole?['route:Highway 1','route:Highway 3','route:Highway 5']:['5','1'];
    el('compare').classList.toggle('hh-whole',whole);
    for(const r of shortcuts){
      const b=make('button',whole?r.slice(6)+' · all sections':'Hwy '+r+' · '+meta.segments[r].label);
      const n=index.years[year].counts[r]?.[kind][0];
      b.append(make('strong',n===undefined?'–':n+' days'));
      b.setAttribute('aria-pressed',String(r===road));b.onclick=()=>go({road:r,day:null});
      el('compare').append(b);
    }
    el('title').textContent=(whole?site.label:'Highway '+road)+' · '+year;
    el('total').textContent=exists?
      (whole?'All sections':site.label)+' · '+days.size+' matching dates · '+ids+' distinct report IDs'+
      (revisions?' · '+revisions.toLocaleString('en-CA')+' source rows':'')+'. Each ID counts once per year, even if it appears on multiple dates.':
      (edition.routeCounts?'No records under this road label in '+year+'.':'Only camera corridors are available in '+year+'.')+' Select a year with data below.';
    el('calendar-content').hidden=!exists;
    renderEstimates(rows,year,road,params);
    renderYears(index,road,kind,year);
    search(rows,site,year,road);
    el('months').replaceChildren();
    const monthLabel=month=>month.gap||month.matches.length+' matching days';
    const dayGap=d=>coverageGap(coverage.has(d),roadDays.has(d));
    months.forEach((month,i)=>{
      const b=make('button',names[i].slice(0,3));
      b.setAttribute('aria-pressed',String(i===m));
      b.setAttribute('aria-label',names[i]+', '+monthLabel(month)+', '+month.observed+' dates with provincial data');
      b.append(make('strong',month.gap?'–':month.matches.length),make('i',''));
      b.lastChild.style.width=(100*month.matches.length/month.dates.length)+'%';
      b.onclick=()=>go({day:month.matches[0]||month.firstReport||month.dates.find(d=>coverage.has(d))||month.dates[0]});
      el('months').append(b);
    });
    el('subtitle').textContent=names[m]+' '+year+' · '+monthLabel(months[m]);
    el('days').replaceChildren(...['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(t=>make('span',t)));
    months[m].dates.forEach((d,i)=>{
      const count=days.get(d)?.length||0;
      const b=make('button',coverage.has(d)?i+1:'–');
      if(i===0)b.style.gridColumnStart=(new Date(Date.UTC(year,m,1)).getUTCDay()+6)%7+1;
      b.classList.toggle('hit',count>0);b.setAttribute('aria-pressed',String(d===chosen));
      b.setAttribute('aria-label',year+'-'+d+', '+(dayGap(d)||count+' matching reports'));
      b.onclick=()=>go({day:d});el('days').append(b);
    });
    const gap=dayGap(chosen);
    el('day-title').textContent=year+'-'+chosen+' · '+(gap||selected.length+' matching update'+(selected.length===1?'':'s'));
    const records=el('records');records.replaceChildren();
    if(!selected.length)records.append(make('p',gap?'Coverage is unknown for this road on this date. Try another day.':'No matching updates in this file. Try another filter or day.'));
    for(const [,id,type,headline,closed,idx,count,first,last,district,estimates] of selected){
      const item=make('div','');
      item.append(make('strong',headline||labels[type]),make('p',labels[type]+(closed?' · Closure mentioned':'')+' · ID '+id));
      if(district)item.append(make('p',district));
      if(count)item.append(make('p',count+' source row'+(count===1?'':'s')+' · '+(first||'Time missing')+(first===last?'':' to '+(last||'time missing'))+' as recorded'));
      if(estimates){
        const info=make('details','');
        info.open=report===id;
        info.append(make('summary','Opening estimates as written'));
        for(const [time,text] of estimates)info.append(make('p',(time||'Time missing')+' · '+(text||'No estimate')));
        info.append(make('p','Extracts may be incomplete. Verify the full wording in the source CSV. Actual opening time is unknown.'));
        item.append(info);
      }
      if(!whole){
        const place=site.sites[idx][0];
        const camera=make('a','See today’s camera · '+place+' →');camera.href=cameraUrl(road,place);
        item.append(camera);
      }
      renderTimeline(item,rows,id,year,road,chosen,report===id);
      records.append(item);
    }
    const selectedUrl=new URL(location.href);
    selectedUrl.search=new URLSearchParams({view:'history',year,road,kind,day:chosen});
    if(report&&selected.some(r=>r[1]===report))selectedUrl.searchParams.set('report',report);
    el('link').href=selectedUrl;
    el('recent').href=whole?'?q='+encodeURIComponent(site.label)+'#explorer':'?highway='+road+'#explorer';
    const src=make('a','DriveBC '+year+' CSV ↗');src.href=meta.sources[year];
    const [s,n,w,e]=site.bounds||[];
    const locationHint=whole?' Filter by the road label “'+site.label+'”.':' Start points within '+s+'–'+n+'° N and '+(-e)+'–'+(-w)+'° W.';
    el('source').replaceChildren(src,' · Catalogue revised '+meta.edition+'. Find the road, ID and date in '+(+year<2018?'route, id and localupdatetime':'ROAD_NAME, ID and UPDATED')+'.'+locationHint+' Large source download.');
    const audit=edition.audit;
    if(audit)el('source').append(' File contains '+audit.rows.toLocaleString('en-CA')+' rows. Excluded '+audit.outsideYear.toLocaleString('en-CA')+' outside the file year, '+audit.missingID+' without IDs and '+audit.wrongWidth+' with unexpected columns.');
    el('data').hidden=false;
    if(location.hash==='#hh-estimates')el('estimates').scrollIntoView();
    if(location.hash==='#hh-season'){
      el('season').open=true;
      el('season').scrollIntoView();
    }
    showSeason();
    // The calendar was hidden during initial fragment navigation. Ordinary
    // calendar clicks clear the fragment and keep the date grid in place.
    const receipt=report?selected.some(r=>r[1]===report):day===chosen;
    if(receipt&&!el('calendar-content').closest('[hidden]')&&['#hh-day-title','#hh-calendar'].includes(location.hash))
      el('day-title').scrollIntoView();
    if(focus)document.querySelector('#'+focus+' [aria-pressed=true]')?.focus({preventScroll:true});
  }catch{
    if(turn===token){el('data').hidden=true;el('status').textContent='This archive could not be opened. Choose another year or reload.'}
  }
}
