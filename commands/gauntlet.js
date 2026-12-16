const eventRules = require("../utils/events");
const gxEmojis = require("../data/emojis");
const {
  EmbedBuilder
} = require("discord.js");

const connectDB =
  require("../database");

// ITEM EMOJIS
function getItemEmoji(item) {
  if (eventRules.itemInfo(item)) return eventRules.itemInfo(item).emoji;

  switch (item) {

    case "space_stone":
      return gxEmojis.stones.space;

    case "mind_stone":
      return gxEmojis.stones.mind;

    case "reality_stone":
      return gxEmojis.stones.reality;

    case "power_stone":
      return gxEmojis.stones.power;

    case "time_stone":
      return gxEmojis.stones.time;

    case "soul_stone":
      return gxEmojis.stones.soul;

    default:
      return "💎";

  }

}

// FORMAT NAME
function formatItemName(item) {
  if (eventRules.itemInfo(item)) return eventRules.itemInfo(item).name;

  return item

    .split("_")

    .map(word =>

      word.charAt(0).toUpperCase() +
      word.slice(1)

    )

    .join(" ");

}

module.exports = {

  name: "gauntlet",
  aliases: ["g"],

  async execute(message) {

    const db =
      await connectDB();

    const inventoryCol =
      db.collection("inventory");

    const userId =
      message.author.id;

    let inventoryDoc =
      await inventoryCol.findOne({
        userId
      });

    if (!inventoryDoc) {

      await inventoryCol.insertOne({

        userId,

        items: {}

      });

      inventoryDoc = {

        userId,

        items: {}

      };

    }

    const userInventory =
      inventoryDoc.items || {};

    // STONES
    const stones = [

      "space_stone",
      "mind_stone",
      "reality_stone",
      "power_stone",
      "time_stone",
      "soul_stone"

    ];

    let progressText = "";

    let ownedStones = 0;

    for (const stone of stones) {

      const owned =
        (userInventory[stone] || 0) > 0;

      if (owned)
        ownedStones++;

      progressText +=

        `${owned ? "✅" : "❌"} ` +

        `${getItemEmoji(stone)} ` +

        `${formatItemName(stone)}\n`;

    }

    const gauntlets =
      userInventory.gauntlet || 0;

    const infinityGauntlets =
      userInventory.infinity_gauntlet || 0;

    const ready =
      ownedStones === 6 &&
      gauntlets >= 1;

    const embed =
      new EmbedBuilder()

        .setColor(0x8b5cf6)

        .setTitle(
          `🧤 ${message.author.username}'s Gauntlet`
        )

        .setDescription(

          ready

            ? "⚡ You are ready to use `!snap`."

            : "Collect all 6 stones and a Gauntlet."

        )

        .addFields(

          {
            name:
              "💎 Infinity Stones",

            value:
              progressText,

            inline: false
          },

          {
            name:
              (gxEmojis.items.gauntlet + " Gauntlets"),

            value:
              `${gauntlets}`,

            inline: true
          },

          {
            name:
              "🌌 Infinity Gauntlets",

            value:
              `${infinityGauntlets}`,

            inline: true
          }

        )

        .setFooter({

          text:
            "The Infinity Saga continues..."

        })

        .setTimestamp();

    await message.reply({

      embeds: [embed]

    });

  }

};

module.exports = require("../utils/commandRuntime")(module.exports, { legacy: true });
