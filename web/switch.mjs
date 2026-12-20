const $=id=>document.getElementById(id);
let opened;
function render(){
  const view=new URL(location.href).searchParams.get('view');
  const washington=['washington','routes','work-zones'].includes(view);
  const bc=document.body.dataset.province==='bc',archive=bc&&view==='history';
  $('history-switch').hidden=!bc;
  $('history-switch').setAttribute('aria-pressed',String(archive));
  $('highway-history').hidden=!archive;
  $('canada').hidden=washington||archive;
  $('washington').hidden=!washington;
  $('ca-switch').setAttribute('aria-pressed',String(!washington&&!archive));
  $('wa-switch').setAttribute('aria-pressed',String(washington));
  document.querySelector('.topbar a[href^="#"]').href=washington?'#wa-method':'#method';
  document.querySelector('.skip').href=washington?'#wa-heading':'#explorer';
  if(archive){
    document.querySelector('.topbar a[href^="#"]').href='#history-method';
    document.querySelector('.skip').href='#history-heading';
    import('./highways.mjs').then(m=>{if(!$('highway-history').hidden)m.show();});
  }else if(washington) {
    opened=view;
    import('./washington.mjs').then(m=>{if(!$('washington').hidden)m.show(opened);});
  }else {
    import('./app.mjs?v=parkway');
    window.dispatchEvent(new Event('resize'));
  }
}
function change(view){
  const url=new URL(location.href);
  if(view)url.searchParams.set('view',view);else url.searchParams.delete('view');
  url.hash='';
  if(url.href!==location.href)history.pushState(null,'',url);
  render();
}
$('history-switch').onclick=()=>change('history');
$('ca-switch').onclick=()=>change('');
$('wa-switch').onclick=()=>change(opened||'washington');
for(const b of document.querySelectorAll('[data-wa-view]')) b.onclick=()=>change(b.dataset.waView);
window.addEventListener('popstate',render);
render();
