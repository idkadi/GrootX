const { newCardHistory } = require("../utils/cardHistory");
const gxEmojis = require("../data/emojis");
const fs = require('fs');
const path = require('path');
const { randomInt } = require('crypto');

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder
} = require('discord.js');

const cards = require('../data/season1');
const createDropImage = require('../utils/createDropImage');
const connectDB = require('../database');

const SEASON = 1;
const AUTO_DROP_INTERVAL = 90 * 60 * 1000;
const WINTER_EVENT = 'winter2026';

const START = Date.parse(
  '2026-12-01T00:00:00+05:30'
);

const END = Date.parse(
  '2027-01-01T00:00:00+05:30'
);

const GROOTCANE =
  gxEmojis.currencies.grootcane;

const runningClients = new WeakMap();
const claimLocks = globalThis[Symbol.for("grootx.claimLocks")] ??= new Set();

const activeEvent = (now = Date.now()) =>
  now >= START && now < END;

const tierOf = card =>
  String(card.tier || '').trim().toLowerCase();

const isWinter = card =>
  card.event === WINTER_EVENT;

const idOf = card => Number(card.id);

const seriesOf = card =>
  String(card.show || card.appearance || '').trim();

function emoji(card) {
  if (tierOf(card) === 'special') return gxEmojis.tiers.special;
  if (tierOf(card) === 'mythical') return gxEmojis.tiers.mythical;
  if (card.event) return '❄️';

  return {
    common: gxEmojis.tiers.common,
    uncommon: gxEmojis.tiers.uncommon,
    rare: gxEmojis.tiers.rare,
    epic: gxEmojis.tiers.epic,
    legendary: gxEmojis.tiers.legendary,
  special: gxEmojis.tiers.special,
  mythical: gxEmojis.tiers.mythical
  }[tierOf(card)] || '🎴';
}

function usableCards() {
  return cards.filter(card =>
    Number.isFinite(idOf(card)) &&
    typeof (card.rawImage || card.image) === 'string' &&
    fs.existsSync(
      path.join(
        __dirname,
        '..',
        'images',
        (card.rawImage || card.image)
      )
    )
  );
}

function rollTier(winterAvailable) {
  const chance = Math.random() * 100;

  // During Winter:
  // Common 59.5%, Uncommon 27.5%, Rare 10%,
  // Epic 2.2%, Legendary 0.3%, Winter 0.5%.
  const common = winterAvailable ? 59.5 : 60;

  if (chance < common) return 'common';
  if (chance < common + 27.5) return 'uncommon';
  if (chance < common + 37.5) return 'rare';
  if (chance < common + 39.7) return 'epic';
  if (chance < common + 40) return 'legendary';

  return 'winter';
}

function pickCards(available, recent) {
  const regular = available.filter(
    card => !card.event && !["special", "mythical"].includes(tierOf(card))
  );

  const winter = activeEvent()
    ? available.filter(card => isWinter(card) && tierOf(card) !== "mythical")
    : [];

  const selected = [];

  for (let index = 0; index < 3; index++) {
    const rarity = rollTier(winter.length > 0);

    const pool = rarity === 'winter'
      ? winter
      : regular.filter(
          card => tierOf(card) === rarity
        );

    const unused = card =>
      !selected.some(
        old => idOf(old) === idOf(card)
      );

    const fresh = card =>
      !recent.includes(idOf(card));

    const newSeries = card =>
      !selected.some(
        old => seriesOf(old) === seriesOf(card)
      );

    let choices = pool.filter(card =>
      unused(card) &&
      fresh(card) &&
      newSeries(card)
    );

    if (!choices.length) {
      choices = pool.filter(card =>
        unused(card) && fresh(card)
      );
    }

    if (!choices.length) {
      choices = pool.filter(unused);
    }

    // Fallbacks exclude all event cards.
    if (!choices.length) {
      choices = regular.filter(card =>
        unused(card) && fresh(card)
      );
    }

    if (!choices.length) {
      choices = regular.filter(unused);
    }

    if (!choices.length) {
      throw new Error(
        'Not enough distinct renderable cards ' +
        'for a three-card drop.'
      );
    }

    const chosen = choices[randomInt(choices.length)];

    selected.push(chosen);
    recent.push(idOf(chosen));

    while (recent.length > 15) {
      recent.shift();
    }
  }

  return selected;
}

function documentFrom(result) {
  return result &&
    Object.prototype.hasOwnProperty.call(result, 'value')
    ? result.value
    : result;
}

async function assignSerials(db, selected) {
  const serials = [];

  for (const card of selected) {
    const document = documentFrom(
      await db.collection('serials').findOneAndUpdate(
        {
          cardId: idOf(card),
          season: SEASON
        },
        {
          $inc: { serial: 1 },
          $setOnInsert: { season: SEASON }
        },
        {
          upsert: true,
          returnDocument: 'after'
        }
      )
    );

    if (
      !document ||
      !Number.isFinite(document.serial)
    ) {
      throw new Error('Serial allocation failed.');
    }

    serials.push(document.serial);
  }

  return serials;
}

async function renderDrop(selected, serials) {
  // Same renderer and metadata as the main drop command.
  return createDropImage(
    selected.map((card, index) => ({
      ...card,
      season: SEASON,
      serial: serials[index]
    }))
  );
}

function wishlistSeason(entry) {
  return [
    '1',
    's1',
    'season1',
    'season 1'
  ].includes(
    String(entry.season ?? 0).toLowerCase()
  ) ? 1 : 0;
}

async function wishlistData(db, selected) {
  const ids = selected.map(idOf);

  const documents = await db.collection('wishlists')
    .find({
      $or: [
        {
          'cards.cardId': {
            $in: [...ids, ...ids.map(String)]
          }
        },
        {
          'cards.id': {
            $in: [...ids, ...ids.map(String)]
          }
        }
      ]
    })
    .toArray();

  const wishers = selected.map(() => new Set());

  for (const document of documents) {
    for (let index = 0; index < selected.length; index++) {
      const matched = (document.cards || []).some(
        entry =>
          entry &&
          typeof entry === 'object' &&
          wishlistSeason(entry) === SEASON &&
          Number(entry.cardId ?? entry.id) ===
            idOf(selected[index]) &&
          (
            !entry.event ||
            entry.event === selected[index].event
          )
      );

      if (matched) {
        wishers[index].add(String(document.userId));
      }
    }
  }

  const users = [
    ...new Set(
      wishers.flatMap(set => [...set])
    )
  ];

  const pings = users.slice(0, 100);

  return {
    counts: wishers.map(set => set.size),
    pings,

    text: pings.length
      ? '\n\n💫 Wishlist alert: ' +
        pings.map(id => `<@${id}>`).join(' ')
      : ''
  };
}

async function configuredChannels(db) {
  const ids = new Set();

  try {
    const documents = await db.collection('dropChannels')
      .find({})
      .toArray();

    for (const document of documents) {
      if (document.channelId) {
        ids.add(String(document.channelId));
      }
    }
  } catch (error) {
    console.error('[AutoDrop] Mongo config:', error);
  }

  try {
    const file = path.join(
      __dirname,
      '..',
      'data',
      'dropChannels.json'
    );

    if (fs.existsSync(file)) {
      const config = JSON.parse(
        await fs.promises.readFile(file, 'utf8')
      );

      for (const id of Object.values(config || {})) {
        if (id) ids.add(String(id));
      }
    }
  } catch (error) {
    console.error('[AutoDrop] JSON config:', error);
  }

  return [...ids];
}

async function uniqueCode(collection, session) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';

  for (let attempt = 0; attempt < 100; attempt++) {
    const code = Array.from(
      { length: 6 },
      () => chars[randomInt(chars.length)]
    ).join('');

    const exists = await collection.findOne(
      { code },
      { session }
    );

    if (!exists) return code;
  }

  throw new Error('Could not allocate a card code.');
}

async function postDrop(
  client,
  db,
  channelId,
  available
) {
  const channel =
    client.channels.cache.get(channelId) ||
    await client.channels.fetch(channelId);

  if (
    !channel?.isTextBased?.() ||
    typeof channel.send !== 'function'
  ) {
    return;
  }

  const recentCol = db.collection('recentDrops');

  const recent = (
    await recentCol
      .find({ season: SEASON })
      .sort({ createdAt: 1 })
      .toArray()
  )
    .map(document => Number(document.cardId))
    .slice(-15);

  const selected = pickCards(available, recent);
  const serials = await assignSerials(db, selected);
  const buffer = await renderDrop(selected, serials);
  const wish = await wishlistData(db, selected);

  const row = new ActionRowBuilder()
    .addComponents(
      ...selected.map((_, index) =>
        new ButtonBuilder()
          .setCustomId(`autodrop_${index}`)
          .setLabel(
            `${index + 1} • 💖 ${wish.counts[index]}`
          )
          .setStyle(ButtonStyle.Primary)
      )
    );

  const text =
    (
      selected.some(isWinter)
        ? '❄️ **Winter 26 Auto Drop!**'
        : '🎴 **A New Season 1 Auto Drop!**'
    ) +
    '\n\n' +
    selected.map((card, index) =>
      `**${index + 1}.** ${emoji(card)} ` +
      `**${card.name}** #${serials[index]}` +
      (
        card.event
          ? ' • Winter 26'
          : ' • S1'
      )
    ).join('\n');

  const content =
    text +
    (
      text.length + wish.text.length <= 2000
        ? wish.text
        : ''
    );

  const msg = await channel.send({
    content,

    files: [
      new AttachmentBuilder(buffer, {
        name: 'drop.png'
      })
    ],

    components: [row],

    allowedMentions: {
      parse: [],
      users: wish.pings
    }
  });

  try {
    await recentCol.deleteMany({
      season: SEASON
    });

    if (recent.length) {
      await recentCol.insertMany(
        recent.map((cardId, index) => ({
          cardId,
          season: SEASON,
          createdAt: Date.now() + index
        }))
      );
    }
  } catch (error) {
    console.error('[AutoDrop] Recent history:', error);
  }

  const claimed = new Set();
  const pending = new Set();
  const claimedUsers = new Set();

  let ended = false;

  const collector =
    msg.createMessageComponentCollector({
      time: 60000
    });

  collector.on('collect', async interaction => {
    const match = /^autodrop_([0-2])$/.exec(
      interaction.customId
    );

    if (!match) return;

    const index = Number(match[1]);
    const userId = interaction.user.id;

    let locked = false;
    let committed = false;
    let session;

    try {
      await interaction.deferReply({
        ephemeral: true
      });

      const tell = content =>
        interaction.editReply({ content });

      if (
        ended ||
        claimed.has(index) ||
        pending.has(index)
      ) {
        return await tell(
          '❌ This card is already claimed or being claimed.'
        );
      }

      if (claimedUsers.has(userId)) {
        return await tell(
          '❌ You already claimed a card from this drop.'
        );
      }

      if (claimLocks.has(userId)) {
        return await tell(
          '⏳ Your previous claim is still processing.'
        );
      }

      pending.add(index);
      claimLocks.add(userId);
      locked = true;

      if (!db.client?.startSession) {
        throw new Error(
          'Database wrapper must expose db.client ' +
          'for safe claims.'
        );
      }

      session = db.client.startSession();

      let code;
      let extra;
      let grootcane;

      await session.withTransaction(async () => {
        const now = Date.now();

        const cooldowns = db.collection('cooldowns');
        const inventory = db.collection('inventory');
        const collection = db.collection('collections');

        const effect = await db.collection('stoneeffects')
          .findOne({ userId }, { session });

        const cooldown = await cooldowns.findOne(
          {
            type: 'pickup',
            userId
          },
          { session }
        );

        const duration = effect?.timeUntil > now
          ? 2 * 60 * 1000
          : 4 * 60 * 1000;

        extra = false;

        if (
          cooldown &&
          now < (cooldown.expiresAt ?? (Number(new Date(cooldown.timestamp)) + duration))
        ) {
          const spent = await inventory.updateOne(
            {
              userId,
              'items.extra_grab': { $gte: 1 }
            },
            {
              $inc: {
                'items.extra_grab': -1
              }
            },
            { session }
          );

          if (!spent.modifiedCount) {
            const remaining = Math.ceil(
              (
                (cooldown.expiresAt ?? (Number(new Date(cooldown.timestamp)) + duration)) - now
              ) / 1000
            );

            throw new Error(
              `You can claim again in ` +
              `${Math.floor(remaining / 60)}m ` +
              `${remaining % 60}s.`
            );
          }

          extra = true;
        }

        code = await uniqueCode(collection, session);

        const card = selected[index];

        await collection.insertOne(
          {
            ...newCardHistory({ client, channel, guild: channel.guild }, interaction.user, "autodrop"),
            userId,
            cardId: idOf(card),
            season: SEASON,
            serial: serials[index],
            code,
            tag: null,
            favorite: false,

            ...(card.event
              ? { event: card.event }
              : {})
          },
          { session }
        );

        if (!extra) await cooldowns.updateOne(
          {
            type: 'pickup',
            userId,
            _id: cooldown?._id ?? `pickup:${userId}`
          },
          {
            $set: {
              timestamp: now,
              expiresAt: now + duration,
              notified: false
            }
          },
          {
            upsert: true,
            session
          }
        );

        // Auto drops have no dropper.
        // Grootcane goes to successful claimers instead.
        grootcane =
          activeEvent(now) && Math.random() < 0.10
            ? randomInt(30, 100)
            : 0;

        if (grootcane) {
          await inventory.updateOne(
            { userId },
            {
              $inc: {
                'items.grootcane': grootcane
              }
            },
            {
              upsert: true,
              session
            }
          );
        }
      });

      committed = true;

      claimed.add(index);
      claimedUsers.add(userId);

      row.components[index]
        .setDisabled(true)
        .setStyle(ButtonStyle.Secondary);

      await msg.edit({
        components: [row]
      }).catch(error =>
        console.error(
          '[AutoDrop] Button display:',
          error
        )
      );

      const card = selected[index];

      const notice =
        `🎉 <@${userId}> claimed ${emoji(card)} ` +
        `**${card.name}** #${serials[index]} ` +
        `• \`${code}\`` +
        (
          card.event
            ? ' • Winter 26'
            : ' • S1'
        ) +
        (
          extra
            ? '\n⚡ **Extra Grab Used!**'
            : ''
        ) +
        (
          grootcane
            ? `\n${GROOTCANE} Found **${grootcane} Grootcanes!**`
            : ''
        );

      await interaction.editReply({
        content:
          `✅ Claimed **${card.name}** • \`${code}\`` +
          (
            grootcane
              ? `\n${GROOTCANE} +${grootcane} Grootcanes`
              : ''
          )
      });

      await channel.send({
        content: notice,
        allowedMentions: {
          parse: [],
          users: [userId]
        }
      });

      if (claimed.size === selected.length) {
        collector.stop('claimed');
      }
    } catch (error) {
      console.error('[AutoDrop] Claim:', error);

      const content = committed
        ? '✅ Your claim was saved, but its announcement ' +
          'could not be completed. Check your collection.'
        : `❌ ${error.message || 'Claim failed; try again.'}`;

      if (interaction.deferred) {
        await interaction.editReply({
          content
        }).catch(() => {});
      }
    } finally {
      if (locked) {
        pending.delete(index);
        claimLocks.delete(userId);
      }

      if (session) {
        await session.endSession().catch(() => {});
      }
    }
  });

  collector.on('end', () => {
    ended = true;

    row.components.forEach(button =>
      button.setDisabled(true)
    );

    msg.edit({
      components: [row]
    }).catch(error =>
      console.error('[AutoDrop] Expiry:', error)
    );
  });
}

module.exports = client => {
  // Prevent duplicate timers on repeated initialization.
  if (runningClients.has(client)) {
    return runningClients.get(client);
  }

  let busy = false;
  let stopped = false;

  const run = async () => {
    if (busy || stopped) return;

    busy = true;

    try {
      const db = await connectDB();
      const available = usableCards();

      console.log(
        `[AutoDrop] Renderable S1 cards: ` +
        `${available.length}/${cards.length}`
      );

      const channels = await configuredChannels(db);

      for (const channelId of channels) {
        if (stopped) break;

        try {
          await postDrop(
            client,
            db,
            channelId,
            available
          );
        } catch (error) {
          console.error(
            `[AutoDrop] Channel ${channelId}:`,
            error
          );
        }
      }
    } catch (error) {
      console.error('[AutoDrop] Cycle:', error);
    } finally {
      busy = false;
    }
  };

  const interval = setInterval(() => {
    void run();
  }, AUTO_DROP_INTERVAL);

  const control = {
    run,

    stop() {
      stopped = true;

      clearInterval(interval);

      runningClients.delete(client);
    }
  };

  runningClients.set(client, control);

  console.log(
    '[AutoDrop] S1/Winter system started. Next drop in 90 minutes.'
  );

  return control;
};