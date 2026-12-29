/* Studio Guide — regression tests; Node.js 20+; no npm packages.
 * Run from repository root: node --test tests/studio-guide.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, resolve} from 'node:path';
import vm from 'node:vm';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const guide=readFileSync(resolve(root,'studio-guide.js'),'utf8');
const html=readFileSync(resolve(root,'studio-guide.html'),'utf8');
const sw=readFileSync(resolve(root,'sw.js'),'utf8');

function environment({blocked=false,secure=true,online=true}={}){
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]),els={};
 class Element{
  constructor(id){this.id=id;this.handlers={};this.hidden=false;this.value='';this.children=[];this.dataset={};this.attrs={};this.style={};this.disabled=false;this.textContent='';this.innerHTML=''}
  addEventListener(type,fn){(this.handlers[type]??=[]).push(fn)}
  trigger(type,args={}){for(const fn of this.handlers[type]||[])fn({preventDefault(){},...args})}
  click(){this.trigger('click')}
  append(...items){this.children.push(...items)}
  replaceChildren(...items){this.children=items}
  setAttribute(name,value){this.attrs[name]=value}
  focus(){document.activeElement=this}
 }
 for(const id of ids)els[id]=new Element(id);
 for(const id of ['question-step','review-step','back','skip','custom-panel','backup-draft','mic-stop'])els[id].hidden=true;
 const document={
  getElementById:id=>els[id]||null,
  createElement:tag=>new Element(tag),
  createTextNode:text=>({textContent:text}),
  querySelectorAll:()=>[],
  documentElement:{style:{setProperty(){}}},
  body:new Element('body'),
  activeElement:null
 };
 const map=new Map();
 const sessionStorage={
  getItem:key=>{if(blocked)throw Error('Storage disabled');return map.get(key)||null},
  setItem:(key,v)=>{if(blocked)throw Error('Storage disabled');map.set(key,v)},
  removeItem:key=>{if(blocked)throw Error('Storage disabled');map.delete(key)}
 };
 const location={url:'',assign(v){this.url=v}};
 const window={isSecureContext:secure,scrollY:0,scrollTo(){},visualViewport:null};
 const navigator={onLine:online};
 const URL={createObjectURL:()=> 'blob:test',revokeObjectURL(){}};
 class Blob{constructor(content,options){this.content=content;this.options=options}}
 const ctx=vm.createContext({document,window,navigator,sessionStorage,location,URL,Blob,setTimeout,clearTimeout,Date});
 vm.runInContext(guide,ctx,{filename:'studio-guide.js'});
 return{els,map,location,window};
}

test('retour conserve une réponse libre immédiatement',()=>{
 const {els:e,map}=environment();
 e['source-content'].value='Titre\nMessage';e.next.click();
 e['custom-toggle'].click();e['custom-answer'].value='Mon public';e['custom-answer'].trigger('input');
 e.back.click();e.next.click();
 assert.equal(e['custom-answer'].value,'Mon public');
 assert.equal(JSON.parse(map.get('studio.guide.draft.v1')).answers.audience,'Mon public');
});
test('choix prédéfini remplace la réponse libre',()=>{
 const {els:e,map}=environment();
 e['source-content'].value='Titre';e.next.click();
 e['custom-toggle'].click();e['custom-answer'].value='Client unique';e['custom-answer'].trigger('input');
 e.choices.children[0].click();
 assert.equal(JSON.parse(map.get('studio.guide.draft.v1')).answers.audience,'public');
});
test('Passer retire volontairement la réponse de la question',()=>{
 const {els:e,map}=environment();e['source-content'].value='Titre';e.next.click();
 e['custom-toggle'].click();e['custom-answer'].value='Client unique';e['custom-answer'].trigger('input');
 e.skip.click();assert.equal(JSON.parse(map.get('studio.guide.draft.v1')).answers.audience,'');
});
test('récapitulatif affiche la totalité du texte',()=>{
 const {els:e}=environment();const original='A'.repeat(1200);e['source-content'].value=original;
 for(let i=0;i<5;i++)e.next.click();
 assert.equal(e['review-content'].textContent,original);
});
test('un contenu vide ou trop long ne passe pas',()=>{
 const {els:e}=environment();e.next.click();assert.equal(e['question-step'].hidden,true);
 e['source-content'].value='A'.repeat(16001);e.next.click();assert.equal(e['question-step'].hidden,true);
 e['source-content'].value='A'.repeat(15999);e.next.click();assert.equal(e['question-step'].hidden,false);
});
test('stockage refusé : pas de navigation, export de secours visible',()=>{
 const {els:e,location}=environment({blocked:true});e['source-content'].value='Un contenu';
 for(let i=0;i<6;i++)e.next.click();
 assert.equal(e['backup-draft'].hidden,false);assert.equal(location.url,'');
});
test('reconstruction de la dictée sans répétition des segments',()=>{
 const {els:e,window}=environment();
 let speech;class Recognition{constructor(){speech=this;this.processLocally=false}start(){}stop(){this.onend?.()}abort(){this.onend?.()}}
 window.SpeechRecognition=Recognition;
 e['source-content'].value='Introduction';e['mic-start'].click();
 speech.onresult({results:[[{transcript:'Bonjour'}]]});
 speech.onresult({results:[[{transcript:'Bonjour'}],[{transcript:'le monde'}]]});
 assert.equal(e['source-content'].value,'Introduction\nBonjour le monde');
 e.next.click();assert.equal(e['question-step'].hidden,false);
});
test('saisie manuelle pendant la dictée n’est jamais écrasée',()=>{
 const {els:e,window}=environment();
 let speech;class Recognition{constructor(){speech=this;this.processLocally=false}start(){}stop(){this.onend?.()}abort(){this.onend?.()}}
 window.SpeechRecognition=Recognition;
 e['mic-start'].click();speech.onresult({results:[[{transcript:'Texte vocal'}]]});
 e['source-content'].value='Correction manuelle';e['source-content'].trigger('input');
 speech.onresult({results:[[{transcript:'Résultat tardif'}]]});
 assert.equal(e['source-content'].value,'Correction manuelle');
});
test('service worker : toutes les entrées sont présentes',()=>{
 const hooks={};const self={addEventListener:(type,fn)=>hooks[type]=fn};
 const ctx=vm.createContext({self});
 const {CORE,OPTIONAL}=vm.runInContext(sw+'\n({CORE,OPTIONAL})',ctx);
 for(const path of [...CORE,...OPTIONAL]){
  if(path==='./')continue;
  assert.ok(existsSync(resolve(root,path.slice(2))),path+' introuvable');
 }
 // 29/12/2026 (audit, point 17) : l'ancien parcours guidé n'est plus précaché (non utilisé par index.html)
 assert.ok(!CORE.includes('./studio-guide.html'));
 assert.ok(OPTIONAL.includes('./vendor/jspdf.umd.min.js'));
});
