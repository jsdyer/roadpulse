import {suggestions,validateCapture,comparison,filterRows,words,roadNames,label,timingNotes,sourceLink,mapLink,csv,canonical} from './model.mjs';
import {eventGeometry} from './map-model.mjs';
import {createRoadMap} from './map-view.mjs';
const $=id=>document.getElementById(id);
const province=document.body.dataset.province;
const publisher=document.body.dataset.publisher;
const base=new URL('./data/'+(province==='bc'?'':province+'/'),import.meta.url);
const watchKey=province==='bc'?'roadpulse:watches:v1':'roadpulse:'+province+':watches:v1';
const state={config:null,manifest:{captures:[]},cache:new Map(),current:null,previous:null,rows:[],filtered:[],selected:null,limit:50,watches:[],historyToken:0};
const keys=['query','road','area','severity','type','status','since','change'];
const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?value:Number.isFinite(Date.parse(value))?new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'Not supplied';
const create=(tag,text,cls)=>{const node=document.createElement(tag); if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const roadMap=createRoadMap({container:$('road-map'),status:$('map-status'),tileStatus:$('map-tile-status'),fitButton:$('map-fit'),selectedButton:$('map-selected'),toggleButton:$('map-toggle'),body:$('map-body'),attribution:$('map-attribution'),onSelect:id=>selectEvent(id,{fromMap:true}),onDetails:()=>{const heading=$('detail').querySelector('h3');$('detail').scrollIntoView({behavior:'smooth',block:'start'});heading?.setAttribute('tabindex','-1');heading?.focus({preventScroll:true});}});
function selectEvent(id,{fromMap=false,stepping=false}={}){const index=state.filtered.findIndex(row=>row.event.id===id);if(index<0)return;state.selected=id;if(index>=state.limit){state.limit=Math.ceil((index+1)/50)*50;renderList();}renderDetail();highlight();if(!fromMap&&!stepping&&matchMedia('(max-width:700px)').matches)showReport();}
function message(text){$('message').textContent=text;}
async function json(url,options={}){const response=await fetch(url,{...options,signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error(`Saved data request failed (${response.status}).`);return response.json();}
function filters(){return Object.fromEntries(keys.map(k=>[k,$(k).value]));}
function applyFilters(f){for(const k of keys)$(k).value=f[k]??'';renderRows();}
function options(id, values, title){const select=$(id),before=select.value;select.replaceChildren(new Option(title,''));for(const [value,text] of values)select.add(new Option(text,value));select.value=before;}
function download(name,content,type){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=create('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function safeFile(file){return typeof file==='string'&&/^[\w.-]+\.json$/.test(file)&&!file.includes('..');}
async function capture(file){if(state.cache.has(file))return state.cache.get(file);if(!safeFile(file))throw Error('Invalid capture file in the index.');const c=validateCapture(await json(new URL(file,base)),province);state.cache.set(file,c);return c;}
function captureSelectors(selected){const entries=state.manifest.captures;options('capture-select',entries.map(e=>[e.file,`${date(e.capturedAt)} · ${e.count} events`]),'Choose capture');$('capture-select').value=selected??entries[0]?.file??'';$('capture-select').disabled=!entries.length;}
async function selectCapture(file){const current=await capture(file);state.current=current;state.selected=null;state.limit=50;const older=state.manifest.captures.filter(e=>Date.parse(e.capturedAt)<Date.parse(current.capturedAt));options('compare-select',older.map(e=>[e.file,date(e.capturedAt)]),'No comparison');$('compare-select').disabled=!older.length;$('compare-select').value=older[0]?.file??'';state.previous=older.length?await capture(older[0].file):null;renderCapture();}
function renderCapture(){const current=state.current;if(!current)return;
const latest=state.manifest.captures[0];$('capture-time').textContent=latest?date(latest.capturedAt):date(current.capturedAt);const age=(Date.now()-Date.parse(latest?.capturedAt??current.capturedAt))/36e5;$('freshness').textContent=age>state.config.staleHours?`Latest saved capture is ${Math.floor(age)} hours old · collection may be delayed`:'Scheduled every six hours · capture times use your browser’s timezone';$('total-count').textContent=current.events.length.toLocaleString();$('major-count').textContent=current.events.filter(e=>province==='on'?e.id.startsWith('on511/projects/'):province!=='bc'?e.event_type==='CLOSURES':e.severity==='MAJOR').length.toLocaleString();const roads=[...new Set(current.events.flatMap(roadNames))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));$('road-count').textContent=roads.length;$('capture-count').textContent=state.manifest.captures.length;$('road-list').replaceChildren(...roads.map(r=>new Option(r,r)));const areas=new Map();for(const e of current.events)for(const a of e.areas??[])if(typeof a.id==='string'&&typeof a.name==='string')areas.set(a.id,a.name);options('area',[...areas].sort((a,b)=>a[1].localeCompare(b[1])),'All areas');options('severity',[...new Set(current.events.map(e=>e.severity).filter(Boolean))].sort().map(s=>[s,words(s)]),'All severities');options('type',[...new Set(current.events.map(e=>e.event_type).filter(Boolean))].sort().map(s=>[s,words(s)]),'All types');const result=comparison(current,state.previous);state.rows=result.rows;
const picks=suggestions(state.rows,state.config.quickSearches);
$('quick-searches').replaceChildren(...picks.map(({query,count,filter})=>{
 const b=create('button',(filter.road ? 'Road · ' : '')+query+' ('+count.toLocaleString()+')');
 b.dataset.filter = filter.road ? 'road' : 'query';
 b.value = filter.road || filter.query;
 b.addEventListener('click', () => {
   state.selected = null;
   applyFilters(b.getAttribute('aria-pressed') === 'true' ? {} : filter);
 });
 return b;
}));
$('compare-note').textContent=result.reason;$('change').disabled=!result.comparable;if(!result.comparable)$('change').value='';$('scope-note').textContent=`Capture scope: ${Object.entries(current.scope.filters).map(([k,v])=>`${k}=${v}`).join(' · ')||'Provider defaults'}. Browse ${state.manifest.captures.length} retained observations; older committed versions remain in repository history.`;$('save-json').disabled=false;$('save-csv').disabled=false;renderRows();}
function showReport(){
  if (!state.filtered.length) {
    $('event-list').focus();
    return;
  }
  $('detail').focus({preventScroll:true});
  $('browse').scrollIntoView({block:'start'});
}
$('report-search').addEventListener('submit', event => {
  event.preventDefault();
  showReport();
});
function stepReport(direction) {
  const index = state.filtered.findIndex(row => row.event.id === state.selected);
  const row = state.filtered[index + direction];
  if (!row) return;
  selectEvent(row.event.id, {stepping:true});
  const button = direction > 0 ? 'next-report' : 'previous-report';
  if ($(button).disabled) $(direction > 0 ? 'previous-report' : 'next-report').focus();
  if (matchMedia('(max-width:700px)').matches) $('browse').scrollIntoView({block:'start'});
}
$('previous-report').onclick = () => stepReport(-1);
$('next-report').onclick = () => stepReport(1);
$('return-card').onclick = () => {
  const index = state.filtered.findIndex(row => row.event.id === state.selected);
  if (index >= state.limit) {
    state.limit = Math.ceil((index + 1) / 50) * 50;
    renderList();
  }
  const selected = $('event-list').querySelector('[aria-pressed=true]');
  selected?.focus({preventScroll:true});
  selected?.scrollIntoView({block:'center'});
};
function updateBrowse() {
  const index = state.filtered.findIndex(row => row.event.id === state.selected);
  const total = state.filtered.length;
  $('browse').hidden = index < 0;
  $('previous-report').disabled = index <= 0;
  $('next-report').disabled = index + 1 >= total;
  $('report-position').textContent = index < 0 ? '' : (index + 1).toLocaleString() + ' of ' + total.toLocaleString();
  $('view-reports').disabled = false;
  $('view-reports').textContent = 'See reports (' + total.toLocaleString() + ') ↓';
  $('as-of').textContent = 'Capture · ' + date(state.current.capturedAt);
  $('detail').scrollTop = 0;
}
$('clear-search').onclick = () => {
  applyFilters({});
  $('query').focus();
};
function renderRows(){if(!state.current)return;state.limit=50;
 const currentFilters = filters();
 const active = keys.filter(k => k !== 'query' && currentFilters[k]).map(k => {
   const input = $(k);
   const name = input.closest('label').firstChild.textContent;
   return name + ' · ' + (input.selectedOptions?.[0]?.textContent ?? input.value);
 });
 $('active-filters').hidden = !active.length;
 $('active-filters').firstElementChild.textContent = active.join(' / ');

 for (const button of $('quick-searches').children) {
   const match = keys.every(key => currentFilters[key] === (key === button.dataset.filter ? button.value : ''));
   button.setAttribute('aria-pressed', String(match));
 }
 const filtered=filterRows(state.rows,currentFilters);const rank={MAJOR:0,MODERATE:1,MINOR:2,UNKNOWN:3};filtered.sort((a,b)=>$('sort').value==='road'?label(a.event).localeCompare(label(b.event),undefined,{numeric:true}):$('sort').value==='severity'?(rank[a.event.severity]??4)-(rank[b.event.severity]??4)||Date.parse(b.event.updated)-Date.parse(a.event.updated):Date.parse(b.event.updated)-Date.parse(a.event.updated));state.filtered=filtered;$('result-count').textContent=`${filtered.length.toLocaleString()} of ${state.rows.length.toLocaleString()} records · ${date(state.current.capturedAt)}`;renderList();if(!filtered.some(r=>r.event.id===state.selected))state.selected=filtered[0]?.event.id??null;roadMap.update(filtered,state.selected,state.config?.map);renderDetail();highlight();}
const changeLabel={appeared:'Appeared',changed:'Changed',unchanged:'Unchanged',absent:'No longer in capture',baseline:'First observation'};
function renderList(){const list=$('event-list');list.replaceChildren();if(!state.filtered.length){
 const empty = create('div', undefined, 'empty');
 empty.append(create('p', 'No events match this view. Try another road or choose a different capture.'));
 const back = create('a', 'Edit search');
 back.href = '#query';
 const clear = create('button', 'Clear all filters', 'secondary');
 clear.type = 'button';
 clear.addEventListener('click', () => { applyFilters({}); $('query').focus(); });
 empty.append(back, clear);
 list.append(empty);
}for(const row of state.filtered.slice(0,state.limit)){const e=row.event;const b=create('button',undefined,'event-card');b.type='button';b.dataset.event=e.id;b.setAttribute('aria-pressed',String(state.selected===e.id));const top=create('div',undefined,'event-top');top.append(create('span',words(e.event_type),'eyebrow'),create('span',(province==='bc'?words(e.severity??'unknown'):e.id.includes('/projects/')?'Project':'511 event'),`badge ${String(e.severity).toLowerCase()}`));b.append(top,create('h3',label(e)),create('p',e.description||'No description supplied.'));const meta=create('div',undefined,'event-meta');meta.append(create('span',(e.areas??[]).map(a=>a.name).filter(Boolean).join(' · ')||publisher),create('span',`Updated ${date(e.updated)}`));b.append(meta);if(row.change!=='baseline'&&row.change!=='unchanged')b.append(create('span',changeLabel[row.change],`badge ${row.change}`));b.addEventListener('click',()=>selectEvent(e.id));list.append(b);}$('more').hidden=state.filtered.length<=state.limit;}
function highlight(){for(const n of document.querySelectorAll('[data-event]'))n.setAttribute('aria-pressed',String(n.dataset.event===state.selected));roadMap.select(state.selected);}
function addLink(parent,text,url){if(!url)return;const a=create('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);}
function dlRow(dl,key,value){const wrap=create('div');wrap.append(create('dt',key),create('dd',value));dl.append(wrap);}
function renderDetail(){updateBrowse();state.historyToken++;const panel=$('detail');panel.replaceChildren();const row=state.filtered.find(r=>r.event.id===state.selected);if(!row){const d=create('div',undefined,'detail-placeholder');d.append(create('h3','Every update has a trail.'),create('p','Select a matching event to inspect its dated source record.'));panel.append(d);return;}const e=row.event;panel.append(create('p','EVENT RECEIPT / '+publisher,'eyebrow'),create('span',province==='bc'?`${words(e.status)} · ${words(e.severity??'unknown')}`:'In published layer','badge'),create('h3',label(e)),create('p',e.id,'event-id'));const links=create('div',undefined,'links');
const self=new URL(location.href);
self.search=new URLSearchParams({q:e.id});
self.hash='explorer';
if(!$('capture-select').value.startsWith('import-'))addLink(links,'Find ID in latest capture',self.href);addLink(links,province==='bc'?'Official event JSON ↗':'Published 511 layer ↗',sourceLink(e));addLink(links,'OpenStreetMap ↗',mapLink(e));panel.append(links);if(eventGeometry(e)){const show=create('button','Show on this map ↑','secondary');show.addEventListener('click',()=>roadMap.reveal(e.id));panel.append(show);}if(row.change==='absent')panel.append(create('p','This ID is absent from the selected capture. The last known record is shown below. Absence does not confirm that the road reopened.','change-note'));if(row.change==='appeared')panel.append(create('p','This event appeared between these captures. It may have been published earlier; the source’s creation time is shown below.','change-note'));if(row.change==='changed')panel.append(create('p',`Changed since ${date(state.previous.capturedAt)}: ${row.fields.map(words).join(', ')}.`,'change-note'));panel.append(create('p',e.description||'No description supplied.'));const dl=create('dl');dlRow(dl,'Observed',date(row.change==='absent'?state.previous.capturedAt:state.current.capturedAt));dlRow(dl,province==='bc'?'Source created':'Reported date',date(e.created));dlRow(dl,'Source updated',date(e.updated));dlRow(dl,'Event type',words(e.event_type));if(province==='bc')dlRow(dl,'Area',(e.areas??[]).map(a=>a.name).join(' · ')||'Not supplied');panel.append(dl);if(e.roads?.length){panel.append(create('h4','Reported road state'));const ul=create('ul');for(const r of e.roads){const parts=[r.name,words(r.state??'state not supplied'),r.direction&&words(r.direction),r.from&&`from ${r.from}`,r.to&&`to ${r.to}`].filter(Boolean);ul.append(create('li',parts.join(' · ')));}panel.append(ul);}const notes=timingNotes(e);if(notes.length){panel.append(create('h4','Timing notes · source wording'));const n=create('div',undefined,'timing');notes.forEach(s=>n.append(create('p',s)));panel.append(n);}if(e.schedule){panel.append(create('h4','Published schedule'));const ul=create('ul');for(const interval of e.schedule.intervals??[]){const [start,end]=String(interval).split('/');ul.append(create('li',`${start||'Open start'} → ${end||'No end supplied'}`));}if(ul.children.length)panel.append(ul);if(e.schedule.recurring_schedules||e.schedule.recurring_schedule)panel.append(create('pre',JSON.stringify(e.schedule.recurring_schedules??e.schedule.recurring_schedule,null,2)));panel.append(create('p','Schedule values are preserved as supplied. A missing offset has no implied browser timezone. A scheduled end is not an observed reopening.','notice'));}if(row.before&&row.fields.length){const details=create('details');details.append(create('summary','Compare changed source fields'));for(const key of row.fields){details.append(create('h4',words(key)),create('p','Earlier'),create('pre',typeof row.before[key]==='string'?row.before[key]:JSON.stringify(row.before[key]??null,null,2)),create('p','Selected capture'),create('pre',typeof e[key]==='string'?e[key]:JSON.stringify(e[key]??null,null,2)));}panel.append(details);}panel.append(create('h4','Event history'));const history=create('div');history.append(create('p','Load retained observations for this ID. Repeated records show when a report was still present; they are not new source updates.','notice'));const button=create('button',`Load last ${Math.min(state.config.historyCaptureLimit,state.manifest.captures.length)} captures`,'secondary');button.addEventListener('click',()=>loadHistory(e.id,history,button));history.append(button);panel.append(history);const raw=create('details');raw.append(create('summary',province==='bc'?'Original event fields':'Adapted event and source attributes'),create('pre',JSON.stringify(e,null,2)));panel.append(raw);}
async function loadHistory(id,holder,button){const token=state.historyToken;button.disabled=true;button.textContent='Reading retained captures…';try{const entries=state.manifest.captures.slice(0,state.config.historyCaptureLimit);const captures=[];for(const entry of entries)captures.push(await capture(entry.file));if(token!==state.historyToken)return;holder.replaceChildren();holder.append(create('p',`${captures.length} most recent retained captures. ${state.manifest.captures.length>captures.length?'Expand historyCaptureLimit in config.json for a longer view.':''}`,'notice'));for(const c of captures){const event=c.events.find(e=>e.id===id);const item=create('div',undefined,'history-item');item.append(create('b',date(c.capturedAt)));if(canonical(c.scope)!==canonical(state.current.scope))item.append(create('p','Different collection scope · not compared.'));else if(!event)item.append(create('p','Not present in this capture · reopening unconfirmed.'));else{item.append(create('p',`${words(event.status)}${event.severity?' · '+words(event.severity):''} · source updated ${date(event.updated)}`));const notes=timingNotes(event);if(notes.length)notes.forEach(n=>item.append(create('p',n)));else item.append(create('p',event.description||'No description supplied.'));}holder.append(item);}}catch(err){button.disabled=false;button.textContent='Retry loading history';message(err.message);}}
function readWatches(){try{const parsed=JSON.parse(localStorage.getItem(watchKey)??'[]');state.watches=Array.isArray(parsed)?parsed.filter(v=>v&&typeof v==='object'&&keys.every(k=>typeof v[k]==='string')).slice(0,12):[];}catch{state.watches=[];}renderWatches();}
function renderWatches(){$('watch-list').replaceChildren();state.watches.forEach((w,i)=>{const wrap=create('div',undefined,'watch-item');const text=[w.query,w.road,w.area,w.severity,w.type,w.status,w.since,w.change].filter(Boolean).join(' · ')||'All roads';const apply=create('button',`☆ ${text}`);apply.addEventListener('click',()=>applyFilters(w));const remove=create('button','×');remove.setAttribute('aria-label',`Remove saved view ${text}`);remove.addEventListener('click',()=>{state.watches.splice(i,1);saveWatches();});wrap.append(apply,remove);$('watch-list').append(wrap);});}
function saveWatches(){try{localStorage.setItem(watchKey,JSON.stringify(state.watches));renderWatches();}catch{message('Browser storage is unavailable. Filters still work for this visit.');}}
async function boot(refresh=false){$('refresh').disabled=true;try{const [config,manifest,regions]=await Promise.all([json(new URL('./config.json',import.meta.url),{cache:'no-store'}),json(new URL('index.json',base),{cache:'no-store'}),json(new URL('./provinces.json',import.meta.url))]);
const region=regions[province];
if(province!=='bc'){
 config.quickSearches=region.quickSearches;
 config.defaultFilters={};
 config.map.initialCenter=region.center;
}
if(!manifest||manifest.schemaVersion!==1||!Array.isArray(manifest.captures)||!manifest.captures.length||manifest.captures.some(e=>!safeFile(e.file)||!Number.isFinite(Date.parse(e.capturedAt))))throw Error('No valid saved capture is available yet. Run the collection workflow or import a Road Pulse JSON capture.');state.config=config;state.config.historyCaptureLimit=Math.max(1,Math.min(120,Number(config.historyCaptureLimit)||24));state.manifest=manifest;captureSelectors();await selectCapture($('capture-select').value);if(!refresh){const query=new URLSearchParams(location.search).get('q');
const route=new URLSearchParams(location.search).get('highway');
applyFilters({...config.defaultFilters,...(query?{query}:{}),...(province==='bc'&&/^[15]$/.test(route)?{road:'=Highway '+route}:{})});readWatches();}message(refresh?'Loaded the latest published capture. “Collect now” starts a new collection in GitHub.':'');}catch(err){message(`${err.message} ${state.current?'Your previous view is unchanged.':''}`);$('result-count').textContent=state.current?$('result-count').textContent:'Saved data could not be loaded.';}finally{$('refresh').disabled=false;}}
for(const k of keys)$(k).addEventListener(k==='query'||k==='road'?'input':'change',renderRows);$('sort').addEventListener('change',renderRows);$('reset').addEventListener('click',()=>applyFilters({}));$('refresh').addEventListener('click',()=>boot(true));$('more').addEventListener('click',()=>{state.limit+=50;renderList();});$('save-watch').addEventListener('click',()=>{const f=filters();if(!state.watches.some(w=>canonical(w)===canonical(f))){state.watches.push(f);state.watches=state.watches.slice(-12);saveWatches();}});$('capture-select').addEventListener('change',async()=>{try{await selectCapture($('capture-select').value);message('');}catch(e){message(e.message);}});$('compare-select').addEventListener('change',async()=>{try{state.previous=$('compare-select').value?await capture($('compare-select').value):null;renderCapture();message('');}catch(e){message(e.message);}});$('save-json').addEventListener('click',()=>{if(state.current)download(`roadpulse-${province}-${state.current.capturedAt.slice(0,10)}.json`,JSON.stringify(state.current,null,2),'application/json');});$('save-csv').addEventListener('click',()=>{if(state.current)download(`roadpulse-results-${state.current.capturedAt.slice(0,10)}.csv`,csv(state.filtered,state.current.capturedAt),'text/csv;charset=utf-8');});$('import-button').addEventListener('click',()=>$('import').click());$('import').addEventListener('change',async event=>{const file=event.target.files[0];if(!file)return;try{if(file.size>30_000_000)throw Error('Capture files must be under 30 MB.');const imported=validateCapture(JSON.parse(await file.text()),province);const key=`import-${Date.now()}.json`;state.cache.set(key,imported);state.config??={staleHours:12,historyCaptureLimit:24};state.manifest.captures.push({file:key,capturedAt:imported.capturedAt,count:imported.events.length,scope:imported.scope});state.manifest.captures.sort((a,b)=>Date.parse(b.capturedAt)-Date.parse(a.capturedAt));captureSelectors(key);await selectCapture(key);message('Imported for this visit only. The file was not uploaded.');}catch(e){message(`${e.message} Your previous capture is unchanged.`);}finally{event.target.value='';}});
boot();
