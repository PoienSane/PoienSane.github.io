/** 原创简约 Staunton 风格矢量棋子。主棋盘、预览与编辑器共享同一套图形。 */
const shapes: Record<string, string> = {
  p: `<circle cx="32" cy="19" r="6.2"/><path d="M25 27c1.8 1.5 3.7 2.1 7 2.1s5.2-.6 7-2.1l-2.1 5.7c.6 5 3.1 8.8 5.7 11.1H21.4c2.6-2.3 5.1-6.1 5.7-11.1z"/><path d="M27 30c2.5.8 7.5.8 10 0M27 39c3 1 7 1 10 0M29 15c1-.9 2-1.2 3-1.2M28 34c1.5.5 2.5.6 4 .6" class="detail"/>`,
  r: `<path d="M20 13h5v5h4v-5h6v5h4v-5h5v9l-3 3-1.4 16H24.4L23 25l-3-3z"/><path d="M23 24h18M25 38h14M26 28h12M27 32h10M27 35h10" class="detail"/>`,
  n: `<path d="M19 43c1-6 4-8.9 8-12l-2.6-4.8-4.6 1.7c-2.9 1-5-1.3-3.8-3.8l4.4-7.6 5.4-2.5 1.7-5.2 4 4.3c9.4.2 15.2 5.7 15.4 15.1l.1 14.8z"/><path d="M28 15.4c7.6 2.2 11.1 7.2 11 14.4M23 19.5h.1M21 24l2-.8M26 17l2-1M30 19c2 .4 4 1.5 5 3M29 34c3.2-1.5 6.1-1.9 9-1.8" class="detail"/>`,
  b: `<path d="M32 11c-5.9 4.1-9.1 8.4-9.1 13 0 3.1 1.6 5.5 4 6.8l-2 3.1c.1 4.3-1.9 7.8-4.3 10.1h22.8c-2.4-2.3-4.4-5.8-4.3-10.1l-2-3.1c2.4-1.3 4-3.7 4-6.8 0-4.6-3.2-8.9-9.1-13z"/><circle cx="32" cy="10" r="2.3"/><path d="M33 19l-5 7M26 32h12M27 36h10M30 16l1-1" class="detail"/>`,
  q: `<path d="M19 22l6 7 2-11 5 10 5-10 2 11 6-7-2.5 15.5-2 6.5h-17l-2-6.5z"/><circle cx="18.5" cy="19" r="2.7"/><circle cx="27" cy="15" r="2.7"/><circle cx="37" cy="15" r="2.7"/><circle cx="45.5" cy="19" r="2.7"/><path d="M22 37c6.3 1.7 13.7 1.7 20 0M24 40c5 1 11 1 16 0M29 32c2 1 4 1 6 0" class="detail"/>`,
  k: `<path d="M32 15v-8m-4 4h8" class="crown"/><path d="M32 28c-3-7-7.9-9.7-12-7.5-5.9 3.3-3 10.9 4.5 14L23 44h18l-1.5-9.5c7.5-3.1 10.4-10.7 4.5-14-4.1-2.2-9 .5-12 7.5z"/><path d="M24 35c5-1.6 11-1.6 16 0M25 39c4.5-1.2 9.5-1.2 14 0M31 29h2" class="detail"/>`,
};
function svg(type: string, white: boolean): string {
  const light = white ? "#fffdf4" : "#697989";
  const dark = white ? "#d3d9d8" : "#263849";
  const edge = white ? "#82919a" : "#34485a";
  const detail = white ? "#9aa8aa" : "#a9bac4";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="6 2 52 56"><defs><linearGradient id="body" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs><ellipse cx="32" cy="53" rx="19" ry="3" fill="#182633" opacity=".19"/><g fill="url(#body)" stroke="${edge}" stroke-width="1.48" stroke-linejoin="round" stroke-linecap="round">${shapes[type]}<path d="M21 43h22l2.8 4.2H18.2z"/><path d="M18.2 47.2h27.6v3.5H18.2z"/><path d="M20 47.4h24" fill="none" stroke="${detail}" stroke-width="1" opacity=".7"/></g><style>.detail{fill:none;stroke:${detail};stroke-width:1.12;stroke-linecap:round}.crown{fill:none;stroke:${edge};stroke-width:2.0;stroke-linecap:round}</style></svg>`;
}
export const PIECE_IMG: Record<string, string> = Object.fromEntries(
  ["w", "b"].flatMap(color => Object.keys(shapes).map(type => [color + type, `data:image/svg+xml,${encodeURIComponent(svg(type, color === "w"))}`]))
);
