const { SlashCommandBuilder } = require("discord.js");
const connectDB = require("../database");
const emojis = require("../data/emojis");
const closed = ["processing", "completing", "completed", "cancelled", "expired"];
async function execute(source, args = []) {
  const slash = source.isChatInputCommand?.() === true;
  const userId = (slash ? source.user : source.author).id;
  if (slash && !source.deferred && !source.replied) await source.deferReply();
  const reply = value => {
    const payload = { content: value, allowedMentions: { parse: [], repliedUser: false } };
    return slash ? source.editReply(payload) : source.reply(payload);
  };
  try {
    const input = slash ? source.options.getString("item", true) : args.join(" ");
    if (!input.trim()) return reply("❌ Use: !removeitem <item>, for example !removeitem canes");
    const db = await connectDB();
    const trade = await db.collection("trades").findOne({ users: userId, status: { $nin: closed } });
    if (!trade || !Array.isArray(trade.users) || trade.users.length !== 2 || !trade.offers?.[userId]) return reply("❌ You are not in an editable active trade.");
    const items = trade.offers[userId].items || {};
    const item = emojis.resolveItem(input, Object.keys(items));
    if (!/^[a-z][a-z0-9_]{0,99}$/.test(item) || ["__proto__", "prototype", "constructor"].includes(item) || !Object.hasOwn(items, item)) return reply("❌ That item is not in your trade offer.");
    const result = await db.collection("trades").updateOne({ _id: trade._id, users: userId, status: { $nin: closed }, revision: trade.revision ?? { $exists: false } }, {
      $unset: { [`offers.${userId}.items.${item}`]: "" },
      $set: Object.fromEntries(trade.users.map(id => [`confirmed.${id}`, false])),
      $inc: { revision: 1 }
    });
    if (!result.modifiedCount) return reply("❌ Your trade changed. Check the offer and retry.");
    return reply(`✅ Removed ${emojis.itemEmoji(item)} **${emojis.itemName(item)}** from your offer. Both confirmations were reset.`);
  } catch (error) { console.error("[REMOVEITEM]", error); return reply("❌ Could not remove the item. Check the offer before retrying.").catch(()=>{}); }
}
module.exports = { name: "removeitem", aliases: ["ri"], data: new SlashCommandBuilder()
  .setName("removeitem").setDescription("Remove an inventory item from your trade offer.")
  .addStringOption(o => o.setName("item").setDescription("Item name or alias, for example canes").setRequired(true)),
  execute, executeSlash: execute, slashExecute: execute };
