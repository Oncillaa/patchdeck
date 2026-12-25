const scope = new URL('../', import.meta.url);
const script = new URL('sw.js', scope).href;
const cachePrefix = 'patchdeck-shell:' + scope.pathname + ':';

export function available() {
  return globalThis.isSecureContext && 'serviceWorker' in navigator && 'caches' in globalThis;
}

async function ownRegistration() {
  if (!available()) return null;
  const reg = await navigator.serviceWorker.getRegistration(scope.href);
  if (!reg || reg.scope !== scope.href) return null;
  const worker = reg.active || reg.waiting || reg.installing;
  // Never claim or unregister another application at the same path.
  return worker && worker.scriptURL === script ? reg : null;
}

export async function enabled() {
  const reg = await ownRegistration();
  return Boolean(reg?.active?.state === 'activated');
}

async function waitForActivation(reg) {
  const worker = reg.installing || reg.waiting || reg.active;
  if (!worker) throw new Error('Offline installation failed.');
  if (worker.state === 'activated') return;
  await new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timer);
      worker.removeEventListener('statechange', changed);
      if (error) reject(new Error('Offline installation failed.')); else resolve();
    };
    const changed = () => {
      if (worker.state === 'activated') finish(false);
      if (worker.state === 'redundant') finish(true);
    };
    const timer = setTimeout(() => finish(true), 30000);
    worker.addEventListener('statechange', changed);
    changed();
  });
}

export async function enable() {
  if (!available()) throw new Error('Offline access needs HTTPS or localhost.');
  // A broader parent-scope registration is fine. An unrelated exact scope is not.
  const existing = await navigator.serviceWorker.getRegistration(scope.href);
  if (existing?.scope === scope.href && !(await ownRegistration())) {
    throw new Error('Another app already owns this offline scope.');
  }
  const reg = await navigator.serviceWorker.register(script, {scope: scope.href, updateViaCache: 'none'});
  await waitForActivation(reg);
}

export async function disable() {
  const reg = await ownRegistration();
  if (reg) await reg.unregister();
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith(cachePrefix)).map(name => caches.delete(name)));
}
