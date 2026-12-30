"use strict";

const fs = require("node:fs");
const path = require("node:path");

const CAMPAIGN = "infinity-gala-2026";
const INVITE_URL = "https://discord.gg/brSXHJaHcp";
const PLANNER_NAME = "infinity-gala-planner.webp";

// Call once at startup, then queue the Discord User after they use GrootX.
// Uses the existing native MongoDB connection; no extra packages are needed.
module.exports = function createGalaInviteQueue(connectDB, options = {}) {
  const logger = options.logger || console;
  const spacingMs = options.spacingMs ?? 1000;
  const plannerPath = options.plannerPath || process.env.GALA_PLANNER_PATH ||
    path.join(__dirname, "..", "images", PLANNER_NAME);
  const enabled = options.enabled ??
    (process.env.GALA_INVITES_ENABLED !== "false");

  let planner;
  if (enabled) {
    try {
      planner = fs.readFileSync(plannerPath);
      if (!planner.length) throw new Error("Planner file is empty");
    } catch (error) {
      logger.warn("[GALA] Invitations disabled: planner could not be loaded.", error.message);
    }
  }

  const attempted = new Set();
  const pending = new Map();
  let tail = Promise.resolve();
  let nextSendAt = 0;

  function payload() {
    return {
      embeds: [{
        color: 0xef3232,
        title: "✉️ You're invited to the GrootX Infinity Gala!",
        description: [
          "Celebrate New Year's Eve with **GrootX Hub**! ✨",
          "",
          "📅 **December 31**",
          "🎬 Movie Night",
          "🧠 The Infinity Quiz",
          "🏆 The Infinity Awards",
          "🎮 After Party",
          "",
          "Your gala planner is below. Come celebrate with the community!",
          "",
          `**Join the gala:** ${INVITE_URL}`
        ].join("\n"),
        image: { url: `attachment://${PLANNER_NAME}` },
        footer: { text: "GrootX Hub • See you at the gala!" }
      }],
      files: [{ attachment: planner, name: PLANNER_NAME }],
      components: [{
        type: 1,
        components: [{
          type: 2,
          style: 5,
          label: "Join the Infinity Gala",
          url: INVITE_URL
        }]
      }],
      allowedMentions: { parse: [] }
    };
  }

  async function deliver(user, userId) {
    const db = await connectDB();
    const invitations = db.collection("galaInvites");
    const invitationId = `${CAMPAIGN}:${userId}`;

    try {
      // The built-in unique _id index prevents sends by other processes too.
      // Keep this record permanently: never expire or delete it for retries.
      const claim = await invitations.insertOne({
        _id: invitationId,
        userId,
        campaign: CAMPAIGN,
        status: "claimed",
        attemptedAt: Date.now()
      }, { writeConcern: { w: "majority" } });

      if (!claim.acknowledged) {
        throw new Error("MongoDB did not acknowledge the gala invitation claim");
      }
    } catch (error) {
      if (Number(error.code) === 11000) {
        attempted.add(userId);
        return false;
      }
      // No DM is attempted without a confirmed database claim.
      throw error;
    }

    attempted.add(userId);

    const waitMs = Math.max(0, nextSendAt - Date.now());
    if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs));
    nextSendAt = Date.now() + spacingMs;

    let sentMessage;
    try {
      sentMessage = await user.send(payload());
    } catch (error) {
      // Closed DMs and ambiguous send failures are final for this campaign.
      // Retrying could deliver the same invitation twice.
      await invitations.updateOne({ _id: invitationId }, {
        $set: {
          status: "failed",
          failedAt: Date.now(),
          errorCode: String(error.code || "UNKNOWN")
        }
      }).catch(updateError => logger.warn("[GALA] Could not record DM failure.", updateError.message));

      logger.warn(`[GALA] Could not invite ${userId}: ${error.code || error.message}`);
      return false;
    }

    // A bookkeeping failure must never turn a delivered DM into a retry.
    await invitations.updateOne({ _id: invitationId }, {
      $set: {
        status: "sent",
        sentAt: Date.now(),
        messageId: sentMessage?.id || null
      }
    }).catch(error => logger.warn("[GALA] DM sent; status update failed.", error.message));

    return true;
  }

  return function queueGalaInvite(user) {
    if (!enabled || !planner || !user || user.bot ||
        typeof user.send !== "function" || !/^\d{17,20}$/.test(String(user.id))) {
      return Promise.resolve(false);
    }

    const userId = String(user.id);
    if (attempted.has(userId)) return Promise.resolve(false);
    if (pending.has(userId)) return pending.get(userId);

    // Delivery runs independently of command execution, one user at a time.
    const task = tail
      .then(() => deliver(user, userId))
      .catch(error => {
        logger.warn(`[GALA] Invitation queue error for ${userId}: ${error.message}`);
        return false;
      })
      .finally(() => pending.delete(userId));

    pending.set(userId, task);
    tail = task;
    return task;
  };
};
