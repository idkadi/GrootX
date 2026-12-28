'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),vm=require('vm'),path=require('path');
const {buildPlan,classify,timestamp,LEGACY,DEFAULT_CUTOFF,MIGRATION}=require('../utils/frameRepairPlan');
const cutoff=timestamp(DEFAULT_CUTOFF);
const frames=()=>[...Object.entries(LEGACY).map(([id,name])=>({id:Number(id)-1,name,image:name+'.png'})),{id:18,name:'Wolverine',image:'wolverine.png'},{id:19,name:'Fantastic Four',image:'fantastic4.png'}];
const item=(id,frameId,when=cutoff-1000,extra={})=>({_id:id,userId:'buyer',code:id,frameId,purchasedAt:when,used:false,...extra});
test('Old IDs 12–18 shift down one; newer purchases and new frame IDs stay intact',()=>{
 const old=Object.keys(LEGACY).map(id=>item('old'+id,Number(id)));
 const recent=[11,12,18,19].map(id=>item('new'+id,id,cutoff+120000));
 const plan=buildPlan([...old,...recent],[],frames());
 assert.equal(plan.groups.length,7);for(const group of plan.groups)assert.equal(group.operations[0].to,Number(group.operations[0].before.frameId)-1);
 assert.equal(plan.review.length,0);assert.equal(plan.summary.unchangedOrPreviouslyRepaired,4);
});
test('Old Pink, missing dates, unrecognized old IDs, and the transition minute go to manual review',()=>{
 const records=[item('pink',11),item('missing',12,null),item('transition',12,cutoff+30000),item('newid',19)];
 const plan=buildPlan(records,[],frames());assert.equal(plan.groups.length,0);assert.equal(plan.review.length,4);
 assert.match(plan.review[0].reason,/Pink/);
 assert.equal(classify(item('stable',10,null),cutoff,60000).state,'unchanged');
});
test('Purchase time, not application time or current owner, identifies a linked equipped frame',()=>{
 const inventory=[item('receipt',12,cutoff-1000,{used:true,usedAt:cutoff+100000,cardCode:'card1'})];
 const cards=[{_id:'card',code:'card1',userId:'new-owner-after-trade',frameId:12}];
 const plan=buildPlan(inventory,cards,frames());assert.equal(plan.groups[0].operations.length,2);assert.equal(plan.groups[0].operations[1].to,11);
});
test('Unlinked cards and cards with multiple consumed frame records are never guessed from card age',()=>{
 const inventory=[item('one',12,cutoff-1000,{used:true,cardCode:'multiple'}),item('two',13,cutoff-1000,{used:true,cardCode:'multiple'})];
 const cards=[{_id:'a',code:'orphan',frameId:12,obtainedAt:cutoff-999999},{_id:'b',code:'multiple',frameId:12}];
 const plan=buildPlan(inventory,cards,frames());assert.equal(plan.summary.cardsToFix,0);assert.equal(plan.review.filter(r=>r.collection==='collections').length,2);
});
test('String IDs/dates are supported; repaired records do not shift twice; wrong catalogues stop',()=>{
 const inv=item('x','18',new Date(cutoff-1000));assert.equal(classify(inv,cutoff,60000).to,17);
 const repaired={...inv,frameId:17,_frameRepairPinkV1:{planId:'previous'}};assert.equal(classify(repaired,cutoff,60000).state,'repaired');
 assert.equal(timestamp('2026-12-23T00:03:00'),NaN);assert.equal(timestamp(String(cutoff)),cutoff);
 const wrong=frames();wrong[0].name='Other';assert.throws(()=>buildPlan([],[],wrong),/Catalogue mismatch/);
 const exact=buildPlan([item('at',12,cutoff)],[],frames(),{transitionMs:0});assert.equal(exact.groups.length,0);assert.equal(exact.review.length,0);
});
function get(doc,key){return key.split('.').reduce((v,k)=>v?.[k],doc);}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function match(doc,q){return Object.entries(q).every(([k,v])=>{
 if(k==='$and')return v.every(f=>match(doc,f));const d=get(doc,k);
 if(v&&typeof v==='object'&&!Array.isArray(v))return Object.entries(v).every(([op,x])=>op==='$eq'?equal(d,x):op==='$exists'?(d!==undefined)===x:op==='$nin'?!x.includes(d):false);
 return equal(d,v);
});}
function dbFixture(){
 let data={frameInventory:[item('receipt',12,cutoff-2000,{used:true,usedAt:cutoff-1000,cardCode:'card1'})],collections:[{_id:'card',userId:'owner',code:'card1',cardId:7,frameId:12}]};
 return {databaseName:'test',dump:()=>data,collection(name){return {async findOne(q){return structuredClone((data[name]||[]).find(d=>match(d,q))||null);},find:q=>({toArray:async()=>structuredClone((data[name]||[]).filter(d=>match(d,q)))}),async updateOne(q,u){const d=(data[name]||[]).find(d=>match(d,q));if(!d)return {matchedCount:0};Object.assign(d,structuredClone(u.$set||{}));for(const k of Object.keys(u.$unset||{}))delete d[k];return {matchedCount:1};}};},client:{startSession:()=>({async withTransaction(fn){const before=structuredClone(data);try{await fn();}catch(e){data=before;throw e;}},async endSession(){}})}};
}
function makePlan(db){const data=structuredClone(db.dump());return {...buildPlan(data.frameInventory,data.collections,frames()),planId:'test-plan',database:'test',snapshot:data};}
async function cli(db,plan,args){
 const messages=[],files={'/plan.json':JSON.stringify(plan)};let finish;
 const done=new Promise(resolve=>finish=resolve);
 const source=fs.readFileSync(path.join(__dirname,'../scripts/repair-frame-ids.js'),'utf8');
 const fakeFS={readFileSync:f=>files[f],writeFileSync(f,text){if(files[f])throw Error('Exists');files[f]=text;}};
 const requireMock=id=>id==='dotenv'?{config(){}}:id==='mongodb'?{BSON:{EJSON:{stringify:(v,r,s)=>JSON.stringify(v,r,s),parse:JSON.parse}}}:id==='fs'?fakeFS:id==='../database'?async()=>db:id==='../data/frames'?frames():id==='../utils/frameRepairPlan'?require('../utils/frameRepairPlan'):require(id);
 vm.runInNewContext('(function(require,__dirname){'+source+'\n})',{process:{argv:['node','script',...args],exit:code=>finish(code)},console:{log:(...m)=>messages.push(m.join(' ')),error:(...m)=>messages.push(m.join(' '))},structuredClone})(requireMock,path.join(__dirname,'../scripts'));
 const code=await done;return {code,messages,files};
}
test('CLI dry run writes only a local plan and does not modify database records',async()=>{
 const db=dbFixture(),before=structuredClone(db.dump());const result=await cli(db,makePlan(db),['--out','/dry.json']);assert.equal(result.code,0);assert.deepEqual(db.dump(),before);assert.ok(result.files['/dry.json']);
});
test('Apply requires bot-stopped flag; paired changes are atomic, resumable and reversible',async()=>{
 const db=dbFixture(),plan=makePlan(db),before=structuredClone(db.dump());
 assert.equal((await cli(db,plan,['--apply','/plan.json'])).code,1);assert.deepEqual(db.dump(),before);
 assert.equal((await cli(db,plan,['--apply','/plan.json','--bot-stopped'])).code,0);assert.equal(db.dump().collections[0].frameId,11);assert.equal(db.dump().frameInventory[0].frameId,11);
 assert.equal((await cli(db,plan,['--apply','/plan.json','--bot-stopped'])).code,0);assert.equal(db.dump().collections[0].frameId,11);
 assert.equal((await cli(db,plan,['--rollback','/plan.json','--bot-stopped'])).code,0);assert.deepEqual(db.dump(),before);
});
test('Changed equipped records abort and roll back their inventory/card group',async()=>{
 const db=dbFixture(),plan=makePlan(db);db.dump().collections[0].frameId=15;
 const before=structuredClone(db.dump());const result=await cli(db,plan,['--apply','/plan.json','--bot-stopped']);assert.equal(result.code,1);assert.deepEqual(db.dump(),before);
});
