"use strict";

// Switch seasons manually here and add data/seasonN.js when a season launches.
// No automatic calendar rollover.
module.exports = {
  currentSeason: 1,
  tiers: ["common", "uncommon", "rare", "epic", "legendary", "mythical"],
  dropRates: { common: 60, uncommon: 27.5, rare: 10, epic: 2.2, legendary: 0.3 }
};
