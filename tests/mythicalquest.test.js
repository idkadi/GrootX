'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('fs'),path=require('path'),vm=require('vm');
const DAY=86400000,START=Date.parse('2026-12-23T08:00:00Z');
const snowflake=time=>String((BigInt(time)-1420070400000n)<<22n);
const USER=snowflake(START-100*DAY),OTHER=snowflake(START-50*DAY);
function matches(doc,filter){return Object.entries(filter).every(([k,v])=>{
 const d=doc[k];if(v&&typeof v==='object'&&!Array.isArray(v))return Object.entries(v).every(([op,x])=>op==='$lte'?d<=x:op==='$gt'?d>x:op==='$exists'?(d!==undefined)===x:false);
 return d===v;
});}
function database(){
 let state={};let queue=Promise.resolve();
 const db={fail:false,collection(name){
  const rows=()=>state[name]||=[];
  return {async createIndex(){},async findOne(f){return rows().find(d=>matches(d,f))||null;},find:f=>({toArray:async()=>rows().filter(d=>matches(d,f))}),
   async updateOne(filter,update,options={}){let d=rows().find(d=>matches(d,filter));let inserted=false;if(!d&&options.upsert){d=Object.fromEntries(Object.entries(filter).filter(([,v])=>typeof v!=='object'));if(rows().some(e=>e._id===d._id))throw Error('Duplicate');rows().push(d);Object.assign(d,structuredClone(update.$setOnInsert||{}));inserted=true;}
    if(!d)return {matchedCount:0,modifiedCount:0,upsertedCount:0};for(const [k,v]of Object.entries(update.$inc||{}))d[k]=(d[k]||0)+v;return {matchedCount:inserted?0:1,modifiedCount:inserted?0:1,upsertedCount:inserted?1:0};},
   async insertOne(d){if(name==='collections'&&db.fail)throw Error('Injected delivery failure');if(rows().some(x=>x._id===d._id&&d._id!==undefined||name==='collections'&&x.code===d.code))throw Error('Duplicate');rows().push(structuredClone(d));return {insertedId:d._id};},
   async findOneAndUpdate(f,u,o){await this.updateOne(f,u,o);return this.findOne(f);}
  };
 },client:{startSession(){return {async withTransaction(fn){const previous=queue;let release;queue=new Promise(r=>release=r);await previous;const snapshot=structuredClone(state);try{return await fn();}catch(e){state=snapshot;throw e;}finally{release();}},async endSession(){}};}},dump:()=>state};return db;
}
function fixture(){let now=START,code=0;const mod={exports:{}};
 const realDate=Date;class Clock extends Date {constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
 const source=fs.readFileSync(path.join(__dirname,'../utils/mythicalQuest.js'),'utf8');
 const requireMock=id=>id==='fs'?{readdirSync:()=>['season1.js']}:id==='crypto'?{randomInt:()=>0,randomBytes:()=>({toString:()=>String(++code).padStart(6,'0')})}:id==='./cardHistory'?{newCardHistory:()=>({ownershipHistory:[],obtainedThrough:'mythical_quest'})}:id.endsWith('season1.js')?[{id:998,name:'Mythical Hero',tier:'mythical',preRendered:true,image:'raw/limited/test.png'}]:require(id);
 vm.runInNewContext('(function(require,module,__dirname){'+source+'\n})',{Date:Clock,console})(requireMock,mod,path.join(__dirname,'../utils'));
 return {q:mod.exports,db:database(),clock:t=>now=t};
}
async function finish(q,db,user){for(const [type,n]of Object.entries(q.TARGETS))await q.recordQuest(db,user,type,user+type,{amount:n});}
test('One global 15-day window persists across startup; individual commands cannot start it',async()=>{
 const {q,db}=fixture();assert.equal(await q.recordQuest(db,USER,'drops','before'),false);
 const first=await q.initMythicalQuest(db,START);await q.initMythicalQuest(db,START+DAY);
 assert.equal(first.startedAt,START);assert.equal(first.endsAt,START+15*DAY);
});
test('Only in-window completed events count; duplicate actions/referrals cannot count twice',async()=>{
 const {q,db}=fixture();await q.initMythicalQuest(db,START);
 assert.equal(await q.recordQuest(db,USER,'drops','pre',{occurredAt:START-1}),false);
 assert.equal(await q.recordQuest(db,USER,'drops','launch',{occurredAt:START}),true);
 assert.equal(await q.recordQuest(db,USER,'drops','launch',{occurredAt:START+1}),false);
 assert.equal(await q.recordQuest(db,USER,'drops','end',{occurredAt:START+15*DAY}),false);
 await q.recordQuest(db,USER,'referrals','same-referee');await q.recordQuest(db,OTHER,'referrals','same-referee');
 assert.equal((await q.getProgress(db,USER)).drops,1);assert.equal((await q.getProgress(db,OTHER)).referrals,0);
});
test('Referee age is strictly older than 15 days and based on the Discord ID',()=>{
 const {q}=fixture();assert.equal(q.oldEnough(snowflake(START-15*DAY),START),false);assert.equal(q.oldEnough(snowflake(START-15*DAY-1),START),true);assert.equal(q.oldEnough('invalid',START),false);
});
test('All seven objectives required; one concurrent claim wins and reward/counter/receipt commit together',async()=>{
 const {q,db}=fixture();await q.initMythicalQuest(db,START);
 await assert.rejects(q.claimReward(db,{id:USER}),/Complete all/);
 await finish(q,db,USER);
 const outcomes=await Promise.allSettled([q.claimReward(db,{id:USER}),q.claimReward(db,{id:USER})]);
 assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);assert.equal(db.dump().collections.length,1);assert.equal(db.dump().mythicalQuestClaims.length,1);assert.equal(db.dump().serials[0].serial,1);assert.equal(db.dump().collections[0].cardId,998);
});
test('Delivery failure rolls back the reward claim and serial; user can retry',async()=>{
 const {q,db}=fixture();await q.initMythicalQuest(db,START);await finish(q,db,USER);db.fail=true;
 await assert.rejects(q.claimReward(db,{id:USER}),/delivery failure/);
 assert.equal(db.dump().mythicalQuestClaims?.length||0,0);assert.equal(db.dump().serials?.length||0,0);
 db.fail=false;await q.claimReward(db,{id:USER});assert.equal(db.dump().collections.length,1);
});
test('Expired quests and young/bot claimants cannot receive a reward',async()=>{
 const {q,db,clock}=fixture();await q.initMythicalQuest(db,START);await finish(q,db,USER);
 await assert.rejects(q.claimReward(db,{id:USER,bot:true}),/older than 15/);
 await assert.rejects(q.claimReward(db,{id:snowflake(START-DAY)}),/older than 15/);
 clock(START+15*DAY);await assert.rejects(q.claimReward(db,{id:USER}),/not active/);assert.equal(db.dump().collections?.length||0,0);
});
test('Hooks count successful burns/snaps/frames/referrals inside their source transactions',()=>{
 for(const name of ['burn','burnall','multiburn','snap','putframe','debut','createalbum']){
  const text=fs.readFileSync(path.join(__dirname,'../commands',name+'.js'),'utf8');assert.ok(text.includes('recordQuest(db,'));assert.ok(text.includes('{ session'));assert.ok(text.includes('withTransaction')||text.includes('transaction(db'));
 }
 const drop=fs.readFileSync(path.join(__dirname,'../commands/drop.js'),'utf8');assert.ok(drop.indexOf('recordQuestSafe(db, message.author.id')>drop.indexOf('const dropMessage = await message.reply'));
});
test('Quest menu shows targets and deadline, rejects other viewers, and acknowledges before claiming',async()=>{
 let acknowledged=false,claims=0;const handlers={},sent={async edit(p){this.last=p;},createMessageComponentCollector(){return {ended:false,on:(event,fn)=>handlers[event]=fn};}};
 function builder(){let proxy;const data={};proxy=new Proxy({data},{get(t,k){if(k in t)return t[k];if(k==='then')return undefined;return(...args)=>{data[k]=args;return proxy;};}});return proxy;}
 const discord=new Proxy({ButtonStyle:{Primary:1,Secondary:2,Success:3}},{get:(t,k)=>t[k]||function(){return builder();}});
 const state={claimed:false};const q={CAMPAIGN:'q',TARGETS:{drops:75},LABELS:{drops:'Drop cards'},oldEnough:()=>true,complete:()=>true,getProgress:async()=>({drops:75}),publicMessage:e=>e.message,claimReward:async()=>{assert.equal(acknowledged,true);claims++;state.claimed=true;return {card:{name:'Hero'},owned:{serial:1,code:'abc123'}};}};
 const db={collection:n=>({findOne:async()=>n==='mythicalQuestCampaigns'?{startedAt:Date.now()-1000,endsAt:Date.now()+DAY}:state.claimed?{serial:1,code:'abc123'}:null})};
 const mod={exports:{}};vm.runInThisContext('(function(require,module){'+fs.readFileSync(path.join(__dirname,'../commands/mythicalquest.js'),'utf8')+'\n})')(id=>id==='discord.js'?discord:id==='../database'?async()=>db:q,mod);
 const source={author:{id:USER},async reply(p){sent.first=p;return sent;}};await mod.exports.execute(source);
 assert.match(sent.first.embeds[0].data.setDescription[0],/75\/75/);assert.match(sent.first.embeds[0].data.setDescription[0],/Deadline/);
 let rejected=false;await handlers.collect({user:{id:OTHER},customId:'mq_claim',async reply(){rejected=true;}});assert.equal(rejected,true);assert.equal(claims,0);
 await handlers.collect({user:{id:USER},customId:'mq_claim',async deferUpdate(){acknowledged=true;},async followUp(){}});assert.equal(claims,1);assert.match(sent.last.embeds[0].data.setDescription[0],/abc123/);
});
