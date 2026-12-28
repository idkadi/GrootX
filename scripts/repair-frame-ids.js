'use strict';
// Default mode is read-only against MongoDB. Run from the bot root.
require('dotenv').config();
const fs=require('fs');
const path=require('path');
const {randomUUID}=require('crypto');
const {BSON}=require('mongodb');
const {EJSON}=BSON;
const connectDB=require('../database');
const frames=require('../data/frames');
const {MIGRATION,DEFAULT_CUTOFF,buildPlan,validateCatalog}=require('../utils/frameRepairPlan');
const args=process.argv.slice(2);
const value=flag=>{const i=args.indexOf(flag);return i<0?null:args[i+1];};
const same=(a,b)=>EJSON.stringify(a,null,0,{relaxed:false})===EJSON.stringify(b,null,0,{relaxed:false});
const fieldFilter=(doc,field)=>Object.hasOwn(doc,field)?{[field]:{$exists:true,$eq:doc[field]}}:{[field]:{$exists:false}};
const FIELDS={frameInventory:['userId','code','frameId','used','usedAt','cardCode','purchasedAt','_frameRepairPinkV1'],collections:['userId','code','cardId','season','cardSeason','frameId','frameCode','frameInventoryId','frameAppliedAt','_frameRepairPinkV1']};
function filterFor(op,rollback,plan){
 const doc=op.before,filter={_id:doc._id,$and:[]};
 for(const field of FIELDS[op.collection]){
  if(field==='frameId'&&rollback)filter.$and.push({frameId:{$eq:op.to}});
  else if(field==='_frameRepairPinkV1'&&rollback)filter.$and.push({'_frameRepairPinkV1.planId':plan.planId});
  else filter.$and.push(fieldFilter(doc,field));
 }
 return filter;
}
async function main(){
 validateCatalog(frames);
 const db=await connectDB();
 if(typeof db.databaseName!=="string"||!db.databaseName)throw Error("database.js must expose the databaseName so the plan cannot be applied to a different database.");
 const applyFile=value('--apply'),rollbackFile=value('--rollback');
 if(applyFile&&rollbackFile)throw Error('Choose apply OR rollback.');
 if(!applyFile&&!rollbackFile){
  const [inventory,cards]=await Promise.all([db.collection('frameInventory').find({}).toArray(),db.collection('collections').find({frameId:{$exists:true,$nin:[null,'']}}).toArray()]);
  const cutoff=value('--cutoff')||DEFAULT_CUTOFF,seconds=value('--transition-seconds');
  const plan=buildPlan(inventory,cards,frames,{cutoff,transitionMs:seconds==null?60000:Number(seconds)*1000});
  plan.planId=randomUUID();plan.createdAt=new Date();plan.database=db.databaseName;
  // Full local snapshots supplement your external database backup. EJSON preserves
  // ObjectIds, numeric/string frame IDs, dates and field absence.
  plan.snapshot={frameInventory:inventory,collections:cards};
  const file=path.resolve(value('--out')||`frame-repair-${Date.now()}.json`);
  fs.writeFileSync(file,EJSON.stringify(plan,null,2,{relaxed:false}),{flag:'wx',mode:0o600});
  console.log('DRY RUN — no database changes.');console.log(JSON.stringify(plan.summary,null,2));console.log('Plan and review report:',file);
  console.log('Cutoff:',new Date(plan.cutoff).toISOString(),'Transition window (seconds):',plan.transitionMs/1000);
  return;
 }
 if(!args.includes('--bot-stopped'))throw Error('Stop the bot and back up MongoDB, then pass --bot-stopped.');
 if(!db.client?.startSession)throw Error('database.js must expose db.client for transactions.');
 const file=path.resolve(applyFile||rollbackFile),plan=EJSON.parse(fs.readFileSync(file,'utf8'),{relaxed:true});
 if(plan.schema!==1||plan.migration!==MIGRATION||!plan.planId||plan.database!==db.databaseName)throw Error('Wrong repair plan/database.');
 if(!same(plan.catalog,frames.map(f=>({id:f.id,name:f.name,image:f.image}))))throw Error('Catalogue changed since the dry run.');
 const rebuilt=buildPlan(plan.snapshot.frameInventory,plan.snapshot.collections,frames,{cutoff:plan.cutoff,transitionMs:plan.transitionMs});
 if(!same(rebuilt.groups,plan.groups))throw Error('Plan operations do not match the saved evidence. Regenerate the dry run.');
 const rollback=!!rollbackFile;
 let committed=0,skipped=0;
 for(const group of plan.groups){
  const session=db.client.startSession();
  try{
   await session.withTransaction(async()=>{
    let groupSkipped=0;
    for(const op of group.operations){
     const collection=db.collection(op.collection),current=await collection.findOne({_id:op.before._id},{session});
     if(!current)throw Error(`Record missing: ${op.collection}/${op.before._id}`);
     if(!rollback&&current._frameRepairPinkV1?.planId===plan.planId){
      if(Number(current.frameId)!==op.to)throw Error('Repair marker exists but frame ID has changed.');groupSkipped++;continue;
     }
     if(rollback&&!current._frameRepairPinkV1){
      if(!same(current.frameId,op.before.frameId))throw Error('No marker and original ID no longer matches.');groupSkipped++;continue;
     }
     if(!rollback&&op.collection==='collections'){
      const links=await db.collection('frameInventory').find({used:true,cardCode:op.before.code},{session}).toArray();
      if(links.length!==1||String(links[0]._id)!==String(group.inventoryId))throw Error('Card/frame lineage changed since dry run.');
     }
     const update=rollback?{$set:{frameId:op.before.frameId},$unset:{_frameRepairPinkV1:''}}:{$set:{frameId:op.to,_frameRepairPinkV1:{migration:MIGRATION,planId:plan.planId,from:op.before.frameId,to:op.to,at:new Date()}}};
     const result=await collection.updateOne(filterFor(op,rollback,plan),update,{session});
     if(result.matchedCount!==1)throw Error(`Record changed since dry run: ${op.collection}/${op.before._id}. Stopped without changing this group.`);
    }
    // Counters are assigned after successful transaction, not during retries.
    group._lastSkipped=groupSkipped;
   });
   committed++;skipped+=group._lastSkipped||0;
   console.log(`${rollback?'Restored':'Processed'} group ${committed}/${plan.groups.length}`);
  }finally{await session.endSession();}
 }
 console.log(JSON.stringify({mode:rollback?'rollback':'apply',groupsProcessed:committed,alreadyProcessedDocuments:skipped,manualReviewRecords:plan.review.length},null,2));
 console.log('Keep the original plan. Rerunning the SAME plan is idempotent; do not edit the plan or rerun a blanket shift.');
}
main().then(()=>process.exit(0)).catch(error=>{console.error('REPAIR STOPPED:',error.message);console.error('Earlier groups may already be committed. Keep the bot stopped; review the error before resuming the same plan or rolling it back.');process.exit(1);});
