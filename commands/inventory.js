const gxEmojis = require("../data/emojis");
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SlashCommandBuilder
} = require("discord.js");

const connectDB = require("../database");

let backgrounds = [];
try {
  backgrounds = require("../data/backgrounds.js");
} catch {
  backgrounds = [];
}

const VIBRANIUM_EMOJI = gxEmojis.currencies.vibranium;

// Weapon quantities are stored in inventory.weapons.
// Crafting and battle commands must use these same keys.
const WEAPONS = {
  web_shooter: {
    name: "Web Shooter",
    emoji: gxEmojis.weapons.webshooter,
    energy: 2
  },
  cap_shield: {
    name: "Captain America's Shield",
    emoji: gxEmojis.weapons.captain_shield,
    energy: 2
  },
  arc_reactor: {
    name: "Arc Reactor",
    emoji: gxEmojis.weapons.arc_reactor,
    energy: 2
  },
  mjolnir: {
    name: "Mjolnir",
    emoji: gxEmojis.weapons.mjolnir,
    energy: 2
  },
  wolverine_claws: {
    name: "Wolverine's Claws",
    emoji: gxEmojis.weapons.wolverine_claws,
    energy: 2
  }
};

function getItemEmoji(item) { return gxEmojis.itemEmoji(item); }
function formatItemName(item) { return gxEmojis.itemName(item); }

const infinityStones = [
  "space_stone",
  "mind_stone",
  "reality_stone",
  "power_stone",
  "time_stone",
  "soul_stone"
];

const infinityShards = [
  "space_shard",
  "mind_shard",
  "reality_shard",
  "power_shard",
  "time_shard",
  "soul_shard"
];

function makeButtons(activePage, userId) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`inv_${userId}_stones`)
      .setLabel("Stones")
      .setEmoji("💎")
      .setStyle(
        activePage === "stones"
          ? ButtonStyle.Primary
          : ButtonStyle.Secondary
      ),

    new ButtonBuilder()
      .setCustomId(`inv_${userId}_shards`)
      .setLabel("Shards")
      .setEmoji("✨")
      .setStyle(
        activePage === "shards"
          ? ButtonStyle.Primary
          : ButtonStyle.Secondary
      ),

    new ButtonBuilder()
      .setCustomId(`inv_${userId}_albums`)
      .setLabel("Albums")
      .setEmoji("📖")
      .setStyle(
        activePage === "albums"
          ? ButtonStyle.Primary
          : ButtonStyle.Secondary
      ),

    new ButtonBuilder()
      .setCustomId(`inv_${userId}_bgs`)
      .setLabel("BGs")
      .setEmoji("🖼️")
      .setStyle(
        activePage === "bgs"
          ? ButtonStyle.Primary
          : ButtonStyle.Secondary
      ),

    new ButtonBuilder()
      .setCustomId(`inv_${userId}_others`)
      .setLabel("Others")
      .setEmoji("📦")
      .setStyle(
        activePage === "others"
          ? ButtonStyle.Primary
          : ButtonStyle.Secondary
      )
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`inv_${userId}_weapons`)
      .setLabel("Weapons")
      .setEmoji("⚔️")
      .setStyle(
        activePage === "weapons"
          ? ButtonStyle.Primary
          : ButtonStyle.Secondary
      )
  );

  return [row1, row2];
}

async function makeEmbed(message, pageType) {
  const db = await connectDB();

  const inventoryCollection = db.collection("inventory");
  const albumsCollection = db.collection("albums");
  const usersCollection = db.collection("users");

  const userId = message.author.id;

  const inventoryDoc =
    await inventoryCollection.findOne({ userId }) || {
      userId,
      items: {},
      weapons: {}
    };

  const userInventory = inventoryDoc.items && typeof inventoryDoc.items === "object" ? inventoryDoc.items : {};

  const userAlbums = pageType === "albums"
    ? await albumsCollection.find({ userId }).toArray() : [];

  const userData = pageType === "bgs" ? await usersCollection.findOne({ userId }) : null;
  const userBackgroundIds = Array.isArray(userData?.backgrounds) ? userData.backgrounds : [];

  let title = "";
  let description = "";

  if (pageType === "stones") {
    title = "💎 Infinity Stones";

    description = infinityStones
      .map(item => {
        const amount = userInventory[item] || 0;

        return (
          `${getItemEmoji(item)} ` +
          `**${formatItemName(item)}** × ${amount}`
        );
      })
      .join("\n");
  }

  if (pageType === "shards") {
    title = "✨ Infinity Shards";

    description = infinityShards
      .map(item => {
        const amount = userInventory[item] || 0;

        return (
          `${getItemEmoji(item)} ` +
          `**${formatItemName(item)}** × ${amount}`
        );
      })
      .join("\n");
  }

  if (pageType === "albums") {
    title = "📖 Albums";

    const albumItem = userInventory.album || 0;
    const pageItem = userInventory.page || 0;

    if (userAlbums.length === 0) {
      description =
        `📖 **Album Item** × ${albumItem}\n` +
        `📄 **Page Item** × ${pageItem}\n\n` +
        "No created albums yet.";
    } else {
      description =
        `📖 **Album Item** × ${albumItem}\n` +
        `📄 **Page Item** × ${pageItem}\n\n` +
        userAlbums
          .map((album, index) => {
            const pages = album.pages?.length || 0;

            return (
              `**${index + 1}.** ` +
              `${album.name} — ${pages} page(s)`
            );
          })
          .join("\n");
    }
  }

  if (pageType === "bgs") {
    title = "🖼️ Backgrounds";

    if (userBackgroundIds.length === 0) {
      description = "No backgrounds owned.";
    } else {
      description = userBackgroundIds
        .map(bgId => {
          const bg = (Array.isArray(backgrounds) ? backgrounds : []).find(
            b => Number(b.id) === Number(bgId)
          );

          if (!bg) {
            return `Unknown Background ID: ${bgId}`;
          }

          return `🖼️ **${bg.name}**`;
        })
        .join("\n");
    }
  }

  if (pageType === "weapons") {
    title = "⚔️ Weapons";

    const owned = inventoryDoc.weapons || {};

    description = Object.entries(WEAPONS)
      .map(([key, weapon]) =>
        `${weapon.emoji} **${weapon.name}** × ${owned[key] || 0}\n` +
        `└ Weapon energy: **${weapon.energy}**`
      )
      .join("\n\n");

    // Display future weapons even before a name/emoji is configured.
    const extra = Object.entries(owned).filter(
      ([key]) => !WEAPONS[key]
    );

    if (extra.length) {
      description += "\n\n" + extra
        .map(([key, amount]) =>
          `⚔️ **${formatItemName(key)}** × ${amount}`
        )
        .join("\n");
    }
  }

  if (pageType === "others") {
    title = "📦 Others";

    const others = Object.entries({
      ...Object.fromEntries(Object.keys(gxEmojis.itemDefinitions).filter(key => gxEmojis.itemDefinitions[key].currency || /_pack$/.test(key)).map(key => [key, 0])),
      ...userInventory
    }).filter(([item]) =>
      !infinityStones.includes(item) &&
      !infinityShards.includes(item) &&
      item !== "vibranium" &&
      item !== "weapons" &&
      item !== "album" &&
      item !== "page"
    );

    if (others.length === 0) {
      description = "No other items.";
    } else {
      description = others
        .map(([item, amount]) =>
          `${getItemEmoji(item)} ` +
          `**${formatItemName(item)}** × ${amount}`
        )
        .join("\n");
    }
  }

  return new EmbedBuilder()
    .setColor(0x8b5cf6)
    .setTitle(`🔐 ${message.author.username}'s Inventory`)
    .setDescription(
      `${VIBRANIUM_EMOJI} **Vibranium: ` +
      `${Number(userInventory.vibranium || 0).toLocaleString()}**\n\n` +
      `### ${title}\n${description}`.slice(0, 3900)
    )
    .setFooter({ text: "GrootX Item System" })
    .setTimestamp();
}

module.exports = {
  name: "inventory",
  aliases: ["inv"],

  data: new SlashCommandBuilder()
    .setName("inventory")
    .setDescription(
      "View your Vibranium, weapons, stones, shards, albums and items."
    ),

  async execute(message) {
    const isSlash =
      typeof message.isChatInputCommand === "function" &&
      message.isChatInputCommand();

    const user = isSlash ? message.user : message.author;
    const context = { author: user };

    if (isSlash && !message.deferred && !message.replied) {
      await message.deferReply();
    }

    try {
    const currentPage = "stones";

    const sent = await (
      isSlash
        ? message.editReply.bind(message)
        : message.reply.bind(message)
    )({
      embeds: [await makeEmbed(context, currentPage)],
      components: makeButtons(currentPage, user.id)
    });
    // Compatibility with older index.js versions that do not route inventory
    // buttons. Updated index.js owns them, so only one handler acknowledges.
    if (!message.client?.grootxInventoryRouter && typeof sent?.createMessageComponentCollector === "function") {
      const collector = sent.createMessageComponentCollector({time: 120000, filter: i => i.customId.startsWith(`inv_${user.id}_`)});
      collector.on("collect", i => module.exports.handleButton(i).catch(error => console.error("[INVENTORY BUTTON]", error)));
      collector.on("end", () => sent.edit({components: []}).catch(() => {}));
    }

    } catch (error) {
      console.error("[INVENTORY] Initial load:", error);
      const payload = { content: "Could not load inventory. Please try again.", components: [], embeds: [] };
      if (isSlash && (message.deferred || message.replied)) {
        await message.editReply(payload).catch(() => {});
      } else {
        await message.reply(payload).catch(() => {});
      }
    }
  },

  async handleButton(interaction) {
    // A compatibility collector and a router may see the same interaction.
    // Claim it synchronously before the REST acknowledgement begins.
    if (interaction.grootxInventoryHandled) return;
    interaction.grootxInventoryHandled = true;
    const match = /^inv_(\d+)_(stones|shards|albums|bgs|others|weapons)$/.exec(interaction.customId);
    if (!match) return interaction.reply({content: "This inventory panel expired. Run inventory again.", ephemeral: true});
    if (match[1] !== interaction.user.id) return interaction.reply({content: "This inventory belongs to another player.", ephemeral: true});
    await interaction.deferUpdate();
    try {
      const embed = await makeEmbed({author: interaction.user}, match[2]);
      await interaction.editReply({embeds: [embed], components: makeButtons(match[2], match[1])});
    } catch (error) {
      console.error("[INVENTORY] Page load:", error);
      await interaction.followUp({content: "Could not load inventory. Please try again.", ephemeral: true}).catch(() => {});
    }
  }
};

module.exports.executeSlash = module.exports.execute;
module.exports.slashExecute = module.exports.execute;
module.exports.slash = module.exports.execute;
module.exports.run = module.exports.execute;