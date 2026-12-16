"use strict";
const fs = require("fs");
const path = require("path");
const clean = v => String(v ?? "").trim().toLowerCase();
function seasonNumber(value = 0) {
  const match = clean(value).match(/^(?:s|season[ _-]*)?(\d+)$/);
  return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : null;
}
const sources = new Map();
for (const filename of fs.readdirSync(path.join(__dirname, "../data"))) {
  const match = filename.match(/^season(\d+)\.js$/i);
  if (!match) continue;
  const season = Number(match[1]);
  const raw = require(path.join(__dirname, "../data", filename));
  const cards = Array.isArray(raw) ? raw : raw?.cards;
  if (!Array.isArray(cards)) throw new Error(`Invalid catalogue: ${filename}`);
  const ids = new Set();
  sources.set(season, cards.map(c => {
    if (c.id == null || ids.has(String(c.id))) throw new Error(`Missing/duplicate card ID in ${filename}: ${c.id}`);
    ids.add(String(c.id));
    return { ...c, season, event: c.event || null, image: c.image || c.rawImage,
      frameable: !c.event && clean(c.tier) !== "mythical" && c.frameable !== false };
  }));
}
function getSeasonCards(value) { return sources.get(seasonNumber(value)) || []; }
function cardKey(season, event, id) { return JSON.stringify([seasonNumber(season), clean(event), String(id).trim()]); }
function resolveEntry(entry) {
  if (!entry || entry.cardId == null) return null;
  const season = seasonNumber(entry.season ?? entry.cardSeason ?? 0);
  const matches = getSeasonCards(season).filter(c => String(c.id) === String(entry.cardId));
  const event = clean(entry.event);
  const card = matches.find(c => clean(c.event) === event) || (!event && matches.length === 1 ? matches[0] : null);
  return card ? { key: cardKey(season, card.event, card.id), season, event: clean(card.event), card } : null;
}
const textKey = v => clean(v).replace(/[^\p{L}\p{N}]/gu, "");
// IDs never join different seasons. Duplicate matches stay separate; aliases
// disambiguate versions (for example the three No Way Home Spider-Men).
function infoGroups() {
  const groups = [];
  for (const season of [...sources.keys()].sort((a,b)=>a-b)) {
    for (const card of getSeasonCards(season)) {
      const key = [textKey(card.name), textKey(card.appearance)].join("|");
      const candidates = groups.filter(g => g.key === key && !g.cards[season]);
      const aliases = new Set((card.aka || []).map(textKey));
      const scored = candidates.map(g => ({ g, score: Object.values(g.cards).reduce((n,c) => n + (c.aka || []).filter(a => aliases.has(textKey(a))).length, 0) }));
      const best = Math.max(0, ...scored.map(x=>x.score));
      const winners = scored.filter(x=>x.score===best);
      let group = best > 0 && winners.length === 1 ? winners[0].g : candidates.length === 1 ? candidates[0] : null;
      if (!group) { group = { key, name: card.name, cards: {} }; groups.push(group); }
      group.cards[season] = card;
    }
  }
  return groups;
}
function loadCatalogue() {
  const catalogue = new Map(), byId = new Map();
  for (const season of sources.keys()) for (const card of getSeasonCards(season)) {
    const event=clean(card.event), key=cardKey(season,event,card.id);
    const record={ key, season, event, card }; catalogue.set(key,record);
    const idKey=cardKey(season,"",card.id); if(!byId.has(idKey))byId.set(idKey,[]);byId.get(idKey).push(record);
  }
  return {catalogue,byId,seasons:[...sources.keys()]};
}
module.exports = { loadCatalogue, getSeasonCards, seasons: () => [...sources.keys()].sort((a,b)=>a-b),
  resolveEntry, getCardData: e => resolveEntry(e)?.card || null, cardKey, seasonNumber, textKey, infoGroups };
