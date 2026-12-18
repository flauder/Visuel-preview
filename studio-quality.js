/* Shared, deterministic checks. No browser APIs required. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StudioQuality=factory()})(globalThis,function(){
 'use strict';
 const hex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
 function luminance(c){if(!hex(c))return null;const a=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2]}
 function contrast(a,b){const x=luminance(a),y=luminance(b);return x===null||y===null?null:(Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
 function bounds(o){const r=(Number(o.rotation)||0)*Math.PI/180,c=Math.abs(Math.cos(r)),s=Math.abs(Math.sin(r)),w=o.w*c+o.h*s,h=o.w*s+o.h*c;return{x:o.x+(o.w-w)/2,y:o.y+(o.h-h)/2,w,h}}
 function inspect(pages,measure){
  const issues=[];
  if(!Array.isArray(pages))return issues;
  pages.forEach((p,index)=>{
   const add=(code,severity,o,message,fix)=>issues.push({page:index,id:o?.id||null,code,severity,message,fix:fix||null});
   const objects=(p.objects||[]).filter(o=>!o.hidden);
   if(!objects.length)add('empty','warning',null,'Page vide.');
   for(const o of objects){
    const b=bounds(o);
    if(b.x<-.5||b.y<-.5||b.x+b.w>p.w+.5||b.y+b.h>p.h+.5)add('bounds','error',o,'Élément en dehors de la page.');
    if(o.type!=='text')continue;
    if(!String(o.text||'').trim())add('blank','warning',o,'Bloc de texte vide.');
    const ratio=contrast(o.fill,p.bg),large=o.size>=24||(o.weight>=700&&o.size>=19);
    // Backgrounds and photos behind text may differ from the page background.
    const onShape=objects.slice(0,objects.indexOf(o)).some(q=>['rect','ellipse','image'].includes(q.type)&&q.x<o.x+o.w&&q.x+q.w>o.x&&q.y<o.y+o.h&&q.y+q.h>o.y);
    if(ratio!==null&&!onShape&&ratio<(large?3:4.5))add('contrast','error',o,'Contraste faible sur le fond ('+ratio.toFixed(1)+':1).','contrast');
    if(onShape)add('background','info',o,'Vérifier le contraste sur les éléments sous le texte.');
    if(o.size<Math.min(p.w,p.h)*.018)add('small','warning',o,'Texte potentiellement trop petit à la lecture mobile.');
    if(measure){const m=measure(o);if(m.height>o.h+1||m.width>o.w+1)add('overflow','error',o,'Texte trop grand pour son cadre.','fit')}
   }
  });return issues;
 }
 function safeFix(pages,issues,measure){
  const next=JSON.parse(JSON.stringify(pages));let count=0;
  for(const i of issues){if(!i.fix)continue;const p=next[i.page],o=p?.objects?.find(x=>x.id===i.id);if(!o||o.locked||o.type!=='text')continue;
   if(i.fix==='contrast'){const a=contrast('#000000',p.bg),b=contrast('#ffffff',p.bg);if(a!==null&&b!==null){o.fill=a>=b?'#000000':'#ffffff';count++}}
   if(i.fix==='fit'&&measure){const before=o.size;while(o.size>13){const m=measure(o);if(m.height<=o.h+1&&m.width<=o.w+1)break;o.size=Math.max(13,o.size-1)}if(o.size!==before)count++}
  }return{pages:next,count};
 }
 function command(text){
  const s=String(text||'').toLowerCase().trim(),h=s.match(/#[0-9a-f]{6}\b/);
  if(h&&/fond/.test(s))return{type:'background',value:h[0]};
  if(h&&/couleur/.test(s))return{type:'color',value:h[0]};
  if(/titre/.test(s)&&/grand|agrand/.test(s))return{type:'titleSize',value:1.15};
  if(/titre/.test(s)&&/petit|rédu|redu/.test(s))return{type:'titleSize',value:.87};
  if(/centr/.test(s))return{type:'center'};
  return null;
 }

 function plan(request,pages,active,selected,measure){
  const raw=String(request||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const scope=/toutes? (?:les? )?pages|tout (?:le )?document|tout le carrousel/.test(raw)?pages.map((_,i)=>i):[active];
  const hexColor=raw.match(/#[0-9a-f]{6}\b/),title=/titre|accroche|headline/.test(raw);
  const larger=/grand|agrand|gross|augment|plus visible/.test(raw),smaller=/petit|reduit|redui|diminu/.test(raw);
  const dark=/sombre|noir|nocturne|dark/.test(raw),light=/clair|ivoire|blanc|light/.test(raw);
  const polish=/profession|premium|moderne|elegant|sobre|harmoni|raffin/.test(raw)||/amelior.*(?:page|visuel|design|presentation|mise en page)/.test(raw);
  const center=/centr/.test(raw),colorRequest=/couleur|color|teinte/.test(raw),background=/fond|arriere.plan/.test(raw);
  const contrastRequest=/contraste|lisib|lisible/.test(raw);
  const ops=[],notes=[];
  const set=(page,id,key,value)=>{const p=pages[page],o=id?p.objects.find(x=>x.id===id):p;if(!o||o.locked||o[key]===value)return;ops.push({page,id,key,value})};
  const titleOf=p=>p.objects.filter(o=>o.type==='text'&&!o.hidden&&!o.locked).sort((a,b)=>Number(b.editorialRole==='heading')-Number(a.editorialRole==='heading')||(b.size||0)-(a.size||0))[0];
  const plainText=(p,o)=>!p.objects.slice(0,p.objects.indexOf(o)).some(q=>!q.hidden&&['rect','ellipse','image'].includes(q.type)&&q.x<o.x+o.w&&q.x+q.w>o.x&&q.y<o.y+o.h&&q.y+q.h>o.y);
  if(!((title&&(larger||smaller||center))||center||(hexColor&&(background||colorRequest||title))||(background&&(dark||light))||polish||contrastRequest))return null;
  for(const index of scope){
   const p=pages[index];if(!p)continue;
   const heading=titleOf(p),chosen=p.objects.find(o=>o.id===selected&&!o.hidden&&!o.locked);
   let bg=p.bg;
   if(hexColor&&background){bg=hexColor[0];set(index,null,'bg',bg)}
   else if(background&&(dark||light)){bg=dark?'#101820':'#FAF7F2';set(index,null,'bg',bg)}
   else if(polish){bg=dark?'#101820':'#FAF7F2';set(index,null,'bg',bg)}
   if((polish||contrastRequest||bg!==p.bg)&&hex(bg)){
    for(const o of p.objects.filter(o=>o.type==='text'&&!o.hidden&&!o.locked&&plainText(p,o))){
     const ink=contrast('#0A1130',bg)>=4.5?'#0A1130':'#FFFFFF';
     if(polish||contrast(o.fill,bg)<4.5)set(index,o.id,'fill',ink);
    }
    notes.push('Harmoniser les textes sur fond uni et préserver les textes superposés.');
   }
   if(title&&(larger||smaller)&&heading){
    let size=Math.max(8,Math.min(500,Math.round(heading.size*(larger?1.15:.87))));
    if(measure&&larger){while(size>heading.size){const m=measure({...heading,size});if(m.height<=heading.h+1&&m.width<=heading.w+1)break;size--}}
    if(size===heading.size)notes.push('Le titre ne peut pas grandir dans son cadre actuel.');
    set(index,heading.id,'size',size);
   }
   if(hexColor&&!background&&colorRequest||hexColor&&title&&!background){
    const target=title?heading:chosen;
    if(target&&target.type==='text')set(index,target.id,'fill',hexColor[0]);
    else notes.push('Sélectionnez un texte ou précisez « couleur du titre ».');
   }
   if(center){const target=title?heading:chosen;if(target){set(index,target.id,'x',(p.w-target.w)/2);set(index,target.id,'y',(p.h-target.h)/2)}else notes.push('Sélectionnez un calque à centrer.')}
  }
  return{ops,notes:[...new Set(notes)],scope};
 }
 function applyPlan(pages,plan){
  const next=JSON.parse(JSON.stringify(pages));
  for(const op of plan.ops){const p=next[op.page],target=op.id?p?.objects?.find(o=>o.id===op.id):p;if(!target||target.locked)continue;
   if(['bg','fill','size','x','y'].includes(op.key))target[op.key]=op.value;
  }return next;
 }
 return{contrast,inspect,safeFix,command,bounds,plan,applyPlan};
});
