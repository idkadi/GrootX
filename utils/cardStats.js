'use strict';
const { resolveEntry, cardKey, seasonNumber } = require('./battleCatalogue');
const clean = value => String(value ?? '').trim().toLowerCase();
async function cardStats(db, card, season) {
 const filter = { cardId: { $in: [Number(card.id), String(card.id)] } };
 const [copies, counters] = await Promise.all([
  db.collection('collections').find(filter, { projection: { userId: 1, cardId: 1, season: 1, cardSeason: 1, event: 1, serial: 1, serialNumber: 1 } }).toArray(),
  db.collection('serials').find(filter).toArray()
 ]);
 const identity = cardKey(season, card.event, card.id);
 const exact = entry => resolveEntry(entry)?.key === identity;
 const owned = copies.filter(exact);
 const validCounters = counters.filter(counter => {
  // All existing serial allocators use season+ID, without event. Only infer
  // event metadata where catalogue resolution is unambiguous.
  return exact(counter);
 });
 const currentSerial = Math.max(0, ...validCounters.map(c => Number(c.serial) || 0), ...owned.map(c => Number(c.serial ?? c.serialNumber) || 0));
 const counts = new Map();
 for (const copy of owned) if (copy.userId) counts.set(String(copy.userId), (counts.get(String(copy.userId)) || 0) + 1);
 const champions = [...counts].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,3);
 const serials = [1,2,3].map(serial => ({ serial, owners: [...new Set(owned.filter(c => Number(c.serial ?? c.serialNumber) === serial).map(c => c.userId))], issued: currentSerial >= serial }));
 return { currentSerial, champions, serials };
}
module.exports = { cardStats };
