'use client';

export type Point2D = { x: number; y: number };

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
  /** Exact 468-landmark anatomical polygons (0..1 UV) for precision portrait retouching */
  faceOval?: Point2D[];
  leftEyePoly?: Point2D[];
  rightEyePoly?: Point2D[];
  leftBrowPoly?: Point2D[];
  rightBrowPoly?: Point2D[];
  noseWingPoly?: Point2D[];
  outerLipPoly?: Point2D[];
  innerMouthPoly?: Point2D[];
  leftUnderEyePoly?: Point2D[];
  rightUnderEyePoly?: Point2D[];
  leftNasolabialPoly?: Point2D[];
  rightNasolabialPoly?: Point2D[];
  leftCheekCenter?: Point2D;
  rightCheekCenter?: Point2D;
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

function avgPts(pts: Array<{ x: number; y: number }>, indices: number[]): Point2D {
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

function pickPoly(pts: Array<{ x: number; y: number }>, indices: number[]): Point2D[] {
  const out: Point2D[] = [];
  for (const idx of indices) {
    const p = pts[idx];
    if (p) out.push({ x: p.x, y: p.y });
  }
  return out;
}

// MediaPipe 468 canonical anatomical contours
const FACE_OVAL_IDX = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377,
  152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];
const LEFT_EYE_IDX = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const RIGHT_EYE_IDX = [362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382];
const LEFT_BROW_IDX = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const RIGHT_BROW_IDX = [336, 296, 334, 293, 300, 276, 283, 282, 295, 285];
const NOSE_WING_IDX = [98, 97, 2, 326, 327, 294, 278, 344, 440, 275, 4, 45, 220, 115, 48, 64];
const OUTER_LIP_IDX = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const INNER_MOUTH_IDX = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
// Under-eye tear-trough / dark-circle bands (between lower lashline and upper cheek)
const LEFT_UNDER_EYE_IDX = [33, 7, 163, 144, 145, 153, 154, 155, 133, 114, 120, 119, 118, 117, 111];
const RIGHT_UNDER_EYE_IDX = [362, 382, 381, 380, 374, 373, 390, 249, 263, 340, 346, 347, 348, 349, 343];
// Nasolabial fold bands (from nose wing curving down outside mouth corner)
const LEFT_NASOLABIAL_IDX = [129, 203, 206, 216, 212, 202, 204, 192, 213, 187, 207, 205, 36];
const RIGHT_NASOLABIAL_IDX = [358, 423, 426, 436, 432, 422, 424, 416, 433, 411, 427, 425, 266];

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
    faceOval: pickPoly(lm, FACE_OVAL_IDX),
    leftEyePoly: pickPoly(lm, LEFT_EYE_IDX),
    rightEyePoly: pickPoly(lm, RIGHT_EYE_IDX),
    leftBrowPoly: pickPoly(lm, LEFT_BROW_IDX),
    rightBrowPoly: pickPoly(lm, RIGHT_BROW_IDX),
    noseWingPoly: pickPoly(lm, NOSE_WING_IDX),
    outerLipPoly: pickPoly(lm, OUTER_LIP_IDX),
    innerMouthPoly: pickPoly(lm, INNER_MOUTH_IDX),
    leftUnderEyePoly: pickPoly(lm, LEFT_UNDER_EYE_IDX),
    rightUnderEyePoly: pickPoly(lm, RIGHT_UNDER_EYE_IDX),
    leftNasolabialPoly: pickPoly(lm, LEFT_NASOLABIAL_IDX),
    rightNasolabialPoly: pickPoly(lm, RIGHT_NASOLABIAL_IDX),
    leftCheekCenter: avgPts(lm, [118, 117, 50, 101, 205]),
    rightCheekCenter: avgPts(lm, [347, 346, 280, 330, 425]),
  };
}
