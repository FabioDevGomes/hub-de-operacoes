// Group nearby asynchronous policy results without discarding later updates.
export function createHistoryRenderScheduler({ render, isConnected = () => true, schedule = setTimeout, delay = 40 }) {
  let pending = false;
  return () => {
    if (pending) return;
    pending = true;
    schedule(() => {
      pending = false;
      if (isConnected()) render();
    }, delay);
  };
}
