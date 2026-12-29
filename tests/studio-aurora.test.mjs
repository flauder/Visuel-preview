/* Studio Aurora — dependency-free structural regression tests.
 * Execute from the repository root with Node.js >=20:
 *   node --test tests/studio-guide.test.mjs tests/studio-aurora.test.mjs
 * Visual inspection on Android/iPhone remains necessary.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const file=path=>readFileSync(resolve(root,path),'utf8');
const guide=file('studio-guide.html'), editor=file('studio.html'), script=file('studio-guide.js');
const css=file('studio-aurora.css'), cinema=file('studio-cinema.js'), sw=file('sw.js');
const ids=html=>[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);

test('Aurora styles used by both guided flow and editor',()=>{
 assert.match(guide,/href="studio-aurora.css"/);
 assert.match(editor,/href="studio-aurora.css"/);
 assert.match(guide,/class="aurora-guide"/);
 assert.match(editor,/class="aurora-editor"/);
 assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
});
test('all guide and editor element IDs are unique',()=>{
 for(const page of [guide,editor])assert.equal(new Set(ids(page)).size,ids(page).length);
});
test('guided interactions have real controls',()=>{
 for(const id of ['mic-start','mic-stop','source-content','nav-create','nav-inspire','inspiration-dialog','inspiration-close','content-step','question-step','review-step','choices','skip','next','back'])assert.ok(ids(guide).includes(id),id);
 assert.equal((guide.match(/data-quick-goal=/g)||[]).length,4);
 assert.equal((guide.match(/data-inspiration=/g)||[]).length,4);
});
test('creative choices show six visual styles plus an automatic option',()=>{
 for(const value of ['premium','modern','impact','minimal','future','nature','auto']){
  assert.ok(script.includes("id:'"+value+"'"),"missing "+value);
  assert.ok(css.includes('choice-visual--'+value),"missing visual "+value);
 }
 assert.match(script,/choice-visual choice-visual--/);
});
test('atelier has swipe gallery and four primary controls',()=>{
 for(const id of ['gallery-prev','gallery-next','gallery-count','mobile-properties','mobile-variation','mobile-refine','mobile-export','mobile-extra-tools'])assert.ok(ids(editor).includes(id),id);
 assert.match(css,/scroll-snap-type:x mandatory/);
 assert.match(cinema,/function galleryMove\(/);
});
test('no external API calls in the guided client',()=>{
 assert.doesNotMatch(script,/\bfetch\s*\(/);
 const source=file('studio-guide-bridge.js');
 assert.doesNotMatch(source,/\bfetch\s*\(/);
 assert.match(guide,/connect-src 'self'/);
 assert.match(editor,/connect-src 'self'/);
});
test('service worker includes Aurora styling and mobile entry point',()=>{
 assert.match(sw,/const VERSION='studio-editorial-v\d+\.\d+'/);
 // 29/12/2026 (audit, point 17) : ces anciens prototypes ne sont utilisés ni par index.html ni par
 // demos.html ; ils ne sont plus précachés (fichiers conservés dans le dépôt, servis en ligne).
 for(const path of ['studio-aurora.css','studio-guide.html','studio-guide.js','studio-cinema.js','studio-mobile.js'])assert.ok(!sw.includes("'./"+path+"'"),path);
 assert.equal(JSON.parse(file('studio-mobile.webmanifest')).start_url,'./studio-guide.html');
});
test('all assets required by the base shell exist',()=>{
 const start=sw.indexOf('const CORE='),end=sw.indexOf('const OPTIONAL=',start);
 const core=sw.slice(start,end);
 for(const name of [...core.matchAll(/'\.\/([^']+)'/g)].map(x=>x[1]))assert.ok(existsSync(resolve(root,name)),name);
});
