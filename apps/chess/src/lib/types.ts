export type Color = "w" | "b";
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";
export interface Piece {
  type: PieceType;
  color: Color;
}

/** 以下所有分数均为【白方视角】 */
export interface Line {
  multipv: number;
  cp: number;
  mate?: number;
  pv: string[];
  wdl?: [number, number, number];
  depth: number;
}

export interface EvalRec {
  fen: string;
  depth: number;
  seldepth: number;
  nodes: number;
  nps: number;
  time: number;
  hashfull?: number;
  lines: Line[];
  hist: { d: number; best: string; cp: number; mate?: number }[];
  terminal?: string;
}

export interface Ply {
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fenAfter: string;
  color: Color;
  piece: PieceType;
  captured?: PieceType;
  by: "human" | "engine" | "imported";
  ms?: number; // 用时
  note?: string; // 引擎思考原因
}

export interface Settings {
  level: number;
  engineStyle: import("./engineStyle").EngineStyle;
  aiWhiteStyle: import("./engineStyle").EngineStyle;
  aiBlackStyle: import("./engineStyle").EngineStyle;
  aiWhiteHumanLike: boolean;
  aiBlackHumanLike: boolean;
  aiWhitePace: number;
  aiBlackPace: number;
  aiWhiteFixedMs: number;
  aiBlackFixedMs: number;
  aiWhiteLevel: number;
  aiBlackLevel: number;
  humanLike: boolean;
  pace: number; // 0 快 1 正常 2 慢
  fixedMs: number;
  analysisLevel: number; // 0 关闭 1 简洁 2 标准 3 详细 4 专家
  depthCap: number;
  reviewDepth: number;
  arrows: boolean;
  arrowCount: number;
  legal: boolean;
  sound: boolean;
  coords: boolean;
  userOnTop: boolean;
  side: "w" | "b" | "r" | "both" | "ai";
  autoQueen: boolean;
  hashMb: number;
  previewMs: number;
  moveAnimation: boolean;
}
