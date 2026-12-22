const fs = require("fs");
const path = require("path");

const {
  AttachmentBuilder,
  EmbedBuilder,
} = require("discord.js");

const { createCanvas, loadImage } = require("canvas");
const renderCard = require("./renderCard");
const backgrounds = require("../data/backgrounds.js");

const slotsPath = path.join(
  __dirname,
  "../data/layouts/slots.json"
);

const backgroundsPath = path.join(
  __dirname,
  "../images/backgrounds"
);

function loadJSON(filePath) {
  if (!fs.existsSync(filePath)) return {};

  return JSON.parse(
    fs.readFileSync(filePath, "utf8")
  );
}

function asCards(data) {
  return Array.isArray(data)
    ? data
    : data.cards || [];
}

const eventKey = value =>
  String(value ?? "").trim().toLowerCase();

function seasonOf(record) {
  const value = String(
    record.season ?? record.cardSeason ?? 0
  ).trim().toLowerCase();

  if (!/^(?:s)?\d+$/.test(value)) {
    throw new Error("Invalid card season.");
  }

  const season = Number(value.replace(/^s/, ""));

  if (!Number.isSafeInteger(season)) {
    throw new Error("Invalid card season.");
  }

  return season;
}

function catalogFor(season) {
  // S0: cards.js
  // S1: season1.js
  // S2: season2.js, and so on.
  const file = path.join(
    __dirname,
    "../data",
    season === 0 ? "season0.js" : `season${season}.js`
  );

  if (!fs.existsSync(file)) {
    throw new Error(
      `Season ${season} catalog is unavailable.`
    );
  }

  const cards = asCards(require(file));

  if (!Array.isArray(cards)) {
    throw new Error(
      `Season ${season} catalog has an invalid format.`
    );
  }

  return cards;
}

async function resolveCard(
  db,
  userId,
  placed,
  getLegacyCopies
) {
  const code = typeof placed === "string"
    ? placed
    : placed.code ?? placed.cardCode;

  let owned;

  if (code != null) {
    owned = await db.collection("collections").findOne({
      userId,
      code: String(code).trim().toLowerCase()
    });

    if (!owned) {
      throw new Error(
        "Placed card is no longer in your collection."
      );
    }
  } else {
    // Recover old slots only when the owned copy is unambiguous.
    const copies = await getLegacyCopies();

    const matches = copies.filter(card => {
      if (
        card.cardId == null ||
        placed.cardId == null ||
        String(card.cardId) !== String(placed.cardId)
      ) {
        return false;
      }

      if (
        placed.season != null ||
        placed.cardSeason != null
      ) {
        try {
          if (seasonOf(card) !== seasonOf(placed)) {
            return false;
          }
        } catch {
          return false;
        }
      }

      return (
        placed.event == null ||
        eventKey(card.event) === eventKey(placed.event)
      );
    });

    if (matches.length !== 1) {
      throw new Error(
        "Re-place this card using its code; " +
        "the old slot cannot identify its exact copy."
      );
    }

    owned = matches[0];
  }

  const season = seasonOf(owned);

  const candidates = catalogFor(season).filter(card =>
    card.id != null &&
    owned.cardId != null &&
    String(card.id) === String(owned.cardId)
  );

  const matches = candidates.filter(card =>
    eventKey(card.event) === eventKey(owned.event)
  );

  let card = matches.length === 1
    ? matches[0]
    : null;

  // Older event records may lack an event flag.
  if (
    !card &&
    !owned.event &&
    candidates.length === 1
  ) {
    card = candidates[0];
  }

  if (!card) {
    throw new Error(
      "Card catalog entry is missing or ambiguous."
    );
  }

  const event = owned.event || card.event || null;

  return {
    card: {
      ...card,
      season,
      event
    },
    owned: {
      ...owned,
      season,
      event
    }
  };
}

function getBackgroundData(page) {
  const savedBgId =
    page.background !== undefined &&
    page.background !== null
      ? Number(page.background)
      : 0;

  return (
    backgrounds.find(bg =>
      Number(bg.id) === savedBgId
    ) ||
    backgrounds.find(bg =>
      Number(bg.id) === 0
    )
  );
}

async function generateAlbumPage(
  db,
  album,
  page,
  pageNumber
) {
  const slotsData = loadJSON(slotsPath);
  const warnings = [];
  const renderedCopies = new Map();

  let legacyCopies;
  let renderedCount = 0;

  // Query the full collection only if a legacy slot requires it.
  const getLegacyCopies = () =>
    legacyCopies ||= db
      .collection("collections")
      .find({ userId: album.userId })
      .toArray();

  const slotPositions =
    slotsData[String(page.layout)];

  if (!Array.isArray(slotPositions)) {
    throw new Error("Slot positions not found.");
  }

  const bgData = getBackgroundData(page);

  if (!bgData) {
    throw new Error("Background data not found.");
  }

  const bgPath = path.join(
    backgroundsPath,
    bgData.file
  );

  if (!fs.existsSync(bgPath)) {
    throw new Error(
      `Background image not found: ${bgData.file}`
    );
  }

  const canvas = createCanvas(1600, 900);
  const ctx = canvas.getContext("2d");

  const bg = await loadImage(bgPath);
  ctx.drawImage(bg, 0, 0, 1600, 900);

  const placedCards = page.slots || [];

  for (let i = 0; i < slotPositions.length; i++) {
    const placed = placedCards[i];

    if (!placed) continue;

    const slot = slotPositions[i];

    try {
      const { card, owned } = await resolveCard(
        db,
        album.userId,
        placed,
        getLegacyCopies
      );

      // Always pass the live owned record.
      // renderCard chooses its equipped/event/default frame.
      const identity = String(owned.code);

      let cardImage = renderedCopies.get(identity);

      if (!cardImage) {
        const buffer = await renderCard(
          card,
          owned.serial ?? "?",
          owned
        );

        cardImage = await loadImage(buffer);
        renderedCopies.set(identity, cardImage);
      }

      ctx.drawImage(
        cardImage,
        slot.x,
        slot.y,
        slot.width,
        slot.height
      );

      renderedCount++;
    } catch (error) {
      console.error(
        `[viewalbum] Slot ${i + 1}:`,
        error
      );

      warnings.push(
        `Slot ${i + 1}: ${error.message}`
      );
    }
  }

  const fileName = `album-page-${Date.now()}.png`;

  const file = new AttachmentBuilder(
    canvas.toBuffer("image/png"),
    { name: fileName }
  );

  const embed = new EmbedBuilder()
    .setColor(0x00aeff)
    .setTitle(`📖 ${album.name}`.slice(0, 256))
    .setDescription(
      `📄 Page **${pageNumber}/${album.pages.length}**` +
      ` • ⭐ ${renderedCount}/${slotPositions.length} Cards`
    )
    .setImage(`attachment://${fileName}`);

  if (warnings.length) {
    embed.addFields({
      name: "⚠️ Cards needing attention",
      value: warnings.join("\n").slice(0, 1024)
    });
  }

  return { embed, file };
}


module.exports = { generateAlbumPage, resolveCard };
