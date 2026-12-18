/* Studio Editorial Executive — deterministic regression tests; Node.js 20+.
 * Run: node --test tests/studio-guide.test.mjs tests/studio-aurora.test.mjs tests/studio-editorial.test.mjs
 * No network, npm dependency or browser required for these structural tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import vm from 'node:vm';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const file=path=>readFileSync(resolve(root,path),'utf8');
const cinema=file('studio-cinema.js');
const editor=file('studio.js');
const studio=file('studio.html');
const guide=file('studio-guide.html');
const css=file('studio-aurora.css');
let nextId=0;
let fontSize=16;
const page=(w,h)=>({id:String(++nextId),w,h,objects:[],bg:'#fff'});
const shape=(type,x,y,w,h,fill)=>({id:String(++nextId),type,x,y,w,h,fill,opacity:1,rotation:0});
const textObject=(text,x,y,w,h,size,fill,font,weight)=>({
 ...shape('text',x,y,w,h,fill),text,size,font,weight,align:'left'
});
const measure={measureText:s=>({width:String(s).length*fontSize*.53})};
function lines(o){
 fontSize=o.size;const result=[];
 for(const paragraph of String(o.text).split('\n')){
  let line='';
  for(const word of paragraph.split(/\s+/)){
   const trial=line?line+' '+word:word;
   if(line&&measure.measureText(trial).width>o.w){result.push(line);line=word}else line=trial;
  }result.push(line);
 }return result;
}
const cutoff=cinema.indexOf('/* Accessible carousel');
assert.ok(cutoff>0,'Expected guarded integration boundary in cinema.js');
const testable=cinema.slice(0,cutoff).replace('(()=>{','return (()=>{')+
 '\nreturn {buildCinema,editorialSequence,expressPlans,expressSplit,styles,layouts};})();';
const engine=vm.runInNewContext('(function(){'+testable+'})()',{document:{},page,shape,textObject,lines,measure});

test('one Executive Editorial palette and exactly six named archetypes',()=>{
 assert.equal(engine.styles[0].name,'Signature Ivoire & Bleu nuit');
 assert.equal(engine.styles[0].bg,'#FAF7F2');
 assert.equal(engine.styles[0].ink,'#0A1130');
 assert.equal(engine.styles[0].accent,'#155EEF');
 assert.equal(engine.layouts.length,6);
 assert.deepEqual(Array.from(engine.layouts),[
 'Couverture éditoriale','Comparaison Avant / Après','Grille 4 piliers numérotés',
 'Boucle de décision','Cadre Photo Éditoriale + Thèse','Clôture & Question ouverte'
 ]);
});
test('six archetypes have valid geometry at 4:5, 1:1 and 16:9',()=>{
 for(const [w,h] of [[1080,1350],[1080,1080],[1600,900]]){
  for(let layout=0;layout<6;layout++){
   const p=engine.buildCinema({title:'Un chatbot répond. Un agent agit.',copy:['Avant la décision','Après la validation','Un point clé'],layout,w,h,author:'Auteur Test',pageNumber:2,pageCount:6});
   assert.equal(p.editorial,true);
   assert.ok(p.objects.length>5);
   for(const o of p.objects){
    assert.ok(o.w>0&&o.h>0&&[o.x,o.y,o.w,o.h].every(Number.isFinite));
    assert.ok(o.type==='text'?o.text.length>0:true);
   }
  }
 }
});
test('cover has a user title, an author and a glide cue',()=>{
 const p=engine.buildCinema({title:'Ma thèse',copy:[],layout:0,w:1080,h:1350,author:'Une signature',pageNumber:1,pageCount:7});
 const words=p.objects.filter(o=>o.type==='text').map(o=>o.text);
 for(const expected of ['Ma thèse','Une signature','Glissez →','1 / 7'])assert.ok(words.includes(expected),expected);
});
test('photo archetype stores a real replaceable slot without inventing image pixels',()=>{
 const p=engine.buildCinema({title:'Photographie',copy:['Une conclusion claire'],layout:4,w:1080,h:1350,author:'Auteur'});
 const slot=p.objects.find(o=>o.photoSlot);
 assert.ok(slot);assert.equal(slot.type,'rect');
 assert.ok(slot.radius>=16&&slot.radius<=24);
 assert.ok(p.objects.some(o=>o.photoHintFor===slot.id));
 assert.ok(!p.objects.some(o=>o.type==='image'));
});
test('cycle has blue vectors and explicit human validation',()=>{
 const p=engine.buildCinema({title:'Notre méthode',copy:['Une décision vérifiée'],layout:3,w:1080,h:1350});
 assert.ok(p.objects.filter(o=>o.type==='line'&&o.fill==='#155EEF').length>=8);
 assert.ok(p.objects.some(o=>o.type==='text'&&o.text==='Terminé : à vous de valider'));
});
test('closing slide has a dark call-to-action bar',()=>{
 const p=engine.buildCinema({title:'Une nouvelle approche',copy:['Relances','Synthèses'],layout:5,w:1080,h:1350});
 assert.ok(p.objects.some(o=>o.type==='text'&&o.text==='Répondez en commentaire'));
 assert.ok(p.objects.some(o=>o.type==='text'&&o.text==='Relances'));
 assert.ok(p.objects.some(o=>o.type==='text'&&o.text==='Synthèses'));
});
test('a 144-block brief creates at most 50 pages, without losing any block',()=>{
 const copy=Array.from({length:144},(_,i)=>'Message numéro '+String(i+1)+' concernant la mission.');
 const pages=engine.editorialSequence({title:'Une mission responsable',copy,w:1080,h:1350,author:'Auteur'},0);
 assert.equal(pages.length,50);
 const body=pages.slice(1,-1).flatMap(p=>p.objects.filter(o=>o.type==='text').map(o=>o.text)).join('\n');
 for(const message of copy)assert.ok(body.includes(message),'Missing '+message);
 for(let i=0;i<pages.length;i++){
  const pager=pages[i].objects.find(o=>o.editorialRole==='pagination');
  assert.equal(pager?.text,(i+1)+' / 50');
  assert.ok(pages[i].objects.length<=200);
 }
});
test('three preview plans keep consistent author and preserve source text',()=>{
 const raw='Un chatbot répond. Un agent agit.\nLe modèle identifie les tâches.\nLa validation humaine reste obligatoire.\nUne étape de contrôle complète le cycle.';
 const info=engine.expressSplit(raw);
 const plans=engine.expressPlans({...info,w:1080,h:1350,author:'AUTEUR',guide:{medium:'carrousel'},forceSeries:true},'auto');
 assert.equal(plans.length,3);
 for(const plan of plans){
  assert.equal(plan.author,'AUTEUR');assert.ok(plan.pages.length>=3);
  const all=plan.pages.map(p=>p.objects.filter(o=>o.type==='text').map(o=>o.text).join(' ')).join(' ');
  for(const message of info.copy)assert.ok(all.includes(message));
  for(const p of plan.pages)assert.ok(p.objects.some(o=>o.type==='text'&&o.text==='AUTEUR'));
 }
});
test('metadata, interactive photo import and photo clipping have source coverage',()=>{
 assert.match(editor,/photoSlot=o\.photoSlot/);
 assert.match(editor,/photoHintFor/);
 assert.match(editor,/function promptPhoto\(/);
 assert.match(editor,/window\.studioOpenPhotoSlot=promptPhoto/);
 assert.match(editor,/photo-clip-/);
 assert.match(editor,/function syncEditorialPagination\(/);
 assert.match(studio,/id="photo-replace"/);
 assert.match(studio,/id="cinema-author"/);
});
test('guide exposes only three fast formats, four intentions and optional author',()=>{
 assert.equal((guide.match(/data-quick-format=/g)||[]).length,3);
 assert.equal((guide.match(/data-quick-goal=/g)||[]).length,4);
 assert.match(guide,/id="create-direct"/);
 assert.match(guide,/id="author"/);
 assert.match(guide,/connect-src 'self'/);
 assert.match(css,/scroll-snap-type:x mandatory/);
 assert.doesNotMatch(css,/blur\(/);
 assert.doesNotMatch(css,/radial-gradient\(circle at/);
});
