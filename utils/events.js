"use strict";
const definitions = require("../data/events");
const catalogue = require("./cardCatalogue");
const game = require("../data/game");
const emojis = require("../data/emojis");
const key = v => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
function all() { return Object.entries(definitions).map(([id,e])=>({ id, ...e })); }
function get(value) {
  const k=key(value); return all().find(e=>[e.id,e.name,e.shortName,...(e.aliases||[])].some(a=>key(a)===k)) || null;
}
function active(e, now=Date.now()) { if (typeof e !== 'object') e=get(e); return !!e && now>=Date.parse(e.start) && now<Date.parse(e.end); }
function cardEvent(card={}, owned={}) { return get(owned.event || card.event); }
function cardEmoji(card,owned={}) { return cardEvent(card,owned)?.emoji || emojis.tiers[String(card.tier||'').toLowerCase()] || '🎴'; }
function cardLabel(card,owned={}) { return cardEvent(card,owned)?.shortName || String(owned.event || card.event || card.tier || 'Unknown'); }
function eventChoices() { return all().map(e=>({ name:e.shortName||e.name, value:e.id })); }
function available(now=Date.now(), season=game.currentSeason) { return all().filter(e=>e.season===season && active(e,now)); }
function rewardItems(type, now=Date.now()) {
  const inc={};
  for(const e of available(now)) { const r=e.rewards?.[type]; if(!r)continue;
    if(r.currency && e.currency) inc[e.currency.key]=(inc[e.currency.key]||0)+r.currency;
    if(r.packs && e.pack) inc[e.pack.key]=(inc[e.pack.key]||0)+r.packs;
  } return inc;
}
function randomRewards(type, random=Math.random, now=Date.now()) {
  const inc={}; for(const e of available(now)) { const r=e.rewards?.[type]; if(!r || !e.currency || random()>=r.chance)continue;
    const amount=r.min+Math.floor(random()*(r.max-r.min+1)); inc[e.currency.key]=(inc[e.currency.key]||0)+amount;
  }return inc;
}
function itemInfo(item) {
  for(const e of all()) { if(e.currency?.key===item) return { name:e.currency.name,emoji:e.currency.emoji,event:e };
    if(e.pack?.key===item) return { name:e.pack.name,emoji:e.pack.emoji,event:e }; }
  return null;
}
function rewardLines(items) { return Object.entries(items).map(([k,n])=>{const i=itemInfo(k);return `${i?.emoji||'📦'} **${n.toLocaleString()} ${i?.name||k}**`;}); }
async function grant(db,userId,items,session) {
  if(!Object.keys(items).length)return;
  await db.collection('inventory').updateOne({userId},{$inc:Object.fromEntries(Object.entries(items).map(([k,v])=>['items.'+k,v]))},{upsert:true,...(session?{session}:{})});
}
function dropPools(now=Date.now(), cards=catalogue.getSeasonCards(game.currentSeason)) {
  const regular = cards.filter(c=>!c.event && c.tier!=='mythical');
  const events=available(now).filter(e=>e.dropRate>0 && cards.some(c=>c.event===e.id && c.tier!=='mythical'));
  const weight=events.reduce((n,e)=>n+e.dropRate,0);
  if(weight>game.dropRates.common)throw new Error('Event rates exceed Common allocation');
  return [...Object.entries(game.dropRates).map(([tier,rate])=>({key:tier,rate:rate-(tier==='common'?weight:0),cards:regular.filter(c=>c.tier===tier)})),
    ...events.map(e=>({key:e.id,rate:e.dropRate,cards:cards.filter(c=>c.event===e.id && c.tier!=='mythical')}))];
}
function rollTier(random=Math.random,now=Date.now(),cards) {
  let chance=random()*100;const pools=dropPools(now,cards);
  for(const p of pools){if(chance<p.rate)return p.key;chance-=p.rate;}
  return pools[pools.length-1].key;
}
function poolFor(rarity,now=Date.now(),cards) { return dropPools(now,cards).find(p=>p.key===rarity)?.cards||[]; }
module.exports={all,get,active,available,cardEvent,cardEmoji,cardLabel,eventChoices,rewardItems,randomRewards,itemInfo,rewardLines,grant,dropPools,rollTier,poolFor};
