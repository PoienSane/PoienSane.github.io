import { useMemo, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

const sub = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const read = () => (window.location.hash.startsWith("#/") ? window.location.hash.slice(1) : "/");

export function useRoute() {
  const raw = useSyncExternalStore(sub, read);
  return useMemo(() => {
    const [path, qs = ""] = raw.split("?");
    return { raw, path, parts: path.split("/").filter(Boolean), query: new URLSearchParams(qs) };
  }, [raw]);
}

const scrolls = new Map<string, number>();
export const savedScroll = (k: string) => scrolls.get(k) ?? 0;

export function navigate(to: string, from?: HTMLElement | null) {
  scrolls.set(read(), window.scrollY);
  const go = () => {
    window.location.hash = to;
  };
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void> | void) => { finished: Promise<void> } };
  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return go();
  if (from) from.style.viewTransitionName = "cover";
  const t = doc.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        if (from) from.style.viewTransitionName = "";
        window.addEventListener("hashchange", () => setTimeout(() => { flushSync(() => {}); resolve(); }, 0), { once: true });
        if (read() === to) resolve();
        go();
      }),
  );
  t.finished.catch(() => {});
}

export function setQuery(path: string, q: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  const s = p.toString();
  history.replaceState(null, "", location.pathname + location.search + "#" + path + (s ? "?" + s : ""));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
