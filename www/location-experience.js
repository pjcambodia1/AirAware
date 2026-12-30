/* AirAware customer location controls. No changes to wellness math or wearables. */
(function(root){
'use strict';
const KEY='airawareHomeLocationV1';
let home=null,active=null,pending=null,sequence=0,searchPurpose='other',started=false;
const $=id=>document.getElementById(id);
function validCity(x){return !!x&&typeof x.city==='string'&&!!x.city.trim()&&typeof x.country==='string'&&!!x.country.trim();}
function savedHome(storage){
  try{const d=JSON.parse(storage.getItem(KEY)||'null');if(d&&(d.kind==='gps'||(d.kind==='city'&&validCity(d))))return d;}catch(_){}
  try{const d=JSON.parse(storage.getItem('airawarePresetCity')||'null');if(validCity(d))return {kind:'city',city:d.city,stateRegion:d.stateRegion||'',country:d.country,label:[d.city,d.stateRegion,d.country].filter(Boolean).join(', ')};}catch(_){}
  return null;
}
function safeSave(x){try{localStorage.setItem(KEY,JSON.stringify(x));if(x.kind==='city')localStorage.setItem('airawarePresetCity',JSON.stringify({city:x.city,stateRegion:x.stateRegion||'',country:x.country}));}catch(_){}}
function shortCity(x){return x?.kind==='gps'?'GPS home':(x?.city?[x.city,x.country].filter(Boolean).join(', '):x?.label||'Not set');}
function setText(id,v){const el=$(id);if(el)el.textContent=v;}
function show(id,value){const el=$(id);if(el)el.hidden=!value;}
function openChooser(open=true){const el=$('aaLocationChooser');if(el)el.open=open;}
function update(){
  const name=active?.label||(home?'Ready to load '+shortCity(home):'Choose your location');
  setText('aaViewingCity',name);
  const role=active?.role==='home'?'Home':active?.role==='here'?'Phone GPS':active?.role==='other'?'Exploring another place':'Not yet selected';
  const state=active?.loading?'Loading '+role.toLowerCase()+'…':active?.verified?role+' · Verified atmosphere':role+' · Select to load';
  setText('aaViewingMode',state);
  setText('aaHomeName',home?' · '+shortCity(home):' · Set home');
  show('aaReturnHomeBtn',!!home&&active?.role!=='home');
  show('aaSaveHomeBtn',!!active?.verified&&(active.role!=='home'||!home));
  show('aaHomeSetup',!home);
  setText('aaLocationHelp',home?'Home stays saved when you explore another city.':'First choose your usual home city or GPS. You can explore elsewhere at any time.');
}
function notify(s){setText('aaLocationStatus',s);}
function begin(role,label){
  const id=++sequence;pending={id,role,label};
  active={role,label,verified:false,loading:true,kind:null};
  window.AirAwareLocationBridge?.prepare?.(label);
  update();notify('Checking '+label+'…');
  return id;
}
function completeSelection(id,coords,kind,extra={}){
  if(sequence!==id)return Promise.resolve();
  pending={id,role:active.role,kind,coords,extra};
  active={role:active.role,label:coords.label,kind,coords,parts:extra,verified:false,loading:true};
  update();
  return window.AirAwareLocationBridge.select(coords,kind,active.role);
}
async function chooseGps(role='here'){
  const id=begin(role,'phone GPS location');
  try{const coords=await window.AirAwareLocationBridge.gps();if(id!==sequence)return;
    await completeSelection(id,coords,'gps');
  }catch(e){if(id===sequence)onFailed(e?.message||'GPS unavailable');}
}
async function chooseCity(parts,role='other',cached=null){
  const title=[parts.city,parts.stateRegion,parts.country].filter(Boolean).join(', ');
  const id=begin(role,title);
  try{const coords=cached&&Number.isFinite(Number(cached.lat))&&Number.isFinite(Number(cached.lon))?
      {...cached,label:cached.label||title}:await window.AirAwareLocationBridge.search(parts.city,parts.stateRegion,parts.country);
    if(id!==sequence)return;
    await completeSelection(id,coords,'city',parts);
  }catch(e){if(id===sequence)onFailed(e?.message||'Location not found');}
}
function goHome(){
  if(!home){openChooser();notify('Set your usual home using GPS or a city name.');return;}
  openChooser(false);
  if(home.kind==='gps'){
    if(Number.isFinite(home.lat)&&Number.isFinite(home.lon)){
      const id=begin('home',home.label||'GPS home');
      return completeSelection(id,{lat:home.lat,lon:home.lon,label:home.label||'GPS home'},'saved-gps');
    }
    return chooseGps('home');
  }
  return chooseCity({city:home.city,stateRegion:home.stateRegion||'',country:home.country},'home',home);
}
function openSearch(role='other'){
  searchPurpose=role;
  show('aaLocationSearch',true);openChooser(true);
  setText('aaSearchTitle',role==='home'?'Set your home city':'Check another place');
  setText('aaSearchSubmit',role==='home'?'Set Home & Check Weather':'Check this place');
  if(role==='home'&&home?.kind==='city'){
    $('aaSimpleCity').value=home.city;
    $('aaSimpleState').value=home.stateRegion||'';
    $('aaSimpleCountry').value=home.country;
  }
  $('aaSimpleCity')?.focus();
}
function search(){
  const parts={city:$('aaSimpleCity').value.trim(),stateRegion:$('aaSimpleState').value.trim(),country:$('aaSimpleCountry').value.trim()};
  if(!parts.city||!parts.country){notify('Please enter a city and country.');return;}
  show('aaLocationSearch',false);openChooser(false);
  return chooseCity(parts,searchPurpose);
}
function saveActiveAsHome(){
  if(!active?.verified)return notify('Please wait until the location is verified.');
  const c=active.coords,parts=active.parts||{};
  home=(active.kind==='gps'||active.kind==='saved-gps')?{kind:'gps',label:'GPS home',lat:c.lat,lon:c.lon}:{
    kind:'city',city:parts.city||c.city||c.label?.split(',')[0]||'',
    stateRegion:parts.stateRegion||c.stateRegion||'',country:parts.country||c.country||'',
    lat:c.lat,lon:c.lon,label:c.label
  };
  if(home.kind==='city'&&!validCity(home))return notify('City and country required before saving home.');
  safeSave(home);active.role='home';update();notify('Home saved: '+shortCity(home)+'. Other places will not replace it.');
}
function onLoaded(info){
  if(pending){
    if(!active||!active.loading||pending.id!==sequence)return;
    active={...active,label:info.label,verified:true,loading:false,coords:{...active.coords,label:info.label}};
    if(pending.role==='home')saveActiveAsHome();
    else{update();notify('Showing live conditions for '+info.label+'. Your home location is unchanged.');}
    pending=null;
  }else{
    // The older Advanced Location Settings may still be used by technical users.
    active={role:info.source==='gps'?'here':'other',kind:info.source==='gps'?'gps':'city',
      label:info.label,coords:{lat:info.lat,lon:info.lon,label:info.label},verified:true,loading:false,parts:null};
    update();notify('Showing verified conditions for '+info.label+'.');
  }
  openChooser(false);
}
function onFailed(message){
  if(active)active.loading=false;
  pending=null;update();openChooser(true);
  notify('Could not load this location: '+message+'. No previous-city readings are being shown.');
}
async function refreshCurrent(){
  if(!active?.verified){
    if(home)return goHome();
    throw new Error('Choose a location to refresh.');
  }
  if(active.role==='home' && (active.kind==='gps'||active.kind==='saved-gps'))return goHome();
  if(active.kind==='gps')return chooseGps('here');
  return chooseCity(active.parts&&validCity(active.parts)?active.parts:{
    city:active.label.split(',')[0],stateRegion:active.label.split(',')[1]?.trim()||'',
    country:active.label.split(',').at(-1)?.trim()||''},active.role,active.coords);
}
function startup(){
  if(started)return;
  started=true;home=savedHome(localStorage);update();
  if(home){notify('Refreshing your saved home location…');goHome();}
  else{openChooser(true);notify('First choose your usual home location. GPS or a city name works.');}
}
function init(){
  if(typeof document==='undefined'||!$('aaLocationChooser'))return;
  $('aaHomeBtn')?.addEventListener('click',goHome);
  $('aaHereBtn')?.addEventListener('click',()=>{openChooser(false);chooseGps('here')});
  $('aaOtherBtn')?.addEventListener('click',()=>openSearch('other'));
  $('aaSetGpsHome')?.addEventListener('click',()=>{openChooser(false);chooseGps('home')});
  $('aaSetCityHome')?.addEventListener('click',()=>openSearch('home'));
  $('aaReturnHomeBtn')?.addEventListener('click',goHome);
  $('aaSaveHomeBtn')?.addEventListener('click',saveActiveAsHome);
  $('aaLocationSearch')?.addEventListener('submit',e=>{e.preventDefault();search()});
  update();
}
root.AirAwareLocationExperience={startup,onLoaded,onFailed,refreshCurrent,chooseGps,chooseCity,goHome,openSearch,saveActiveAsHome,
  savedHome,validCity,shortCity,debugState:()=>({home,active,pending})};
if(typeof document!=='undefined'){
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
  else init();
}
})(window);
