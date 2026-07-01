// ODE3DUtils.js — Shared RK4 integrator + 3D-to-2D projection for Lorenz/Rossler

export function rk4Step3D(x, y, z, derivFn, dt) {
  const [k1x, k1y, k1z] = derivFn(x, y, z);
  const [k2x, k2y, k2z] = derivFn(x + 0.5 * dt * k1x, y + 0.5 * dt * k1y, z + 0.5 * dt * k1z);
  const [k3x, k3y, k3z] = derivFn(x + 0.5 * dt * k2x, y + 0.5 * dt * k2y, z + 0.5 * dt * k2z);
  const [k4x, k4y, k4z] = derivFn(x + dt * k3x, y + dt * k3y, z + dt * k3z);

  return [
    x + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x),
    y + (dt / 6) * (k1y + 2 * k2y + 2 * k3y + k4y),
    z + (dt / 6) * (k1z + 2 * k2z + 2 * k3z + k4z),
  ];
}

export function integrateODE3D(x0, y0, z0, derivFn, dt, steps) {
  const traj = new Float32Array(steps * 3);
  let x = x0, y = y0, z = z0;

  for (let i = 0; i < steps; i++) {
    traj[i * 3] = x;
    traj[i * 3 + 1] = y;
    traj[i * 3 + 2] = z;
    [x, y, z] = rk4Step3D(x, y, z, derivFn, dt);

    // Divergence check
    if (Math.abs(x) > 1e6 || Math.abs(y) > 1e6 || Math.abs(z) > 1e6) {
      // Fill rest with last good point
      for (let j = i + 1; j < steps; j++) {
        traj[j * 3] = traj[i * 3];
        traj[j * 3 + 1] = traj[i * 3 + 1];
        traj[j * 3 + 2] = traj[i * 3 + 2];
      }
      return { traj, validSteps: i + 1 };
    }
  }

  return { traj, validSteps: steps };
}

export function projectAndRotate(traj, steps, rotXDeg, rotZDeg) {
  const rx = (rotXDeg * Math.PI) / 180;
  const rz = (rotZDeg * Math.PI) / 180;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  // R = Rz * Rx
  // Rz = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]
  // Rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]]
  const r00 = cz, r01 = -sz * cx, r02 = sz * sx;
  const r10 = sz, r11 = cz * cx, r12 = -cz * sx;
  // r20 = 0, r21 = sx, r22 = cx  (z-component used for depth)

  const projected = new Float32Array(steps * 2);
  const depths = new Float32Array(steps);
  const velocities = new Float32Array(steps);

  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;

  for (let i = 0; i < steps; i++) {
    const x = traj[i * 3];
    const y = traj[i * 3 + 1];
    const z = traj[i * 3 + 2];

    // Rotate then orthographic project (take x, y of rotated)
    const px = r00 * x + r01 * y + r02 * z;
    const py = r10 * x + r11 * y + r12 * z;
    const pz = sx * y + cx * z;

    projected[i * 2] = px;
    projected[i * 2 + 1] = py;
    depths[i] = pz;

    if (px < xMin) xMin = px;
    if (px > xMax) xMax = px;
    if (py < yMin) yMin = py;
    if (py > yMax) yMax = py;

    // Velocity magnitude
    if (i > 0) {
      const dx = traj[i * 3] - traj[(i - 1) * 3];
      const dy = traj[i * 3 + 1] - traj[(i - 1) * 3 + 1];
      const dz = traj[i * 3 + 2] - traj[(i - 1) * 3 + 2];
      velocities[i] = Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
  }
  velocities[0] = velocities[1] || 0;

  // Normalize velocity
  let maxVel = 0;
  for (let i = 0; i < steps; i++) {
    if (velocities[i] > maxVel) maxVel = velocities[i];
  }
  if (maxVel > 0) {
    for (let i = 0; i < steps; i++) velocities[i] /= maxVel;
  }

  // Normalize depth
  let dMin = Infinity, dMax = -Infinity;
  for (let i = 0; i < steps; i++) {
    if (depths[i] < dMin) dMin = depths[i];
    if (depths[i] > dMax) dMax = depths[i];
  }
  const dRange = dMax - dMin || 1;
  for (let i = 0; i < steps; i++) {
    depths[i] = (depths[i] - dMin) / dRange;
  }

  return {
    projected,
    depths,
    velocities,
    bounds: { xMin, xMax, yMin, yMax },
  };
}
