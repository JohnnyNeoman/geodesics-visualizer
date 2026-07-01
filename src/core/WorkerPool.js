// WorkerPool.js — Web Worker lifecycle management

let taskIdCounter = 0;

export default class WorkerPool {
  constructor(workerUrl, poolSize) {
    this.poolSize = poolSize ?? (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4);
    this.workerUrl = workerUrl;
    this.workers = [];
    this.available = [];
    this.queue = [];
    this.pending = new Map(); // taskId -> { resolve, reject }

    for (let i = 0; i < this.poolSize; i++) {
      const worker = new Worker(workerUrl, { type: 'module' });
      worker._id = i;
      worker.onmessage = (e) => this._onMessage(worker, e);
      worker.onerror = (e) => this._onError(worker, e);
      this.workers.push(worker);
      this.available.push(worker);
    }
  }

  dispatch(message) {
    return new Promise((resolve, reject) => {
      const taskId = ++taskIdCounter;
      const task = { message: { ...message, _taskId: taskId }, resolve, reject };

      if (this.available.length > 0) {
        this._run(this.available.shift(), task);
      } else {
        this.queue.push(task);
      }
    });
  }

  async dispatchAll(messages) {
    return Promise.all(messages.map((msg) => this.dispatch(msg)));
  }

  _run(worker, task) {
    this.pending.set(task.message._taskId, { resolve: task.resolve, reject: task.reject, worker });
    worker.postMessage(task.message);
  }

  _onMessage(worker, e) {
    const taskId = e.data._taskId;
    const entry = this.pending.get(taskId);
    if (entry) {
      this.pending.delete(taskId);
      entry.resolve(e.data);
    }
    // Return worker to pool
    if (this.queue.length > 0) {
      this._run(worker, this.queue.shift());
    } else {
      this.available.push(worker);
    }
  }

  _onError(worker, e) {
    // Reject all pending tasks for this worker
    for (const [taskId, entry] of this.pending) {
      if (entry.worker === worker) {
        this.pending.delete(taskId);
        entry.reject(e);
      }
    }
    if (this.queue.length > 0) {
      this._run(worker, this.queue.shift());
    } else {
      this.available.push(worker);
    }
  }

  terminate() {
    for (const worker of this.workers) {
      worker.terminate();
    }
    this.workers = [];
    this.available = [];
    for (const [, entry] of this.pending) {
      entry.reject(new Error('Worker pool terminated'));
    }
    this.pending.clear();
    this.queue = [];
  }
}
