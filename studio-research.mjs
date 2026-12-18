#!/usr/bin/env node
// Run explicitly on a connected PC. Searches metadata only, never executes repository code.
import {writeFile} from 'node:fs/promises';
const queries=['topic:design-editor language:JavaScript','topic:offline-speech-recognition','topic:pwa language:JavaScript','topic:llm local structured outputs'];
const allowed=new Set(['MIT','Apache-2.0','BSD-2-Clause','BSD-3-Clause','ISC']);
const headers={Accept:'application/vnd.github+json','User-Agent':'Studio-Research/1.0'};
if(process.env.GITHUB_TOKEN)headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;
const results=[],errors=[];
for(const q of queries){
 try{
  const url=new URL('https://api.github.com/search/repositories');url.searchParams.set('q',q);url.searchParams.set('sort','stars');url.searchParams.set('per_page','10');
  const res=await fetch(url,{headers,signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  for(const r of (await res.json()).items||[]){const license=r.license?.spdx_id||'unknown';if(!allowed.has(license)||r.archived||results.some(x=>x.name===r.full_name))continue;
   results.push({name:r.full_name,url:r.html_url,license,description:r.description||'',updated:r.pushed_at,stars:r.stargazers_count,query:q});}
 }catch(e){errors.push({query:q,error:e.message})}
}
const report={created:new Date().toISOString(),results,errors,notice:'Métadonnées uniquement. Vérifier licence, dépendances, sécurité et compatibilité avant intégration.'};
const out=process.argv[2]||'studio-research-results.json';await writeFile(out,JSON.stringify(report,null,2));console.log('Rapport : '+out+' ('+results.length+' projets, '+errors.length+' erreurs)');
if(errors.length)process.exitCode=1;
