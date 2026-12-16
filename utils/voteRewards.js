"use strict";
const { randomInt } = require("node:crypto");
const game = require("../data/game");
const catalogue = require("./cardCatalogue");
const events = require("./events");
const emojis = require("../data/emojis");
const COOLDOWN = 12 * 60 * 60 * 1000;

async function uniqueCode(collection, session) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  for (let attempt = 0; attempt < 100; attempt++) {
    const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
    if (!await collection.findOne({ code }, { session })) return code;
  }
  throw new Error("Unable to allocate a vote reward card code.");
}
async function giveCard(db, userId, tier, session) {
  const pool = catalogue.getSeasonCards(game.currentSeason).filter(c => !c.event && c.tier === tier && c.tier !== "mythical");
  if (!pool.length) throw new Error(`No ordinary ${tier} cards configured for the active season.`);
  const card = pool[randomInt(pool.length)];
  const raw = await db.collection("serials").findOneAndUpdate(
    { cardId: Number(card.id), season: game.currentSeason }, { $inc: { serial: 1 } },
    { upsert: true, returnDocument: "after", session }
  );
  const serial = (raw && Object.prototype.hasOwnProperty.call(raw, "value") ? raw.value : raw)?.serial;
  if (!Number.isSafeInteger(serial) || serial < 1) throw new Error("Invalid vote reward serial.");
  const code = await uniqueCode(db.collection("collections"), session);
  await db.collection("collections").insertOne({ userId, cardId: Number(card.id), season: game.currentSeason,
    serial, code, tag: null, favorite: false }, { session });
  return { name: card.name, tier: card.tier, serial, code, season: game.currentSeason };
}

// Both /claimvote and the authenticated webhook use this transaction, so they
// cannot each award the same 12-hour claim or advance the streak twice.
async function claim(db, userId, now = Date.now()) {
  const session = db.client.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const cooldowns = db.collection("cooldowns");
      const previous = await cooldowns.findOne({ type: "vote", userId }, { session });
      const last = previous?.timestamp == null ? 0 : Number(new Date(previous.timestamp));
      if (last + COOLDOWN > now) {
        const error = new Error(`⏳ Your vote reward is ready <t:${Math.ceil((last + COOLDOWN) / 1000)}:R>.`);
        error.code = "COOLDOWN";
        throw error;
      }
      await cooldowns.updateOne({ type: "vote", userId, _id: previous?._id ?? `vote:${userId}` },
        { $set: { timestamp: now, expiresAt: now + COOLDOWN, notified: false } }, { upsert: true, session });
      const streakDoc = await db.collection("voteStreaks").findOne({ userId }, { session });
      const oldStreak = Number(streakDoc?.streak);
      const streak = Number.isSafeInteger(oldStreak) && oldStreak >= 0 && oldStreak < 30 ? oldStreak + 1 : 1;
      const extraChips = streak === 5 || streak === 15 ? 3 : 0;
      const cards = [];
      for (const tier of streak === 10 ? ["epic"] : streak === 20 ? ["epic", "epic", "epic"] : streak === 30 ? ["legendary"] : []) {
        cards.push(await giveCard(db, userId, tier, session));
      }
      const balance = await db.collection("balances").findOne({ userId }, { session });
      const chipsKey = balance?.ultronChips != null ? "ultronChips" : balance?.ultronchips != null ? "ultronchips" : "ultronChips";
      await db.collection("balances").updateOne({ userId }, { $inc: { coins: 700, [chipsKey]: 1 + extraChips } }, { upsert: true, session });
      const seasonal = events.rewardItems("vote", now);
      await events.grant(db, userId, seasonal, session);
      const nextStreak = streak === 30 ? 0 : streak;
      await db.collection("voteStreaks").updateOne({ userId }, { $set: { streak: nextStreak, updatedAt: now } }, { upsert: true, session });
      result = { coins: 700, chips: 1 + extraChips, extraChips, cards, seasonal, streak: nextStreak, milestone: streak, season: game.currentSeason };
    });
    return result;
  } finally { await session.endSession().catch(() => {}); }
}
function lines(reward) {
  return [
    `${emojis.currencies.coins} **+${reward.coins} Coins**`,
    `${emojis.currencies.ultronChips} **+${reward.chips} Ultron Chip${reward.chips === 1 ? "" : "s"}**`,
    ...events.rewardLines(reward.seasonal),
    `🔥 **Vote Streak:** ${reward.streak}/30`,
    ...(reward.extraChips ? [`🎁 **Milestone ${reward.milestone}:** +${reward.extraChips} bonus chips included above.`] : []),
    ...reward.cards.map(c => `${emojis.tiers[c.tier] || "🎴"} **Milestone ${reward.milestone}:** ${c.name} #${c.serial} • \`${c.code}\` • Season ${c.season}`)
  ];
}
module.exports = { claim, lines };
