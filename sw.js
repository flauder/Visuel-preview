/* Studio Editorial — assets locaux uniquement ; zéro API externe. */
const VERSION='studio-editorial-v7.36';
const CORE=[
 './',
 './index.html',
 './manifest.webmanifest',
 './app/styles.css',
 './app/main.js',
 './app/voice.js',
 './app/gemini.js',
 './app/renderer.js',
 './app/coach.js',
  './app/coachreport.js',
  './app/engine/coachreport.js',
  './app/engine/coachinsight.js',
  './app/engine/coachexpert.js',
  './app/engine/coachprompt.js',
  './app/engine/slideoptim.js',
 './app/engine/briefplan.js',
  './app/engine/dataart.js',
  './app/depth.js',
  './app/optimui.js',
  './app/coachaudio.js',
 './app/exports.js',
 './app/storage.js',
 './app/engine/brief.js',
 './app/engine/normalize.js',
 './app/engine/lexicon.json',
 './app/engine/semantic.js',
 './app/engine/narrative.js',
 './app/engine/metaphors.json',
 './app/engine/creative.js',
 './app/engine/layout.js',
 './app/engine/visual.js',
 './app/engine/imagegen.js',
 './app/engine/post.js',
 './app/engine/edit.js',
 './app/engine/animate.js',
 './app/engine/brand.js',
 './app/openai.js',
 './app/animation.js',
 './app/brochure.js',
 './app/infographic.js',
 './app/engine/icons.js',
 './app/engine/genvisual.js',
 './app/engine/crop.js',
 './app/genart.js',
 './app/fonts.js',
 './app/engine/fontpairs.js',
 './app/engine/dirimages.js',
 './app/theme.js',
 './app/imports.js',
 './app/importui.js',
 './app/engine/xlsx.js',
 './app/engine/tabular.js',
 './app/engine/pdftext.js',
 './app/engine/photo.js',
 './vendor/lucide-icons.esm.js',
// Les anciens prototypes à la racine (studio.*, studio-guide.*, studio-aurora.css…) ne sont utilisés ni
// par index.html ni par demos.html : ils ne sont plus mis en cache (les fichiers restent dans le dépôt).
 './app/engine/imgheader.js',
 './app/engine/dirsync.js',
 './app/engine/chartdata.js',
 './app/engine/projectfile.js',
 './app/engine/slideadd.js',
 './app/engine/hitregions.js',
 './app/engine/history.js',
 './app/directedit.js',
 './app/railops.js',
 './app/cmdk.js',
 './app/engine/palette.js',
 './app/present.js',
 './fonts/instrument-serif-latin-400-normal.woff2',
 './fonts/inter-latin-400-normal.woff2','./fonts/inter-latin-500-normal.woff2','./fonts/inter-latin-600-normal.woff2','./fonts/inter-latin-700-normal.woff2','./fonts/inter-latin-800-normal.woff2',
 './fonts/inter-latin-ext-400-normal.woff2','./fonts/inter-latin-ext-500-normal.woff2','./fonts/inter-latin-ext-600-normal.woff2','./fonts/inter-latin-ext-700-normal.woff2','./fonts/inter-latin-ext-800-normal.woff2',
 './icons/apple-touch-icon.png','./icons/icon-512.png','./icons/icon-maskable-512.png',
 './icons/favicon-32.png',
 './icons/icon-192.png'
];
// Ressources secondaires : jamais téléchargées à l'installation. Elles sont mises en cache à la première
// demande réelle (export, import, schéma, GIF, paire de polices choisie), par cacheFirst ci-dessous.
const OPTIONAL=[
 './vendor/jspdf.umd.min.js','./vendor/pptxgen.bundle.js',
 // Schémas AntV (847 Ko) et encodeur GIF : importés dynamiquement, au premier usage
 './vendor/antv-infographic.esm.js','./vendor/gifenc.esm.js',
 // Import de fichiers : lecteur PDF (pdf.js + worker) et recadrage (smartcrop), chargés à la demande
 './vendor/pdfjs/pdf.min.mjs','./vendor/pdfjs/pdf.worker.min.mjs','./vendor/smartcrop.js',
 './fonts/instrument-serif-latin-ext-400-normal.woff2','./fonts/cormorant-garamond-latin-500-normal.woff2','./fonts/cormorant-garamond-latin-ext-500-normal.woff2','./fonts/cormorant-garamond-latin-600-normal.woff2','./fonts/cormorant-garamond-latin-ext-600-normal.woff2','./fonts/cormorant-garamond-latin-700-normal.woff2','./fonts/cormorant-garamond-latin-ext-700-normal.woff2','./fonts/newsreader-latin-400-normal.woff2','./fonts/newsreader-latin-ext-400-normal.woff2','./fonts/newsreader-latin-500-normal.woff2','./fonts/newsreader-latin-ext-500-normal.woff2','./fonts/newsreader-latin-600-normal.woff2','./fonts/newsreader-latin-ext-600-normal.woff2','./fonts/fraunces-latin-300-normal.woff2','./fonts/fraunces-latin-ext-300-normal.woff2','./fonts/fraunces-latin-400-normal.woff2','./fonts/fraunces-latin-ext-400-normal.woff2','./fonts/fraunces-latin-500-normal.woff2','./fonts/fraunces-latin-ext-500-normal.woff2','./fonts/playfair-display-latin-500-normal.woff2','./fonts/playfair-display-latin-ext-500-normal.woff2','./fonts/playfair-display-latin-600-normal.woff2','./fonts/playfair-display-latin-ext-600-normal.woff2','./fonts/playfair-display-latin-700-normal.woff2','./fonts/playfair-display-latin-ext-700-normal.woff2','./fonts/source-sans-3-latin-400-normal.woff2','./fonts/source-sans-3-latin-ext-400-normal.woff2','./fonts/source-sans-3-latin-500-normal.woff2','./fonts/source-sans-3-latin-ext-500-normal.woff2','./fonts/source-sans-3-latin-600-normal.woff2','./fonts/source-sans-3-latin-ext-600-normal.woff2','./fonts/source-sans-3-latin-700-normal.woff2','./fonts/source-sans-3-latin-ext-700-normal.woff2','./fonts/source-sans-3-latin-800-normal.woff2','./fonts/source-sans-3-latin-ext-800-normal.woff2','./fonts/dm-serif-display-latin-400-normal.woff2','./fonts/dm-serif-display-latin-ext-400-normal.woff2','./fonts/dm-sans-latin-400-normal.woff2','./fonts/dm-sans-latin-ext-400-normal.woff2','./fonts/dm-sans-latin-500-normal.woff2','./fonts/dm-sans-latin-ext-500-normal.woff2','./fonts/dm-sans-latin-600-normal.woff2','./fonts/dm-sans-latin-ext-600-normal.woff2','./fonts/dm-sans-latin-700-normal.woff2','./fonts/dm-sans-latin-ext-700-normal.woff2','./fonts/dm-sans-latin-800-normal.woff2','./fonts/dm-sans-latin-ext-800-normal.woff2','./fonts/libre-caslon-text-latin-400-normal.woff2','./fonts/libre-caslon-text-latin-ext-400-normal.woff2','./fonts/libre-caslon-text-latin-600-normal.woff2','./fonts/libre-caslon-text-latin-ext-600-normal.woff2','./fonts/manrope-latin-600-normal.woff2','./fonts/manrope-latin-ext-600-normal.woff2','./fonts/manrope-latin-700-normal.woff2','./fonts/manrope-latin-ext-700-normal.woff2','./fonts/manrope-latin-800-normal.woff2','./fonts/manrope-latin-ext-800-normal.woff2','./fonts/manrope-latin-400-normal.woff2','./fonts/manrope-latin-ext-400-normal.woff2','./fonts/manrope-latin-500-normal.woff2','./fonts/manrope-latin-ext-500-normal.woff2'
];
self.addEventListener('install',event=>{
 // Seul le noyau est précaché : pas de téléchargement massif à la première visite
 // cache:'reload' : le noyau est pris sur le réseau, jamais dans le cache HTTP (pas de modules de versions mélangées, T-03)
 event.waitUntil(caches.open(VERSION).then(cache=>cache.addAll(CORE.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  await caches.keys().then(keys=>Promise.all(keys.filter(k=>(k.startsWith('studio-executif-')||k.startsWith('studio-aurora-')||k.startsWith('studio-editorial-'))&&k!==VERSION).map(k=>caches.delete(k))));
  await self.clients.claim();
  // Bibliothèques d'export chargées uniquement à la demande, depuis la même origine.
 })());
});
async function fallbackFromCache(cache,request,cached){
 if(cached)return cached;
 if(request.mode==='navigate'){
  const shell=await cache.match('./index.html',{ignoreSearch:true});
  if(shell)return shell;
 }
 return Response.error();
}
async function onlineFirst(request){
 const cache=await caches.open(VERSION);
 const cached=await cache.match(request,{ignoreSearch:true});
 if(cached){
  const ctrl=new AbortController();
  const timer=setTimeout(()=>ctrl.abort(),3500);
  try{
   const response=await fetch(request,{signal:ctrl.signal,cache:'no-cache'});
   if(response.status>=500)return cached;
   if(response.ok)await cache.put(request,response.clone()).catch(()=>{});
   return response;
  }catch{
   return cached;
  }finally{
   clearTimeout(timer);
  }
 }
 try{
  const response=await fetch(request);
  if(response.status>=500)return fallbackFromCache(cache,request,cached);
  if(response.ok)await cache.put(request,response.clone()).catch(()=>{});
  return response;
 }catch{
  return fallbackFromCache(cache,request,cached);
 }
}
async function cacheFirst(request){
 const cache=await caches.open(VERSION);
 const cached=await cache.match(request);
 if(cached)return cached;
 try{
  const response=await fetch(request);
  if(response.ok)await cache.put(request,response.clone()).catch(()=>{});
  return response;
 }catch{return Response.error()}
}
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET')return;
 const url=new URL(req.url);
 if(url.origin!==self.location.origin)return;
 const path=url.pathname.toLowerCase();
 if(path.endsWith('/demos.html')||path.endsWith('/app/demos.js'))return;
 const updateImportant=req.mode==='navigate'||/\.(?:js|css|html|webmanifest)$/.test(path);
 event.respondWith(updateImportant?onlineFirst(req):cacheFirst(req));
});

