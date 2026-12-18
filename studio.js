'use strict';
const $=id=>document.getElementById(id), NS='http://www.w3.org/2000/svg', KEY='studio.v2.projects';
const uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const clone=o=>JSON.parse(JSON.stringify(o)), clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const palettes=[{name:'Éditorial premium',bg:'#f3eee4',ink:'#263b34',accent:'#a58b60',soft:'#ded5c4',font:'Georgia'},{name:'Impact nocturne',bg:'#111b29',ink:'#f5f2e9',accent:'#e9bf76',soft:'#25374a',font:'Arial'},{name:'Swiss design',bg:'#ffffff',ink:'#171717',accent:'#d43c31',soft:'#e8e8e8',font:'Arial'},{name:'Humaniste',bg:'#f1e7df',ink:'#51413b',accent:'#a34f39',soft:'#e4cfc0',font:'Georgia'},{name:'Data moderne',bg:'#eaf0f6',ink:'#183451',accent:'#157c83',soft:'#c9dae6',font:'Arial'}];
const page=(w=1600,h=900)=>({id:uid(),w,h,bg:'#f3eee4',objects:[]});
const fresh=()=>({version:2,id:uid(),name:'Sans titre',pages:[page()],active:0,updated:Date.now()});
let lastPress={id:null,t:0};let doc=fresh(),selected=null,undoStack=[],redoStack=[],zoom=1,grid=false,drag=null,saveTimer;
const images=new Map();let projectCache=[],dbPromise,writeQueue=Promise.resolve();
function el(tag,attrs={},text){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(text!=null)e.textContent=text;return e}
function svg(tag,attrs={},text){const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!=null)e.textContent=text;return e}
function button(text,fn,cls=''){const b=el('button',{type:'button',class:cls},text);b.onclick=fn;return b}
function current(){return doc.pages[doc.active]}
function obj(){return current().objects.find(o=>o.id===selected)}
function status(t){$('status').textContent=t}
function history(){undoStack.push(clone(doc));if(undoStack.length>60)undoStack.shift();redoStack=[]}
function changed(){doc.updated=Date.now();render();scheduleSave()}
function mutate(fn){history();fn();changed()}
function scheduleSave(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>save(false),500)}
function projects(){return projectCache}
function database(){if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open('studio-v2',1);req.onupgradeneeded=()=>{req.result.createObjectStore('projects',{keyPath:'id'});req.result.createObjectStore('assets',{keyPath:'id'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Base de données bloquée'))});return dbPromise}
function readAll(db,store){return new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function storeImage(src){if(!safeImage(src))throw Error('Image non autorisée');for(const [id,value] of images)if(value===src)return id;const id=uid();images.set(id,src);return id}
function imageSource(o){return images.get(o.assetId)||''}
function writeProject(snapshot){return database().then(db=>new Promise((resolve,reject)=>{const tx=db.transaction(['projects','assets'],'readwrite');const a=tx.objectStore('assets');for(const id of new Set(snapshot.pages.flatMap(p=>p.objects.filter(o=>o.type==='image').map(o=>o.assetId)))){const src=images.get(id);if(src)a.put({id,src})}tx.objectStore('projects').put(snapshot);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Transaction annulée'))}))}
function save(notify=true,strict=false){
 clearTimeout(saveTimer);
 const snapshot=clone(doc);
 projectCache=[snapshot,...projectCache.filter(p=>p.id!==snapshot.id)];
 renderProjects();
 // Serialiser la file et laisser les opérations critiques connaître l'échec réel.
 const pending=writeQueue.catch(()=>{}).then(()=>writeProject(snapshot)).then(()=>{
  try{localStorage.setItem('studio.v2.last',snapshot.id)}catch{}
  if(notify)status('Projet enregistré');
 }).catch(err=>{
  status('Sauvegarde impossible : exportez le projet en JSON');
  if(strict)throw err;
 });
 writeQueue=pending.catch(()=>{});
 return pending;
}
async function deleteProject(id){await writeQueue;const db=await database();await new Promise((resolve,reject)=>{const tx=db.transaction('projects','readwrite');tx.objectStore('projects').delete(id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});projectCache=projectCache.filter(p=>p.id!==id);renderProjects()}
function undo(){if(!undoStack.length)return;redoStack.push(clone(doc));doc=undoStack.pop();selected=null;changed()}
function redo(){if(!redoStack.length)return;undoStack.push(clone(doc));doc=redoStack.pop();selected=null;changed()}
function textObject(text,x,y,w,h,size,fill,font='Arial',weight=400){return{id:uid(),type:'text',x,y,w,h,text,size,fill,font,weight,align:'left',opacity:1,rotation:0,locked:false,hidden:false}}
function shape(type,x,y,w,h,fill){return{id:uid(),type,x,y,w,h,fill,opacity:1,rotation:0,locked:false,hidden:false}}
function color(v,f='#000000'){return typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:f}
function safeImage(v){return typeof v==='string'&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)&&v.length<8000000}
const fonts=['Arial','Georgia','Inter','Verdana','Courier New','Times New Roman'];
function normalizePage(p){if(!p||typeof p!=='object')throw Error('Page invalide');const q=page(clamp(Number(p.w)||1600,200,5000),clamp(Number(p.h)||900,200,5000));q.bg=color(p.bg,'#ffffff');if(!Array.isArray(p.objects)||p.objects.length>200)throw Error('Calques invalides');q.editorial=p.editorial===true;q.editorialKind=typeof p.editorialKind==='string'?p.editorialKind.slice(0,80):'';const idMap=new Map();q.objects=p.objects.map(o=>{if(!o||!['text','rect','ellipse','line','image'].includes(o.type))throw Error('Type de calque inconnu');const a=shape(o.type,clamp(Number(o.x)||0,-5000,10000),clamp(Number(o.y)||0,-5000,10000),clamp(Number(o.w)||100,1,10000),clamp(Number(o.h)||100,1,10000),color(o.fill));a.opacity=clamp(Number.isFinite(Number(o.opacity))?Number(o.opacity):1,0,1);a.rotation=clamp(Number(o.rotation)||0,-360,360);a.locked=!!o.locked;a.hidden=!!o.hidden;
 a.photoSlot=o.photoSlot===true&&o.type==='rect';if(typeof o.id==='string')idMap.set(o.id,a.id);
 a.photoSource=o.photoSource===true&&o.type==='image';
 a.photoHintFor=typeof o.photoHintFor==='string'?o.photoHintFor.slice(0,120):null;
 a.editorialRole=['heading','pagination'].includes(o.editorialRole)?o.editorialRole:null;
 a.letterSpacing=clamp(Number(o.letterSpacing)||0,-.08,.12);if(o.type==='text'){a.text=String(o.text??'').slice(0,10000);a.size=clamp(Number(o.size)||40,8,500);a.font=fonts.includes(o.font)?o.font:'Arial';a.weight=Number(o.weight)>=800?800:Number(o.weight)>=600?700:400;a.align=['left','center','right'].includes(o.align)?o.align:'left'}if(o.type==='image'){if(safeImage(o.src))a.assetId=storeImage(o.src);else if(typeof o.assetId==='string'&&images.has(o.assetId))a.assetId=o.assetId;else throw Error('Image non autorisée ou absente')}if(o.type==='rect'||o.type==='image')a.radius=clamp(Number(o.radius)||0,0,Math.min(a.w,a.h)/2);if(o.type==='rect'||o.type==='ellipse'){a.fill2=color(o.fill2,a.fill);a.gradient=['linear','radial'].includes(o.gradient)?o.gradient:'none';a.angle=clamp(Number(o.angle)||0,-360,360)}if(o.type==='image'){a.fit=o.fit==='cover'?'cover':'contain'}if(o.type==='line')a.strokeWidth=clamp(Number(o.strokeWidth)||4,1,80);if(o.type==='line'){a.flipX=!!o.flipX;a.flipY=!!o.flipY}return a});for(const o of q.objects){if(o.photoHintFor)o.photoHintFor=idMap.get(o.photoHintFor)||null}return q}
function normalizeDoc(d){if(!d||!Array.isArray(d.pages)||!d.pages.length||d.pages.length>50)throw Error('Projet incompatible');const g=d.creativeBrief;const fields=['audience','goal','medium','mood'];const creativeBrief=g&&typeof g==='object'&&!Array.isArray(g)?Object.fromEntries(fields.map(k=>[k,String(g[k]||'').slice(0,100)])):null;return{version:2,id:uid(),name:String(d.name||'Projet importé').slice(0,120),author:String(d.author||'').slice(0,90),pages:d.pages.map(normalizePage),active:0,updated:Date.now(),creativeBrief}}
const measure=document.createElement('canvas').getContext('2d');
function lines(o){measure.font=(o.weight||400)+' '+o.size+'px '+o.font;const out=[];for(const paragraph of String(o.text).split('\n')){let line='';for(const word of paragraph.split(/\s+/)){const trial=line?line+' '+word:word;if(line&&measure.measureText(trial).width>o.w){out.push(line);line=word}else line=trial}out.push(line)}return out}
function drawObject(o,interactive){const g=svg('g',{transform:'translate('+o.x+' '+o.y+') rotate('+o.rotation+' '+o.w/2+' '+o.h/2+')',opacity:o.opacity});if(interactive){g.dataset.id=o.id;g.style.cursor=o.locked?'default':'move';g.append(svg('rect',{width:o.w,height:o.h,fill:'transparent','pointer-events':'all'}))}
let fill=o.fill;if((o.type==='rect'||o.type==='ellipse')&&['linear','radial'].includes(o.gradient)){const id='paint-'+uid(),defs=svg('defs'),rad=o.gradient==='radial',a=(o.angle||0)*Math.PI/180;const grad=rad?svg('radialGradient',{id,cx:'50%',cy:'50%',r:'70%'}):svg('linearGradient',{id,x1:(.5-Math.cos(a)*.5)*100+'%',y1:(.5-Math.sin(a)*.5)*100+'%',x2:(.5+Math.cos(a)*.5)*100+'%',y2:(.5+Math.sin(a)*.5)*100+'%'});grad.append(svg('stop',{offset:'0%','stop-color':o.fill}),svg('stop',{offset:'100%','stop-color':o.fill2||o.fill}));defs.append(grad);g.append(defs);fill='url(#'+id+')'}
if(o.type==='rect')g.append(svg('rect',{width:o.w,height:o.h,fill,rx:Math.min(o.radius||0,o.w/2,o.h/2)}));
if(o.type==='ellipse')g.append(svg('ellipse',{cx:o.w/2,cy:o.h/2,rx:o.w/2,ry:o.h/2,fill}));
if(o.type==='line')g.append(svg('line',{x1:o.flipX?o.w:0,y1:o.flipY?o.h:0,x2:o.flipX?0:o.w,y2:o.flipY?0:o.h,stroke:o.fill,'stroke-width':o.strokeWidth||4,'stroke-linecap':'round'}));
if(o.type==='image'){
 const radius=Math.min(o.radius||0,o.w/2,o.h/2);
 if(radius){
  const clipId='photo-clip-'+uid(),defs=svg('defs'),clip=svg('clipPath',{id:clipId});
  clip.append(svg('rect',{width:o.w,height:o.h,rx:radius}));
  defs.append(clip);g.append(defs);
  g.append(svg('image',{href:imageSource(o),width:o.w,height:o.h,preserveAspectRatio:o.fit==='cover'?'xMidYMid slice':'xMidYMid meet','clip-path':'url(#'+clipId+')'}));
 }else g.append(svg('image',{href:imageSource(o),width:o.w,height:o.h,preserveAspectRatio:o.fit==='cover'?'xMidYMid slice':'xMidYMid meet'}));
}
if(o.type==='text'){const anchor=o.align==='center'?'middle':o.align==='right'?'end':'start',x=o.align==='center'?o.w/2:o.align==='right'?o.w:0;const t=svg('text',{x,y:o.size,fill:o.fill,'font-family':o.font,'font-size':o.size,'font-weight':o.weight,'text-anchor':anchor,'letter-spacing':(o.letterSpacing||0)*o.size});lines(o).forEach((line,i)=>t.append(svg('tspan',{x,dy:i?o.size*1.22:0},line)));g.append(t)}
if(interactive&&o.id===selected){g.append(svg('rect',{width:o.w,height:o.h,fill:'none',stroke:'#28a9ff','stroke-width':2,'vector-effect':'non-scaling-stroke','stroke-dasharray':'5 3','pointer-events':'none'}));if(!o.locked){const h=svg('rect',{x:o.w-8,y:o.h-8,width:16,height:16,fill:'#28a9ff',stroke:'#fff','stroke-width':2});h.dataset.resize='1';h.style.cursor='nwse-resize';g.append(h)}}return g}
function draw(p,target,interactive=false){target.replaceChildren();target.setAttribute('viewBox','0 0 '+p.w+' '+p.h);target.append(svg('rect',{width:p.w,height:p.h,fill:p.bg}));if(interactive&&grid){const defs=svg('defs'),pat=svg('pattern',{id:'guide',width:40,height:40,patternUnits:'userSpaceOnUse'});pat.append(svg('path',{d:'M40 0H0V40',fill:'none',stroke:'#888888','stroke-opacity':.25,'stroke-width':1}));defs.append(pat);target.append(defs,svg('rect',{width:p.w,height:p.h,fill:'url(#guide)'}))}p.objects.filter(o=>!o.hidden).forEach(o=>target.append(drawObject(o,interactive)))}
function fit(){const p=current(),v=$('viewport');if(!v.clientWidth||!v.clientHeight)return;const mobile=window.matchMedia('(max-width:760px)').matches,pad=mobile?24:60;const width=Math.max(1,v.clientWidth-pad),height=Math.max(1,v.clientHeight-pad);const scale=Math.min(width/p.w,height/p.h)*zoom;$('stage').style.width=p.w*scale+'px';$('stage').style.height=p.h*scale+'px'}
function syncEditorialPagination(){
 const count=doc.pages.length;
 for(let i=0;i<count;i++){
  const p=doc.pages[i];if(!p.editorial)continue;
  const existing=p.objects.find(o=>o.editorialRole==='pagination');
  if(count<=1){if(existing)p.objects=p.objects.filter(o=>o.editorialRole!=='pagination');continue}
  if(existing){existing.text=String(i+1)+' / '+String(count);continue}
  const U=Math.min(p.w,p.h),m=U*.065,number=textObject(String(i+1)+' / '+String(count),
   p.w-m-U*.17,m*.53,U*.17,U*.033,U*.02,'#64748B','Inter',700);
  number.align='right';number.editorialRole='pagination';p.objects.push(number);
 }
}
function render(){syncEditorialPagination();const p=current();$('name').value=doc.name;draw(p,$('stage'),true);fit();renderProps();renderLayers();renderPages();$('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;const o=obj();['delete','duplicate','raise','lower'].forEach(id=>$(id).disabled=!o||o.locked);document.dispatchEvent(new CustomEvent('studio:render'))}
function select(id){selected=id;render()}
function field(parent,label,value,type,fn,opts={}){const wrap=el('div',{class:'prop'}),l=el('label',{},label),i=el('input',{type,value,...opts});l.append(i);wrap.append(l);parent.append(wrap);i.addEventListener('change',()=>fn(type==='number'?Number(i.value):i.value));return i}
function selectField(parent,label,value,values,fn){const l=el('label',{},label),s=el('select');values.forEach(v=>s.append(el('option',{value:v},v)));s.value=value;l.append(s);parent.append(l);s.onchange=()=>fn(s.value)}
function renderProps(){const p=current(),o=obj(),root=$('props');root.replaceChildren();$('selection-title').textContent=o?({text:'Texte',rect:'Rectangle',ellipse:'Cercle',line:'Ligne',image:'Image'}[o.type]):'Document';if(!o){field(root,'Fond',p.bg,'color',v=>mutate(()=>p.bg=v));return}const change=(key,v)=>{if(!o.locked)mutate(()=>o[key]=v)};if(o.locked){root.append(el('p',{class:'muted'},'Calque verrouillé. Déverrouillez-le dans les calques.'));return}const pair=el('div',{class:'pair'});root.append(pair);for(const [k,l] of [['x','X'],['y','Y'],['w','Largeur'],['h','Hauteur']])field(pair,l,Math.round(o[k]),'number',v=>{if(Number.isFinite(v))change(k,clamp(v,k==='w'||k==='h'?1:-5000,10000))});field(root,'Rotation',o.rotation,'number',v=>change('rotation',clamp(v,-360,360)),{min:-360,max:360});field(root,'Opacité %',Math.round(o.opacity*100),'number',v=>change('opacity',clamp(v,0,100)/100),{min:0,max:100});if(o.type!=='image')field(root,'Couleur',o.fill,'color',v=>change('fill',v));if(o.type==='rect')field(root,'Rayon des angles',o.radius||0,'number',v=>change('radius',clamp(v,0,Math.min(o.w,o.h)/2)));if(o.type==='rect'||o.type==='ellipse'){selectField(root,'Remplissage',o.gradient||'none',['none','linear','radial'],v=>change('gradient',v));if(o.gradient&&o.gradient!=='none'){field(root,'Seconde couleur',o.fill2||o.fill,'color',v=>change('fill2',v));if(o.gradient==='linear')field(root,'Angle du dégradé',o.angle||0,'number',v=>change('angle',clamp(v,-360,360)))}}if(o.type==='image')selectField(root,'Cadrage',o.fit||'contain',['contain','cover'],v=>change('fit',v));if(o.type==='line'){field(root,'Épaisseur',o.strokeWidth||4,'number',v=>change('strokeWidth',clamp(v,1,80)));root.append(button('Inverser horizontalement',()=>change('flipX',!o.flipX)),button('Inverser verticalement',()=>change('flipY',!o.flipY)))}if(o.type==='text'){const l=el('label',{},'Contenu'),t=el('textarea',{rows:4});t.value=o.text;l.append(t);root.append(l);t.onchange=()=>change('text',t.value.slice(0,10000));field(root,'Taille',o.size,'number',v=>change('size',clamp(v,8,500)),{min:8,max:500});selectField(root,'Police',o.font,fonts,v=>change('font',v));selectField(root,'Graisse',String(o.weight),['400','700'],v=>change('weight',Number(v)));selectField(root,'Alignement',o.align,['left','center','right'],v=>change('align',v))}}
function renderLayers(){const root=$('layers');root.replaceChildren();[...current().objects].reverse().forEach(o=>{const r=el('div',{class:'layer'+(o.id===selected?' active':'')});r.append(button(o.type==='text'?(o.text.slice(0,28)||'Texte'):o.type,()=>select(o.id)),button(o.hidden?'Afficher':'Masquer',()=>mutate(()=>o.hidden=!o.hidden)),button(o.locked?'Ouvrir':'Bloquer',()=>mutate(()=>o.locked=!o.locked)));root.append(r)})}
function renderPages(){const r=$('pages');r.replaceChildren();doc.pages.forEach((p,i)=>r.append(button('Page '+(i+1),()=>{doc.active=i;selected=null;render();scheduleSave()},'page'+(i===doc.active?' active':''))))}
function add(type,src){const p=current();mutate(()=>{const w=p.w*.28,h=p.h*.18;const o=type==='text'?textObject('Votre texte',p.w*.1,p.h*.1,w,h,Math.round(p.w*.035),'#263b34'):shape(type,p.w*.1,p.h*.1,w,h,'#a58b60');if(src)o.assetId=storeImage(src);p.objects.push(o);selected=o.id})}
function remove(){const o=obj();if(!o||o.locked)return;mutate(()=>{current().objects=current().objects.filter(a=>a.id!==o.id);selected=null})}
function duplicate(){const o=obj();if(!o||o.locked)return;mutate(()=>{const n=clone(o);n.id=uid();n.x+=20;n.y+=20;current().objects.push(n);selected=n.id})}
function reorder(delta){const o=obj();if(!o||o.locked)return;const a=current().objects,i=a.indexOf(o),j=i+delta;if(j<0||j>=a.length)return;mutate(()=>{[a[i],a[j]]=[a[j],a[i]]})}
function point(e){const s=$('stage'),p=s.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(s.getScreenCTM().inverse())}
let pendingPhoto=null;
function promptPhoto(o){
 if(!o||o.locked||!(o.photoSlot||o.photoSource))return false;
 pendingPhoto={docId:doc.id,pageId:current().id,objectId:o.id};
 selected=o.id;status('Choisissez une photographie sur votre appareil.');$('photo-replace').click();
 return true;
}
window.studioOpenPhotoSlot=promptPhoto;
$('photo-replace').addEventListener('change',e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file||!pendingPhoto)return;
 const target=pendingPhoto;pendingPhoto=null;
 if(file.size>5500000){status('Image trop lourde : 5,5 Mo maximum.');return}
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)){status('Format accepté : PNG, JPG ou WebP.');return}
 const reader=new FileReader();
 reader.onload=()=>{
  if(!safeImage(reader.result)){status('Impossible de lire cette image.');return}
  if(doc.id!==target.docId||current().id!==target.pageId){status('Page modifiée : import annulé.');return}
  const slot=current().objects.find(o=>o.id===target.objectId);
  if(!slot||!(slot.photoSlot||slot.photoSource)){status('Cadre photo indisponible.');return}
  mutate(()=>{
   slot.type='image';slot.assetId=storeImage(reader.result);slot.fit='cover';
   slot.radius=Math.min(slot.radius||20,slot.w/2,slot.h/2);
   slot.photoSlot=false;slot.photoSource=true;
   current().objects=current().objects.filter(o=>o.photoHintFor!==slot.id);
   selected=slot.id;
  });
  status('Photo intégrée au cadre éditorial.');
  document.dispatchEvent(new CustomEvent('studio:asset-added'));
 };
 reader.onerror=()=>status('Lecture du fichier impossible.');
 reader.readAsDataURL(file);
});
$('stage').addEventListener('pointerdown',e=>{const g=e.target.closest('[data-id]');if(!g){select(null);return}let id=g.dataset.id;let target=current().objects.find(o=>o.id===id);if(target?.photoHintFor){id=target.photoHintFor;target=current().objects.find(o=>o.id===id)}
 if(target&&(target.photoSlot||target.photoSource)){e.preventDefault();promptPhoto(target);return}
 selected=id;const o=obj();if(!o||o.locked){render();return}const now=performance.now();if(o.type==='text'&&!e.target.dataset.resize&&lastPress.id===o.id&&now-lastPress.t<450){lastPress={id:null,t:0};drag=null;e.preventDefault();openInlineEditor(o);return}lastPress={id:o.id,t:now};const p=point(e);drag={id,start:p,x:o.x,y:o.y,w:o.w,h:o.h,resize:!!e.target.dataset.resize,original:clone(doc),moved:false};$('stage').setPointerCapture(e.pointerId);render()});
$('stage').addEventListener('pointermove',e=>{if(!drag)return;const o=obj(),p=point(e),dx=p.x-drag.start.x,dy=p.y-drag.start.y;if(!drag.moved&&Math.hypot(dx,dy)<2)return;drag.moved=true;const snap=v=>grid?Math.round(v/20)*20:Math.round(v);if(drag.resize){o.w=Math.max(20,snap(drag.w+dx));o.h=Math.max(20,snap(drag.h+dy))}else{o.x=snap(drag.x+dx);o.y=snap(drag.y+dy)}draw(current(),$('stage'),true)});
function openInlineEditor(o){if(!o||o.type!=='text'||o.locked||document.querySelector('.inline-editor'))return;if(window.studioMobileTextEdit?.(o))return;selected=o.id;render();const node=Array.from($('stage').querySelectorAll('[data-id]')).find(a=>a.dataset.id===o.id);const rect=node.getBoundingClientRect(),editor=el('textarea',{'aria-label':'Modifier le texte sur la page',class:'inline-editor'});editor.value=o.text;Object.assign(editor.style,{left:rect.left+'px',top:rect.top+'px',width:Math.max(120,rect.width)+'px',height:Math.max(65,rect.height)+'px',fontFamily:o.font,fontSize:Math.max(13,o.size*$('stage').getBoundingClientRect().width/current().w)+'px',fontWeight:o.weight,color:o.fill,background:current().bg});document.body.append(editor);let done=false;function finish(commit){if(done)return;done=true;const value=editor.value;editor.remove();if(commit&&value!==o.text)mutate(()=>o.text=value.slice(0,10000))}editor.onblur=()=>finish(true);editor.onkeydown=ev=>{if(ev.key==='Escape'){ev.preventDefault();finish(false)}else if(ev.key==='Enter'&&(ev.ctrlKey||ev.metaKey)){ev.preventDefault();finish(true)}};setTimeout(()=>{editor.focus();editor.select()},0)}
$('stage').addEventListener('dblclick',e=>{const g=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-id]');if(!g||!$('stage').contains(g))return;const o=current().objects.find(a=>a.id===g.dataset.id);if(!o||o.type!=='text'||o.locked)return;e.preventDefault();openInlineEditor(o)});
function endDrag(){if(!drag)return;if(drag.moved){lastPress={id:null,t:0};undoStack.push(drag.original);if(undoStack.length>60)undoStack.shift();redoStack=[];drag=null;changed()}else{drag=null;render()}}
$('stage').addEventListener('pointerup',endDrag);$('stage').addEventListener('pointercancel',endDrag);
function concept(brief,palette,variant,w,h){const p=page(w,h);p.bg=palette.bg;const a=p.objects,scale=Math.min(w/1600,h/900),m=w*.07;const raw=brief.trim().split(/\n+/).map(s=>s.trim()).filter(Boolean),title=(raw.shift()||'Votre idée prend forme').slice(0,120),body=(raw.length?raw:[ 'Une idée claire, une composition forte.']).slice(0,5);const tx=(s,x,y,ww,hh,size,c=palette.ink,weight=400,font='Arial')=>a.push(textObject(s,x,y,ww,hh,size,c,font,weight));const rect=(x,y,ww,hh,c)=>a.push(shape('rect',x,y,ww,hh,c));const circ=(x,y,ww,hh,c)=>a.push(shape('ellipse',x,y,ww,hh,c));
if(variant===0){tx(title,m,h*.13,w*.73,h*.25,Math.min(w*.06,h*.09),palette.ink,700,palette.font);rect(m,h*.43,w*.86,3,palette.accent);const rowH=h*.38/body.length;body.forEach((s,i)=>{tx(String(i+1).padStart(2,'0'),m,h*.48+i*rowH,w*.09,rowH,32*scale,palette.accent,700);tx(s,m+w*.11,h*.48+i*rowH,w*.75,rowH,Math.min(32*scale,rowH*.34),palette.ink)})}
else if(variant===1){const side=w*.34;circ(w*.61,h*.10,side,side,palette.soft);circ(w*.69,h*.17,side*.52,side*.52,palette.accent);tx(title,m,h*.15,w*.55,h*.29,Math.min(w*.065,h*.095),palette.ink,700,palette.font);const cols=Math.min(3,body.length),rows=Math.ceil(body.length/cols),cw=(w*.86-(cols-1)*w*.015)/cols,ch=h*.35/rows;body.forEach((s,i)=>{const x=m+i%cols*(cw+w*.015),y=h*.56+Math.floor(i/cols)*ch;rect(x,y,cw,ch-h*.012,palette.soft);tx(s,x+w*.018,y+h*.016,cw-w*.036,ch-h*.04,Math.min(28*scale,ch*.20),palette.ink,700)})}
else{rect(w*.57,0,w*.43,h,palette.ink);tx(title,m,h*.18,w*.45,h*.52,Math.min(w*.07,h*.105),palette.ink,700,palette.font);const rh=h*.77/body.length;body.forEach((s,i)=>{const y=h*.13+i*rh;tx(String(i+1).padStart(2,'0'),w*.61,y,w*.32,h*.06,24*scale,palette.accent,700);tx(s,w*.61,y+h*.055,w*.32,rh-h*.05,Math.min(28*scale,rh*.26),palette.bg)})}return p}
function applyPage(p){mutate(()=>{doc.pages[doc.active]=clone(p);selected=null});document.dispatchEvent(new CustomEvent('studio:composition-applied'))}
function preview(parent,p,label){const b=button('',()=>applyPage(p),'concept'),s=svg('svg',{viewBox:'0 0 '+p.w+' '+p.h});draw(p,s);b.append(s,el('strong',{},label));parent.append(b)}
function createConcepts(){const brief=$('brief').value;if(!brief.trim()){status('Ajoutez un brief');$('brief').focus();return}const [w,h]=$('format').value.split(',').map(Number),root=$('concept-list');root.replaceChildren();[0,1,2].forEach(i=>preview(root,concept(brief,palettes[i],i,w,h),palettes[i].name));status('3 compositions locales prêtes')}
function buildInfographic4Cols(){
 const W=1080,H=1220,p=page(W,H);p.bg='#FAF8F4';
 const addR=(x,y,w,h,fill,r=18)=>{const o=shape('rect',x,y,w,h,fill);o.radius=r;p.objects.push(o);return o};
 const addT=(t,x,y,w,h,sz,fill,wt=400,al='left')=>{const o=textObject(t,x,y,w,h,sz,fill,'Inter',wt);o.align=al;p.objects.push(o);return o};
 addT('GUIDE PRATIQUE 2026',48,32,340,26,16,'#5B647A',700);
 addT('ÉCOSYSTÈMES · OUTILS · USAGES',560,32,472,26,15,'#5B647A',600,'right');
 addT('4 piliers, 4 approches\nLequel est fait pour vous ?',48,70,760,124,48,'#0A1130',800);
 addT('Comparez chaque option selon vos usages réels pour décider plus vite.',48,200,720,44,19,'#334155',400);
 const cols=[
  {bg:'#FFF4EC',pill:'#FDE6D4',accent:'#D9531E',name:'Option 1',sub:'L’expert qui produit',pts:'• Point fort n°1\n• Exécution structurée\n• Projets exigeants',ideal:'Idéal pour : équipes et projets complexes.'},
  {bg:'#EEF9F4',pill:'#D5F0E3',accent:'#15803D',name:'Option 2',sub:'Le couteau suisse',pts:'• Polyvalence au quotidien\n• Création et synthèse\n• Prise en main rapide',ideal:'Idéal pour : usages variés et polyvalents.'},
  {bg:'#EFF6FF',pill:'#DBEAFE',accent:'#155EEF',name:'Option 3',sub:'La plateforme intégrée',pts:'• Connecté à vos outils\n• Données et projets\n• Travail collaboratif',ideal:'Idéal pour : équipes déjà équipées.'},
  {bg:'#F5F0FF',pill:'#E9D5FF',accent:'#6D28D9',name:'Option 4',sub:'Le choix souverain',pts:'• Confidentialité active\n• Contrôle des données\n• Déploiement maîtrisé',ideal:'Idéal pour : organisations sensibles.'}
 ];
 const gap=14,cw=(W-96-3*gap)/4,cy=264,ch=610;
 cols.forEach((c,i)=>{
  const x=48+i*(cw+gap);
  addR(x,cy,cw,ch,c.bg,20);
  addT(c.name,x+16,cy+22,cw-32,36,24,'#0A1130',800);
  addR(x+12,cy+70,cw-24,38,c.pill,10);
  addT(c.sub,x+18,cy+78,cw-36,26,14,c.accent,700,'center');
  addT(c.pts,x+16,cy+130,cw-32,290,16,'#1E293B',500);
  addR(x+12,cy+ch-136,cw-24,122,c.pill,14);
  addT(c.ideal,x+20,cy+ch-124,cw-40,104,14,'#0A1130',600);
 });
 addR(48,898,648,188,'#FFFFFF',20);
 addT('L’évolution\nclé',68,948,140,86,22,'#0A1130',800);
 [['2024','Répondre'],['2025','Assister'],['2026','Agir'],['2027','Orchestrer']].forEach(([yr,lb],i)=>{
  const tx=222+i*116;
  const dot=shape('ellipse',tx+34,932,14,14,i===2?'#D97706':'#94A3B8');p.objects.push(dot);
  addT(yr,tx,956,84,26,18,i===2?'#D97706':'#0A1130',800,'center');
  addT(lb,tx-8,988,100,48,14,'#475569',500,'center');
 });
 addR(712,898,320,188,'#0A1130',20);
 addT('« La bonne solution est celle qui correspond le mieux à votre façon de travailler. »',734,926,276,140,19,'#FFFFFF',600);
 addR(48,1110,984,68,'#FFF4EC',34);
 addT('Comparez les options sur vos usages réels avant de décider.',80,1130,920,34,20,'#0A1130',700,'center');
 return p;
}
function renderTemplates(){const r=$('templates');r.replaceChildren();preview(r,buildInfographic4Cols(),'Infographie 4 colonnes pastel (Guide)');palettes.forEach((p,i)=>preview(r,concept('Un message qui compte\nUne direction claire\nDes idées concrètes\nUn résultat mémorable',p,i%3,current().w,current().h),p.name))}
let projectOpening=false;
async function openSavedProject(p){
 if(projectOpening||p.id===doc.id)return;
 projectOpening=true;const main=document.querySelector('main'),header=document.querySelector('header');
 main.inert=true;header.inert=true;
 try{
  // Flush pending debounce and all queued IndexedDB writes before changing doc.
  await save(false,true);
  const d=normalizeDoc(p);d.id=p.id;d.active=clamp(Number(p.active)||0,0,d.pages.length-1);
  doc=d;selected=null;undoStack=[];redoStack=[];render();
  try{localStorage.setItem('studio.v2.last',d.id)}catch{}
  status('Projet ouvert');document.dispatchEvent(new CustomEvent('studio:project-opened'));
 }catch(e){status('Changement annulé : sauvegarde du projet courant impossible. Exportez-le en JSON.')}
 finally{projectOpening=false;main.inert=false;header.inert=false}
}
function renderProjects(){
 const root=$('projects');root.replaceChildren();
 projects().forEach(p=>{
  const r=el('div',{class:'project'});
  r.append(
   button(p.name||'Sans titre',()=>{openSavedProject(p).catch(e=>status(e.message))},''),
   button('×',()=>{if(p.id===doc.id){status('Ouvrez un autre projet avant de supprimer celui-ci');return}if(!confirm('Supprimer ce projet ?'))return;deleteProject(p.id).catch(e=>status(e.message))})
  );root.append(r);
 })
}

function audit(){const p=current(),issues=[];for(const o of p.objects.filter(o=>!o.hidden)){if(o.x<0||o.y<0||o.x+o.w>p.w||o.y+o.h>p.h)issues.push('Calque hors page : '+o.type);if(o.type==='text'){if(lines(o).length*o.size*1.22>o.h+o.size*.22)issues.push('Texte trop haut : '+o.text.slice(0,32));if(o.size<Math.min(p.w,p.h)*.018)issues.push('Texte potentiellement trop petit');if(lines(o).some(t=>{measure.font=o.weight+' '+o.size+'px '+o.font;return measure.measureText(t).width>o.w+1}))issues.push('Mot plus large que son cadre')}}const root=$('audit-result');root.replaceChildren(el('strong',{},Math.max(0,100-issues.length*10)+' / 100 · contrôle géométrique'));issues.forEach(i=>root.append(el('p',{},i)));if(!issues.length)root.append(el('p',{},'Aucun débordement détecté. Vérifiez le contraste et la hiérarchie visuelle.'))}
function command(){const c=$('command').value.trim().toLowerCase(),o=obj(),p=current();const hex=c.match(/#[0-9a-f]{6}\b/);if(c.includes('fond')&&hex)mutate(()=>p.bg=hex[0]);else if(c.includes('centrer')&&o&&!o.locked)mutate(()=>{o.x=(p.w-o.w)/2;o.y=(p.h-o.h)/2});else if(c.includes('couleur')&&hex&&o&&!o.locked)mutate(()=>o.fill=hex[0]);else if(c.includes('titre')&&c.includes('grand')){const t=p.objects.filter(x=>x.type==='text'&&!x.locked).sort((a,b)=>b.size-a.size)[0];if(t)mutate(()=>t.size=clamp(t.size*1.15,8,500))}else{status('Commande locale non reconnue : fond #hex, couleur #hex, centrer, titre plus grand');return}status('Modification appliquée');$('command').value=''}
function download(blob,name){const u=URL.createObjectURL(blob),a=el('a',{href:u,download:name});a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function portableDoc(){const d=clone(doc);for(const p of d.pages)for(const o of p.objects)if(o.type==='image'){o.src=imageSource(o);delete o.assetId}return d}
let fontCSSPromise;
function embeddedFonts(){if(!fontCSSPromise)fontCSSPromise=Promise.all([400,700].flatMap(weight=>['latin','latin-ext'].map(async subset=>{const res=await fetch('fonts/inter-'+subset+'-'+weight+'-normal.woff2');if(!res.ok)throw Error('Police Inter indisponible');const blob=await res.blob();const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)});const range=subset==='latin'?'U+0000-00FF,U+0131,U+0152-0153,U+2000-206F,U+20AC':'U+0100-024F,U+1E00-1EFF';return '@font-face{font-family:Inter; font-weight:'+weight+';src:url('+data+') format("woff2");unicode-range:'+range+'}'}))).then(a=>a.join('\n')).catch(e=>{fontCSSPromise=null;throw e});return fontCSSPromise}
async function serialized(p){await document.fonts.ready;const s=svg('svg',{width:p.w,height:p.h});draw(p,s);if(p.objects.some(o=>o.type==='text'&&o.font==='Inter'))s.prepend(svg('style',{},await embeddedFonts()));return new XMLSerializer().serializeToString(s)}
async function renderPng(p,ratio){await document.fonts.ready;const c=document.createElement('canvas');c.width=Math.round(p.w*ratio);c.height=Math.round(p.h*ratio);const ctx=c.getContext('2d');ctx.scale(ratio,ratio);ctx.fillStyle=p.bg;ctx.fillRect(0,0,p.w,p.h);for(const o of p.objects.filter(o=>!o.hidden)){ctx.save();ctx.translate(o.x+o.w/2,o.y+o.h/2);ctx.rotate(o.rotation*Math.PI/180);ctx.translate(-o.w/2,-o.h/2);ctx.globalAlpha=o.opacity;ctx.fillStyle=o.fill;ctx.strokeStyle=o.fill;if(['rect','ellipse'].includes(o.type)&&['linear','radial'].includes(o.gradient)){let g;if(o.gradient==='radial'){ctx.save();ctx.scale(o.w,o.h);g=ctx.createRadialGradient(.5,.5,0,.5,.5,.7);ctx.restore()}else{const a=(o.angle||0)*Math.PI/180;g=ctx.createLinearGradient(o.w*(.5-Math.cos(a)*.5),o.h*(.5-Math.sin(a)*.5),o.w*(.5+Math.cos(a)*.5),o.h*(.5+Math.sin(a)*.5))}g.addColorStop(0,o.fill);g.addColorStop(1,o.fill2||o.fill);ctx.fillStyle=g}if(o.type==='rect'){const rad=Math.min(o.radius||0,o.w/2,o.h/2);if(rad&&ctx.roundRect){ctx.beginPath();ctx.roundRect(0,0,o.w,o.h,rad);ctx.fill()}else ctx.fillRect(0,0,o.w,o.h)}else if(o.type==='ellipse'){ctx.beginPath();ctx.ellipse(o.w/2,o.h/2,o.w/2,o.h/2,0,0,Math.PI*2);ctx.fill()}else if(o.type==='line'){ctx.beginPath();ctx.lineWidth=o.strokeWidth||4;ctx.lineCap='round';ctx.moveTo(o.flipX?o.w:0,o.flipY?o.h:0);ctx.lineTo(o.flipX?0:o.w,o.flipY?0:o.h);ctx.stroke()}else if(o.type==='text'){ctx.font=o.weight+' '+o.size+'px '+o.font;if('letterSpacing' in ctx)ctx.letterSpacing=((o.letterSpacing||0)*o.size)+'px';ctx.textBaseline='alphabetic';ctx.textAlign=o.align;const x=o.align==='center'?o.w/2:o.align==='right'?o.w:0;lines(o).forEach((line,i)=>ctx.fillText(line,x,o.size+i*o.size*1.22))}else if(o.type==='image'){const img=new Image();img.src=imageSource(o);await img.decode();if(o.fit==='cover'||o.radius){ctx.beginPath();const radius=Math.min(o.radius||0,o.w/2,o.h/2);if(radius&&ctx.roundRect)ctx.roundRect(0,0,o.w,o.h,radius);else ctx.rect(0,0,o.w,o.h);ctx.clip()}const s=(o.fit==='cover'?Math.max:Math.min)(o.w/img.naturalWidth,o.h/img.naturalHeight);const w=img.naturalWidth*s,h=img.naturalHeight*s;ctx.drawImage(img,(o.w-w)/2,(o.h-h)/2,w,h)}ctx.restore()}return new Promise((resolve,reject)=>c.toBlob(blob=>blob?resolve(blob):reject(Error('Export PNG impossible')),'image/png'))}
async function exportFile(kind){await document.fonts.ready;const p=current(),name=doc.name.replace(/[^\p{L}\p{N}_-]+/gu,'-')||'studio';if(kind==='json')download(new Blob([JSON.stringify(portableDoc(),null,2)],{type:'application/json'}),name+'.json');if(kind==='svg')download(new Blob([await serialized(p)],{type:'image/svg+xml'}),name+'.svg');if(kind==='png'){const ratio=Math.min(2,8192/Math.max(p.w,p.h));download(await renderPng(p,ratio),name+'.png')}if(kind==='pdf'){const area=$('print-area');area.replaceChildren();doc.pages.forEach(p=>{const s=svg('svg',{width:p.w,height:p.h});draw(p,s);area.append(s)});window.print()}}

document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));document.querySelectorAll('[data-panel]').forEach(x=>x.hidden=x.dataset.panel!==b.dataset.tab);if(b.dataset.tab==='templates')renderTemplates();if(b.dataset.tab==='projects')renderProjects()});
document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>add(b.dataset.add));
$('add-text').onclick=()=>add('text');$('add-rect').onclick=()=>add('rect');$('delete').onclick=remove;$('duplicate').onclick=duplicate;$('raise').onclick=()=>reorder(1);$('lower').onclick=()=>reorder(-1);$('undo').onclick=undo;$('redo').onclick=redo;$('save').onclick=()=>save();$('name').onchange=()=>mutate(()=>doc.name=$('name').value.slice(0,120)||'Sans titre');$('concepts').onclick=createConcepts;$('audit').onclick=audit;$('apply-command').onclick=command;$('command').onkeydown=e=>{if(e.key==='Enter')command()};$('grid').onclick=()=>{grid=!grid;$('grid').setAttribute('aria-pressed',String(grid));render()};$('zoom').oninput=()=>{zoom=Number($('zoom').value)/100;$('zoom-label').textContent=$('zoom').value+'%';fit()};$('add-page').onclick=()=>mutate(()=>{if(doc.pages.length>=50)return;const p=current();doc.pages.push(page(p.w,p.h));doc.active=doc.pages.length-1;selected=null});$('duplicate-page').onclick=()=>mutate(()=>{if(doc.pages.length>=50)return;const p=clone(current());p.id=uid();p.objects.forEach(o=>o.id=uid());doc.pages.splice(doc.active+1,0,p);doc.active++;selected=null});$('delete-page').onclick=()=>{if(doc.pages.length>1&&confirm('Supprimer cette page ?'))mutate(()=>{doc.pages.splice(doc.active,1);doc.active=Math.max(0,doc.active-1);selected=null})};$('new').onclick=async()=>{if(projectOpening)return;projectOpening=true;try{await save(false,true);doc=fresh();selected=null;undoStack=[];redoStack=[];render();status('Nouveau projet');document.dispatchEvent(new CustomEvent('studio:project-opened'))}catch{status('Nouveau projet annulé : sauvegarde impossible. Exportez le projet courant en JSON.')}finally{projectOpening=false}};
$('image').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>5500000)throw Error('Image trop lourde (5,5 Mo max)');const reader=new FileReader();reader.onload=()=>{if(safeImage(reader.result)){add('image',reader.result);document.dispatchEvent(new CustomEvent('studio:asset-added'))}else status('Format image refusé')};reader.readAsDataURL(f)}catch(err){status(err.message)}e.target.value=''};
$('import').onchange=async e=>{const f=e.target.files[0];if(!f||projectOpening)return;projectOpening=true;try{if(f.size>20000000)throw Error('Projet trop volumineux');const d=normalizeDoc(JSON.parse(await f.text()));await save(false,true);doc=d;selected=null;undoStack=[];redoStack=[];changed()}catch(err){status('Import : '+err.message)}finally{projectOpening=false;e.target.value=''}};
$('export').onclick=()=>{$('export-dialog').returnValue='cancel';$('export-dialog').showModal()};$('export-dialog').addEventListener('close',()=>exportFile($('export-dialog').returnValue).catch(e=>status(e.message)));
document.addEventListener('keydown',e=>{if(e.target.closest('input,textarea,select,[contenteditable]')||$('export-dialog').open)return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo()}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo()}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save()}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate()}else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remove()}else if(e.key==='Escape')select(null)});
window.addEventListener('resize',fit);if(typeof ResizeObserver!=='undefined')new ResizeObserver(fit).observe($('viewport'));window.addEventListener('pagehide',()=>save(false));
async function initialize(){document.querySelector('main').inert=true;try{await Promise.all([document.fonts.load('400 20px Inter'),document.fonts.load('700 20px Inter')]);await document.fonts.ready;const db=await database();const [stored,assets]=await Promise.all([readAll(db,'projects'),readAll(db,'assets')]);assets.forEach(a=>{if(safeImage(a.src))images.set(a.id,a.src)});projectCache=stored;let legacy=[];try{legacy=JSON.parse(localStorage.getItem(KEY)||'[]')}catch{}if(Array.isArray(legacy)&&legacy.length){for(const p of legacy){if(projectCache.some(x=>x.id===p.id))continue;try{const d=normalizeDoc(p);d.id=p.id;d.active=clamp(Number(p.active)||0,0,d.pages.length-1);await writeProject(d);projectCache.push(d)}catch{status('Un ancien projet nécessite un export manuel')}}}const last=localStorage.getItem('studio.v2.last'),p=projectCache.find(x=>x.id===last)||projectCache[0];if(p){doc=normalizeDoc(p);doc.id=p.id;doc.active=clamp(Number(p.active)||0,0,doc.pages.length-1)}else doc.pages=[concept('Le design commence ici.\nUn message clair\nUne composition maîtrisée\nUne identité reconnaissable',palettes[0],1,1600,900)];status('Prêt')}catch(e){status('Initialisation : '+e.message)}finally{document.querySelector('main').inert=false;render();renderTemplates();renderProjects();document.dispatchEvent(new CustomEvent('studio:ready'))}}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>status('Mode hors ligne indisponible'));
initialize();
