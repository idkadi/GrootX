const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");

const connectDB = require("../database");
const frames = require("../data/frames");

module.exports = {
  name: "myframes",
  aliases: ["frames", "mf"],

  async execute(message) {
    const db = await connectDB();

    const frameInventoryCol = db.collection("frameInventory");

    const userId = message.author.id;

    const userFrames = await frameInventoryCol
      .find({ userId })
      .sort({ used: 1, frameId: 1 })
      .toArray();

    if (!userFrames.length) {
      return message.reply("❌ You don't own any frames.");
    }

    const groups = [
      { label: "Available", rows: userFrames.filter(f => f.used === false) },
      { label: "Applied", rows: userFrames.filter(f => f.used === true) },
      { label: "Needs review", rows: userFrames.filter(f => typeof f.used !== "boolean") }
    ];
    const tags = groups.flatMap(group => group.rows.map(frame => ({ group, frame })));
    const names = new Map(frames.map(f => [Number(f.id), f.name]));
    const perPage = 10;
    let page = 0;
    const totalPages = () => Math.ceil(tags.length / perPage);
    const clean = value => {
      if (typeof value !== "string" && typeof value !== "number") return "";
      const code = String(value).trim();
      return /^[a-z0-9_-]{1,16}$/i.test(code) && !/^(undefined|null)$/i.test(code) ? code : "";
    };

    function generateEmbed() {
      const start = page * perPage;
      const current = tags.slice(start, start + perPage);
      const embed = new EmbedBuilder()
        .setColor(0x9461ef)
        .setTitle(message.author.username + "’s Frame Collection")
        .setDescription(groups.filter(g => g.rows.length || g !== groups[2])
          .map(g => "**" + g.rows.length + "** " + g.label.toLowerCase()).join("   •   "))
        .setFooter({ text: "Page " + (page + 1) + " of " + totalPages() + "   •   " + tags.length + " frames" });

      for (const group of groups) {
        const lines = current.filter(row => row.group === group).map(({ frame }) => {
          const name = names.get(Number(frame.frameId)) || "Unknown frame";
          const code = clean(frame.code) || "—";
          const card = clean(frame.cardCode) || clean(frame.appliedTo);
          const link = frame.used === true ? (card ? "  →  `" + card + "`" : "  ·  *Card unknown*") : "";
          return "`" + code + "`  **" + name + "**" + link;
        });
        if (lines.length) embed.addFields({
          name: group.label === "Applied" ? "Applied  →  Card code" : group.label,
          value: lines.join("\n")
        });
      }
      return embed;
    }

    function buttons() {
      return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("frame_prev")
          .setLabel("Previous")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(totalPages() <= 1),

        new ButtonBuilder()
          .setCustomId("frame_next")
          .setLabel("Next")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(totalPages() <= 1)
      );
    }

    const msg = await message.reply({
      embeds: [generateEmbed()],
      components: totalPages() > 1 ? [buttons()] : []
    });

    if (totalPages() === 1) return msg;
    const collector = msg.createMessageComponentCollector({
      time: 120000
    });

    collector.on("collect", async interaction => {
      if (interaction.user.id !== message.author.id) {
        return interaction.reply({
          content: "❌ This isn't your frame inventory.",
          ephemeral: true
        });
      }

      if (interaction.customId === "frame_next") {
        page++;
        if (page >= totalPages()) page = 0;
      }

      if (interaction.customId === "frame_prev") {
        page--;
        if (page < 0) page = totalPages() - 1;
      }

      await interaction.update({
        embeds: [generateEmbed()],
        components: totalPages() > 1 ? [buttons()] : []
      });
    });

    collector.on("end", async () => {
      await msg.edit({
        components: []
      }).catch(() => {});
    });
  },
};