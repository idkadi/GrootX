const { abilityField } = require("../utils/abilityDetails");
const { AttachmentBuilder, EmbedBuilder, SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const connectDB = require('../database');
const renderCard = require('../utils/renderCard');
const { resolveEntry } = require('../utils/battleCatalogue');
const { getBasePower, getSerialBoost } = require('../utils/battlePower');
const { recordedHistory } = require('../utils/cardHistory');
const emojis = require('../data/emojis');
const safe = value => String(value ?? 'Unknown').replace(/[`*_~|\\]/g, '').slice(0,150);
const person = value => value?.id ? `<@${value.id}>${value.name ? ` (${safe(value.name).slice(0,40)})` : ''}` : safe(value?.name || 'Unknown — legacy card');
const time = value => { const n = new Date(value).getTime(); return value && Number.isFinite(n) ? `<t:${Math.floor(n/1000)}:f>` : 'Unknown'; };
async function execute(message, args = []) {
 const slash = message.isChatInputCommand?.() === true, user = slash ? message.user : message.author;
 const reply = payload => { if(typeof payload==='string')payload={content:payload}; payload.allowedMentions={parse:[],repliedUser:false}; return slash ? message.editReply(payload) : message.reply(payload); };
 try {
  if(slash&&!message.deferred&&!message.replied)await message.deferReply();
  const db=await connectDB(), collection=db.collection('collections');
  const code=String(slash?message.options.getString('code')||'':args[0]||'').trim().toLowerCase();
  let owned=await collection.findOne(code?{code}:{userId:user.id},code?{}:{sort:{_id:-1}});
  if(!owned)return reply('❌ Card not found.');
  const record=resolveEntry(owned);
  if(!record)return reply('❌ Card catalogue entry is missing or ambiguous.');
  const card={...record.card,season:record.season,event:record.event}, serial=owned.serial??owned.serialNumber??'?';
  const image=new AttachmentBuilder(await renderCard(card,serial,{...owned,season:record.season,event:record.event}),{name:'view-card.png'});
  let stats=false,page=0,busy=false;
  const buttons=() => [new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId('view_toggle').setLabel(stats?'Card':'Stats').setStyle(ButtonStyle.Primary),
   ...(stats?[new ButtonBuilder().setCustomId('view_prev').setLabel('Previous').setStyle(ButtonStyle.Secondary).setDisabled(page===0),new ButtonBuilder().setCustomId('view_next').setLabel('Next').setStyle(ButtonStyle.Secondary).setDisabled((page+1)*5>=recordedHistory(owned).length)]:[])
  )];
  function payload(){
   const embed=new EmbedBuilder().setColor(emojis.tierColors[String(card.tier).toLowerCase()]??0x00aeff).setTitle(safe(card.name));
   if(!stats){
    embed.setDescription(`**Series:** ${safe(card.appearance||card.show)}\n**Serial:** #${serial}`).setImage('attachment://view-card.png');
   }else{
    const tier=String(card.tier).toLowerCase(), energy=['legendary','special','mythical'].includes(tier)?3:tier==='epic'?2:1;
    embed.setTitle(`${safe(card.name)} • Stats`).addFields(
     {name:'Battle',value:`Power: **${getBasePower(card)}** • Energy: **${energy}** • Serial bonus: **+${getSerialBoost(serial,tier)}**`},
     abilityField(card),
     {name:'Origin',value:`Dropped by: ${person(owned.droppedBy)}\nClaimed by: ${person(owned.claimedBy)}\nServer: ${safe(owned.server?.name || 'Unknown — legacy card')}${owned.server?.id ? ` (${owned.server.id})` : ''}\nObtained through: ${safe(owned.obtainedThrough || owned.source || 'Unknown')}\nObtained at: ${time(owned.obtainedAt)}`},
     {name:owned.ownershipHistoryComplete?'Ownership history':'Recorded ownership history • earlier owners unknown',value:recordedHistory(owned).slice(page*5,page*5+5).map((entry,i)=>`${page*5+i+1}. ${person(entry.owner)}\n${safe(entry.method)} • ${time(entry.receivedAt)}`).join('\n\n').slice(0,1024)||'No history'}
    ).setFooter({text:`History page ${page+1}/${Math.max(1,Math.ceil(recordedHistory(owned).length/5))}`});
   }
   // Remove the image on Stats and reattach the cached render on Card.
   return {embeds:[embed],attachments:[],files:stats?[]:[image],components:buttons(),allowedMentions:{parse:[]}};
  }
  let sent=await reply({...payload(),files:[image]});if(!sent?.createMessageComponentCollector&&slash)sent=await message.fetchReply();
  const collector=sent.createMessageComponentCollector({time:180000,filter:i=>i.customId.startsWith('view_')});
  collector.on('collect',async i=>{
   if(i.user.id!==user.id)return i.reply({content:'Open your own card viewer.',ephemeral:true});
   try { await i.deferUpdate(); } catch { return; }
   if(busy||collector.ended)return;busy=true;
   try{
    owned=await collection.findOne({_id:owned._id});if(!owned){collector.stop();return sent.edit({content:'This card is no longer available.',embeds:[],components:[],attachments:[]});}
    if(resolveEntry(owned)?.key!==record.key || (owned.serial??owned.serialNumber??'?')!==serial){collector.stop();return sent.edit({content:'This card changed. Open view again to refresh it.',embeds:[],components:[],attachments:[]});}
    if(i.customId==='view_toggle'){stats=!stats;page=0;}else page=Math.max(0,Math.min(Math.ceil(recordedHistory(owned).length/5)-1,page+(i.customId==='view_next'?1:-1)));
    await sent.edit(payload());
   }catch(e){console.error('[view]',e);await i.followUp({content:'Could not refresh this card.',ephemeral:true}).catch(()=>{});}finally{busy=false;}
  });
  collector.on('end',()=>sent.edit({components:[]}).catch(()=>{}));
 }catch(e){console.error('[view]',e);await reply('❌ Could not load this card.').catch(()=>{});}
}
module.exports={name:'view',aliases:['v'],data:new SlashCommandBuilder().setName('view').setDescription('View a card and its stats/history.').addStringOption(o=>o.setName('code').setDescription('Card code; omit for your latest card')),execute,executeSlash:execute,slashExecute:execute,slash:execute,run:execute};
