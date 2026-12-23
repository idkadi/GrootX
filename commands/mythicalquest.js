const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const connectDB = require('../database');
const quest = require('../utils/mythicalQuest');
async function execute(source,args=[]) {
 const slash=source.isChatInputCommand?.()===true,user=slash?source.user:source.author;
 const reply=p=>slash?source.editReply(p):source.reply(p);
 try {
  if(slash&&!source.deferred&&!source.replied)await source.deferReply();
  const db=await connectDB();
  async function payload() {
   const [campaign,progress,claim]=await Promise.all([db.collection('mythicalQuestCampaigns').findOne({_id:quest.CAMPAIGN}),quest.getProgress(db,user.id),db.collection('mythicalQuestClaims').findOne({_id:JSON.stringify([quest.CAMPAIGN,user.id])})]);
   if(!campaign)return {content:'The quest has not launched yet. Restart the bot with the updated index.js.',embeds:[],components:[]};
   const active=Date.now()>=campaign.startedAt&&Date.now()<campaign.endsAt;
   const embed=new EmbedBuilder().setColor(0xd4af37).setTitle('🏆 Mythical Quest').setDescription(
    Object.entries(quest.TARGETS).map(([key,target])=>`${progress[key]>=target?'✅':'⬜'} **${quest.LABELS[key]}** — ${Math.min(progress[key],target)}/${target}`).join('\n')+
    `\n\n**Reward:** 1 random Mythical card\n**Deadline:** <t:${Math.floor(campaign.endsAt/1000)}:F> (<t:${Math.floor(campaign.endsAt/1000)}:R>)\n`+
    (claim?`**Reward already claimed.** Mythical #${claim.serial} • \`${claim.code}\``:active?'Progress counts automatically from launch.':'**Quest ended.**')
   ).setFooter({text:'Referrals: debut completed, unique player, account older than 15 days. One reward per user.'});
   return {content:null,embeds:[embed],components:[new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('mq_refresh').setLabel('Refresh').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('mq_claim').setLabel(claim?'Claimed':'Claim Mythical').setStyle(ButtonStyle.Success).setDisabled(!active||!!claim||!quest.complete(progress)||user.bot||!quest.oldEnough(user.id))
   )],allowedMentions:{parse:[]}};
  }
  if((slash?source.options.getBoolean('claim'):args[0]?.toLowerCase()==='claim')) {
   const reward=await quest.claimReward(db,user,source);
   return reply({content:`🎉 You received **${reward.card.name}** — Mythical #${reward.owned.serial} • \`${reward.owned.code}\``,allowedMentions:{parse:[]}});
  }
  let sent=await reply(await payload());if(!sent?.createMessageComponentCollector&&slash)sent=await source.fetchReply();
  const collector=sent.createMessageComponentCollector({time:180000,filter:i=>['mq_refresh','mq_claim'].includes(i.customId)});let busy=false;
  collector.on('collect',async i=>{
   if(i.user.id!==user.id)return i.reply({content:'Open your own Mythical Quest menu.',ephemeral:true}).catch(()=>{});
   try{await i.deferUpdate();}catch{return;}if(busy||collector.ended)return;busy=true;
   try{
    if(i.customId==='mq_claim'){
     const reward=await quest.claimReward(db,i.user,i);
     await i.followUp({content:`🎉 You received **${reward.card.name}** — Mythical #${reward.owned.serial} • \`${reward.owned.code}\``,allowedMentions:{parse:[]}});
    }
    await sent.edit(await payload());
   }catch(e){console.error('[mythicalquest]',e);await i.followUp({content:`❌ ${quest.publicMessage(e)}`,ephemeral:true}).catch(()=>{});}finally{busy=false;}
  });
  collector.on('end',()=>sent.edit({components:[]}).catch(()=>{}));
 }catch(e){console.error('[mythicalquest]',e);await reply({content:`❌ ${quest.publicMessage(e)}`,allowedMentions:{parse:[]}}).catch(()=>{});}
}
module.exports={name:'mythicalquest',aliases:['mq'],data:new SlashCommandBuilder().setName('mythicalquest').setDescription('View the 15-day Mythical quest or claim your reward.').addBooleanOption(o=>o.setName('claim').setDescription('Claim your completed quest reward')),execute,executeSlash:execute,slashExecute:execute,slash:execute,run:execute};
