"use strict";
const { EmbedBuilder } = require("discord.js");
const connectDB = require("../database");
const events = require("../utils/events");
module.exports = {
  name: "giveitem",
  async execute(message, args = []) {
    if (message.author.id !== "859803575995727872") return message.reply("❌ You cannot use this command.");
    const user = message.mentions.users.first();
    const item = args[1]?.toLowerCase();
    const amount = Number(args[2]);
    if (!user || !item || !/^[a-z][a-z0-9_]*$/.test(item) || !Number.isSafeInteger(amount) || amount <= 0) {
      return message.reply("❌ Use: !giveitem @user item_name positive_whole_amount");
    }
    const db = await connectDB();
    await db.collection("inventory").updateOne({ userId: user.id }, { $inc: { [`items.${item}`]: amount } }, { upsert: true });
    return message.reply({ embeds: [new EmbedBuilder().setColor(0x8b5cf6).setTitle("🎁 Item Added")
      .setDescription(`Added **${events.itemInfo(item)?.name || item} ×${amount}** to ${user.username}'s inventory.`).setTimestamp()] });
  }
};


module.exports = require("../utils/commandRuntime")(module.exports, { legacy: true });
