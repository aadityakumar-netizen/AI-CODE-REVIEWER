// Check quietly on startup and after each completed attempt. Only retry
// notices following a failed check are shown to the user.
export function startHealthMonitor(check, onStatus, {
  intervalMs = 30000,
  timeoutMs = 10000,
} = {}) {
  let stopped = false;
  let failed = false;
  let timer;
  let controller;
  let deadline;

  async function poll() {
    if (stopped) return;
    if (failed) onStatus('reconnecting');
    controller = new AbortController();
    deadline = setTimeout(() => controller.abort(), timeoutMs);
    try {
      await check({ signal: controller.signal });
      if (stopped) return;
      failed = false;
      onStatus('connected');
    } catch {
      if (stopped) return;
      failed = true;
      onStatus('disconnected');
    } finally {
      clearTimeout(deadline);
      if (!stopped) timer = setTimeout(poll, intervalMs);
    }
  }

  poll();

  return () => {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(deadline);
    controller?.abort();
  };
}
