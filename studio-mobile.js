'use strict';
/* Mobile shell: only switches views, reuses the same editor and local document. */
(()=>{
const get=id=>document.getElementById(id);
const main=document.querySelector('main'),media=window.matchMedia('(max-width:760px)');
let currentView='create',panel='cinema',textTarget=null,installEvent=null;
function refresh(){
 const o=obj();get('mobile-project-title').textContent=doc.name||'Votre création';
 get('mobile-selection').textContent=o?(o.locked?'Élément verrouillé':(o.photoSlot||o.photoSource)?'Touchez la photo pour la remplacer':o.type==='text'?'Touchez Texte pour modifier la rédaction':'Sélectionnez Modifier pour les propriétés'):'Touchez le cadre photo pour importer une image';
 get('mobile-undo').disabled=!undoStack.length;get('mobile-redo').disabled=!redoStack.length;
}
function show(view,subpanel){
 if(!media.matches)return;
 if(!['create','edit','projects','more','properties','panel'].includes(view))return;
 currentView=view;if(subpanel)panel=subpanel;main.dataset.mobileView=view;
 const p=view==='create'?'create':view==='projects'?'projects':view==='panel'?panel:null;
 if(p){const tab=document.querySelector('main>nav:not(#mobile-nav) [data-tab="'+p+'"]');if(tab)tab.click();get('library').scrollTop=0}
 const nav=view==='properties'?'edit':view==='panel'?'more':view;
 get('mobile-nav').querySelectorAll('[data-mobile-view]').forEach(b=>{if(b.dataset.mobileView===nav)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 if(view==='edit'){requestAnimationFrame(()=>{fit();refresh()})}
 if(view==='properties')get('inspector').scrollTop=0;
}
function textEdit(o){
 if(!media.matches||!o||o.type!=='text'||o.locked)return false;
 const d=get('mobile-text-dialog');if(d.open)return true;
 textTarget={project:doc.id,page:current().id,object:o.id};get('mobile-text-value').value=o.text;d.returnValue='cancel';d.showModal();requestAnimationFrame(()=>{get('mobile-text-value').focus();get('mobile-text-value').select()});return true
}
window.studioMobileTextEdit=textEdit;
get('mobile-text-dialog').addEventListener('close',()=>{const d=get('mobile-text-dialog'),target=textTarget;textTarget=null;if(d.returnValue!=='save'||!target||doc.id!==target.project||current().id!==target.page)return;const o=current().objects.find(x=>x.id===target.object);if(!o||o.locked)return;const value=get('mobile-text-value').value.slice(0,10000);if(value!==o.text)mutate(()=>o.text=value)});
get('mobile-nav').querySelectorAll('[data-mobile-view]').forEach(b=>b.onclick=()=>{
 show(b.dataset.mobileView);
});
get('mobile-more').querySelectorAll('[data-mobile-panel]').forEach(b=>b.onclick=()=>show('panel',b.dataset.mobilePanel));
get('mobile-back-editor').onclick=()=>show('edit');get('mobile-properties').onclick=()=>show('properties');
get('mobile-text').onclick=()=>{let o=obj();if(!o||o.type!=='text'){add('text');o=obj()}if(o?.locked){status('Déverrouillez le texte dans Réglages');return}textEdit(o)};
get('mobile-image').onclick=()=>{const o=obj();if(o&&(o.photoSlot||o.photoSource)&&window.studioOpenPhotoSlot?.(o))return;get('image').click()};
get('mobile-preview').onclick=()=>get('cinema-present').click();
get('mobile-variation').onclick=()=>{
 if(!get('brief').value.trim()){status('Repartez de votre idée pour créer des variantes.');return}
 show('create');get('simple-remix').click()
};
get('mobile-refine').onclick=()=>{get('audit').click();show('properties');status('Vérification géométrique affichée. Ajustez les éléments et les couleurs.')};
get('mobile-export').onclick=()=>get('export').click();
get('mobile-undo').onclick=()=>undo();get('mobile-redo').onclick=()=>redo();
get('mobile-fit').onclick=()=>{zoom=1;get('zoom').value=100;get('zoom-label').textContent='100%';fit()};
get('mobile-more-export').onclick=()=>get('export').click();
document.addEventListener('studio:render',refresh);
document.addEventListener('studio:creation-ready',()=>show('edit'));
document.addEventListener('studio:project-opened',()=>show('edit'));
document.addEventListener('studio:asset-added',()=>show('edit'));
document.addEventListener('studio:composition-applied',()=>show('edit'));
media.addEventListener('change',()=>{if(media.matches)show(currentView);else{requestAnimationFrame(fit)}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;get('mobile-install').textContent='Installer Studio'});
window.addEventListener('appinstalled',()=>{installEvent=null;get('mobile-install').textContent='Studio installé'});
async function install(){
 if(window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true){get('mobile-install-help').textContent='Studio est déjà ouvert en mode application.';get('mobile-install-dialog').showModal();return}
 if(installEvent){const e=installEvent;installEvent=null;try{await e.prompt();await e.userChoice;return}catch{}}
 const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
 get('mobile-install-help').textContent=apple?'Dans Safari, touchez Partager, puis « Sur l’écran d’accueil ». Ouvrez ensuite Studio depuis son icône.':'Dans le menu du navigateur, choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil », si disponible. Studio doit être servi en HTTPS ou sur localhost.';
 get('mobile-install-dialog').showModal()
}
get('mobile-install').onclick=install;get('mobile-more-install').onclick=install;
if(media.matches)show(new URLSearchParams(location.search).get('view')==='projects'?'projects':'create');refresh();
})();
