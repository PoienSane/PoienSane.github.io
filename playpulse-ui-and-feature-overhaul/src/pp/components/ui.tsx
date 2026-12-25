"use client";
import { Info, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn, signed } from "../lib/util";

export function Section({ title, extra, children, className, info, sub }: { title?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; info?: string; sub?: ReactNode }) {
  return (
    <section className={cn("card min-w-0 p-5 sm:p-6", className)}>
      {(title || extra) && (
        <header className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-[15px] font-medium">
              {title}
              {info && (
                <span className="group relative inline-flex">
                  <button className="text-faint hover:text-mute" aria-label={info}><Info size={13} /></button>
                  <span className="pointer-events-none absolute left-1/2 top-6 z-30 w-60 -translate-x-1/2 rounded-xl border border-line bg-surface p-3 text-xs font-normal leading-5 text-mute opacity-0 shadow-pop transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">{info}</span>
                </span>
              )}
            </h2>
            {sub && <p className="mt-0.5 text-xs text-faint">{sub}</p>}
          </div>
          {extra && <div className="ml-auto flex flex-wrap items-center gap-2">{extra}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-3 pt-1">
      <div className="min-w-0">
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight">{title}</h1>
        {sub && <p className="mt-1.5 max-w-2xl text-[13px] leading-5 text-mute">{sub}</p>}
      </div>
      {children && <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, children, delta, onClick }: { label: ReactNode; value: ReactNode; sub?: ReactNode; children?: ReactNode; delta?: number | null; onClick?: () => void }) {
  return (
    <div className={cn("card flex min-w-0 flex-col p-4 sm:p-5", onClick && "lift cursor-pointer")} onClick={onClick} role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} onKeyDown={(e) => onClick && e.key === "Enter" && onClick()}>
      <div className="truncate text-xs text-mute">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-2">
        <span className="truncate text-2xl font-semibold tracking-tight">{value}</span>
        {delta != null && delta !== 0 && <span className={cn("text-xs", delta > 0 ? "text-good" : "text-bad")}>{signed(delta)}</span>}
      </div>
      {sub && <div className="mt-1 truncate text-xs text-faint">{sub}</div>}
      {children && <div className="mt-2">{children}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ items, value, onChange }: { items: [T, ReactNode][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line" role="tablist">
      {items.map(([k, label]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={cn("relative whitespace-nowrap px-3 pb-2.5 pt-1 text-[13px] transition-colors", value === k ? "text-fg" : "text-mute hover:text-fg")}>
          {label}
          {value === k && <span className="absolute inset-x-3 -bottom-px h-[1.5px] rounded-full bg-accent" />}
        </button>
      ))}
    </div>
  );
}

export function Seg<T extends string>({ items, value, onChange }: { items: [T, ReactNode][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {items.map(([k, label]) => (
        <button key={k} className={cn("seg-btn", value === k && "on")} onClick={() => onChange(k)} aria-pressed={value === k}>{label}</button>
      ))}
    </div>
  );
}

export function Empty({ title, hint, action, icon }: { title: string; hint?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {icon && <div className="mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-raise text-mute">{icon}</div>}
      <p className="font-medium">{title}</p>
      {hint && <p className="mt-1 max-w-md text-xs leading-5 text-mute">{hint}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export const Skeleton = ({ h = 120, className }: { h?: number; className?: string }) => <div className={cn("shimmer rounded-2xl", className)} style={{ height: h }} />;

export function Delta({ v, f }: { v: number | null; f?: (n: number) => string }) {
  if (v === null) return <span className="text-[11px] text-accent">新</span>;
  if (!v) return <span className="text-faint">—</span>;
  return <span className={v > 0 ? "text-good" : "text-bad"}>{f ? signed(v, f) : `${v > 0 ? "↑" : "↓"}${Math.abs(v)}`}</span>;
}

export function Drawer({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => {
      removeEventListener("keydown", k);
      document.body.style.overflow = "";
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50">
      <div className="fade-in absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="slide-in absolute bottom-0 right-0 top-0 flex w-full max-w-md flex-col border-l border-line bg-surface shadow-pop" role="dialog" aria-modal>
        <div className="flex items-center gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0 flex-1 truncate font-medium">{title}</div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭" autoFocus><X size={17} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </aside>
    </div>
  );
}

/** 分批渲染，避免一次挂载过多节点 */
export function useMore(total: number, step: number, key: string) {
  const [n, setN] = useState(step);
  useEffect(() => setN(step), [key]);
  return { n: Math.min(n, total), more: () => setN((x) => x + step), done: n >= total };
}
