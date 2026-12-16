# Startup patch validation

41 local tests passed, 0 failed, skipped or cancelled. The seven runtime files
in this patch passed checks for undefined variables, unreachable code and
duplicate object keys.

Tests cover loading all 88 commands, slash acknowledgment, startup with
autodrops enabled or disabled, shared/retryable database connections, webhook
authorization, shared vote cooldowns/streaks and global/server slash scopes.

Autodrop tests exercise real PNG rendering with fixture images, current-season
event selection, exclusion of expired events, rewards capped at 99 per claim,
duplicate claim prevention and duplicate timer prevention. The scheduler uses
the same shared event rates as manual drops: Winter 1% while active.

Real Discord.js builders and node-canvas were used. Database, login and network
services were substituted. No production credentials, production database
connection, Discord messages or command registration were used. Original
production assets, permissions and MongoDB concurrency still need a server check.
