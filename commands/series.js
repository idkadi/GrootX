const gxEmojis = require("../data/emojis");
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
  SlashCommandBuilder
} = require("discord.js");

const crypto = require("crypto");
const season0Cards = require("../data/season0");
const season1Cards = require("../data/season1");
const connectDB = require("../database");
const renderCard = require("../utils/renderCard");

const SEASON_EMOJIS = [
  gxEmojis.seasons[0],
  gxEmojis.seasons[1]
];

const REWARDS = {
  common: 200,
  uncommon: 300,
  rare: 500,
  epic: 700,
  legendary: 1500,
  special: 2000,
  mythical: 5000
};

const TIER_EMOJIS = {
  common: gxEmojis.tiers.common,
  uncommon: gxEmojis.tiers.uncommon,
  rare: gxEmojis.tiers.rare,
  epic: gxEmojis.tiers.epic,
  legendary: gxEmojis.tiers.legendary,
  special: gxEmojis.tiers.special,
  mythical: gxEmojis.tiers.mythical
};

const clean = value =>
  String(value ?? "").trim().toLowerCase();

const clip = (value, length = 1024) =>
  String(value ?? "Unknown").slice(0, length) || "Unknown";

function normalizeSeason(card) {
  const value = clean(card.season ?? card.cardSeason ?? 0);
  if (value === "1" || value === "s1") return 1;
  if (value === "0" || value === "s0") return 0;
  return -1;
}

// Previous appearance spellings remain valid reward identities after cleanup.
const LEGACY_NAMES = {
  "0": {
    "The Amazing Spider-Man": [
      "The Amazing Spider-man"
    ],
    "The Amazing Spider-Man 2": [
      "The Amazing Spider-man 2"
    ],
    "Spider-Man: Homecoming": [
      "Spider-man : Homecoming"
    ],
    "Spider-Man: Far From Home": [
      "Spider-man : Far from Home",
      "Spider-man : Far From Home"
    ],
    "Spider-Man: No Way Home": [
      "Spider-man : No way home",
      "Spider-man : No way Home"
    ],
    "Daredevil: Born Again": [
      "Daredevil : Born Again"
    ],
    "Moon Knight": [
      "Moonknight"
    ],
    "Deadpool & Wolverine": [
      "Deadpool & Wolverine "
    ],
    "Fantastic Four: First Steps": [
      "Fantastic Four : First Steps"
    ],
    "Captain America: The First Avenger": [
      "Captain America : The First Avenger"
    ],
    "Spider-Man: Across the Spider-Verse": [
      "Spider-man : Across the Spider-Verse",
      "Spider-man : Across the Spider-verse"
    ],
    "Spider-Man: Into the Spider-Verse": [
      "Spider-man : Into the Spider-Verse"
    ],
    "Captain America: The Winter Soldier": [
      "Captain America : The Winter Soldier"
    ],
    "Venom: Let There Be Carnage": [
      "Venom : Let There Be Carnage"
    ],
    "Venom: The Last Dance": [
      "Venom : The Last Dance",
      "Venom : The last dance"
    ],
    "Avengers: Age of Ultron": [
      "Avengers : Age of Ultron"
    ],
    "Captain America: Civil War": [
      "Captain America : Civil War"
    ],
    "Thor: Ragnarok": [
      "Thor : Ragnarok"
    ],
    "Avengers: Infinity War": [
      "Avengers : Infinity War"
    ],
    "Avengers: Endgame": [
      "Avengers : Endgame"
    ],
    "She-Hulk: Attorney at Law": [
      "She Hulk : Attorney At Law"
    ],
    "Thor: Love and Thunder": [
      "Thor : Love and Thunder"
    ],
    "I Am Groot": [
      "I am Groot"
    ],
    "Spider-Man (2002)": [
      "Spider-man (2002)"
    ],
    "Guardians of the Galaxy Vol. 1": [
      "Guardians of the galaxy volume 1"
    ],
    "Ultimate Spider-Man": [
      "Ultimate Spider-man"
    ],
    "Shang-Chi and the Legend of the Ten Rings": [
      "Shang-chi and the legend of ten rings"
    ],
    "Fantastic Four: Rise of the Silver Surfer": [
      "Fantastic Four : The rise of Silver Surfer"
    ],
    "X-Men (2000)": [
      "X-men (2000)"
    ]
  },
  "1": {
    "The Amazing Spider-Man": [
      "The Amazing Spider-man"
    ],
    "The Amazing Spider-Man 2": [
      "The Amazing Spider-man 2"
    ],
    "Spider-Man: Homecoming": [
      "Spider-man : Homecoming"
    ],
    "Spider-Man: Far From Home": [
      "Spider-man : Far from Home",
      "Spider-man : Far From Home"
    ],
    "Spider-Man: No Way Home": [
      "Spider-man : No way home",
      "Spider-man : No way Home"
    ],
    "Daredevil: Born Again": [
      "Daredevil : Born Again"
    ],
    "Moon Knight": [
      "Moonknight"
    ],
    "Deadpool & Wolverine": [
      "Deadpool & Wolverine "
    ],
    "Fantastic Four: First Steps": [
      "Fantastic Four : First Steps"
    ],
    "Captain America: The First Avenger": [
      "Captain America : The First Avenger"
    ],
    "Spider-Man: Across the Spider-Verse": [
      "Spider-man : Across the Spider-Verse",
      "Spider-man : Across the Spider-verse"
    ],
    "Spider-Man: Into the Spider-Verse": [
      "Spider-man : Into the Spider-Verse"
    ],
    "Captain America: The Winter Soldier": [
      "Captain America : The Winter Soldier"
    ],
    "Venom: Let There Be Carnage": [
      "Venom : Let There Be Carnage"
    ],
    "Venom: The Last Dance": [
      "Venom : The Last Dance",
      "Venom : The last dance"
    ],
    "Avengers: Age of Ultron": [
      "Avengers : Age of Ultron"
    ],
    "Captain America: Civil War": [
      "Captain America : Civil War"
    ],
    "Thor: Ragnarok": [
      "Thor : Ragnarok"
    ],
    "Avengers: Infinity War": [
      "Avengers : Infinity War"
    ],
    "Avengers: Endgame": [
      "Avengers : Endgame"
    ],
    "She-Hulk: Attorney at Law": [
      "She Hulk : Attorney At Law"
    ],
    "Thor: Love and Thunder": [
      "Thor : Love and Thunder"
    ],
    "I Am Groot": [
      "I am Groot"
    ],
    "Spider-Man (2002)": [
      "Spider-man (2002)"
    ],
    "Guardians of the Galaxy Vol. 1": [
      "Guardians of the galaxy volume 1"
    ],
    "Ultimate Spider-Man": [
      "Ultimate Spider-man"
    ],
    "Shang-Chi and the Legend of the Ten Rings": [
      "Shang-chi and the legend of ten rings"
    ],
    "Fantastic Four: Rise of the Silver Surfer": [
      "Fantastic Four : The rise of Silver Surfer"
    ],
    "X-Men (2000)": [
      "X-men (2000)"
    ],
    "Thor: The Dark World": [
      "Thor : The Dark World"
    ]
  }
};
const seriesKey = value => String(value ?? "").toLowerCase().replace(/\bvolume\b/g, "vol").replace(/\bthe\b/g, "").replace(/[^a-z0-9]/g, "");
const SERIES_ALIASES = {
  gotg: "Guardians of the Galaxy Vol. 1", gotg1: "Guardians of the Galaxy Vol. 1",
  gotgvol1: "Guardians of the Galaxy Vol. 1", nwh: "Spider-Man: No Way Home",
  ffh: "Spider-Man: Far From Home", endgame: "Avengers: Endgame",
  infinitywar: "Avengers: Infinity War", aou: "Avengers: Age of Ultron",
  atsv: "Spider-Man: Across the Spider-Verse", itsv: "Spider-Man: Into the Spider-Verse"
};

module.exports = {
  name: "series",

  data: new SlashCommandBuilder()
    .setName("series")
    .setDescription("Browse a series and claim its completion reward.")
    .addStringOption(option =>
      option
        .setName("name")
        .setDescription("Exact series name, including Winter 26 or Halloween 26")
        .setRequired(true)
    )
    .addIntegerOption(option =>
      option
        .setName("season")
        .setDescription("Season; defaults to S1")
        .addChoices(
          { name: "Season 0", value: 0 },
          { name: "Season 1", value: 1 }
        )
    ),

  async execute(message, args = []) {
    const slash =
      typeof message.isChatInputCommand === "function" &&
      message.isChatInputCommand();

    const userId = (slash ? message.user : message.author).id;

    const reply = payload => {
      if (typeof payload === "string") {
        payload = { content: payload };
      }

      payload.allowedMentions = {
        parse: [],
        repliedUser: false
      };

      if (!slash) return message.reply(payload);
      if (message.deferred) return message.editReply(payload);
      if (message.replied) return message.followUp(payload);
      return message.reply(payload);
    };

    try {
      // Acknowledge slash commands before database work.
      if (slash && !message.deferred && !message.replied) {
        await message.deferReply();
      }

      let season = slash
        ? message.options.getInteger("season") ?? 1
        : 1;

      let query;

      if (slash) {
        query = clean(message.options.getString("name", true));
      } else {
        const nameParts = args.filter(arg => {
          if (/^s:[01]$/i.test(arg)) {
            season = Number(arg.slice(2));
            return false;
          }
          return true;
        });

        query = clean(nameParts.join(" "));
      }

      if (!query) {
        return await reply(
          "❌ Provide a series name.\n" +
          "`!series Iron Man`\n" +
          "`!series Iron Man s:0`\n" +
          "`!series Winter 26`\n" +
          "`!series Halloween 26`\n" +
          "`/series name:Halloween 26`"
        );
      }

      // Event collections are standalone S1 series.
      const eventQuery = query.replace(/[^a-z0-9]/g, "");
      const halloween = ["halloween", "halloween26", "halloween2026"].includes(eventQuery);
      const winter = ["winter", "winter26", "winter2026"].includes(eventQuery);
      const event = winter ? "winter2026" : halloween ? "halloween2026" : "";
      const eventName = winter ? "Winter 26" : halloween ? "Halloween 26" : "";
      if (event) season = 1;

      const catalog = season === 0 ? season0Cards : season1Cards;
      if (!event) {
        const wanted = SERIES_ALIASES[seriesKey(query)] || query;
        const names = [...new Set(catalog.filter(card => !card.event).map(card => card.appearance || card.show))];
        const exact = names.find(name => seriesKey(name) === seriesKey(wanted));
        const partial = names.filter(name => seriesKey(name).includes(seriesKey(wanted)));
        const resolved = exact || (partial.length === 1 ? partial[0] : null);
        if (!resolved) return await reply("❌ Series name is unknown or ambiguous. Use a fuller title or an alias such as gotg vol.1.");
        query = clean(resolved);
      }


      const seriesCards = catalog
        .filter(card => {
          if (event) {
            return clean(card.event) === event;
          }

          return (
            !clean(card.event) &&
            clean(card.appearance || card.show) === query
          );
        })
        .sort((a, b) =>
          String(a.name || "").localeCompare(String(b.name || ""))
        );

      if (!seriesCards.length) {
        return await reply(
          event
            ? `❌ No ${eventName} cards were found in the S1 catalog.`
            : `❌ Series not found in Season ${season}. Use the exact series name.`
        );
      }

      const seriesName = event
        ? eventName
        : seriesCards[0].appearance || seriesCards[0].show || "Unknown";

      const seasonEmoji = SEASON_EMOJIS[season];

      const totalReward = seriesCards.reduce(
        (total, card) => total + (REWARDS[clean(card.tier)] || 0),
        0
      );

      const db = await connectDB();
      const collectionsCol = db.collection("collections");
      const balancesCol = db.collection("balances");
      const rewardsCol = db.collection("seriesRewards");

      const claimNames = [...new Set([seriesName, ...(LEGACY_NAMES[season]?.[seriesName] || [])])];
      const claimKeys = claimNames.map(name => crypto.createHash("sha256")
        .update(JSON.stringify([name, season, event])).digest("hex"));
      const claimKey = claimKeys[0];
      const claimField = `seriesClaims.${claimKey}`;
      const rewardFilter = { userId, series: { $in: claimNames }, season,
        ...(event ? { event } : { $or: [{ event: "" }, { event: null }, { event: { $exists: false } }] }) };

      let ownedIds = new Set();
      let alreadyClaimed = false;

      async function refresh() {
        const [ownedCards, oldClaim, balanceClaim] = await Promise.all([
          collectionsCol.find(
            { userId },
            {
              projection: {
                cardId: 1,
                season: 1,
                cardSeason: 1,
                event: 1
              }
            }
          ).toArray(),

          rewardsCol.findOne(rewardFilter),

          balancesCol.findOne(
            { userId },
            { projection: { seriesClaims: 1 } }
          )
        ]);

        ownedIds = new Set(
          ownedCards
            .filter(card =>
              normalizeSeason(card) === season &&
              clean(card.event) === event
            )
            .map(card => String(card.cardId))
        );

        alreadyClaimed = Boolean(
          oldClaim || claimKeys.some(key => balanceClaim?.seriesClaims?.[key])
        );
      }

      await refresh();

      const owns = card => ownedIds.has(String(card.id));

      const ownedCount = () =>
        seriesCards.filter(owns).length;

      const completed = () =>
        seriesCards.every(owns);

      const perPage = 15;
      const totalPages = Math.ceil(seriesCards.length / perPage);

      let page = 0;
      let imageIndex = 0;
      let mode = "list";
      let busy = false;
      let expired = false;

      function statusText() {
        if (alreadyClaimed) return "Reward already claimed.";
        if (completed()) return "Completed. Claim your reward!";
        return "Collect every card in this series to claim the reward.";
      }

      function components() {
        const itemCount = mode === "list"
          ? totalPages
          : seriesCards.length;

        const navigation = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("series_prev")
            .setLabel("Previous")
            .setEmoji("⬅️")
            .setStyle(ButtonStyle.Primary)
            .setDisabled(expired || itemCount <= 1),

          new ButtonBuilder()
            .setCustomId("series_view")
            .setLabel(mode === "list" ? "Image View" : "List View")
            .setEmoji("🖼️")
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(expired),

          new ButtonBuilder()
            .setCustomId("series_next")
            .setLabel("Next")
            .setEmoji("➡️")
            .setStyle(ButtonStyle.Primary)
            .setDisabled(expired || itemCount <= 1)
        );

        const claim = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("series_claim")
            .setLabel(alreadyClaimed ? "Claimed" : "Claim Reward")
            .setEmoji(alreadyClaimed ? "✅" : "🎁")
            .setStyle(
              alreadyClaimed
                ? ButtonStyle.Secondary
                : ButtonStyle.Success
            )
            .setDisabled(
              expired || alreadyClaimed || !completed()
            )
        );

        return [navigation, claim];
      }

      function baseEmbed() {
        return new EmbedBuilder()
          .setColor(
            winter ? 0x80dfff : halloween ? 0xf28c28 : completed() ? 0x57f287 : 0x00aeff
          )
          .addFields(
            {
              name: "🗓️ Season",
              value: `${seasonEmoji} **Season ${season}**`,
              inline: true
            },
            {
              name: "🎁 Completion Reward",
              value:
                (gxEmojis.currencies.coins + " ") +
                `**${totalReward.toLocaleString()} Coins**`,
              inline: true
            },
            {
              name: "📊 Progress",
              value: `**${ownedCount()}/${seriesCards.length}**`,
              inline: true
            }
          )
          .setTimestamp();
      }

      async function getPayload(content = "") {
        const embed = baseEmbed();
        const files = [];

        if (mode === "list") {
          const start = page * perPage;

          const list = seriesCards
            .slice(start, start + perPage)
            .map((card, index) =>
              `${owns(card) ? "✅" : "☐"} ` +
              `**${start + index + 1}. ${clip(card.name, 100)}** ` +
              `${TIER_EMOJIS[clean(card.tier)] || "🎴"}`
            )
            .join("\n");

          embed
            .setTitle(
              clip(
                `📘 ${seasonEmoji} ${winter ? "❄️ " : halloween ? "🎃 " : ""}${seriesName}`,
                256
              )
            )
            .setDescription(list)
            .setFooter({
              text: clip(
                `Season ${season} • Page ${page + 1}/${totalPages} • ` +
                statusText(),
                2048
              )
            });
        } else {
          const card = seriesCards[imageIndex];

          // Catalog previews use their default season/event frame.
          const buffer = await renderCard(
            {
              ...card,
              season,
              event: event || null
            },
            "?",
            {
              season,
              event: event || null
            }
          );

          const imageName = "series-card.png";

          files.push(
            new AttachmentBuilder(buffer, { name: imageName })
          );

          embed
            .setTitle(
              clip(
                `${owns(card) ? "✅" : "☐"} ${seasonEmoji} ${card.name}`,
                256
              )
            )
            .setDescription(
              `${TIER_EMOJIS[clean(card.tier)] || "🎴"} ` +
              `**${clip(card.tier, 50)}**\n\n` +
              `Series: **${clip(seriesName, 150)}**\n` +
              `Card: **${imageIndex + 1}/${seriesCards.length}**\n` +
              `Status: **${owns(card) ? "Owned" : "Missing"}**`
            )
            .setImage(`attachment://${imageName}`)
            .setFooter({
              text: clip(
                `Season ${season} • ${statusText()}`,
                2048
              )
            });
        }

        return {
          content,
          embeds: [embed],
          attachments: [],
          files,
          components: components(),
          allowedMentions: { parse: [], repliedUser: false }
        };
      }

      let menu;

      if (slash) {
        await reply(await getPayload());
        menu = await message.fetchReply();
      } else {
        menu = await reply(await getPayload());
      }

      const collector = menu.createMessageComponentCollector({
        time: 120000,
        filter: interaction =>
          [
            "series_prev",
            "series_next",
            "series_view",
            "series_claim"
          ].includes(interaction.customId)
      });

      collector.on("collect", async interaction => {
        try {
          if (interaction.user.id !== userId) {
            return await interaction.reply({
              content: "❌ This series menu is not for you.",
              ephemeral: true
            });
          }

          if (busy) {
            return await interaction.reply({
              content: "⏳ Please wait for the current update.",
              ephemeral: true
            });
          }

          busy = true;
          collector.resetTimer();

          // Acknowledge before image rendering or reward queries.
          await interaction.deferUpdate();

          if (interaction.customId === "series_view") {
            mode = mode === "list" ? "image" : "list";
            page = 0;
            imageIndex = 0;
          } else if (
            interaction.customId === "series_next" ||
            interaction.customId === "series_prev"
          ) {
            const step = interaction.customId === "series_next" ? 1 : -1;

            if (mode === "list") {
              page = (page + step + totalPages) % totalPages;
            } else {
              imageIndex =
                (imageIndex + step + seriesCards.length) %
                seriesCards.length;
            }
          } else if (interaction.customId === "series_claim") {
            // Recheck ownership and existing claims immediately before payment.
            await refresh();

            if (alreadyClaimed || !completed()) {
              await interaction.editReply(await getPayload());

              return await interaction.followUp({
                content: alreadyClaimed
                  ? "❌ You already claimed this series reward."
                  : "❌ You no longer own every card in this series.",
                ephemeral: true
              });
            }

            await balancesCol.updateOne(
              { userId },
              { $setOnInsert: { userId, coins: 0 } },
              { upsert: true }
            );

            // Credit coins and record the claim atomically.
            // Concurrent menus cannot pay the same reward twice.
            const payment = await balancesCol.updateOne(
              {
                userId,
                ...Object.fromEntries(claimKeys.map(key => [`seriesClaims.${key}`, { $exists: false }]))
              },
              {
                $inc: { coins: totalReward },
                $set: {
                  [claimField]: {
                    reward: totalReward,
                    claimedAt: Date.now()
                  }
                }
              }
            );

            alreadyClaimed = true;

            if (!payment.modifiedCount) {
              await interaction.editReply(await getPayload());

              return await interaction.followUp({
                content: "❌ This series reward has already been claimed.",
                ephemeral: true
              });
            }

            // Preserve compatibility with existing series reward records.
            // The balance claim remains authoritative if this write fails.
            try {
              await rewardsCol.updateOne(
                {
                  userId,
                  series: seriesName,
                  season,
                  event
                },
                {
                  $setOnInsert: {
                    reward: totalReward,
                    claimedAt: Date.now()
                  }
                },
                { upsert: true }
              );
            } catch (error) {
              console.error("[SERIES] Reward record failed:", error);
            }

            return await interaction.editReply(
              await getPayload(
                `🎉 You claimed **${totalReward.toLocaleString()} Coins** ` +
                `for completing **${clip(seriesName, 150)} — Season ${season}**!`
              )
            );
          }

          await interaction.editReply(await getPayload());
        } catch (error) {
          console.error("[SERIES] Button failed:", error);

          const payload = {
            content: "❌ Could not update this series. Please try again.",
            ephemeral: true
          };

          if (interaction.deferred || interaction.replied) {
            await interaction.followUp(payload).catch(() => {});
          } else {
            await interaction.reply(payload).catch(() => {});
          }
        } finally {
          if (interaction.user.id === userId && interaction.deferred) {
            busy = false;
          }
        }
      });

      collector.on("end", async () => {
        expired = true;
        await menu.edit({ components: [] }).catch(() => {});
      });
    } catch (error) {
      console.error("[SERIES]", error);

      await reply(
        "❌ Could not open this series. Please try again."
      ).catch(() => {});
    }
  }
};

module.exports.executeSlash = module.exports.execute;
module.exports.slashExecute = module.exports.execute;
module.exports.slash = module.exports.execute;
module.exports.run = module.exports.execute;