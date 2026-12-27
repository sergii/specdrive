// Test-only scheduler. One task drains one frame, including cancellations.
// A callback registered inside another callback belongs to the next frame.
(() => {
  let sequence = 0;
  let pending = false;
  const queue = new Map();
  function drain() {
    pending = false;
    const timestamp = performance.now();
    for (const id of Array.from(queue.keys())) {
      const callback = queue.get(id);
      if (!callback) continue;
      queue.delete(id);
      try { callback(timestamp); }
      catch (error) { setTimeout(() => { throw error; }, 0); }
    }
  }
  window.requestAnimationFrame = callback => {
    const id = ++sequence;
    queue.set(id, callback);
    if (!pending) {
      pending = true;
      setTimeout(drain, 0);
    }
    return id;
  };
  window.cancelAnimationFrame = id => queue.delete(id);
})();
