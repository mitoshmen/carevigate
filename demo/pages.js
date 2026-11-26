(() => {
 'use strict';
 const sections=['home','about','hospitals','services','life','family','cases','plan','help','product','settings','profile','dentists','billing','booking','visits','clinic','terms','privacy','copyright','owner','notifications','clinical'];
 const aliases={appointments:'visit',navigation:'route',queue:'queue',preparation:'prepare'};
 const standalone=()=>!!window.DENTALX_DEMO_SINGLE_FILE||location.protocol==='file:';
 function read(){
  const slug=location.pathname.replace(/\/$/,'').split('/').pop();
  if(location.pathname.startsWith('/demo/')&&aliases[slug])return {route:'hospitals',tab:aliases[slug]};
  if(location.pathname.startsWith('/demo/')&&sections.includes(slug))return {route:slug};
  const hash=location.hash.slice(1);return {route:sections.includes(hash)?hash:'home',tab:new URLSearchParams(location.search).get('view')||undefined};
 }
 function href(route,tab){
  const name=route==='hospitals'?(Object.keys(aliases).find(k=>aliases[k]===tab)||'appointments'):route;
  return standalone()?'#'+route:(name==='home'?'/demo/':'/demo/'+name);
 }
 function write(route,tab,replace=false){
  if(!sections.includes(route))return;
  const u=new URL(location.href);const url=href(route,tab);
  if(standalone()){u.hash=route;if(tab)u.searchParams.set('view',tab);else u.searchParams.delete('view');}
  else {u.pathname=url;u.hash='';if(route!=='hospitals')u.search='';else u.searchParams.delete('view');}
  if(u.href===location.href)return;
  history[replace?'replaceState':'pushState']({carevigate:true},'',u);
 }
 window.CarevigatePages=Object.freeze({read,href,push:(r,t)=>write(r,t),replace:(r,t)=>write(r,t,true),sections});
})();
