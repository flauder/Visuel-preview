'use strict';
/* STUDIO GUIDE 1.0 — no network calls, no SDK, no API key.
 * Content is the user's own text. Context answers direct the local layout rules.
 * Product copy must not imply a generative AI model ran on the content.
 */
(()=>{
 const $=id=>document.getElementById(id);
 const STORE_DRAFT='studio.guide.draft.v1';
 const STORE_PENDING='studio.guide.pending.v1';
 const MAX_CONTENT=16000;
 const OPTIONS={
  audience:[
   {id:'public',label:'Grand public',desc:'Accessible à tous'},
   {id:'clients',label:'Clients ou prospects',desc:'Valoriser une idée ou une offre'},
   {id:'professionnels',label:'Professionnels',desc:'Un public averti'},
   {id:'equipe',label:'Mon équipe',desc:'Communication interne'}
  ],
  goal:[
   {id:'informer',label:'Expliquer',desc:'Rendre le sujet clair'},
   {id:'convaincre',label:'Convaincre',desc:'Défendre une idée'},
   {id:'inspirer',label:'Marquer les esprits',desc:'Créer une émotion'},
   {id:'former',label:'Faire apprendre',desc:'Retenir l’essentiel'}
  ],
  medium:[
   {id:'auto',label:'Laissez Studio choisir',desc:'Selon votre contenu'},
   {id:'linkedin',label:'Post LinkedIn',desc:'Un visuel marquant'},
   {id:'carrousel',label:'Carrousel LinkedIn · 4:5',desc:'Plusieurs pages'},
   {id:'square',label:'Post carré · 1:1',desc:'Une image'},
   {id:'presentation',label:'Présentation',desc:'Pour un écran'},
   {id:'story',label:'Story',desc:'Vertical, plein écran'},
   {id:'affiche',label:'Affiche',desc:'Une image forte'},
   {id:'a4',label:'Document A4',desc:'Pour imprimer'}
  ],
  mood:[
   {id:'auto',label:'Surprenez-moi',desc:'Trois univers différents'},
   {id:'premium',label:'Élégant',desc:'Une signature raffinée'},
   {id:'modern',label:'Moderne',desc:'Architecture et précision'},
   {id:'impact',label:'Impactant',desc:'Un parti pris affirmé'},
   {id:'minimal',label:'Minimaliste',desc:'La force du silence'},
   {id:'future',label:'Futuriste',desc:'Un regard vers demain'},
   {id:'nature',label:'Naturel',desc:'Matière et équilibre'}
  ]
 };
 const QUESTIONS=[
  {id:'audience',title:'À qui voulez-vous parler ?',subtitle:'Studio adaptera la façon de présenter votre message.',eyebrow:'VOTRE PUBLIC'},
  {id:'goal',title:'Quel effet recherchez-vous ?',subtitle:'Une intention suffit pour orienter la composition.',eyebrow:'VOTRE OBJECTIF'},
  {id:'medium',title:'Quel format imaginez-vous ?',subtitle:'Un visuel seul, plusieurs pages ou une présentation ? Vous pouvez laisser Studio décider.',eyebrow:'VOTRE FORMAT'},
  {id:'mood',title:'Quelle ambiance vous ressemble ?',subtitle:'Touchez un univers. Il influencera vos trois propositions.',eyebrow:'LA DIRECTION ARTISTIQUE'}
 ];
 const TOTAL=QUESTIONS.length+2;
 const state={step:0,quickGoal:false,quickFormat:true,targetPages:0,angle:'auto',imageStyle:'photoreal',author:'',answers:{audience:'',goal:'',medium:'carrousel',mood:'auto'}};
 let isBusy=false,recognition=null,originalSpeech='',speechHadResult=false,afterVoice=null;
 function text(s){return String(s??'')}
 function labelFor(key,val){const match=OPTIONS[key].find(x=>x.id===val);return match?.label||(val||'Studio choisira')}
 function saveDraft(){try{sessionStorage.setItem(STORE_DRAFT,JSON.stringify({step:state.step,quickGoal:state.quickGoal,quickFormat:state.quickFormat,targetPages:state.targetPages,angle:state.angle,imageStyle:state.imageStyle,author:state.author,answers:state.answers,content:$('source-content').value}))}catch{}}
 function restoreDraft(){try{const data=JSON.parse(sessionStorage.getItem(STORE_DRAFT)||'null');if(!data||typeof data!=='object')return;if(typeof data.content==='string')$('source-content').value=data.content.slice(0,MAX_CONTENT);for(const q of QUESTIONS){if(typeof data.answers?.[q.id]==='string')state.answers[q.id]=data.answers[q.id].slice(0,100)}state.step=Number.isInteger(data.step)?Math.max(0,Math.min(TOTAL-1,data.step)):0;state.quickGoal=data.quickGoal===true;state.quickFormat=data.quickFormat===true;state.targetPages=Number.isInteger(data.targetPages)?Math.max(0,Math.min(50,data.targetPages)):0;state.angle=['auto','photo','compare','pillars','method'].includes(data.angle)?data.angle:'auto';state.imageStyle=['photoreal','people','3d','graphic'].includes(data.imageStyle)?data.imageStyle:'photoreal';state.author=typeof data.author==='string'?data.author.slice(0,90):'';$('author').value=state.author}catch{}}
 function error(message){$('error').textContent=message;$('error').hidden=!message}
 function updateCoach(){
  const box=$('guide-coach');if(!box)return;
  const raw=$('source-content').value.trim();
  if(!raw){box.textContent='Conseil : écrivez un titre court en 1re ligne, puis une idée par ligne.';return}
  const lines=raw.split(/\n+/).map(s=>s.trim()).filter(Boolean);
  const tips=[];
  if(lines[0]&&lines[0].length>85)tips.push('raccourcir la 1re ligne pour un titre plus percutant');
  if(lines.length<3&&state.answers.medium!=='square')tips.push('ajouter 2 à 3 idées (une par ligne) pour enrichir les pages');
  if(!/\d/.test(raw))tips.push('ajouter un chiffre clé ou un exemple concret');
  if(!state.answers.audience)tips.push('choisir votre auditoire ci-dessous pour adapter la lisibilité');
  if(lines.some(l=>l.length>190))tips.push('découper les phrases longues pour rester très lisible sur mobile');
  box.textContent=tips.length?'Pour améliorer : '+tips.slice(0,3).join(' · ')+'.':'Prêt ! Votre brief est clair, structuré et lisible.';
 }
 function updateContent(){const n=$('source-content').value.length;$('char-count').textContent=n+' caractère'+(n>1?'s':'');updateCoach();saveDraft()}
 function activeQuestion(){return QUESTIONS[state.step-1]||null}
 function persistCustom(){
  const q=activeQuestion();if(!q||$('custom-panel').hidden)return;
  const raw=$('custom-answer').value.trim().slice(0,100);
  if(raw)state.answers[q.id]=raw;
  else if(!OPTIONS[q.id].some(x=>x.id===state.answers[q.id]))state.answers[q.id]='';
  saveDraft();
 }
 function move(step){persistCustom();state.step=Math.max(0,Math.min(TOTAL-1,step));render()}
 function focusStep(){
  const target=state.step===0?$('content-title'):state.step===TOTAL-1?$('review-title'):$('question-title');
  if(!target)return;target.setAttribute('tabindex','-1');target.focus({preventScroll:true});
 }
 
 function orderedOptions(key){
  const values=OPTIONS[key];
  // Deterministic, contextual ordering; all options remain available.
  let suggested=null;
  if(key==='medium'&&state.answers.goal==='former')suggested='presentation';
  else if(key==='medium'&&state.answers.goal==='inspirer')suggested='linkedin';
  else if(key==='mood'&&state.answers.goal==='convaincre')suggested='premium';
  else if(key==='mood'&&state.answers.goal==='inspirer')suggested='impact';
  if(!suggested)return values;
  return [...values.filter(x=>x.id===suggested),...values.filter(x=>x.id!==suggested)];
 }
 function renderQuestion(){
  const q=activeQuestion();if(!q)return;
  $('question-eyebrow').textContent=q.eyebrow;
  $('question-title').textContent=q.title;
  $('question-description').textContent=q.subtitle;
  const root=$('choices');root.replaceChildren();root.dataset.kind=q.id;
  const symbols={
   public:'◎',clients:'✦',professionnels:'◇',equipe:'▦',
   informer:'▤',convaincre:'◎',inspirer:'✦',former:'◇',
   auto:'✧',linkedin:'▧',carrousel:'▤',presentation:'▭',
   story:'▯',affiche:'▣',a4:'▰'
  };
  for(const entry of orderedOptions(q.id)){
   const b=document.createElement('button');b.type='button';b.className='choice';b.dataset.value=entry.id;b.setAttribute('aria-pressed',String(state.answers[q.id]===entry.id));
   if(q.id==='mood'){
    const visual=document.createElement('span');visual.className='choice-visual choice-visual--'+entry.id;visual.setAttribute('aria-hidden','true');
    const detail=document.createElement('span');detail.className='visual-detail';visual.append(detail);b.append(visual);
   }else{
    const icon=document.createElement('span');icon.className='choice-icon';icon.setAttribute('aria-hidden','true');icon.textContent=symbols[entry.id]||'✧';b.append(icon);
   }
   const body=document.createElement('span');body.className='choice-body';
   const a=document.createElement('span');a.className='choice-title';a.textContent=entry.label;
   const d=document.createElement('span');d.className='choice-desc';d.textContent=entry.desc;body.append(a,d);b.append(body);
   b.addEventListener('click',()=>{if(isBusy)return;state.answers[q.id]=entry.id;$('custom-panel').hidden=true;$('custom-answer').value='';saveDraft();next()});root.append(b);
  }
  $('custom-toggle').setAttribute('aria-expanded','false');$('custom-panel').hidden=true;$('custom-answer').value='';
  if(state.answers[q.id]&&!OPTIONS[q.id].some(x=>x.id===state.answers[q.id])){
   $('custom-panel').hidden=false;$('custom-toggle').setAttribute('aria-expanded','true');$('custom-answer').value=state.answers[q.id];
  }
 }
 function renderReview(){
  $('review-content').textContent=$('source-content').value.trim();
  const root=$('review-answers');root.replaceChildren();
  const names={audience:'Pour qui',goal:'Objectif',medium:'Format',mood:'Ambiance'};
  for(let i=0;i<QUESTIONS.length;i++){
   const q=QUESTIONS[i],row=document.createElement('div');row.className='review-row';
   const left=document.createElement('div');const a=document.createElement('span');a.textContent=names[q.id];const b=document.createElement('strong');b.textContent=labelFor(q.id,state.answers[q.id]);left.append(a,b);
   const button=document.createElement('button');button.type='button';button.textContent='Modifier';button.addEventListener('click',()=>move(i+1));
   row.append(left,button);root.append(row);
  }
 }
 function render(shouldFocus=true){
  const s=state.step,review=s===TOTAL-1,question=s>0&&!review;
  if(document.body?.dataset)document.body.dataset.step=String(s);
  document.querySelectorAll('[data-quick-goal]').forEach(b=>b.setAttribute('aria-pressed',String(state.answers.goal===b.dataset.quickGoal)));
  document.querySelectorAll('[data-quick-format]').forEach(b=>b.setAttribute('aria-pressed',String(state.answers.medium===b.dataset.quickFormat)));
  document.querySelectorAll('[data-quick-audience]').forEach(b=>b.setAttribute('aria-pressed',String(state.answers.audience===b.dataset.quickAudience)));
  document.querySelectorAll('[data-quick-imgstyle]').forEach(b=>b.setAttribute('aria-pressed',String(state.imageStyle===b.dataset.quickImgstyle)));
  document.querySelectorAll('[data-quick-angle]').forEach(b=>b.setAttribute('aria-pressed',String(state.angle===b.dataset.quickAngle)));
  document.querySelectorAll('[data-quick-pages]').forEach(b=>b.setAttribute('aria-pressed',String(state.targetPages===Number(b.dataset.quickPages))));
  $('content-step').hidden=s!==0;
  $('question-step').hidden=!question;
  $('review-step').hidden=!review;
  $('phase-label').textContent=s===0?'Votre contenu':review?'Vérification':QUESTIONS[s-1].eyebrow.toLocaleLowerCase('fr-FR');
  $('step-count').textContent=String(s+1).padStart(2,'0')+' / '+String(TOTAL).padStart(2,'0');
  const pct=Math.round(s/(TOTAL-1)*100);$('progress-fill').style.width=pct+'%';$('progress').setAttribute('aria-valuenow',String(pct));
  $('back').hidden=s===0;$('skip').hidden=!question;
  $('next').innerHTML='';$('next').append(document.createTextNode(review?'Créer 3 propositions':s===0?'Affiner mon projet ':'Continuer '));
  if(!review){const arrow=document.createElement('span');arrow.setAttribute('aria-hidden','true');arrow.textContent='→';$('next').append(arrow)}
  if(question)renderQuestion();
  if(review)renderReview();
  error('');updateContent();
  if(window.scrollY>100)window.scrollTo({top:0,behavior:'auto'});
  if(shouldFocus)focusStep();
 }
 function validateContent(){
  const value=$('source-content').value.trim();if(!value){error('Ajoutez votre contenu avant de continuer.');$('source-content').focus();return false}
  if(value.length>MAX_CONTENT){error('Contenu trop long. Limite de 16 000 caractères.');return false}
  return true;
 }
 function next(){
  if(isBusy)return;
  if(state.step===0&&!validateContent())return;
  persistCustom();
  if(state.step===TOTAL-1){submit();return}
  let target=state.step+1;
  if(target===2&&state.quickGoal&&state.answers.goal)target=3;
  if(target===3&&state.quickFormat&&state.answers.medium)target=4;
  state.step=target;render()
 }
 function prev(){if(isBusy||state.step===0)return;move(state.step-1)}
 function skip(){if(isBusy||!activeQuestion())return;state.answers[activeQuestion().id]='';$('custom-panel').hidden=true;$('custom-answer').value='';let target=state.step+1;if(target===2&&state.quickGoal&&state.answers.goal)target=3;if(target===3&&state.quickFormat&&state.answers.medium)target=4;state.step=target;render()}
 function submit(){
  if(!validateContent())return;
  isBusy=true;$('next').disabled=true;
  const payload={
   version:1,
   createdAt:Date.now(),
   content:$('source-content').value.trim(),
   author:state.author.trim().slice(0,90),
   targetPages:state.targetPages||0,
   angle:state.angle||'auto',
   imageStyle:state.imageStyle||'photoreal',
   context:{...state.answers}
  };
  try{sessionStorage.setItem(STORE_PENDING,JSON.stringify(payload));sessionStorage.removeItem(STORE_DRAFT);location.assign('./studio.html?guided=1')}
  catch(e){error('Le navigateur bloque la transmission entre les pages. Votre contenu est toujours présent : téléchargez une copie avant de quitter.');$('backup-draft').hidden=false;isBusy=false;$('next').disabled=false}
 }
 function toggleCustom(){
  const box=$('custom-panel');const show=box.hidden;
  if(!show)persistCustom();
  box.hidden=!show;$('custom-toggle').setAttribute('aria-expanded',String(show));
  if(show)$('custom-answer').focus()
 }
 // Voice is an optional browser capability. No audio is sent to Studio's backend.
 function stopVoice(){if(recognition){try{recognition.stop()}catch{}}}
 function beginVoice(){
  if(recognition){stopVoice();return}
  if(!window.isSecureContext){$('voice-notice').textContent='La dictée requiert une connexion HTTPS ou localhost.';return}
  if(navigator.onLine===false)$('voice-notice').textContent='Vous êtes hors ligne. La dictée ne fonctionnera que si votre navigateur prend en charge la reconnaissance locale.';
  const API=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!API){$('voice-notice').textContent='Dictée indisponible sur ce navigateur. Saisissez votre contenu au clavier.';return}
  try{
   const r=new API();
   if(!('processLocally' in r)){
    $('voice-notice').textContent='Ce navigateur ne garantit pas de dictée locale. Utilisez le clavier ou sa dictée hors ligne si disponible.';return;
   }
   r.processLocally=true;recognition=r;r.lang='fr-FR';r.continuous=true;r.interimResults=true;
   originalSpeech=$('source-content').value.trim();speechHadResult=false;
   $('mic-start').setAttribute('aria-pressed','true');$('mic-start').hidden=false;$('mic-stop').hidden=false;
   $('voice-label').textContent='Je vous écoute…';
   $('voice-notice').textContent='Dictée en cours. Terminez lorsque vous avez fini.';
   r.onresult=event=>{
    if(recognition!==r)return;
    // event.results contient les segments finaux ET provisoires de la session.
    // On reconstruit le transcript une fois à chaque événement.
    const segments=[];for(let i=0;i<event.results.length;i++){const value=text(event.results[i][0]?.transcript).trim();if(value)segments.push(value)}
    const transcript=segments.join(' ');speechHadResult=!!transcript;
    const prefix=originalSpeech?originalSpeech+'\n':'';
    $('source-content').value=(prefix+transcript).slice(0,MAX_CONTENT);updateContent();
   };
   r.onerror=e=>{if(recognition!==r)return;$('voice-notice').textContent='Dictée interrompue : '+(e.error||'erreur du navigateur')+'. Votre texte reste modifiable.'};
   r.onend=()=>{if(recognition!==r)return;recognition=null;$('mic-start').hidden=false;$('mic-start').setAttribute('aria-pressed','false');$('mic-stop').hidden=true;$('voice-label').textContent='Touchez pour dicter votre contenu';if(speechHadResult)$('voice-notice').textContent='Dictée ajoutée au contenu. Relisez avant de continuer.';updateContent();
    const continuation=afterVoice;afterVoice=null;if(typeof continuation==='function')continuation()};
   r.start();
  }catch{recognition=null;$('mic-start').hidden=false;$('mic-start').setAttribute('aria-pressed','false');$('mic-stop').hidden=true;$('voice-label').textContent='Touchez pour dicter votre contenu';$('voice-notice').textContent='Impossible de démarrer la dictée. Vérifiez l’autorisation du micro.'}
 }
 $('backup-draft').addEventListener('click',()=>{
  const data={version:1,content:$('source-content').value,context:{...state.answers},exportedAt:new Date().toISOString()};
  const file=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(file),a=document.createElement('a');
  a.href=url;a.download='studio-brouillon.json';document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1200);
 });
 $('mic-start').addEventListener('click',beginVoice);
 $('mic-stop').addEventListener('click',stopVoice);
 $('next').addEventListener('click',()=>{if(recognition){afterVoice=next;stopVoice()}else next()});
 $('back').addEventListener('click',prev);
 $('skip').addEventListener('click',skip);
 $('custom-toggle').addEventListener('click',toggleCustom);
 $('custom-answer').addEventListener('input',persistCustom);
 $('custom-answer').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();next()}});
 $('author').addEventListener('input',()=>{state.author=$('author').value.slice(0,90);saveDraft()});
 $('create-direct').addEventListener('click',()=>{if(recognition){afterVoice=submit;stopVoice()}else submit()});
 document.querySelectorAll('[data-quick-format]').forEach(b=>b.addEventListener('click',()=>{state.answers.medium=b.dataset.quickFormat;state.quickFormat=true;saveDraft();document.querySelectorAll('[data-quick-format]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.quickFormat===state.answers.medium)))}));
 $('source-content').addEventListener('input',()=>{
  if(recognition){
   const r=recognition;recognition=null;afterVoice=null;
   try{r.abort()}catch{}
   $('mic-start').hidden=false;$('mic-start').setAttribute('aria-pressed','false');
   $('mic-stop').hidden=true;$('voice-label').textContent='Touchez pour dicter votre contenu';
   $('voice-notice').textContent='Dictée arrêtée : vos modifications manuelles sont conservées.';
  }
  updateContent()
 });

 document.querySelectorAll('[data-edit-step]').forEach(b=>b.addEventListener('click',()=>{state.step=Number(b.dataset.editStep);render()}));
 document.querySelectorAll('[data-quick-goal]').forEach(b=>b.addEventListener('click',()=>{
  const goal=b.dataset.quickGoal;
  state.answers.goal=state.answers.goal===goal?'':goal;
  state.quickGoal=!!state.answers.goal;
  saveDraft();
  document.querySelectorAll('[data-quick-goal]').forEach(chip=>chip.setAttribute('aria-pressed',String(state.answers.goal===chip.dataset.quickGoal)));
 }));
 document.querySelectorAll('[data-quick-angle]').forEach(b=>b.addEventListener('click',()=>{
  state.angle=b.dataset.quickAngle||'auto';
  saveDraft();
  document.querySelectorAll('[data-quick-angle]').forEach(chip=>chip.setAttribute('aria-pressed',String(state.angle===chip.dataset.quickAngle)));
 }));
 document.querySelectorAll('[data-quick-pages]').forEach(b=>b.addEventListener('click',()=>{
  state.targetPages=Number(b.dataset.quickPages)||0;
  saveDraft();
  document.querySelectorAll('[data-quick-pages]').forEach(chip=>chip.setAttribute('aria-pressed',String(state.targetPages===Number(chip.dataset.quickPages))));
 }));
 document.querySelectorAll('[data-quick-audience]').forEach(b=>b.addEventListener('click',()=>{
  const v=b.dataset.quickAudience||'';
  state.answers.audience=state.answers.audience===v?'':v;
  updateCoach();saveDraft();
  document.querySelectorAll('[data-quick-audience]').forEach(chip=>chip.setAttribute('aria-pressed',String(state.answers.audience===chip.dataset.quickAudience)));
 }));
 document.querySelectorAll('[data-quick-imgstyle]').forEach(b=>b.addEventListener('click',()=>{
  state.imageStyle=b.dataset.quickImgstyle||'photoreal';
  saveDraft();
  document.querySelectorAll('[data-quick-imgstyle]').forEach(chip=>chip.setAttribute('aria-pressed',String(state.imageStyle===chip.dataset.quickImgstyle)));
 }));
 const inspiration=$('inspiration-dialog');
 const samples={
  ia:'Les agents IA transforment le travail.\nIls comprennent des objectifs et peuvent agir dans les outils.\nL’humain garde le contrôle et valide les décisions.',
  impact:'L’avenir ne se regarde pas, il se construit.\nUn message clair.\nUne nouvelle manière de passer à l’action.',
  science:'Comment fonctionne une intelligence artificielle ?\nElle analyse des informations.\nElle propose des réponses.\nSes résultats doivent être vérifiés.',
  story:'Le futur du travail en quatre idées.\nComprendre les outils.\nChoisir ce que l’on délègue.\nGarder la responsabilité humaine.\nMesurer les résultats.'
 };
 $('nav-create').addEventListener('click',()=>{
  if(state.step===0){
   if($('source-content').value.trim())submit();
   else{error('Écrivez ou dictez votre idée ci-dessus, puis touchez « Créer trois propositions ».');$('source-content').focus()}
   return;
  }
  move(0);
 });
 $('nav-inspire').addEventListener('click',()=>inspiration.showModal());
 $('inspiration-close').addEventListener('click',()=>inspiration.close());
 document.querySelectorAll('[data-inspiration]').forEach(b=>b.addEventListener('click',()=>{
  const chosen=samples[b.dataset.inspiration];if(!chosen)return;
  if($('source-content').value.trim()&&!confirm('Remplacer votre idée actuelle par cet exemple ?'))return;
  $('source-content').value=chosen;state.step=0;state.quickGoal=false;state.quickFormat=true;state.answers={audience:'',goal:'',medium:'carrousel',mood:'auto'};updateContent();render();
  inspiration.close();$('source-content').focus();
 }));
 inspiration.addEventListener('click',e=>{if(e.target===inspiration)inspiration.close()});

 restoreDraft();render(false);
 if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});
 if(window.visualViewport){
  const adjust=()=>{const v=window.visualViewport,lift=Math.max(0,window.innerHeight-v.height-v.offsetTop);
   document.documentElement.style.setProperty('--keyboard-lift',lift+'px');
   document.documentElement.classList.toggle('keyboard-open',lift>95)};
  window.visualViewport.addEventListener('resize',adjust);window.visualViewport.addEventListener('scroll',adjust);adjust();
 }
 
})();
