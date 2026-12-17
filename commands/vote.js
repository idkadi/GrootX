const gxEmojis = require("../data/emojis");
const {
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  SlashCommandBuilder
} = require("discord.js");

module.exports = {
  name: "vote",

  data: new SlashCommandBuilder()
    .setName("vote")
    .setDescription("Vote for GrootX on Top.gg and view vote rewards."),

  async execute(message) {
    const isSlash =
      typeof message.isChatInputCommand === "function" &&
      message.isChatInputCommand();

    if (isSlash && !message.deferred && !message.replied) {
      await message.deferReply();
    }

    const botId = message.client.user.id;
    const voteUrl = `https://top.gg/bot/${botId}/vote`;

    const now = Date.now();

    const winterActive =
      now >= Date.parse("2026-12-01T00:00:00+05:30") &&
      now < Date.parse("2027-01-01T00:00:00+05:30");

    const embed = new EmbedBuilder()
      .setColor(winterActive ? 0x80dfff : 0x00aeff)
      .setTitle("🗳️ Vote for GrootX")
      .setDescription(
        "Vote for GrootX on Top.gg and receive:\n\n" +
        (gxEmojis.currencies.coins + " **700 Coins**\n") +
        (gxEmojis.currencies.ultronChips + " **1 Ultron Chip**\n") +
        (
          winterActive
            ? (gxEmojis.currencies.grootcane + " **400 Grootcanes**\n")
            : ""
        ) +
        "\nRewards are given after your vote is verified."
      )
      .setFooter({
        text: "Thanks for supporting GrootX!"
      })
      .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel("Vote on Top.gg")
        .setStyle(ButtonStyle.Link)
        .setURL(voteUrl)
    );

    const payload = {
      embeds: [embed],
      components: [row]
    };

    return isSlash
      ? message.editReply(payload)
      : message.reply(payload);
  }
};

module.exports.executeSlash = module.exports.execute;