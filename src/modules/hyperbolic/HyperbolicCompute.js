// HyperbolicCompute.js — Web Worker: Poincare disk geodesics + {p,q} tessellations

// Mobius transform: (a*z + b) / (c*z + d) where z, a, b, c, d are complex [re, im]
function mobius(z, a, b, c, d) {
  // numerator = a*z + b
  const nr = a[0] * z[0] - a[1] * z[1] + b[0];
  const ni = a[0] * z[1] + a[1] * z[0] + b[1];
  // denominator = c*z + d
  const dr = c[0] * z[0] - c[1] * z[1] + d[0];
  const di = c[0] * z[1] + c[1] * z[0] + d[1];
  const denom = dr * dr + di * di;
  if (denom < 1e-20) return [0, 0];
  return [(nr * dr + ni * di) / denom, (ni * dr - nr * di) / denom];
}

// Reflection in geodesic through points p1, p2 on disk
function reflectPoint(z, p1, p2) {
  // Find the circle through p1, p2 orthogonal to unit circle
  // Using Mobius: map p1 to origin, reflect in real axis, map back
  // T(z) = (z - p1) / (1 - conj(p1)*z)
  const a = [1, 0], b = [-p1[0], -p1[1]];
  const c = [-p1[0], p1[1]], d = [1, 0];

  let w = mobius(z, a, b, c, d);
  let p2w = mobius(p2, a, b, c, d);

  // Rotate so p2w is on positive real axis
  const angle = Math.atan2(p2w[1], p2w[0]);
  const cosA = Math.cos(-angle), sinA = Math.sin(-angle);
  w = [w[0] * cosA - w[1] * sinA, w[0] * sinA + w[1] * cosA];

  // Reflect in real axis
  w = [w[0], -w[1]];

  // Rotate back
  w = [w[0] * cosA + w[1] * sinA, -w[0] * sinA + w[1] * cosA];

  // Inverse Mobius: T^{-1}(w) = (d*w - b) / (-c*w + a)
  return mobius(w, d, [-b[0], -b[1]], [-c[0], -c[1]], a);
}

// Compute geodesic arc between two points in the Poincare disk
// Returns array of points tracing the arc
function geodesicArc(p1, p2, nSteps) {
  const points = [];

  // Check if points are nearly antipodal through origin (diameter geodesic)
  const cross = p1[0] * p2[1] - p1[1] * p2[0];
  const dot = p1[0] * p2[0] + p1[1] * p2[1];
  const d1 = Math.sqrt(p1[0] * p1[0] + p1[1] * p1[1]);
  const d2 = Math.sqrt(p2[0] * p2[0] + p2[1] * p2[1]);

  if (Math.abs(cross) < 1e-10 * (d1 + d2 + 1e-10)) {
    // Straight line through origin
    for (let i = 0; i <= nSteps; i++) {
      const t = i / nSteps;
      points.push([p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])]);
    }
    return points;
  }

  // Find center of circle through p1, p2 orthogonal to unit disk
  // The circle must satisfy: |center|^2 = |center - p|^2 + ... orthogonality: |center|^2 - R^2 = 1
  // Solve linear system
  const x1 = p1[0], y1 = p1[1], x2 = p2[0], y2 = p2[1];

  // Center (cx, cy) of the geodesic circle satisfies:
  // (x1-cx)^2 + (y1-cy)^2 = (x2-cx)^2 + (y2-cy)^2  (equidistant from p1, p2)
  // cx^2 + cy^2 = R^2 + 1  (orthogonal to unit circle)
  // where R = distance from center to p1

  const A = 2 * (x2 - x1);
  const B = 2 * (y2 - y1);
  const C = x2 * x2 - x1 * x1 + y2 * y2 - y1 * y1;

  // From equidistant: A*cx + B*cy = C
  // From orthogonality + equidistant: cx^2 + cy^2 - ((cx-x1)^2 + (cy-y1)^2) = 1
  // => 2*x1*cx + 2*y1*cy - x1^2 - y1^2 = 1
  const D = 2 * x1;
  const E = 2 * y1;
  const F = 1 + x1 * x1 + y1 * y1;

  const det = A * E - B * D;
  if (Math.abs(det) < 1e-12) {
    // Degenerate — just draw line
    for (let i = 0; i <= nSteps; i++) {
      const t = i / nSteps;
      points.push([p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])]);
    }
    return points;
  }

  const cx = (C * E - B * F) / det;
  const cy = (A * F - C * D) / det;
  const R = Math.sqrt((x1 - cx) * (x1 - cx) + (y1 - cy) * (y1 - cy));

  // Parameterize arc
  const a1 = Math.atan2(y1 - cy, x1 - cx);
  let a2 = Math.atan2(y2 - cy, x2 - cx);

  // Ensure we go the short way around
  let da = a2 - a1;
  if (da > Math.PI) da -= 2 * Math.PI;
  if (da < -Math.PI) da += 2 * Math.PI;

  for (let i = 0; i <= nSteps; i++) {
    const t = i / nSteps;
    const angle = a1 + t * da;
    const px = cx + R * Math.cos(angle);
    const py = cy + R * Math.sin(angle);
    points.push([px, py]);
  }

  return points;
}

function computeTessellation(params) {
  const { p, q, depth } = params;

  // Check hyperbolicity condition: (p-2)(q-2) > 4
  if ((p - 2) * (q - 2) <= 4) {
    return { edges: [], polygons: [], error: 'Not hyperbolic: need (p-2)(q-2) > 4' };
  }

  // Compute fundamental polygon: regular p-gon centered at origin
  // In hyperbolic geometry, the edge length is determined by p and q
  // Distance from center to vertex:
  const cosPA = Math.cos(Math.PI / p);
  const sinPA = Math.sin(Math.PI / p);
  const cosQA = Math.cos(Math.PI / q);
  const sinQA = Math.sin(Math.PI / q);
  // Hyperbolic radius: cosh(r) = cos(π/q) / sin(π/p)
  const coshR = cosQA / sinPA;
  if (coshR < 1) return { edges: [], polygons: [], error: 'Invalid geometry' };
  const r = Math.acosh(coshR);
  // Convert to Poincare disk: tanh(r/2)
  const diskR = Math.tanh(r / 2);

  // Fundamental polygon vertices
  const baseVertices = [];
  for (let i = 0; i < p; i++) {
    const angle = (2 * Math.PI * i) / p + Math.PI / p;
    baseVertices.push([diskR * Math.cos(angle), diskR * Math.sin(angle)]);
  }

  // Build edges from vertex pairs
  const allEdges = [];
  const allPolygons = [baseVertices.map(v => [...v])];

  // Add base polygon edges
  for (let i = 0; i < p; i++) {
    const j = (i + 1) % p;
    allEdges.push([baseVertices[i], baseVertices[j]]);
  }

  // Recursive reflections to fill tessellation
  const visited = new Set();
  const keyFor = (poly) => poly.map(v => `${v[0].toFixed(4)},${v[1].toFixed(4)}`).join('|');
  visited.add(keyFor(baseVertices));

  let frontier = [baseVertices];

  for (let d = 0; d < depth && frontier.length < 2000; d++) {
    const nextFrontier = [];
    for (const poly of frontier) {
      for (let e = 0; e < p; e++) {
        const e2 = (e + 1) % p;
        // Reflect all vertices through edge (poly[e], poly[e2])
        const reflected = [];
        for (let v = 0; v < p; v++) {
          reflected.push(reflectPoint(poly[v], poly[e], poly[e2]));
        }

        // Check if in disk and not visited
        const inDisk = reflected.every(v => v[0] * v[0] + v[1] * v[1] < 0.995);
        if (!inDisk) continue;

        const key = keyFor(reflected);
        if (visited.has(key)) continue;
        visited.add(key);

        allPolygons.push(reflected);
        for (let i = 0; i < p; i++) {
          const j = (i + 1) % p;
          allEdges.push([reflected[i], reflected[j]]);
        }
        nextFrontier.push(reflected);
      }
    }
    frontier = nextFrontier;
    if (frontier.length === 0) break;
  }

  return { edges: allEdges, polygons: allPolygons, error: null };
}

function computeGeodesics(params) {
  const { nGeodesics } = params;
  const geodesics = [];

  // Seeded PRNG (mulberry32) so geodesic endpoint scatter is DETERMINISTIC and
  // does not shimmer between rendered frames (handoff §7.2, §11). `seed`
  // arrives from the film RenderEngine; defaults to a constant for live preview.
  let s = (((params.seed ?? 0x5eed) >>> 0) || 0x5eed);
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  for (let i = 0; i < nGeodesics; i++) {
    // Endpoints on the unit-circle boundary (seeded scatter)
    const a1 = (2 * Math.PI * i) / nGeodesics;
    const a2 = a1 + Math.PI * 0.3 + rand() * Math.PI * 1.4;

    // Points slightly inside the disk (r = 0.95)
    const r = 0.93;
    const p1 = [r * Math.cos(a1), r * Math.sin(a1)];
    const p2 = [r * Math.cos(a2), r * Math.sin(a2)];

    const arc = geodesicArc(p1, p2, 80);
    geodesics.push({ points: arc, angle: a1 });
  }

  return geodesics;
}

self.onmessage = function (e) {
  const { type, params, _taskId } = e.data;
  if (type === 'compute') {
    const tessellation = computeTessellation(params);
    const geodesics = computeGeodesics(params);
    self.postMessage({ type: 'result', data: { tessellation, geodesics }, _taskId });
  }
};
