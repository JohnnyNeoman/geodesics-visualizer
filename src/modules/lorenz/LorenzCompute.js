// LorenzCompute.js — Web Worker: Lorenz attractor ODE integration + projection
import { integrateODE3D, projectAndRotate } from '../../core/ODE3DUtils.js';

function compute(params) {
  const { sigma, rho, beta, dt, steps, rotX, rotZ, colorMode } = params;

  const lorenzDeriv = (x, y, z) => [
    sigma * (y - x),
    x * (rho - z) - y,
    x * y - beta * z,
  ];

  // Initial condition on the attractor (offset from fixed point)
  const x0 = 1.0, y0 = 1.0, z0 = 1.0;

  const { traj, validSteps } = integrateODE3D(x0, y0, z0, lorenzDeriv, dt, steps);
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
