const test=require('node:test');
const assert=require('node:assert/strict');
const Q=require('./studio-quality.js');
const text=(extra={})=>({id:'t',type:'text',x:10,y:10,w:100,h:50,size:20,weight:400,fill:'#777777',text:'Bonjour',...extra});
const page=(objects)=>({w:300,h:200,bg:'#ffffff',objects});
test('contrast uses relative luminance',()=>{assert.equal(Q.contrast('#000000','#ffffff'),21);assert.equal(Q.contrast('bad','#ffffff'),null)});
test('detects contrast and rotated bounds',()=>{const r=Q.inspect([page([text({x:0,y:0,rotation:45})])]);assert(r.some(x=>x.code==='bounds'));assert(r.some(x=>x.code==='contrast'))});
test('safe fixes preserve originals and locks',()=>{const p=[page([text(),text({id:'locked',locked:true})])];const r=Q.safeFix(p,Q.inspect(p));assert.equal(r.count,1);assert.equal(p[0].objects[0].fill,'#777777');assert.equal(r.pages[0].objects[0].fill,'#000000');assert.equal(r.pages[0].objects[1].fill,'#777777')});
test('text fit uses supplied measurement',()=>{const p=[page([text({size:30})])],measure=o=>({width:o.size*5,height:o.size*2});const r=Q.safeFix(p,Q.inspect(p,measure),measure);assert.equal(r.pages[0].objects[0].size,20)});
test('commands have a restricted vocabulary',()=>{assert.deepEqual(Q.command('fond #101820'),{type:'background',value:'#101820'});assert.deepEqual(Q.command('agrandir le titre'),{type:'titleSize',value:1.15});assert.equal(Q.command('efface tout'),null)});
test('professional styling previews changes without mutating the document',()=>{
 const p=[page([text({fill:'#777777'})])],plan=Q.plan('Rends cette page plus professionnelle',p,0,null);
 assert(plan.ops.length>0);const next=Q.applyPlan(p,plan);
 assert.equal(p[0].bg,'#ffffff');assert.equal(next[0].bg,'#FAF7F2');assert.equal(next[0].objects[0].fill,'#0A1130');
});
test('explicit document scope and locked layers',()=>{
 const p=[page([text({locked:true})]),page([text({id:'other'})])];
 const plan=Q.plan('Fond sombre sur toutes les pages',p,0,null),next=Q.applyPlan(p,plan);
 assert.equal(plan.scope.length,2);assert.equal(next[0].objects[0].fill,'#777777');assert.equal(next[1].bg,'#101820');
});
test('title sizing respects measured frame',()=>{
 const p=[page([text({size:20})])],measure=o=>({width:o.size*5,height:o.size*2});
 const plan=Q.plan('Agrandis le titre',p,0,null,measure);
 assert.equal(plan.ops.length,0);assert(plan.notes.length);
});
test('color request requires a selected text or explicit title',()=>{
 const p=[page([text()])];
 assert.equal(Q.plan('Couleur #155EEF',p,0,null).ops.length,0);
 assert.equal(Q.applyPlan(p,Q.plan('Couleur du titre #155EEF',p,0,null))[0].objects[0].fill,'#155eef');
});
test('unknown requests do not create edits',()=>assert.equal(Q.plan('Bonjour comment vas-tu ?',[],0,null),null));
