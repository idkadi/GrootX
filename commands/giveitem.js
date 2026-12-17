const { EmbedBuilder } = require("discord.js");
const connectDB = require("../database");
const emojis = require("../data/emojis");
module.exports = { name: "giveitem", async execute(message, args = []) {
  if (message.author.id !== "859803575995727872") return message.reply("❌ You cannot use this command.");
  const user = message.mentions.users.first();
  const amount = Number(args.at(-1));
  const item = emojis.resolveItem(args.slice(1, -1).join(" "));
  if (!user || !/^[a-z][a-z0-9_]{0,99}$/.test(item) || ["__proto__", "prototype", "constructor"].includes(item) || !Number.isSafeInteger(amount) || amount <= 0) return message.reply("❌ Use: !giveitem @user <item> <positive whole amount>");
  const db = await connectDB();
  await db.collection("inventory").updateOne({ userId: user.id }, { $inc: { [`items.${item}`]: amount } }, { upsert: true });
  return message.reply({ embeds: [new EmbedBuilder().setColor(0x8b5cf6).setTitle("🎁 Item Added")
    .setDescription(`Added ${emojis.itemEmoji(item)} **${emojis.itemName(item)} ×${amount}** to ${user.username}'s inventory.`).setTimestamp()] });
} };
