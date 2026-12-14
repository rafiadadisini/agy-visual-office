import * as THREE from "three";

const CANVAS_WIDTH = 384;
const CANVAS_HEIGHT = 208;
const PADDLE_WIDTH = 8;
const PADDLE_HEIGHT = 44;
const PADDLE_MARGIN_X = 18;
const PADDLE_SPEED = 155;
const BALL_SIZE = 8;
const BALL_HALF = BALL_SIZE / 2;
const WALL_MARGIN_Y = 8;
const BASE_BALL_SPEED_X = 165;
const MAX_BALL_SPEED = 270;
const FRAME_INTERVAL_SECONDS = 1 / 30;
const MAX_STEP_DELTA_SECONDS = 0.05;
const MAX_SCORE = 10;

/**
 * Mendefinisikan kontroler tekstur layar TV game Pong di area lounge.
 */
export interface PongScreenController {
  texture: THREE.CanvasTexture;
  update: (isPlaying: boolean, elapsedSeconds: number) => void;
  dispose: () => void;
}

/**
 * Menyimpan state posisi paddle, bola, kecepatan, dan skor permainan Pong di layar TV lounge.
 */
interface PongGameState {
  leftScore: number;
  rightScore: number;
  leftPaddleY: number;
  rightPaddleY: number;
  ballX: number;
  ballY: number;
  ballVx: number;
  ballVy: number;
}

/**
 * Membuat state awal permainan Pong dengan bola berada di tengah layar.
 */
function createInitialState(): PongGameState {
  const centerY = CANVAS_HEIGHT / 2;
  return {
    leftScore: 0,
    rightScore: 0,
    leftPaddleY: centerY,
    rightPaddleY: centerY,
    ballX: CANVAS_WIDTH / 2,
    ballY: centerY,
    ballVx: BASE_BALL_SPEED_X,
    ballVy: 68,
  };
}

/**
 * Mengatur ulang posisi bola ke tengah arena setelah salah satu sisi mencetak skor.
 */
function resetBall(state: PongGameState, directionX: 1 | -1): void {
  const centerY = CANVAS_HEIGHT / 2;
  const verticalSign = (state.leftScore + state.rightScore) % 2 === 0 ? 1 : -1;
  state.ballX = CANVAS_WIDTH / 2;
  state.ballY = centerY;
  state.ballVx = BASE_BALL_SPEED_X * directionX;
  state.ballVy = 72 * verticalSign;
}

/**
 * Menggerakkan satu paddle menuju posisi target Y dengan batas kecepatan dan batas dinding.
 */
function movePaddleToward(currentY: number, targetY: number, dt: number): number {
  const minY = WALL_MARGIN_Y + PADDLE_HEIGHT / 2;
  const maxY = CANVAS_HEIGHT - WALL_MARGIN_Y - PADDLE_HEIGHT / 2;
  const diff = targetY - currentY;
  const maxStep = PADDLE_SPEED * dt;
  const nextY =
    Math.abs(diff) <= maxStep ? targetY : currentY + Math.sign(diff) * maxStep;
  return THREE.MathUtils.clamp(nextY, minY, maxY);
}

/**
 * Memperbarui simulasi fisika Pong termasuk gerak paddle, pantulan dinding, pantulan paddle, dan skor.
 */
function stepPongPhysics(state: PongGameState, dt: number): void {
  const centerY = CANVAS_HEIGHT / 2;

  // Menggerakkan paddle kiri dan kanan mengikuti posisi bola saat bola menuju masing-masing sisi
  const leftTarget = state.ballVx < 0 ? state.ballY : centerY;
  const rightTarget = state.ballVx > 0 ? state.ballY : centerY;
  state.leftPaddleY = movePaddleToward(state.leftPaddleY, leftTarget, dt);
  state.rightPaddleY = movePaddleToward(state.rightPaddleY, rightTarget, dt);

  state.ballX += state.ballVx * dt;
  state.ballY += state.ballVy * dt;

  // Memantulkan bola pada dinding atas dan dinding bawah arena
  const minBallY = WALL_MARGIN_Y + BALL_HALF;
  const maxBallY = CANVAS_HEIGHT - WALL_MARGIN_Y - BALL_HALF;
  if (state.ballY <= minBallY) {
    state.ballY = minBallY;
    state.ballVy = Math.abs(state.ballVy);
  } else if (state.ballY >= maxBallY) {
    state.ballY = maxBallY;
    state.ballVy = -Math.abs(state.ballVy);
  }

  // Memeriksa pantulan bola pada paddle kiri
  const leftPaddleRightEdge = PADDLE_MARGIN_X + PADDLE_WIDTH;
  const halfPaddle = PADDLE_HEIGHT / 2;
  if (
    state.ballVx < 0 &&
    state.ballX - BALL_HALF <= leftPaddleRightEdge &&
    state.ballX + BALL_HALF >= PADDLE_MARGIN_X &&
    Math.abs(state.ballY - state.leftPaddleY) <= halfPaddle + BALL_HALF
  ) {
    const hitOffset = (state.ballY - state.leftPaddleY) / halfPaddle;
    const nextSpeed = Math.min(Math.abs(state.ballVx) * 1.04, MAX_BALL_SPEED);
    state.ballX = leftPaddleRightEdge + BALL_HALF;
    state.ballVx = nextSpeed;
    state.ballVy = THREE.MathUtils.clamp(
      state.ballVy + hitOffset * 95,
      -MAX_BALL_SPEED * 0.75,
      MAX_BALL_SPEED * 0.75,
    );
  }

  // Memeriksa pantulan bola pada paddle kanan
  const rightPaddleLeftEdge = CANVAS_WIDTH - PADDLE_MARGIN_X - PADDLE_WIDTH;
  if (
    state.ballVx > 0 &&
    state.ballX + BALL_HALF >= rightPaddleLeftEdge &&
    state.ballX - BALL_HALF <= CANVAS_WIDTH - PADDLE_MARGIN_X &&
    Math.abs(state.ballY - state.rightPaddleY) <= halfPaddle + BALL_HALF
  ) {
    const hitOffset = (state.ballY - state.rightPaddleY) / halfPaddle;
    const nextSpeed = Math.min(Math.abs(state.ballVx) * 1.04, MAX_BALL_SPEED);
    state.ballX = rightPaddleLeftEdge - BALL_HALF;
    state.ballVx = -nextSpeed;
    state.ballVy = THREE.MathUtils.clamp(
      state.ballVy + hitOffset * 95,
      -MAX_BALL_SPEED * 0.75,
      MAX_BALL_SPEED * 0.75,
    );
  }

  // Mencatat skor apabila bola melewati batas kiri atau kanan arena
  if (state.ballX < -BALL_SIZE) {
    state.rightScore += 1;
    if (state.rightScore >= MAX_SCORE) {
      state.leftScore = 0;
      state.rightScore = 0;
    }
    resetBall(state, -1);
  } else if (state.ballX > CANVAS_WIDTH + BALL_SIZE) {
    state.leftScore += 1;
    if (state.leftScore >= MAX_SCORE) {
      state.leftScore = 0;
      state.rightScore = 0;
    }
    resetBall(state, 1);
  }
}

/**
 * Menggambar garis tengah putus-putus dan bingkai arena Pong pada konteks kanvas 2D.
 */
function drawArenaBackground(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = "#060d18";
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, CANVAS_WIDTH - 8, CANVAS_HEIGHT - 8);

  ctx.save();
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(CANVAS_WIDTH / 2, WALL_MARGIN_Y);
  ctx.lineTo(CANVAS_WIDTH / 2, CANVAS_HEIGHT - WALL_MARGIN_Y);
  ctx.stroke();
  ctx.restore();
}

/**
 * Merender tampilan permainan Pong aktif lengkap dengan skor, dua paddle, dan bola.
 */
function renderActiveFrame(ctx: CanvasRenderingContext2D, state: PongGameState): void {
  drawArenaBackground(ctx);

  // Menampilkan skor pemain kiri dan kanan di bagian atas arena
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "bold 28px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(String(state.leftScore), CANVAS_WIDTH / 2 - 44, 14);
  ctx.fillText(String(state.rightScore), CANVAS_WIDTH / 2 + 44, 14);

  // Menggambar paddle kiri dan paddle kanan
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(
    PADDLE_MARGIN_X,
    state.leftPaddleY - PADDLE_HEIGHT / 2,
    PADDLE_WIDTH,
    PADDLE_HEIGHT,
  );

  ctx.fillStyle = "#22d3ee";
  ctx.fillRect(
    CANVAS_WIDTH - PADDLE_MARGIN_X - PADDLE_WIDTH,
    state.rightPaddleY - PADDLE_HEIGHT / 2,
    PADDLE_WIDTH,
    PADDLE_HEIGHT,
  );

  // Menggambar bola Pong
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(
    state.ballX - BALL_HALF,
    state.ballY - BALL_HALF,
    BALL_SIZE,
    BALL_SIZE,
  );
}

/**
 * Merender tampilan standby pada layar TV game saat tidak ada avatar yang bermain.
 */
function renderStandbyFrame(ctx: CanvasRenderingContext2D): void {
  drawArenaBackground(ctx);

  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 22px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("PONG", CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 14);

  ctx.fillStyle = "#64748b";
  ctx.font = "bold 12px monospace";
  ctx.fillText("STANDBY", CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 14);
}

/**
 * Membangun kontroler CanvasTexture permainan Pong untuk layar TV game di area lounge.
 */
export function createPongScreen(): PongScreenController {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const ctx = canvas.getContext("2d");
  const state = createInitialState();

  if (ctx) {
    renderStandbyFrame(ctx);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  let isStandbyRendered = true;
  let lastStepTime: number | null = null;
  let lastRenderTime = -FRAME_INTERVAL_SECONDS;

  /**
   * Memperbarui logika dan tekstur layar Pong dengan pembatasan frame rate saat ada avatar bermain.
   */
  const update = (isPlaying: boolean, elapsedSeconds: number): void => {
    if (!ctx) {
      return;
    }

    if (!isPlaying) {
      if (!isStandbyRendered) {
        renderStandbyFrame(ctx);
        texture.needsUpdate = true;
        isStandbyRendered = true;
      }
      lastStepTime = null;
      return;
    }

    if (isStandbyRendered) {
      isStandbyRendered = false;
      lastStepTime = elapsedSeconds;
      lastRenderTime = elapsedSeconds - FRAME_INTERVAL_SECONDS;
    }

    const dt =
      lastStepTime === null
        ? 0
        : Math.min(Math.max(elapsedSeconds - lastStepTime, 0), MAX_STEP_DELTA_SECONDS);
    lastStepTime = elapsedSeconds;

    if (dt > 0) {
      stepPongPhysics(state, dt);
    }

    if (elapsedSeconds - lastRenderTime >= FRAME_INTERVAL_SECONDS) {
      renderActiveFrame(ctx, state);
      texture.needsUpdate = true;
      lastRenderTime = elapsedSeconds;
    }
  };

  /**
   * Membersihkan resource CanvasTexture saat scene dihentikan.
   */
  const dispose = (): void => {
    texture.dispose();
  };

  return {
    texture,
    update,
    dispose,
  };
}
