const { recordQuestSafe } = require("../utils/mythicalQuest");
const { newCardHistory } = require("../utils/cardHistory");
const gxEmojis = require("../data/emojis");
const cards = require("../data/season1");

const SEASON = 1;
const activeDroppers = new Set();
const activeClaimers = globalThis[Symbol.for("grootx.claimLocks")] ??= new Set();
const WINTER_EVENT = "winter2026";
const GROOTCANE_EMOJI = gxEmojis.currencies.grootcane;

const WINTER_START = Date.parse("2026-12-01T00:00:00+05:30");
const WINTER_END = Date.parse("2027-01-01T00:00:00+05:30");

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SlashCommandBuilder
} = require("discord.js");

const createDropImage = require("../utils/createDropImage");
const connectDB = require("../database");

function isWinterCard(card) {
  return card.event === WINTER_EVENT;
}

function isWinterActive(now = Date.now()) {
  return now >= WINTER_START && now < WINTER_END;
}

function rollGrootcaneReward(random = Math.random, now = Date.now()) {
  if (!isWinterActive(now) || random() >= 0.10) return 0;
  return 30 + Math.floor(random() * 70);
}

function getTierEmoji(tier) { return require("../data/emojis").tiers[String(tier || "").toLowerCase()] || "🎴"; }

function getCardEmoji(card) {
  return isWinterCard(card) ? "❄️" : getTierEmoji(card.tier);
}

function getRandomTier(now = Date.now()) {
  const chance = Math.random() * 100;

  const winterAvailable =
    isWinterActive(now) && cards.some(isWinterCard);

  // During Winter: Common 59.5%, Uncommon 27.5%, Rare 10%,
  // Epic 2.2%, Legendary 0.3%, Winter 0.5%. Outside Winter: Common 60%.
  const common = winterAvailable ? 59.5 : 60;

  if (chance < common) return "common";
  if (chance < common + 27.5) return "uncommon";
  if (chance < common + 37.5) return "rare";
  if (chance < common + 39.7) return "epic";
  if (chance < common + 40) return "legendary";

  return "winter";
}

async function generateUniqueCode(collectionsCol) {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";

  while (true) {
    let code = "";

    for (let i = 0; i < 6; i++) {
      code += chars.charAt(
        Math.floor(Math.random() * chars.length)
      );
    }

    const exists = await collectionsCol.findOne({ code });

    if (!exists) return code;
  }
}

async function getRecentDrops(recentDropsCol) {
  const docs = await recentDropsCol
    .find({ season: SEASON })
    .sort({ createdAt: 1 })
    .toArray();

  return docs.map(doc => Number(doc.cardId));
}

async function saveRecentDrops(recentDropsCol, recentDrops) {
  await recentDropsCol.deleteMany({ season: SEASON });

  if (recentDrops.length > 0) {
    await recentDropsCol.insertMany(
      recentDrops.map((cardId, index) => ({
        cardId: Number(cardId),
        season: SEASON,
        createdAt: Date.now() + index
      }))
    );
  }
}

function getSeriesName(card) {
  return String(card.show || card.appearance || "").trim();
}

function pickWithoutRecent(
  rarity,
  dropCards,
  usedShows,
  recentDrops,
  now = Date.now()
) {
  const isSameCard = (a, b) => Number(a.id) === Number(b.id);

  // Event cards never enter ordinary tier pools.
  const regularCards = cards.filter(card => !card.event && !["special", "mythical"].includes(String(card.tier).toLowerCase()));

  const pool = rarity === "winter"
    ? (
        isWinterActive(now)
          ? cards.filter(card => isWinterCard(card) && String(card.tier).toLowerCase() !== "mythical")
          : []
      )
    : regularCards.filter(
        card =>
          String(card.tier || "").toLowerCase() === rarity
      );

  const notInDrop = card =>
    !dropCards.some(dropped => isSameCard(dropped, card));

  const notRecent = card =>
    !recentDrops.includes(Number(card.id));

  let rarityCards = pool.filter(
    card =>
      notRecent(card) &&
      notInDrop(card) &&
      !usedShows.includes(getSeriesName(card))
  );

  if (!rarityCards.length) {
    rarityCards = pool.filter(
      card => notRecent(card) && notInDrop(card)
    );
  }

  if (!rarityCards.length) {
    rarityCards = pool.filter(notInDrop);
  }

  if (!rarityCards.length) {
    rarityCards = regularCards.filter(notInDrop);
  }

  const randomCard =
    rarityCards[Math.floor(Math.random() * rarityCards.length)];

  if (!randomCard) return null;

  recentDrops.push(Number(randomCard.id));

  while (recentDrops.length > 15) {
    recentDrops.shift();
  }

  return randomCard;
}

async function assignDropSerials(serialsCol, dropCards) {
  const serialMap = {};

  for (const card of dropCards) {
    const result = await serialsCol.findOneAndUpdate(
      { cardId: Number(card.id), season: SEASON },
      { $inc: { serial: 1 } },
      { upsert: true, returnDocument: "after" }
    );
    const serialDoc = result && Object.prototype.hasOwnProperty.call(result, "value") ? result.value : result;

    if (!serialDoc) {
      throw new Error(
        `Failed to create serial for S1 card ${card.id}`
      );
    }

    serialMap[card.id] = serialDoc.serial;
  }

  return serialMap;
}

async function getWishlistData(db, dropCards) {
  const wishCol = db.collection("wishlists");
  const droppedIds = dropCards.map(card => Number(card.id));

  const wishUsers = await wishCol
    .find({
      cards: {
        $elemMatch: {
          cardId: { $in: droppedIds },
          season: SEASON
        }
      }
    })
    .toArray();

  const counts = {};
  const pingUsers = new Set();

  for (const card of dropCards) {
    counts[card.id] = 0;
  }

  for (const wish of wishUsers) {
    const wishedKeys = new Set(
      (wish.cards || [])
        .filter(
          entry =>
            entry &&
            typeof entry === "object" &&
            !Array.isArray(entry)
        )
        .map(entry => {
          const cardId = Number(entry.cardId ?? entry.id);
          const season = Number(entry.season ?? 0);

          return `${season}:${cardId}`;
        })
    );

    let matched = false;

    for (const droppedId of droppedIds) {
      const key = `${SEASON}:${Number(droppedId)}`;

      if (wishedKeys.has(key)) {
        counts[droppedId] = (counts[droppedId] || 0) + 1;
        matched = true;
      }
    }

    if (matched) {
      pingUsers.add(wish.userId);
    }
  }

  const pingText = pingUsers.size > 0
    ? `\n\n💫 Wishlist alert: ${
        Array.from(pingUsers)
          .map(id => `<@${id}>`)
          .join(" ")
      }`
    : "";

  return { counts, pingText };
}

module.exports = {
  name: "drop",
  aliases: ["d"],

  data: new SlashCommandBuilder()
    .setName("drop")
    .setDescription("Drop cards for everyone to claim.")
    .setDMPermission(false),

  async executeSlash(interaction) {
    return module.exports.execute(interaction);
  },

  async execute(message) {
    const userId = (message.author || message.user).id;
    if (activeDroppers.has(userId)) {
      return message.reply({ content: "❌ Your drop is already being prepared.", ...(message.user ? { ephemeral: true } : {}) });
    }
    activeDroppers.add(userId);
    try {
      return await module.exports.executeUnlocked(message);
    } finally {
      activeDroppers.delete(userId);
    }
  },

  async executeUnlocked(message) {
    // Acknowledge slash commands before database work and rendering.
    if (
      typeof message.isChatInputCommand === "function" &&
      message.isChatInputCommand()
    ) {
      const interaction = message;

      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferReply();
      }

      message = {
        author: interaction.user,
        guild: interaction.guild,
        guildId: interaction.guildId,
        channel: interaction.channel,
        client: interaction.client,

        reply: async payload => {
          await interaction.editReply(
            typeof payload === "string"
              ? { content: payload }
              : payload
          );

          return interaction.fetchReply();
        }
      };
    }

    console.log("[DROP] ✅ Drop command reached");

    try {
      const db = await connectDB();

      const collectionsCol = db.collection("collections");
      const serialsCol = db.collection("serials");
      const cooldownsCol = db.collection("cooldowns");
      const recentDropsCol = db.collection("recentDrops");
      const inventoryCol = db.collection("inventory");
      const stoneEffectsCol = db.collection("stoneeffects");

      const userId = message.author.id;
      const now = Date.now();

      const stoneEffect = await stoneEffectsCol.findOne({
        userId
      });

      const dropCooldown = await cooldownsCol.findOne({
        type: "drop",
        userId
      });

      let cooldownTime = 12 * 60 * 1000;

      if (
        stoneEffect?.timeUntil &&
        stoneEffect.timeUntil > now
      ) {
        cooldownTime /= 2;
      }

      let usedExtraDrop = false;

      if (
        dropCooldown &&
        now < (dropCooldown.expiresAt ?? (Number(new Date(dropCooldown.timestamp)) + cooldownTime))
      ) {
        const inventoryDoc = await inventoryCol.findOne({
          userId
        });

        const extraDrops =
          inventoryDoc?.items?.extra_drop || 0;

        if (extraDrops <= 0) {
          const remaining =
            (dropCooldown.expiresAt ?? (Number(new Date(dropCooldown.timestamp)) + cooldownTime)) - now;

          const minutes = Math.floor(remaining / 60000);
          const seconds = Math.floor(
            (remaining % 60000) / 1000
          );

          return message.reply(
            `❌ You can drop again in ${minutes}m ${seconds}s.`
          );
        }

        const spentExtraDrop = await inventoryCol.updateOne(
          { userId, "items.extra_drop": { $gt: 0 } },
          { $inc: { "items.extra_drop": -1 } }
        );

        if (!spentExtraDrop.modifiedCount) {
          return message.reply("❌ No extra drops remaining. Please wait for your cooldown.");
        }
        usedExtraDrop = true;
      }

      if (!usedExtraDrop) await cooldownsCol.updateOne(
        { type: "drop", userId },
        {
          $set: {
            timestamp: now,
            expiresAt: now + cooldownTime,
            notified: false
          }
        },
        { upsert: true }
      );

      let cardsToDrop = 3;
      let mindStoneUsed = false;

      if ((stoneEffect?.mindDropsRemaining || 0) > 0) {
        cardsToDrop = 4;
        mindStoneUsed = true;

        await stoneEffectsCol.updateOne(
          { userId },
          { $inc: { mindDropsRemaining: -1 } }
        );
      }

      const recentDrops = await getRecentDrops(recentDropsCol);
      const dropCards = [];
      const usedShows = [];

      const claimedUsers = new Set();
      const claimedCards = Array(cardsToDrop).fill(false);

      const attemptedBy = Array(cardsToDrop)
        .fill(null)
        .map(() => new Set());

      while (dropCards.length < cardsToDrop) {
        const rarity = getRandomTier(now);

        const randomCard = pickWithoutRecent(
          rarity,
          dropCards,
          usedShows,
          recentDrops,
          now
        );

        if (!randomCard) continue;

        dropCards.push(randomCard);

        const seriesName = getSeriesName(randomCard);

        if (seriesName) {
          usedShows.push(seriesName);
        }
      }

      await saveRecentDrops(recentDropsCol, recentDrops);

      const dropSerials = await assignDropSerials(
        serialsCol,
        dropCards
      );

      const wishlistData = await getWishlistData(
        db,
        dropCards
      );

      // Preserve event metadata for the Winter frame.
      const renderedCards = dropCards.map(card => ({
        ...card,
        season: SEASON,
        serial: dropSerials[card.id]
      }));

      console.log(
        "[DROP] Rendering cards:",
        renderedCards.map(card => ({
          id: card.id,
          name: card.name,
          image: (card.rawImage || card.image),
          tier: card.tier,
          season: card.season
        }))
      );

      let dropImage;

      try {
        dropImage = await createDropImage(renderedCards);
        console.log("[DROP] ✅ Drop image rendered");
      } catch (error) {
        console.error(
          "[DROP] ❌ createDropImage failed:",
          error
        );

        throw error;
      }

      const powerActive =
        stoneEffect?.powerUntil &&
        stoneEffect.powerUntil > now;

      const timeActive =
        stoneEffect?.timeUntil &&
        stoneEffect.timeUntil > now;

      const effectText =
        (
          usedExtraDrop
            ? "🌌 **Extra Drop Used!**\n"
            : ""
        ) +
        (
          mindStoneUsed
            ? "🧠 **Mind Stone Active! (4 Cards)**\n"
            : ""
        ) +
        (
          powerActive
            ? "💪 **Power Stone Active!**\n"
            : ""
        ) +
        (
          timeActive
            ? "⏳ **Time Stone Active!**\n"
            : ""
        );

      const dropText =
        (
          dropCards.some(isWinterCard)
            ? "❄️ **Special Winter Drop!**\n"
            : "🎴 **A New Drop Has Appeared!**\n"
        ) +
        "\u200B\n" +
        effectText +
        "\n" +
        dropCards
          .map(
            (card, index) =>
              `**${index + 1}.** ` +
              `${getCardEmoji(card)} ` +
              `**${card.name}** ` +
              `#${dropSerials[card.id]}`
          )
          .join("\n") +
        wishlistData.pingText;

      const row = new ActionRowBuilder();

      for (let i = 0; i < cardsToDrop; i++) {
        const card = dropCards[i];
        const wishCount = wishlistData.counts[card.id] || 0;

        row.addComponents(
          new ButtonBuilder()
            .setCustomId(`claim_${i}`)
            .setLabel(`💖 ${wishCount}`)
            .setStyle(ButtonStyle.Primary)
        );
      }

      const dropMessage = await message.reply({
        content: dropText,
        files: [
          {
            attachment: dropImage,
            name: "drop.png"
          }
        ],
        components: [row]
      });

      await recordQuestSafe(db, message.author.id, "drops", dropMessage.id);

      console.log("[DROP] ✅ Drop sent");

      const dropStartedAt = Date.now();

      const collector =
        dropMessage.createMessageComponentCollector({
          time: 60000
        });

      collector.on("collect", async interaction => {
        let claimLock = false;
        let reservedIndex = null;
        let cardSaved = false;
        try {
          const claimerId = interaction.user.id;
          const claimNow = Date.now();

          const index = parseInt(
            interaction.customId.split("_")[1]
          );

          if (
            Number.isNaN(index) ||
            !dropCards[index]
          ) {
            return interaction.reply({
              content: "❌ Invalid card.",
              ephemeral: true
            });
          }

          await interaction.deferUpdate();

          attemptedBy[index].add(claimerId);

          if (claimedUsers.has(claimerId)) {
            return interaction.followUp({
              content:
                "❌ You already claimed a card from this drop.",
              ephemeral: true
            });
          }

          if (claimedCards[index]) {
            return interaction.followUp({
              content: "❌ This card was already claimed.",
              ephemeral: true
            });
          }


          if (activeClaimers.has(claimerId) || claimedCards[index]) {
            return interaction.followUp({ content: "❌ A claim is already being processed. Try again.", ephemeral: true });
          }
          activeClaimers.add(claimerId);
          claimLock = true;
          claimedCards[index] = true;
          reservedIndex = index;

          const claimerEffect =
            await stoneEffectsCol.findOne({
              userId: claimerId
            });

          const dropperPowerActive =
            stoneEffect?.powerUntil &&
            stoneEffect.powerUntil > claimNow;

          const claimerPowerActive =
            claimerEffect?.powerUntil &&
            claimerEffect.powerUntil > claimNow;

          const priorityTime =
            dropperPowerActive ? 6 * 1000 : 5 * 1000;

          if (
            claimNow - dropStartedAt < priorityTime &&
            claimerId !== userId &&
            !claimerPowerActive
          ) {
            return;
          }

          const pickupCooldown =
            await cooldownsCol.findOne({
              type: "pickup",
              userId: claimerId
            });

          let pickupTime = 4 * 60 * 1000;

          if (
            claimerEffect?.timeUntil &&
            claimerEffect.timeUntil > claimNow
          ) {
            pickupTime /= 2;
          }

          let usedExtraGrab = false;

          if (
            pickupCooldown &&
            claimNow < (pickupCooldown.expiresAt ?? (Number(new Date(pickupCooldown.timestamp)) + pickupTime))
          ) {
            const inventoryDoc =
              await inventoryCol.findOne({
                userId: claimerId
              });

            const extraGrabs =
              inventoryDoc?.items?.extra_grab || 0;

            if (extraGrabs <= 0) {
              const remaining =
                (pickupCooldown.expiresAt ?? (Number(new Date(pickupCooldown.timestamp)) + pickupTime)) - claimNow;

              const minutes = Math.floor(remaining / 60000);
              const seconds = Math.floor(
                (remaining % 60000) / 1000
              );

              return interaction.followUp({
                content:
                  `❌ You can claim again in ${minutes}m ${seconds}s.`,
                ephemeral: true
              });
            }

            const spentExtraGrab = await inventoryCol.updateOne(
              { userId: claimerId, "items.extra_grab": { $gt: 0 } },
              { $inc: { "items.extra_grab": -1 } }
            );

            if (!spentExtraGrab.modifiedCount) {
              return interaction.followUp({ content: "❌ No extra grabs remaining. Please wait for your cooldown.", ephemeral: true });
            }
            usedExtraGrab = true;
          }



          const claimedCard = dropCards[index];
          const cardId = claimedCard.id;
          const serial = dropSerials[cardId];

          const code = await generateUniqueCode(
            collectionsCol
          );

          await collectionsCol.insertOne({
            ...newCardHistory(message, interaction.user, "drop", message.author),
            userId: claimerId,
            cardId: Number(cardId),
            season: SEASON,
            serial,
            ...(
              claimedCard.event
                ? { event: claimedCard.event }
                : {}
            ),
            code,
            tag: null,
            favorite: false
          });

          cardSaved = true;
          claimedUsers.add(claimerId);

          if (!usedExtraGrab) await cooldownsCol.updateOne(
            {
              type: "pickup",
              userId: claimerId
            },
            {
              $set: {
                timestamp: claimNow,
                expiresAt: claimNow + pickupTime,
                notified: false
              }
            },
            { upsert: true }
          );

          let grootcaneClaimReward = rollGrootcaneReward(Math.random, claimNow);
          if (grootcaneClaimReward > 0) {
            try {
            await inventoryCol.updateOne(
              { userId: claimerId },
              { $inc: { "items.grootcane": grootcaneClaimReward } },
              { upsert: true }
            );
            } catch (error) {
              grootcaneClaimReward = 0;
              console.error("[DROP] Grootcane claim reward failed:", error);
            }
          }

          row.components[index]
            .setDisabled(true)
            .setStyle(ButtonStyle.Secondary);

          await interaction.editReply({
            components: [row]
          });

          const challengers =
            attemptedBy[index].size - 1;

          let claimText;

          if (
            challengers > 0 &&
            claimerId === userId &&
            claimNow - dropStartedAt < priorityTime
          ) {
            claimText =
              `⚔️ ${interaction.user} fought off ` +
              `${challengers} challenger${
                challengers === 1 ? "" : "s"
              } ` +
              `and took 1️⃣ ${getCardEmoji(claimedCard)} ` +
              `**${claimedCard.name}** ` +
              `#${serial} • ${code}!`;
          } else if (
            claimerPowerActive &&
            claimerId !== userId &&
            claimNow - dropStartedAt < priorityTime
          ) {
            claimText =
              `💪 ${interaction.user} used the **Power Stone** ` +
              `and overpowered priority, claiming ` +
              `1️⃣ ${getCardEmoji(claimedCard)} ` +
              `**${claimedCard.name}** ` +
              `#${serial} • ${code}!`;
          } else {
            claimText =
              `🎉 ${interaction.user} claimed ` +
              `1️⃣ ${getCardEmoji(claimedCard)} ` +
              `**${claimedCard.name}** ` +
              `#${serial} • ${code}!`;
          }

          if (grootcaneClaimReward > 0) {
            claimText += `\n${GROOTCANE_EMOJI} Found **${grootcaneClaimReward} Grootcanes** while claiming!`;
          }

          if (usedExtraGrab) {
            claimText += "\n⚡ **Extra Grab Used!**";
          }

          await interaction.followUp({
            content: claimText
          });
        } catch (error) {
          console.error("[DROP] Claim error:", error);
        } finally {
          if (reservedIndex !== null && !cardSaved) claimedCards[reservedIndex] = false;
          if (claimLock) activeClaimers.delete(interaction.user.id);
        }
      });

      collector.on("end", async () => {
        row.components.forEach(button => button.setDisabled(true));
        await dropMessage.edit({ components: [row] }).catch(error =>
          console.error("[DROP] Could not disable expired buttons:", error)
        );
      });

      // One Grootcane roll per successfully posted drop.
      // The dropper receives the reward, including on extra drops.
      const grootcaneReward = rollGrootcaneReward(Math.random, now);

      if (grootcaneReward > 0) {
        try {
          await inventoryCol.updateOne(
            { userId },
            {
              $inc: {
                "items.grootcane": grootcaneReward
              }
            },
            { upsert: true }
          );

          await dropMessage.reply({
            content:
              `${GROOTCANE_EMOJI} <@${userId}> found ` +
              `**${grootcaneReward} Grootcanes** while dropping!`,
            allowedMentions: {
              users: [userId],
              repliedUser: false
            }
          }).catch(error =>
            console.error("[DROP] Grootcane notice failed:", error)
          );
        } catch (error) {
          console.error("[DROP] Grootcane reward failed:", error);
        }
      }
    } catch (error) {
      console.error(
        "[DROP] ❌ DROP COMMAND FAILED:",
        error
      );

      console.error(error?.stack);

      return message
        .reply(
          `❌ Drop failed: \`${
            error.message || "Unknown error"
          }\``
        )
        .catch(() => {});
    }
  }
};