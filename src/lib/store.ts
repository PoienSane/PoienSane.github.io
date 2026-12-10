"use client";
import { useSyncExternalStore } from "react";
import type { Q } from "./types";

export interface Rec { r: 0 | 1; t: number; topics: string[]; unit: string | null; lv: number; type: string; n: number; ms?: number }
export interface Store { rec: Record<string, Rec>; fav: string[]; mastered: string[]; notes: Record<string, string> }
const KEY = "physbank.v1";
const empty: Store = { rec: {}, fav: [], mastered: [], notes: {} };
let state: Store = empty;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const s = localStorage.getItem(KEY);
    if (s) state = { ...empty, ...JSON.parse(s) };
  } catch {}
}
function emit(next: Store) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  subs.forEach((f) => f());
}
export function useStore(): Store {
  return useSyncExternalStore(
    (f) => { subs.add(f); return () => subs.delete(f); },
    () => { load(); return state; },
    () => empty,
  );
}
export function record(q: Q, correct: boolean, ms?: number) {
  load();
  const prev = state.rec[q.id];
  emit({ ...state, rec: { ...state.rec, [q.id]: { r: correct ? 1 : 0, t: Date.now(), topics: q.tags.topic_tags.slice(0, 3), unit: q.unit_name, lv: q.difficulty, type: q.type, n: (prev?.n ?? 0) + 1, ms } } });
}
const flip = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
export const toggleFav = (id: string) => { load(); emit({ ...state, fav: flip(state.fav, id) }); };
export const toggleMastered = (id: string) => { load(); emit({ ...state, mastered: flip(state.mastered, id) }); };
export const setNote = (id: string, v: string) => { load(); emit({ ...state, notes: { ...state.notes, [id]: v } }); };
export const exportJSON = () => JSON.stringify(state, null, 1);
export function importJSON(text: string) { load(); emit({ ...empty, ...JSON.parse(text) }); }
export function clearAll() { load(); emit({ ...empty }); }
