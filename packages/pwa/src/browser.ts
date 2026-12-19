/** Call from an explicit user action. Importing the module does not register a worker. */
export async function saveOffline(
  base: string,
  workerFile = 'service-worker.js',
): Promise<'saved' | 'waiting'> {
  const scope = new URL(base, location.origin);
  if (
    !('serviceWorker' in navigator) ||
    scope.origin !== location.origin ||
    scope.pathname !== base ||
    !location.pathname.startsWith(base) ||
    !base.endsWith('/') ||
    !/^[a-z0-9_-]+\.js$/i.test(workerFile)
  )
    throw new Error('Offline registration unavailable');
  const registration = await navigator.serviceWorker.register(base + workerFile, {
    scope: base,
    updateViaCache: 'none',
  });
  const pending = registration.installing;
  if (pending) {
    await new Promise<void>((resolve, reject) => {
      const check = () => {
        if (!['installed', 'activating', 'activated', 'redundant'].includes(pending.state)) return;
        pending.removeEventListener('statechange', check);
        if (pending.state === 'redundant') reject(new Error('Offline installation failed'));
        else resolve();
      };
      pending.addEventListener('statechange', check);
      check();
    });
  }
  if (registration.waiting && registration.active) return 'waiting';
  if (!registration.active && !registration.waiting)
    throw new Error('Offline installation unavailable');
  await navigator.serviceWorker.ready;
  return 'saved';
}
