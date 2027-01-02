# GrootX Infinity Gala invitation

Players receive one gala DM after using GrootX. It includes the planner and a **Join the Infinity Gala** button pointing to https://discord.gg/brSXHJaHcp.

## Install

1. Copy `systems/galaInvite.js` and `images/infinity-gala-planner.webp` into those folders in your bot project.
2. Apply `index.gala.patch` from the bot project root:

   ```bash
   git apply --check index.gala.patch
   git apply index.gala.patch
   ```

   The patch was checked against your saved December 16 `index.js`. If the check fails because your current file changed, make the three additions below instead. A full older `index.js` is intentionally not bundled.

3. Restart your running bot using your usual PM2 process name. No slash-command deployment or new npm package is required.

## The three index.js additions

After your existing database import:

```js
const connectDB = require("./database");
const queueGalaInvite = require("./systems/galaInvite")(connectDB);
```

In the `messageCreate` handler, immediately after resolving `command` from `commandName`, before checking the debut access restriction:

```js
if (command || !commandName) {
  void queueGalaInvite(message.author);
}
```

In the `interactionCreate` handler, inside the existing non-bot-user condition that calls `queueWelcome`:

```js
if (interaction.user && !interaction.user.bot) {
  queueWelcome(interaction.user.id, interaction.user);
  void queueGalaInvite(interaction.user);
}
```

This covers recognized prefix/mention commands, a bare bot mention, slash commands, and GrootX buttons/menus. Ordinary messages and unrecognized prefix commands do not trigger a gala DM. The existing welcome backfill never triggers gala invitations.

## Once per user

The `galaInvites` collection is created automatically. Each user has a unique `_id` for `infinity-gala-2026`, shared across servers and processes and retained after restarts. The bot claims that record **before** attempting a DM. It keeps the claim even if DMs are closed, a send times out, or recording the result fails. Delivery is therefore at most one attempt per user; a crash after claiming can leave a user without an invitation. Do not delete these records or add a TTL index.

DMs are queued at most once per second per bot process, and discord.js handles its own rate limits. Delivery and database errors stay separate from command execution. No users are contacted just by importing this helper, and there is no bulk send to inactive users.

The planner is attached from the bundled local image. It does not rely on the expiring Discord CDN link. The gala DM is separate from the existing lifetime welcome DM.

## Turn it off after the event

Add this to `.env` and restart the bot:

```dotenv
GALA_INVITES_ENABLED=false
```

The saved once-per-user records remain intact. Optionally set `GALA_PLANNER_PATH` to an absolute path if the planner lives elsewhere.

## Validation

Run the included offline checks from the project root with `node --test tests/infinity-gala.test.js`.

Verified offline: repeated use, parallel queue calls, competing bot processes sharing the same ledger, process restart, closed DMs, database outages, status-write failure after delivery, bots, invalid users, missing planner, and the off switch. No live Discord DMs or MongoDB production writes were made while building this package.

API references: [discord.js message options](https://discord.js.org/docs/packages/discord.js/14.18.0/MessageCreateOptions:Interface), [MongoDB insertOne and unique IDs](https://www.mongodb.com/docs/manual/reference/method/db.collection.insertone/).
