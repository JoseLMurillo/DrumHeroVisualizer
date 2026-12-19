import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

/* =========================================================
   SILUETA STRATOCASTER
   Contorno de cuerpo y golpeador normalizado a partir de una
   silueta de dominio público (Open Clip Art / Wikimedia).
   x: izquierda-derecha · y: arriba-abajo del cuerpo.
   ========================================================= */

const BODY_START = [-0.14601, -0.7786];

const BODY_CURVES = [
  [-0.19526, -0.72627, -0.24305, -0.66949, -0.31607, -0.69004],
  [-0.49672, -0.77624, -0.41388, -0.90831, -0.47694, -1.0],
  [-0.53072, -1.07819, -0.63291, -1.05049, -0.66998, -0.98792],
  [-0.8153, -0.74266, -0.64541, -0.47803, -0.59644, -0.22309],
  [-0.59636, -0.22301, -0.58235, -0.14864, -0.67973, 0.01767],
  [-0.81647, 0.25014, -0.8677, 0.47203, -0.85613, 0.55383],
  [-0.84455, 0.63563, -0.75692, 0.90779, -0.38502, 0.95235],
  [0.01097, 0.99979, 0.41214, 0.97925, 0.55031, 0.86379],
  [0.70543, 0.73415, 0.78343, 0.53789, 0.61236, 0.1392],
  [0.50732, -0.04698, 0.55591, -0.20135, 0.61695, -0.35995],
  [0.66809, -0.49282, 0.75198, -0.66722, 0.53652, -0.75243],
  [0.53051, -0.75481, 0.44987, -0.75293, 0.41748, -0.6365],
  [0.38141, -0.50683, 0.28299, -0.45188, 0.16193, -0.50487],
];

const BODY_END = [-0.14601, -0.7786];

const PICKGUARD_START = [0.5664, -0.67595];

const PICKGUARD_CURVES = [
  [0.47517, -0.6005, 0.50566, -0.4074, 0.28143, -0.41027],
  [0.08575, -0.44896, -0.04153, -0.55535, -0.20347, -0.59343],
  [-0.24228, -0.60256, -0.28036, -0.56509, -0.26552, -0.525],
  [-0.2524, -0.40439, -0.20342, -0.28621, -0.26322, -0.16069],
  [-0.28494, -0.06995, -0.35037, 0.0071, -0.37582, 0.09492],
  [-0.42896, 0.27824, -0.35465, 0.30708, -0.31607, 0.34853],
  [-0.2948, 0.36877, -0.25111, 0.37429, -0.20577, 0.37872],
  [-0.00659, 0.38675, 0.2113, 0.33469, 0.39174, 0.40287],
  [0.48085, 0.4479, 0.56838, 0.5739, 0.62615, 0.56792],
  [0.66318, 0.56408, 0.68181, 0.4776, 0.66292, 0.40086],
  [0.6288, 0.26231, 0.56802, 0.1381, 0.51584, -0.0198],
  [0.48801, -0.104, 0.46823, -0.13879, 0.5572, -0.31165],
  [0.59155, -0.36084, 0.62175, -0.43721, 0.62615, -0.51896],
  [0.63455, -0.67521, 0.58493, -0.69128, 0.5664, -0.67595],
];

function buildShape(data, options = {}) {
  const scaleX = options.scaleX ?? 1;
  const scaleY = options.scaleY ?? 1;
  const offsetX = options.offsetX ?? 0;
  const offsetY = options.offsetY ?? 0;

  const shape = new THREE.Shape();

  const map = (x, y) => [
    x * scaleX + offsetX,
    y * scaleY + offsetY,
  ];

  const [startX, startY] = map(data.start[0], data.start[1]);

  shape.moveTo(startX, startY);

  for (const curve of data.curves) {
    const [c1x, c1y, c2x, c2y, x, y] = curve;
    const [aX, aY] = map(c1x, c1y);
    const [bX, bY] = map(c2x, c2y);
    const [cX, cY] = map(x, y);

    shape.bezierCurveTo(aX, aY, bX, bY, cX, cY);
  }

  if (data.end) {
    const [endX, endY] = map(data.end[0], data.end[1]);
    shape.lineTo(endX, endY);
  }

  shape.closePath();

  return shape;
}

export function createStratBodyShape(options = {}) {
  return buildShape(
    { start: BODY_START, curves: BODY_CURVES, end: BODY_END },
    options,
  );
}

export function createStratPickguardShape(options = {}) {
  return buildShape(
    { start: PICKGUARD_START, curves: PICKGUARD_CURVES },
    options,
  );
}
