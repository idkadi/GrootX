const { SlashCommandBuilder } = require('discord.js');
const connectDB = require('../database');
async function execute(message, args = []) {
 const slash=message.isChatInputCommand?.()===true,user=slash?message.user:message.author;
 const reply=content=>slash?message.editReply({content,allowedMentions:{parse:[]}}):message.reply({content,allowedMentions:{parse:[]}});
 try{
  if(slash&&!message.deferred&&!message.replied)await message.deferReply({ephemeral:true});
  const albumName=String(slash?message.options.getString('album')||'':args.slice(0,-1).join(' ')).trim();
  const clear=slash?message.options.getBoolean('clear')===true:args[0]?.toLowerCase()==='clear';
  const db=await connectDB(),settings=db.collection('profileSettings');
  if(clear){await settings.updateOne({_id:user.id},{$set:{userId:user.id},$unset:{showcase:''}},{upsert:true});return reply('✅ Profile showcase cleared.');}
  const page=slash?message.options.getInteger('page'):Number(args.at(-1));
  if(!albumName||!Number.isSafeInteger(page)||page<1)return reply('Use `/profilepage album:<album name or ID> page:<number>` or `profilepage <album name or ID> <page>`. Use `profilepage clear` to remove it.');
  const albums=await db.collection('albums').find({userId:user.id}).toArray();
  const matches=albums.filter(a=>String(a._id)===albumName||String(a.id)===albumName||String(a.name).toLowerCase()===albumName.toLowerCase());
  if(matches.length!==1)return reply('❌ Your album was not found or its name is ambiguous. Use its exact ID.');
  const album=matches[0],selected=album.pages?.[page-1];
  if(!selected||selected.layout==null)return reply('❌ That album page does not exist or has no layout.');
  await settings.updateOne({_id:user.id},{$set:{userId:user.id,showcase:{albumId:album._id,page},updatedAt:new Date()}},{upsert:true});
  return reply(`✅ Album page ${page} will appear on your profile’s Showcase page.`);
 }catch(e){console.error('[profilepage]',e);await reply('❌ Could not save your showcase.').catch(()=>{});}
}
module.exports={name:'profilepage',aliases:['setprofilepage'],data:new SlashCommandBuilder().setName('profilepage').setDescription('Choose an owned album page for your profile showcase.').addStringOption(o=>o.setName('album').setDescription('Your album name or ID')).addIntegerOption(o=>o.setName('page').setDescription('Page number').setMinValue(1)).addBooleanOption(o=>o.setName('clear').setDescription('Remove your showcase')),execute,executeSlash:execute,slashExecute:execute,slash:execute,run:execute};
