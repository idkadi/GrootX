"use strict";
const renderCard = require("./renderCard");
module.exports = (card, selectedSeason = null) => {
  const season = selectedSeason ?? card.season ?? 0;
  return renderCard({ ...card, season }, null, { season, event: card.event });
};
