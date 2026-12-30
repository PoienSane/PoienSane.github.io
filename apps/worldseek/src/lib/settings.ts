"use client";
import { useSyncExternalStore } from "react";

export type Settings = { theme: "observatory" | "paper"; mapTheme: string; unit: "km" | "mi"; motion: boolean; sound: boolean; haptics: boolean };
const DEFAULTS: Settings = { theme: "observatory", mapTheme: "auto", unit: "km", motion: true, sound: true, haptics: true };
const KEY = "ws-settings";
let cache: Settings | null = null;
const listeners = new Set<() => void>();

function read(): Settings {
  if (!cache) {
    try {
      cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    } catch {
      cache = DEFAULTS;
    }
  }
  return cache!;
}
export function applySettings(value: Settings = read()) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = value.theme;
  document.documentElement.dataset.motion = value.motion ? "on" : "off";
}
export function saveSettings(patch: Partial<Settings>) {
  cache = { ...read(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch {}
  applySettings(cache);
  listeners.forEach((l) => l());
}
export function useSettings() {
  return useSyncExternalStore((l) => (listeners.add(l), () => { listeners.delete(l); }), read, () => DEFAULTS);
}

/** Haptic feedback is optional and never required for gameplay. */
export function haptic(pattern: number | number[] = 18) {
  if (!read().haptics) return;
  try { navigator.vibrate?.(pattern); } catch { /* unsupported devices */ }
}

let ctx: AudioContext | null = null;
/** Tiny synthesised cues, no audio assets needed. */
export function beep(freq: number, dur = 0.12, delay = 0) {
  if (!read().sound) return;
  try {
    ctx ??= new AudioContext();
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch {}
}
