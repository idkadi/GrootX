# Apply the startup and slash patch

This patch is for the previously delivered GrootX_Code_Update package. Merge
ALL included paths into your bot project, including the updated claimvote
command and the two shared vote helpers. Replacing only index.js/database.js
would leave required dependencies missing.

## Environment on the VPS

Keep your existing .env, including TOKEN and TOPGG_TOKEN. Do not upload it to
Git or chat. Add/update:

```
MONGO_URI="your Atlas connection string with the rotated password"
MONGO_DB_NAME=grootx
ENABLE_AUTODROPS=true
```

The uploaded old database.js contained a real embedded password. Rotate that
Atlas database user's password, then put the updated URI in MONGO_URI privately.
No password or connection string from that file is included in this patch.
The original database name, grootx, is preserved unless MONGO_DB_NAME overrides it.
The connection is shared across simultaneous requests and still exposes
MongoDB sessions through db.client.

The corrected systems/autoDrop.js is included. Set ENABLE_AUTODROPS=true to
resume the 90-minute schedule. The first automatic cycle is 90 minutes after
startup; manual /drop still works immediately. Set the flag false to pause it.

For automatic Top.gg vote rewards, also configure:

```
TOPGG_WEBHOOK_AUTH="a private secret matching the webhook Authorization setting"
```

Set exactly the same value in Top.gg's webhook Authorization field. The existing
/topgg path and PORT (default 3000) remain. Without that secret, the webhook
listener is paused; /claimvote still works if TOPGG_TOKEN is configured. Manual
and webhook claims share a transaction, cooldown and the existing streak
milestones. This prevents double payment and preserves milestones 5/10/15/20/30.

For ordinary !prefix commands, ENABLE_MESSAGE_CONTENT=true is optional and
should only be set if Message Content Intent is enabled/approved for the app
in the Developer Portal. Slash commands and bot mentions do not need that flag.
It is off by default to avoid requesting a disallowed privileged intent.

## Deploy slash commands

Run these commands from the bot project root on the VPS:

```bash
node scripts/register-commands.js --global --dry-run
node scripts/register-commands.js --global
```

The first command validates definitions without a Discord API write. The second
replaces the application's global command definitions using the existing TOKEN.
The application ID is discovered from that token automatically; an existing
CLIENT_ID, APPLICATION_ID or DISCORD_APPLICATION_ID is also supported. --global
explicitly ignores any GUILD_ID in .env, so deployment covers all servers.

Expected success: Registered 88 commands globally.

For one test server instead, use:

```bash
node scripts/register-commands.js --guild YOUR_SERVER_ID
```

This only changes that server's commands. A global registration does not remove
old test-server command registrations. Users may need to reopen Discord's slash
menu before refreshed definitions are visible.

## Restart

If using PM2:

```bash
pm2 list
pm2 restart YOUR_BOT_PROCESS_NAME --update-env
pm2 logs YOUR_BOT_PROCESS_NAME --lines 50
```

Replace YOUR_BOT_PROCESS_NAME with the exact name shown by pm2 list. Keep the
same start script/cwd you already use. If managing the bot directly, restart
with node index.js instead.

Then check /ping, /info, /collection and /drop. Confirm an S0 burn menu appears
and cancel it first. Startup should report the current season from data/game.js
and that the automatic-drop system started (if the flag is true). Missing asset warnings indicate that the
existing images/fonts must be retained at their database paths.

## Validation and remaining limits

41 local regression/integration tests passed, including mocked entry-point
startup and slash dispatch, database connection sharing/retry, webhook auth,
manual/webhook deduplication and streak milestones. Tests use real Discord.js
builders and Canvas rendering, with substitute database/network clients and
fixture artwork. No production login, database access, API registration or
message delivery was performed. Automatic-drop rendering/claiming, event expiry, capped rewards and duplicate
timer prevention were tested locally. Original artwork/font appearance still needs a server check.
