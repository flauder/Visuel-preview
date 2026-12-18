'use strict';
/* Bridges the guided questionnaire to the existing deterministic Studio engine.
 * No Gemini or other external API is called. The user's content never gets mixed
 * with the context metadata as a fictitious quote.
 */
(()=>{
 const KEY='studio.guide.pending.v1';
 const search=new URLSearchParams(location.search);
 if(search.get('view')==='projects'){document.addEventListener('studio:ready',()=>document.querySelector('[data-tab="projects"]')?.click(),{once:true});return}
 if(search.get('guided')!=='1')return;
 let payload=null;
 try{
  payload=JSON.parse(sessionStorage.getItem(KEY)||'null');
  if(!payload||payload.version!==1||typeof payload.content!=='string'||!payload.content.trim()||payload.content.length>16000)throw Error('invalid content');
  if(!payload.context||typeof payload.context!=='object')throw Error('invalid context');
  if(!Number.isFinite(payload.createdAt)||Date.now()-payload.createdAt>86_400_000)throw Error('expired');
 }catch{try{sessionStorage.removeItem(KEY)}catch{}return}
 const allowed={
  audience:new Set(['public','clients','professionnels','equipe']),
  goal:new Set(['informer','convaincre','inspirer','former']),
  medium:new Set(['auto','linkedin','carrousel','square','presentation','story','affiche','a4']),
  mood:new Set(['auto','premium','modern','impact','minimal','future','nature','warm'])
 };
 const context={};for(const [field,options] of Object.entries(allowed)){const value=typeof payload.context[field]==='string'?payload.context[field].trim().slice(0,100):'';context[field]=value&&options.has(value)?value:value||(['medium','mood'].includes(field)?'auto':'')}
 const formats={auto:'auto',linkedin:'1080,1350',carrousel:'1080,1350',square:'1080,1080',presentation:'1600,900',story:'1080,1920',affiche:'1080,1350',a4:'794,1123'};
 function hydrate(){
  const brief=document.getElementById('brief'),format=document.getElementById('format'),style=document.getElementById('express-style'),create=document.getElementById('concepts');
  if(!brief||!format||!style||!create)return;
  brief.value=payload.content;brief.dispatchEvent(new Event('input',{bubbles:true}));
  format.value=formats[context.medium]||'auto';format.dispatchEvent(new Event('input',{bubbles:true}));
  style.value='auto';style.dispatchEvent(new Event('input',{bubbles:true}));
  window.STUDIO_GUIDE_CONTEXT={...context,targetPages:Number.isInteger(payload.targetPages)?Math.max(0,Math.min(50,payload.targetPages)):0,angle:['auto','photo','compare','pillars','method'].includes(payload.angle)?payload.angle:'auto',imageStyle:['photoreal','people','3d','graphic'].includes(payload.imageStyle)?payload.imageStyle:'photoreal'};
  window.STUDIO_GUIDE_AUTHOR=typeof payload.author==='string'?payload.author.trim().slice(0,90):'';
  const authorField=document.getElementById('cinema-author');if(authorField)authorField.value=window.STUDIO_GUIDE_AUTHOR;
  document.addEventListener('studio:proposals-ready',()=>{try{sessionStorage.removeItem(KEY)}catch{}},{once:true});
  create.click();
 }
 document.addEventListener('studio:ready',hydrate,{once:true});
})();
