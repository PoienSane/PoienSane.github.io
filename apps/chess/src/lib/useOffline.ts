import { useCallback, useEffect, useState } from "react";

type OfflineState = { status: "unsupported" | "preparing" | "ready" | "incomplete"; done: number; total: number };
export function useOffline() {
  const [state, setState] = useState<OfflineState>({ status: "preparing", done: 0, total: 0 });
  const [online, setOnline] = useState(navigator.onLine);
  const prepare = useCallback(() => {
    if (!('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.ready.then(reg => reg.active?.postMessage({ type: 'PREPARE_OFFLINE' })).catch(() => setState(s => ({ ...s, status: 'incomplete' })));
  }, []);
  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline); window.addEventListener('offline', updateOnline);
    if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) {
      setState({ status: 'unsupported', done: 0, total: 0 });
      return () => { window.removeEventListener('online', updateOnline); window.removeEventListener('offline', updateOnline); };
    }
    let disposed = false;
    let warmTimer: number | null = null;
    // Do not compete with initial UI and engine loading for bandwidth.
    const scheduleWarm = () => {
      if (!navigator.onLine || warmTimer !== null) return;
      warmTimer = window.setTimeout(() => { warmTimer = null; if (!disposed) void navigator.serviceWorker.ready.then(reg => (navigator.serviceWorker.controller || reg.active)?.postMessage({ type: 'PREPARE_OFFLINE' })); }, 5000);
    };
    const onMessage = (event: MessageEvent) => {
      const m = event.data;
      if (!m || !['OFFLINE_PROGRESS', 'OFFLINE_READY', 'OFFLINE_ERROR'].includes(m.type)) return;
      setState({ status: m.type === 'OFFLINE_READY' ? 'ready' : m.type === 'OFFLINE_ERROR' ? 'incomplete' : 'preparing', done: Number(m.done) || 0, total: Number(m.total) || 0 });
    };
    const onControllerChange = () => {
      navigator.serviceWorker.controller?.postMessage({ type: 'CHECK_OFFLINE' });
      scheduleWarm();
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    navigator.serviceWorker.register('/chess/sw.js', { scope: '/chess/' }).then(() => navigator.serviceWorker.ready).then(reg => {
      if (disposed) return;
      reg.active?.postMessage({ type: 'CHECK_OFFLINE' });
      scheduleWarm();
    }).catch(() => { if (!disposed) setState(s => ({ ...s, status: 'incomplete' })); });
    return () => { disposed = true; if (warmTimer !== null) window.clearTimeout(warmTimer); navigator.serviceWorker.removeEventListener('message', onMessage); navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange); window.removeEventListener('online', updateOnline); window.removeEventListener('offline', updateOnline); };
  }, []);
  return { ...state, online, prepare };
}
