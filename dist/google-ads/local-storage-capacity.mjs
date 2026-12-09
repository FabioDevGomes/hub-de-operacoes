// Chrome's localStorage limit is approximately 5 Mi characters per origin.
// This estimate does not write probe keys or claim to cover IndexedDB.
export function localStorageCapacity(storage, limit = 5 * 1024 * 1024) {
  try {
    let used = 0;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null) used += key.length + (storage.getItem(key) || '').length;
    }
    const ratio = used / limit;
    return {used, limit, level: ratio >= 0.95 ? 'critical' : ratio >= 0.8 ? 'warning' : 'normal'};
  } catch { return null; }
}
