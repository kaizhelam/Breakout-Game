/* =============================================================================
   ImmerBreak — Main Game Script
   - Non-functional refactor: comments, structure, readability improvements.
   - No code/logic changes (only comments and whitespace).
   ========================================================================== */

/* ============================================================================
   Canvas & Rendering Context
   ========================================================================== */
// Canvas element and 2D context (alpha:false for better performance on fills)
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d", { alpha: false });

// Device pixel ratio & logical view size (CSS pixels used in game logic)
let DPR = Math.max(1, window.devicePixelRatio || 1);
let VIEW_W = 0, VIEW_H = 0; // “View” size in CSS pixels


/* ============================================================================
   Theme / Colors (single source of truth)
   ========================================================================== */
const GAME_BLUE = "#00679A";
const HUD_COLOR = GAME_BLUE;


/* ============================================================================
   Game Config & Brick Grid Dimensions
   ========================================================================== */
const BASE_W = 800;        // Reference width for proportional scaling
const MAX_LIVES = 3;
const SPEED_GROWTH = 1.05; // +5% speed on each bounce (capped by MAX_SPEED)
const MAX_SPEED = 10;

const brickRowCount = 9;   // columns across (x)
const brickColumnCount = 5;// rows down (y)

// Brick strength colors: 1=green, 2=orange, 3=red
const BRICK_COLORS = { 1: "#2ecc71", 2: "#f39c12", 3: "#e74c3c" };


/* ============================================================================
   Background: Retro Pixel-Star Sprites (Parallax)
   ========================================================================== */
const SPACE_BG = "#01030d"; // Slightly darker for more contrast
// Two parallax layers; denser & faster layer in front
const STAR_LAYERS = [
  { density: 0.11, speed: 0.18, aMin: 0.32, aMax: 0.50, scaleMin: 2, scaleMax: 3 }, // back
  { density: 0.16, speed: 0.33, aMin: 0.40, aMax: 0.70, scaleMin: 3, scaleMax: 5 }, // front
];

let starLayers = []; // Each: { canvas, h, offset, speed }

// Global twinkle (“breathing”) state per layer
let twinkleT = 0;
const TWINKLE = { enabled: true, amp: 0.16, speed: 0.03, perLayerPhase: [0.0, 1.3] };

/** Sprite atlas (0=off, 1=arm, 2=core) used to stamp pixel stars. */
const SPRITES = {
  dot: [[1]],
  diamond: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 1, 0],
  ],
  star4_small: [
    [0, 0, 1, 0, 0],
    [0, 0, 1, 0, 0],
    [1, 1, 2, 1, 1],
    [0, 0, 1, 0, 0],
    [0, 0, 1, 0, 0],
  ],
  star4_big: [
    [0, 0, 0, 1, 0, 0, 0],
    [0, 0, 0, 1, 0, 0, 0],
    [0, 0, 1, 1, 1, 0, 0],
    [1, 1, 1, 2, 1, 1, 1],
    [0, 0, 1, 1, 1, 0, 0],
    [0, 0, 0, 1, 0, 0, 0],
    [0, 0, 0, 1, 0, 0, 0],
  ],
};

/** Random sprite picker weighted by simple thresholds. */
function pickSprite() {
  const r = Math.random();
  if (r < 0.55) return SPRITES.dot;
  if (r < 0.75) return SPRITES.diamond;
  if (r < 0.90) return SPRITES.star4_small;
  return SPRITES.star4_big;
}

/**
 * Draw a tiny pixel sprite with optional center halo (value==2).
 * @param {CanvasRenderingContext2D} ctx2d
 */
function drawSprite(ctx2d, sprite, x, y, scale, baseAlpha) {
  for (let j = 0; j < sprite.length; j++) {
    for (let i = 0; i < sprite[j].length; i++) {
      const v = sprite[j][i];
      if (!v) continue;
      const a = baseAlpha * (v === 2 ? 1.0 : 0.80);
      ctx2d.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      ctx2d.fillRect((x + i * scale) | 0, (y + j * scale) | 0, scale, scale);
    }
  }

  // Subtle 1px plus-shaped halo around a "core" pixel
  const midY = (sprite.length >> 1), midX = (sprite[0].length >> 1);
  if (sprite[midY] && sprite[midY][midX] === 2) {
    const haloA = baseAlpha * 0.35;
    const cx = (x + midX * scale) | 0;
    const cy = (y + midY * scale) | 0;
    const s = Math.max(1, Math.floor(scale / 2));
    ctx2d.fillStyle = `rgba(255,255,255,${(haloA).toFixed(3)})`;
    ctx2d.fillRect(cx - s, cy, scale + s * 2, s); // horizontal glow
    ctx2d.fillRect(cx, cy - s, s, scale + s * 2); // vertical glow
  }
}

/** Inclusive random float helper. */
function rand(min, max) { return min + Math.random() * (max - min); }

/**
 * Build a single star layer into an offscreen canvas.
 * Density is normalized per 10k pixels for consistent distribution.
 */
function buildStarLayer(width, height, density, aMin, aMax, scaleMin, scaleMax) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const x = c.getContext("2d", { alpha: true });

  const area = width * height;
  const count = Math.floor((area / 10000) * density);

  for (let s = 0; s < count; s++) {
    const sprite = pickSprite();
    const scale = Math.max(1, Math.floor(rand(scaleMin, scaleMax + 1)));
    const sw = sprite[0].length * scale;
    const sh = sprite.length * scale;
    const px = (Math.random() * (width - sw)) | 0;
    const py = (Math.random() * (height - sh)) | 0;
    const alpha = rand(aMin, aMax);
    drawSprite(x, sprite, px, py, scale, alpha);
  }
  return c;
}

/** Initialize parallax star layers sized to current view height. */
function initStarBackground() {
  starLayers = STAR_LAYERS.map(cfg => {
    const h2 = Math.max(2, Math.floor(VIEW_H * 2));
    const c = buildStarLayer(
      VIEW_W, h2,
      cfg.density, cfg.aMin, cfg.aMax,
      cfg.scaleMin, cfg.scaleMax
    );
    return { canvas: c, h: h2, offset: 0, speed: cfg.speed };
  });
}

/** Advance star offsets & twinkle phase; called once per frame. */
function updateStars() {
  for (const layer of starLayers) {
    layer.offset += layer.speed;
    if (layer.offset >= layer.h) layer.offset -= layer.h;
  }
  twinkleT += TWINKLE.speed;
}

/** Draw parallax starfield with optional subtle twinkle. */
function drawBackground() {
  // Base fill
  ctx.fillStyle = SPACE_BG;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Parallax draw with subtle brightness pulse
  for (let li = 0; li < starLayers.length; li++) {
    const layer = starLayers[li];
    if (TWINKLE.enabled) {
      const phase = TWINKLE.perLayerPhase[li] || 0;
      const boost = 1 + TWINKLE.amp * Math.sin(twinkleT + phase);
      ctx.globalAlpha = boost;
    }

    const off = Math.floor(layer.offset), h = layer.h;
    const sliceH1 = Math.min(VIEW_H, h - off);
    if (sliceH1 > 0) {
      ctx.drawImage(layer.canvas, 0, off, VIEW_W, sliceH1, 0, 0, VIEW_W, sliceH1);
    }
    const sliceH2 = VIEW_H - sliceH1;
    if (sliceH2 > 0) {
      ctx.drawImage(layer.canvas, 0, 0, VIEW_W, sliceH2, 0, sliceH1, VIEW_W, sliceH2);
    }
    ctx.globalAlpha = 1;
  }
}


/* ============================================================================
   Static Starfield for Home / Overlays (Logo-safe)
   ========================================================================== */
/**
 * Render a non-animated starfield to an element’s background image.
 * Keeps UI readable with a vignette and avoids parallax/twinkle.
 */
function renderStaticOverlayStarfield(targetId = "start-screen") {
  const w = window.innerWidth;
  const h = window.innerHeight;

  // Draw once to an offscreen canvas
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const xx = off.getContext("2d", { alpha: false });

  // Base fill
  xx.fillStyle = SPACE_BG;
  xx.fillRect(0, 0, w, h);

  // Build and stamp the same layers you use in-game, but static
  const staticLayers = STAR_LAYERS.map(cfg =>
    buildStarLayer(
      w, h,
      cfg.density, cfg.aMin, cfg.aMax,
      cfg.scaleMin, cfg.scaleMax
    )
  );
  staticLayers.forEach(layer => xx.drawImage(layer, 0, 0));

  // Subtle vignette so UI text stays readable
  const g = xx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0.0, "rgba(0,0,0,0)");
  g.addColorStop(1.0, "rgba(0,0,0,0.40)");
  xx.fillStyle = g;
  xx.fillRect(0, 0, w, h);

  // Apply as CSS background to the overlay
  const url = off.toDataURL("image/png");
  const el = document.getElementById(targetId);
  if (el) {
    el.style.backgroundImage = `url(${url})`;
    el.style.backgroundSize = "cover";
    el.style.backgroundPosition = "center";
    el.style.backgroundRepeat = "no-repeat";
    el.style.backgroundColor = SPACE_BG; // Fallback color while loading
  }
}


/* ============================================================================
   Game State
   ========================================================================== */
let gameMode = 1;           // 1=single, 2=dual paddles
let lives = MAX_LIVES;
let score = 0;

let animId = null;
let balls = [];             // each: { x, y, size, speed, dx, dy }

const paddle1 = { x: 0, y: 0, w: 100, h: 14, dx: 0 };
const paddle2 = { x: 0, y: 0, w: 100, h: 14, dx: 0, enabled: false };

const brickInfo = {
  w: 70, h: 20, padding: 10, offsetX: 45, offsetY: 60, visible: true,
};


/* ============================================================================
   Brick Grid (levels will paint visibility/strength)
   ========================================================================== */
const bricks = Array.from({ length: brickRowCount }, () =>
  Array.from({ length: brickColumnCount }, () => ({
    x: 0, y: 0, w: brickInfo.w, h: brickInfo.h,
    visible: false, maxHits: 1, hits: 0
  }))
);


/* ============================================================================
   Scaling & Layout
   ========================================================================== */
let SCALE = 1;

/** Recompute SCALE and apply sizes/positions proportionally to BASE_W. */
function applyScale() {
  // Keep proportions relative to a base design
  SCALE = Math.min(VIEW_W / BASE_W, VIEW_H / (BASE_W * 0.75));

  // Paddles
  paddle1.w = Math.round(100 * SCALE);
  paddle1.h = Math.round(14 * SCALE);
  paddle2.w = paddle1.w;
  paddle2.h = paddle1.h;

  placePaddles();

  // Ball size (updated for all existing balls)
  const newBallSize = Math.round(12 * SCALE);
  balls.forEach(b => (b.size = newBallSize));

  // Bricks — make grid ~80% of view width and centered
  const targetWidth = VIEW_W * 0.9;
  const cols = brickRowCount;
  const pad = Math.max(10 * SCALE, Math.floor(targetWidth * 0.0125));
  const w = Math.floor((targetWidth - pad * (cols - 1)) / cols);

  brickInfo.w = w;
  brickInfo.h = Math.round(24 * SCALE);
  brickInfo.padding = pad;
  brickInfo.offsetX = Math.floor((VIEW_W - (cols * w + (cols - 1) * pad)) / 2);
  brickInfo.offsetY = Math.round(60 * SCALE);
}

/** Compute brick rectangles from brickInfo. */
function layoutBricks() {
  for (let i = 0; i < brickRowCount; i++) {
    for (let j = 0; j < brickColumnCount; j++) {
      const x = i * (brickInfo.w + brickInfo.padding) + brickInfo.offsetX;
      const y = j * (brickInfo.h + brickInfo.padding) + brickInfo.offsetY;
      bricks[i][j].x = x;
      bricks[i][j].y = y;
      bricks[i][j].w = brickInfo.w;
      bricks[i][j].h = brickInfo.h;
    }
  }
}

/** Place paddles according to game mode (shared bottom margin). */
function placePaddles() {
  const marginBottom = Math.round(40 * SCALE);
  paddle1.y = VIEW_H - marginBottom;
  paddle2.y = VIEW_H - marginBottom;

  if (gameMode === 1) {
    if (!Number.isFinite(paddle1.x)) paddle1.x = (VIEW_W - paddle1.w) / 2;
    clampFullWidth(paddle1);
    paddle2.x = VIEW_W * 0.75 - paddle2.w / 2;
  } else {
    if (!Number.isFinite(paddle1.x)) paddle1.x = VIEW_W * 0.25 - paddle1.w / 2;
    if (!Number.isFinite(paddle2.x)) paddle2.x = VIEW_W * 0.75 - paddle2.w / 2;
    clampToHalf(paddle1, "left");
    clampToHalf(paddle2, "right");
  }
}

/** Clamp paddle to its half of the screen (for 2P mode). */
function clampToHalf(paddle, side) {
  const half = VIEW_W / 2;
  const minX = side === "left" ? 0 : half;
  const maxX = side === "left" ? half - paddle.w : VIEW_W - paddle.w;
  paddle.x = Math.min(Math.max(paddle.x, minX), maxX);
}

/** Clamp paddle to full width (for 1P mode). */
function clampFullWidth(paddle) {
  paddle.x = Math.min(Math.max(paddle.x, 0), VIEW_W - paddle.w);
}


/* ============================================================================
   Visual Helpers (colors, paths)
   ========================================================================== */
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgbToHex({ r, g, b }) {
  const to = v => v.toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}
function adjustHex(hex, amt) {
  const { r, g, b } = hexToRgb(hex);
  const clamp = x => Math.max(0, Math.min(255, x));
  return rgbToHex({ r: clamp(r + amt), g: clamp(g + amt), b: clamp(b + amt) });
}
function rgba(hex, a = 1) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function roundedRectPath(x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}


/* ============================================================================
   Fancy Paddle Rendering
   ========================================================================== */
function drawOnePaddle(p) {
  const x = p.x, y = p.y, w = p.w, h = p.h;
  const radius = Math.max(6, Math.round(8 * SCALE));

  // Fill: vertical gradient (lighter top -> base -> darker bottom)
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0.0, adjustHex(GAME_BLUE, +60));
  grad.addColorStop(0.4, GAME_BLUE);
  grad.addColorStop(1.0, adjustHex(GAME_BLUE, -45));

  // Outer glow (subtle)
  ctx.save();
  ctx.shadowColor = rgba(GAME_BLUE, 0.5);
  ctx.shadowBlur = Math.round(6 * SCALE);
  roundedRectPath(x, y, w, h, radius);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  // Border
  roundedRectPath(x, y, w, h, radius);
  ctx.lineWidth = Math.max(1, Math.round(2 * SCALE));
  ctx.strokeStyle = adjustHex(GAME_BLUE, -70);
  ctx.stroke();

// Top highlight strip (soft, clipped, leak-proof)
{
  const inset  = Math.max(2, Math.round(3 * SCALE));
  const stripH = Math.max(2, Math.round(p.h * 0.22));
  const innerR = Math.max(1, radius - inset);

  ctx.save();

  // Clip strictly to the paddle shape
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y,     x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x,     y + h, radius);
  ctx.arcTo(x,     y + h, x,     y,     radius);
  ctx.arcTo(x,     y,     x + w, y,     radius);
  ctx.closePath();
  ctx.clip();

  // Draw an inset strip that fades out
  const grad = ctx.createLinearGradient(0, y + inset, 0, y + inset + stripH);
  grad.addColorStop(0.0, rgba(adjustHex(GAME_BLUE, +140), 0.36));
  grad.addColorStop(1.0, "rgba(255,255,255,0)");

  roundedRectPath(x + inset, y + inset, w - inset * 2, stripH, innerR * 0.8);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.restore();
}
}

function drawPaddles() {
  drawOnePaddle(paddle1);
  if (paddle2.enabled) drawOnePaddle(paddle2);
}


/* ============================================================================
   Fancy Bricks Rendering
   ========================================================================== */
function brickColor(brick) {
  return BRICK_COLORS[brick.hits];
}

function drawBrick(brick) {
  const { x, y, w, h } = brick;
  const base = brickColor(brick);
  const r = Math.max(3, Math.round(6 * SCALE)); // corner radius

  // 3D beveled fill
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0.0, adjustHex(base, +35)); // top edge lighter
  grad.addColorStop(0.5, base);
  grad.addColorStop(1.0, adjustHex(base, -40)); // bottom edge darker

  // Fill
  roundedRectPath(x, y, w, h, r);
  ctx.fillStyle = grad;
  ctx.fill();

  // Border
  roundedRectPath(x, y, w, h, r);
  ctx.lineWidth = Math.max(1, Math.round(2 * SCALE));
  ctx.strokeStyle = adjustHex(base, -80);
  ctx.stroke();

// Top highlight strip (soft, clipped, leak-proof)
{
  const inset  = Math.max(2, Math.round(2.5 * SCALE));
  const stripH = Math.max(2, Math.round(h * 0.22));
  const innerR = Math.max(1, r - inset);

  ctx.save();

  // Clip strictly to the brick shape
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y,     x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x,     y + h, r);
  ctx.arcTo(x,     y + h, x,     y,     r);
  ctx.arcTo(x,     y,     x + w, y,     r);
  ctx.closePath();
  ctx.clip();

  // Lighten relative to the brick base so strength colors still look right
  const grad = ctx.createLinearGradient(0, y + inset, 0, y + inset + stripH);
  grad.addColorStop(0.0, rgba(adjustHex(base, +140), 0.30));
  grad.addColorStop(1.0, "rgba(255,255,255,0)");

  roundedRectPath(x + inset, y + inset, w - inset * 2, stripH, innerR * 0.8);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.restore();
}

  // Subtle glow by strength
  const glowAlpha = brick.maxHits >= 3 ? 0.28 : (brick.maxHits === 2 ? 0.20 : 0.14);
  ctx.save();
  ctx.shadowColor = rgba(adjustHex(base, +10), glowAlpha);
  ctx.shadowBlur = Math.round(4 * SCALE);
  roundedRectPath(x, y, w, h, r);
  ctx.strokeStyle = 'rgba(0,0,0,0)';
  ctx.lineWidth = Math.max(1, Math.round(2 * SCALE));
  ctx.stroke();
  ctx.restore();
}

function drawBricks() {
  for (const column of bricks) {
    for (const brick of column) {
      if (!brick.visible) continue;
      drawBrick(brick);
    }
  }
}


/* ============================================================================
   Fancy Ball Rendering
   ========================================================================== */
const BALL_STYLE = {
  base: GAME_BLUE,     // Keep color consistent with paddles/HUD
  rimDarken: -70,      // Darker outline for definition
  glowAlpha: 0.45,     // Outer glow opacity
  glossAlpha: 0.33,    // Highlight opacity
};

function drawOneBall(ball) {
  const x = ball.x, y = ball.y, r = ball.size;

  // Radial gradient (lighter toward the top-left)
  const grad = ctx.createRadialGradient(
    x - r * 0.45, y - r * 0.55, r * 0.15, // inner hotspot
    x, y, r                                // outer edge
  );
  grad.addColorStop(0.0, adjustHex(BALL_STYLE.base, +70));
  grad.addColorStop(0.45, BALL_STYLE.base);
  grad.addColorStop(1.0, adjustHex(BALL_STYLE.base, -40));

  // Soft outer glow
  ctx.save();
  ctx.shadowColor = rgba(BALL_STYLE.base, BALL_STYLE.glowAlpha);
  ctx.shadowBlur = Math.round(10 * SCALE);

  // Fill sphere
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  // Rim / outline
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(1, Math.round(2 * SCALE));
  ctx.strokeStyle = adjustHex(BALL_STYLE.base, BALL_STYLE.rimDarken);
  ctx.stroke();

  // Glossy highlight crescent along the top-left
  ctx.save();
  ctx.beginPath();
  const glossR = r * 0.9;
  ctx.arc(x - r * 0.25, y - r * 0.35, glossR, 0, Math.PI * 2);
  ctx.clip();

  const gloss = ctx.createRadialGradient(
    x - r * 0.55, y - r * 0.70, r * 0.1,
    x - r * 0.25, y - r * 0.35, glossR
  );
  gloss.addColorStop(0.0, rgba('#FFFFFF', BALL_STYLE.glossAlpha));
  gloss.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = gloss;
  ctx.fill();
  ctx.restore();

  // Tiny specular dot
  const dotR = Math.max(1, Math.round(r * 0.15));
  ctx.beginPath();
  ctx.arc(x - r * 0.45, y - r * 0.55, dotR, 0, Math.PI * 2);
  ctx.fillStyle = rgba('#FFFFFF', 0.75);
  ctx.fill();
}

/** Draw all active balls. */
function drawBalls() {
  for (const ball of balls) drawOneBall(ball);
}


/* ============================================================================
   HUD Rendering
   ========================================================================== */
function drawScore() {
  ctx.font = '700 20px Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  ctx.fillStyle = HUD_COLOR;
  ctx.fillText(`Score: ${score}`, 45, 30);
}

function drawLives() {
  ctx.font = '700 20px Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  ctx.fillStyle = HUD_COLOR;
  const text = `Lives: ${lives}/${MAX_LIVES}`;
  const m = ctx.measureText(text);
  ctx.fillText(text, VIEW_W - m.width - 45, 30);
}

/** Main draw pass: background → entities → HUD → bricks. */
function draw() {
  drawBackground();     // Retro pixel starfield
  drawBalls();
  drawPaddles();
  drawScore();
  drawLives();
  drawBricks();
}


/* ============================================================================
   Physics Helpers
   ========================================================================== */
/** Normalize ball vector to `ball.speed`. */
function renormalize(ball) {
  const len = Math.hypot(ball.dx, ball.dy) || 1;
  ball.dx = (ball.dx / len) * ball.speed;
  ball.dy = (ball.dy / len) * ball.speed;
}

/** Multiply speed by SPEED_GROWTH and cap at MAX_SPEED. */
function bumpSpeed(ball) {
  ball.speed = Math.min(ball.speed * SPEED_GROWTH, MAX_SPEED);
  renormalize(ball);
}


/* ============================================================================
   Movement & Collisions
   ========================================================================== */
/** Constrain paddle movement based on current game mode. */
function movePaddles() {
  if (gameMode === 1) {
    clampFullWidth(paddle1);
  } else {
    clampToHalf(paddle1, "left");
    if (paddle2.enabled) clampToHalf(paddle2, "right");
  }
}

/** Move balls, check walls/paddles/bricks, apply bounces and scoring. */
function moveBalls() {
  for (let idx = balls.length - 1; idx >= 0; idx--) {
    const ball = balls[idx];
    const prevX = ball.x;
    const prevY = ball.y;

    // Integrate
    ball.x += ball.dx;
    ball.y += ball.dy;

    // Walls (left/right)
    if (ball.x + ball.size > VIEW_W || ball.x - ball.size < 0) {
      ball.dx *= -1;
      bumpSpeed(ball);
    }
    // Ceiling
    if (ball.y - ball.size < 0) {
      ball.dy *= -1;
      bumpSpeed(ball);
    }

    // Common paddle bounce with directional control
    function paddleBounce(p) {
      const hitPos = (ball.x - (p.x + p.w / 2)) / (p.w / 2);
      const MAX_BOUNCE_TILT = Math.PI / 3; // ±60°
      const angle = Math.max(-1, Math.min(1, hitPos)) * MAX_BOUNCE_TILT;

      renormalize(ball);
      ball.dx = Math.sin(angle) * ball.speed;
      ball.dy = -Math.cos(angle) * ball.speed;
      bumpSpeed(ball);
    }

    // Paddle 1
    const hitP1 =
      ball.x + ball.size > paddle1.x &&
      ball.x - ball.size < paddle1.x + paddle1.w &&
      ball.y + ball.size > paddle1.y &&
      ball.y - ball.size < paddle1.y + paddle1.h;
    if (hitP1) paddleBounce(paddle1);

    // Paddle 2
    if (paddle2.enabled) {
      const hitP2 =
        ball.x + ball.size > paddle2.x &&
        ball.x - ball.size < paddle2.x + paddle2.w &&
        ball.y + ball.size > paddle2.y &&
        ball.y - ball.size < paddle2.y + paddle2.h;
      if (hitP2) paddleBounce(paddle2);
    }

    // Bricks — stop after the first brick this frame
    let collided = false;
    for (let i = 0; i < brickRowCount && !collided; i++) {
      for (let j = 0; j < brickColumnCount && !collided; j++) {
        const brick = bricks[i][j];
        if (!brick.visible || brick.hits <= 0) continue;

        const hit =
          ball.x + ball.size > brick.x &&
          ball.x - ball.size < brick.x + brick.w &&
          ball.y + ball.size > brick.y &&
          ball.y - ball.size < brick.y + brick.h;

        if (hit) {
          // Rewind to previous position (reduce tunneling)
          ball.x = prevX;
          ball.y = prevY;

          // Decide bounce axis by approach direction or overlap min
          const cameFromLeft = prevX + ball.size <= brick.x;
          const cameFromRight = prevX - ball.size >= brick.x + brick.w;
          const cameFromTop = prevY + ball.size <= brick.y;
          const cameFromBottom = prevY - ball.size >= brick.y + brick.h;

          if (cameFromLeft || cameFromRight) ball.dx *= -1;
          else if (cameFromTop || cameFromBottom) ball.dy *= -1;
          else {
            const overlapX = Math.min(
              (prevX + ball.size) - brick.x,
              (brick.x + brick.w) - (prevX - ball.size)
            );
            const overlapY = Math.min(
              (prevY + ball.size) - brick.y,
              (brick.y + brick.h) - (prevY - ball.size)
            );
            if (overlapX < overlapY) ball.dx *= -1; else ball.dy *= -1;
          }

          bumpSpeed(ball);

          // Damage & scoring
          brick.hits -= 1;
          if (brick.hits <= 0) {
            brick.visible = false;
            if (brick.maxHits === 1) score += 100;
            else if (brick.maxHits === 2) score += 200;
            else if (brick.maxHits === 3) score += 300;
            checkLevelClear();
          }

          collided = true;
        }
      }
    }

    // Out of bounds (bottom) → remove ball; life loss when none left
    if (ball.y + ball.size > VIEW_H) {
      balls.splice(idx, 1);
      if (balls.length === 0) loseLife();
    }
  }

  // Background motion + twinkle tied to frame updates
  updateStars();
}


/* ============================================================================
   LEVEL SYSTEM (Random Selection)
   ========================================================================== */
function clearBricks() {
  for (let i = 0; i < brickRowCount; i++) {
    for (let j = 0; j < brickColumnCount; j++) {
      const b = bricks[i][j];
      b.visible = false; b.maxHits = 1; b.hits = 0;
    }
  }
}
function setBrick(i, j, strength = 1) {
  if (i < 0 || j < 0 || i >= brickRowCount || j >= brickColumnCount) return;
  const b = bricks[i][j];
  b.visible = true;
  b.maxHits = Math.max(1, Math.min(3, strength));
  b.hits = b.maxHits;
}

/** Helper to paint a [rows][cols] mask into current grid. */
function paintMask(mask) {
  const rows = brickColumnCount, cols = brickRowCount;
  const mr = mask.length, mc = mask[0].length;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const mi = Math.min(mc - 1, Math.floor(i * mc / cols));
      const mj = Math.min(mr - 1, Math.floor(j * mr / rows));
      const code = mask[mj][mi] || 0;
      if (code > 0) setBrick(i, j, code);
    }
  }
}

// Tougher set + variety
const LEVELS = [
  ({ cols, rows }) => {
    paintMask([
      [0, 1, 2, 3, 3, 3, 2, 1, 0],
      [1, 2, 3, 2, 1, 2, 3, 2, 1],
      [2, 3, 3, 2, 3, 2, 3, 3, 2],
      [1, 2, 3, 2, 1, 2, 3, 2, 1],
      [0, 1, 2, 3, 3, 3, 2, 1, 0],
    ]);
  },
  ({ cols, rows }) => {
    paintMask([
      [2, 2, 2, 2, 3, 2, 2, 2, 2],
      [2, 1, 1, 3, 1, 3, 1, 1, 2],
      [2, 1, 3, 1, 1, 1, 3, 1, 2],
      [2, 1, 1, 3, 1, 3, 1, 1, 2],
      [2, 2, 2, 2, 3, 2, 2, 2, 2],
    ]);
  },
  ({ cols, rows }) => {
    const cx = (cols - 1) / 2, cy = (rows - 1) / 2;
    const R = Math.min(cx, cy) + 0.5;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const d = Math.abs(i - cx) + Math.abs(j - cy);
      if (d <= R) setBrick(i, j, d < R * 0.5 ? 3 : (d < R * 0.8 ? 2 : 1));
    }
  },
  ({ cols, rows }) => {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const s = ((i + j) % 3) + 1;
        if ((i + j) % 2 === 0) setBrick(i, j, s);
      }
    }
  },
  ({ cols, rows }) => {
    const cx = (cols - 1) / 2, cy = (rows - 1) / 2;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const r = Math.max(Math.abs(i - cx), Math.abs(j - cy));
      if (r <= 4) setBrick(i, j, [3, 2, 1][r % 3]);
    }
  },
  ({ cols, rows }) => {
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      if ((i + j) % 2 === 0) setBrick(i, j, ((i * 3 + j) % 3) + 1);
    }
  },
  ({ cols, rows }) => {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const edge = (i === 0 || i === cols - 1 || j === 0 || j === rows - 1);
        if (edge && (i + j) % 2 === 0) setBrick(i, j, 2);
      }
    }
    const mid = Math.floor(cols / 2);
    for (let j = 0; j < rows; j++) if (j % 2 === 0) setBrick(mid, j, 3);
  },
  ({ cols, rows }) => {
    const rings = Math.min(Math.floor(cols / 2), Math.floor(rows / 2));
    for (let r = 0; r < rings; r += 1) {
      const s = (r % 3) + 1;
      for (let i = r; i < cols - r; i++) {
        setBrick(i, r, s); setBrick(i, rows - 1 - r, s);
      }
      for (let j = r; j < rows - r; j++) {
        setBrick(r, j, s); setBrick(cols - 1 - r, j, s);
      }
    }
  },
  ({ cols, rows }) => {
    const cy = Math.floor(rows / 2);
    const cxL = Math.floor(cols * 0.25);
    const cxR = Math.floor(cols * 0.75);
    const Rmax = Math.min(Math.floor(cols * 0.25), Math.floor(rows / 2));
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const dL = Math.abs(i - cxL) + Math.abs(j - cy);
        const dR = Math.abs(i - cxR) + Math.abs(j - cy);
        const d = Math.min(dL, dR);
        if (d <= Rmax) {
          const t = d / Rmax;
          const s = t < 0.34 ? 3 : (t < 0.67 ? 2 : 1);
          setBrick(i, j, s);
        }
      }
    }
    for (let i = Math.floor(cols * 0.45); i <= Math.ceil(cols * 0.55); i++) {
      setBrick(i, cy, 2);
    }
  },
  ({ cols, rows }) => {
    for (let i = 0; i < cols; i += 2) {
      for (let j = 0; j < rows; j++) {
        if ((j + i) % 3 !== 1) setBrick(i, j, ((i + j) % 3) + 1);
      }
    }
  },
];

let levelBag = []; // shuffled indices
let currentLevel = -1;

/** Refill level bag and shuffle for random selection. */
function refillLevelBag() {
  levelBag = Array.from({ length: LEVELS.length }, (_, i) => i);
  for (let i = levelBag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [levelBag[i], levelBag[j]] = [levelBag[j], levelBag[i]];
  }
}

/** Load level by index and perform layout. */
function loadLevel(idx) {
  clearBricks();
  const def = LEVELS[idx];
  def({ cols: brickRowCount, rows: brickColumnCount });
  layoutBricks();
  currentLevel = idx;
}

/** Select next random level from the bag (refilling when empty). */
function nextRandomLevel({ resetBag = false } = {}) {
  if (resetBag || levelBag.length === 0) refillLevelBag();
  const idx = levelBag.pop();
  loadLevel(idx);
}

/**
 * When all bricks are cleared:
 * - Carry the fastest current ball speed into the next level (override).
 * - Load a new random level.
 * - Reset ball/paddles (spawn uses the override once).
 */
function checkLevelClear() {
  let remaining = 0;
  outer: for (let i = 0; i < brickRowCount; i++) {
    for (let j = 0; j < brickColumnCount; j++) {
      const b = bricks[i][j];
      if (b.visible && b.hits > 0) { remaining = 1; break outer; }
    }
  }
  if (remaining === 0) {
    // Carry the fastest current ball speed into next level
    if (balls.length) {
      NEXT_BALL_SPEED_OVERRIDE = Math.max(...balls.map(b => b.speed));
    }
    nextRandomLevel();
    resetBall();
  }
}


/* ============================================================================
   Ball Spawn / Speed Override Carry
   ========================================================================== */
let NEXT_BALL_SPEED_OVERRIDE = null; // Carry speed across level transitions only

/**
 * Place ball(s) at paddle(s).
 * Uses NEXT_BALL_SPEED_OVERRIDE once (if any), then clears it.
 */
function placeBallsAtPaddles() {
  // Fresh ball(s) each reset
  balls.length = 0;

  const size = Math.round(12 * SCALE);
  const baseSpeed = Math.max(5, 4 * SCALE); // Initial speed policy

  const chosenSpeed = (NEXT_BALL_SPEED_OVERRIDE ?? baseSpeed);

  const addBall = (p) => {
    const tilt = (Math.random() * 2 - 1) * (Math.PI / 12); // ±15°
    const speed = chosenSpeed;

    balls.push({
      x: p.x + p.w / 2,
      y: p.y - size - 2,
      size,
      speed,
      dx: Math.sin(tilt) * speed,
      dy: -Math.cos(tilt) * speed,
    });
  };

  // 1P: one ball; 2P: one per enabled paddle
  addBall(paddle1);
  if (gameMode === 2 && paddle2.enabled) addBall(paddle2);

  // Consume the override so normal resets use base speed again
  NEXT_BALL_SPEED_OVERRIDE = null;
}


/* ============================================================================
   Score / Lives / Resets
   ========================================================================== */
/** Reset ball to paddles and center/side based on current mode. */
function resetBall() {
  placePaddles();
  if (gameMode === 1) {
    paddle1.x = (VIEW_W - paddle1.w) / 2;
    clampFullWidth(paddle1);
  } else {
    clampToHalf(paddle1, "left");
    clampToHalf(paddle2, "right");
  }
  placeBallsAtPaddles();
}

/** Pause the game loop (no state changes). */
function pauseGame() {
  if (animId !== null) {
    cancelAnimationFrame(animId);
    animId = null;
  }
}

/** Show “Game Over” overlay and pause. */
function showGameOverOverlay() {
  const scoreEl = document.getElementById("final-score");
  if (scoreEl) scoreEl.textContent = String(score);
  const over = document.getElementById("gameover-overlay");
  over.style.display = "flex";
  pauseGame();
}

/** Lose a life; clear speed override (fresh start), or end game if none left. */
function loseLife() {
  lives--;
  NEXT_BALL_SPEED_OVERRIDE = null; // Ensure fresh start speed on life loss
  if (lives > 0) {
    resetBall();
  } else {
    showGameOverOverlay();
  }
}

/** Full game reset: lives/score/level bag, then spawn/reset. */
function fullReset() {
  NEXT_BALL_SPEED_OVERRIDE = null;   // Fresh game => fresh speed
  lives = MAX_LIVES;
  score = 0;
  nextRandomLevel({ resetBag: true });
  resetBall();
}


/* ============================================================================
   Main Loop
   ========================================================================== */
/** Frame update: movement, background updates, draw, schedule next frame. */
function update() {
  movePaddles();
  moveBalls();     // Also updates star scroll + twinkle
  draw();
  animId = requestAnimationFrame(update);
}


/* ============================================================================
   Start / Rules Flow
   ========================================================================== */
/** Begin the game from the rules screen, ensuring a clean start. */
function startGame() {
  document.getElementById("rules-container")?.style.setProperty("display", "none");
  const over = document.getElementById("gameover-overlay");
  if (over) over.style.display = "none";
  pauseGame();

  resizeCanvas();
  applyScale();
  layoutBricks();
  fullReset();   // Loads a random level + resets ball/lives/score
  update();
}


/* ============================================================================
   Pointer Controls (Mouse + Multi-touch)
   ========================================================================== */
const activePointers = new Map(); // pointerId -> 'left' | 'right'

/** Map clientX to canvas X and set paddle based on side/mode. */
function setPaddleFromClientXForSide(clientX, side) {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const canvasX = x * (VIEW_W / rect.width);

  if (gameMode === 1) {
    paddle1.x = canvasX - paddle1.w / 2;
    clampFullWidth(paddle1);
    return;
  }

  if (side === "left") {
    paddle1.x = canvasX - paddle1.w / 2;
    clampToHalf(paddle1, "left");
  } else {
    paddle2.x = canvasX - paddle2.w / 2;
    clampToHalf(paddle2, "right");
  }
}

/** Determine left/right side from clientX. */
function sideFromClientX(clientX) {
  const rect = canvas.getBoundingClientRect();
  return clientX < rect.left + rect.width / 2 ? "left" : "right";
}

// Pointer events
canvas.addEventListener("pointerdown", (e) => {
  const side = gameMode === 2 ? sideFromClientX(e.clientX) : "left";
  if (side === "right" && !paddle2.enabled) return;
  activePointers.set(e.pointerId, side);
  setPaddleFromClientXForSide(e.clientX, side);
  try { canvas.setPointerCapture?.(e.pointerId); } catch { }
});
canvas.addEventListener("pointermove", (e) => {
  const side = activePointers.get(e.pointerId);
  if (!side) return;
  setPaddleFromClientXForSide(e.clientX, side);
});
function endPointer(e) {
  activePointers.delete(e.pointerId);
  try { canvas.releasePointerCapture?.(e.pointerId); } catch { }
}
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);


/* ============================================================================
   Resize / DPR Handling
   ========================================================================== */
/**
 * Size canvas to the window (CSS size + DPR), set transform to 1 CSS pixel
 * per unit, recompute layout, and rebuild star layers to match the new size.
 */
function resizeCanvas() {
  const cssW = window.innerWidth;
  const cssH = window.innerHeight;
  VIEW_W = cssW;
  VIEW_H = cssH;

  DPR = Math.max(1, window.devicePixelRatio || 1);

  canvas.style.width = cssW + "px";
  canvas.style.height = cssH + "px";

  canvas.width = Math.round(cssW * DPR);
  canvas.height = Math.round(cssH * DPR);

  // Make 1 unit in the API == 1 CSS pixel
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  applyScale();
  layoutBricks();

  // Rebuild star layers for the new size
  initStarBackground();

  if (balls.length === 0) placePaddles();
}

window.addEventListener("resize", resizeCanvas);


/* ============================================================================
   Home Screen Static Background Initialization
   ========================================================================== */
// Build once at boot
renderStaticOverlayStarfield("start-screen");

// Rebuild on resize so it stays crisp
window.addEventListener("resize", () => {
  // Small rAF to wait for layout
  requestAnimationFrame(() => renderStaticOverlayStarfield("start-screen"));
});


/* ============================================================================
   UI Wiring
   ========================================================================== */
document.getElementById("play-btn")?.addEventListener("click", () => {
  const modeButtons = document.querySelectorAll(".btn--mode");
  let pendingMode = 1;
  modeButtons.forEach((btn) => {
    if (btn.classList.contains("is-selected")) pendingMode = Number(btn.dataset.mode);
  });

  gameMode = pendingMode;
  paddle2.enabled = gameMode === 2;
  placePaddles();

  const over = document.getElementById("gameover-overlay");
  if (over) over.style.display = "none";

  document.getElementById("rules-1p")?.style.setProperty("display", (gameMode === 1 ? "block" : "none"));
  document.getElementById("rules-2p")?.style.setProperty("display", (gameMode === 2 ? "block" : "none"));

  document.getElementById("start-screen")?.style.setProperty("display", "none");
  document.getElementById("rules-container")?.style.setProperty("display", "flex");
});

// Mode toggle buttons (update preview immediately)
const modeButtons = document.querySelectorAll(".btn--mode");
modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    // Visually/select-state toggle
    modeButtons.forEach(b => {
      b.classList.remove("is-selected");
      b.setAttribute("aria-pressed", "false");
    });
    btn.classList.add("is-selected");
    btn.setAttribute("aria-pressed", "true");

    // (Optional) apply immediately so paddles preview correctly
    gameMode = Number(btn.dataset.mode) || 1;
    paddle2.enabled = gameMode === 2;
    placePaddles();
    draw(); // Refresh preview if you want
  });
});

// Start buttons on the rules screen
document.getElementById("rules-start")?.addEventListener("click", startGame);
document.getElementById("start-btn")?.addEventListener("click", startGame);
document.getElementById("start-game-btn")?.addEventListener("click", startGame);

// Back from rules to start screen
document.getElementById("rules-back")?.addEventListener("click", () => {
  const rulesEl = document.getElementById("rules-container");
  const startScreenEl = document.getElementById("start-screen");
  if (rulesEl) rulesEl.style.display = "none";
  if (startScreenEl) startScreenEl.style.display = "flex";
});

// Game Over overlay buttons
document.getElementById("play-again-btn")?.addEventListener("click", () => {
  document.getElementById("gameover-overlay")?.style.setProperty("display", "none");
  fullReset();
  pauseGame();
  update();
});
document.getElementById("go-home-btn")?.addEventListener("click", () => {
  document.getElementById("gameover-overlay")?.style.setProperty("display", "none");
  const start = document.getElementById("start-screen");
  if (start) start.style.display = "flex";
});


/* ============================================================================
   Initial Setup (Boot)
   ========================================================================== */
resizeCanvas();
applyScale();
layoutBricks();
initStarBackground();

// Paint at least the background immediately so you don't stare at pure black
draw();

// (wait for user to press Play -> Rules -> Start -> startGame())
