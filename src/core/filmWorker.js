// filmWorker.js — shared helper that wraps a module's compute Web Worker into
// an AWAITABLE, abortable compute function for the film RenderEngine.
//
// The existing modules already echo `_taskId` and reply with
// `{ type:'result', data, _taskId }`. This helper correlates requests by
// taskId so a dedicated render worker can serve the offline RenderEngine
// without disturbing the module's live-preview worker.
//
// Usage (inside a module file, where the worker URL is statically analyzable):
//
//   const compute = makeWorkerCompute(
//     () => new Worker(new URL('./XCompute.js', import.meta.url), { type:'module' }),
//     (params, ctx) => ({ ...mapToWorkerParams })   // build the message params
//   );
//   // compute.run(params, ctx) -> Promise<data>;  compute.dispose()

// @param {Function} buildParams (params, ctx) => workerParams  (default: identity)
// @param {Object}   opts
//   opts.buildMessage (params, ctx) => message   full control of the outgoing
//                                                 message (for modules with
//                                                 non-standard message types,
//                                                 e.g. Hénon attractor vs param
//                                                 space). `_taskId` is added.
export function makeWorkerCompute(makeWorker, buildParams, opts = {}) {
  let worker = null;
  let taskId = 0;
  const pending = new Map(); // id -> { resolve, reject }

  function settle(id, e) {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    if (e.data.type === 'error') entry.reject(new Error(e.data.error || 'worker error'));
    else entry.resolve(e.data.data);
  }

  function ensure() {
    if (worker) return;
    worker = makeWorker();
    worker.onmessage = (e) => {
      const id = e.data._taskId;
      if (id != null && pending.has(id)) return settle(id, e);
      // Robust fallback: some workers don't echo _taskId. If exactly one task
      // is in flight (renders are sequential), settle it.
      if (pending.size === 1) return settle(pending.keys().next().value, e);
    };
    worker.onerror = (err) => {
      for (const [, entry] of pending) entry.reject(err);
      pending.clear();
    };
  }

  function run(params, ctx = {}) {
    ensure();
    const id = ++taskId;
    const base = opts.buildMessage
      ? opts.buildMessage(params, ctx)
      : { type: 'compute', params: buildParams ? buildParams(params, ctx) : params };
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      if (ctx.signal) {
        if (ctx.signal.aborted) { dispose(); return reject(new DOMException('aborted', 'AbortError')); }
        ctx.signal.addEventListener('abort', () => {
          if (pending.has(id)) {
            pending.delete(id);
            dispose(); // terminate in-flight compute on cancel
            reject(new DOMException('aborted', 'AbortError'));
          }
        }, { once: true });
      }
      worker.postMessage({ ...base, _taskId: id });
    });
  }

  function dispose() {
    if (worker) { worker.terminate(); worker = null; }
    pending.clear();
  }

  return { run, dispose };
}
