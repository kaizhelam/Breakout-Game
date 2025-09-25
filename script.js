// ---------- Canvas & rendering ----------
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d", { alpha: false });

let DPR = Math.max(1, window.devicePixelRatio || 1);
// “View” size in CSS pixels that the game logic uses:
let VIEW_W = 0, VIEW_H = 0;

// One source of truth for all in-canvas accents:
const GAME_BLUE = "#00679A";
const HUD_COLOR  = GAME_BLUE;

// ---------- Game config ----------
const BASE_W = 800;       // reference width for proportional scaling
const MAX_LIVES = 3;
const SPEED_GROWTH = 1.05; // +5% on each bounce
const MAX_SPEED = 8;

const brickRowCount    = 9; // columns across (x)
const brickColumnCount = 5; // rows down (y)

// Brick strength colors: 1=green, 2=orange, 3=red
const BRICK_COLORS = { 1: "#2ecc71", 2: "#f39c12", 3: "#e74c3c" };

// ---------- Game state ----------
let gameMode = 1; // 1 or 2
let lives = MAX_LIVES;
let score = 0;

let animId = null;
let balls = []; // each: {x,y,size,speed,dx,dy}

const paddle1 = { x: 0, y: 0, w: 100, h: 14, dx: 0 };
const paddle2 = { x: 0, y: 0, w: 100, h: 14, dx: 0, enabled: false };

const brickInfo = {
  w: 70, h: 20, padding: 10, offsetX: 45, offsetY: 60, visible: true,
};

// ---------- Brick grid (no pattern yet; levels will paint visibility/strength) ----------
const bricks = Array.from({ length: brickRowCount }, () =>
  Array.from({ length: brickColumnCount }, () => ({
    x: 0, y: 0, w: brickInfo.w, h: brickInfo.h,
    visible: false, maxHits: 1, hits: 0
  }))
);

// ---------- Scaling & layout ----------
let SCALE = 1;

function applyScale() {
  // Keep proportions relative to a base design
  SCALE = Math.min(VIEW_W / BASE_W, VIEW_H / (BASE_W * 0.75));

  // paddles
  paddle1.w = Math.round(100 * SCALE);
  paddle1.h = Math.round(14 * SCALE);
  paddle2.w = paddle1.w;
  paddle2.h = paddle1.h;

  placePaddles();

  // ball size
  const newBallSize = Math.round(12 * SCALE);
  balls.forEach(b => (b.size = newBallSize));

  // bricks — make grid ~80% of view width and centered
  const targetWidth = VIEW_W * 0.8;
  const cols = brickRowCount;
  const pad = Math.max(10 * SCALE, Math.floor(targetWidth * 0.0125));
  const w = Math.floor((targetWidth - pad * (cols - 1)) / cols);

  brickInfo.w = w;
  brickInfo.h = Math.round(24 * SCALE);
  brickInfo.padding = pad;
  brickInfo.offsetX = Math.floor((VIEW_W - (cols * w + (cols - 1) * pad)) / 2);
  brickInfo.offsetY = Math.round(60 * SCALE);
}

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

function placePaddles() {
  const marginBottom = Math.round(40 * SCALE);
  paddle1.y = VIEW_H - marginBottom;
  paddle2.y = VIEW_H - marginBottom;

  if (gameMode === 1) {
    // Center P1 across the whole screen for 1P mode
    if (!Number.isFinite(paddle1.x)) paddle1.x = (VIEW_W - paddle1.w) / 2;
    clampFullWidth(paddle1);
    // Keep P2 out of the way visually
    paddle2.x = VIEW_W * 0.75 - paddle2.w / 2;
  } else {
    // 2P: center each in their half
    if (!Number.isFinite(paddle1.x)) paddle1.x = VIEW_W * 0.25 - paddle1.w / 2;
    if (!Number.isFinite(paddle2.x)) paddle2.x = VIEW_W * 0.75 - paddle2.w / 2;
    clampToHalf(paddle1, "left");
    clampToHalf(paddle2, "right");
  }
}

function clampToHalf(paddle, side) {
  const half = VIEW_W / 2;
  const minX = side === "left" ? 0 : half;
  const maxX = side === "left" ? half - paddle.w : VIEW_W - paddle.w;
  paddle.x = Math.min(Math.max(paddle.x, minX), maxX);
}

function clampFullWidth(paddle) {
  paddle.x = Math.min(Math.max(paddle.x, 0), VIEW_W - paddle.w);
}

// ---------- Ball spawning ----------
function placeBallsAtPaddles() {
  balls = [];
  const serveSpeed = 3;
  const size = Math.round(12 * SCALE);
  const MAX_SERVE_TILT = Math.PI / 12; // ±15°

  const makeBallAt = (p) => {
    const angle = (Math.random() * 2 - 1) * MAX_SERVE_TILT;
    return {
      x: p.x + p.w / 2,
      y: p.y - size - 2,
      size,
      speed: serveSpeed,
      dx: Math.sin(angle) * serveSpeed,  // small horizontal
      dy: -Math.cos(angle) * serveSpeed, // strong upward
    };
  };

  balls.push(makeBallAt(paddle1));
  if (gameMode === 2) balls.push(makeBallAt(paddle2));
}

// ---------- Drawing ----------
function drawBalls() {
  for (const ball of balls) {
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.size, 0, Math.PI * 2);
    ctx.fillStyle = GAME_BLUE;
    ctx.fill();
    ctx.closePath();
  }
}

function drawPaddles() {
  // paddle 1
  ctx.beginPath();
  ctx.rect(paddle1.x, paddle1.y, paddle1.w, paddle1.h);
  ctx.fillStyle = GAME_BLUE;
  ctx.fill();
  ctx.closePath();

  // paddle 2 (if enabled)
  if (paddle2.enabled) {
    ctx.beginPath();
    ctx.rect(paddle2.x, paddle2.y, paddle2.w, paddle2.h);
    ctx.fillStyle = GAME_BLUE;
    ctx.fill();
    ctx.closePath();
  }
}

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

function drawBricks() {
  for (const column of bricks) {
    for (const brick of column) {
      if (!brick.visible) continue;
      ctx.beginPath();
      ctx.rect(brick.x, brick.y, brick.w, brick.h);
      ctx.fillStyle = BRICK_COLORS[brick.hits];
      ctx.fill();
      ctx.closePath();
    }
  }
}

function draw() {
  ctx.fillStyle = "#DBEBF5";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawBalls();
  drawPaddles();
  drawScore();
  drawLives();
  drawBricks();
}

// ---------- Physics helpers ----------
function renormalize(ball) {
  const len = Math.hypot(ball.dx, ball.dy) || 1;
  ball.dx = (ball.dx / len) * ball.speed;
  ball.dy = (ball.dy / len) * ball.speed;
}

function bumpSpeed(ball) {
  ball.speed = Math.min(ball.speed * SPEED_GROWTH, MAX_SPEED);
  renormalize(ball);
}

// ---------- Movement & collisions ----------
function movePaddles() {
  if (gameMode === 1) {
    clampFullWidth(paddle1);
  } else {
    clampToHalf(paddle1, "left");
    if (paddle2.enabled) clampToHalf(paddle2, "right");
  }
}

function moveBalls() {
  // iterate in reverse so splice() is safe
  for (let idx = balls.length - 1; idx >= 0; idx--) {
    const ball = balls[idx];
    const prevX = ball.x;
    const prevY = ball.y;

    ball.x += ball.dx;
    ball.y += ball.dy;

    // walls
    if (ball.x + ball.size > VIEW_W || ball.x - ball.size < 0) {
      ball.dx *= -1;
      bumpSpeed(ball);
    }
    if (ball.y - ball.size < 0) {
      ball.dy *= -1;
      bumpSpeed(ball);
    }

    // common paddle bounce
    function paddleBounce(p) {
      // hitPos: -1 at left edge, +1 at right edge
      const hitPos = (ball.x - (p.x + p.w / 2)) / (p.w / 2);
      const MAX_BOUNCE_TILT = Math.PI / 3; // ±60°
      const angle = Math.max(-1, Math.min(1, hitPos)) * MAX_BOUNCE_TILT;

      renormalize(ball);
      ball.dx = Math.sin(angle) * ball.speed;
      ball.dy = -Math.cos(angle) * ball.speed;
      bumpSpeed(ball);
    }

    // paddle 1
    const hitP1 =
      ball.x + ball.size > paddle1.x &&
      ball.x - ball.size < paddle1.x + paddle1.w &&
      ball.y + ball.size > paddle1.y &&
      ball.y - ball.size < paddle1.y + paddle1.h;
    if (hitP1) paddleBounce(paddle1);

    // paddle 2
    if (paddle2.enabled) {
      const hitP2 =
        ball.x + ball.size > paddle2.x &&
        ball.x - ball.size < paddle2.x + paddle2.w &&
        ball.y + ball.size > paddle2.y &&
        ball.y - ball.size < paddle2.y + paddle2.h;
      if (hitP2) paddleBounce(paddle2);
    }

    // bricks — stop after the first brick this frame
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
          // rewind to previous position (avoid tunneling deeper)
          ball.x = prevX;
          ball.y = prevY;

          // decide bounce axis from where we came
          const cameFromLeft   = prevX + ball.size <= brick.x;
          const cameFromRight  = prevX - ball.size >= brick.x + brick.w;
          const cameFromTop    = prevY + ball.size <= brick.y;
          const cameFromBottom = prevY - ball.size >= brick.y + brick.h;

          if (cameFromLeft || cameFromRight)      ball.dx *= -1;
          else if (cameFromTop || cameFromBottom) ball.dy *= -1;
          else {
            // fallback using overlap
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

          // damage & scoring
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

    // out of bounds (bottom)
    if (ball.y + ball.size > VIEW_H) {
      balls.splice(idx, 1);
      if (balls.length === 0) loseLife();
    }
  }
}

// ---------- LEVEL SYSTEM (random selection) ----------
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

// Patterns designed for a 9x5-ish grid
const LEVELS = [
  // 0) Bands: top strong, middle medium, bottom weak
  ({cols, rows}) => {
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const s = (j < 2) ? 3 : (j < 4 ? 2 : 1);
      setBrick(i, j, s);
    }
  },

  // 1) Hollow rectangle ring
  ({cols, rows}) => {
    const pad = 1;
    for (let i = pad; i < cols - pad; i++) {
      setBrick(i, pad, 2); setBrick(i, rows - 1 - pad, 2);
    }
    for (let j = pad; j < rows - pad; j++) {
      setBrick(pad, j, 2); setBrick(cols - 1 - pad, j, 2);
    }
  },

  // 2) Diamond (Manhattan distance)
  ({cols, rows}) => {
    const cx = (cols - 1) / 2, cy = (rows - 1) / 2;
    const R = Math.min(cx, cy) + 0.5;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const d = Math.abs(i - cx) + Math.abs(j - cy);
      if (d <= R) setBrick(i, j, d < R * 0.5 ? 3 : (d < R * 0.8 ? 2 : 1));
    }
  },

  // 3) “Windows” — two panels left/right
  ({cols, rows}) => {
    const gap = Math.max(1, Math.floor(cols * 0.08));
    const mid = Math.floor(cols / 2);
    for (let i = 0; i < cols; i++) if (i < mid - gap || i > mid + gap) {
      for (let j = 0; j < rows; j++) setBrick(i, j, (j % 3) + 1);
    }
  },

  // 4) Cross with thin border
  ({cols, rows}) => {
    const cx = Math.floor(cols / 2), cy = Math.floor(rows / 2);
    for (let i = 0; i < cols; i++) setBrick(i, cy, 3);
    for (let j = 0; j < rows; j++) setBrick(cx, j, 3);
    for (let i = 0; i < cols; i++) { setBrick(i, 0, 1); setBrick(i, rows - 1, 1); }
    for (let j = 0; j < rows; j++) { setBrick(0, j, 1); setBrick(cols - 1, j, 1); }
  },

  // 5) Pyramid
  ({cols, rows}) => {
    const center = Math.floor(cols / 2);
    for (let j = 0; j < rows; j++) {
      const half = Math.floor((cols - j * 2) / 2);
      for (let i = center - half; i <= center + half; i++) {
        setBrick(i, rows - 1 - j, j < 1 ? 1 : j < 3 ? 2 : 3);
      }
    }
  },

  // 6) Checkerboard
  ({cols, rows}) => {
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      if ((i + j) % 2 === 0) setBrick(i, j, (j % 3) + 1);
    }
  },

  // 7) Vertical lanes with gaps
  ({cols, rows}) => {
    for (let i = 0; i < cols; i++) if (i % 2 === 0) {
      for (let j = 0; j < rows; j++) if (j % 3 !== 1) setBrick(i, j, 2);
    }
  },

  // 8) Concentric rectangles
  ({cols, rows}) => {
    const rings = Math.min(Math.floor(cols/2), Math.floor(rows/2));
    for (let r = 0; r < rings; r += 2) {
      const s = 3 - (r % 3); // 3,2,1 repeating
      for (let i = r; i < cols - r; i++) {
        setBrick(i, r, s); setBrick(i, rows - 1 - r, s);
      }
      for (let j = r; j < rows - r; j++) {
        setBrick(r, j, s); setBrick(cols - 1 - r, j, s);
      }
    }
  },

  // 9) Sine wave band
  ({cols, rows}) => {
    const amp = Math.max(1, Math.floor(rows * 0.35));
    for (let i = 0; i < cols; i++) {
      const y = Math.round(rows/2 + Math.sin(i / 1.6) * amp * 0.5);
      for (let dj = -1; dj <= 1; dj++) setBrick(i, y + dj, 2 - Math.abs(dj) + 1);
    }
  },
];

let levelBag = []; // shuffled indices
let currentLevel = -1;

function refillLevelBag() {
  levelBag = Array.from({ length: LEVELS.length }, (_, i) => i);
  // Fisher–Yates shuffle
  for (let i = levelBag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [levelBag[i], levelBag[j]] = [levelBag[j], levelBag[i]];
  }
}

function loadLevel(idx) {
  clearBricks();
  const def = LEVELS[idx];
  def({ cols: brickRowCount, rows: brickColumnCount });
  layoutBricks();
  currentLevel = idx;
}

function nextRandomLevel({resetBag=false} = {}) {
  if (resetBag || levelBag.length === 0) refillLevelBag();
  const idx = levelBag.pop();
  loadLevel(idx);
}

function checkLevelClear() {
  // if no remaining visible bricks with hits > 0 -> next random level
  let remaining = 0;
  outer: for (let i = 0; i < brickRowCount; i++) {
    for (let j = 0; j < brickColumnCount; j++) {
      const b = bricks[i][j];
      if (b.visible && b.hits > 0) { remaining = 1; break outer; }
    }
  }
  if (remaining === 0) {
    nextRandomLevel(); // keep score/lives
    resetBall();
  }
}

// ---------- Score / Lives / Resets ----------
function resetBall() {
  placePaddles();
  if (gameMode === 1) {
    paddle1.x = (VIEW_W - paddle1.w) / 2;
    clampFullWidth(paddle1);
  } else {
    clampToHalf(paddle1, "left");
    clampToHalf(paddle2, "right");
  }
  placeBallsAtPaddles(); // 1 ball for 1P, 2 balls for 2P
}

function pauseGame() {
  if (animId !== null) {
    cancelAnimationFrame(animId);
    animId = null;
  }
}

function showGameOverOverlay() {
  const scoreEl = document.getElementById("final-score");
  if (scoreEl) scoreEl.textContent = String(score);

  const over = document.getElementById("gameover-overlay");
  over.style.display = "flex";
  pauseGame();
}

function loseLife() {
  lives--;
  if (lives > 0) {
    resetBall(); // keep score + current bricks
  } else {
    showGameOverOverlay();
  }
}

function fullReset() {
  lives = MAX_LIVES;
  score = 0;
  nextRandomLevel({ resetBag: true }); // start with a fresh random level
  resetBall();
}

// ---------- Main loop ----------
function update() {
  movePaddles();
  moveBalls();
  draw();
  animId = requestAnimationFrame(update);
}

// ---------- Start / Rules flow ----------
function startGame() {
  document.getElementById("rules-container").style.display = "none";
  const over = document.getElementById("gameover-overlay");
  if (over) over.style.display = "none";

  // make sure we don't run two loops
  pauseGame();

  resizeCanvas();
  applyScale();
  layoutBricks();
  fullReset();   // loads a random level + resets ball/lives/score
  update();
}

// ---------- Pointer controls (mouse + multi-touch) ----------
const activePointers = new Map(); // pointerId -> 'left' | 'right'

function setPaddleFromClientXForSide(clientX, side) {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;

  // Map to CSS-pixel game space (robust if CSS size ever differs)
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

function sideFromClientX(clientX) {
  const rect = canvas.getBoundingClientRect();
  return clientX < rect.left + rect.width / 2 ? "left" : "right";
}

canvas.addEventListener("pointerdown", (e) => {
  const side = gameMode === 2 ? sideFromClientX(e.clientX) : "left";
  if (side === "right" && !paddle2.enabled) return; // ignore right side in 1P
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

// ---------- Resize / DPR handling ----------
function resizeCanvas() {
  // CSS pixel size (what you see on screen)
  const cssW = window.innerWidth;
  const cssH = window.innerHeight;
  VIEW_W = cssW;
  VIEW_H = cssH;

  // device pixel ratio
  DPR = Math.max(1, window.devicePixelRatio || 1);

  // Set the *CSS* size
  canvas.style.width = cssW + "px";
  canvas.style.height = cssH + "px";

  // Backing store size (device pixels)
  canvas.width = Math.round(cssW * DPR);
  canvas.height = Math.round(cssH * DPR);

  // Make 1 unit in the API == 1 CSS pixel
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  applyScale();
  layoutBricks();

  // If no balls yet (pre-start), just keep paddles placed
  if (balls.length === 0) placePaddles();
}

window.addEventListener("resize", resizeCanvas);

// ---------- UI wiring ----------
document.getElementById("play-btn").addEventListener("click", () => {
  // Read mode selection from the start screen
  const modeButtons = document.querySelectorAll(".btn--mode");
  let pendingMode = 1;
  modeButtons.forEach((btn) => {
    if (btn.classList.contains("is-selected")) pendingMode = Number(btn.dataset.mode);
  });

  gameMode = pendingMode;
  paddle2.enabled = gameMode === 2;
  placePaddles(); // center paddles in halves before showing rules

  // Hide any leftover Game Over overlay before showing rules
  const over = document.getElementById("gameover-overlay");
  if (over) over.style.display = "none";

  // Update rules text according to mode
  document.getElementById("rules-1p").style.display = gameMode === 1 ? "block" : "none";
  document.getElementById("rules-2p").style.display = gameMode === 2 ? "block" : "none";

  // Hide start, show rules
  document.getElementById("start-screen").style.display = "none";
  document.getElementById("rules-container").style.display = "flex";
});

// Mode toggle on the start screen
document.querySelectorAll(".btn--mode").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".btn--mode").forEach((b) => b.classList.remove("is-selected"));
    btn.classList.add("is-selected");
  });
});

// Rules "Back"
document.getElementById("rules-back")?.addEventListener("click", () => {
  const rulesEl = document.getElementById("rules-container");
  const startScreenEl = document.getElementById("start-screen");
  rulesEl.style.display = "none";
  if (startScreenEl) startScreenEl.style.display = "flex";
});

// Game Over overlay buttons
document.getElementById("play-again-btn").addEventListener("click", () => {
  document.getElementById("gameover-overlay").style.display = "none";
  fullReset();  // fresh random level, reset lives/score
  pauseGame();
  update();
});
document.getElementById("go-home-btn").addEventListener("click", () => {
  document.getElementById("gameover-overlay").style.display = "none";
  const start = document.getElementById("start-screen");
  if (start) start.style.display = "flex";
});

// ---------- Initial setup ----------
resizeCanvas();
applyScale();
layoutBricks();
// (wait for user to press Play -> Rules -> Start -> startGame())
