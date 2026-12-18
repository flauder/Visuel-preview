'use strict';
/* Director's room: deterministic, editable compositions. No external API required. */
(()=>{
const get=id=>document.getElementById(id);
/* Editorial Executive — Signature Ivoire & Bleu Nuit (style carrousel LinkedIn). */
const EDITORIAL=Object.freeze({
 name:'Signature Ivoire & Bleu nuit',bg:'#FAF7F2',ink:'#0A1130',
 accent:'#155EEF',soft:'#F1ECE2',light:'#EBF1FF',muted:'#5B647A',
 font:'Inter',body:'Inter'
});
const PASTELS=Object.freeze(['#FFF4EC','#EEF9F4','#EFF6FF','#F5F0FF']);
const styles=[
 EDITORIAL,
 {...EDITORIAL,name:'Éditorial Blanc pur & Bleu électrique',bg:'#FFFFFF',soft:'#F2F4F8'},
 {...EDITORIAL,name:'Éditorial Contraste — titres affirmés',bg:'#FDFBF7',soft:'#EBF1FF'}
];
const layouts=[
 'Couverture éditoriale','Comparaison Avant / Après','Grille 4 piliers numérotés',
 'Boucle de décision','Cadre Photo Éditoriale + Thèse','Clôture & Question ouverte'
];
const style=()=>styles[Number(get('cinema-style').value)]||styles[0];
function art(p,s){
 const W=p.w,H=p.h,U=Math.min(W,H),objects=p.objects;
 function sh(type,x,y,w,h,fill,props={}){
  const v=Object.assign(shape(type,x,y,w,h,fill),props);objects.push(v);return v;
 }
 function rect(x,y,w,h,fill,props={}){return sh('rect',x,y,w,h,fill,props)}
 function circle(x,y,d,fill,props={}){return sh('ellipse',x,y,d,d,fill,props)}
 function line(x,y,w,h,fill=EDITORIAL.accent,props={}){return sh('line',x,y,Math.max(1,w),Math.max(1,h),fill,{strokeWidth:Math.max(2,U*.003),...props})}
 function txt(value,x,y,w,h,size,color=s.ink,weight=400,align='left',props={}){
  if(value===undefined||value===null||String(value)==='')return null;
  if(!(w>0&&h>0))throw Error('Zone de texte invalide.');
  const t=textObject(String(value),x,y,w,h,size,color,'Inter',weight);
  t.align=align;t.letterSpacing=weight>=700?-.035:0;
  Object.assign(t,props);
  // No hidden text: size changes are explicit and a truly impossible fit fails.
  const fits=()=>lines(t).length*t.size*1.22<=h+1&&lines(t).every(v=>measure.measureText(v).width<=w+1);
  while(t.size>13&&!fits())t.size=Math.max(13,Math.round((t.size-1)*.94));
  if(!fits())throw Error('Texte trop long pour un bloc éditorial : divisez le contenu ou ajoutez une page.');
  objects.push(t);return t;
 }
 return{W,H,U,sh,rect,circle,line,txt};
}
function buildCinema(cfg){
 const {title='',copy=[],layout=0,w,h,author='',pageNumber=1,pageCount=1,theme='',variant=0}=cfg;
 const s=cfg.style||EDITORIAL;
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<200||h<200)throw Error('Dimensions non valides.');
 if(copy.length>4)throw Error('Une slide ne peut contenir que quatre messages. Répartissez-les sur plusieurs pages.');
 const p=page(w,h);p.bg=s.bg;p.editorial=true;p.editorialKind=layouts[layout]||layouts[0];
 const a=art(p,s),{W,H,U,rect,circle,line,txt}=a;
 const m=U*.062,usable=W-2*m,pad=U*.025;
 const dark=EDITORIAL.ink,blue=EDITORIAL.accent,muted=EDITORIAL.muted;
 const titleY=H*.095,body=copy.filter(Boolean);
 const shortTheme=String(theme||title||'').trim().slice(0,54);
 function tag(value,x,y,width=usable,color=dark){return txt(value,x,y,width,U*.036,U*.023,color,700)}
 function heading(value,y=titleY,height=H*.175,size=U*.092){
  return txt(value,m,y,usable,height,size,dark,800,'left',{editorialRole:'heading'});
 }
 function note(value,x,y,width,height,size=U*.033,weight=700,color=dark){
  return txt(value,x,y,width,height,size,color,weight);
 }
 function field(x,y,ww,hh,fill=s.soft){return rect(x,y,ww,hh,fill,{radius:Math.min(22,U*.02)})}
 function indexLabel(n,x,y){
  circle(x,y,U*.058,dark);
  txt(String(n),x,y+U*.006,U*.058,U*.045,U*.026,'#FFFFFF',800,'center');
 }
 function segment(x1,y1,x2,y2){
  const dx=x2-x1,dy=y2-y1;
  // All object dimensions stay positive so import/export normalizers preserve arrows.
  const v=shape('line',Math.min(x1,x2),Math.min(y1,y2),Math.max(1,Math.abs(dx)),Math.max(1,Math.abs(dy)),blue);
  v.strokeWidth=Math.max(3,U*.005);v.flipY=dx*dy<0;p.objects.push(v);
 }
 function arrow(x1,y1,x2,y2){
  const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len;
  const ex=x2-ux*U*.018,ey=y2-uy*U*.018;
  segment(x1,y1,ex,ey);
  const sx=ex-ux*U*.016,sy=ey-uy*U*.016,vx=-uy*U*.014,vy=ux*U*.014;
  segment(sx+vx,sy+vy,x2,y2);segment(sx-vx,sy-vy,x2,y2);
 }
 // Author and pagination in crisp deep navy (editorial signature).
 tag(author||'',m,m*.48,usable*.69,dark);
 if(pageCount>1){
  const pagination=txt(pageNumber+' / '+pageCount,W-m-U*.17,m*.48,U*.17,U*.036,U*.023,dark,700,'right');
  if(pagination)pagination.editorialRole='pagination';
 }
 if(layout===0){
  const size=variant===1?U*.095:variant===2?U*.085:U*.104;
  heading(title,titleY,H*.19,size);
  const py=H*.30,ph=H*.47;
  const slot=rect(m,py,usable,ph,s.soft,{radius:Math.min(20,U*.018),photoSlot:true});
  txt('＋  Ajouter ou générer une photographie',m+pad,py+ph*.44,usable-2*pad,ph*.12,U*.030,muted,600,'center',{photoHintFor:slot.id});
  if(body.length)note(body.join('\n'),m,H*.80,usable,H*.11,U*.034,700,dark);
  if(shortTheme)txt(shortTheme,m,H-m*.82,usable*.70,U*.036,U*.023,dark,700,'left');
  if(pageCount>1)txt('Glissez →',W-m-U*.23,H-m*.82,U*.23,U*.04,U*.025,blue,700,'right');
 }else if(layout===1){
  heading(title,titleY,H*.17,U*.084);
  const gap=U*.024,cw=(usable-gap)/2,y=H*.29,bh=H*.55;
  const cols=[body.filter((_,i)=>i%2===0),body.filter((_,i)=>i%2===1)];
  ['AVANT','APRÈS'].forEach((label,i)=>{
   const x=m+i*(cw+gap);
   field(x,y,cw,bh,i?s.light:'#FFFFFF');
   txt(label,x+pad,y+pad,cw-2*pad,U*.05,U*.034,i?blue:dark,800);
   const entries=cols[i];const entryH=(bh-U*.15)/Math.max(1,entries.length);
   entries.forEach((v,j)=>{
    const yy=y+U*.115+j*entryH;
    rect(x+pad,yy+U*.005,U*.031,U*.031,i?'#FFFFFF':s.soft,{radius:Math.max(2,U*.004)});
    if(i){
     line(x+pad+U*.006,yy+U*.020,U*.008,U*.008,blue,{strokeWidth:Math.max(3,U*.004)});
     line(x+pad+U*.014,yy+U*.028,U*.013,-U*.019,blue,{strokeWidth:Math.max(3,U*.004)});
    }
    note(v,x+pad+U*.047,yy,cw-2*pad-U*.047,Math.max(U*.08,entryH-U*.014),U*.028,400,dark);
   });
  });
  if(shortTheme)tag(shortTheme,m,H-m*.72,usable*.8,muted);
 }else if(layout===2){
  heading(title,titleY,H*.17,U*.086);
  const gap=U*.024,cw=(usable-gap)/2,ch=H*.275,top=H*.29;
  body.forEach((v,i)=>{
   const x=m+(i%2)*(cw+gap),y=top+Math.floor(i/2)*(ch+gap);
   field(x,y,cw,ch,PASTELS[i%PASTELS.length]);
   indexLabel(i+1,x+pad,y+pad);
   note(v,x+pad,y+pad+U*.078,cw-2*pad,ch-U*.105,U*.032,700,dark);
  });
  if(shortTheme)tag(shortTheme,m,H-m*.72,usable*.8,muted);
 }else if(layout===3){
  heading(title,titleY,H*.16,U*.084);
  // Crisp white stage band in the middle of the warm ivory canvas.
  rect(0,H*.265,W,H*.56,'#FFFFFF',{radius:0});
  const cx=W*.5,cy=H*.51,r=U*.125;
  circle(cx-r,cy-r,r*2,dark);
  txt('Objectif\nde la mission',cx-r+U*.012,cy-r+U*.052,2*r-U*.024,U*.15,U*.035,'#FFFFFF',700,'center');
  const arms=[
   {label:'Planifier',x:cx,y:cy-r-U*.095},
   {label:'Agir',x:cx+r+U*.125,y:cy},
   {label:'Vérifier',x:cx,y:cy+r+U*.095},
   {label:'Corriger',x:cx-r-U*.135,y:cy}
  ];
  const steps=[
   [cx+U*.06,cy-r-U*.065,cx+r+U*.16,cy-U*.045],
   [cx+r+U*.18,cy+U*.03,cx+U*.04,cy+r+U*.095],
   [cx-U*.04,cy+r+U*.10,cx-r-U*.18,cy+U*.03],
   [cx-r-U*.18,cy-U*.04,cx-U*.05,cy-r-U*.09]
  ];
  steps.forEach(([x1,y1,x2,y2])=>arrow(x1,y1,x2,y2));
  arms.forEach(v=>txt(v.label,v.x-U*.092,v.y-U*.024,U*.184,U*.068,U*.030,dark,800,'center'));
  rect(m*1.8,H*.735,usable-m*1.6,H*.064,dark,{radius:Math.min(36,H*.032)});
  txt('Terminé : à vous de valider',m*1.8+pad,H*.744,usable-m*1.6-2*pad,H*.046,U*.030,'#FFFFFF',700,'center');
  if(body.length)note(body.join('\n'),m,H*.845,usable,H*.11,U*.031,700,dark);
 }else if(layout===4){
  heading(title,titleY,H*.17,U*.088);
  const y=H*.28,ph=H*.49;
  const slot=rect(m,y,usable,ph,s.soft,{radius:Math.min(18,U*.018),photoSlot:true});
  // The text is a removable guidance overlay, never mistaken for a real photograph.
  txt('＋  Ajouter une photographie',m+pad,y+ph*.44,usable-2*pad,ph*.12,U*.032,muted,600,'center',{photoHintFor:slot.id});
  if(body.length)note(body.join('\n'),m,H*.80,usable,H*.15,U*.034,700,dark);
 }else if(layout===5){
  heading(title||'À vous de jouer.',titleY,H*.15,U*.092);
  const bubbleText=body.slice(0,4);
  const noteColors=['#FEF08A','#DBEAFE','#FFFFFF','#EBF1FF'];
  const gap=U*.024,cw=(usable-gap)/2,ch=H*.21,top=H*.28;
  bubbleText.forEach((v,i)=>{
   const x=m+(i%2)*(cw+gap),y=top+Math.floor(i/2)*(ch+gap);
   field(x,y,cw,ch,noteColors[i%noteColors.length]);
   note(v,x+pad,y+pad,cw-2*pad,ch-2*pad,U*.030,700,dark);
  });
  // Full-width deep navy closing bar (signature page 10).
  const barY=H*.80;
  rect(0,barY,W,H-barY,dark,{radius:0});
  txt('Répondez en commentaire',m,barY+H*.032,usable,H*.065,U*.046,'#FFFFFF',800,'left');
  if(author)txt(author,m,barY+H*.118,usable*.65,U*.036,U*.023,'#CBD5E1',600,'left');
  txt('Enregistrez',W-m-U*.24,barY+H*.118,U*.24,U*.036,U*.024,'#60A5FA',700,'right');
 }
 return p;
}
function form(){const [w,h]=get('cinema-format').value.split(',').map(Number);return{title:get('cinema-title').value.trim(),kicker:get('cinema-kicker').value.trim(),copy:get('cinema-copy').value.split(/\n+/).map(v=>v.trim()).filter(Boolean),style:style(),layout:Number(get('cinema-layout').value),w,h,author:get('cinema-author').value.trim().slice(0,90)}}
function showSwatches(){const root=get('cinema-swatches');root.replaceChildren();['bg','ink','accent','soft','light'].forEach(k=>{const span=el('span',{title:style()[k]});span.style.background=style()[k];root.append(span)})}
function readBrief(){const text=get('brief').value.trim(),parts=text.split(/\n+/).map(x=>x.trim()).filter(Boolean);if(!parts.length){status('Ajoutez ou dictez un brief dans Créer.');return}if(parts[0].length>160){get('cinema-title').value='';get('cinema-copy').value=text;status('Brief transféré. Renseignez une accroche courte.')}else{get('cinema-title').value=parts.shift();get('cinema-copy').value=parts.join('\n');status('Brief transféré dans Direction artistique')}}
function explore(){const f=form();if(!f.title){status('Ajoutez une accroche.');get('cinema-title').focus();return}if(f.copy.length>4){status('Plus de 4 messages : créez un carrousel pour conserver tout votre contenu.');return}const root=get('cinema-previews');root.replaceChildren();[f.layout,(f.layout+2)%layouts.length,(f.layout+4)%layouts.length].forEach(i=>{const p=buildCinema({...f,layout:i});const b=button('',()=>{if(current().objects.length&&!confirm('Remplacer la page active par cette composition ?'))return;applyPage(p);status('Mise en scène appliquée')},'concept'),s=svg('svg');draw(p,s);b.append(s,el('strong',{},layouts[i]));root.append(b)});status('3 mises en scène éditables')}
async function series(){
 const f=form();if(!f.title){status('Ajoutez un titre');return}
 if(f.copy.length>144){status('Limite : 144 messages par projet.');return}
 let pages;
 try{pages=editorialSequence({...f,guide:{medium:'carrousel'},forceSeries:true},0)}
 catch(e){status(e.message);return}
 if(!confirm('Créer '+pages.length+' pages ? Le projet courant sera conservé.'))return;
 try{await save(false,true)}catch{status('Storyboard annulé : sauvegardez ou exportez le projet courant.');return}
 doc=fresh();doc.name=f.title;doc.author=f.author;doc.pages=pages;selected=null;undoStack=[];redoStack=[];
 changed();status('Carrousel éditorial : '+pages.length+' pages');document.dispatchEvent(new CustomEvent('studio:creation-ready'));
}

function rgb(hex){return[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]}
function nearest(hex,source,target){if(!/^#[0-9a-f]{6}$/i.test(hex))return hex;const c=rgb(hex);const keys=['bg','ink','accent','soft','light'];const distance=k=>rgb(source[k]).reduce((a,v,i)=>a+(v-c[i])**2,0);keys.sort((a,b)=>distance(a)-distance(b));return target[keys[0]]}
function regrade(all){const s=style(),pages=all?doc.pages:[current()];if(!confirm('Appliquer la nouvelle palette aux éléments non verrouillés ?'))return;mutate(()=>{for(const p of pages){const source=styles.find(x=>x.bg.toLowerCase()===p.bg.toLowerCase());const old=p.bg;p.bg=s.bg;for(const o of p.objects){if(o.locked||o.type==='image')continue;if(source){o.fill=nearest(o.fill,source,s);if(o.fill2)o.fill2=nearest(o.fill2,source,s)}else if(o.type==='text')o.fill=s.ink;else if(o.fill===old)o.fill=s.bg;else{o.fill=s.accent;if(o.fill2)o.fill2=s.soft}}}});status(all?'Palette harmonisée sur toutes les pages':'Palette appliquée')}
const assetNames=['Filet bleu','Bandeau de validation','Cartouche d’information','Cadre photo éditorial'];
function assetParts(index,p,s){
 const W=p.w,H=p.h,U=Math.min(W,H),q=page(W,H),a=art(q,s),m=U*.07;
 if(index===0)a.line(m,H*.20,W-2*m,0,EDITORIAL.accent);
 if(index===1){
  a.rect(m,H*.75,W-2*m,H*.075,EDITORIAL.ink,{radius:Math.min(16,U*.014)});
  a.txt('Validation humaine',m+U*.025,H*.77,W-2*m-U*.05,H*.048,U*.03,'#FFFFFF',700);
 }
 if(index===2){
  a.rect(m,H*.62,W-2*m,H*.19,s.soft,{radius:Math.min(24,U*.02)});
  a.txt('Votre message',m+U*.025,H*.67,W-2*m-U*.05,H*.09,U*.039,EDITORIAL.ink,700);
 }
 if(index===3){
  const slot=a.rect(m,H*.34,W-2*m,H*.44,s.soft,{radius:Math.min(20,U*.02),photoSlot:true});
  a.txt('＋  Ajouter une photographie',m+U*.03,H*.53,W-2*m-U*.06,H*.08,U*.033,EDITORIAL.muted,600,'center',{photoHintFor:slot.id});
 }
 return q.objects;
}

function assets(){const root=get('cinema-assets');root.replaceChildren();assetNames.forEach((name,i)=>{const b=button('',()=>{const p=current(),parts=assetParts(i,p,style());if(p.objects.length+parts.length>200){status('Limite de 200 calques par page');return}mutate(()=>{p.objects.push(...parts);selected=parts[0]?.id||null});status(name+' ajouté')});const q=page(1600,900);q.bg=style().bg;q.objects=assetParts(i,q,style());const s=svg('svg');draw(q,s);b.append(s,el('span',{},name));root.append(b)})}
let playing=0;
function showSlide(){const p=doc.pages[playing],screen=get('cinema-screen'),s=svg('svg',{role:'img','aria-label':'Page '+(playing+1)});draw(p,s);screen.replaceChildren(s);get('cinema-count').textContent=(playing+1)+' / '+doc.pages.length;get('cinema-prev').disabled=playing===0;get('cinema-next').disabled=playing===doc.pages.length-1}
function step(n){playing=clamp(playing+n,0,doc.pages.length-1);showSlide()}
function present(){playing=doc.active;showSlide();get('cinema-player').showModal()}
function align(){const o=obj(),p=current();if(!o||o.locked){status('Sélectionnez un calque non verrouillé');return}mutate(()=>{o.x=(p.w-o.w)/2;o.y=(p.h-o.h)/2});status('Calque centré')}
function load(src,test){if(test())return Promise.resolve();return new Promise((resolve,reject)=>{const script=el('script',{src});script.onload=()=>test()?resolve():reject(Error('Bibliothèque indisponible'));script.onerror=()=>reject(Error('Chargement impossible : '+src));document.head.append(script)})}
const dataURL=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)});
const filename=()=>doc.name.replace(/[^\p{L}\p{N}_-]+/gu,'-')||'studio';
async function pdfExport(){await load('vendor/jspdf.umd.min.js',()=>!!window.jspdf?.jsPDF);const {jsPDF}=window.jspdf;const p0=doc.pages[0];const mm=p=>[p.w*0.264583333,p.h*0.264583333];const orient=p=>p.w>=p.h?'landscape':'portrait';const pdf=new jsPDF({orientation:orient(p0),unit:'mm',format:mm(p0),compress:true});for(let i=0;i<doc.pages.length;i++){const p=doc.pages[i],size=mm(p);if(i)pdf.addPage(size,orient(p));const data=await dataURL(await renderPng(p,Math.min(2,4096/Math.max(p.w,p.h))));pdf.addImage(data,'PNG',0,0,...size,undefined,'FAST')}pdf.save(filename()+'.pdf')}
async function pptExport(){await load('vendor/pptxgen.bundle.js',()=>typeof window.PptxGenJS==='function');await document.fonts.ready;const ppt=new window.PptxGenJS();const first=doc.pages[0],sw=13.3333,sh=sw*first.h/first.w;ppt.defineLayout({name:'STUDIO',width:sw,height:sh});ppt.layout='STUDIO';ppt.author='Studio Design Intelligence';ppt.subject='Création éditable';const X=c=>c.replace('#','');
 for(const p of doc.pages){const slide=ppt.addSlide();slide.background={color:X(p.bg)};const k=Math.min(sw/p.w,sh/p.h),dx=(sw-p.w*k)/2,dy=(sh-p.h*k)/2;
  for(const o of p.objects.filter(o=>!o.hidden)){
   const box={x:dx+o.x*k,y:dy+o.y*k,w:o.w*k,h:o.h*k,rotate:((o.rotation%360)+360)%360};
   if(o.type==='text'){slide.addText(lines(o).join('\n'),{...box,fontFace:o.font,fontSize:o.size*k*72,bold:o.weight>=600,color:X(o.fill),transparency:Math.round((1-o.opacity)*100),align:o.align,valign:'top',margin:0,breakLine:false,lineSpacingMultiple:122,fit:'shrink'});continue}
   const simple=['rect','ellipse'].includes(o.type)&&(!o.gradient||o.gradient==='none')&&!(o.radius>0);
   if(simple){slide.addShape(o.type==='rect'?ppt.ShapeType.rect:ppt.ShapeType.ellipse,{...box,line:{transparency:100},fill:{color:X(o.fill),transparency:Math.round((1-o.opacity)*100)}});continue}
   // Complex fills, images and lines are rasterized individually, not flattened into a slide.
   const pad=o.type==='line'?Math.max(4,o.strokeWidth||4):0;const local={w:Math.ceil(o.w+pad*2),h:Math.ceil(o.h+pad*2),bg:'rgba(0,0,0,0)',objects:[{...o,x:pad,y:pad,rotation:0}]};const data=await dataURL(await renderPng(local,Math.min(2,4096/Math.max(local.w,local.h))));slide.addImage({data,...box,x:box.x-pad*k,y:box.y-pad*k,w:local.w*k,h:local.h*k});
  }
 }
 await ppt.writeFile({fileName:filename()+'.pptx'})
}
async function proExport(kind){if(!['pptx','carousel'].includes(kind))return;const b=get('cinema-pro-export');b.disabled=true;status('Export en cours…');try{if(kind==='pptx')await pptExport();else await pdfExport();status('Export terminé')}catch(e){status('Export : '+e.message)}finally{b.disabled=false}}

/* Express — local composition, no network requests and no silent content truncation. */
function expressSplit(text){
 const raw=String(text||'').trim();if(!raw)return null;if(raw.length>16000)throw Error('Brief trop long : 16 000 caractères maximum.');
 const source=raw.split(/\n+/).map(s=>s.trim()).filter(Boolean);
 // Natural dictation often arrives as one paragraph. Preserve words and punctuation.
 if(source.length===1){const sentences=source[0].match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g);if(sentences&&sentences.join('').replace(/\s/g,'')===source[0].replace(/\s/g,'')&&sentences.length>1)source.splice(0,1,...sentences.map(s=>s.trim()))}
 let title=source.shift(),copy=source;
 if(title.length>100){const words=title.split(/\s+/);let short=words.slice(0,9).join(' ');if(short.length>90)short=short.slice(0,87)+'…';copy.unshift(title);title=short}
 const parts=[];for(const paragraph of copy){let chunk='';for(const word of paragraph.split(/\s+/)){if(word.length>200)throw Error('Un mot dépasse 200 caractères : raccourcissez-le.');if(chunk&&chunk.length+word.length+1>170){parts.push(chunk);chunk=word}else chunk=chunk?chunk+' '+word:word}if(chunk)parts.push(chunk)}
 if(parts.length>144)throw Error('Plus de 144 blocs : divisez le brief en plusieurs projets.');
 return{title,copy:parts};
}
/* Content-preserving local storyboard. One cover, 0..48 content pages, one CTA.
 * All user messages are partitioned exactly once across detail pages.
 * The CTA may echo messages; it never replaces or removes the source detail.
 */
function editorialSequence(f,variant=0){
 const messages=f.copy.filter(Boolean);
 if(messages.length>144)throw Error('Trop de contenu : 144 blocs maximum par projet.');
 const requested=Number.isInteger(f.guide?.targetPages)?f.guide.targetPages:0;
 const angle=f.guide?.angle||'auto';
 let chunks=[];
 if(requested>=3&&requested<=50){
  const slots=requested-2;
  const perPage=Math.max(1,Math.ceil(messages.length/slots));
  if(perPage<=4){
   for(let i=0;i<slots;i++){
    const slice=messages.slice(i*perPage,(i+1)*perPage);
    chunks.push(slice.length?slice:['Point clé '+(i+1)+' à personnaliser']);
   }
  }else{
   for(let i=0;i<messages.length;i+=3)chunks.push(messages.slice(i,i+3));
  }
 }else{
  for(let i=0;i<messages.length;i+=3)chunks.push(messages.slice(i,i+3));
 }
 if(chunks.length+2>50)throw Error('50 pages maximum. Divisez le projet.');
 const count=chunks.length+2,base={...f,style:f.style||EDITORIAL,theme:f.title,author:f.author||''};
 const pages=[buildCinema({...base,layout:0,copy:[],variant,pageNumber:1,pageCount:count})];
 const byAngle={
  photo:[4,4,4,4,4],
  compare:[1,4,1,4,1],
  pillars:[2,4,2,4,2],
  method:[3,4,2,3,4]
 };
 const archetypes=byAngle[angle]||(variant===1?[2,4,1,3,4]:variant===2?[1,4,2,4,3]:[4,2,1,4,3]);
 for(let i=0;i<chunks.length;i++){
  const group=chunks[i],raw=archetypes[i%archetypes.length];
  const layout=raw===3&&group.length>2?2:raw;
  pages.push(buildCinema({...base,layout,copy:group,pageNumber:i+2,pageCount:count}));
 }
 pages.push(buildCinema({...base,layout:5,copy:messages.slice(-4),pageNumber:count,pageCount:count}));
 return pages;
}
function expressPlans(f,choice,round=0){
 const base={...f,style:EDITORIAL,author:f.author||''};
 const forceSeries=!!(f.forceSeries||f.guide?.medium==='carrousel'||f.guide?.medium==='presentation'||(f.guide?.targetPages||0)>=3||f.copy.length>4);
 const variants=[0,1,2];
 return variants.map((variant,i)=>{
  const v=(variant+round)%3;
  let pages;
  if(forceSeries)pages=editorialSequence(base,v);
  else{
   const kind=[0,2,1][v];
   pages=[buildCinema({...base,layout:kind,copy:f.copy,pageNumber:1,pageCount:1,variant:v})];
  }
  return{label:['Couverture éditoriale','Composition structurée','Comparaison précise'][v],
   pages,guide:f.guide||null,author:f.author||'',variant:v};
 });
}
function expressInfer(raw){
 const s=raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const format=/\b(story|reel|tiktok|9\s*:\s*16)\b/.test(s)?'1080,1920':/\b(carrousel|carousel|linkedin|instagram|affiche|poster|4\s*:\s*5)\b/.test(s)?'1080,1350':/\b(a4|fiche|imprimer)\b/.test(s)?'794,1123':/\b(carre|1\s*:\s*1)\b/.test(s)?'1080,1080':/\b(21\s*:\s*9|2[.,]35\s*:\s*1)\b/.test(s)?'1920,816':'1080,1350';
 const suggestedStyle=0; // Default: Editorial Executive, never a decorative neon palette.
 const forceSeries=/\b(carrousel|carousel|diaporama|slides|presentation multipage)\b/.test(s);
 return{format,suggestedStyle,forceSeries};
}
function expressInput(){const raw=get('brief').value;const info=expressSplit(raw);if(!info)throw Error('Écrivez ou dictez votre idée.');const inferred=expressInfer(raw);const chosen=get('format').value;const [w,h]=(chosen==='auto'?inferred.format:chosen).split(',').map(Number);const guide=window.STUDIO_GUIDE_CONTEXT||null;return{...info,...inferred,forceSeries:inferred.forceSeries||guide?.medium==='carrousel'||info.copy.length>4,w,h,kicker:'',guide,author:String(window.STUDIO_GUIDE_AUTHOR||get('cinema-author').value||'').trim().slice(0,90)}}
let remixRound=0;
function simpleScreen(results){get('simple-compose').hidden=results;get('simple-results').hidden=!results;get('library').scrollTop=0;}
let expressBusy=false;
async function expressUse(plan,title){if(expressBusy)return;expressBusy=true;const msg=get('express-status'),main=document.querySelector('main'),header=document.querySelector('header');main.inert=true;header.inert=true;try{const old=clone(doc);await writeQueue;await writeProject(old);projectCache=[old,...projectCache.filter(p=>p.id!==old.id)];doc=fresh();doc.name=title;doc.pages=clone(plan.pages);doc.author=plan.author||'';doc.creativeBrief=plan.guide?{...plan.guide}:null;selected=null;undoStack=[];redoStack=[];changed();msg.textContent='Projet créé : '+doc.pages.length+' page(s). Modifiez les éléments directement.';status('Nouvelle création prête');document.dispatchEvent(new CustomEvent('studio:creation-ready'))}catch(e){msg.textContent='Impossible de sauvegarder le projet courant : '+e.message+'. Exportez-le en JSON avant de réessayer.'}finally{expressBusy=false;main.inert=false;header.inert=false}}
async function expressGenerate(){const msg=get('express-status'),root=get('concept-list'),b=get('concepts');if(expressBusy)return;root.replaceChildren();b.disabled=true;try{const f=expressInput();await document.fonts.ready;const plans=expressPlans(f,get('express-style').value,remixRound);for(const [i,plan] of plans.entries()){const item=button('',()=>expressUse(plan,f.title),'concept'),s=svg('svg');draw(plan.pages[0],s);item.append(s);if(i===0)item.append(el('div',{class:'simple-recommended'},'Suggestion'));item.append(el('strong',{},plan.label),el('small',{},plan.pages.length+' page(s) · toucher pour modifier'));root.append(item)}msg.textContent='3 propositions locales. '+(plans[0].pages.length>1?'Tous les messages sont répartis sur '+plans[0].pages.length+' pages.':'Choisissez votre direction visuelle.');simpleScreen(true);status('Propositions prêtes');galleryUpdate();document.dispatchEvent(new CustomEvent('studio:proposals-ready'))}catch(e){msg.textContent=e.message;status(e.message)}finally{b.disabled=false}}

/* Accessible carousel, powered by existing vector previews. */
const galleryRoot=get('concept-list');
function gallerySlides(){return Array.from(galleryRoot.querySelectorAll('.concept'))}
function galleryIndex(){
 const slides=gallerySlides();if(!slides.length)return 0;
 let closest=0,best=Infinity;
 for(let i=0;i<slides.length;i++){
  const diff=Math.abs(slides[i].getBoundingClientRect().left-galleryRoot.getBoundingClientRect().left);
  if(diff<best){best=diff;closest=i}
 }return closest
}
function galleryUpdate(){
 const slides=gallerySlides(),index=galleryIndex();
 get('gallery-count').textContent=slides.length?String(index+1)+' / '+slides.length:'0 / 0';
 get('gallery-prev').disabled=!slides.length||index===0;
 get('gallery-next').disabled=!slides.length||index===slides.length-1
}
function galleryMove(delta){
 const slides=gallerySlides();if(!slides.length)return;
 const target=slides[Math.max(0,Math.min(slides.length-1,galleryIndex()+delta))];
 if(!target)return;
 const left=galleryRoot.scrollLeft+target.getBoundingClientRect().left-galleryRoot.getBoundingClientRect().left;
 galleryRoot.scrollTo({left,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
get('gallery-prev').onclick=()=>galleryMove(-1);
get('gallery-next').onclick=()=>galleryMove(1);
galleryRoot.addEventListener('scroll',galleryUpdate,{passive:true});
window.addEventListener('resize',galleryUpdate);

styles.forEach((s,i)=>get('express-style').append(el('option',{value:i},s.name.replace(/^\d+\s*\/\s*/,''))));
get('concepts').onclick=()=>{remixRound=0;expressGenerate()};
get('simple-back').onclick=()=>{simpleScreen(false);get('brief').focus()};
get('simple-remix').onclick=()=>{remixRound=(remixRound+1)%4;expressGenerate()};
get('simple-tools').onclick=()=>{const w=document.querySelector('.workspace'),b=get('simple-tools'),open=w.dataset.simpleTools!=='open';w.dataset.simpleTools=open?'open':'closed';b.setAttribute('aria-expanded',String(open));requestAnimationFrame(fit)};
for(const id of ['brief','format','express-style'])get(id).addEventListener('input',()=>{get('concept-list').replaceChildren();get('express-status').textContent='';get('express-image-prompt').hidden=true;get('express-copy').hidden=true;simpleScreen(false)});
get('express-example').onclick=()=>{if(get('brief').value.trim()&&!confirm('Remplacer le brief actuel par un exemple ?'))return;get('brief').value='Les agents IA changent la donne\nComprendre un objectif\nAgir dans les outils du quotidien\nGarder la validation humaine';get('brief').dispatchEvent(new Event('input',{bubbles:true}));get('express-status').textContent='Exemple prêt. Touchez Créer mon visuel.'};
get('express-clear').onclick=()=>{if(get('brief').value.trim()&&!confirm('Effacer le brief ?'))return;get('brief').value='';get('concept-list').replaceChildren();get('express-status').textContent='';get('brief').focus()};
get('express-prompt').onclick=()=>{try{const f=expressInput(),choice=get('express-style').value,s=styles[choice==='auto'?f.suggestedStyle:Number(choice)];const prompt='Crée une illustration éditoriale cinématographique, sans texte ni logo. Sujet : '+f.title+'. Contexte : '+f.copy.join(' ; ')+'. Format : '+f.w+':'+f.h+'. Direction artistique : '+s.name+'. Palette : '+[s.bg,s.ink,s.accent,s.soft].join(', ')+'. Composition lisible, point focal fort, lumière travaillée, réserver une zone calme pour un titre ajouté ensuite.';get('express-image-prompt').value=prompt;get('express-image-prompt').hidden=false;get('express-copy').hidden=false}catch(e){get('express-status').textContent=e.message}};
get('express-copy').onclick=async()=>{const t=get('express-image-prompt');try{await navigator.clipboard.writeText(t.value);get('express-status').textContent='Prompt copié. Collez-le dans votre outil IA habituel.'}catch{t.focus();t.select();get('express-status').textContent='Copiez le texte sélectionné manuellement.'}};
get('express-import').onclick=()=>{document.querySelector('[data-tab=elements]').click();get('image').click()};
get('express-png').onclick=async()=>{const b=get('express-png');b.disabled=true;try{await exportFile('png');status('PNG exporté')}catch(e){status(e.message)}finally{b.disabled=false}};

styles.forEach((s,i)=>get('cinema-style').append(el('option',{value:i},s.name)));layouts.forEach((s,i)=>get('cinema-layout').append(el('option',{value:i},s)));
get('cinema-style').onchange=()=>{showSwatches();assets()};get('cinema-brief').onclick=readBrief;get('cinema-generate').onclick=explore;get('cinema-series').onclick=series;get('cinema-regrade').onclick=()=>regrade(false);get('cinema-regrade-all').onclick=()=>regrade(true);get('cinema-align').onclick=align;get('cinema-present').onclick=present;get('cinema-prev').onclick=()=>step(-1);get('cinema-next').onclick=()=>step(1);get('cinema-close').onclick=()=>get('cinema-player').close();get('cinema-player').addEventListener('keydown',e=>{if(e.key==='ArrowRight'){e.preventDefault();step(1)}if(e.key==='ArrowLeft'){e.preventDefault();step(-1)}});
get('cinema-pro-export').onclick=()=>{const d=get('cinema-export-dialog');d.returnValue='cancel';d.showModal()};get('cinema-export-dialog').addEventListener('close',()=>proExport(get('cinema-export-dialog').returnValue));get('export-dialog').addEventListener('close',()=>{const v=get('export-dialog').returnValue;if(['pptx','carousel'].includes(v))proExport(v)});
showSwatches();assets();
// Fonts may still be loading on first paint; redraw the gallery once available.
document.fonts.ready.then(assets);
})();