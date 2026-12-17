const gxEmojis = require("../data/emojis");
const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");
const connectDB = require("../database");
const COOLDOWN = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-12-01T00:00:00+05:30");
const END = Date.parse("2027-01-01T00:00:00+05:30");
const timestamp = value => value == null ? 0 : Number(new Date(value));

async function execute(message) {
  const slash = typeof message.isChatInputCommand === "function" && message.isChatInputCommand();
  const userId = (slash ? message.user : message.author).id;
  if (slash && !message.deferred && !message.replied) await message.deferReply();
  const reply = payload => {
    if (typeof payload === "string") payload = { content: payload };
    return slash ? message.editReply(payload) : message.reply(payload);
  };
  let session;
  let committed = false;
  let result;
  try {
    const db = await connectDB();
    session = db.client.startSession();
    await session.withTransaction(async () => {
      const now = Date.now();
      const winterActive = now >= START && now < END;
      const rewards = db.collection("daily");
      const filter = { userId };
      const previous = await rewards.findOne(filter, { session });
      
      const lastClaim = timestamp(previous?.timestamp);
      const remaining = lastClaim + COOLDOWN - now;
      if (remaining > 0) {
        const error = new Error(`⏰ Your daily reward is ready <t:${Math.ceil((lastClaim + COOLDOWN) / 1000)}:R>.`);
        error.code = "COOLDOWN";
        throw error;
      }
      // Timestamp and rewards commit together. Concurrent requests retry and see the cooldown.
      await rewards.updateOne({ ...filter, _id: previous?._id ?? `daily:${userId}` }, { $set: { timestamp: now, expiresAt: now + COOLDOWN, notified: false } }, { upsert: true, session });
      await db.collection("balances").updateOne({ userId }, { $inc: { coins: 500 } }, { upsert: true, session });
      if (winterActive) {
        await db.collection("inventory").updateOne({ userId }, { $inc: { "items.grootcane": 250  } }, { upsert: true, session });
      }
      const balance = await db.collection("balances").findOne({ userId }, { session });
      const lines = [(gxEmojis.currencies.coins + " You received **500 Coins!**")];
      if (winterActive) {
        lines.push((gxEmojis.currencies.grootcane + " You received **250 Grootcanes!**"));
        
      }
      result = { embeds: [new EmbedBuilder().setColor(winterActive ? 0x80dfff : 0xffd700)
        .setTitle("🎁 Daily Reward Claimed!").setDescription(lines.join("\n"))
        .addFields({ name: "💰 New Balance", value: `${balance?.coins ?? 500} Coins` })
        .setFooter({ text: "Come back tomorrow for more!" }).setTimestamp()] };
    });
    committed = true;
    return await reply(result);
  } catch (error) {
    if (error.code === "COOLDOWN") return reply(error.message);
    console.error("[Daily]", error);
    return reply(committed ? "✅ Your reward was saved, but its confirmation could not be sent." : "❌ Could not claim your reward. Please try again.").catch(() => {});
  } finally {
    if (session) await session.endSession().catch(() => {});
  }
}
module.exports = {
  name: "daily", aliases: ["dai"],
  data: new SlashCommandBuilder().setName("daily").setDescription("Claim your daily coins and seasonal winter rewards."),
  execute, executeSlash: execute
};
