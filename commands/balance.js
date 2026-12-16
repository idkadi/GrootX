const eventRules = require("../utils/events");
const gxEmojis = require("../data/emojis");
const { EmbedBuilder, SlashCommandBuilder } = require("discord.js");
const connectDB = require("../database");

async function execute(message) {
  const isSlash =
    typeof message.isChatInputCommand === "function" &&
    message.isChatInputCommand();

  const user = isSlash ? message.user : message.author;

  if (isSlash && !message.deferred && !message.replied) {
    await message.deferReply();
  }

  const reply = payload => {
    if (!isSlash) return message.reply(payload);
    if (message.deferred) return message.editReply(payload);
    return message.followUp(payload);
  };

  try {
    const db = await connectDB();

    const [balance, inventory] = await Promise.all([
      db.collection("balances").findOne({ userId: user.id }),
      db.collection("inventory").findOne({ userId: user.id })
    ]);

    const coins = balance?.coins ?? 0;
    const ultronChips = balance?.ultronChips ?? balance?.ultronchips ?? 0;
    const eventLines = eventRules.all().filter(e => e.currency).map(e =>
      `${e.currency.emoji} ${e.currency.name}: **${Number(inventory?.items?.[e.currency.key] || 0).toLocaleString()}**`);

    const embed = new EmbedBuilder()
      .setColor(0xffd700)
      .setTitle(`${user.username}'s Balance`)
      .setDescription(
        `${gxEmojis.currencies.coins} Coins: **${coins.toLocaleString()}**\n` +
        `${gxEmojis.currencies.ultronChips} Ultron Chips: **${ultronChips.toLocaleString()}**\n` +
        eventLines.join("\n")
      )
      .setFooter({ text: "GrootX Economy System" })
      .setTimestamp();

    return await reply({ embeds: [embed] });
  } catch (error) {
    console.error("[BALANCE]", error);

    return reply({
      content: "❌ Could not load your balance. Please try again."
    });
  }
}

module.exports = {
  name: "balance",
  aliases: ["bal"],

  data: new SlashCommandBuilder()
    .setName("balance")
    .setDescription("View your coins, Ultron Chips, Groot Candy, and Grootcanes."),

  execute,
  executeSlash: execute,
  slashExecute: execute,
  slash: execute,
  run: execute
};

module.exports = require("../utils/commandRuntime")(module.exports, { legacy: false });
