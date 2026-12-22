"use strict";

// GrootX application emojis. Keep IDs as strings to preserve precision.
// Usage from commands: const emojis = require("../utils/emojis");
// Existing commands are not migrated by adding this file.
module.exports = {
  tiers: {
    common: "<:common:1582797036598862025>",
    uncommon: "<:uncommon:1582797007624601611>",
    rare: "<:rare:1582796983284932688>",
    epic: "<:epic:1582797683628703855>",
    legendary: "<:legendary:1582796952289157161>",
    special: "<:special:1584928651940597801>",
    mythical: "<:mythical:1582802411809017928>"
  },

  currencies: {
    coins: "<:coin:1582816953817632801>",
    ultronChips: "<:chipslogo:1582817035656765510>",
    vibranium: "<:vibranium:1558406389284741150>",
    grootcandy: "<:grootcandy:1582817313151918210>",
    grootcane: "<:grootcane:1576907932975628389>"
  },

  seasons: {
    0: "<:season0:1558408310246346862>",
    1: "<:season1:1582805259129192589>"
  },

  packs: {
    halloween: "<:halloweenpack:1582817433603932290>",
    winter: "<:winterpack:1576908078798864494>"
  },

  items: {
    gauntlet: "<:gauntlet:1582818270464057496>"
  },

  weapons: {
    webshooter: "<:webshooter:1558404855071113236>",
    captain_shield: "<:capshield:1558405113050177636>",
    arc_reactor: "<:arc:1558405297536634940>",
    wolverine_claws: "<:claws:1558407325256261652>",
    mjolnir: "<:mjolnir:1558405891722846318>"
  },

  stones: {
    mind: "<:mind:1582818918265782394>",
    power: "<:power:1582818873411895439>",
    reality: "<:reality:1582818895205769286>",
    soul: "<:soul:1582819327021686956>",
    space: "<:space:1582818853757386824>",
    time: "<:time:1582818834140766340>"
  },

  shards: {
    mind: "<:mindshards:1582819378284593253>",
    power: "<:powershards:1582819745038860481>",
    reality: "<:realityshards:1582819354926522474>",
    soul: "<:soulshards:1582819294759223487>",
    space: "<:spaceshards:1582819795219251211>",
    time: "<:timeshards:1582819770795823347>"
  },

  ranks: {
    rookie: "<:rookie:1582820229094834327>",
    silver: "<:silver:1582820255200313477>",
    gold: "<:gold:1582820285483192440>",
    platinum: "<:platinum:1582820312045850625>",
    diamond: "<:diamond:1582820329355485204>",
    master: "<:master:1582820377221136667>",
    elite: "<:elite:1582820393507491930>"
  }
};

// Inventory names, aliases and display belong here with their emoji references.
// Unknown numeric inventory stacks still display/trade using their stored key;
// registering one here is optional, for a friendly name, aliases or emoji.
const emojis = module.exports;
emojis.itemDefinitions = {
  groot_candy: { name: "Groot Candy", emoji: emojis.currencies.grootcandy, currency: true,
    aliases: ["candy", "candies", "groot candy", "groot candies", "grootcandy"] },
  grootcane: { name: "Grootcanes", emoji: emojis.currencies.grootcane, currency: true,
    aliases: ["cane", "canes", "groot cane", "groot canes", "grootcanes"] },
  vibranium: { name: "Vibranium", emoji: emojis.currencies.vibranium, currency: true },
  halloween_pack: { name: "Halloween Card Pack", emoji: emojis.packs.halloween,
    aliases: ["halloween", "halloween pack", "halloween 26", "halloween 26 pack", "halloween pack 26"] },
  winter_pack: { name: "Winter Card Pack", emoji: emojis.packs.winter,
    aliases: ["winter", "winter pack", "winter 26", "winter card pack", "winter26"] },
  gauntlet: { name: "Gauntlet", emoji: emojis.items.gauntlet, aliases: ["guantlet"] },
  album: { name: "Album", emoji: "📖" },
  page: { name: "Page", emoji: "📄" },
  token: { name: "Token", emoji: "🎟️" },
  shard_booster: { name: "Shard Booster", emoji: "🍁" },
  extra_drop: { name: "Extra Drop", emoji: "🎲" },
  extra_grab: { name: "Extra Grab", emoji: "⚡" },
  trade_voucher: { name: "Trade Voucher", emoji: "📜" }
};
for (const stone of ["space", "mind", "reality", "power", "time", "soul"]) {
  const name = stone[0].toUpperCase() + stone.slice(1);
  emojis.itemDefinitions[`${stone}_stone`] = { name: `${name} Stone`, emoji: emojis.stones[stone] };
  emojis.itemDefinitions[`${stone}_shard`] = { name: `${name} Shard`, emoji: emojis.shards[stone] };
}
const itemKey = value => String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
const compactItem = value => itemKey(value).replace(/_/g, "");
emojis.resolveItem = function resolveItem(value, knownKeys = []) {
  const normalized = itemKey(value);
  const known = knownKeys.filter(k => /^[a-z][a-z0-9_]{0,99}$/.test(k));
  if (known.includes(normalized)) return normalized;
  const match = Object.entries(emojis.itemDefinitions).find(([key, def]) =>
    [key, def.name, ...(def.aliases || [])].some(alias => compactItem(alias) === compactItem(value)));
  const canonical = match?.[0] || normalized;
  if (known.includes(canonical)) return canonical;
  const matches = known.filter(key => {
    if (match) return [match[0], match[1].name, ...(match[1].aliases || [])].some(alias => compactItem(alias) === compactItem(key));
    return compactItem(key).replace(/s$/, "") === compactItem(value).replace(/s$/, "");
  });
  return matches.length === 1 ? matches[0] : canonical;
};
emojis.itemName = function itemName(value) {
  const key = emojis.resolveItem(value);
  return Object.hasOwn(emojis.itemDefinitions, key) ? emojis.itemDefinitions[key].name :
    String(value).replace(/_/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
};
emojis.itemEmoji = function itemEmoji(value) {
  const key = emojis.resolveItem(value);
  return Object.hasOwn(emojis.itemDefinitions, key) ? emojis.itemDefinitions[key].emoji : "📦";
};
emojis.tierColors = { common: 0xcd7f32, uncommon: 0xc0c0c0, rare: 0xffd700,
  epic: 0x8000ff, legendary: 0xe53935, special: 0xd4af37, mythical: 0x000000 };
