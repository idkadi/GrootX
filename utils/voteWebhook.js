"use strict";
const { timingSafeEqual } = require("node:crypto");
const voteRewards = require("./voteRewards");
function validAuthorization(header, secret) {
  if (!secret || typeof header !== "string") return false;
  const actual = Buffer.from(header), expected = Buffer.from(secret);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
module.exports = function createVoteHandler({ client, connectDB, classify, queueWelcome }) {
  return async function handleVote(req, res) {
    const secret = process.env.TOPGG_WEBHOOK_AUTH;
    if (!secret) return res.status(503).send("Vote webhook authentication is not configured");
    if (!validAuthorization(req.headers?.authorization, secret)) return res.status(401).send("Unauthorized");
    const vote = req.body;
    if (!vote || typeof vote !== "object") return res.status(400).send("Invalid vote payload");
    if (vote.type === "webhook.test") return res.status(200).send("OK");
    const raw = vote.user || vote.userId || vote.discord_id || vote.discordId || vote.data?.user?.platform_id || vote.data?.user?.id;
    const userId = String(raw || "");
    if (!/^\d{17,20}$/.test(userId)) return res.status(400).send("Missing or invalid user id");
    let committed = false;
    try {
      const db = await connectDB();
      await classify(db, userId);
      const reward = await voteRewards.claim(db, userId);
      committed = true;
      queueWelcome(userId);
      try {
        const user = await client.users.fetch(userId);
        await user.send("🗳️ Thanks for voting for **GrootX**!\n\n" + voteRewards.lines(reward).join("\n"));
      } catch { /* Closed DMs never roll back a committed reward. */ }
      console.log(`[VOTE] Reward saved; streak ${reward.streak}/30.`);
      return res.status(200).send("OK");
    } catch (error) {
      if (error.code === "COOLDOWN") return res.status(200).send("Duplicate");
      console.error("[VOTE] Webhook processing failed:", error.code || error.name);
      return res.status(committed ? 200 : 500).send(committed ? "OK" : "Vote reward failed; retry later");
    }
  };
};
