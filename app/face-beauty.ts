'use client';

export type FaceGeometry = {
  detected: boolean;
  /** Face center in 0..1 normalized UV space */
  faceCenterX: number;
  faceCenterY: number;
  /** Face ellipse half-width & half-height in 0..1 UV space */
  faceRx: number;
  faceRy: number;
  /** Left eye center & radius (0..1 UV) */
  leftEyeX: number;
  leftEyeY: number;
  leftEyeR: number;
  /** Right eye center & radius (0..1 UV) */
  rightEyeX: number;
  rightEyeY: number;
  rightEyeR: number;
  /** Left & right jawline liquify control points (0..1 UV) */
  leftJawX: number;
  leftJawY: number;
  rightJawX: number;
  rightJawY: number;
  /** Mouth center & half-radii to protect lips from skin smoothing */
  mouthX: number;
  mouthY: number;
  mouthRx: number;
  mouthRy: number;
};

export const EMPTY_FACE_GEOMETRY: FaceGeometry = {
  detected: false,
  faceCenterX: 0.5,
  faceCenterY: 0.5,
  faceRx: 0.2,
  faceRy: 0.26,
  leftEyeX: 0.42,
  leftEyeY: 0.44,
  leftEyeR: 0.03,
  rightEyeX: 0.58,
  rightEyeY: 0.44,
  rightEyeR: 0.03,
  leftJawX: 0.34,
  leftJawY: 0.62,
  rightJawX: 0.66,
  rightJawY: 0.62,
  mouthX: 0.5,
  mouthY: 0.62,
  mouthRx: 0.06,
  mouthRy: 0.025,
};

type MinimalLandmarker = {
  detect: (image: HTMLCanvasElement | HTMLImageElement | ImageBitmap) => {
    faceLandmarks?: Array<Array<{ x: number; y: number; z?: number }>>;
  };
};

const WASM_CDN_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let landmarkerPromise: Promise<MinimalLandmarker> | null = null;
let landmarkerReady = false;

export function isFaceModelLoaded(): boolean {
  return landmarkerReady;
}

/**
 * Strictly lazy-loaded on demand when the user activates Beauty / Face Retouch.
 * Zero bytes of MediaPipe WASM or the ~4MB face_landmarker.task model are fetched on initial page load.
 */
export async function loadFaceLandmarker(): Promise<MinimalLandmarker> {
  if (landmarkerPromise) return landmarkerPromise;

  landmarkerPromise = (async () => {
    const vision = await import('@mediapipe/tasks-vision');
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM_CDN_BASE);
    try {
      const gpuLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: FACE_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'IMAGE',
        numFaces: 1,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
      });
      landmarkerReady = true;
      return gpuLandmarker;
    } catch {
      // Fallback to CPU delegate if WebGL delegate fails on certain mobile devices
      const cpuLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: FACE_MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'IMAGE',
        numFaces: 1,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
      });
      landmarkerReady = true;
      return cpuLandmarker;
    }
  })().catch((err) => {
    // Reset so user can retry on transient network failure
    landmarkerPromise = null;
    landmarkerReady = false;
    throw err;
  });

  return landmarkerPromise;
}

function avgPts(pts: Array<{ x: number; y: number }>, indices: number[]): { x: number; y: number } {
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (const idx of indices) {
    const p = pts[idx];
    if (p) {
      sx += p.x;
      sy += p.y;
      count += 1;
    }
  }
  return count > 0 ? { x: sx / count, y: sy / count } : { x: 0.5, y: 0.5 };
}

/**
 * Detects the primary frontal face on a cropped/rotated canvas and returns normalized 0..1 FaceGeometry.
 * Never throws on no-face photos (landscapes, back views, etc.) — returns EMPTY_FACE_GEOMETRY cleanly.
 */
export async function detectFaceGeometry(sourceCanvas: HTMLCanvasElement): Promise<FaceGeometry> {
  if (!sourceCanvas || sourceCanvas.width === 0 || sourceCanvas.height === 0) {
    return EMPTY_FACE_GEOMETRY;
  }

  const landmarker = await loadFaceLandmarker();

  // Downscale very large canvases to <= 768px for fast (<40ms) detection; coordinates are normalized 0..1
  let detectTarget = sourceCanvas;
  const maxDim = Math.max(sourceCanvas.width, sourceCanvas.height);
  if (maxDim > 768) {
    const scale = 768 / maxDim;
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(sourceCanvas.width * scale));
    small.height = Math.max(1, Math.round(sourceCanvas.height * scale));
    const sCtx = small.getContext('2d');
    if (sCtx) {
      sCtx.drawImage(sourceCanvas, 0, 0, small.width, small.height);
      detectTarget = small;
    }
  }

  const result = landmarker.detect(detectTarget);
  const lm = result.faceLandmarks?.[0];
  if (!lm || lm.length < 400) {
    return EMPTY_FACE_GEOMETRY;
  }

  // Face oval extents: 10 (forehead top), 152 (chin), 234 (left cheek), 454 (right cheek)
  const topPt = lm[10];
  const chinPt = lm[152];
  const leftCheek = lm[234];
  const rightCheek = lm[454];
  const noseCenter = lm[4] ?? lm[1];

  const faceRx = Math.max(0.03, Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y) * 0.52);
  const faceRy = Math.max(0.04, Math.hypot(chinPt.x - topPt.x, chinPt.y - topPt.y) * 0.54);
  const faceCenterX = (leftCheek.x + rightCheek.x + noseCenter.x) / 3;
  const faceCenterY = (topPt.y + chinPt.y) * 0.5;

  // Left eye (viewer's left): 33 (outer), 133 (inner), 159 (top), 145 (bottom)
  const lEyeCenter = avgPts(lm, [33, 133, 159, 145]);
  const lEyeSpan = Math.hypot(lm[133].x - lm[33].x, lm[133].y - lm[33].y);
  const leftEyeR = Math.max(0.012, lEyeSpan * 0.58);

  // Right eye (viewer's right): 362 (inner), 263 (outer), 386 (top), 374 (bottom)
  const rEyeCenter = avgPts(lm, [362, 263, 386, 374]);
  const rEyeSpan = Math.hypot(lm[263].x - lm[362].x, lm[263].y - lm[362].y);
  const rightEyeR = Math.max(0.012, rEyeSpan * 0.58);

  // Jawline & lower cheek anchors for smooth slimming warp
  const leftJaw = avgPts(lm, [172, 136, 150, 58]);
  const rightJaw = avgPts(lm, [397, 365, 379, 288]);

  // Mouth bounds to protect lips from skin smoothing
  const mouthCenter = avgPts(lm, [61, 291, 13, 14]);
  const mouthRx = Math.max(0.02, Math.hypot(lm[291].x - lm[61].x, lm[291].y - lm[61].y) * 0.58);
  const mouthRy = Math.max(0.012, Math.hypot(lm[14].x - lm[13].x, lm[14].y - lm[13].y) * 1.15);

  return {
    detected: true,
    faceCenterX,
    faceCenterY,
    faceRx,
    faceRy,
    leftEyeX: lEyeCenter.x,
    leftEyeY: lEyeCenter.y,
    leftEyeR,
    rightEyeX: rEyeCenter.x,
    rightEyeY: rEyeCenter.y,
    rightEyeR,
    leftJawX: leftJaw.x,
    leftJawY: leftJaw.y,
    rightJawX: rightJaw.x,
    rightJawY: rightJaw.y,
    mouthX: mouthCenter.x,
    mouthY: mouthCenter.y,
    mouthRx,
    mouthRy,
  };
}
