(() => {
 'use strict';
 const sections=['home','care','hospitals','services','life','family','cases','plan','help','product','settings','profile','dentists','booking','visits','clinic','terms','privacy','copyright'];
 const aliases={appointments:'visit',navigation:'route',queue:'queue',preparation:'prepare'};
 const standalone=()=>!!window.DENTALX_DEMO_SINGLE_FILE||location.protocol==='file:';
 function read(){
  const slug=location.pathname.replace(/\/$/,'').split('/').pop();
  if(slug==='billing')return {route:'home'};
  if(slug==='facilities')return {route:'dentists'};
  if(slug==='appointments'||slug==='booking')return {route:'booking'};
  if(slug==='care'||slug==='preparation')return {route:'visits'};
  if((/^\/(?:demo\/)?[^/]+\/?$/.test(location.pathname))&&aliases[slug])return {route:'hospitals',tab:aliases[slug]};
  if((/^\/(?:demo\/)?[^/]+\/?$/.test(location.pathname))&&sections.includes(slug))return {route:slug};
  const hash=location.hash.slice(1),view=new URLSearchParams(location.search).get('view');if(hash==='hospitals'&&view==='visit')return {route:'booking'};if(hash==='hospitals'&&view==='prepare')return {route:'visits'};return {route:sections.includes(hash)?hash:'home',tab:new URLSearchParams(location.search).get('view')||undefined};
 }
 function href(route,tab){
  if(route==='billing')route='home';
  if(route==='care')route='visits';
  const name=route==='dentists'?'facilities':route==='hospitals'?(Object.keys(aliases).find(k=>aliases[k]===tab)||'navigation'):route;
  return standalone()?'#'+route:(name==='home'?'/':'/'+name);
 }
 function write(route,tab,replace=false,query){
  if(!sections.includes(route))return;
  const u=new URL(location.href),single=standalone();
  if(single){u.hash=route;if(route==='hospitals'&&tab==='queue')u.search='';if(tab)u.searchParams.set('view',tab);else u.searchParams.delete('view');}
  else {u.pathname=href(route,tab);u.hash='';if(route!=='hospitals'||tab==='queue')u.search='';else u.searchParams.delete('view');}
  if(query!==undefined){u.search='';for(const key of ['hospital','from','to','stepFree'])if(query[key]!==undefined&&query[key]!==null&&query[key]!=='')u.searchParams.set(key,String(query[key]));if(single&&tab)u.searchParams.set('view',tab);}
  if(u.href===location.href)return;
  history[replace?'replaceState':'pushState']({carevigate:true},'',u);
 }
 window.CarevigatePages=Object.freeze({read,href,push:(r,t,q)=>write(r,t,false,q),replace:(r,t,q)=>write(r,t,true,q),sections});
})();
