'use strict';
const MIGRATION='pink-removal-2026-12-23';
const DEFAULT_CUTOFF='2026-12-23T00:03:00+05:30';
const LEGACY={12:'Punisher Frame',13:'Purple Mythical',14:'Purple Future',15:'Red Mythical',16:'Thor Frame',17:'Wanda',18:'Web Warrior'};
const key=value=>String(value??'');
function timestamp(value){
 if(value instanceof Date)return value.getTime();
 if(typeof value==='number')return Number.isFinite(value)?value:NaN;
 if(typeof value==='string'&&/^\d+$/.test(value))return Number(value);
 if(typeof value==='string'&&/(?:Z|[+-]\d\d:\d\d)$/i.test(value))return Date.parse(value);
 return NaN;
}
function validateCatalog(frames){
 if(!Array.isArray(frames))throw Error('Frame catalogue must be an array.');
 const ids=frames.map(f=>Number(f.id));if(new Set(ids).size!==ids.length)throw Error('Duplicate catalogue IDs.');
 for(const [oldId,name]of Object.entries(LEGACY))if(frames.find(f=>Number(f.id)===Number(oldId)-1)?.name!==name)throw Error(`Catalogue mismatch: expected ${name} at current ID ${Number(oldId)-1}.`);
 if(frames.find(f=>Number(f.id)===18)?.name!=='Wolverine'||frames.find(f=>Number(f.id)===19)?.name!=='Fantastic Four')throw Error('Expected Wolverine=18 and Fantastic Four=19.');
}
function classify(item,cutoff,transitionMs){
 if(item._frameRepairPinkV1)return {state:'repaired'};
 const id=Number(item.frameId);
 if(!Number.isInteger(id)||id<1)return {state:'review',reason:'Invalid frame ID'};
 if(id<=10)return {state:'unchanged'};
 const date=timestamp(item.purchasedAt);
 if(!Number.isFinite(date))return {state:'review',reason:'No reliable purchase timestamp'};
 if(date>=cutoff&&date<cutoff+transitionMs)return {state:'review',reason:'Purchase during the uncertain transition minute'};
 if(date>=cutoff+transitionMs)return {state:'unchanged',era:'post-update'};
 if(id===11)return {state:'review',reason:'Old Pink Mythical: deleted frame requires a separate decision'};
 if(!Object.hasOwn(LEGACY,id))return {state:'review',reason:'Frame ID did not exist in the original catalogue'};
 return {state:'shift',from:item.frameId,to:id-1,name:LEGACY[id]};
}
function buildPlan(inventory,cards,frames,options={}){
 validateCatalog(frames);
 const cutoff=timestamp(options.cutoff??DEFAULT_CUTOFF),transitionMs=options.transitionMs??60000;
 if(!Number.isFinite(cutoff)||!Number.isInteger(transitionMs)||transitionMs<0)throw Error('Invalid cutoff or transition window.');
 const groups=[],review=[],classifications=new Map(),cardOps=new Map();
 for(const item of inventory){
  const result=classify(item,cutoff,transitionMs);classifications.set(key(item._id),result);
  if(result.state==='review')review.push({collection:'frameInventory',id:item._id,code:item.code,frameId:item.frameId,purchasedAt:item.purchasedAt,reason:result.reason});
  if(result.state==='shift')groups.push({inventoryId:item._id,operations:[{collection:'frameInventory',before:item,to:result.to,reason:`Old ${result.name}: ${result.from} → ${result.to}`} ]});
 }
 for(const card of cards){
  const id=Number(card.frameId);if(!Number.isInteger(id)||id<=10||card._frameRepairPinkV1)continue;
  const links=inventory.filter(i=>i.used===true&&i.cardCode&&key(i.cardCode).toLowerCase()===key(card.code).toLowerCase());
  const unresolved=reason=>review.push({collection:'collections',id:card._id,code:card.code,frameId:card.frameId,reason});
  if(links.length!==1){unresolved(links.length?'Multiple used frame records link to this card':'No unique used-frame record; card age is not proof of frame age');continue;}
  const item=links[0],result=classifications.get(key(item._id));
  if(cards.filter(c=>key(c.code).toLowerCase()===key(card.code).toLowerCase()).length!==1){unresolved('Duplicate card code');continue;}
  if(result.state==='shift'){
   if(id!==Number(item.frameId)&&id!==result.to){unresolved('Equipped frame does not match the linked purchase');continue;}
   const group=groups.find(g=>key(g.inventoryId)===key(item._id));
   const operation={collection:'collections',before:card,to:result.to,reason:'Original purchase identifies the frame, even if applied after cutoff or traded'};
   group.operations.push(operation);cardOps.set(key(card._id),operation);
  }else if(result.state==='review'){unresolved('Linked purchase needs review: '+result.reason);}
  else if(result.state==='unchanged'&&id!==Number(item.frameId)){unresolved('Equipped frame conflicts with the post-update/unchanged purchase');}
  else if(result.state==='repaired'){unresolved('Purchase already repaired but card has no repair marker; investigate separately');}
 }
 return {schema:1,migration:MIGRATION,cutoff,transitionMs,catalog:frames.map(f=>({id:f.id,name:f.name,image:f.image})),groups,review,summary:{inventoryToFix:groups.length,cardsToFix:cardOps.size,review:review.length,unchangedOrPreviouslyRepaired:inventory.length-groups.length-review.filter(r=>r.collection==='frameInventory').length}};
}
module.exports={MIGRATION,DEFAULT_CUTOFF,LEGACY,timestamp,validateCatalog,classify,buildPlan};
