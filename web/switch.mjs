const $=id=>document.getElementById(id);
let opened;
function render(){
  const view=new URL(location.href).searchParams.get('view');
  const washington=['washington','routes','work-zones'].includes(view);
  $('canada').hidden=washington;
  $('washington').hidden=!washington;
  $('ca-switch').setAttribute('aria-pressed',String(!washington));
  $('wa-switch').setAttribute('aria-pressed',String(washington));
  document.querySelector('.topbar a[href^="#"]').href=washington?'#wa-method':'#method';
  document.querySelector('.skip').href=washington?'#wa-heading':'#explorer';
  if(washington) {
    opened=view;
    import('./washington.mjs').then(m=>{if(!$('washington').hidden)m.show(opened);});
  }else {
    import('./app.mjs');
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
$('ca-switch').onclick=()=>change('');
$('wa-switch').onclick=()=>change(opened||'washington');
for(const b of document.querySelectorAll('[data-wa-view]')) b.onclick=()=>change(b.dataset.waView);
window.addEventListener('popstate',render);
render();
