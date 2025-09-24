const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const color = getComputedStyle(document.documentElement).getPropertyValue("--button-color");
const secondaryColor = getComputedStyle(document.documentElement).getPropertyValue("--sidebar-color");
let score = 0;
const brickRowCount = 9;
const brickColumnCount = 5;
window.addEventListener("resize", resizeCanvas);

const initialBallSpeed = 4;
let currentBrickColor = getRandomColor();


const ball = { x: 0, y: 0, size: 12, speed: 0, dx: 0, dy: 0 };
const paddle = { x: 0, y: 0, w: 100, h: 14, speed: 10, dx: 0 };


const brickInfo = {
    w: 70,
    h: 20,
    padding: 10,
    offsetX: 45,
    offsetY: 60,
    visible: true,
    color: getRandomColor(),
};

const bricks = [];
for (let i = 0; i < brickRowCount; i++) {
    bricks[i] = [];
    for (let j = 0; j < brickColumnCount; j++) {
        const x = i * (brickInfo.w + brickInfo.padding) + brickInfo.offsetX;
        const y = j * (brickInfo.h + brickInfo.padding) + brickInfo.offsetY;
        bricks[i][j] = { x, y, ...brickInfo };
    }
}

const BASE_W = 800;        
let SCALE = 1;

function applyScale() {
    // scale relative to base design (keeps proportions on any screen)
    SCALE = Math.min(canvas.width / BASE_W, canvas.height / (BASE_W * 0.75));

    // paddle
    paddle.w = Math.round(100 * SCALE);
    paddle.h = Math.round(14 * SCALE);
    paddle.speed = 10 * SCALE;

    placePaddle();

    // ball
    ball.size = Math.round(12 * SCALE);

    // bricks – make the grid ~80% of the canvas width and centered
    const targetWidth = canvas.width * 0.8;
    const cols = brickRowCount;       // your code uses i for “rows” horizontally
    const pad = Math.max(10 * SCALE, Math.floor(targetWidth * 0.0125));
    const w = Math.floor((targetWidth - pad * (cols - 1)) / cols);
    brickInfo.w = w;
    brickInfo.h = Math.round(24 * SCALE);
    brickInfo.padding = pad;
    brickInfo.offsetX = Math.floor((canvas.width - (cols * w + (cols - 1) * pad)) / 2);
    brickInfo.offsetY = Math.round(60 * SCALE);
}

function placePaddle() {
    paddle.y = canvas.height - Math.round(40 * SCALE);
    // keep inside bounds
    paddle.x = Math.min(Math.max(paddle.x, 0), canvas.width - paddle.w) ||
        Math.floor((canvas.width - paddle.w) / 2);
}

function placeBallAtPaddle() {
    ball.x = paddle.x + paddle.w / 2;
    ball.y = paddle.y - ball.size - 2;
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


function drawBall() {
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.size, 0, Math.PI * 2);
    ctx.fillStyle = secondaryColor;
    ctx.fill();
    ctx.closePath();
}

function drawPaddle() {
    ctx.beginPath();
    ctx.rect(paddle.x, paddle.y, paddle.w, paddle.h);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.closePath();
}

function drawScore() {
    ctx.font = 'bold 20px "Balsamiq Sans"';
    ctx.fillStyle = color;
    ctx.fillText(`Score: ${score}`, 45, 30);
}


function drawBricks() {
    bricks.forEach((column) => {
        column.forEach((brick) => {
            ctx.beginPath();
            ctx.rect(brick.x, brick.y, brick.w, brick.h);
            ctx.fillStyle = brick.visible ? brick.color : "transparent";
            ctx.fill();
            ctx.closePath();
        });
    });
}


function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawBall();
    drawPaddle();
    drawScore();
    drawBricks();
}

function movePaddle() {
    paddle.x += paddle.dx;
    if (paddle.x + paddle.w > canvas.width) paddle.x = canvas.width - paddle.w;
    if (paddle.x < 0) paddle.x = 0;
}

function moveBall() {
  // Save previous position (used for collision resolution)
  const prevX = ball.x;
  const prevY = ball.y;

  // Move ball
  ball.x += ball.dx;
  ball.y += ball.dy;

  // Wall collisions (left/right)
  if (ball.x + ball.size > canvas.width || ball.x - ball.size < 0) {
    ball.dx *= -1;
  }

  // Ceiling collision (top)
  if (ball.y - ball.size < 0) {
    ball.dy *= -1;
  }

  // Paddle collision
  if (
    ball.x + ball.size > paddle.x &&
    ball.x - ball.size < paddle.x + paddle.w &&
    ball.y + ball.size > paddle.y &&
    ball.y - ball.size < paddle.y + paddle.h
  ) {
    // Reflect upward
    ball.dy = -Math.abs(ball.speed);

    // Add horizontal control: -1 (left edge) to +1 (right edge)
    const hitPos = (ball.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2);
    ball.dx = hitPos * ball.speed;
  }

  // Brick collisions – stop at first collision this frame
  let collided = false;
  for (let i = 0; i < brickRowCount && !collided; i++) {
    for (let j = 0; j < brickColumnCount && !collided; j++) {
      const brick = bricks[i][j];
      if (!brick.visible) continue;

      const hit =
        ball.x + ball.size > brick.x &&
        ball.x - ball.size < brick.x + brick.w &&
        ball.y + ball.size > brick.y &&
        ball.y - ball.size < brick.y + brick.h;

      if (hit) {
        // Rewind to previous position so we’re not inside the brick
        ball.x = prevX;
        ball.y = prevY;

        // Decide bounce axis using where we came from
        const cameFromLeft   = prevX + ball.size <= brick.x;
        const cameFromRight  = prevX - ball.size >= brick.x + brick.w;
        const cameFromTop    = prevY + ball.size <= brick.y;
        const cameFromBottom = prevY - ball.size >= brick.y + brick.h;

        if (cameFromLeft || cameFromRight) {
          ball.dx *= -1;
        } else if (cameFromTop || cameFromBottom) {
          ball.dy *= -1;
        } else {
          // Fallback: choose axis with smaller overlap
          const overlapX = Math.min(
            (prevX + ball.size) - brick.x,
            (brick.x + brick.w) - (prevX - ball.size)
          );
          const overlapY = Math.min(
            (prevY + ball.size) - brick.y,
            (brick.y + brick.h) - (prevY - ball.size)
          );
          if (overlapX < overlapY) ball.dx *= -1;
          else ball.dy *= -1;
        }

        brick.visible = false;
        increaseScore();

        collided = true; // stop after the first brick hit
      }
    }
  }

  // Bottom of screen (lose condition)
  if (ball.y + ball.size > canvas.height) {
    resetGame();
  }
}


function increaseScore() {
    score++;
    const totalBricks = brickRowCount * brickColumnCount;
    if (score % totalBricks === 0) {
        showAllBricks();
    }
}


function showAllBricks() {
    bricks.forEach((column) => {
        column.forEach((brick) => (brick.visible = true));
    });
}

function showGameOver() {
    resetGame();
    update();
}
function keyDown(e) {
    if (e.key === "Right" || e.key === "ArrowRight") paddle.dx = paddle.speed;
    else if (e.key === "Left" || e.key === "ArrowLeft") paddle.dx = -paddle.speed;
}

function keyUp(e) {
    if (
        e.key === "Right" ||
        e.key === "ArrowRight" ||
        e.key === "Left" ||
        e.key === "ArrowLeft"
    ) {
        paddle.dx = 0;
    }
}

function update() {
    movePaddle();
    moveBall();
    draw();
    requestAnimationFrame(update);
}

document.addEventListener("keydown", keyDown);
document.addEventListener("keyup", keyUp);

function startGame() {
  document.getElementById("rules-container").style.display = "none";
  resizeCanvas();
  applyScale();
  layoutBricks();
  resetGame();
  update();
}

function resetGame() {
  score = 0;
  resetBricks();

  placePaddle();
  placeBallAtPaddle();

  // Start slower so it’s easier at first
  ball.speed = 3; // lower than 4
  const dir = Math.random() < 0.5 ? -1 : 1;
  ball.dx = dir * ball.speed * 0.8;  // slight angle
  ball.dy = -ball.speed;
}



function resetBricks() {
    bricks.forEach((column) => {
        column.forEach((brick) => (brick.visible = true));
    });
}

function getRandomColor() {
    const letters = '0123456789ABCDEF';
    let color = '#';
    for (let i = 0; i < 6; i++) {
        color += letters[Math.floor(Math.random() * 16)];
    }
    return color;
}

document.getElementById("start-btn").addEventListener("click", startGame);

function resizeCanvas() {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;

  // Recompute sizes & positions whenever the window changes
  applyScale();
  layoutBricks();

  // If the ball isn’t moving yet (pre-start), keep it docked to the paddle
  if (!ball.dx && !ball.dy) {
    placePaddle();
    placeBallAtPaddle();
  }
}
