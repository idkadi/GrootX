"use strict";
// Artwork paths stay exactly as supplied. Move assets only when also updating
// database paths. S0 is drawn by the legacy layout, without a default overlay.
const { tiers } = require("./game");
module.exports = {
  seasons: {
    0: { legacy: true },
    1: { frames: Object.fromEntries(tiers.map(t => [t, `images/default/${t}.png`])) }
  },
  layouts: {
    common: { x: 170, width: 714, top: 1110, bottom: 1300, name: 68, detail: 38, color: "#FFFFFF" },
    uncommon: { x: 170, width: 714, top: 1110, bottom: 1300, name: 68, detail: 38, color: "#FFFFFF" },
    rare: { x: 180, width: 694, top: 1110, bottom: 1295, name: 68, detail: 38, color: "#FFFFFF" },
    epic: { x: 175, width: 704, top: 1140, bottom: 1310, name: 66, detail: 36, color: "#FFFFFF" },
    legendary: { x: 185, width: 684, top: 1140, bottom: 1305, name: 68, detail: 38, color: "#FFFFFF" },
    mythical: { x: 185, width: 684, top: 1140, bottom: 1305, name: 68, detail: 38, color: "#FFFFFF" },
    event: { x: 205, width: 644, top: 1140, bottom: 1340, name: 74, detail: 42, color: "#FFFFFF" }
  }
};
