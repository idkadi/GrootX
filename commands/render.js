const CURRENT_SEASON = require("../data/game").currentSeason;
const cards = require("../utils/cardCatalogue").getSeasonCards(CURRENT_SEASON);
const { AttachmentBuilder } = require("discord.js");
const renderCard = require("../utils/renderCard");

module.exports = {
  name: "render",

  async execute(message, args) {
    const input = args[0];

    if (!input) {
      return message.reply("❌ Use: `!render <cardId>`");
    }

    const card = cards.find(c => Number(c.id) === Number(input));

    if (!card) {
      return message.reply("❌ Card not found.");
    }

    if (!card.image) {
      return message.reply("❌ This card has no image.");
    }

    try {
      const buffer = await renderCard(card, "000000");

      const attachment = new AttachmentBuilder(buffer, {
        name: `render-${card.id}.png`
      });

      return message.reply({
        content: `🎴 Render test: **${card.name}**`,
        files: [attachment]
      });
    } catch (err) {
      console.error(err);
      return message.reply("❌ Failed to render card. Check image path.");
    }
  }
};

module.exports = require("../utils/commandRuntime")(module.exports, { legacy: true });
