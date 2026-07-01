// RosslerCompute.js — Web Worker: Rossler attractor ODE integration + projection
import { integrateODE3D, projectAndRotate } from '../../core/ODE3DUtils.js';

function compute(params) {
  const { a, b, c, dt, steps, rotX, rotZ, colorMode } = params;

  const rosslerDeriv = (x, y, z) => [
    -y - z,
    x + a * y,
    b + z * (x - c),
  ];

  const x0 = 1.0, y0 = 1.0, z0 = 0.0;

  const { traj, validSteps } = integrateODE3D(x0, y0, z0, rosslerDeriv, dt, steps);
  const { projected, depths, velocities, bounds } = projectAndRotate(traj, validSteps, rotX, rotZ);

  return {
    projected,
    depths,
    velocities,
    bounds,
    validSteps,
    colorMode,
  };
}

self.onmessage = function (e) {
  const { type, params, _taskId } = e.data;
  if (type === 'compute') {
    const result = compute(params);
    self.postMessage({ type: 'result', data: result, _taskId });
  }
};
