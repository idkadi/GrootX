const { AttachmentBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder } = require("discord.js");
const connectDB = require("../database");
const { generateAlbumPage } = require("../utils/albumRenderer");
function makeButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("album_prev")
      .setEmoji("⬅️")
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId("album_next")
      .setEmoji("➡️")
      .setStyle(ButtonStyle.Secondary)
  );
}

module.exports = {
  name: "viewalbum",
  aliases: ["va", "albumview"],

  data: new SlashCommandBuilder()
    .setName("viewalbum")
    .setDescription(
      "View an album with equipped card frames."
    )
    .addStringOption(option =>
      option
        .setName("album")
        .setDescription("Album name")
        .setRequired(true)
    ),

  async execute(message, args = []) {
    const slash =
      typeof message.isChatInputCommand === "function" &&
      message.isChatInputCommand();

    const user = slash ? message.user : message.author;

    if (
      slash &&
      !message.deferred &&
      !message.replied
    ) {
      await message.deferReply();
    }

    const reply = payload =>
      slash
        ? message.editReply(payload)
        : message.reply(payload);

    const albumName = (
      slash
        ? message.options.getString("album", true)
        : args.join(" ")
    ).trim();

    if (!albumName) {
      return reply(
        "❌ Use: `!viewalbum <album name>`"
      );
    }

    try {
      const db = await connectDB();
      const albumsCol = db.collection("albums");
      const userId = user.id;

      const escapedName = albumName.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
      );

      const album = await albumsCol.findOne({
        userId,
        name: {
          $regex: `^${escapedName}$`,
          $options: "i"
        }
      });

      if (!album) {
        return reply("❌ Album not found.");
      }

      if (!album.pages?.length) {
        return reply("❌ This album has no pages.");
      }

      let pageIndex = 0;
      const page = album.pages[pageIndex];

      if (page.layout == null) {
        return reply("❌ Page 1 has no layout.");
      }

      let generated;

      try {
        generated = await generateAlbumPage(
          db,
          album,
          page,
          pageIndex + 1
        );
      } catch (error) {
        return reply(`❌ ${error.message}`);
      }

      const msg = await reply({
        embeds: [generated.embed],
        files: [generated.file],
        components: [makeButtons()]
      });

      const collector =
        msg.createMessageComponentCollector({
          time: 120000
        });

      let rendering = false;

      collector.on("collect", async interaction => {
        if (
          !["album_prev", "album_next"].includes(
            interaction.customId
          )
        ) {
          return;
        }

        if (interaction.user.id !== user.id) {
          return interaction.reply({
            content:
              "❌ This album viewer is not for you.",
            ephemeral: true
          });
        }

        try {
          await interaction.deferUpdate();
        } catch (error) {
          console.error(
            "[viewalbum] Button acknowledgement:",
            error
          );
          return;
        }

        if (rendering || collector.ended) return;
        rendering = true;

        try {
          // Follow the album's identity even if it is renamed.
          const freshAlbum = await albumsCol.findOne({
            _id: album._id,
            userId
          });

          if (!freshAlbum?.pages?.length) {
            return await msg.edit({
              content: "❌ Album not found anymore.",
              embeds: [],
              attachments: [],
              files: [],
              components: []
            });
          }

          if (interaction.customId === "album_prev") {
            pageIndex--;

            if (pageIndex < 0) {
              pageIndex = freshAlbum.pages.length - 1;
            }
          }

          if (interaction.customId === "album_next") {
            pageIndex++;

            if (pageIndex >= freshAlbum.pages.length) {
              pageIndex = 0;
            }
          }

          pageIndex = (
            (pageIndex % freshAlbum.pages.length) +
            freshAlbum.pages.length
          ) % freshAlbum.pages.length;

          const currentPage =
            freshAlbum.pages[pageIndex];

          if (currentPage.layout == null) {
            return await msg.edit({
              content:
                `❌ Page ${pageIndex + 1} has no layout.`,
              embeds: [],
              attachments: [],
              files: [],
              components: []
            });
          }

          let generatedPage;

          try {
            generatedPage = await generateAlbumPage(
              db,
              freshAlbum,
              currentPage,
              pageIndex + 1
            );
          } catch (error) {
            return await msg.edit({
              content: `❌ ${error.message}`,
              embeds: [],
              attachments: [],
              files: [],
              components: []
            });
          }

          return await msg.edit({
            content: null,
            embeds: [generatedPage.embed],
            attachments: [],
            files: [generatedPage.file],
            components: [makeButtons()]
          });
        } catch (error) {
          console.error(
            "[viewalbum] Page update failed:",
            error
          );

          await interaction.followUp({
            content:
              "❌ Could not load this page. Please try again.",
            ephemeral: true
          }).catch(() => {});
        } finally {
          rendering = false;
        }
      });

      collector.on("end", async () => {
        await msg.edit({
          components: []
        }).catch(() => {});
      });
    } catch (error) {
      console.error("[viewalbum]", error);

      await reply({
        content:
          "❌ Could not load your album. Please try again.",
        embeds: [],
        components: []
      }).catch(() => {});
    }
  }
};

module.exports.executeSlash = module.exports.execute;
module.exports.slashExecute = module.exports.execute;
module.exports.slash = module.exports.execute;
module.exports.run = module.exports.execute;