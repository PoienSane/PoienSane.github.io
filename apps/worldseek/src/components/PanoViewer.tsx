"use client";
import { useEffect, useRef, useState } from "react";
import type { View } from "@/lib/modes";

const VS = `attribute vec2 p; varying vec2 v; void main(){ v=p; gl_Position=vec4(p,0.,1.); }`;
const FS = `precision highp float; varying vec2 v; uniform sampler2D t; uniform float yaw,pitch,tanf,asp,peep,reveal,black,blocks;
const float PI=3.14159265359;
void main(){
  vec3 d=normalize(vec3(v.x*tanf*asp, v.y*tanf, -1.));
  float cp=cos(pitch), sp=sin(pitch);
  d=vec3(d.x, d.y*cp - d.z*sp, d.y*sp + d.z*cp);
  float cy=cos(yaw), sy=sin(yaw);
  d=vec3(d.x*cy - d.z*sy, d.y, d.x*sy + d.z*cy);
  vec2 uv=vec2(fract(atan(d.x,-d.z)/(2.*PI)+.5), .5-asin(clamp(d.y,-1.,1.))/PI);
  vec2 q = blocks>0. ? (floor(uv*vec2(blocks*2.,blocks))+.5)/vec2(blocks*2.,blocks) : uv;
  vec3 c=texture2D(t,q).rgb;
  if(peep>=0.){ float a=abs(fract(uv.x-peep+.5)-.5); if(a>.125) c=vec3(.035,.05,.075); }
  if(reveal<12.){ float cell=floor(uv.x*6.)+6.*step(.5,uv.y); if(mod(cell*5.+3.,12.)>=reveal) c=vec3(.055,.08,.115); }
  gl_FragColor=vec4(c*(1.-black),1.);
}`;

export type PanoApi = { reset: () => void; turnPeep: () => void };
type Props = {
  src: string;
  hiSrc?: string;
  canRotate?: boolean;
  canZoom?: boolean;
  effect?: View;
  /** changes whenever a new round starts, restarting timed effects and the camera */
  roundKey: string;
  onYaw?: (deg: number) => void;
  apiRef?: React.RefObject<PanoApi | null>;
};

export default function PanoViewer({ src, hiSrc, canRotate = true, canZoom = true, effect = "full", roundKey, onYaw, apiRef }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; ok: boolean } | null>(null);
  const [noGl, setNoGl] = useState(false);
  const key = `${src}#${attempt}`;
  const status = noGl ? "error" : result?.key !== key ? "loading" : result.ok ? "ready" : "error";
  const cam = useRef({ yaw: 0, pitch: 0, fov: 85, peep: 0.5, start: 0 });
  const opts = useRef({ canRotate, canZoom, effect, onYaw });
  const tex = useRef<(img: HTMLImageElement) => void>(null);
  const dirty = useRef(true);

  useEffect(() => {
    opts.current = { canRotate, canZoom, effect, onYaw };
    dirty.current = true;
  });

  useEffect(() => {
    cam.current = { yaw: 0, pitch: 0, fov: 85, peep: 0.5, start: performance.now() };
    dirty.current = true;
    opts.current.onYaw?.(0);
  }, [roundKey]);

  useEffect(() => {
    if (apiRef)
      apiRef.current = {
        reset: () => { Object.assign(cam.current, { yaw: 0, pitch: 0, fov: 85 }); dirty.current = true; opts.current.onYaw?.(0); },
        turnPeep: () => { cam.current.peep = (cam.current.peep + 0.25) % 1; cam.current.yaw += Math.PI / 2; dirty.current = true; },
      };
  }, [apiRef]);

  useEffect(() => {
    const cv = canvas.current!;
    const gl = cv.getContext("webgl", { antialias: false, powerPreference: "high-performance" });
    if (!gl) { queueMicrotask(() => setNoGl(true)); return; }
    const sh = (type: number, s: string) => { const x = gl.createShader(type)!; gl.shaderSource(x, s); gl.compileShader(x); return x; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(["yaw", "pitch", "tanf", "asp", "peep", "reveal", "black", "blocks"].map((n) => [n, gl.getUniformLocation(prog, n)]));
    const texture = gl.createTexture();
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    let has = false;
    tex.current = (img) => {
      // WebGL1 needs power-of-two textures for horizontal wrapping
      const w = Math.min(max, img.naturalWidth > 2048 ? 4096 : 2048);
      const c = document.createElement("canvas");
      c.width = w; c.height = w / 2;
      c.getContext("2d")!.drawImage(img, 0, 0, w, w / 2);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      has = true; dirty.current = true;
    };
    let raf = 0, lastFx = "";
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = cam.current, o = opts.current;
      const s = (performance.now() - c.start) / 1000;
      const reveal = o.effect === "reveal" ? Math.min(12, 2 + Math.floor(s / 4)) : 12;
      const black = o.effect === "flash" && s > 5 ? 1 : 0;
      const blocks = o.effect === "blur" && s < 45 ? Math.round(24 * 2 ** (s / 8)) : 0;
      const fx = `${reveal}|${black}|${blocks}`;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; dirty.current = true; }
      if (!has || (!dirty.current && fx === lastFx)) return;
      dirty.current = false; lastFx = fx;
      gl.viewport(0, 0, W, H);
      gl.uniform1f(u.yaw, c.yaw);
      gl.uniform1f(u.pitch, c.pitch);
      gl.uniform1f(u.asp, W / H);
      // keep a sensible horizontal field of view on portrait screens
      gl.uniform1f(u.tanf, Math.tan((c.fov * Math.PI) / 360) * (W < H ? 1 : 0.8));
      gl.uniform1f(u.peep, o.effect === "peep" ? c.peep : -1);
      gl.uniform1f(u.reveal, reveal);
      gl.uniform1f(u.black, black);
      gl.uniform1f(u.blocks, blocks);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(draw);

    const rotate = (dx: number, dy: number) => {
      if (!opts.current.canRotate) return;
      const c = cam.current;
      const k = ((c.fov * Math.PI) / 180 / cv.clientHeight) * 0.9;
      c.yaw -= dx * k;
      c.pitch = Math.max(-1.45, Math.min(1.45, c.pitch + dy * k));
      dirty.current = true;
      opts.current.onYaw?.(((((c.yaw * 180) / Math.PI) % 360) + 360) % 360);
    };
    const zoom = (f: number) => {
      if (!opts.current.canZoom) return;
      cam.current.fov = Math.max(18, Math.min(105, cam.current.fov * f));
      dirty.current = true;
    };
    const pts = new Map<number, { x: number; y: number }>();
    const down = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
    const mv = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const before = Math.hypot(a.x - b.x, a.y - b.y);
        p.x = e.clientX; p.y = e.clientY;
        zoom(before / (Math.hypot(a.x - b.x, a.y - b.y) || before));
      } else {
        rotate(e.clientX - p.x, e.clientY - p.y);
        p.x = e.clientX; p.y = e.clientY;
      }
    };
    const up = (e: PointerEvent) => pts.delete(e.pointerId);
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input,select,textarea,.maplibregl-map")) return;
      const d = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
      if (d) { e.preventDefault(); rotate(d[0], d[1]); }
      if (e.key === "+" || e.key === "=") zoom(0.9);
      if (e.key === "-") zoom(1.1);
    };
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", mv);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", mv);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointercancel", up);
      cv.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
    };
  }, []);

  // progressive load: light image first, then the sharp one
  useEffect(() => {
    let alive = true;
    const load = (url: string, first: boolean) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        if (!alive) return;
        try {
          tex.current?.(img);
          setResult({ key: `${src}#${attempt}`, ok: true });
          if (first) {
            cam.current.start = performance.now();
            if (hiSrc) load(hiSrc, false);
          }
        } catch {
          if (alive && first) setResult({ key: `${src}#${attempt}`, ok: false });
        }
      };
      img.onerror = () => { if (alive && first) setResult({ key: `${src}#${attempt}`, ok: false }); };
      img.src = url;
    };
    const retryUrl = `${src}${src.includes("?") ? "&" : "?"}retry=${attempt}`;
    load(attempt ? retryUrl : src, true);
    return () => { alive = false; };
  }, [src, hiSrc, attempt]);

  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      <canvas ref={canvas} aria-label="360度全景，拖动或使用方向键观察" className={`h-full w-full touch-none ${canRotate ? "cursor-grab active:cursor-grabbing" : "cursor-default"}`} />
      {status === "loading" && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/55">
          <div className="text-center text-sm text-white/80">
            <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-white" />
            正在展开全景…
          </div>
        </div>
      )}
      {status === "error" && (
        <div className="absolute inset-0 grid place-items-center bg-black/80 text-center text-white">
          <div>
            <p className="mb-3">全景加载失败（图片源可能暂时繁忙）</p>
            <button className="btn btn-primary" onClick={() => setAttempt((a) => a + 1)}>重新加载</button>
          </div>
        </div>
      )}
    </div>
  );
}
