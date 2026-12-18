'use strict';
/* Dictée locale uniquement lorsqu'elle est prise en charge par le navigateur.
   Aucun service vocal distant autorisé par le code de Studio. */
(()=>{
const get=id=>document.getElementById(id);
const btn=get('voice-start'),label=get('voice-label'),brief=get('brief'),panel=get('voice-panel'),preview=get('voice-preview'),stopBtn=get('voice-stop'),cancelBtn=get('voice-cancel'),status=get('voice-status');
if(!btn||!brief||!panel||!preview||!stopBtn||!cancelBtn||!status||!label)return;
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
let session=null;
const tell=message=>{status.textContent=message};
function render(s){
 const active=!!s;
 btn.setAttribute('aria-pressed',String(active));label.textContent=active?'Écoute…':'Dicter';
 panel.hidden=!active;stopBtn.disabled=!active||s.stopping;cancelBtn.disabled=!active;
 preview.textContent=active?(s.transcript||'Parlez naturellement…'):'';
}
function finish(s,commit,message){
 if(session!==s)return;
 clearTimeout(s.timer);session=null;
 const spoken=s.transcript.trim();
 if(commit&&spoken){
   const existing=brief.value;
   const separator=existing.trim()&&!/\s$/.test(existing)?'\n':'';
   brief.value=existing+separator+spoken;
   brief.dispatchEvent(new Event('input',{bubbles:true}));
 }
 render(null);
 tell(message||(commit&&spoken?'Dictée ajoutée. Relisez le brief avant de créer.':'Aucun texte reconnu. Vous pouvez réessayer.'));
 if(commit&&spoken){brief.focus();brief.setSelectionRange(brief.value.length,brief.value.length)}
}
function terminate(commit){
 const s=session;if(!s)return;
 if(!commit){finish(s,false,'Dictée annulée. Votre brief est inchangé.');try{s.rec.abort()}catch{}return}
 if(s.stopping)return;s.stopping=true;render(s);tell('Finalisation de la transcription…');
 // Certains navigateurs n'émettent pas onend après une erreur de service.
 s.timer=setTimeout(()=>{if(session!==s)return;finish(s,true);try{s.rec.abort()}catch{}},3500);
 try{s.rec.stop()}catch{finish(s,true)}
}
function start(){
 if(session)return;
 if(!Recognition){tell('Reconnaissance vocale indisponible dans ce navigateur. Utilisez Chrome ou Edge compatible, ou la dictée de votre clavier.');return}
 if(!window.isSecureContext){tell('Le microphone nécessite HTTPS ou localhost.');return}
 // Pas de dépendance à navigator.onLine : le moteur doit fonctionner localement.
 let rec;
 try{rec=new Recognition()}catch{tell('Impossible d’initialiser la reconnaissance vocale.');return}
 if(!('processLocally' in rec)){
  tell('Dictée locale non disponible dans ce navigateur. Utilisez le clavier ou sa fonction hors ligne.');return;
 }
 rec.processLocally=true;
 const s={rec,transcript:'',finalText:'',stopping:false,timer:null,error:null};
 rec.lang='fr-FR';rec.continuous=true;rec.interimResults=true;rec.maxAlternatives=1;
 rec.onstart=()=>{if(session!==s)return;tell('Micro actif. Décrivez le contenu, le style, les couleurs et le format souhaités.');render(s)};
 rec.onresult=e=>{
   if(session!==s)return;
   // Relire la liste complète évite de dupliquer les résultats intermédiaires.
   let finals=[],interims=[];
   for(let i=0;i<e.results.length;i++){const result=e.results[i];const t=result[0]?.transcript?.trim();if(t)(result.isFinal?finals:interims).push(t)}
   s.finalText=finals.join(' ');s.transcript=[s.finalText,interims.join(' ')].filter(Boolean).join(' ');render(s);
 };
 rec.onerror=e=>{
   if(session!==s)return;
   const errors={'not-allowed':'Accès au microphone refusé. Autorisez-le dans les paramètres du navigateur.','service-not-allowed':'Service de reconnaissance vocale non autorisé.','audio-capture':'Aucun microphone accessible.','network':'Service vocal indisponible ou connexion interrompue.','no-speech':'Aucune parole détectée. Réessayez.','aborted':'Dictée interrompue.','language-not-supported':'Reconnaissance du français indisponible.'};
   const message=errors[e.error]||'Reconnaissance vocale interrompue.';
   finish(s,!!s.transcript,message+(s.transcript?' Le texte reconnu a été conservé.':''));
 };
 rec.onend=()=>{if(session===s)finish(s,true)};
 session=s;render(s);tell('Activation du microphone…');
 s.timer=setTimeout(()=>{if(session!==s||s.stopping)return;finish(s,false,'Le microphone ne répond pas. Vérifiez les autorisations.');try{rec.abort()}catch{}},12000);
 const started=rec.onstart;rec.onstart=()=>{clearTimeout(s.timer);s.timer=null;started()};
 try{rec.start()}catch{finish(s,false,'Impossible de démarrer la dictée. Vérifiez le microphone.')}
}
btn.addEventListener('click',()=>session?terminate(true):start());
stopBtn.addEventListener('click',()=>terminate(true));cancelBtn.addEventListener('click',()=>terminate(false));
window.addEventListener('pagehide',()=>{if(session)terminate(false)});
if(!Recognition){btn.disabled=true;tell('Dictée native non prise en charge. La saisie clavier reste disponible.')}
})();