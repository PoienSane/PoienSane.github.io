/** 本站自绘的统一线性几何图标；不依赖 emoji 字体。 */
const paths = {
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M19 5l-1.4 1.4M6.4 17.6 5 19',
  moon: 'M19 15.5A8 8 0 0 1 8.5 5 8 8 0 1 0 19 15.5Z',
  home: 'M14 4 6 10l8 6M6 10h13',
  board: 'M4 4h16v16H4zM12 4v16M4 12h16',
  user: 'M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 19c0-3 2.5-5 6-5s6 2 6 5',
  engine: 'M7 7h10v10H7zM10 2v5m4-5v5m-4 10v5m4-5v5M2 10h5m-5 4h5m10-4h5m-5 4h5M10 10h4v4h-4z',
  plus: 'M12 4v16M4 12h16',
  undo: 'M9 7 5 11l4 4M5 11h8a5 5 0 0 1 5 5',
  redo: 'm15 7 4 4-4 4m4-4h-8a5 5 0 0 0-5 5',
  flip: 'M7 4v15m-3-3 3 3 3-3M17 20V5m-3 3 3-3 3 3',
  hint: 'M12 3a6 6 0 0 0-4 10.5c.8.7 1 1.4 1 2.5h6c0-1.1.2-1.8 1-2.5A6 6 0 0 0 12 3Zm-3 16h6m-5 2h4',
  draw: 'M5 9h14M5 15h14',
  flag: 'M5 21V4m0 1h12l-2 4 2 4H5',
  edit: 'M4 16.5V20h3.5L19 8.5 15.5 5 4 16.5ZM13.5 7l3.5 3.5',
  copy: 'M8 8h11v12H8zM5 16H4V4h11v1',
  upload: 'M12 16V4m-4 4 4-4 4 4M5 16v4h14v-4',
  download: 'M12 4v12m-4-4 4 4 4-4M5 17v3h14v-3',
  chart: 'M4 19V5m0 14h16M7 15l4-4 3 2 5-6',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
  first: 'M5 5v14m12-14-7 7 7 7',
  prev: 'm15 5-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  last: 'M19 5v14M7 5l7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
  play: 'm8 5 11 7-11 7z',
  review: 'M4 5h12v14H4zM8 9h5M8 13h5m2 6 4-4m-1 0h3v3',
  file: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6',
} as const;
export type IconName = keyof typeof paths;
export default function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return <svg className={`geo-icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]} /></svg>;
}
