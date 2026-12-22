const {
  createCanvas,
  loadImage,
  registerFont
} = require("canvas");

const path = require("path");
const renderCard = require("./renderCard");

registerFont(
  path.join(
    __dirname,
    "..",
    "fonts",
    "Oswald-Bold.ttf"
  ),
  {
    family: "Oswald"
  }
);

const COLORS = {
  common: "#8B5A2B",
  uncommon: "#BFC7D5",
  rare: "#FFD700",
  epic: "#7A2CFF",
  legendary: "#E53935",
  special: "#D4AF37",
  mythical: "#000000"
};

// ==========================================
// INFO RENDERER
// ==========================================

async function renderInfo(
  card,
  selectedSeason = null
) {
  // Accept the updated image field and preserve legacy rawImage compatibility.
  const artwork = card.rawImage || card.image;

  /*
   * Priority:
   *
   * 1. Season explicitly selected by info command
   * 2. Season stored on card
   * 3. Old cards default to Season 0
   */

  const season = Number(
    selectedSeason ??
    card.season ??
    0
  );

  // ========================================
  // VALIDATE SEASON
  // ========================================

  if (
    ![0, 1].includes(season)
  ) {
    throw new Error(
      `Unsupported card season: ${season}`
    );
  }

  // ========================================
  // SEASON 1
  // RAW IMAGE + SEPARATE TIER FRAME
  // ========================================

  // Complete artwork uses the same passthrough path in every season.
  if (card.preRendered === true) {
    return renderCard({ ...card, season }, null, { season });
  }

  if (season === 1 || card.event || String(card.tier).trim().toLowerCase() === "mythical") {
    /*
     * IMPORTANT:
     *
     * Info is showing the BASE version
     * of the S1 card.
     *
     * We deliberately do not pass an
     * owned frameId here.
     *
     * renderCard will therefore use:
     *
     * S1 rawImage
     *       ↓
     * default tier frame
     *       ↓
     * character name
     *       ↓
     * appearance / movie name
     */

    return renderCard(
      {
        ...card,
        season
      },

      null,

      {
        season
      }
    );
  }

  // ========================================
  // SEASON 0
  // OLD COLOURED CARD DESIGN
  // ========================================

  const W = 1054;
  const H = 1492;

  const canvas =
    createCanvas(
      W,
      H
    );

  const ctx =
    canvas.getContext("2d");

  const tier =
    String(
      card.tier ||
      "common"
    ).toLowerCase();

  const color =
    COLORS[tier] ||
    COLORS.common;

  // ========================================
  // S0 RAW IMAGE
  // ========================================

  if (!artwork) {
    throw new Error(
      `Season 0 card ${card.id} is missing image artwork.`
    );
  }

  const imagePath =
    path.join(
      __dirname,
      "..",
      "images",
      artwork
    );

  const rawImage =
    await loadImage(
      imagePath
    );

  // ========================================
  // TIER COLOURED BACKGROUND
  // ========================================

  ctx.fillStyle =
    color;

  ctx.fillRect(
    0,
    0,
    W,
    H
  );

  const margin = 36;
  const radius = 18;

  const imageX =
    margin;

  const imageY =
    margin;

  const imageWidth =
    W -
    margin * 2;

  const imageHeight =
    H -
    margin * 2;

  // ========================================
  // IMAGE COVER
  // ========================================

  const scale =
    Math.max(
      imageWidth /
        rawImage.width,

      imageHeight /
        rawImage.height
    );

  const drawWidth =
    rawImage.width *
    scale;

  const drawHeight =
    rawImage.height *
    scale;

  const drawX =
    imageX +
    (
      imageWidth -
      drawWidth
    ) / 2;

  const drawY =
    imageY +
    (
      imageHeight -
      drawHeight
    ) / 2;

  roundedClip(
    ctx,
    imageX,
    imageY,
    imageWidth,
    imageHeight,
    radius
  );

  ctx.drawImage(
    rawImage,
    drawX,
    drawY,
    drawWidth,
    drawHeight
  );

  ctx.restore();

  // ========================================
  // LOWER COLOURED PANEL
  // ========================================

  const panelY =
    1210;

  const panelHeight =
    H -
    panelY -
    margin;

  const gradient =
    ctx.createLinearGradient(
      imageX,
      panelY,
      imageX +
        imageWidth,
      panelY
    );

  gradient.addColorStop(
    0,
    hexToRgba(
      color,
      0.9
    )
  );

  gradient.addColorStop(
    1,
    hexToRgba(
      color,
      0.72
    )
  );

  ctx.fillStyle =
    gradient;

  ctx.fillRect(
    imageX,
    panelY,
    imageWidth,
    panelHeight
  );

  // ========================================
  // TEXT SETTINGS
  // ========================================

  ctx.fillStyle =
    "#FFFFFF";

  ctx.textAlign =
    "left";

  ctx.textBaseline =
    "alphabetic";

  // ========================================
  // TIER
  // ========================================

  /*
   * INFO shows tier instead of serial.
   */

  ctx.font =
    "700 32px Oswald";

  ctx.fillText(
    String(
      card.tier ||
      "COMMON"
    ).toUpperCase(),

    70,
    1285
  );

  // ========================================
  // CHARACTER NAME
  // ========================================

  const cardName =
    String(
      card.name ||
      "UNKNOWN"
    ).toUpperCase();

  let nameFontSize =
    54;

  do {
    ctx.font =
      `700 ${nameFontSize}px Oswald`;

    if (
      ctx
        .measureText(
          cardName
        )
        .width <= 900
    ) {
      break;
    }

    nameFontSize -= 2;

  } while (
    nameFontSize > 38
  );

  ctx.fillText(
    cardName,
    70,
    1365
  );

  // ========================================
  // APPEARANCE / MOVIE
  // ========================================

  const appearance =
    String(
      card.appearance ||
      card.show ||
      ""
    ).toUpperCase();

  let appearanceFontSize =
    34;

  do {
    ctx.font =
      `700 ${appearanceFontSize}px Oswald`;

    if (
      ctx
        .measureText(
          appearance
        )
        .width <= 900
    ) {
      break;
    }

    appearanceFontSize--;

  } while (
    appearanceFontSize > 24
  );

  ctx.fillText(
    appearance,
    70,
    1425
  );

  // ========================================
  // OUTPUT
  // ========================================

  return canvas.toBuffer(
    "image/png"
  );
}

// ==========================================
// ROUNDED CLIP
// ==========================================

function roundedClip(
  ctx,
  x,
  y,
  width,
  height,
  radius
) {
  ctx.save();

  roundedRect(
    ctx,
    x,
    y,
    width,
    height,
    radius
  );

  ctx.clip();
}

// ==========================================
// ROUNDED RECTANGLE
// ==========================================

function roundedRect(
  ctx,
  x,
  y,
  width,
  height,
  radius
) {
  ctx.beginPath();

  ctx.moveTo(
    x + radius,
    y
  );

  ctx.lineTo(
    x +
      width -
      radius,
    y
  );

  ctx.quadraticCurveTo(
    x + width,
    y,
    x + width,
    y + radius
  );

  ctx.lineTo(
    x + width,
    y +
      height -
      radius
  );

  ctx.quadraticCurveTo(
    x + width,
    y + height,
    x +
      width -
      radius,
    y + height
  );

  ctx.lineTo(
    x + radius,
    y + height
  );

  ctx.quadraticCurveTo(
    x,
    y + height,
    x,
    y +
      height -
      radius
  );

  ctx.lineTo(
    x,
    y + radius
  );

  ctx.quadraticCurveTo(
    x,
    y,
    x + radius,
    y
  );

  ctx.closePath();
}

// ==========================================
// HEX → RGBA
// ==========================================

function hexToRgba(
  hex,
  alpha
) {
  const value =
    Number.parseInt(
      hex.replace(
        "#",
        ""
      ),
      16
    );

  return (
    `rgba(` +
    `${(value >> 16) & 255}, ` +
    `${(value >> 8) & 255}, ` +
    `${value & 255}, ` +
    `${alpha})`
  );
}

module.exports =
  renderInfo;