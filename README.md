# GrootX database and event update

This package contains replacements for the supplied `commands`, `utils` and
`data` folders, plus regression tests and a slash registration script.

## Install in a test copy first

1. Back up the bot project and database. Merge these folders into a test copy
   of your project; preserve your existing `database.js`, entry point, package
   files, environment variables, images and fonts. None are bundled here.
2. Keep the current artwork and frame files in their existing locations.
   `image` now points to raw artwork, and every preview uses the renderer.
   Do not move artwork into new folders without changing its database paths.
3. The MongoDB connection must expose `db.client.startSession()` and support
   transactions, as already required by the supplied burn/daily/trade code.
4. Re-register slash commands using your existing registration mechanism, or
   run `node scripts/register-commands.js` from the project root. This replaces
   the commands in the configured scope. The script uses DISCORD_TOKEN and
   DISCORD_APPLICATION_ID (also accepts existing BOT_TOKEN/TOKEN and
   CLIENT_ID/APPLICATION_ID). Set DISCORD_GUILD_ID/GUILD_ID for a test server;
   otherwise registration is global. Never paste a token into chat.
5. Restart the bot and exercise it in a test server before replacing production.

The entry point, auto-drop scheduler, interaction router, database connector,
production images/fonts and dependency manifest were not supplied. These could
not be inspected or tested. The compatibility `data/cards.js` forwards to S0,
but external code reading the old rawImage field must also migrate to image.
No deployment, database migration or live API write was performed.

## Main changes

- All supplied code uses `data/emojis.js`; no custom emoji ID is hardcoded in
  commands or utilities. The file contains all 40 provided application emojis.
- S0/S1 use exactly id, name, aka, tier, event, appearance, frameable, image.
  No card IDs or image paths were renumbered or moved.
- Numeric S0 and missing legacy season values resolve correctly in burn,
  burnall and multiburn. Shared catalogue lookup resolves season + ID and checks
  event metadata; legacy missing event metadata is inferred only unambiguously.
- `info` groups by normalized name + appearance, not IDs. Duplicate variants
  stay separately selectable; existing aliases help match them across seasons.
  If two variants share the same name, appearance AND aliases, give them
  distinguishing aliases before expecting reliable cross-season matching.
- Series searches accept punctuation differences and aliases, including
  `gotg vol.1`, `nwh`, `endgame` and `infinity war`. Historical appearance
  spellings remain claim identities so normalization does not reset rewards.
- All supplied commands expose valid slash definitions and consistent execution
  aliases. Previously prefix-only commands use an optional `arguments` string:
  `/removeframe arguments:abc123`, `/createtag arguments:"team 🔥"`, or
  `/setdrop arguments:#drops` (select an actual channel mention). Existing
  structured slash options remain structured.
- Winter cards receive 1% of individual card rolls while Winter is active.
  The allocation comes out of Common: 59% Common, 27.5% Uncommon, 10% Rare,
  2.2% Epic, 0.3% Legendary, 1% Winter. Outside events Common returns to 60%.
- Drop/claim currency rewards retain their 10% chance and now award 30–99
  Grootcanes per successful roll. Existing balances and fixed daily/weekly/
  vote/referral rewards are not capped.
- Vote displays and claimvote awards use the same seasonal reward definitions.
  Claimvote updates rewards and its cooldown together in a transaction.
- Mythicals are recognized for display but excluded from random drops, packs,
  market/rank/starter rewards, giveaway drops, and stone transformations.
  No Mythical minting command or invented supply limit is introduced.
- Event cards and Mythicals cannot equip store frames. Ineligible cards render
  with their default design even if an old record contains a frameId. Removal
  accepts both old appliedTo and current cardCode inventory references and
  returns the frame transactionally. S0 keeps its legacy rendered design.
- giveitem now writes to the same MongoDB inventory used by other commands,
  rather than an unrelated JSON inventory.
- Normal drops and owner giveaway drops respect the current season and event
  window. Owned packs remain openable after their event has ended.

## Configure a future season or event

You control season changes manually. Edit `data/game.js` currentSeason and add
`data/seasonN.js`. Add that season's default designs in `data/cardDesigns.js`
and its emoji in `data/emojis.js`. No automatic July rollover was added.

For an event using the existing mechanics:

1. Add its custom emojis to `data/emojis.js`.
2. Add one entry to `data/events.js`: identity, season, aliases, exact dates,
   display emoji/color, dropRate in percent, frame/layout, currency, pack and
   applicable rewards. Dates include a timezone and the end is exclusive.
3. Add its cards to that season's database with matching event values and
   frameable: false. Put its assets at the configured paths.
4. Restart and re-register slash definitions so the options refresh.

Drops, drop/claim rewards, daily/weekly/vote/referral rewards, pack opening,
event-pack buying/store display, inventory/balance presentation, collection
filters and rendering read these shared definitions. A genuinely new event
mechanic still needs an implementation. Discord allows 25 choices in a
single select/option; keep catalogue choices within that bound until pagination
or autocomplete is added for larger event histories.

Halloween is archived (dropRate 0, no rewards). Its historical start/end dates
were not supplied, so they are null rather than invented. Owned packs still
work. Winter retains the supplied Dec 1, 2026–Jan 1, 2027 IST window.

`data/seriesAliases.js` holds shorthand and historical spelling mappings.
`data/frames.js` remains the store catalogue; `data/cardDesigns.js` holds default
frame paths/layouts; event default frame references are in `data/events.js`.

## Verification

Run `node --test test/regression.test.js` with your Discord.js v14 and Canvas
installed. Tests use an in-memory database substitute and stub vote verification;
they do not connect to production MongoDB or Discord. PNG tests use generated
artwork/frames. Set GROOTX_TEST_FONT to a local font path if production fonts
are unavailable. Original asset appearance and live database behavior still
need validation in the test server.
