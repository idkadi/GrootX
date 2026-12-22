'use strict';
function userSnapshot(value, context = {}) {
 const id = typeof value === 'object' ? value?.id : value;
 const client = context.client || context.channel?.client;
 const user = typeof value === 'object' ? value : [context.user, context.author].find(u => u?.id === id) || client?.users?.cache?.get(String(id));
 return { id: id == null ? null : String(id), name: user?.username || user?.globalName || null };
}
function serverSnapshot(context = {}) {
 const guild = context.guild || context.channel?.guild;
 return guild ? { id: String(guild.id), name: guild.name || null } : { id: context.guildId || null, name: context.guildId ? null : 'Direct message / unavailable' };
}
function newCardHistory(context = {}, owner, method, dropper = null) {
 const claimedBy = userSnapshot(owner, context), at = new Date();
 return {
  historyVersion: 1,
  droppedBy: dropper ? userSnapshot(dropper, context) : { id: null, name: 'System' },
  claimedBy, server: serverSnapshot(context), obtainedThrough: method, obtainedAt: at,
  ownershipHistoryComplete: true,
  ownershipHistory: [{ owner: claimedBy, receivedAt: at, method, from: null }]
 };
}
// MongoDB update pipeline: ownership and history change atomically. Trade callers
// run this within their existing transaction, so cancelled/failed trades leave no entry.
function transferUpdate(context, from, to, method, transferId) {
 const at = new Date(), previous = userSnapshot(from, context), next = userSnapshot(to, context);
 const baseline = { owner: previous, receivedAt: null, recordedAt: at, method: 'legacy_recorded', from: null };
 const event = { owner: next, receivedAt: at, method, from: previous, server: serverSnapshot(context), transferId: String(transferId) };
 return [{ $set: {
  userId: { $literal: next.id }, favorite: false, tag: null,
  ownershipHistoryComplete: { $ifNull: ['$ownershipHistoryComplete', false] },
  ownershipHistory: { $concatArrays: [
   { $cond: [{ $gt: [{ $size: { $ifNull: ['$ownershipHistory', []] } }, 0] }, '$ownershipHistory', { $literal: [baseline] }] },
   { $literal: [event] }
  ] }
 } }];
}
function recordedHistory(owned) {
 return owned.ownershipHistory?.length ? owned.ownershipHistory : [{ owner: { id: owned.userId, name: null }, receivedAt: null, method: 'legacy_recorded' }];
}
module.exports = { userSnapshot, serverSnapshot, newCardHistory, transferUpdate, recordedHistory };
