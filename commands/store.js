const eventRules = require("../utils/events");
const gxEmojis = require("../data/emojis");
const {
  EmbedBuilder,
  SlashCommandBuilder
} = require("discord.js");



const COIN = gxEmojis.currencies.coins;
const CHIP = gxEmojis.currencies.ultronChips;
const VIBRANIUM = gxEmojis.currencies.vibranium;



async function execute(message) {
  const isSlash =
    typeof message.isChatInputCommand === "function" &&
    message.isChatInputCommand();

  if (isSlash && !message.deferred && !message.replied) {
    await message.deferReply();
  }

  const embed = new EmbedBuilder()
    .setColor(0x80dfff)
    .setTitle("🛒 GrootX Store")
    .setDescription(
      "Buy items with coins, chips or Grootcanes. Craft weapons with Vibranium."
    )
    .addFields(
      {
        name: `${COIN} Coin Shop`,
        value:
          (gxEmojis.items.gauntlet + " **Gauntlet — 15,000 Coins**\n") +
          "Required for the Snap system.\n\n" +
          "📜 **Trade Voucher — 3,000 Coins**\n" +
          "Trade access for 30 days.\n\n" +
          "📘 **Album — 5,000 Coins**\n" +
          "Create a custom card album.\n\n" +
          "📄 **Page — 1,500 Coins**\n" +
          "Add an extra album page."
      },
      {
        name: `${CHIP} Ultron Chip Shop`,
        value:
          "🌌 **Extra Drop — 1 Chip**\n" +
          "Drop once while on cooldown; your timer stays unchanged.\n\n" +
          "⚡ **Extra Grab — 1 Chip**\n" +
          "Claim once while on cooldown; your timer stays unchanged."
      },
      {
        name: `${VIBRANIUM} Weapon Crafting`,
        value:
          "**Each batch: 2,500 Vibranium → 3 units of one weapon.**\n" +
          "Earn Vibranium by burning cards. Use `/craft` or `!craft`.\n\n" +

          (gxEmojis.weapons.webshooter + " **Web Shooter • 1 energy**\n") +
          "Lock one empty enemy slot until the start of round 6.\n\n" +

          (gxEmojis.weapons.captain_shield + " **Captain America's Shield • 1 energy**\n") +
          "Secretly protect one location. Block the next enemy weapon there, then break.\n\n" +

          (gxEmojis.weapons.mjolnir + " **Mjolnir • 3 energy**\n") +
          "Dismantle one enemy card, removing it and its points from the battle.\n\n" +

          (gxEmojis.weapons.arc_reactor + " **Arc Reactor • 2 energy**\n") +
          "Add +10 points to your side at one location.\n\n" +

          (gxEmojis.weapons.wolverine_claws + " **Wolverine's Claws • 2 energy**\n") +
          "Apply −10 points to the enemy side at one location."
      },
      
      {
        name: "💡 Purchase and crafting examples",
        value:
          "`!buy extra drop`\n" +
          "`!buy extra drop 5`\n" +
          "`!buy winter pack 2`\n" +
          "`!craft shield`\n" +
          "`!craft mjolnir 2`\n" +
          "`/craft weapon:Web Shooter batches:2`\n" 
      }
    )
    .setFooter({
      text: "GrootX Store • Coins / Ultron Chips / Grootcanes / Vibranium"
    })
    .setTimestamp();

  for (const event of eventRules.all()) {
    if (!event.pack || !event.currency || !Number.isFinite(event.pack.price)) continue;
    embed.addFields({ name: `${event.emoji} ${event.shortName || event.name} Shop`,
      value: `${event.pack.emoji} **${event.pack.name} — ${event.pack.price.toLocaleString()} ${event.currency.emoji}**\n` +
        (eventRules.active(event) ? "Available now." : "Purchases are closed outside this event.") });
  }

  if (!isSlash) {
    return message.reply({ embeds: [embed] });
  }

  if (message.deferred) {
    return message.editReply({ embeds: [embed] });
  }

  return message.followUp({ embeds: [embed] });
}

module.exports = {
  name: "store",
  aliases: ["shop"],

  data: new SlashCommandBuilder()
    .setName("store")
    .setDescription(
      "Browse items, Winter packs and Vibranium weapon crafting."
    ),

  execute,
  executeSlash: execute,
  slashExecute: execute,
  slash: execute,
  run: execute
};

module.exports = require("../utils/commandRuntime")(module.exports, { legacy: false });
