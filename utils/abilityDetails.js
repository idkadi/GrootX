'use strict';
// Display text for the existing engine effects. Both card commands use the
// engine's mapping and names; this module does not assign or change abilities.
const { getAbilityKey } = require('../data/abilityMappings');
const { abilityName } = require('./abilityNames');
const descriptions = {
 iron_man_legendary: 'On reveal: give all your revealed cards +2 power and reduce one random revealed enemy card by 2.',
 iron_man_epic: 'On reveal: give your revealed cards at this location +2 power.',
 iron_man_rare: 'Privately reveal enemy shields during this turn and the next.',
 spider_man_legendary: 'Choose another friendly card and an enemy card to exchange their battle ownership. Power stays attached to each card.',
 spider_man_epic: 'Choose two enemy cards at different locations and exchange their positions.',
 spider_man_rare: 'Ongoing: gain +2 power while another friendly Spider-Society member is at this location.',
 hulk_legendary: 'Choose an enemy card and reduce its power by half of its non-negative current power, rounded down.',
 hulk_epic: 'Become immune to enemy card effects for this turn and the next two turns.',
 hulk_rare: 'Ongoing: gain +1 power for each other friendly Hulk, She-Hulk or Red Hulk on the board.',
 thor_legendary: 'Choose a location and reduce each revealed enemy card there by 3 power.',
 thor_epic: 'Break one enemy location shield at a chosen location.',
 thor_rare: 'Ongoing: gain +1 power for each other friendly Thor, Loki or Odin on the board.',
 thanos_legendary: 'Choose a random location. Deduct half the total non-negative power of its eligible enemy cards, rounded down, from the enemy location score.',
 captain_america_legendary: 'Create a board-wide shield that blocks one incoming enemy attack.',
 captain_america_epic: 'Create a shield at this location that blocks one incoming enemy attack there.',
 hawkeye_legendary: 'Your next qualifying attack bypasses enemy shields across the board.',
 hawkeye_epic: 'Your next qualifying attack at this location bypasses enemy shields.',
 hawkeye_rare: 'On reveal: give friendly original Avengers at this location +2 power.',
 black_widow_legendary: 'Choose an unused enemy weapon and disable it for this turn and the next two turns. An enemy board shield can block this.',
 black_widow_epic: 'Add +5 to your score at this location.',
 black_widow_rare: 'Ongoing: gain +1 power for each other friendly original Avenger on the board.',
 venom_legendary: 'Choose another friendly Spider-family card here and give it power equal to Venom’s current battle power.',
 venom_epic: 'Choose an enemy Spider-family card and reduce its power by half of its non-negative current power, rounded down.',
 wolverine_legendary: 'Immune to enemy card effects. Gain +1 power at the end of each turn while revealed on the board.',
 wolverine_epic: 'Gain +1 power at the end of each turn while revealed on the board.',
 wolverine_rare: 'Ongoing: gain +1 power for each other friendly X-Mansion member or Deadpool on the board.',
 scarlet_witch_legendary: 'Choose an enemy card and reduce its power to 1 if its current power is above 1.',
 scarlet_witch_epic: 'Reflect the next eligible enemy ability affecting your cards or score at this location.',
 scarlet_witch_rare: 'Ongoing: gain +1 power for each other friendly Kamar-Taj member on the board.',
 loki_legendary: 'Choose another friendly card and an enemy card to exchange their battle ownership. Power stays attached to each card.',
 loki_epic: 'Choose an enemy card, reduce it by 3 power and gain +3 power if the reduction succeeds.',
 daredevil_legendary: 'Add +3 to your score at every location and deduct 2 from each unprotected enemy location score.',
 daredevil_epic: 'Choose an enemy card and reduce its power by 5.',
 daredevil_rare: 'Ongoing: gain +1 power for each other friendly Hell’s Kitchen member on the board.',
 punisher_legendary: 'Deduct 4 from each unprotected enemy location score.',
 punisher_epic: 'Prevent the opponent from placing new cards at this location next turn. Movement is still allowed; shields or reflection can stop or redirect this.',
 doctor_strange_legendary: 'Replace this location with a chosen location that is not already in the battle. Cards stay in place; enemy protection can block the change.',
 doctor_strange_epic: 'Move a friendly card from another location to this one if space is available.',
 black_panther_legendary: 'Add +4 to your score at every location and create a board shield lasting through this turn.',
 black_panther_epic: 'On reveal: gain +2 power for each other revealed friendly card at this location.',
 silver_surfer_epic: 'Return a chosen enemy card to its owner’s hand.',
 silver_surfer_rare: 'Ongoing: gain +1 power for each other friendly Silver Surfer or Fantastic Four member on the board.',
 doctor_doom_epic: 'Replace a random enemy hand card with an eligible unused Uncommon, Rare, Epic or Legendary card from that player’s collection. This changes only the battle copy.',
 spider_man_2099_legendary: 'Ongoing: gain +2 power for every other revealed Spider-Society member on either side of the board.',
 miles_morales_legendary: 'Immune to enemy card effects. On reveal: gain +2 per other friendly Spider-family card here and reduce a chosen enemy Spider-family card by 2.',
 deadpool_legendary: 'Intercept individual enemy effects aimed at your other cards during this turn and the next. Return to your hand at the end of the next turn, resetting ability state.',
 knull_legendary: 'Destroy revealed enemy Symbiote cards, bypassing shields. Individual immunity can still protect them.',
 galactus_epic: 'On reveal: gain +8 power if no other friendly card is at this location.',
 reed_richards_epic: 'Ongoing: add +2 to your score at each other location and gain +1 power per other friendly Fantastic Four member on the board.',
 sue_storm_epic: 'Hide through next turn and privately scan the enemy hand during that period. Gain +1 power at each turn end during it; you may reveal her early.',
 human_torch_epic: 'On reveal: gain +4 power. Ongoing: gain +1 power per other friendly Fantastic Four member on the board.',
 the_thing_epic: 'Immune to enemy power reductions, movement, swaps and returns. Ongoing: gain +1 power per other friendly Fantastic Four member on the board.'
};
function abilityField(card) {
 const key = getAbilityKey(card);
 return { name: '⚡ Ability', value: key ? `**${abilityName(key)}**\n${descriptions[key] || 'Description unavailable.'}` : 'No ability assigned.' };
}
module.exports = { descriptions, abilityField };
