"use strict";
const emojis = require("./emojis");

// One definition per event. Dates use an explicit timezone; end is exclusive.
// Add matching event cards to that season's database. Restart and re-register
// slash commands after changing choices. Mythicals are never random rewards.
module.exports = {
  halloween2026: {
    name: "Halloween 2026", shortName: "Halloween 26", season: 1,
    aliases: ["halloween", "halloween26", "halloween2026"],
    start: null, end: null, // Archived: original event dates were not supplied.
    emoji: "🎃", color: 0xff8c00, dropRate: 0,
    frame: "images/default/halloween26.png", layout: "event",
    currency: { key: "groot_candy", name: "Groot Candy", emoji: emojis.currencies.grootcandy },
    pack: { key: "halloween_pack", name: "Halloween Card Pack", emoji: emojis.packs.halloween,
      aliases: ["halloween pack", "halloween 26", "halloween 2026"], price: null },
    rewards: {}
  },
  winter2026: {
    name: "Winter 2026", shortName: "Winter 26", season: 1,
    aliases: ["winter", "winter26", "winter2026"],
    start: "2026-12-01T00:00:00+05:30", end: "2027-01-01T00:00:00+05:30",
    emoji: "❄️", color: 0x80dfff,
    dropRate: 1, // Percent of individual cards; taken from Common's 60%.
    frame: "images/default/winter26.png", layout: "event",
    currency: { key: "grootcane", name: "Grootcanes", emoji: emojis.currencies.grootcane },
    pack: { key: "winter_pack", name: "Winter Card Pack", emoji: emojis.packs.winter,
      aliases: ["winter pack", "winter", "winter26", "winter 26", "winter2026", "winter 2026"], price: 3000 },
    rewards: {
      drop: { chance: 0.10, min: 30, max: 99 },
      claim: { chance: 0.10, min: 30, max: 99 },
      daily: { currency: 250 }, weekly: { currency: 500, packs: 1 },
      vote: { currency: 400 }, referral: { currency: 300 }
    }
  }
};
