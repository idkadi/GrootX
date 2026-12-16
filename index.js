require("dotenv").config({ path: require("node:path").join(__dirname, ".env") });

const fs = require("fs");
const path = require("path");
const { AsyncLocalStorage } = require("node:async_hooks");

const connectDB = require("./database");
const game = require("./data/game");
const catalogue = require("./utils/cardCatalogue");
const { imagePath } = require("./utils/cardAssets");
const createVoteHandler = require("./utils/voteWebhook");
const cards = catalogue.getSeasonCards(game.currentSeason);

const express = require("express");
const Topgg = require("@top-gg/sdk");
const topggApi = process.env.TOPGG_TOKEN ? new Topgg.Api(process.env.TOPGG_TOKEN) : null;

const {
  Client,
  GatewayIntentBits,
  Partials,
  Collection,
  ActivityType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Message,
  InteractionCollector
} = require("discord.js");

console.log("\n========== CARD LOADING ==========");
console.log(`✅ Season ${game.currentSeason} Cards Loaded: ${cards.length}`);
let missingImages = 0;
for (const season of catalogue.seasons()) {
  for (const card of catalogue.getSeasonCards(season)) {
    const image = imagePath(card);
    if (!/^https?:\/\//i.test(image) && !fs.existsSync(image)) {
      if (missingImages < 10) console.warn(`[ASSET] Missing S${season} card ${card.id}: ${card.image}`);
      missingImages++;
    }
  }
}
if (missingImages) console.warn(`[ASSET] ${missingImages} card artwork files are missing. Existing image paths must be preserved.`);
else console.log("✅ All configured local card artwork found.");
console.log("==================================\n");

// ==========================================
// CLIENT
// ==========================================

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    ...(process.env.ENABLE_MESSAGE_CONTENT === "true" ? [GatewayIntentBits.MessageContent] : [])
  ],

  partials: [
    Partials.Message,
    Partials.Channel,
    Partials.Reaction
  ]
});

client.commands = new Collection();

// ==========================================
// COMMAND LOADING
// ==========================================

const commandsPath = path.join(
  __dirname,
  "commands"
);

const commandFiles = fs
  .readdirSync(commandsPath)
  .filter(file =>
    file.endsWith(".js")
  );

for (const file of commandFiles) {
  const filePath = path.join(
    commandsPath,
    file
  );

  const command = require(filePath);

  if (!command.name) {
    console.log(
      `⚠️ Command file missing name: ${file}`
    );

    continue;
  }

  client.commands.set(
    command.name,
    command
  );
}

// ==========================================
// ONBOARDING ACCESS + LIFETIME WELCOME DM
// ==========================================

const SUPPORT_SERVER = "https://discord.gg/QBYkY6dc46";
const debutContext = new AsyncLocalStorage();
const welcomeQueue = new Map();

let welcomeWorkerRunning = false;
let welcomeBackfillRunning = false;

function debutCommand() {
  const command = client.commands.get("debut");

  if (
    !command ||
    typeof command.hasPlayedBefore !== "function"
  ) {
    throw new Error(
      "Install the patched commands/debut.js before starting GrootX."
    );
  }

  return command;
}

async function playerHasAccess(db, userId) {
  const state = await db
    .collection("debuts")
    .findOne({ userId });

  if (
    state?.completedAt ||
    (state && state.eligible !== true)
  ) {
    return true;
  }

  if (state?.eligible === true) {
    return false;
  }

  const access = db.collection("playerAccess");
  const saved = await access.findOne({ _id: userId });

  if (saved) {
    return saved.status === "legacy";
  }

  // Classify before commands create gameplay records.
  const legacy = await debutCommand()
    .hasPlayedBefore(db, userId);

  try {
    await access.insertOne({
      _id: userId,
      userId,
      status: legacy ? "legacy" : "onboarding",
      firstSeenAt: Date.now()
    });

    return legacy;
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }

    const winner = await access.findOne({
      _id: userId
    });

    return winner?.status === "legacy";
  }
}

const debutNotice =
  "🌱 Welcome to GrootX! Complete your debut before using other commands. " +
  "Use **/debut** or mention me with **debut** to begin.";

async function rejectLockedInteraction(interaction) {
  if (interaction.deferred) {
    return interaction.editReply({
      content: debutNotice,
      components: [],
      embeds: []
    });
  }

  if (interaction.replied) {
    return interaction.followUp({
      content: debutNotice,
      ephemeral: true
    });
  }

  return interaction.reply({
    content: debutNotice,
    ephemeral: true
  });
}

function welcomePayload() {
  const embed = new EmbedBuilder()
    .setColor(0x22c55e)
    .setTitle("🌱 Welcome to the GrootX family!")
    .setDescription(
      "Thank you for playing **GrootX** and being part of our community! " +
      "Whether you are just starting or have been collecting for a while, " +
      "we are glad you are here.\n\n" +
      "Collect Marvel cards, complete books, build albums and share your " +
      "collection with other players.\n\n" +
      "Join our official server for updates, events, trading and support:\n" +
      SUPPORT_SERVER + "\n\n" +
      "New here? Start with **/debut**. Already playing? Use **/help** " +
      "or mention GrootX with **help** to explore the commands."
    )
    .setFooter({
      text: "Thank you for supporting GrootX 💚"
    });

  const row = new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setLabel("Join the GrootX server")
        .setStyle(ButtonStyle.Link)
        .setURL(SUPPORT_SERVER)
    );

  return {
    embeds: [embed],
    components: [row],
    allowedMentions: { parse: [] }
  };
}

async function sendLifetimeWelcome(userId, knownUser) {
  const db = await connectDB();
  const welcomes = db.collection("welcomeMessages");

  // Claim before sending to prevent duplicate lifetime welcomes.
  try {
    await welcomes.insertOne({
      _id: userId,
      userId,
      status: "claimed",
      attemptedAt: Date.now()
    });
  } catch (error) {
    if (error.code === 11000) {
      return;
    }

    throw error;
  }

  try {
    const user =
      knownUser ||
      await client.users.fetch(userId);

    if (user.bot) {
      await welcomes.updateOne(
        { _id: userId },
        {
          $set: {
            status: "bot-skipped"
          }
        }
      );

      return;
    }

    await user.send(welcomePayload());

    await welcomes.updateOne(
      { _id: userId },
      {
        $set: {
          status: "sent",
          sentAt: Date.now()
        }
      }
    );
  } catch (error) {
    // Do not retry an ambiguous send that may have reached Discord.
    // Closed DMs never interrupt commands.
    await welcomes.updateOne(
      { _id: userId },
      {
        $set: {
          status: "failed",
          failedAt: Date.now(),
          errorCode: String(error.code || "UNKNOWN")
        }
      }
    ).catch(() => {});

    console.warn(
      `[WELCOME] Could not welcome ${userId}: ${
        error.code || error.message
      }`
    );
  }
}

function queueWelcome(userId, user) {
  if (
    !/^\d{17,20}$/.test(String(userId)) ||
    user?.bot
  ) {
    return;
  }

  if (!welcomeQueue.has(userId)) {
    welcomeQueue.set(userId, user || null);
  }

  void runWelcomeQueue();
}

async function runWelcomeQueue() {
  if (welcomeWorkerRunning) {
    return;
  }

  welcomeWorkerRunning = true;

  try {
    while (welcomeQueue.size) {
      const [userId, user] =
        welcomeQueue.entries().next().value;

      welcomeQueue.delete(userId);

      try {
        await sendLifetimeWelcome(userId, user);
      } catch (error) {
        console.error(
          "[WELCOME] Queue error",
          error
        );
      }

      // Gradual delivery. Discord.js also handles rate limits.
      await new Promise(resolve =>
        setTimeout(resolve, 1000)
      );
    }
  } finally {
    welcomeWorkerRunning = false;
  }
}

async function backfillWelcomeMessages() {
  if (welcomeBackfillRunning) {
    return;
  }

  welcomeBackfillRunning = true;

  try {
    const db = await connectDB();
    const seen = new Set();

    const sources = [
      "collections",
      "balances",
      "inventory",
      "cooldowns",
      "profiles",
      "wishlists",
      "albums",
      "debuts",
      "referrals",
      "daily",
      "weekly",
      "reminders",
      "voteStreaks",
      "tradePasses",
      "stoneeffects",
      "playerAccess"
    ];

    for (const name of sources) {
      const cursor = db.collection(name).find(
        {
          userId: { $type: "string" }
        },
        {
          projection: { userId: 1 }
        }
      );

      for await (const record of cursor) {
        if (seen.has(record.userId)) {
          continue;
        }

        seen.add(record.userId);

        const done = await db
          .collection("welcomeMessages")
          .findOne(
            { _id: record.userId },
            { projection: { _id: 1 } }
          );

        if (!done) {
          queueWelcome(record.userId);
        }
      }
    }

    console.log(
      `[WELCOME] Checked ${seen.size} existing player IDs.`
    );
  } catch (error) {
    console.error(
      "[WELCOME] Backfill error",
      error
    );
  } finally {
    welcomeBackfillRunning = false;
  }
}

// Main handlers cannot stop independent drop collectors.
// Capture ownership of collectors created inside debut.
const originalMessageCollector =
  Message.prototype.createMessageComponentCollector;

Message.prototype.createMessageComponentCollector =
  function(options) {
    const collector =
      originalMessageCollector.call(this, options);

    collector.grootxDebutOwner =
      debutContext.getStore()?.userId;

    return collector;
  };

const originalInteractionCollect =
  InteractionCollector.prototype.collect;

InteractionCollector.prototype.collect =
  async function(interaction) {
    const key =
      originalInteractionCollect.call(this, interaction);

    if (
      !key ||
      !interaction.user ||
      interaction.user.bot
    ) {
      return key;
    }

    try {
      const db = await connectDB();

      // The player's own tutorial controls bypass the lock.
      if (
        this.grootxDebutOwner === interaction.user.id
      ) {
        return key;
      }

      const modal =
        /^debut_ref_([a-f0-9]{24})_[a-f0-9]{6}$/
          .exec(interaction.customId || "");

      if (modal) {
        const state = await db
          .collection("debuts")
          .findOne({
            userId: interaction.user.id,
            leaseToken: modal[1],
            stage: "referral",
            eligible: true
          });

        if (state && !state.completedAt) {
          return key;
        }
      }

      if (
        await playerHasAccess(db, interaction.user.id)
      ) {
        return key;
      }

      await rejectLockedInteraction(interaction)
        .catch(() => {});

      return null;
    } catch (error) {
      console.error(
        "[ACCESS] Collector check failed",
        error
      );

      if (
        !interaction.deferred &&
        !interaction.replied
      ) {
        await interaction.reply({
          content:
            "❌ Could not check your player status. Please try again.",
          ephemeral: true
        }).catch(() => {});
      }

      return null;
    }
  };

// ==========================================
// BOT STATUS
// ==========================================

function updateBotStatus() {
  try {
    const serverCount =
      client.guilds.cache.size;

    const playerCount =
      client.guilds.cache.reduce(
        (total, guild) =>
          total + (guild.memberCount || 0),
        0
      );

    client.user.setPresence({
      activities: [
        {
          name:
            `${playerCount} Heroes • ${serverCount} Servers`,
          type: ActivityType.Watching
        }
      ],
      status: "online"
    });

    console.log(
      `✅ Status updated: ${playerCount} Heroes • ${serverCount} Servers`
    );
  } catch (err) {
    console.error(
      "❌ Status update error:",
      err
    );
  }
}

// ==========================================
// REMINDER CHECKER
// ==========================================

async function startReminderChecker(client) {
  const db = await connectDB();

  const remindersCol =
    db.collection("reminders");

  const cooldownsCol =
    db.collection("cooldowns");

  setInterval(async () => {
    try {
      const now = Date.now();

      const reminders = await remindersCol
        .find({ enabled: true })
        .toArray();

      for (const reminder of reminders) {
        let cooldownDoc = null;
        let cooldownTime = 0;

        if (reminder.type === "drop") {
          cooldownDoc = await cooldownsCol
            .findOne({
              userId: reminder.userId,
              type: "drop"
            });

          cooldownTime = 12 * 60 * 1000;
        } else if (reminder.type === "pickup") {
          cooldownDoc = await cooldownsCol
            .findOne({
              userId: reminder.userId,
              type: "pickup"
            });

          cooldownTime = 4 * 60 * 1000;
        } else if (reminder.type === "vote") {
          cooldownDoc = await cooldownsCol
            .findOne({
              userId: reminder.userId,
              type: "vote"
            });

          cooldownTime = 12 * 60 * 60 * 1000;
        } else if (reminder.type === "daily") {
          cooldownDoc = await db
            .collection("daily")
            .findOne({
              userId: reminder.userId
            });

          cooldownTime = 24 * 60 * 60 * 1000;
        } else if (reminder.type === "weekly") {
          cooldownDoc = await cooldownsCol.findOne({ type: "weekly", userId: reminder.userId });
          const legacyWeekly = await db.collection("weekly").findOne({ userId: reminder.userId });
          if (Number(new Date(legacyWeekly?.timestamp || 0)) > Number(new Date(cooldownDoc?.timestamp || 0))) cooldownDoc = legacyWeekly;

          cooldownTime = 7 * 24 * 60 * 60 * 1000;
        }

        if (!cooldownDoc?.timestamp) {
          continue;
        }

        if (cooldownDoc.notified === true) {
          continue;
        }

        if ((reminder.type === "drop" || reminder.type === "pickup") && cooldownDoc.expiresAt == null) {
          const effect = await db.collection("stoneeffects").findOne({ userId: reminder.userId });
          if (Number(new Date(effect?.timeUntil || 0)) > now) cooldownTime /= 2;
        }
        const ready = now >= (cooldownDoc.expiresAt ?? (Number(new Date(cooldownDoc.timestamp)) + cooldownTime));

        if (!ready) {
          continue;
        }

        try {
          const user = await client.users.fetch(
            reminder.userId
          );

          await user.send(
            `🔔 Your **${reminder.type}** cooldown is over!`
          );

          if (
            reminder.type === "daily"
          ) {
            await db.collection(reminder.type)
              .updateOne(
                { userId: reminder.userId, timestamp: cooldownDoc.timestamp },
                {
                  $set: { notified: true }
                }
              );
          } else {
            if (reminder.type === "weekly") await db.collection("weekly").updateOne(
              { userId: reminder.userId, timestamp: cooldownDoc.timestamp }, { $set: { notified: true } }
            );
            await cooldownsCol.updateOne(
              {
                userId: reminder.userId,
                type: reminder.type,
                timestamp: cooldownDoc.timestamp
              },
              {
                $set: { notified: true }
              }
            );
          }
        } catch (err) {
          console.log(
            `Could not DM ${reminder.userId}: ${err.message}`
          );
        }
      }
    } catch (err) {
      console.error(
        "❌ Reminder checker error:",
        err
      );
    }
  }, 60 * 1000);
}

// ==========================================
// SAFE PREFIX ERROR
// ==========================================

async function safeSendError(message) {
  try {
    if (!message.guild) {
      await message.reply(
        "❌ An error occurred while executing this command."
      ).catch(() => {});

      return;
    }

    const me = message.guild.members.me;
    const perms = message.channel.permissionsFor(me);

    if (
      !perms ||
      !perms.has([
        "ViewChannel",
        "SendMessages"
      ])
    ) {
      return;
    }

    await message.reply(
      "❌ An error occurred while executing this command."
    ).catch(async () => {
      await message.channel.send(
        "❌ An error occurred while executing this command."
      ).catch(() => {});
    });
  } catch (err) {
    console.error(
      "❌ Could not send error message:",
      err
    );
  }
}

// ==========================================
// SAFE SLASH ERROR
// ==========================================

async function safeSlashError(interaction) {
  const content =
    "❌ An error occurred while executing this command.";

  try {
    if (interaction.deferred) {
      await interaction.editReply({ content });
    } else if (interaction.replied) {
      await interaction.followUp({
        content,
        ephemeral: true
      });
    } else {
      await interaction.reply({
        content,
        ephemeral: true
      });
    }
  } catch (error) {
    console.error(
      "❌ Could not send slash error:",
      error
    );
  }
}

// ==========================================
// FIND COMMAND
// ==========================================

function findCommand(commandName) {
  return (
    client.commands.get(commandName) ||
    client.commands.find(
      cmd =>
        cmd.aliases &&
        cmd.aliases.includes(commandName)
    )
  );
}

// ==========================================
// READY
// ==========================================

client.once("clientReady", async () => {
  try {
    await connectDB();

    debutCommand();
    void backfillWelcomeMessages();

    console.log(
      `${client.user.tag} is online!`
    );

    await updateTopggStats();

    setInterval(
      updateTopggStats,
      30 * 60 * 1000
    );

    updateBotStatus();

    setInterval(
      updateBotStatus,
      5 * 60 * 1000
    );

    // Uses the reviewed scheduler and the same card/event rules as manual drops.
    // Set ENABLE_AUTODROPS=true in .env to enable its 90-minute timer.
    if (process.env.ENABLE_AUTODROPS === "true") {
      try { await require("./systems/autoDrop")(client); }
      catch (error) { console.error("[AUTODROP] Scheduler failed:", error.message); }
    } else {
      console.log("⏸️ Automatic drops paused; manual /drop remains available.");
    }
    await startReminderChecker(client);
    startTopggWebhook(client);
  } catch (error) {
    console.error("[STARTUP] Initialization failed:", error.code || error.message);
    await client.destroy();
    await connectDB.close();
    process.exitCode = 1;
  }
});

// ==========================================
// GUILD EVENTS
// ==========================================

client.on("guildCreate", () => {
  updateBotStatus();
  updateTopggStats();
});

client.on("guildDelete", () => {
  updateBotStatus();
  updateTopggStats();
});

// ==========================================
// PREFIX / MENTION COMMANDS
// ==========================================

client.on("messageCreate", async message => {
  try {
    if (message.author.bot) {
      return;
    }

    const content =
      String(message.content || "").trim();

    if (!content) {
      return;
    }

    const db = await connectDB();

    const guildPrefix = message.guild
      ? await db.collection("prefixes").findOne({
          guildId: message.guild.id
        })
      : null;

    const PREFIX =
      guildPrefix?.prefix || "!";

    const mentionRegex =
      new RegExp(`^<@!?${client.user.id}>\\s*`);

    let text;

    if (content.startsWith(PREFIX)) {
      text = content.slice(PREFIX.length).trim();
    } else if (mentionRegex.test(content)) {
      text = content
        .replace(mentionRegex, "")
        .trim();
    } else {
      return;
    }

    queueWelcome(
      message.author.id,
      message.author
    );

    const allowed = await playerHasAccess(
      db,
      message.author.id
    );

    const args =
      text ? text.split(/\s+/) : [];

    const commandName =
      (args.shift() || "").toLowerCase();

    const command = commandName
      ? findCommand(commandName)
      : null;

    if (
      !allowed &&
      command?.name !== "debut"
    ) {
      return await message.reply({
        content: debutNotice,
        allowedMentions: {
          repliedUser: false
        }
      });
    }

    if (!commandName) {
      return await message.reply({
        content:
          `👋 My prefix here is \`${PREFIX}\`.\n` +
          `Use \`${PREFIX}help\`, **/help**, ` +
          "or mention me with **help**.",

        allowedMentions: {
          repliedUser: false
        }
      });
    }

    if (!command) {
      return;
    }

    try {
      if (command.name === "debut") {
        await debutContext.run(
          { userId: message.author.id },
          () => command.execute(
            message,
            args,
            client
          )
        );
      } else {
        await command.execute(
          message,
          args,
          client
        );
      }
    } catch (error) {
      console.error("[COMMAND]", error);
      await safeSendError(message);
    }
  } catch (error) {
    console.error(
      "❌ messageCreate error:",
      error
    );

    await safeSendError(message);
  }
});

// ==========================================
// INTERACTIONS
// ==========================================

client.on("interactionCreate", async interaction => {
  try {
    if (
      interaction.user &&
      !interaction.user.bot
    ) {
      queueWelcome(
        interaction.user.id,
        interaction.user
      );
    }

    if (interaction.isChatInputCommand()) {
      const command = findCommand(
        interaction.commandName
      );

      // Acknowledge before database and image work.
      if (!interaction.deferred && !interaction.replied) await interaction.deferReply();

      // Support older handlers that call reply() directly.
      const initialReply =
        interaction.reply.bind(interaction);

      interaction.reply = async payload => {
        if (
          interaction.deferred &&
          !interaction.replied
        ) {
          const data =
            typeof payload === "string"
              ? { content: payload }
              : { ...payload };

          delete data.ephemeral;
          delete data.fetchReply;

          return interaction.editReply(data);
        }

        if (interaction.replied) {
          return interaction.followUp(payload);
        }

        return initialReply(payload);
      };

      const db = await connectDB();

      const allowed = await playerHasAccess(
        db,
        interaction.user.id
      );

      if (
        !allowed &&
        command?.name !== "debut"
      ) {
        return await rejectLockedInteraction(
          interaction
        );
      }

      if (!command) {
        return await interaction.editReply(
          "❌ Unknown slash command."
        );
      }

      const handler = [
        command.execute,
        command.executeSlash,
        command.slashExecute,
        command.slash
      ].find(fn =>
        typeof fn === "function"
      );

      if (!handler) {
        return await interaction.editReply(
          "❌ This command has no slash handler yet. " +
          "Mention me with the command instead."
        );
      }

      const invoke = () =>
        handler === command.execute
          ? handler.call(
              command,
              interaction,
              [],
              client
            )
          : handler.call(
              command,
              interaction,
              client
            );

      if (command.name === "debut") {
        await debutContext.run(
          { userId: interaction.user.id },
          invoke
        );
      } else {
        await invoke();
      }

      return;
    }

    // Other menus and modal submissions use collectors.
    if (!interaction.isButton()) {
      return;
    }

    if (
      interaction.customId.startsWith("battle_accept_") ||
      interaction.customId.startsWith("battle_decline_")
    ) {
      return;
    }

    const battle =
      client.commands.get("battle");

    if (
      interaction.customId.startsWith("battle_") &&
      typeof battle?.handleButton === "function"
    ) {
      const db = await connectDB();

      if (
        !(await playerHasAccess(
          db,
          interaction.user.id
        ))
      ) {
        return await rejectLockedInteraction(
          interaction
        );
      }

      return await battle.handleButton(
        interaction
      );
    }
  } catch (error) {
    console.error(
      "❌ Interaction error:",
      error
    );

    await safeSlashError(interaction);
  }
});

// ==========================================
// PROCESS ERRORS
// ==========================================

process.on("unhandledRejection", err => {
  console.error(
    "UNHANDLED REJECTION:",
    err
  );
});

process.on("uncaughtException", err => {
  console.error(
    "UNCAUGHT EXCEPTION:",
    err
  );
});

// ==========================================
// TOP.GG STATS
// ==========================================

async function updateTopggStats() {
  if (!topggApi) return;
  try {
    const serverCount =
      client.guilds.cache.size;

    await topggApi.postStats({
      serverCount
    });

    console.log(
      `✅ Top.gg updated: ${serverCount} servers`
    );
  } catch (err) {
    console.error(
      "❌ Top.gg update failed:",
      err
    );
  }
}

// ==========================================
// TOP.GG WEBHOOK
// ==========================================

function startTopggWebhook(client) {
  if (!process.env.TOPGG_WEBHOOK_AUTH) {
    console.warn("[VOTE] Webhook paused: set TOPGG_WEBHOOK_AUTH and the same Authorization value in Top.gg.");
    return null;
  }
  const app = express();
  app.use(express.json({ limit: "32kb" }));
  app.post("/topgg", createVoteHandler({ client, connectDB,
    classify: playerHasAccess, queueWelcome }));
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be an integer from 1 to 65535.");
  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`✅ Top.gg webhook running on port ${port}`);
  });
  server.on("error", error => console.error("[VOTE] Webhook server error:", error.code || error.message));
  return server;
}

// ==========================================
// LOGIN
// ==========================================

const botToken = process.env.TOKEN || process.env.DISCORD_TOKEN || process.env.BOT_TOKEN;
if (!botToken) {
  console.error("[STARTUP] Set TOKEN (or DISCORD_TOKEN) in .env.");
  process.exitCode = 1;
} else {
  client.login(botToken).catch(error => {
    console.error("[STARTUP] Discord login failed:", error.code || error.name);
    process.exitCode = 1;
  });
}