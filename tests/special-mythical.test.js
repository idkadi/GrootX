'use strict';
// Run: node --test tests/special-mythical.test.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Module=require('node:module');
const root=path.resolve(__dirname,'..');
const power=require('../utils/battlePower');
const originals=process.env.GROOTX_ORIGINAL_DIR;
const cards=require('../data/season1');
const emojis=require('../data/emojis');
function source(name){return fs.readFileSync(path.join(root,name),'utf8');}
// Execute actual module logic with external services stubbed. No network/DB writes.
function loadForTest(name,extra){
 const chain=new Proxy(function(){},{get:()=>chain,apply:()=>chain,construct:()=>chain});
 const filename=path.join(root,name);
 const real=Module.createRequire(filename);
 const context={module:{exports:{}},exports:{},__dirname:path.dirname(filename),console,Buffer,process,
 require:id=>id==='discord.js'?chain:id==='canvas'?chain:id==='../database'?async()=>({}):(id.includes('renderCard')||id.includes('seriesGrid'))?chain:real(id)};
 vm.runInNewContext(source(name)+'\nmodule.exports.__test={'+extra+'};',context,{filename});
 return context.module.exports.__test;
}
test('Special identity and equal base power; Legendary serial brackets for both new tiers',()=>{
 assert.equal(emojis.tiers.special,'<:special:1584928651940597801>');
 assert.equal(emojis.tierColors.special,0xd4af37);
 for(const [tier,value]of [['special',8],['mythical',10]]){
  assert.equal(power.getBasePower({tier,power:999}),value);
  assert.equal(power.getBasePower({tier:' '+tier.toUpperCase()+' '}),value);
  for(const serial of [0,1,25,26,50,51,100,101,200,201])assert.equal(power.getSerialBoost(serial,tier),power.getSerialBoost(serial,'legendary'));
 }
});
test('All 100 event cards are Special and cannot be framed; identities/artwork retained',()=>{
 const eventCards=cards.filter(c=>c.event);
 assert.equal(eventCards.length,100);
 for(const card of eventCards){assert.equal(card.tier,'special');assert.equal(card.frameable,false);}
 if(originals){
  for(const season of [0,1]){
   const before=require(path.join(originals,'data',`season${season}.js`));
   const after=require(path.join(root,'data',`season${season}.js`));
   assert.equal(before.length,after.length);
   before.forEach((old,i)=>{
    const expected={...old};
    if(old.event&&old.tier!=='mythical'){expected.tier='special';expected.frameable=false;}
    assert.deepEqual(after[i],expected);
   });
  }
 }
});
test('All three burn commands use the agreed ranges and catalogue tier for legacy event entries',()=>{
 for(const name of ['burn','burnall','multiburn']){
  const {REWARDS,VIBRANIUM_REWARDS}=loadForTest('commands/'+name+'.js','REWARDS,VIBRANIUM_REWARDS');
  assert.deepEqual(Array.from(REWARDS.special),[3000,4000,150,250]);
  assert.deepEqual(Array.from(REWARDS.mythical),[10000,12000,800,1000]);
  assert.deepEqual(Array.from(VIBRANIUM_REWARDS.special),[2000,2500]);
  assert.deepEqual(Array.from(VIBRANIUM_REWARDS.mythical),[10000,12000]);
  assert.ok(!/const tier = event\s*\?/.test(source('commands/'+name+'.js')));
 }
});
test('Series reward weights, battle energy, market eligibility',()=>{
 const {REWARDS}=loadForTest('commands/series.js','REWARDS');
 assert.equal(REWARDS.special,2000);assert.equal(REWARDS.mythical,5000);
 // Evaluate the unchanged standalone cost function from the actual command.
 const match=source('commands/battle.js').match(/function getCardCost\(card\) \{[\s\S]*?\n\}/)[0];
 const cost=vm.runInNewContext('('+match+')');
 assert.equal(cost({tier:'special'}),cost({tier:'legendary'}));
 assert.equal(cost({tier:'mythical'}),3);
 const eligible=vm.runInNewContext('('+source('commands/market.js').match(/function eligible\(card, tier\) \{[\s\S]*?\n\}/)[0]+')');
 for(const tier of ['special','mythical'])assert.equal(eligible({tier,id:1,image:'raw/x.png'},tier),false);
 assert.equal(eligible({tier:'legendary',id:1,image:'raw/x.png'},'legendary'),true);
 assert.ok(!source('commands/gdrop.js').includes('Mythical cards cannot be distributed'));
});
test('Saved decks enforce 2 Special / 1 Mythical limits on battle entry, including expired events',async()=>{
 const filename=path.join(root,'utils/getBattleDeck.js');
 let entries=[],deckCodes=[];
 const db={collection:name=>name==='decks'?{findOne:async()=>({activeDeck:1,decks:{1:{unlocked:true,cards:deckCodes}}})}:{find:()=>({toArray:async()=>entries})}};
 const context={module:{exports:{}},require:id=>id==='../database'?async()=>db:{resolveEntry:e=>({key:e.code,season:1,event:e.event||'',card:{id:e.cardId,name:e.code,tier:e.tier}})}};
 vm.runInNewContext(source('utils/getBattleDeck.js'),context,{filename});
 const validate=context.module.exports;
 function setup(tiers){entries=tiers.map((tier,i)=>({code:'code'+i,cardId:i,userId:'user',tier,event:tier==='special'?'expired2020':''}));deckCodes=entries.map(e=>e.code);}
 setup(['special','special','mythical',...Array(9).fill('common')]);assert.equal((await validate('user',1)).ok,true);
 setup(['special','special','special',...Array(9).fill('common')]);assert.match((await validate('user',1)).reason,/Maximum 2 special/);
 setup(['mythical','mythical',...Array(10).fill('common')]);assert.match((await validate('user',1)).reason,/Maximum 1 mythical/);
 setup(['legendary','legendary','legendary','legendary','legendary',...Array(7).fill('common')]);assert.equal((await validate('user',1)).ok,false);
});
