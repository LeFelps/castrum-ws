/**
 * Off-main-thread Web Worker interval timer for Strudel's Cyclist scheduler.
 * Prevents Chromium main-thread throttling or heavy React renders from stalling
 * audio lookahead ticks and triggering `skip query: too late` beat drops.
 */

export interface WorkerTimerHandle {
  setInterval: (fn: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
  dispose: () => void;
}

const WORKER_SOURCE = `
const timers = new Map();
self.onmessage = (e) => {
  const { cmd, id, ms } = e.data || {};
  if (cmd === "start") {
    if (timers.has(id)) clearInterval(timers.get(id));
    const handle = setInterval(() => self.postMessage({ id }), Math.max(10, ms || 50));
    timers.set(id, handle);
  } else if (cmd === "clear") {
    const handle = timers.get(id);
    if (handle !== undefined) {
      clearInterval(handle);
      timers.delete(id);
    }
  }
};
`;

export function createWorkerTimer(): WorkerTimerHandle {
  if (typeof Worker === "undefined" || typeof Blob === "undefined") {
    return {
      setInterval: (fn, ms) => globalThis.setInterval(fn, ms) as unknown as number,
      clearInterval: (id) => globalThis.clearInterval(id),
      dispose: () => {},
    };
  }

  let nextId = 1;
  const callbacks = new Map<number, () => void>();
  const blob = new Blob([WORKER_SOURCE], { type: "application/javascript" });
  const blobUrl = URL.createObjectURL(blob);
  const worker = new Worker(blobUrl);

  worker.onmessage = (event: MessageEvent<{ id: number }>) => {
    const fn = callbacks.get(event.data?.id);
    if (fn) fn();
  };

  return {
    setInterval: (fn, ms) => {
      const id = nextId++;
      callbacks.set(id, fn);
      worker.postMessage({ cmd: "start", id, ms });
      return id;
    },
    clearInterval: (id) => {
      callbacks.delete(id);
      worker.postMessage({ cmd: "clear", id });
    },
    dispose: () => {
      callbacks.clear();
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
    },
  };
}
