'use strict';
const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
function builder(){const b={data:{},components:[]};let proxy;proxy=new Proxy(b,{get(t,k){if(k in t)return t[k];if(k==='then')return undefined;if(k==='toJSON')return()=>t.data;if(typeof k!=='string')return undefined;return(...a)=>{if(k==='addComponents')t.components.push(...a.flat());else if(k==='addFields')t.data.fields=(t.data.fields||[]).concat(a.flat());else if(k==='setFields')t.data.fields=a.flat();else if(k==='addOptions')t.data.options=(t.data.options||[]).concat(a.flat());else if(k.startsWith('set'))t.data[k.slice(3).toLowerCase()]=a[0];return proxy;};}});return proxy;}
const discord=new Proxy({ButtonStyle:{Primary:1,Secondary:2,Success:3},AttachmentBuilder:class{constructor(buffer,options){this.buffer=buffer;this.options=options;}}},{get:(t,k)=>t[k]||function(){return builder();}});
function loader(stubs={}){
 const cache=new Map();
 function load(file){
  file=path.resolve(root,file);if(!path.extname(file))file+='.js';
  if(stubs[file])return stubs[file];if(cache.has(file))return cache.get(file).exports;
  const mod={exports:{}};cache.set(file,mod);
  const requireMock=id=>{
   if(Object.hasOwn(stubs,id))return stubs[id];
   if(id==='discord.js')return discord;
   if(id==='canvas')return stubs.canvas;
   if(id.startsWith('.'))return load(path.resolve(path.dirname(file),id));
   return require(id);
  };
  const wrapped=vm.runInThisContext('(function(require,module,exports,__dirname,__filename){'+fs.readFileSync(file,'utf8')+'\n})',{filename:file});
  wrapped(requireMock,mod,mod.exports,path.dirname(file),file);return mod.exports;
 }
 return load;
}
function menu(){const handlers={};const sent={edits:[],handlers,createMessageComponentCollector(){return {ended:false,on(event,fn){handlers[event]=fn;},stop(){this.ended=true;},resetTimer(){}};},async edit(p){this.edits.push(p);return this;}};return sent;}
function message(sent,user={id:'u',username:'Spidey',displayAvatarURL:()=> 'https://example.test/avatar.png'}){return {id:'msg',author:user,client:{user:{id:'bot'},users:{cache:new Map([[user.id,user]])}},guild:{id:'g',name:'Groot HQ'},channel:{createMessageCollector(){return {on(){},stop(){}};}},async reply(p){sent.initial=p;return sent;}};}
function click(id,user='u',values){return {customId:id,user:{id:user},values,async deferUpdate(){this.deferred=true;},async reply(p){this.denied=p;},async followUp(p){this.error=p;}};}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function expr(e,doc){
 if(typeof e==='string'&&e.startsWith('$'))return doc[e.slice(1)];
 if(!e||typeof e!=='object'||e instanceof Date)return e;
 if(Array.isArray(e))return e.map(x=>expr(x,doc));
 if('$literal'in e)return e.$literal;
 if('$ifNull'in e){const [a,b]=e.$ifNull;return expr(a,doc)??expr(b,doc);}
 if('$size'in e)return expr(e.$size,doc).length;
 if('$gt'in e){const [a,b]=e.$gt;return expr(a,doc)>expr(b,doc);}
 if('$cond'in e){const [c,a,b]=e.$cond;return expr(expr(c,doc)?a:b,doc);}
 if('$concatArrays'in e)return e.$concatArrays.flatMap(a=>expr(a,doc));
 return Object.fromEntries(Object.entries(e).map(([k,v])=>[k,expr(v,doc)]));
}
function apply(doc,update){const out={...doc};for(const step of update){const snapshot={...out};for(const [k,v]of Object.entries(step.$set||{}))out[k]=expr(v,snapshot);}return out;}
test('New origins preserve IDs/names and transfer pipeline appends once; legacy history remains incomplete',()=>{
 const history=require('../utils/cardHistory'),context=message(menu());
 const origin=history.newCardHistory(context,context.author,'drop',{id:'d',username:'Dropper'});
 assert.equal(origin.claimedBy.name,'Spidey');assert.equal(origin.droppedBy.id,'d');assert.equal(origin.server.name,'Groot HQ');
 const initial={userId:'u',...origin};
 const after=apply(initial,history.transferUpdate(context,'u',{id:'v',username:'Alex'},'trade','trade1'));
 assert.equal(after.userId,'v');assert.equal(after.ownershipHistory.length,2);assert.equal(after.claimedBy.id,'u');assert.equal(after.ownershipHistory[1].method,'trade');
 const returned=apply(after,history.transferUpdate(context,'v',context.author,'gift','gift2'));
 assert.equal(returned.ownershipHistory.length,3);assert.equal(returned.ownershipHistory[2].owner.id,'u');
 const legacy=apply({userId:'old'},history.transferUpdate(context,'old','v','trade','t2'));
 assert.equal(legacy.ownershipHistoryComplete,false);assert.equal(legacy.ownershipHistory[0].receivedAt,null);assert.equal(legacy.ownershipHistory[0].method,'legacy_recorded');assert.equal(legacy.claimedBy,undefined);
});
test('Card Champion and serial holders use exact card season/event; burned/unissued serials are distinct',async()=>{
 const {cardStats}=require('../utils/cardStats');const cards=require('../data/season1');
 const card=cards.find(c=>c.event==='winter2026');
 const data=[{cardId:card.id,season:1,event:card.event,userId:'a',serial:1},{cardId:card.id,season:1,event:card.event,userId:'a',serial:4},{cardId:card.id,season:1,event:card.event,userId:'b',serial:2},{cardId:card.id,season:0,userId:'wrong',serial:999},{cardId:card.id,season:1,event:'wrong',userId:'wrong',serial:1000}];
 const db={collection:n=>({find:()=>({toArray:async()=>n==='collections'?data:[{cardId:card.id,season:1,serial:12},{cardId:card.id,season:0,serial:999}]})})};
 const stats=await cardStats(db,card,1);assert.equal(stats.currentSerial,12);assert.deepEqual(stats.champions,[['a',2],['b',1]]);assert.deepEqual(stats.serials[0].owners,['a']);assert.equal(stats.serials[2].issued,true);assert.deepEqual(stats.serials[2].owners,[]);
});
test('Series image is exactly a 2×4 grid; owned cards render with their actual serial/frame; missing slots have names only',async()=>{
 const draws=[],texts=[],rendered=[];
 const ctx={fillRect(...a){draws.push(['rect',...a]);},drawImage(...a){draws.push(['image',...a]);},fillText(...a){texts.push(a);},measureText(t){return {width:t.length*8};}};
 const canvas={createCanvas(w,h){return {width:w,height:h,getContext:()=>ctx,toBuffer:()=>Buffer.from('grid')};},loadImage:async()=>({image:true})};
 const load=loader({canvas,[path.join(root,'utils/renderCard.js')]:async(card,serial,owned)=>{rendered.push({card,serial,owned});return Buffer.from('card');}});
 const {seriesGrid}=load('utils/seriesGrid.js');
 const cards=Array.from({length:9},(_,i)=>({id:i,name:'Name'+i})),owned=new Map([['0',{serial:22,frameId:7}],['3',{serial:4}],['7',{serial:9}]]);
 await seriesGrid(cards,owned,1,'',0);
 assert.equal(rendered.length,3);assert.equal(rendered[0].serial,22);assert.equal(rendered[0].owned.frameId,7);
 assert.equal(texts.length,5);assert.deepEqual(texts.map(t=>t[0]),['Name1','Name2','Name4','Name5','Name6']);
 const images=draws.filter(x=>x[0]==='image');assert.deepEqual(images.map(x=>x.slice(2,4)),[[12,12],[840,12],[840,398]]);
 draws.length=texts.length=0;await seriesGrid(cards,owned,1,'',1);assert.equal(texts.length,1);assert.equal(texts[0][0],'Name8');
});
test('view switches between minimal card and paginated history; unrelated users cannot control it',async()=>{
 const sent=menu();const card=require('../data/season1')[0];
 const owned={_id:'copy',code:'abc',userId:'u',cardId:card.id,season:1,serial:10,ownershipHistoryComplete:true,ownershipHistory:Array.from({length:7},(_,i)=>({owner:{id:'owner'+i},method:'trade'}))};
 const db={collection:()=>({findOne:async()=>owned})};
 const load=loader({'../database':async()=>db,[path.join(root,'utils/renderCard.js')]:async()=>Buffer.from('image')});
 await load('commands/view.js').execute(message(sent),['abc']);
 assert.equal(sent.initial.embeds[0].data.fields,undefined);assert.match(sent.initial.embeds[0].data.description,/Series:/);assert.ok(!sent.initial.embeds[0].data.description.includes('Claimed'));
 const denied=click('view_toggle','other');await sent.handlers.collect(denied);assert.ok(denied.denied);
 await sent.handlers.collect(click('view_toggle'));assert.match(sent.edits.at(-1).embeds[0].data.title,/Stats/);
 assert.equal(sent.edits.at(-1).embeds[0].data.fields.find(f=>f.name==='⚡ Ability').value,'No ability assigned.');
 assert.match(sent.edits.at(-1).embeds[0].data.fields.find(f=>f.name.includes('Ownership')).value,/1\. <@owner0>/);
 await sent.handlers.collect(click('view_next'));assert.match(sent.edits.at(-1).embeds[0].data.fields.find(f=>f.name.includes('Ownership')).value,/6\. <@owner5>/);
 await sent.handlers.collect(click('view_toggle'));assert.match(sent.edits.at(-1).embeds[0].data.image,/view-card/);
});
test('profilepage saves only an owned valid page and supports clear',async()=>{
 const writes=[],album={_id:'album1',id:'public-album-id',userId:'u',name:'My Heroes',pages:[{layout:1}]};
 const db={collection:n=>n==='albums'?{find:filter=>({toArray:async()=>filter.userId==='u'?[album]:[]})}:{updateOne:async(...a)=>writes.push(a)}};
 const command=loader({'../database':async()=>db})('commands/profilepage.js');
 const sent=menu(),msg=message(sent);
 await command.execute(msg,['My','Heroes','1']);assert.equal(writes[0][1].$set.showcase.albumId,'album1');
 await command.execute(msg,['My','Heroes','2']);assert.equal(writes.length,1);
 await command.execute(msg,['notmine','1']);assert.equal(writes.length,1);
 await command.execute(msg,['public-album-id','1']);assert.equal(writes[1][1].$set.showcase.albumId,'album1');
 await command.execute(msg,['clear']);assert.equal(writes[2][1].$unset.showcase,'');
});
test('profile includes event cards in Special and switches to live owned showcase with clean attachments',async()=>{
 const sent=menu(),card=require('../data/season1').find(c=>c.event),album={_id:'a',userId:'u',name:'Heroes',pages:[{layout:1}]};let renders=0;
 const db={collection:n=>({find:()=>({toArray:async()=>n==='collections'?[{cardId:card.id,season:1,event:card.event,userId:'u'}]:[]}),findOne:async filter=>n==='profileSettings'?{showcase:{albumId:'a',page:1}}:n==='albums'?(filter.userId==='u'?album:null):{coins:1}})};
 const load=loader({'../database':async()=>db,[path.join(root,'utils/albumRenderer.js')]:{generateAlbumPage:async()=>{renders++;return {embed:builder(),file:{image:true}};}}});
 await load('commands/profile.js').execute(message(sent),[]);
 const lines=sent.initial.embeds[0].data.fields.find(f=>f.name.startsWith('Card Tiers')).value;
 assert.match(lines,/Special · \*\*1\*\*/);assert.ok(!lines.includes('Event ·'));
 await sent.handlers.collect(click('gxprofile:msg:showcase'));await tick();await tick();
 assert.equal(renders,1);assert.equal(sent.edits.at(-1).files.length,1);
 await sent.handlers.collect(click('gxprofile:msg:profile'));await tick();await tick();assert.equal(sent.edits.at(-1).files.length,0);
});
test('info compact picker and Stats use numbered Card Champion / Serials sections',async()=>{
 const cards=require('../data/season1');const unique=cards.find(c=>c.event==='winter2026'&&cards.filter(d=>d.name===c.name).length===1);
 const sent=menu();
 const db={collection:()=>({find:()=>({toArray:async()=>[]})})};
 const load=loader({'../database':async()=>db,[path.join(root,'utils/Inforender.js')]:async()=>Buffer.from('info'),[path.join(root,'utils/renderCard.js')]:async()=>Buffer.from('card')});
 await load('commands/info.js').execute(message(sent),[unique.name,'s:1']);
 assert.ok(sent.initial.embeds[0].data.fields.some(f=>f.name.includes('Current Serial')));
 await sent.handlers.collect({...click('info_stats'),async editReply(p){sent.edits.push(p);}});
 const fields=sent.edits.at(-1).embeds[0].data.fields;
 assert.equal(fields[0].name,'⚡ Ability');assert.equal(fields[1].name,'🔢 Serials');assert.equal(fields[2].name,'🏆 Card Champion');assert.match(fields[2].value,/1\. —\n2\. —\n3\. —/);
 const picker=menu();await load('commands/info.js').execute(message(picker),['Spider-Man']);
 assert.equal(picker.initial.embeds[0].data.description,'Select a card variant below.');
 assert.ok(picker.initial.components[0].components[0].data.options.length<=8);
});
test('Completed trades append history in the same transaction; unconfirmed and failed trades do not',async()=>{
 const a='111111111111111111',b='222222222222222222';
 async function scenario(otherConfirmed,failAfterMove=false){
  const context=message(menu(),{id:a,username:'Owner'});context.client.users.cache.set(b,{id:b,username:'Buyer'});
  const origin=require('../utils/cardHistory').newCardHistory(context,context.author,'drop');
  let card={code:'abc',userId:a,favorite:false,...origin};
  let trade={_id:'trade1',users:[a,b],confirmed:{[b]:otherConfirmed},offers:{[a]:{cards:['abc'],coins:0,items:{}},[b]:{cards:[],coins:0,items:{}}}};
  const session={async withTransaction(fn){const savedCard=structuredClone(card),savedTrade=structuredClone(trade);try{await fn();}catch(e){card=savedCard;trade=savedTrade;throw e;}},async endSession(){}};
  const db={client:{startSession:()=>session},collection:n=>{
   if(n==='trades')return {findOne:async()=>trade,updateOne:async()=>({modifiedCount:1}),deleteOne:async()=>{trade=null;}};
   if(n==='collections')return {findOne:async f=>f.userId===card.userId&&f.code===card.code?card:null,updateOne:async(f,u)=>{assert.ok(Array.isArray(u));if(f.userId!==card.userId)return {modifiedCount:0};card=apply(card,u);return {modifiedCount:1};}};
   if(n==='cardtags')return {deleteMany:async()=>{if(failAfterMove)throw new Error('Simulated database failure');}};
   return {findOne:async()=>({coins:0,items:{}})};
  }};
  const oldConsole=console.error;console.error=()=>{};
  try{await loader({'../database':async()=>db,'../utils/albumUtils':{removeCardFromAlbums:async()=>{}}})('commands/confirmtrade.js').execute(context);}finally{console.error=oldConsole;}
  return card;
 }
 const complete=await scenario(true);assert.equal(complete.userId,b);assert.equal(complete.ownershipHistory.length,2);assert.equal(complete.ownershipHistory[1].owner.name,'Buyer');
 const pending=await scenario(false);assert.equal(pending.userId,a);assert.equal(pending.ownershipHistory.length,1);
 const failed=await scenario(true,true);assert.equal(failed.userId,a);assert.equal(failed.ownershipHistory.length,1);
});
test('series command advances eight-card pages and supplies live owned copies to the grid',async()=>{
 const sent=menu(),cards=require('../data/season1'),eventCards=cards.filter(c=>c.event==='winter2026');let calls=[];
 const owned={cardId:eventCards[0].id,season:1,event:'winter2026',serial:7,frameId:9,code:'abc'};
 const db={collection:n=>({find:()=>({toArray:async()=>n==='collections'?[owned]:[]}),findOne:async()=>null})};
 const grid={seriesGrid:async(cards,ownedById,season,event,page)=>{calls.push({cards,ownedById,season,event,page});return Buffer.from('grid');}};
 const load=loader({'../database':async()=>db,[path.join(root,'utils/seriesGrid.js')]:grid,[path.join(root,'utils/renderCard.js')]:async()=>Buffer.from('card')});
 await load('commands/series.js').execute(message(sent),['Winter','26']);
 async function act(id){const i=click(id);i.editReply=async p=>sent.edits.push(p);await sent.handlers.collect(i);}
 await act('series_view');assert.equal(calls[0].page,0);assert.equal(calls[0].ownedById.get(String(owned.cardId)).serial,7);
 await act('series_next');assert.equal(calls[1].page,1);
 await act('series_prev');assert.equal(calls[2].page,0);
 assert.equal(sent.edits.at(-1).embeds[0].data.title,undefined); // no per-card header in grid mode
});

test('Ability display follows battle mappings and covers every named ability without inventing Special/Mythical assignments',()=>{
 const {abilityField,descriptions}=require('../utils/abilityDetails');
 const {names}=require('../utils/abilityNames');
 assert.deepEqual(Object.keys(descriptions).sort(),Object.keys(names).sort());
 for(const text of Object.values(descriptions))assert.ok(text.length>10&&text.length<900);
 assert.match(abilityField({name:'Tony Stark',tier:'legendary'}).value,/Armored Alliance/);
 assert.match(abilityField({name:'Tony Stark',tier:'legendary'}).value,/random revealed enemy card/);
 for(const tier of ['common','special','mythical'])assert.equal(abilityField({name:'Iron Man',tier}).value,'No ability assigned.');
});
