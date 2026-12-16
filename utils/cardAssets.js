"use strict";
const path = require("path");
const designs = require("../data/cardDesigns");
const events = require("./events");
const ROOT = path.resolve(__dirname, "..");
function imagePath(card) {
  const image=card.image || card.rawImage;
  if (!image) throw new Error(`Card ${card.id} has no image`);
  if (/^https?:\/\//i.test(image) || path.isAbsolute(image)) return image;
  const normalized=String(image).replace(/\\/g,"/");
  return path.resolve(ROOT, normalized.startsWith("images/") ? normalized : `images/${normalized}`);
}
function defaultFrame(card,season) {
  const event=events.cardEvent(card);
  if(event?.frame)return path.resolve(ROOT,event.frame);
  const file=designs.seasons[season]?.frames?.[String(card.tier).toLowerCase()];
  if(!file)throw new Error(`No default ${card.tier} frame configured for season ${season}`);
  return path.resolve(ROOT,file);
}
function canFrame(card) { return !!card && card.frameable === true && !card.event && String(card.tier).toLowerCase() !== 'mythical'; }
module.exports={imagePath,defaultFrame,canFrame};
