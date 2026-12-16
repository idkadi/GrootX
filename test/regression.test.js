"use strict";
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const crypto = require("node:crypto");
const root = path.resolve(__dirname, "..");
const { Collection } = require("discord.js");
const canvas = require("canvas");
// Real Canvas rendering, with a local test font if production fonts are absent.
const registerFont = canvas.registerFont;
canvas.registerFont = (filename, options) => {
  if (fs.existsSync(filename)) return registerFont(filename,options);
  const fallback = process.env.GROOTX_TEST_FONT;
  if (fallback) return registerFont(fallback, options);
};
const load = Module._load;
let db;
process.env.TOPGG_TOKEN ??= "test-token";
Module._load = function(request, parent, ...rest) {
  if (/^(?:\.\.\/|\.\/)database$/.test(request) && parent?.filename.startsWith(root)) return async () => db;
  if (request === "@top-gg/sdk") return { Api: class { async hasVoted() { return true; } } };
  return load.call(this, request, parent, ...rest);
};
after(()=>{ Module._load=load; canvas.registerFont=registerFont; });
const get = (o,k) => k.split(".").reduce((v,p)=>v?.[p],o);
function set(o,k,v) { const parts=k.split("."); const last=parts.pop(); for(const p of parts)o=o[p]??={};o[last]=v; }
function unset(o,k) {const p=k.split('.'),last=p.pop();for(const a of p){o=o?.[a];if(!o)return;}delete o[last];}
function matches(o,query) {
  return Object.entries(query).every(([k,v])=>{
    if(k==='$or')return v.some(q=>matches(o,q));
    if(k==='$and')return v.every(q=>matches(o,q));
    const x=get(o,k);
    if(v && typeof v==='object' && !Array.isArray(v))return Object.entries(v).every(([op,a])=>{
      if(op==='$exists')return (x!==undefined)===a;
      if(op==='$ne')return x!==a;
      if(op==='$gte')return x>=a;
      if(op==='$gt')return x>a;
      if(op==='$in')return a.includes(x);
      if(op==='$type')return typeof x===a;
      throw Error('Unsupported test query '+op);
    });
    return v===null ? x==null : x===v;
  });
}
function memoryDB(seed={}) {
  const docs=structuredClone(seed);let next=1;
  const api={docs,collection(name){
    docs[name]??=[];
    return {
      async findOne(q,options={}) {let a=docs[name].filter(o=>matches(o,q));if(options.sort)a=sort(a,options.sort);return a[0]?structuredClone(a[0]):null;},
      find(q={}) {let a=docs[name].filter(o=>matches(o,q)).map(x=>structuredClone(x));return {
        sort(spec){a=sort(a,spec);return this;},limit(n){a=a.slice(0,n);return this;},
        async toArray(){return a;},async *[Symbol.asyncIterator](){yield* a;}
      };},
      async updateOne(q,update,options={}) {
        let o=docs[name].find(o=>matches(o,q)),inserted=false;
        if(!o && options.upsert){o=Object.fromEntries(Object.entries(q).filter(([k,v])=>!k.startsWith('$') && (typeof v!=='object'||v===null)));o._id??=name+next++;docs[name].push(o);inserted=true;}
        if(!o)return {matchedCount:0,modifiedCount:0};
        if(Array.isArray(update))throw Error('Pipeline update not emulated');
        for(const [k,v]of Object.entries(update.$set||{}))set(o,k,structuredClone(v));
        for(const [k,v]of Object.entries(update.$inc||{}))set(o,k,(get(o,k)||0)+v);
        for(const k of Object.keys(update.$unset||{}))unset(o,k);
        if(inserted)for(const [k,v]of Object.entries(update.$setOnInsert||{}))set(o,k,structuredClone(v));
        for(const [k,v]of Object.entries(update.$addToSet||{})){const a=get(o,k)||[];if(!a.includes(v))a.push(v);set(o,k,a);}
        return {matchedCount:inserted?0:1,modifiedCount:inserted?0:1,upsertedCount:inserted?1:0};
      },
      async findOneAndUpdate(q,u,opt){await this.updateOne(q,u,opt);return this.findOne(q);},
      async deleteOne(q){const i=docs[name].findIndex(o=>matches(o,q));if(i<0)return{deletedCount:0};docs[name].splice(i,1);return{deletedCount:1};},
      async deleteMany(q){const n=docs[name].length;docs[name]=docs[name].filter(o=>!matches(o,q));return{deletedCount:n-docs[name].length};},
      async insertOne(o){o=structuredClone(o);o._id??=name+next++;docs[name].push(o);return{insertedId:o._id};},
      async insertMany(a){for(const o of a)await this.insertOne(o);},
      async createIndex(){}, aggregate(){return {async toArray(){return [];}};}
    };
  },client:{startSession(){return {async withTransaction(fn){const before=structuredClone(docs);try{return await fn();}catch(e){for(const k of Object.keys(docs))delete docs[k];Object.assign(docs,before);throw e;}},async endSession(){}};}}};
  return api;
}
function sort(a,spec){const[k,d]=Object.entries(spec)[0];return [...a].sort((a,b)=>String(a[k]).localeCompare(String(b[k]))*d);}
function collector(){const handlers={};return {ended:false,on(k,fn){(handlers[k]??=[]).push(fn);return this;},async emit(k,v){for(const fn of handlers[k]||[])await fn(v);},stop(reason){this.ended=true;for(const fn of handlers.end||[])void fn(null,reason);}};}
function harness(slash=false, options={}) {
  const sent={payloads:[], collectors:[],async edit(p){sent.payloads.push(p);return sent;},async reply(p){sent.payloads.push(p);return sent;},createMessageComponentCollector(){const c=collector();sent.collectors.push(c);return c;}};
  const user={id:'u1',username:'Spidey',bot:false,displayAvatarURL:()=>"https://example.com/avatar.png"};
  const opts={getString:(n)=>options[n]??null,getInteger:(n)=>options[n]??null,getUser:(n)=>options[n]??null};
  const channel={id:'c1',async send(p){sent.payloads.push(p);return sent;},createMessageCollector:()=>collector()};
  const source={id:'i1',user,author:user,client:{user:{id:'bot'},ws:{ping:1},users:{cache:new Collection(),fetch:async()=>null}},channel,channelId:'c1',createdTimestamp:Date.now(),options:opts,
    mentions:{users:new Collection(),channels:new Collection()},
    isChatInputCommand:()=>slash,deferred:false,replied:false,
    async deferReply(){source.deferred=true;},
    async fetchReply(){return sent;},
    async reply(p){source.replied=true;sent.payloads.push(p);return sent;},
    async editReply(p){sent.payloads.push(p);return sent;},
    async followUp(p){sent.payloads.push(p);return sent;}};
  return {source,sent};
}
function confirmation(sent,index=0){
  const p=sent.payloads.find(p=>p.components?.length);
  const row=p.components[index].toJSON();return row.components.find(c=>/yes|confirm|apply/.test(c.custom_id))?.custom_id || row.components[0].custom_id;
}
function component(id){return {user:{id:'u1'},customId:id,deferred:false,async deferUpdate(){this.deferred=true;},async editReply(){},async reply(){},async followUp(){}};}
const catalogue=require('../utils/cardCatalogue');
const events=require('../utils/events');
const emojis=require('../data/emojis');
const command=name=>require('../commands/'+name);

test('every supplied command imports and produces valid, uniquely named slash JSON',()=>{
  const names=new Set();
  for(const file of fs.readdirSync(path.join(root,'commands')).filter(f=>f.endsWith('.js'))){
    const c=require('../commands/'+file);const data=c.data.toJSON();
    assert.equal(data.name,c.name,file);assert(!names.has(data.name),data.name);names.add(data.name);
    assert.equal(typeof c.execute,'function');assert.equal(typeof c.executeSlash,'function');
    for(const o of data.options||[]){assert((o.choices?.length||0)<=25,file);}
  }
  assert.equal(names.size,88);
});
test('both databases preserve eight-field schema and events cannot be framed',()=>{
  for(const [s,count]of [[0,731],[1,974]]){const a=require('../data/season'+s);assert.equal(a.length,count);for(const c of a){assert.deepEqual(Object.keys(c),['id','name','aka','tier','event','appearance','frameable','image']);assert(c.image);if(c.event)assert.equal(c.frameable,false);}}
});
test('legacy numeric and missing S0 season values resolve correctly',()=>{
  for(const season of [0,'0','s0','season 0',undefined])assert.equal(catalogue.resolveEntry({cardId:1,season}).season,0);
  assert.equal(catalogue.resolveEntry({cardId:1,season:99}),null);
  const e=catalogue.getSeasonCards(1).find(c=>c.event);assert.equal(catalogue.resolveEntry({cardId:e.id,season:1}).event,e.event);
  assert.equal(catalogue.resolveEntry({cardId:1,season:1,event:'wrong'}),null);
});
test('all 40 custom emojis are unique and only stored in the registry',()=>{
  const a=Object.values(emojis).flatMap(Object.values);assert.equal(a.length,40);assert.equal(new Set(a).size,40);
  for(const dir of ['commands','utils'])for(const f of fs.readdirSync(path.join(root,dir)).filter(f=>f.endsWith('.js')))assert(!/<a?:\w+:\d+>/.test(fs.readFileSync(path.join(root,dir,f),'utf8')),f);
});
test('Winter rates sum to 100%; event boundaries and Mythical exclusions',()=>{
  const date=Date.parse('2026-12-16T12:00:00+05:30');const pools=events.dropPools(date);
  assert.equal(pools.reduce((n,p)=>n+p.rate,0),100);assert.equal(pools.find(p=>p.key==='winter2026').rate,1);assert.equal(pools.find(p=>p.key==='common').rate,59);
  assert.equal(events.rollTier(()=>0.995,date),'winter2026');
  assert(!events.dropPools(Date.parse('2027-01-01T00:00:00+05:30')).some(p=>p.key==='winter2026'));
  const cards=[...catalogue.getSeasonCards(1),{id:99999,tier:'mythical',event:'winter2026'}];assert(!events.dropPools(date,cards).some(p=>p.cards.some(c=>c.tier==='mythical')));
});
test('random drop/claim Grootcanes range from 30 through 99, without wallet cap',()=>{
  const now=Date.parse('2026-12-16T12:00:00+05:30');for(const type of ['drop','claim']){
    let seq=[0,0];assert.equal(events.randomRewards(type,()=>seq.shift(),now).grootcane,30);
    seq=[0,0.999999];assert.equal(events.randomRewards(type,()=>seq.shift(),now).grootcane,99);
    assert.deepEqual(events.randomRewards(type,()=>0.5,now),{});
  }
});
test('new event configuration flows to drops, labels, inventory, rewards, frames, packs and shop choices',()=>{
  const data=require('../data/events');data.testevent={name:'Test Event',shortName:'Test',season:1,aliases:['test'],start:'2026-01-01T00:00:00Z',end:'2028-01-01T00:00:00Z',emoji:'✨',color:0x123456,dropRate:2,frame:'test.png',currency:{key:'test_token',name:'Test Tokens',emoji:'✨'},pack:{key:'test_pack',name:'Test Pack',emoji:'📦',price:5,aliases:['test pack']},rewards:{daily:{currency:7}}};
  try{
    const now=Date.parse('2026-12-16T00:00:00Z');assert.equal(events.get('test').id,'testevent');
    assert.equal(events.rewardItems('daily',now).test_token,7);assert.equal(events.itemInfo('test_pack').name,'Test Pack');
    const card={id:9999,event:'testevent',tier:'rare',season:1};const pools=events.dropPools(now,[...catalogue.getSeasonCards(1),card]);assert.equal(pools.find(p=>p.key==='testevent').rate,2);
    assert.equal(events.cardEmoji(card),'✨');assert(require('../utils/cardAssets').defaultFrame(card,1).endsWith('test.png'));
    for(const name of ['buy','unpack','collection']){delete require.cache[require.resolve('../commands/'+name)];const c=command(name);const json=c.data.toJSON();const choices=json.options.flatMap(o=>o.choices||[]);assert(choices.some(x=>['test_pack','testevent'].includes(x.value)),name);}
  }finally{delete data.testevent;for(const n of ['buy','unpack','collection'])delete require.cache[require.resolve('../commands/'+n)];}
});
test('info groups follow name and appearance rather than catalogue IDs',()=>{
  const g=catalogue.infoGroups();const sp=g.filter(x=>x.name==='Spider-Man'&&Object.values(x.cards).some(c=>c.appearance==='Spider-Man: No Way Home'));
  assert(sp.length>=3);for(const x of sp){for(const c of Object.values(x.cards))assert.equal(c.name,'Spider-Man');}
  for(const x of g)for(const c of Object.values(x.cards)){assert.equal(catalogue.textKey(c.name),catalogue.textKey(x.name));}
});
test('series aliases and historical claim spellings remain available',()=>{
  const s=require('../utils/series');assert.equal(s.resolve('gotg vol.1',catalogue.getSeasonCards(1)),'Guardians of the Galaxy Vol. 1');
  assert.equal(s.resolve('Avengers : Endgame',catalogue.getSeasonCards(0)),'Avengers: Endgame');
  assert(s.claimNames('Avengers: Endgame',0).includes('Avengers : Endgame'));
});
for(const slash of [false,true])test(`S0 burn confirmation and payment (${slash?'slash':'prefix'})`,async()=>{
  db=memoryDB({collections:[{_id:'card1',userId:'u1',cardId:1,season:0,code:'abc123',serial:1}],balances:[{_id:'bal',userId:'u1',coins:0}]});
  const h=harness(slash,{code:'abc123'});await command('burn').execute(h.source,['abc123']);
  assert.equal(h.sent.collectors.length,1,JSON.stringify(h.sent.payloads));
  await h.sent.collectors[0].emit('collect',component(confirmation(h.sent)));
  assert.equal(db.docs.collections.length,0);assert(db.docs.balances[0].coins>=25);assert(db.docs.inventory[0].items.vibranium>=100);
});
for(const name of ['burnall','multiburn'])test(`${name} accepts numeric S0 cards`,async()=>{
  db=memoryDB({collections:[{_id:'card1',userId:'u1',cardId:1,season:0,code:'abc123',serial:1}],balances:[{_id:'bal',userId:'u1',coins:0}]});
  const h=harness();await command(name).execute(h.source,name==='multiburn'?['abc123']:[]);
  assert.equal(h.sent.collectors.length,1,JSON.stringify(h.sent.payloads));
  await h.sent.collectors[0].emit('collect',component(confirmation(h.sent)));
  assert.equal(db.docs.collections.length,0);assert(db.docs.balances[0].coins>=25);
});
for(const name of ['daily','weekly','claimvote'])test(`${name} grants configured Winter rewards once`,async()=>{
  const now=Date.now;Date.now=()=>Date.parse('2026-12-16T12:00:00+05:30');db=memoryDB();
  try{for(let i=0;i<2;i++){const h=harness(true);await command(name).execute(h.source);assert(h.sent.payloads.length);}
    const expected={daily:250,weekly:500,claimvote:400}[name];assert.equal(db.docs.inventory[0].items.grootcane,expected);if(name==='weekly')assert.equal(db.docs.inventory[0].items.winter_pack,1);
  }finally{Date.now=now;}
});
test('event pack purchase debits and grants inventory using configured keys',async()=>{
  const now=Date.now;Date.now=()=>Date.parse('2026-12-16T12:00:00+05:30');db=memoryDB({inventory:[{_id:'inv',userId:'u1',items:{grootcane:6000}}]});
  try{const h=harness(true,{item:'winter_pack',quantity:2});await command('buy').execute(h.source);assert.equal(db.docs.inventory[0].items.grootcane,0);assert.equal(db.docs.inventory[0].items.winter_pack,2);}finally{Date.now=now;}
});
test('event pack purchase is blocked after end without deducting currency',async()=>{
  const now=Date.now;Date.now=()=>Date.parse('2027-01-01T00:00:00+05:30');db=memoryDB({inventory:[{userId:'u1',items:{grootcane:6000}}]});
  try{const h=harness(true,{item:'winter_pack',quantity:1});await command('buy').execute(h.source);assert.equal(db.docs.inventory[0].items.grootcane,6000);assert(String(h.sent.payloads[0].content).includes('not currently available'));}finally{Date.now=now;}
});
test('frame application rejects event cards before consuming a frame',async()=>{
  const e=catalogue.getSeasonCards(1).find(c=>c.event);db=memoryDB({collections:[{_id:'c',userId:'u1',code:'abc123',cardId:e.id,season:1,event:e.event}],frameInventory:[{_id:'f',userId:'u1',code:'ABC123',frameId:1,used:false}]});
  const h=harness(true,{cardcode:'abc123',framecode:'ABC123'});await command('putframe').execute(h.source);assert.equal(db.docs.frameInventory[0].used,false);assert(!db.docs.collections[0].frameId);assert(h.sent.payloads.some(p=>p.content?.includes('cannot equip')));
});
test('removeframe returns frames using either old or current ownership field',async()=>{
  for(const field of ['cardCode','appliedTo']){db=memoryDB({collections:[{_id:'c',userId:'u1',code:'abc123',cardId:1,season:0,frameId:1}],frameInventory:[{_id:'f',userId:'u1',code:'ABC123',frameId:1,used:true,[field]:'abc123'}]});
    const h=harness(true,{arguments:'abc123'});await command('removeframe').execute(h.source);assert(!db.docs.collections[0].frameId);assert.equal(db.docs.frameInventory[0].used,false);assert(!db.docs.frameInventory[0][field]);}
});
test('legacy slash adapter routes arguments and replies through interactions',async()=>{
  db=memoryDB({collections:[{userId:'u1',code:'abc123'}]});const h=harness(true,{arguments:'abc123'});await command('profilecard').execute(h.source);assert.equal(db.docs.profiles[0].showcaseCard,'abc123');assert(h.source.deferred);
});
test('real PNG rendering preserves S0, S1, event and custom-frame output',async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'grootx-render-'));
  const raw=path.join(temp,'raw.png'),frame=path.join(temp,'frame.png');
  const art=canvas.createCanvas(300,400);art.getContext('2d').fillRect(0,0,300,400);fs.writeFileSync(raw,art.toBuffer());
  fs.writeFileSync(frame,canvas.createCanvas(1054,1492).toBuffer());
  const designs=require('../data/cardDesigns');const definitions=require('../data/events');const frames=require('../data/frames');
  const oldFrames=designs.seasons[1].frames;const eventFrames=Object.fromEntries(Object.entries(definitions).map(([k,v])=>[k,v.frame]));const customImage=frames[0].image;
  designs.seasons[1].frames=Object.fromEntries(require('../data/game').tiers.map(t=>[t,frame]));
  for(const e of Object.values(definitions))e.frame=frame;
  frames[0].image=path.relative(root,frame);
  try{
    const render=require('../utils/renderCard');
    for(const [season,event,equipped]of [[0,null,null],[1,null,null],[1,'winter2026',null],[1,'halloween2026',null],[0,null,1],[1,null,1]]){
      const card={...catalogue.getSeasonCards(season)[0],image:raw,event,frameable:!event};
      const buffer=await render(card,123,{season,event,frameId:equipped});
      assert(Buffer.isBuffer(buffer));const img=await canvas.loadImage(buffer);assert.equal(img.width,1054);assert.equal(img.height,1492);
      const thumb=await render.thumbnail(card,123,{season,event,frameId:equipped},105,149);assert.equal(thumb.width,105);assert.equal(thumb.height,149);
    }
    const info=await require('../utils/Inforender')({...catalogue.getSeasonCards(0)[0],image:raw},0);assert(Buffer.isBuffer(info));
  }finally{designs.seasons[1].frames=oldFrames;for(const [k,v]of Object.entries(eventFrames))definitions[k].frame=v;frames[0].image=customImage;fs.rmSync(temp,{recursive:true,force:true});}
});
test('info menu uses actual Discord builders and keeps duplicate Spider-Men selectable',async()=>{
  const h=harness(true,{name:'spider-man'});await command('info').execute(h.source);
  const payload=h.sent.payloads[0];assert(payload.embeds.length);for(const row of payload.components)row.toJSON();assert.equal(h.sent.collectors.length,1);
});
test('series recognizes gotg vol.1 and old claims cannot be claimed again',async()=>{
  const cards=catalogue.getSeasonCards(1).filter(c=>c.appearance==='Guardians of the Galaxy Vol. 1');
  const owned=cards.map((c,i)=>({_id:'c'+i,userId:'u1',code:'s'+i,season:1,cardId:c.id}));
  const oldName='Guardians of the galaxy volume 1';const oldKey=crypto.createHash('sha256').update(JSON.stringify([oldName,1,''])).digest('hex');
  db=memoryDB({collections:owned,balances:[{_id:'bal',userId:'u1',coins:0,seriesClaims:{[oldKey]:{claimedAt:1}}}]});
  const h=harness(true,{name:'gotg vol.1',season:1});await command('series').execute(h.source);
  const payload=h.sent.payloads[0];assert(payload.embeds,JSON.stringify(h.sent.payloads));const buttons=payload.components.flatMap(r=>r.toJSON().components);assert(buttons.some(b=>b.custom_id==='series_claim'&&b.disabled));assert.equal(db.docs.balances[0].coins,0);
});
test('slash drop posts rendered cards, claims once, and grants capped currency',async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'grootx-drop-'));
  const fixture=path.join(temp,'image.png');fs.writeFileSync(fixture,canvas.createCanvas(1054,1492).toBuffer());
  const cards=catalogue.getSeasonCards(1),images=cards.map(c=>c.image),designs=require('../data/cardDesigns');
  const originalFrames=designs.seasons[1].frames;const now=Date.now,random=Math.random;
  for(const c of cards)c.image=fixture;
  designs.seasons[1].frames=Object.fromEntries(require('../data/game').tiers.map(t=>[t,fixture]));
  Date.now=()=>Date.parse('2026-12-16T12:00:00+05:30');Math.random=()=>0.01;
  db=memoryDB({inventory:[{_id:'i',userId:'u1',items:{grootcane:1000}}]});
  try{
    const h=harness(true);await command('drop').execute(h.source);
    assert.equal(h.sent.collectors.length,1,JSON.stringify(h.sent.payloads));assert.equal(db.docs.inventory[0].items.grootcane,1030);
    const click=component('claim_0');await h.sent.collectors[0].emit('collect',click);
    assert.equal(db.docs.collections.length,1);assert.equal(db.docs.inventory[0].items.grootcane,1060);assert.equal(db.docs.collections[0].season,1);
    await h.sent.collectors[0].emit('collect',component('claim_1'));assert.equal(db.docs.collections.length,1);
  }finally{Date.now=now;Math.random=random;cards.forEach((c,i)=>c.image=images[i]);designs.seasons[1].frames=originalFrames;fs.rmSync(temp,{recursive:true,force:true});}
});
test('owned Winter packs open after event end and retain season/event identity',async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'grootx-pack-')),fixture=path.join(temp,'image.png');fs.writeFileSync(fixture,canvas.createCanvas(1054,1492).toBuffer());
  const cards=catalogue.getSeasonCards(1),images=cards.map(c=>c.image),definition=require('../data/events').winter2026;
  const oldFrame=definition.frame,now=Date.now;for(const c of cards)c.image=fixture;definition.frame=fixture;Date.now=()=>Date.parse('2027-01-02T12:00:00+05:30');
  db=memoryDB({inventory:[{_id:'i',userId:'u1',items:{winter_pack:1}}]});
  try{const h=harness(true,{pack:'winter2026'});await command('unpack').execute(h.source);assert.equal(db.docs.inventory[0].items.winter_pack,0);assert.equal(db.docs.collections.length,1);assert.equal(db.docs.collections[0].season,1);assert.equal(db.docs.collections[0].event,'winter2026');assert.notEqual(catalogue.getCardData(db.docs.collections[0]).tier,'mythical');}
  finally{Date.now=now;definition.frame=oldFrame;cards.forEach((c,i)=>c.image=images[i]);fs.rmSync(temp,{recursive:true,force:true});}
});
test('archived season and inactive event giveaway drops are rejected',async()=>{
  const now=Date.now;Date.now=()=>Date.parse('2027-01-02T12:00:00+05:30');
  try{
    for(const [season,id,expected]of [['s0','1','Archived'],['s1',String(catalogue.getSeasonCards(1).find(c=>c.event==='winter2026').id),'not active']]){
      const h=harness(false);h.source.author.id='859803575995727872';await command('gdrop').execute(h.source,[season,id]);assert(h.sent.payloads.some(p=>String(p.content||p).includes(expected)),JSON.stringify(h.sent.payloads));
    }
  }finally{Date.now=now;}
});
test('Winter collection filter uses event metadata for list display',async()=>{
  const e=catalogue.getSeasonCards(1).find(c=>c.event==='winter2026');db=memoryDB({collections:[{_id:'c',userId:'u1',cardId:e.id,season:1,event:'winter2026',serial:1,code:'abc123'}]});
  const h=harness(true,{s:'winter2026'});await command('collection').execute(h.source);assert(h.sent.payloads[0].embeds,JSON.stringify(h.sent.payloads));for(const row of h.sent.payloads[0].components)row.toJSON();
});
test('failed transaction rolls back currency deduction and card removal',async()=>{
  db=memoryDB({collections:[{_id:'c',userId:'u1',cardId:1,season:0,code:'abc123',serial:1}],balances:[{_id:'b',userId:'u1',coins:0}]});
  const originalCollection=db.collection.bind(db);db.collection=name=>{const c=originalCollection(name);if(name==='inventory')c.updateOne=async()=>{throw Error('Injected inventory write failure');};return c;};
  const h=harness();await command('burn').execute(h.source,['abc123']);await h.sent.collectors[0].emit('collect',component(confirmation(h.sent)));assert.equal(db.docs.collections.length,1);assert.equal(db.docs.balances[0].coins,0);
});
test('frameable S0 card can equip and remove the same purchased frame',async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'grootx-frame-')),fixture=path.join(temp,'frame.png');fs.writeFileSync(fixture,canvas.createCanvas(1054,1492).toBuffer());
  const frames=require('../data/frames'),original=frames[0].image;frames[0].image=path.relative(root,fixture);
  db=memoryDB({collections:[{_id:'c',userId:'u1',cardId:1,season:0,code:'abc123'}],frameInventory:[{_id:'f',userId:'u1',code:'ABC123',frameId:1,used:false}]});
  try{
    const apply=harness(true,{cardcode:'abc123',framecode:'ABC123'});await command('putframe').execute(apply.source);assert.equal(db.docs.collections[0].frameId,1);assert.equal(db.docs.frameInventory[0].used,true);assert.equal(db.docs.frameInventory[0].cardCode,'abc123');
    const remove=harness(true,{arguments:'abc123'});await command('removeframe').execute(remove.source);assert.equal(db.docs.collections[0].frameId,undefined);assert.equal(db.docs.frameInventory[0].used,false);
  }finally{frames[0].image=original;fs.rmSync(temp,{recursive:true,force:true});}
});
test('webhook and manual vote claims share one cooldown and streak',async()=>{
  const now=Date.now;Date.now=()=>Date.parse('2026-12-17T12:00:00+05:30');
  const previous=process.env.TOPGG_WEBHOOK_AUTH;process.env.TOPGG_WEBHOOK_AUTH='test-webhook-secret';
  const userId='123456789012345678';db=memoryDB();let dms=0;
  const handler=require('../utils/voteWebhook')({client:{users:{fetch:async()=>({send:async()=>{dms++;}})}},connectDB:async()=>db,classify:async()=>{},queueWelcome:()=>{}});
  const response=()=>({statusCode:0,status(n){this.statusCode=n;return this;},send(body){this.body=body;return this;}});
  try{
    const first=response();await handler({headers:{authorization:'test-webhook-secret'},body:{user:userId}},first);assert.equal(first.statusCode,200);assert.equal(first.body,'OK');
    await assert.rejects(()=>require('../utils/voteRewards').claim(db,userId),{code:'COOLDOWN'});
    const duplicate=response();await handler({headers:{authorization:'test-webhook-secret'},body:{user:userId}},duplicate);assert.equal(duplicate.body,'Duplicate');
    assert.equal(db.docs.balances[0].coins,700);assert.equal(db.docs.inventory[0].items.grootcane,400);assert.equal(db.docs.voteStreaks[0].streak,1);assert.equal(dms,1);
  }finally{Date.now=now;if(previous===undefined)delete process.env.TOPGG_WEBHOOK_AUTH;else process.env.TOPGG_WEBHOOK_AUTH=previous;}
});
test('webhook rejects missing/wrong authorization and test payloads give no rewards',async()=>{
  const prev=process.env.TOPGG_WEBHOOK_AUTH;let calls=0;const handler=require('../utils/voteWebhook')({client:{},connectDB:async()=>{calls++;},classify:async()=>{},queueWelcome:()=>{}});
  const res=()=>({statusCode:0,status(n){this.statusCode=n;return this;},send(body){this.body=body;return this;}});
  try{
    delete process.env.TOPGG_WEBHOOK_AUTH;let r=res();await handler({headers:{},body:{}},r);assert.equal(r.statusCode,503);
    process.env.TOPGG_WEBHOOK_AUTH='test-webhook-secret';r=res();await handler({headers:{authorization:'wrong'},body:{}},r);assert.equal(r.statusCode,401);
    r=res();await handler({headers:{authorization:'test-webhook-secret'},body:{type:'webhook.test'}},r);assert.equal(r.statusCode,200);assert.equal(calls,0);
  }finally{if(prev===undefined)delete process.env.TOPGG_WEBHOOK_AUTH;else process.env.TOPGG_WEBHOOK_AUTH=prev;}
});
test('shared vote milestones preserve ordinary current-season cards and reset at 30',async()=>{
  const service=require('../utils/voteRewards');
  for(const [old,count,tier,next]of [[4,0,null,5],[9,1,'epic',10],[19,3,'epic',20],[29,1,'legendary',0]]){
    db=memoryDB({voteStreaks:[{_id:'s',userId:'u1',streak:old}]});const r=await service.claim(db,'u1',Date.parse('2026-12-17T12:00:00+05:30'));
    assert.equal(r.cards.length,count);assert.equal(r.streak,next);assert.equal(r.chips,old===4?4:1);
    for(const c of r.cards){assert.equal(c.season,1);assert.equal(c.tier,tier);assert(!catalogue.getCardData(db.docs.collections.find(x=>x.code===c.code)).event);}
  }
});
test('automatic drops render Winter cards and award capped claim currency once',async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'grootx-auto-')),fixture=path.join(temp,'image.png');fs.writeFileSync(fixture,canvas.createCanvas(1054,1492).toBuffer());
  const cards=catalogue.getSeasonCards(1),images=cards.map(c=>c.image),definition=require('../data/events').winter2026;
  const oldFrame=definition.frame,now=Date.now,random=Math.random;for(const c of cards)c.image=fixture;definition.frame=fixture;Date.now=()=>Date.parse('2026-12-17T12:00:00+05:30');Math.random=()=>0.995;
  db=memoryDB({dropChannels:[{channelId:'c1'}],inventory:[{_id:'i',userId:'u1',items:{grootcane:1000}}]});
  const h=harness();const channel={isTextBased:()=>true,async send(p){h.sent.payloads.push(p);return h.sent;}};
  const client={channels:{cache:new Collection([['c1',channel]]),fetch:async()=>channel}};
  const start=require('../systems/autoDrop');let control;
  try{
    control=start(client);assert.equal(start(client),control);await control.run();
    assert.equal(h.sent.collectors.length,1,JSON.stringify(h.sent.payloads));assert(h.sent.payloads[0].content.includes('Special Event Auto Drop'));
    const counters=db.docs.serials;assert.equal(counters.length,3);for(const x of counters)assert.equal(catalogue.resolveEntry({season:1,cardId:x.cardId}).event,'winter2026');
    Math.random=()=>0.999999;const rewardRandom=Math.random;let calls=0;Math.random=()=>++calls===1?0:rewardRandom();
    const click=component('autodrop_0');click.deferReply=async function(){this.deferred=true;};await h.sent.collectors[0].emit('collect',click);
    assert.equal(db.docs.collections.length,1);assert.equal(db.docs.collections[0].event,'winter2026');assert.equal(db.docs.inventory[0].items.grootcane,1099);
    await h.sent.collectors[0].emit('collect',click);assert.equal(db.docs.collections.length,1);assert.equal(db.docs.inventory[0].items.grootcane,1099);
  }finally{control?.stop();Date.now=now;Math.random=random;definition.frame=oldFrame;cards.forEach((c,i)=>c.image=images[i]);fs.rmSync(temp,{recursive:true,force:true});}
});
test('automatic drops exclude expired events and can stop and restart without duplicate timers',async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'grootx-auto-regular-')),fixture=path.join(temp,'image.png');fs.writeFileSync(fixture,canvas.createCanvas(1054,1492).toBuffer());
  const cards=catalogue.getSeasonCards(1),images=cards.map(c=>c.image),designs=require('../data/cardDesigns');const oldFrames=designs.seasons[1].frames;
  const now=Date.now,random=Math.random;for(const c of cards)c.image=fixture;designs.seasons[1].frames=Object.fromEntries(require('../data/game').tiers.map(t=>[t,fixture]));Date.now=()=>Date.parse('2027-01-02T12:00:00+05:30');Math.random=()=>0.995;
  db=memoryDB({dropChannels:[{channelId:'c1'}]});const h=harness();const channel={isTextBased:()=>true,async send(p){h.sent.payloads.push(p);return h.sent;}};const client={channels:{cache:new Collection([['c1',channel]])}};const start=require('../systems/autoDrop');let control;
  try{control=start(client);await control.run();assert.equal(h.sent.collectors.length,1);for(const x of db.docs.serials)assert.equal(catalogue.resolveEntry({season:1,cardId:x.cardId}).event,'');control.stop();const next=start(client);assert.notEqual(next,control);control=next;}
  finally{control?.stop();Date.now=now;Math.random=random;designs.seasons[1].frames=oldFrames;cards.forEach((c,i)=>c.image=images[i]);fs.rmSync(temp,{recursive:true,force:true});}
});
