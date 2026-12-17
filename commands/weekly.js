const gxEmojis = require("../data/emojis");
const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");
const connectDB = require("../database");
const COOLDOWN = 7 * 24 * 60 * 60 * 1000;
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
      const rewards = db.collection("cooldowns");
      const filter = { type: "weekly", userId };
      const previous = await rewards.findOne(filter, { session });
      const legacy = await db.collection("weekly").findOne({ userId }, { session });
      const lastClaim = Math.max(timestamp(previous?.timestamp), timestamp(legacy?.timestamp));
      const remaining = lastClaim + COOLDOWN - now;
      if (remaining > 0) {
        const error = new Error(`⏰ Your weekly reward is ready <t:${Math.ceil((lastClaim + COOLDOWN) / 1000)}:R>.`);
        error.code = "COOLDOWN";
        throw error;
      }
      // Timestamp and rewards commit together. Concurrent requests retry and see the cooldown.
      await rewards.updateOne({ ...filter, _id: previous?._id ?? `weekly:${userId}` }, { $set: { timestamp: now, expiresAt: now + COOLDOWN, notified: false } }, { upsert: true, session });
      await db.collection("balances").updateOne({ userId }, { $inc: { coins: 4000 } }, { upsert: true, session });
      if (winterActive) {
        await db.collection("inventory").updateOne({ userId }, { $inc: { "items.grootcane": 500 , "items.winter_pack": 1 } }, { upsert: true, session });
      }
      const balance = await db.collection("balances").findOne({ userId }, { session });
      const lines = [(gxEmojis.currencies.coins + " You received **4000 Coins!**")];
      if (winterActive) {
        lines.push((gxEmojis.currencies.grootcane + " You received **500 Grootcanes!**"));
        lines.push((gxEmojis.packs.winter + " You received **1 Winter Pack!**"));
      }
      result = { embeds: [new EmbedBuilder().setColor(winterActive ? 0x80dfff : 0xffd700)
        .setTitle("🎁 Weekly Reward Claimed!").setDescription(lines.join("\n"))
        .addFields({ name: "💰 New Balance", value: `${balance?.coins ?? 4000} Coins` })
        .setFooter({ text: "Come back next week for more!" }).setTimestamp()] };
    });
    committed = true;
    return await reply(result);
  } catch (error) {
    if (error.code === "COOLDOWN") return reply(error.message);
    console.error("[Weekly]", error);
    return reply(committed ? "✅ Your reward was saved, but its confirmation could not be sent." : "❌ Could not claim your reward. Please try again.").catch(() => {});
  } finally {
    if (session) await session.endSession().catch(() => {});
  }
}
module.exports = {
  name: "weekly", aliases: ["week"],
  data: new SlashCommandBuilder().setName("weekly").setDescription("Claim your weekly coins and seasonal winter rewards."),
  execute, executeSlash: execute
};
