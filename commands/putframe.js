const { recordQuest } = require("../utils/mythicalQuest");
const fs = require("fs");
const path = require("path");
const { SlashCommandBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, EmbedBuilder } = require("discord.js");
const connectDB = require("../database");
const frames = require("../data/frames");

class FrameError extends Error {}

const emptyFrame = {
  $or: [
    { frameId: { $exists: false } },
    { frameId: null },
    { frameId: "" }
  ]
};

module.exports = {
  name: "placeframe",
  aliases: ["putframe", "applyframe"],

  data: new SlashCommandBuilder()
    .setName("placeframe")
    .setDescription(
      "Apply an unused custom frame to an owned card."
    )
    .addStringOption(option =>
      option
        .setName("cardcode")
        .setDescription("Owned card code")
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName("framecode")
        .setDescription("Purchased 6-character frame code")
        .setRequired(true)
    ),

  async execute(message, args = []) {
    const slash =
      typeof message.isChatInputCommand === "function" &&
      message.isChatInputCommand();

    const userId = (
      slash ? message.user : message.author
    ).id;

    let preview;
    let committed = false;
    const reply = content => {
      if (preview) return preview.edit({ content, components: [], embeds: [], attachments: [] });
      const payload = {
        content,
        allowedMentions: {
          parse: [],
          repliedUser: false
        }
      };

      return slash
        ? message.editReply(payload)
        : message.reply(payload);
    };

    let session;

    try {
      if (slash && !message.deferred && !message.replied) {
        await message.deferReply();
      }

      if (!slash && args.length !== 2) {
        return await reply(
          "❌ Use: `!placeframe <cardcode> <framecode>`\n" +
          "Example: `!placeframe abc123 XYZ789`"
        );
      }

      const cardCode = String(
        slash
          ? message.options.getString("cardcode", true)
          : args[0]
      ).trim().toLowerCase();

      const frameCode = String(
        slash
          ? message.options.getString("framecode", true)
          : args[1]
      ).trim().toUpperCase();

      if (
        !cardCode ||
        !/^[A-Z0-9]{6}$/.test(frameCode)
      ) {
        return await reply(
          "❌ Enter a card code and a valid " +
          "6-character frame code."
        );
      }

      const db = await connectDB();

      // Use the MongoClient that owns this database.
      if (
        !db.client ||
        typeof db.client.startSession !== "function"
      ) {
        throw new Error(
          "database.js must return a MongoDB Db " +
          "with its client available for sessions."
        );
      }

      const cards = db.collection("collections");
      const inventory = db.collection("frameInventory");
      async function validate(session) {
        const owned = await cards.findOne(
          {
            userId,
            code: cardCode
          },
          { session }
        );

        if (!owned) {
          throw new FrameError(
            "❌ You don't own that card code."
          );
        }

        const seasonMatch = String(owned.season ?? owned.cardSeason ?? 0)
          .trim().toLowerCase().match(/^(?:s|season[ _-]*)?(\d+)$/);
        if (!seasonMatch) throw new FrameError("❌ Invalid card season. Your frame was not consumed.");
        const catalog = require(`../data/season${Number(seasonMatch[1])}`);
        const candidates = catalog.filter(card => String(card.id) === String(owned.cardId));
        const eventKey = value => String(value ?? "").trim().toLowerCase();
        const definition = candidates.find(card => eventKey(card.event) === eventKey(owned.event)) ||
          (!owned.event && candidates.length === 1 ? candidates[0] : null);
        if (!definition || definition.preRendered || owned.event || definition.frameable !== true || definition.event || ["special", "mythical"].includes(String(definition.tier).toLowerCase())) {
          throw new FrameError("❌ This card cannot equip custom frames. Your frame was not consumed.");
        }

        if (
          owned.frameId != null &&
          String(owned.frameId) !== ""
        ) {
          throw new FrameError(
            "❌ This card already has a custom frame. " +
            "Your unused frame was not consumed."
          );
        }

        const item = await inventory.findOne(
          {
            userId,
            code: frameCode
          },
          { session }
        );

        if (!item) {
          throw new FrameError(
            "❌ You don't own that frame code."
          );
        }

        if (item.used !== false) {
          throw new FrameError(
            "❌ This frame code is already used " +
            "or unavailable."
          );
        }

        const matches = Array.isArray(frames)
          ? frames.filter(frame =>
              frame.id != null &&
              item.frameId != null &&
              String(frame.id) === String(item.frameId)
            )
          : [];

        if (matches.length !== 1) {
          throw new FrameError(
            "❌ This frame's catalog entry is " +
            "missing or ambiguous."
          );
        }

        const frame = matches[0];

        if (
          typeof frame.image !== "string" ||
          !fs.existsSync(
            path.resolve(__dirname, "..", frame.image)
          )
        ) {
          throw new FrameError(
            "❌ This frame's image is unavailable. " +
            "Your frame was not consumed."
          );
        }

        return { owned, item, frame, definition, season: Number(seasonMatch[1]) };
      }

      const initial = await validate();
      const renderCard = require("../utils/renderCard");
      const sample = await renderCard(
        initial.definition, initial.owned.serial ?? initial.owned.serialNumber ?? "?",
        { ...initial.owned, season: initial.season, frameId: initial.frame.id }
      );
      const payload = {
        embeds: [new EmbedBuilder()
          .setTitle("Frame preview")
          .setColor(0x9461ef)
          .setDescription(`**${initial.frame.name}** \`${frameCode}\`  →  **${initial.definition.name}** \`${cardCode}\`\nConfirm to use this frame on the card.`)
          .setImage("attachment://preview.png")
          .setFooter({ text: "Expires in 60 seconds" })],
        files: [{ attachment: sample, name: "preview.png" }],
        components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("pf_yes").setLabel("Apply frame").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("pf_no").setLabel("Cancel").setStyle(ButtonStyle.Secondary)
        )],
        allowedMentions: { parse: [], repliedUser: false }
      };
      preview = slash ? await message.editReply(payload) : await message.reply(payload);
      const click = await preview.awaitMessageComponent({
        time: 60000,
        filter: i => {
          if (!["pf_yes", "pf_no"].includes(i.customId)) return false;
          if (i.user.id === userId) return true;
          i.reply({ content: "Only the card owner can confirm.", ephemeral: true }).catch(() => {});
          return false;
        }
      }).catch(error => {
        if (error.code === "InteractionCollectorError") return null;
        throw error;
      });
      if (!click) return await reply("Preview expired. Your frame was not used.");
      await click.deferUpdate();
      if (click.customId !== "pf_yes") return await reply("Cancelled. Your frame was not used.");
      await preview.edit({ components: [] });

      session = db.client.startSession();
      await session.withTransaction(
        async () => {
          const { owned, item, frame, season } = await validate(session);
          if (String(owned._id) !== String(initial.owned._id) ||
              String(item._id) !== String(initial.item._id) ||
              String(owned.cardId) !== String(initial.owned.cardId) ||
              season !== initial.season || frame.id !== initial.frame.id ||
              (owned.serial ?? owned.serialNumber) !== (initial.owned.serial ?? initial.owned.serialNumber)) {
            throw new FrameError("The card or frame changed. Please preview it again.");
          }

          const consumed = await inventory.updateOne(
            {
              _id: item._id,
              userId,
              used: false
            },
            {
              $set: {
                used: true,
                usedAt: Date.now(),
                cardCode: owned.code,
                appliedTo: owned.code
              }
            },
            { session }
          );

          if (!consumed.matchedCount) {
            throw new FrameError(
              "❌ This frame changed. Please try again."
            );
          }

          // Works with all seasons and events because
          // the exact owned card is identified by its code.
          const applied = await cards.updateOne(
            {
              _id: owned._id,
              userId,
              ...emptyFrame
            },
            {
              $set: {
                frameId: frame.id
              }
            },
            { session }
          );

          if (!applied.matchedCount) {
            throw new FrameError(
              "❌ This card changed. Please try again."
            );
          }
          await recordQuest(db, userId, "frames", String(item._id), { session });
        },
        {
          readConcern: { level: "snapshot" },
          writeConcern: { w: "majority" }
        }
      );

      committed = true;
      await reply(`✅ Applied **${initial.frame.name}** to **${initial.definition.name}** · \`!view ${cardCode}\``);
    } catch (error) {
      console.error("[placeframe]", error);

      const content =
        committed ? "Frame applied successfully. Check your card with !view." :
        error instanceof FrameError
          ? error.message
          : "❌ Could not finish applying the frame. " +
            "Check the card and frame inventory before retrying.";

      if (
        slash &&
        !message.deferred &&
        !message.replied
      ) {
        await message.reply({
          content,
          allowedMentions: { parse: [] }
        }).catch(() => {});
      } else {
        await reply(content).catch(() => {});
      }
    } finally {
      if (session) {
        await session.endSession().catch(() => {});
      }
    }
  }
};

module.exports.executeSlash = module.exports.execute;
module.exports.slashExecute = module.exports.execute;
module.exports.slash = module.exports.execute;
module.exports.run = module.exports.execute;