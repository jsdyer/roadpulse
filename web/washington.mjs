import {crossings,lanes,laneReadings,highway,compareRoutes,workRecords,filterWork} from './washington-model.mjs';
import {detour,laneCrossings,laneWait,readDetour} from './detour-model.mjs';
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
    const now=Date.now();
    if(![...newest.values()].some(({time})=>now-time<=3600000 && time-now<=300000)) throw Error();
    live=newest;
    // Expire stale lane comparisons even if the page is left open.
    for (const t of new Set([...newest.values()].map(r=>r.time))) {
      const delay=t+3600001-Date.now();
      if(delay>0 && delay<=3900001) setTimeout(()=>{if(live===newest && view==='washington')renderBorder();},delay);
    }
    $('message').textContent='WSDOT response · See each lane’s reading time.'+
      (archive?' The chart below still uses saved checks.':' Saved checks are unavailable.');
  }catch{
    live=null;
    $('message').textContent='No recent WSDOT response.'+(archive?' Showing saved estimates.':'')+
      ' Check the official border page before travelling.';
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
// Driving time is entered by the visitor. The wait difference is the break-even detour.
let linkWarning = '', preferredPair = [];
function openDetour() {
  const params = new URL(location.href).searchParams;
  const choice = readDetour(params, archive.samples);
  if (view === 'washington' && (params.has('from') || params.has('check')))
    requestAnimationFrame(()=>{if (view === 'washington') $('sample').scrollIntoView();});
  if (choice.error) {
    linkWarning = choice.error + ' Showing the latest saved check with default choices.';
    return;
  }
  $('date').value = choice.index;
  $('lane').value = choice.lane;
  $('extra').value = choice.extra;
  setPair(choice.from, choice.to);
}
function setPair(...selection) {
  // A switch to a single-lane feed must not reverse the passenger's pair on return.
  if (selection.length) preferredPair = selection;
  const [from, to] = preferredPair;
  const options = laneCrossings($('lane').value, {saved:sample(), live});
  const ids = options.map(c=>c[3]);
  for (const field of [$('from'), $('to')]) {
    field.replaceChildren(...options.map(([,place,,id])=>new Option(place, id)));
    field.disabled = options.length < 2;
  }
  $('from').value = ids.includes(from) ? from : ids[0];
  $('to').value = ids.includes(to) && to !== $('from').value ? to : ids.find(id=>id !== $('from').value);
  $('swap').disabled = options.length < 2;
  for (const option of $('from').options) option.disabled = option.value === $('to').value;
  for (const option of $('to').options) option.disabled = option.value === $('from').value;
}
const span = ([a,b]) => (a === b ? a : a+'–'+b)+' min';
function drawDetour() {
  const lane = $('lane').value, from = $('from').value, to = $('to').value;
  const extra = $('extra').valueAsNumber, saved = sample();
  const result = detour({from, to, lane, extra, saved, live});
  const panel = $('reading');
  $('detour').hidden = false;
  $('extra').setAttribute('aria-invalid', String(!$('extra').validity.valid));
  for (const b of $('presets').children) b.setAttribute('aria-pressed', String(extra === Number(b.value)));
  const stamp = live ? 'WSDOT response' : 'Saved · '+when(saved?.checked);
  panel.replaceChildren(node('small',stamp+' · '+lanes[lane]+' northbound'));
  $('share').hidden = !!result.error || !archive;
  $('copy').hidden = $('share').hidden || !navigator.clipboard?.writeText;
  $('copy').textContent = 'Copy link';
  $('latest').hidden = !archive || !!live || $('date').value === '0';
  $('example').hidden = true;
  if (result.error) {
    panel.append(node('h3','No comparison'),node('p', result.error));
  } else {
    const [low, high] = result.saving, [gapLow,gapHigh] = result.gap;
    const name = crossings.find(c=>c[3] === to)[1];
    const verdict = low > 0 ? 'About '+span(result.saving)+' faster via '+name :
      high < 0 ? 'About '+span([-high,-low])+' longer via '+name :
      low === high ? 'About the same time' : 'Too close to call';
    const threshold = gapLow > 0 ? 'Break-even point · '+span(result.gap)+' of extra driving' :
      gapHigh < 0 ? 'The wait alone was '+span([-gapHigh,-gapLow])+' longer via '+name+'.' :
      gapLow === gapHigh ? 'Both waits were equal. Any extra driving adds time.' :
      'The wait estimates overlap. The detour could save at most '+gapHigh+' min in line.';
    panel.append(node('h3',verdict),node('p',threshold));
    const max = Math.max(1,result.rows[0].range[1],result.rows[1].range[1]+extra);
    const sameTime = result.rows[0].time === result.rows[1].time;
    for (const [i,row] of result.rows.entries()) {
      const drive = i ? extra : 0;
      const labels = node('div','','detour-math'), bar = node('div','','detour-bar');
      const [road,place] = crossings.find(c=>c[3] === (i ? to : from));
      labels.append(node('b',place+' · '+highway(road)),
        node('span',row.label+' wait'+(i ? ' + '+drive+' min extra' : '')));
      bar.setAttribute('aria-hidden','true');
      for (const amount of [row.range[1],drive]) {
        const part = node('span');
        part.style.width = 100*amount/max+'%';
        bar.append(part);
      }
      panel.append(labels,bar);
      if (!sameTime || i) panel.append(node('small',(sameTime ? 'Both readings · ' : '')+when(row.time)));
    }
    const url = new URL('./',import.meta.url);
    url.search = new URLSearchParams({view:'washington',from,to,extra});
    if (lane) url.searchParams.set('lane',lane);
    if (!live) url.searchParams.set('check',Date.parse(saved.checked)/1000);
    $('share').href = url;
    $('share').textContent = live ? 'Link to pair with latest saved waits' : 'Link to this comparison';
    if (!live && low <= 0) {
      const example = archive.samples.findIndex(s=>detour({from,to,lane,extra,saved:s}).saving?.[0]>0);
      $('example').hidden = example<0;
      $('example').value = example;
    }
  }
  if (result.error && result.rows) {
    for (const [i,row] of result.rows.entries())
      panel.append(node('p',crossings.find(c=>c[3] === (i ? to : from))[1]+' · '+row.label+' · '+when(row.time)));
  }
}
for (const value of [0,5,10,20]) {
  const preset = button(String(value),()=>{$('extra').value=value;drawDetour();});
  preset.value=value;
  preset.setAttribute('aria-label',value+' extra minutes');
  $('presets').append(preset);
}
$('extra').oninput = drawDetour;
$('swap').onclick = ()=>{setPair($('to').value,$('from').value);drawDetour();};
for (const id of ['from','to']) $(id).onchange = ()=>{
  setPair($('from').value, $('to').value);
  drawDetour();
};
$('copy').onclick = async()=>{
  try {
    await navigator.clipboard.writeText($('share').href);
    $('copy').textContent = 'Copied';
  } catch {
    $('copy').textContent = 'Copy the link above manually';
    $('share').focus();
  }
};
$('example').onclick = ()=>{$('date').value=$('example').value;$('date').onchange();};
$('latest').onclick = ()=>{$('date').value=0;$('date').onchange();};

function renderBorder(){
  if (!archive&&!live) {
    $('detour').hidden=true;
    $('cards').replaceChildren();
    $('lane-chart').replaceChildren();
    $('sample').hidden=view==='work-zones';
    return;
  }
  const kind=$('lane').value, cards=$('cards');
  const lanesHere=laneCrossings(kind,{saved:sample(),live});
  if(!lanesHere.some(c=>c[3]+kind===activeLane))activeLane=lanesHere[0]?.[3]+kind;
  const chart=$('lane-chart');
  cards.replaceChildren();chart.replaceChildren();
  $('restore').hidden=!live||!archive;
  $('sample').hidden=!!live || view==='work-zones';
  if(!live&&!$('message').textContent)$('message').textContent='Saved wait estimates · Compare the same lane type at the same check.';
  if(linkWarning){$('message').textContent=linkWarning;linkWarning='';}
  setPair();
  drawDetour();
  if(!lanesHere.length){cards.append(node('p','No lane of this type is listed.'));return;}
  for (const [road,place,town,stem] of lanesHere) {
    const id=stem+kind;
    const row=laneWait(id,{saved:sample(),live});
    const card=button('',()=>{activeLane=id;renderBorder();$('cards').querySelector('[aria-pressed=true]').focus({preventScroll:true});},id===activeLane);
    card.append(node('small',highway(road)+' · '+town),node('b',place),
      node('strong',row.label),
      node('small',when(row.time)),node('span',activeLane===id?'History selected ↓':'Show history'));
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
    const next=await json(new URL('archive.json',data));
    if (!Array.isArray(next.samples) || !next.samples.length ||
        next.samples.some(s=>!s?.waits || !Number.isFinite(Date.parse(s.checked)))) throw Error();
    archive=next;
    archive.samples.forEach((s,i)=>$('date').add(new Option(when(s.checked),i)));
    openDetour();
    $('cadence').textContent='Every six hours · '+archive.samples.length+' saved '+(archive.samples.length===1?'check':'checks')+'. Use the official service before travel.';
  }catch{
    archive=null;
    $('date').replaceChildren();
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
