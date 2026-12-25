export type Price = [final: number, initial: number, off: number, end: number];
export type Triple = [ts: number, up: number, down: number];

export interface Game {
  id: number;
  n: string;
  en?: string;
  free?: number;
  rel?: number;
  soon?: number;
  dev: string[];
  pub: string[];
  desc: string;
  tags: [number, number][];
  zh: number;
  os: number;
  deck: number;
  ctl: number;
  coop?: number;
  h_?: string;
  c_?: string;
  p_?: string;
  e_?: string;
  ic?: string;
  shots: string[];
  pr: Price | null;
  reg: Record<string, number>;
  rv?: [number, number];
  cn?: [number, number];
  col?: string;
  mo?: Triple[];
  dy?: Triple[];
  own?: number[];
  play?: [number, number];
  news?: [number, string, string][];
  ach?: number[];
  ccu?: number;
  peak?: number;
  r?: number;
  mr?: number;
  lw?: number;
  ts_?: number;
  h: [number, number][];
  ph: [number, number, number][];
}

export interface Catalog {
  v: number;
  at: number;
  start: number;
  tags: Record<string, string>;
  fx?: { at: number; r: Record<string, number> };
  games: Game[];
  site: [number, number][];
}

export interface Metrics {
  rate: number | null;
  reviews: number;
  wilson: number;
  r30: number;
  rate30: number | null;
  surge: number | null;
  chg24: number | null;
  days: number | null;
  worth: number;
  heat: number;
  quality: number;
  value: number;
  activity: number;
  life: number;
  stage: "即将推出" | "新发" | "上升" | "稳定" | "降温";
  potential: number;
  low: number | null;
  high: number | null;
  pos: number | null;
  gem: boolean;
}

export type G = Game & { m: Metrics };
