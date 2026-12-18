'use strict';
/* Studio integration. Uses the editor's existing document, history and save pipeline. */
(()=>{
 const Q=window.StudioQuality,by=id=>document.getElementById(id);
 if(!Q||!by('stage'))return;
 const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
 const action=(label,fn)=>{const b=make('button',label);b.type='button';b.addEventListener('click',fn);return b};
 const dialog=make('dialog',null,'companion');dialog.setAttribute('aria-label','Assistant et coach Studio');
 const top=make('div',null,'companion-top'),heading=make('div');heading.append(make('p','STUDIO / ASSISTANT','companion-kicker'),make('h2','Votre atelier'));top.append(heading,action('Fermer',()=>dialog.close()));dialog.append(top);
 const nav=make('div',null,'companion-tabs');nav.setAttribute('role','group');nav.setAttribute('aria-label','Mode de travail');dialog.append(nav);
 const body=make('div',null,'companion-body');dialog.append(body);
 const launch=action('Assistant · Coach',()=>{dialog.showModal();show('chat')});launch.className='companion-launch';document.querySelector('header .spacer')?.after(launch);
 document.body.append(dialog);
 let mode='chat',recognizer=null,timeout=null,proposal=null,startTime=0,tick=null,enabledAI=false;
 const conversation=[];
 const measureTextBlock=o=>{measure.font=(o.weight||400)+' '+o.size+'px '+o.font;const rows=lines(o);return{height:rows.length*o.size*1.22,width:Math.max(0,...rows.map(v=>measure.measureText(v).width))}};
 function stopVoice(){if(recognizer){const r=recognizer;recognizer=null;try{r.abort()}catch{}}clearTimeout(timeout)}
 function stopTimer(){clearInterval(tick);tick=null;startTime=0}
 function show(tab){
  stopVoice();stopTimer();mode=tab;proposal=null;body.replaceChildren();
  nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
  if(tab==='chat')chat();if(tab==='quality')quality();if(tab==='coach')coach();
 }
 for(const [id,label] of [['chat','Conversation'],['quality','Contrôle qualité'],['coach','Répétition']]){
  const b=action(label,()=>show(id));b.dataset.tab=id;nav.append(b);
 }
 function notice(root,text){const n=make('p',text,'companion-note');n.setAttribute('role','status');root.append(n);return n}
 function micButton(root,input){
  const n=notice(root,'La dictée locale dépend du navigateur et des langues installées.');
  const b=action('🎙 Dicter',()=>{
   if(recognizer){stopVoice();b.textContent='🎙 Dicter';n.textContent='Micro arrêté.';return}
   const R=window.SpeechRecognition||window.webkitSpeechRecognition;
   if(!R||!window.isSecureContext){n.textContent='Micro indisponible. Utilisez le clavier ou sa dictée.';return}
   let r;try{r=new R()}catch{n.textContent='Micro indisponible.';return}
   if(!('processLocally' in r)){n.textContent='Ce navigateur ne propose pas de dictée locale. Utilisez la dictée du clavier.';return}
   r.processLocally=true;r.lang='fr-FR';r.continuous=true;r.interimResults=true;
   const prefix=input.value.trim();recognizer=r;b.textContent='Arrêter le micro';
   r.onresult=e=>{if(recognizer!==r)return;const s=Array.from(e.results,x=>x[0].transcript.trim()).join(' ');input.value=[prefix,s].filter(Boolean).join(' ');input.dispatchEvent(new Event('input',{bubbles:true}))};
   const end=()=>{if(recognizer!==r)return;recognizer=null;b.textContent='🎙 Dicter'};
   r.onerror=e=>{n.textContent='Dictée indisponible ('+e.error+'). Le clavier reste utilisable.';end()};
   r.onend=()=>{end();n.textContent='Dictée terminée. Relisez le texte.'};
   try{r.start();n.textContent='Micro actif. Arrêtez après avoir parlé.'}catch{end();n.textContent='Impossible de démarrer le micro.'}
  });root.insertBefore(b,n);
 }
 function messages(){const list=make('div',null,'companion-messages');list.setAttribute('role','log');list.setAttribute('aria-live','polite');body.append(list);return (s,who='Studio')=>{const m=make('p',null,'companion-message');m.append(make('strong',who),make('span',s));list.append(m);list.scrollTop=list.scrollHeight}}
 function runCommand(c){
  const p=current(),o=obj();
  if(c.type==='background')mutate(()=>p.bg=c.value);
  else if(c.type==='color'&&o&&!o.locked)mutate(()=>o.fill=c.value);
  else if(c.type==='center'&&o&&!o.locked)mutate(()=>{o.x=(p.w-o.w)/2;o.y=(p.h-o.h)/2});
  else if(c.type==='titleSize'){const t=p.objects.filter(x=>x.type==='text'&&!x.locked&&!x.hidden).sort((a,b)=>b.size-a.size)[0];if(!t)throw Error('Aucun texte modifiable.');mutate(()=>t.size=clamp(t.size*c.value,8,500))}
  else throw Error('Sélectionnez un calque modifiable dans l’atelier.');
 }
 function chat(){
  const appendMessage=messages();const say=(s,who='Studio')=>{conversation.push({who,text:s});if(conversation.length>20)conversation.shift();appendMessage(s,who)};
  for(const m of conversation)appendMessage(m.text,m.who);
  say('Décrivez le résultat souhaité. Je peux harmoniser les couleurs, améliorer le contraste, ajuster le titre ou changer le fond. Vous verrez un aperçu avant de valider.');
  const input=make('textarea');input.rows=3;input.placeholder='Décrivez votre demande…';input.setAttribute('aria-label','Votre demande');body.append(input);
  const controls=make('div',null,'companion-actions');body.append(controls);
  const confirmBox=make('div',null,'companion-proposal');confirmBox.hidden=true;body.append(confirmBox);
  function proposePlan(plan,label){
   if(!plan)return false;
   proposal=plan;confirmBox.replaceChildren(make('strong','Aperçu de la retouche'),make('p',label));
   if(!plan.ops.length){
    for(const n of plan.notes||[])confirmBox.append(make('p',n));
    confirmBox.append(action('Fermer l’aperçu',()=>{proposal=null;confirmBox.hidden=true}));confirmBox.hidden=false;return true;
   }
   const next=Q.applyPlan(doc.pages,plan),index=plan.scope.includes(doc.active)?doc.active:plan.scope[0];
   const preview=svg('svg',{role:'img','aria-label':'Aperçu de la page après retouche'});draw(next[index],preview);
   const frame=make('div',null,'companion-preview');frame.append(preview);confirmBox.append(frame);
   confirmBox.append(make('p',plan.ops.length+' modification(s) · '+plan.scope.length+' page(s) ciblée(s).'));
   for(const n of plan.notes||[])confirmBox.append(make('p',n,'companion-note'));
   confirmBox.append(action('Appliquer',()=>{
    try{mutate(()=>{doc.pages=next});say('Retouche appliquée. Utilisez Annuler dans l’atelier pour revenir en arrière.')}
    catch(e){say('Retouche impossible : '+e.message)}
    proposal=null;confirmBox.hidden=true;
   }),action('Annuler',()=>{proposal=null;confirmBox.hidden=true}));confirmBox.hidden=false;return true;
  }
  function propose(c,label){
   let request='';
   if(c.type==='background')request='fond '+c.value;
   if(c.type==='color')request='couleur '+c.value;
   if(c.type==='center')request='centrer';
   if(c.type==='titleSize')request=c.value>1?'agrandir le titre':'réduire le titre';
   return proposePlan(Q.plan(request,doc.pages,doc.active,selected,measureTextBlock),label);
  }
  async function send(){
   const value=input.value.trim();if(!value)return;stopVoice();say(value,'Vous');input.value='';confirmBox.hidden=true;proposal=null;
   if(/qualité|qualite|analy|audit|contrôle|controle/i.test(value)){show('quality');return}
   if(/répét|repet|coach/i.test(value)){show('coach');return}
   const plan=Q.plan(value,doc.pages,doc.active,selected,measureTextBlock);
   if(plan&&proposePlan(plan,'Proposition pour '+(plan.scope.length>1?'le document':'la page active')+'.'))return;
   if(enabledAI){say('Analyse locale en cours…');try{
    const res=await fetch('./api/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:value,page:summaryPage(current()),history:conversation.slice(-6)}),signal:AbortSignal.timeout(95000)});
    if(!res.ok)throw Error('Service local indisponible');const a=await res.json();say(a.reply||'Réponse vide.');
    const allowed=['background','color','center','titleSize'];if(allowed.includes(a.command?.type)){
     const c=a.command;if((['background','color'].includes(c.type)&&/^#[0-9a-f]{6}$/i.test(c.value))||c.type==='center'||(c.type==='titleSize'&&[1.15,.87].includes(c.value)))propose(c,'Modification proposée par le modèle local.');
    }
   }catch(e){say('IA locale indisponible. Les commandes simples restent actives.')}}else say('Je ne sais pas encore appliquer cette demande. Essayez « rends cette page plus professionnelle », « améliore le contraste », « fond sombre » ou « agrandis le titre ». Pour une couleur précise, sélectionnez un texte puis indiquez « couleur #155EEF ».');
  }
  controls.append(action('Envoyer',send));
  const suggestions=make('div',null,'companion-suggestions');
  for(const s of ['Rends cette page plus professionnelle','Améliore le contraste','Agrandis le titre','Fond sombre']){
   suggestions.append(action(s,()=>{input.value=s;send()}));
  }
  body.append(suggestions);micButton(body,input);
  body.append(action('Lire la dernière réponse',()=>{
   const last=[...conversation].reverse().find(x=>x.who==='Studio');if(!last||!('speechSynthesis' in window))return;
   const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith('fr'));
   if(!voice){say('Aucune voix française locale disponible.');return}
   speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(last.text);u.voice=voice;u.lang=voice.lang;speechSynthesis.speak(u);
  }));
  if(['localhost','127.0.0.1'].includes(location.hostname)){
   const ai=action(enabledAI?'Désactiver l’IA locale':'Activer l’IA locale',()=>{enabledAI=!enabledAI;ai.textContent=enabledAI?'Désactiver l’IA locale':'Activer l’IA locale';say(enabledAI?'Les demandes seront envoyées au serveur local Ollama.':'Mode commandes locales activé.')});body.append(ai);
  }
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send()}});
 }
 function summaryPage(p){return{width:p.w,height:p.h,background:p.bg,texts:p.objects.filter(o=>o.type==='text'&&!o.hidden).slice(0,5).map(o=>String(o.text).slice(0,100))}}
 function quality(){
  body.append(make('h3','Analyse du document'));
  const all=doc.pages,issues=Q.inspect(all,measureTextBlock),errors=issues.filter(x=>x.severity==='error').length,warnings=issues.filter(x=>x.severity==='warning').length;
  notice(body,all.length+' page(s) · '+errors+' erreur(s) · '+warnings+' point(s) à vérifier. Les photos et fonds complexes nécessitent une vérification visuelle.');
  const list=make('div',null,'companion-issues');body.append(list);
  for(const i of issues.filter(x=>x.severity!=='info').slice(0,80)){
   const row=make('div',null,'companion-issue');row.append(make('strong','Page '+(i.page+1)+' · '+(i.severity==='error'?'À corriger':'À vérifier')),make('p',i.message),action('Voir',()=>{doc.active=i.page;selected=i.id;render();dialog.close()}));list.append(row);
  }
  if(!errors&&!warnings)notice(body,'Aucun défaut mesuré par les contrôles automatiques.');
  const fixes=Q.safeFix(all,issues,measureTextBlock);
  if(fixes.count){body.append(action('Prévisualiser les corrections',()=>{
   const preview=make('div',null,'companion-proposal');preview.append(make('p',fixes.count+' correction(s) proposée(s) sur une copie. Les tailles ou couleurs des textes concernés seront ajustées.'),action('Appliquer au document',()=>{mutate(()=>{doc.pages=fixes.pages});show('quality')}),action('Annuler',()=>preview.remove()));body.append(preview);
  }))}
  if(['localhost','127.0.0.1'].includes(location.hostname)){
   const improve=action('Préparer des retouches avec l’IA locale',async()=>{
    improve.disabled=true;const n=notice(body,'Préparation des retouches…');
    try{
     const pages=doc.pages.map(p=>({width:p.w,height:p.h,background:p.bg,texts:p.objects.filter(o=>o.type==='text'&&!o.hidden&&!o.locked).slice(0,5).map(o=>({id:o.id,text:String(o.text).slice(0,100),size:o.size,color:o.fill,width:o.w,height:o.h}))}));
     const res=await fetch('./api/improve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pages}),signal:AbortSignal.timeout(95000)});
     if(!res.ok)throw Error();const result=await res.json();n.textContent=result.reason||'Analyse terminée.';
     const valid=[];
     for(const c of result.changes||[]){
      const p=doc.pages[c.page-1],o=p?.objects.find(x=>x.id===c.id&&x.type==='text'&&!x.locked&&!x.hidden);if(!o||valid.some(v=>v.o.id===o.id&&v.type===c.type))continue;
      if(c.type==='color'&&/^#[0-9a-f]{6}$/i.test(c.value))valid.push({o,type:'color',value:c.value});
      if(c.type==='size'){const v=Number(c.value);if(Number.isFinite(v)&&v>=Math.max(8,o.size*.85)&&v<=Math.min(500,o.size*1.15)){const trial={...o,size:v};const m=measureTextBlock(trial);if(m.height<=o.h+1&&m.width<=o.w+1)valid.push({o,type:'size',value:v})}}
     }
     if(!valid.length){notice(body,'Aucune retouche proposée ne respecte les limites de sécurité.');return}
     const box=make('div',null,'companion-proposal');for(const v of valid)box.append(make('p',String(v.o.text).slice(0,40)+' · '+(v.type==='color'?'couleur '+v.value:'taille '+v.value)));
     box.append(action('Appliquer ces retouches',()=>{mutate(()=>{for(const v of valid){if(v.type==='color')v.o.fill=v.value;else v.o.size=v.value}});show('quality')}),action('Ignorer',()=>box.remove()));body.append(box);
    }catch{n.textContent='IA locale indisponible. Vérifiez le serveur et le modèle Ollama.'}finally{improve.disabled=false}
   });body.append(improve);
   const b=action('Demander une critique à l’IA locale',async()=>{
    b.disabled=true;const n=notice(body,'Analyse par Ollama en cours…');
    try{const res=await fetch('./api/critique',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pages:doc.pages.map(summaryPage)}),signal:AbortSignal.timeout(95000)});if(!res.ok)throw Error();const v=await res.json();n.textContent=v.summary;for(const x of v.issues)notice(body,'Page '+x.page+' · '+x.message)}
    catch{n.textContent='Ollama ou le modèle local est indisponible. Consultez le guide PC.'}finally{b.disabled=false}
   });body.append(b);
  }
 }
 function coach(){
  body.append(make('h3','Répéter la présentation'));
  notice(body,'Répétez la page active, puis comparez votre transcription aux points du support.');
  const duration=make('select');duration.setAttribute('aria-label','Durée cible');
  for(const n of [1,2,3,5,10]){const opt=make('option',n+' min');opt.value=String(n*60);duration.append(opt)}
  duration.value='120';body.append(duration);
  const clock=make('p','00:00','companion-clock');clock.setAttribute('role','timer');body.append(clock);
  const prompts=current().objects.filter(o=>o.type==='text'&&!o.hidden).sort((a,b)=>b.size-a.size).slice(0,5).map(o=>o.text);
  const cues=make('div',null,'companion-proposal');cues.append(make('strong','Repères de la page '+(doc.active+1)));
  for(const t of prompts)cues.append(make('p',t.slice(0,200)));body.append(cues);
  const start=action('Démarrer le chronomètre',()=>{
   if(startTime){stopTimer();start.textContent='Démarrer le chronomètre';return}
   startTime=Date.now();start.textContent='Arrêter le chronomètre';
   const update=()=>{const sec=Math.floor((Date.now()-startTime)/1000);clock.textContent=String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');clock.classList.toggle('over',sec>Number(duration.value))};
   update();tick=setInterval(update,250);
  });body.append(start);
  const transcript=make('textarea');transcript.rows=4;transcript.placeholder='Transcription de votre répétition';transcript.setAttribute('aria-label','Transcription de la répétition');body.append(transcript);micButton(body,transcript);
  body.append(action('Analyser ma répétition',()=>{
   const words=s=>new Set(s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(w=>w.length>=5));
   const said=words(transcript.value);if(!said.size){notice(body,'Ajoutez une transcription avant l’analyse.');return}
   const missing=prompts.filter(t=>{const key=words(t);return key.size>=2&&![...key].some(w=>said.has(w))});
   notice(body,missing.length?'Points sans mot commun avec la transcription : '+missing.map(x=>x.slice(0,85)).join(' · '):'Les repères partagent des mots avec votre transcription. Vérifiez le sens et le rythme vous-même.');
  }));
  body.append(action('Lire les repères',()=>{
   if(!('speechSynthesis' in window)){notice(body,'Lecture vocale indisponible.');return}
   const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith('fr'));
   if(!voice){notice(body,'Aucune voix française locale disponible sur cet appareil.');return}
   speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(prompts.join('. '));u.voice=voice;u.lang=voice.lang;speechSynthesis.speak(u);
  })); 
 }
 dialog.addEventListener('close',()=>{stopVoice();stopTimer();if('speechSynthesis' in window)speechSynthesis.cancel()});
})();
