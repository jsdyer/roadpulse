import {crossings,lanes,laneReadings,highway,compareRoutes,workRecords,filterWork} from './washington-model.mjs';
import {leaflet} from './map-view.mjs';

const $=id=>document.getElementById('wa-'+id);
const node=(tag,text='',cls='')=>{
  const n=document.createElement(tag);
  n.textContent=text;n.className=cls;return n;
};
const button=(name,fn,active=false)=>{
  const n=node('button',name);n.onclick=fn;n.setAttribute('aria-pressed',String(active));return n;
};
const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const dateFmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'short',day:'numeric'});
const when=t=>t?fmt.format(new Date(t))+' PT':'Time unavailable';
const day=t=>Number.isFinite(t)?dateFmt.format(t):'unspecified';
const mins=n=>Number.isFinite(n)?n+' min':'No estimate';
const diff=n=>n===null?'No comparison':n===0?'At average':Math.abs(n)+' min '+(n>0?'above':'below')+' average';
const data=new URL('./data/wa/',import.meta.url);
const WZ='https://wzdx.wsdot.wa.gov/api/v4/WorkZoneFeed';
const BORDERS='https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfoBorderCrossingTimes/FeatureServer/0/query?where=1%3D1&outFields=*&returnGeometry=false&f=json';
const json=async(url)=>{
  const resp=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)});
  if(!resp.ok) throw Error();return resp.json();
};
let archive,view,activeLane,activeTrip,secondTrip,live,zones,chosen,load,workLoad;
const units=(n,s)=>n+' '+s+(n===1?'':'s');
function zoneLink(road) {
  const related=node('button','Find work zones on '+highway(road),'secondary');
  related.onclick=()=>{
    resetWork();desiredRoad=road;
    document.querySelector('[data-wa-view="work-zones"]').click();
    document.querySelector('.wa-tabs[aria-label="Explore Washington"]').scrollIntoView({block:'start'});
  };
  return related;
}
const sample=()=>archive?.samples[Number($('date').value)||0];
$('json').href=new URL('archive.json',data);
for(const [key,label] of Object.entries(lanes))$('lane').add(new Option(label,key));
$('date').onchange=()=>{live=null;$('message').textContent='';renderSample();};
$('lane').onchange=()=>{activeLane=null;renderBorder();};
$('restore').onclick=()=>{live=null;$('message').textContent='';renderBorder();};
$('check').onclick=async()=>{
  $('check').disabled=true;
  $('message').textContent='Requesting the latest lane reports…';
  try {
    const newest=laneReadings(await json(BORDERS));
    const latest=Math.max(...[...newest.values()].map(row=>row.time));
    if(Date.now()-latest>3600000 || latest>Date.now()+600000) throw Error();
    live=newest;
    $('message').textContent='WSDOT response · See each lane’s reading time. The chart below still uses saved checks.';
  }catch{
    live=null;$('message').textContent='No recent WSDOT response. Showing saved estimates. Check the official border page before travelling.';
  }finally{$('check').disabled=false;renderBorder();}
};

function bars(panel,title,rows,caption) {
  panel.append(node('h3',title),node('p',caption,'wa-note'));
  const max=Math.max(1,...rows.map(r=>r[1]||0));
  const chart=node('div','','wa-bars');
  for(const [label,value,reference] of rows){
    const row=node('div','','wa-bar');
    const track=node('span'),fill=node('i');
    fill.style.width=(100*(value||0)/max)+'%';track.append(fill);
    const cell=node('strong',mins(value));
    row.append(node('span',label),track,cell);
    if(reference!==undefined)cell.append(node('small',reference));
    chart.append(row);
  }
  panel.append(chart);
}
function trail(panel,title,group,id,slot=1) {
  if (!archive) return;
  const rows=archive.samples.filter(x=>x[group][id]);
  bars(panel,title,rows.map(s=>[when(s.checked),s[group][id][slot]]),
    rows.length===1?'One saved observation so far. Later checks will appear here.':
    rows.length+' saved observations · newest first. Blank readings are unavailable.');
}
function renderBorder(){
  if (!archive&&!live) return;
  const kind=$('lane').value, cards=$('cards');
  const lanesHere=crossings.filter(([, , ,id])=>archive?.crossings[id+kind]||live?.has(id+kind));
  if(!lanesHere.some(c=>c[3]+kind===activeLane))activeLane=lanesHere[0]?.[3]+kind;
  const chart=$('lane-chart');
  cards.replaceChildren();chart.replaceChildren();
  $('restore').hidden=!live;
  $('sample').hidden=!!live || view==='work-zones';
  if(!live&&!$('message').textContent)$('message').textContent='Saved wait estimates · Compare the same lane type at the same check.';
  if(!lanesHere.length){cards.append(node('p','No lane of this type is listed.'));return;}
  for (const [road,place,town,stem] of lanesHere) {
    const id=stem+kind;
    const [time,value]=sample()?.waits[id]||[];
    const current=live?.get(id);
    const card=button('',()=>{activeLane=id;renderBorder();$('cards').querySelector('[aria-pressed=true]').focus({preventScroll:true});},id===activeLane);
    const readTime=live?current?.time:time*1000;
    const stale=readTime&&((live?Date.now():Date.parse(sample().checked))-readTime)>3600000;
    card.append(node('small',highway(road)+' · '+town),node('b',place),
      node('strong',stale?'Older report':live?current?.status||'No update':mins(value)),
      node('small',when(readTime)),node('span',activeLane===id?'History selected ↓':'Show history'));
    cards.append(card);
    if (id===activeLane){
      trail(chart,place+' · '+lanes[kind].toLowerCase()+' waits','waits',id);
      if(archive?.samples.length>1){
        const values=archive.samples.map(s=>s.waits[id]?.[1]).filter(Number.isFinite);
        if(values.length)chart.append(node('p','Recorded range · '+Math.min(...values)+'–'+Math.max(...values)+' min across '+values.length+' readings.'));
      }
      chart.append(zoneLink(road));
    }
  }
}
function renderTrips(){
  if(!archive)return;
  const all=compareRoutes(archive,sample(),$('route-query').value,$('order').value);
  const list=$('trip-list'), trip=$('trip');
  list.replaceChildren();trip.replaceChildren();
  const measured=all.filter(t=>t.current!==null),slower=measured.filter(t=>t.delta>0);
  $('route-stats').textContent=all.length?units(all.length,'route')+' · '+units(measured.length,'estimate')+' · '+slower.length+' above average':'No route matched. Try Tacoma or I-5.';
  if (!all.some(t=>t.id===activeTrip))activeTrip=all[0]?.id;
  const choose=(t,btn)=>{
    activeTrip=t.id;
    list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
    btn.setAttribute('aria-pressed','true');
    trip.replaceChildren(node('h3',t.name),node('p',t.description),
      node('p',[t.km?t.km+' km':'',when(t.time*1000),'Route '+t.id].filter(Boolean).join(' · '),'wa-note'));
    if (t.current!==null){
      bars(trip,diff(t.delta),[['Estimate',t.current],['Average',t.average]],
        'The average is WSDOT’s reference for this route.');
    }else trip.append(node('p','No estimate at this check. Try a different time or route.'));
    const label=node('label','Compare another route at this check');
    const compare=node('select');
    compare.id='wa-pair';compare.add(new Option('Choose a second route',''));
    const alternatives=compareRoutes(archive,sample(),'','name').filter(x=>x.id!==t.id&&x.current!==null);
    for(const alt of alternatives)compare.add(new Option(alt.name,alt.id));
    const result=node('div');
    result.setAttribute('aria-live','polite');
    const renderPair=()=>{
      result.replaceChildren();
      const alt=alternatives.find(x=>x.id===compare.value);
      if(!alt)return;
      const offset=t.delta===null||alt.delta===null?null:t.delta-alt.delta;
      const message=offset===null?'One route lacks a reference time.':offset===0?'Equal differences from average.':
        (offset>0?t.name:alt.name)+' had '+units(Math.abs(offset),'minute')+' more delay relative to its own average.';
      bars(result,'Side by side',[[t.name,t.current,diff(t.delta)],[alt.name,alt.current,diff(alt.delta)]],
        message+' Routes can have different lengths and endpoints.');
      result.append(node('p',alt.description+' · '+when(alt.time*1000),'wa-note'));
    };
    if(alternatives.some(a=>a.id===secondTrip))compare.value=secondTrip;
    compare.onchange=()=>{secondTrip=compare.value;renderPair();};
    label.append(compare);label.className='wa-pair';
    trip.append(label,result);renderPair();
    if(t.road)trip.append(zoneLink(t.road));
    trail(trip,'Saved estimates','times',t.id);
  };
  for(const t of all) {
    const btn=button('',()=>choose(t,btn));
    btn.append(node('b',t.name),node('span',mins(t.current)+(t.delta===null?'':' · '+diff(t.delta))));
    list.append(btn);
    if(t.id===activeTrip)choose(t,btn);
  }
}
$('route-query').oninput=$('order').onchange=()=>{activeTrip=null;$('trip-list').scrollTop=0;renderTrips();};
function renderSample(){
  $('sample').hidden=view==='work-zones'||(view==='washington'&&!!live);
  if(view==='washington')renderBorder();
  else if(view==='routes')renderTrips();
}

let map,group,L,tiles,visible=false,current=[],shapes=new Map(),desiredRoad;
function syncTiles(){
  if(!map||!tiles)return;
  if(visible&&view==='work-zones'&&!document.hidden) {
    map.invalidateSize();
    if(!map.hasLayer(tiles))tiles.addTo(map);
  } else if(map.hasLayer(tiles))map.removeLayer(tiles);
}
async function startMap(){
  try{
    const [leaf,config]=await Promise.all([leaflet(),json(new URL('./config.json',import.meta.url))]);
    if(!config.map.enabled)throw Error();
    L=leaf;
    map=L.map($('map'),{scrollWheelZoom:false,preferCanvas:true,attributionControl:false}).setView([47.5,-121],7);
    group=L.layerGroup().addTo(map);
    if(config.map.tileUrl){
      tiles=L.tileLayer(config.map.tileUrl,{maxZoom:config.map.maxZoom,noWrap:true,keepBuffer:0,updateWhenIdle:true,
        updateWhenZooming:false,referrerPolicy:'strict-origin-when-cross-origin'});
      tiles.on('tileerror',()=>{$('map-note').textContent='Some background tiles did not load. The mapped segments and list are still available.';});
    }
    new IntersectionObserver(([e])=>{visible=e.isIntersecting;syncTiles();}).observe($('map'));
    document.addEventListener('visibilitychange',syncTiles);
  }catch{ $('map-note').textContent='The map could not start. Search the work zone list below.'; }
}
function fit(){
  if(map&&current.length)map.fitBounds(current.flatMap(r=>r.line),{padding:[18,18],maxZoom:12,animate:false});
}
$('fit').onclick=fit;
function chooseWork(record,btn,zoom){
  chosen=record.id;
  const old=$('work-list').querySelector('[aria-pressed=true]');
  if(old){
    old.setAttribute('aria-pressed','false');
    const prev=shapes.get(old.dataset.id);if(prev)prev.shape.setStyle(prev.style);
  }
  btn.setAttribute('aria-pressed','true');
  const selected=shapes.get(chosen)?.shape;
  if(selected){
    selected.setStyle({color:'#672eb3',weight:8,opacity:1}).bringToFront();
    if(zoom)map.fitBounds(record.line,{padding:[32,32],maxZoom:15,animate:false});
  }
  const detail=$('work-detail');
  detail.replaceChildren(node('b',highway(record.road)+' · '+record.direction+' · '+record.status),
    node('p',record.text),node('small',record.marker+' · '+day(record.start)+' – '+day(record.end)));
}
function workControls(){
  for(const key of ['road','direction','status']){
    const menu=$(key),before=menu.value;
    const values=[...new Set(zones.records.map(r=>r[key]))].sort();
    menu.replaceChildren(new Option('All',''));
    for(const v of values)menu.add(new Option(key==='road'?highway(v):v,v));
    if(values.includes(before))menu.value=before;
  }
}
function renderWork(){
  if(!zones||view!=='work-zones')return;
  if(desiredRoad){
    if(![...$('road').options].some(o=>o.value===desiredRoad))$('road').add(new Option(highway(desiredRoad),desiredRoad));
    $('road').value=desiredRoad;desiredRoad=null;
  }
  current=filterWork(zones.records,{query:$('work-query').value,road:$('road').value,direction:$('direction').value,status:$('status').value,date:$('day').value});
  const active=current.filter(r=>r.status==='active').length;
  $('work-stats').textContent=current.length?units(current.length,'directional record')+' · '+active+' active · '+units(new Set(current.map(r=>r.road)).size,'road')+'. Pick a line or listing to see the project.':'No matching work zone records. Clear a filter to see more.';
  const list=$('work-list');
  list.replaceChildren();$('work-detail').replaceChildren();
  group?.clearLayers();shapes.clear();
  $('fit').disabled=!current.length||!map;
  let selected;
  for(const r of current){
    const btn=button('',()=>chooseWork(r,btn,true));btn.dataset.id=r.id;
    btn.append(node('b',highway(r.road)+' · '+r.direction+' · '+r.status),node('span',r.text),node('small',r.marker+' · '+day(r.start)+' – '+day(r.end)));
    list.append(btn);
    if (map){
      const style={color:r.status==='active'?'#b44216':'#146283',weight:5,opacity:.83};
      const shape=L.polyline(r.line,style).addTo(group);
      // Make even short projects selectable when zoomed out.
      const point=L.circleMarker(r.line[0],{color:style.color,fillOpacity:.86,weight:1,radius:4}).addTo(group);
      for(const item of [shape,point])item.on('click',()=>{
        chooseWork(r,btn,false);list.scrollTop=btn.offsetTop;
      });
      shapes.set(r.id,{shape,style});
    }
    if(!selected||r.id===chosen)selected=[r,btn];
  }
  if(selected)chooseWork(...selected,false);
  fit();
}
function resetWork(){
  for(const id of ['work-query','road','direction','status','day'])$(id).value='';
  chosen=null;
}
$('reset').onclick=()=>{resetWork();renderWork();};
$('filters').oninput=()=>{chosen=null;renderWork();};
async function workFeed(online){
  $('check-work').disabled=true;
  try{
    const incoming=workRecords(await json(online?WZ:new URL('work.json',data)));
    if(zones&&incoming.stamp<zones.stamp)throw Error();
    zones=incoming;
    workControls();
    $('work-source').textContent=(online?'Requested from WSDOT':'Saved feed')+' · Updated '+when(zones.stamp)+' · '+zones.records.length+' directional records';
  }catch{
    $('work-source').textContent=zones?'No newer feed available. Showing the feed dated '+when(zones.stamp)+'.':'Could not open the map data. Try checking WSDOT.';
  }finally{
    $('check-work').disabled=false;
  }
}
$('check-work').onclick=async()=>{await workFeed(true);renderWork();};
async function saved(){
  try{
    archive=await json(new URL('archive.json',data));
    archive.samples.forEach((s,i)=>$('date').add(new Option(when(s.checked),i)));
    $('cadence').textContent='Every six hours · '+archive.samples.length+' saved '+(archive.samples.length===1?'check':'checks')+'. Use the official service before travel.';
  }catch{
    $('cadence').textContent='The archive is unavailable. Check WSDOT before travelling.';
  }
}
export async function show(next){
  view=next;
  for(const b of document.querySelectorAll('[data-wa-view]')){
    const active=b.dataset.waView===view;
    b.setAttribute('aria-pressed',String(active));$(b.dataset.waView).hidden=!active;
  }
  $('sample').hidden=view==='work-zones'||(view==='washington'&&!!live);
  if(view==='work-zones'){
    workLoad??=Promise.all([startMap(),workFeed(false)]);
    await workLoad;
    map?.invalidateSize();if(desiredRoad||!$('work-stats').textContent)renderWork();syncTiles();
  }else{
    load??=saved();
    await load;renderSample();
  }
}
