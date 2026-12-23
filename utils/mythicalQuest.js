'use strict';
const fs = require('fs');
const path = require('path');
const { randomInt, randomBytes } = require('crypto');
const { newCardHistory } = require('./cardHistory');
const CAMPAIGN = 'mythical-quest-1';
const DURATION = 15 * 24 * 60 * 60 * 1000;
const TARGETS = { drops:75, referrals:5, burns:30, snaps:5, frames:1, wins:5, albums:1 };
class QuestError extends Error {}
const publicMessage = error => error instanceof QuestError ? error.message : 'Could not complete the quest request. Please try again or contact the bot owner.';
const LABELS = { drops:'Drop cards', referrals:'Refer eligible players', burns:'Burn cards', snaps:'Complete Infinity Snaps', frames:'Frame a card', wins:'Win battles', albums:'Create an album' };
function accountCreatedAt(id) {
 try { return Number(BigInt(String(id)) >> 22n) + 1420070400000; } catch { return NaN; }
}
function oldEnough(id, now=Date.now()) { const created=accountCreatedAt(id); return Number.isFinite(created) && created>1420070400000 && now-created>DURATION; }
async function initMythicalQuest(db, now=Date.now()) {
 // _id makes initialization shared by all processes. Existing timestamps never change.
 await db.collection('mythicalQuestEvents').createIndex({campaign:1,userId:1});
 await db.collection('collections').createIndex({code:1},{unique:true});
 await db.collection('mythicalQuestCampaigns').updateOne({_id:CAMPAIGN},{$setOnInsert:{startedAt:now,endsAt:now+DURATION}},{upsert:true});
 return db.collection('mythicalQuestCampaigns').findOne({_id:CAMPAIGN});
}
async function recordQuest(db,userId,type,eventId,options={}) {
 if(!Object.hasOwn(TARGETS,type)||eventId==null)throw new Error('Invalid quest event');
 const {session,occurredAt=Date.now(),amount=1}=options;
 const campaign=await db.collection('mythicalQuestCampaigns').findOne({_id:CAMPAIGN},{session});
 if(!campaign||occurredAt<campaign.startedAt||occurredAt>=campaign.endsAt)return false;
 if(!Number.isSafeInteger(amount)||amount<1)throw new Error('Invalid quest amount');
 const id=JSON.stringify([CAMPAIGN,type,String(eventId)]);
 const result=await db.collection('mythicalQuestEvents').updateOne({_id:id},{$setOnInsert:{campaign:CAMPAIGN,userId:String(userId),type,amount,occurredAt,...(options.opponentId?{opponentId:String(options.opponentId)}:{})}},{upsert:true,session});
 return result.upsertedCount===1;
}
async function recordQuestSafe(...args) {
 try { return await recordQuest(...args); } catch(error) { console.error('[mythicalquest] Progress write failed:',error); return false; }
}
async function getProgress(db,userId,session) {
 const events=await db.collection('mythicalQuestEvents').find({campaign:CAMPAIGN,userId:String(userId)},{session}).toArray();
 const progress=Object.fromEntries(Object.keys(TARGETS).map(key=>[key,0]));
 for(const e of events)if(Object.hasOwn(progress,e.type))progress[e.type]+=Number.isSafeInteger(e.amount)&&e.amount>0?e.amount:0;
 return progress;
}
function complete(progress) { return Object.entries(TARGETS).every(([key,n])=>(progress[key]||0)>=n); }
function mythicalPool() {
 const directory=path.join(__dirname,'../data');const pool=[];
 for(const filename of fs.readdirSync(directory)) {
  const match=filename.match(/^season(\d+)\.js$/);if(!match)continue;
  const data=require(path.join(directory,filename));
  const catalog=Array.isArray(data)?data:data.cards||[];
  for(const card of catalog)if(String(card.tier).trim().toLowerCase()==='mythical'&&(card.image||card.rawImage)) {
   if(!Number.isSafeInteger(Number(card.id))||Number(card.id)<1||catalog.filter(c=>String(c.id)===String(card.id)).length!==1)throw new QuestError('A Mythical card has an invalid or duplicate catalogue ID. Ask the bot owner to fix it.');
   pool.push({card,season:Number(match[1])});
  }
 }
 return pool;
}
async function claimReward(db,user,context={},now=Date.now()) {
 if(user.bot||!oldEnough(user.id,now))throw new QuestError('Your Discord account must be older than 15 days.');
 const pool=mythicalPool();if(!pool.length)throw new QuestError('No Mythical reward cards are configured yet. Ask the bot owner to add them.');
 const session=db.client.startSession();let reward;
 try {
  await session.withTransaction(async()=>{
   reward=null;
   const campaigns=db.collection('mythicalQuestCampaigns'),claims=db.collection('mythicalQuestClaims');
   const campaign=await campaigns.findOne({_id:CAMPAIGN},{session});
   const current=Date.now();
   if(!campaign||current<campaign.startedAt||current>=campaign.endsAt)throw new QuestError('This quest is not active.');
   const claimId=JSON.stringify([CAMPAIGN,String(user.id)]);
   if(await claims.findOne({_id:claimId},{session}))throw new QuestError('You already claimed your Mythical reward.');
   if(!complete(await getProgress(db,user.id,session)))throw new QuestError('Complete all seven objectives first.');
   // Updating the shared campaign serializes claims against the deadline;
   // simultaneous claims by the same user cannot both pass a stale snapshot.
   const active=await campaigns.updateOne({_id:CAMPAIGN,startedAt:{$lte:current},endsAt:{$gt:current}},{$inc:{claimAttempts:1}},{session});
   if(!active.matchedCount)throw new QuestError('This quest has ended.');
   const {card,season}=pool[randomInt(pool.length)];
   const counter=await db.collection('serials').findOneAndUpdate({cardId:Number(card.id),season},{$inc:{serial:1}},{upsert:true,returnDocument:'after',session});
   const serial=(counter?.value??counter)?.serial;if(!Number.isSafeInteger(serial))throw new QuestError('Could not allocate the reward serial.');
   const collection=db.collection('collections');let code;
   for(let attempt=0;attempt<100;attempt++){const candidate=randomBytes(3).toString('hex');if(!await collection.findOne({code:candidate},{session})){code=candidate;break;}}
   if(!code)throw new QuestError('Could not allocate a reward code. Try again.');
   const owned={...newCardHistory(context,user,'mythical_quest'),userId:String(user.id),cardId:Number(card.id),season,serial,code,favorite:false,tag:null,...(card.event?{event:card.event}:{})};
   await claims.insertOne({_id:claimId,userId:String(user.id),campaign:CAMPAIGN,claimedAt:current,cardId:owned.cardId,season,serial,code},{session});
   await collection.insertOne(owned,{session});
   reward={owned,card};
  });
  return reward;
 } finally { await session.endSession(); }
}
module.exports={publicMessage,CAMPAIGN,DURATION,TARGETS,LABELS,oldEnough,accountCreatedAt,initMythicalQuest,recordQuest,recordQuestSafe,getProgress,complete,claimReward};
