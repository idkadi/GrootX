"use strict";
const data = require("../data/seriesAliases");
const key = value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
function resolve(query, cards) {
  const names=[...new Set(cards.filter(c=>!c.event).map(c=>c.appearance))];
  const alias=Object.entries(data.aliases).find(([a])=>key(a)===key(query));
  const wanted=alias?.[1]||query;
  const exact=names.find(n=>key(n)===key(wanted));
  if(exact)return exact;
  const legacy=names.filter(n=>Object.values(data.legacyNames).some(s=>(s[n]||[]).some(a=>key(a)===key(wanted))));
  if(legacy.length===1)return legacy[0];
  const partial=names.filter(n=>key(n).includes(key(wanted)));
  return partial.length===1?partial[0]:null;
}
function claimNames(name,season,event) {
  return [...new Set([name,...(data.legacyNames[season]?.[name]||[]),...(event?[event.name,event.shortName]:[])])].filter(Boolean);
}
module.exports={key,resolve,claimNames};
