"use strict";
const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");
const Topgg = require("@top-gg/sdk");
const connectDB = require("../database");
const voteRewards = require("../utils/voteRewards");
async function execute(source) {
  const slash = source.isChatInputCommand?.() === true;
  const userId = (slash ? source.user : source.author).id;
  if (slash && !source.deferred && !source.replied) await source.deferReply();
  const reply = value => {
    const payload = typeof value === "string" ? { content: value } : value;
    return slash ? source.editReply(payload) : source.reply(payload);
  };
  let committed = false;
  try {
    if (!process.env.TOPGG_TOKEN) return reply("❌ Vote verification is not configured yet.");
    const api = new Topgg.Api(process.env.TOPGG_TOKEN);
    if (!await api.hasVoted(userId)) return reply("❌ You haven't voted yet. Use /vote first.");
    const reward = await voteRewards.claim(await connectDB(), userId);
    committed = true;
    return await reply({ embeds: [new EmbedBuilder().setColor(0x00ff99).setTitle("🗳️ Vote Reward Claimed")
      .setDescription("Thank you for voting for GrootX!\n\n" + voteRewards.lines(reward).join("\n")).setTimestamp()] });
  } catch (error) {
    if (error.code === "COOLDOWN") return reply(error.message);
    console.error("[CLAIMVOTE]", error);
    return reply(committed ? "✅ Your vote reward was saved, but confirmation failed." : "❌ Failed to claim your vote reward. Try again later.").catch(()=>{});
  }
}
module.exports = { name: "claimvote", aliases: ["cv"],
  data: new SlashCommandBuilder().setName("claimvote").setDescription("Verify your vote and claim your rewards."),
  execute, executeSlash: execute };
module.exports = require("../utils/commandRuntime")(module.exports, { legacy: false });
