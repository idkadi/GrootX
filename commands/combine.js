const eventRules = require("../utils/events");
const gxEmojis = require("../data/emojis");
const path = require("path");

const {
  EmbedBuilder,
  AttachmentBuilder
} = require("discord.js");

const connectDB = require("../database");

const combineGifs = {
  space_stone: "spaceforge.gif",
  mind_stone: "mindforge.gif",
  reality_stone: "realityforge.gif",
  power_stone: "powerforge.gif",
  time_stone: "timeforge.gif",
  soul_stone: "soulforge.gif"
};

function formatItemName(item) {
  if (eventRules.itemInfo(item)) return eventRules.itemInfo(item).name;
  return item
    .split("_")
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function getItemEmoji(item) {
  if (eventRules.itemInfo(item)) return eventRules.itemInfo(item).emoji;
  switch (item) {
    case "space_shard": return gxEmojis.shards.space;
    case "mind_shard": return gxEmojis.shards.mind;
    case "reality_shard": return gxEmojis.shards.reality;
    case "power_shard": return gxEmojis.shards.power;
    case "time_shard": return gxEmojis.shards.time;
    case "soul_shard": return gxEmojis.shards.soul;
    case "space_stone": return gxEmojis.stones.space;
    case "mind_stone": return gxEmojis.stones.mind;
    case "reality_stone": return gxEmojis.stones.reality;
    case "power_stone": return gxEmojis.stones.power;
    case "time_stone": return gxEmojis.stones.time;
    case "soul_stone": return gxEmojis.stones.soul;
    default: return "✨";
  }
}

module.exports = {
  name: "combine",

  async execute(message, args) {
    if (!args[0]) {
      return message.reply(
        "❌ Please provide a shard type.\n" +
        "Example: `!combine power_shard`"
      );
    }

    const shard = args[0].toLowerCase();

    const validShards = [
      "space_shard",
      "mind_shard",
      "reality_shard",
      "power_shard",
      "time_shard",
      "soul_shard"
    ];

    if (!validShards.includes(shard)) {
      return message.reply("❌ Invalid shard type.");
    }

    const db = await connectDB();
    const inventoryCol = db.collection("inventory");

    const userId = message.author.id;

    let inventoryDoc = await inventoryCol.findOne({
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

    const items = inventoryDoc.items || {};
    const shardAmount = items[shard] || 0;

    if (shardAmount < 100) {
      return message.reply(
        `❌ You need 100 ${formatItemName(shard)} ` +
        `to combine into a stone.`
      );
    }

    const stone = shard.replace("_shard", "_stone");

    await inventoryCol.updateOne(
      { userId },
      {
        $inc: {
          [`items.${shard}`]: -100,
          [`items.${stone}`]: 1
        }
      }
    );

    const gifName = combineGifs[stone];

    const gifPath = path.join(
      __dirname,
      "../images/gifs",
      gifName
    );

    const file = new AttachmentBuilder(gifPath, {
      name: gifName
    });

    const embed = new EmbedBuilder()
      .setColor(0x8b5cf6)
      .setTitle("✨ Shards Combined")
      .setDescription(
        `${getItemEmoji(shard)} 100 ${formatItemName(shard)}\n\n` +
        `combined into\n\n` +
        `${getItemEmoji(stone)} **${formatItemName(stone)}**`
      )
      .setImage(`attachment://${gifName}`)
      .setFooter({
        text: "The Infinity Stone has been forged."
      })
      .setTimestamp();

    await message.reply({
      embeds: [embed],
      files: [file]
    });
  }
};

module.exports = require("../utils/commandRuntime")(module.exports, { legacy: true });
