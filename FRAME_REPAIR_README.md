# GrootX — deleted Pink Mythical frame ID repair

This package keeps your CURRENT catalogue exactly as uploaded: Punisher=11, Purple Mythical=12, Purple Future=13, Red Mythical=14, Thor=15, Wanda=16, Web Warrior=17, Wolverine=18, Fantastic Four=19. Do not renumber frames.js again. It is intentionally not replaced by this package.

## What can be repaired automatically

For purchases strictly before 23 December 2026, 00:03 IST (22 December 18:33 UTC), original IDs 12–18 map down by one. Purchases after the update are left unchanged. IDs 1–10 are unchanged.

An equipped card can be corrected when exactly one used frameInventory record identifies its card code and its current ID is consistent with that purchase. Purchase time, rather than card creation time or frame application time, controls the correction. The card's current owner may differ from its original frame buyer: card codes survive trading.

If a frame was bought before the update and applied after it, the original purchase remains the evidence of which frame was paid for. The repair restores that intended identity, even if the player saw a different preview after the ID mistake.

## Records that are not guessed

- Original ID 11 (deleted Pink Mythical). These need a separate decision: restore a retired frame, offer replacement, or refund. This package does none of those automatically.
- Missing/invalid purchase timestamps. ObjectId date and card obtainedAt are not used as proof of purchase/application time.
- Purchases during 00:03:00–00:03:59 IST. You provided minute precision, so the default transition review window is 60 seconds. Once the exact deployment time is verified, a new plan can use --cutoff with a timezone-qualified timestamp and --transition-seconds 0.
- Equipped cards without a unique used-frame link, cards linked to multiple consumed frames, duplicate card codes, and conflicting IDs.

These appear in the plan's review array and are left untouched on apply. Some inventory records may be safely corrected while their ambiguous equipped cards remain for review; inspect both counts.

## 1. Back up and stop activity

Take a real MongoDB backup before applying anything. Stop GrootX entirely during the final dry run, application and verification; pausing only the store does not prevent gifts, trades, reframing or removals from changing evidence. Keep the old project files too.

Merge scripts/, utils/ and commands/ from this ZIP into the bot root. The command patches preserve the uploaded prices/catalogue, purchase flow, and Mythical Quest frame objective.

## 2. Generate the READ-ONLY report

From the bot root:

```bash
node scripts/repair-frame-ids.js --out frame-repair-plan.json
```

This does not change database records. It writes a private EJSON plan containing the proposed groups, manual-review records, database name, catalogue identity and snapshots of frameInventory plus currently framed collection records. Keep the file secure; it contains player/card identifiers and is not a replacement for a full database backup.

The output filename must not already exist. Use a new filename for another dry run; never overwrite or edit a plan after applying any part of it.

Read the summary and plan.review. Send the summary/review reasons for help before applying if anything is unclear; do not share database credentials.

## 3. Apply only the reviewed plan

With the bot still stopped and a backup verified:

```bash
node scripts/repair-frame-ids.js --apply frame-repair-plan.json --bot-stopped
```

Each original purchase and its traceable equipped card are updated together in a MongoDB transaction. Filters check the saved identity/state before updating. A changed record stops the run and rolls back that group; earlier groups may already have committed. Repair markers make resuming the SAME plan idempotent. Do not regenerate a different plan to resume a partially applied run.

If a conflict occurs, keep the bot stopped and inspect it. Unrelated fields, owners, balances, collection serials and frame codes are never changed.

## 4. Rollback if necessary

Keep the same plan and bot stopped:

```bash
node scripts/repair-frame-ids.js --rollback frame-repair-plan.json --bot-stopped
```

Rollback restores only the frame IDs modified by this plan and removes its repair markers. It refuses changed/conflicting records rather than overwriting later actions. Previously applied groups can be rolled back even if a later group had failed. A repeated rollback skips records already restored.

## Future command changes

New purchases save frameName, frameImage and a catalogue version alongside the original fields. Applications save frameInventoryId, frameCode, frameAppliedAt, frameName and frameImage on the card. A new application clears any old repair marker.

placeframe refuses an unresolved legacy frame instead of applying the wrong catalogue entry. It also verifies a stored frame-image identity when one exists. Original Pink Mythical inventory remains blocked pending a separate resolution. No balance refunds or replacement frames are issued automatically.

After applying and checking known examples, restart your existing PM2 process. No slash redeployment is needed.

## Verification

Run:

```bash
node --test tests/frameRepair.test.js
```

Eight tests cover old/new purchase separation, new frames, old Pink/manual-review cases, transition timestamps, traded cards, frames applied after the update, string IDs, duplicate-application protection, dry-run immutability, transactional conflict rollback and rollback/resume behavior. Database/BSON operations are mocked; no live MongoDB migration was executed while producing this package. All packaged JavaScript is syntax checked.
