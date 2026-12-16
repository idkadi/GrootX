"use strict";
const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");
const Topgg = require("@top-gg/sdk");
const connectDB = require("../database");
const emojis = require("../data/emojis");
const events = require("../utils/events");
const COOLDOWN = 12 * 60 * 60 * 1000;
async function execute(source) {
  const slash = source.isChatInputCommand?.() === true;
  const userId = (slash ? source.user : source.author).id;
  if (slash && !source.deferred && !source.replied) await source.deferReply();
  const reply = value => {
    const payload = typeof value === "string" ? { content: value } : value;
    return slash ? source.editReply(payload) : source.reply(payload);
  };
  let session, committed = false;
  try {
    const api = new Topgg.Api(process.env.TOPGG_TOKEN);
    if (!await api.hasVoted(userId)) return reply("❌ You haven't voted yet. Use /vote first.");
    const db = await connectDB();
    session = db.client.startSession();
    let seasonal;
    await session.withTransaction(async () => {
      const now = Date.now();
      const cooldowns = db.collection("cooldowns");
      const previous = await cooldowns.findOne({ type: "vote", userId }, { session });
      const last = previous?.timestamp == null ? 0 : Number(new Date(previous.timestamp));
      if (last + COOLDOWN > now) {
        const error = new Error(`⏳ Your vote reward is ready <t:${Math.ceil((last + COOLDOWN) / 1000)}:R>.`);
        error.code = "COOLDOWN"; throw error;
      }
      await cooldowns.updateOne({ type: "vote", userId, _id: previous?._id ?? `vote:${userId}` },
        { $set: { timestamp: now, expiresAt: now + COOLDOWN, notified: false } }, { upsert: true, session });
      const balance = await db.collection("balances").findOne({ userId }, { session });
      const chips = balance?.ultronChips != null ? "ultronChips" : balance?.ultronchips != null ? "ultronchips" : "ultronChips";
      await db.collection("balances").updateOne({ userId }, { $inc: { coins: 700, [chips]: 1 } }, { upsert: true, session });
      seasonal = events.rewardItems("vote", now);
      await events.grant(db, userId, seasonal, session);
    });
    committed = true;
    const lines = [`${emojis.currencies.coins} **700 Coins**`, `${emojis.currencies.ultronChips} **1 Ultron Chip**`, ...events.rewardLines(seasonal)];
    return await reply({ embeds: [new EmbedBuilder().setColor(0x00ff99).setTitle("🗳️ Vote Reward Claimed")
      .setDescription("Thank you for voting for GrootX!\n\n" + lines.join("\n")).setTimestamp()] });
  } catch (error) {
    if (error.code === "COOLDOWN") return reply(error.message);
    console.error("[CLAIMVOTE]", error);
    return reply(committed ? "✅ Your vote reward was saved, but confirmation failed." : "❌ Failed to claim your vote reward. Try again later.").catch(()=>{});
  } finally { if (session) await session.endSession().catch(()=>{}); }
}
module.exports = { name: "claimvote", aliases: ["cv"],
  data: new SlashCommandBuilder().setName("claimvote").setDescription("Verify your vote and claim your rewards."),
  execute, executeSlash: execute };


module.exports = require("../utils/commandRuntime")(module.exports, { legacy: false });
