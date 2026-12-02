function captureNavigationStorage(win, navigationStorage) {
  const origin = win.location.origin;
  if (origin === "null" || !/^https?:\/\//.test(origin)) return;
  if (!navigationStorage.has(origin) && navigationStorage.size >= 8) throw new Error("NAVIGATION_STORAGE_ORIGIN_LIMIT");
  const snapshot = {};
  for (const kind of ["localStorage", "sessionStorage"]) {
    const storage = win[kind];
    const entries = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      entries.push([key, storage.getItem(key)]);
    }
    snapshot[kind] = entries;
  }
  navigationStorage.set(origin, snapshot);
}
function restoreNavigationStorage(win, navigationStorage) {
  const snapshot = navigationStorage.get(win.location.origin);
  if (!snapshot) return;
  for (const kind of ["localStorage", "sessionStorage"]) {
    for (const [key, value] of snapshot[kind]) win[kind].setItem(key, value);
  }
}

module.exports = { captureNavigationStorage, restoreNavigationStorage };
