"use strict";
const connectDB = require("../database");
const frames = require("../data/frames");
module.exports = {
  name: "removeframe", aliases: ["unframe"],
  async execute(message, args = []) {
    const cardCode = args[0]?.toLowerCase();
    if (!cardCode) return message.reply("❌ Use: !removeframe <cardcode>");
    const userId = message.author.id;
    const db = await connectDB();
    const session = db.client.startSession();
    let frameName, frameCode;
    try {
      await session.withTransaction(async () => {
        const cards = db.collection("collections"), inventory = db.collection("frameInventory");
        const owned = await cards.findOne({ userId, code: cardCode }, { session });
        if (!owned) throw new Error("You don't own that card.");
        if (owned.frameId == null || owned.frameId === "") throw new Error("This card has no custom frame equipped.");
        const matches = await inventory.find({ userId, used: true, $or: [{ cardCode: owned.code }, { appliedTo: owned.code }] }, { session }).toArray();
        if (matches.length > 1) throw new Error("Multiple frame items reference this card; ask the owner to inspect it.");
        const frame = matches[0];
        const removed = await cards.updateOne({ _id: owned._id, userId, frameId: owned.frameId }, { $unset: { frameId: "" } }, { session });
        if (!removed.modifiedCount) throw new Error("The card changed. Please retry.");
        if (frame) {
          const released = await inventory.updateOne({ _id: frame._id, userId, used: true },
            { $set: { used: false }, $unset: { cardCode: "", appliedTo: "", usedAt: "" } }, { session });
          if (!released.modifiedCount) throw new Error("The frame changed. Please retry.");
        }
        frameName = frames.find(f => String(f.id) === String(owned.frameId))?.name || "Frame";
        frameCode = frame?.code;
      });
    } catch (error) { return message.reply(`❌ ${error.message}`); }
    finally { await session.endSession(); }
    return message.reply(`✅ Removed **${frameName}** from \`${cardCode}\`. Its default design is restored.\n` +
      (frameCode ? `Frame \`${frameCode}\` is available again.` : "No matching frame inventory item was found; ask the owner to check this legacy record."));
  }
};


module.exports = require("../utils/commandRuntime")(module.exports, { legacy: true });
