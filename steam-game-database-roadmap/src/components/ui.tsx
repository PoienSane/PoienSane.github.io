import { Info, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn, signed } from "../lib/util";

export function Section({
  title, extra, children, className, info, sub, dense, id,
}: {
  title?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; info?: string; sub?: ReactNode; dense?: boolean; id?: string;
}) {
  return (
    <section id={id} className={cn("card min-w-0", dense ? "p-3" : "p-3.5 sm:p-4", className)}>
      {(title || extra) && (
        <header className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-1.5", dense ? "mb-2" : "mb-2.5")}>
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-[13.5px] font-semibold tracking-tight">
              {title}
              {info && (
                <span className="group relative inline-flex">
                  <button className="text-faint transition-colors hover:text-mute" aria-label={info} type="button"><Info size={12} /></button>
                  <span className="pointer-events-none absolute left-1/2 top-5 z-30 w-56 -translate-x-1/2 rounded-lg border border-line bg-surface p-2.5 text-[11.5px] font-normal leading-[1.5] text-mute opacity-0 shadow-pop transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">{info}</span>
                </span>
              )}
            </h2>
            {sub && <p className="mt-0.5 text-[11.5px] leading-4 text-faint">{sub}</p>}
          </div>
          {extra && <div className="ml-auto flex flex-wrap items-center gap-1.5">{extra}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHead({ title, sub, children, badge }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; badge?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-[21px] font-semibold leading-tight tracking-tight">
          {title}
          {badge}
        </h1>
        {sub && <p className="mt-0.5 max-w-3xl text-[12px] leading-[1.5] text-mute">{sub}</p>}
      </div>
      {children && <div className="ml-auto flex flex-wrap items-center gap-1.5">{children}</div>}
    </div>
  );
}

export function Stat({
  label, value, sub, children, delta, onClick, tone,
}: {
  label: ReactNode; value: ReactNode; sub?: ReactNode; children?: ReactNode; delta?: number | null; onClick?: () => void; tone?: "good" | "bad";
}) {
  return (
    <div
      className={cn("card flex min-w-0 flex-col justify-center px-3 py-2.5", onClick && "lift cursor-pointer")}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => onClick && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
    >
      <div className="truncate text-[11.5px] leading-4 text-mute">{label}</div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
        <span className={cn("stat-value truncate", tone === "good" && "text-good", tone === "bad" && "text-bad")}>{value}</span>
        {delta != null && delta !== 0 && (
          <span className={cn("text-[11px]", delta > 0 ? "text-good" : "text-bad")}>{signed(delta)}</span>
        )}
      </div>
      {sub && <div className="mt-0.5 truncate text-[11px] leading-4 text-faint">{sub}</div>}
      {children && <div className="mt-1.5">{children}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ items, value, onChange }: { items: [T, ReactNode][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="no-scrollbar -mx-0.5 flex gap-0.5 overflow-x-auto border-b border-line" role="tablist">
      {items.map(([k, label]) => (
        <button
          key={k}
          role="tab"
          type="button"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={cn("relative whitespace-nowrap px-2.5 pb-2 pt-1 text-[12.5px] transition-colors", value === k ? "text-fg" : "text-mute hover:text-fg")}
        >
          {label}
          {value === k && <span className="absolute inset-x-2 -bottom-px h-[1.5px] rounded-full bg-accent" />}
        </button>
      ))}
    </div>
  );
}

export function Seg<T extends string>({ items, value, onChange, className }: { items: [T, ReactNode][]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("seg", className)} role="group">
      {items.map(([k, label]) => (
        <button key={k} type="button" className={cn("seg-btn", value === k && "on")} onClick={() => onChange(k)} aria-pressed={value === k}>{label}</button>
      ))}
    </div>
  );
}

export function Empty({ title, hint, action, icon, compact }: { title: string; hint?: ReactNode; action?: ReactNode; icon?: ReactNode; compact?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center text-center", compact ? "px-4 py-6" : "px-5 py-9")}>
      {icon && <div className="mb-2 grid h-9 w-9 place-items-center rounded-xl bg-raise text-mute">{icon}</div>}
      <p className="text-[13px] font-medium">{title}</p>
      {hint && <p className="mt-1 max-w-md text-[11.5px] leading-[1.6] text-mute">{hint}</p>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-1.5">{action}</div>}
    </div>
  );
}

export const Skeleton = ({ h = 120, className }: { h?: number; className?: string }) => (
  <div className={cn("shimmer rounded-xl", className)} style={{ height: h }} />
);

export function Delta({ v, f, suffix }: { v: number | null; f?: (n: number) => string; suffix?: string }) {
  if (v === null) return <span className="rounded-full border border-accent/40 px-1.5 text-[10px] font-medium text-accent">新</span>;
  if (!v) return <span className="text-[11px] text-faint">—</span>;
  return (
    <span className={v > 0 ? "text-good" : "text-bad"}>
      {v > 0 ? "↑" : "↓"}{f ? f(Math.abs(v)) : Math.abs(v)}{suffix}
    </span>
  );
}

export function Progress({ value, max = 100, className, tone }: { value: number; max?: number; className?: string; tone?: string }) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  return (
    <span className={cn("block h-1.5 overflow-hidden rounded-full bg-raise", className)}>
      <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: tone || "var(--accent)" }} />
    </span>
  );
}

export function Badge({ children, tone = "mute" }: { children: ReactNode; tone?: "mute" | "good" | "bad" | "accent" | "gold" }) {
  const cls = tone === "good" ? "bg-good/12 text-good" : tone === "bad" ? "bg-bad/12 text-bad" : tone === "accent" ? "bg-accent/12 text-accent" : tone === "gold" ? "bg-gold/14 text-gold" : "bg-raise text-mute";
  return <span className={cn("inline-flex h-[19px] items-center rounded-md px-1.5 text-[10.5px] font-medium leading-none", cls)}>{children}</span>;
}

/** 侧滑抽屉：Esc 关闭、锁滚动、初始聚焦关闭按钮 */
export function Drawer({ open, onClose, children, title, wide }: { open: boolean; onClose: () => void; children: ReactNode; title: ReactNode; wide?: boolean }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => closeRef.current?.focus(), 30);
    return () => {
      removeEventListener("keydown", k);
      document.body.style.overflow = prev;
      clearTimeout(t);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50">
      <div className="fade-in absolute inset-0 bg-black/35 backdrop-blur-[2px]" onClick={onClose} />
      <aside className={cn("slide-in absolute bottom-0 right-0 top-0 flex w-full flex-col border-l border-line bg-surface shadow-pop", wide ? "max-w-2xl" : "max-w-md")} role="dialog" aria-modal="true">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <div className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{title}</div>
          <button ref={closeRef} className="icon-btn" onClick={onClose} aria-label="关闭"><X size={16} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
      </aside>
    </div>
  );
}

/** 居中弹窗：用于确认、表单等 */
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-4">
      <div className="fade-in absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cn("rise relative w-full rounded-2xl border border-line bg-surface shadow-pop", wide ? "max-w-2xl" : "max-w-md")} role="dialog" aria-modal="true">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <div className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{title}</div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭"><X size={16} /></button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-1.5 border-t border-line px-4 py-2.5">{footer}</div>}
      </div>
    </div>
  );
}

/** 分批渲染，避免一次挂载过多节点 */
export function useMore(total: number, step: number, key: string) {
  const [n, setN] = useState(step);
  useEffect(() => setN(step), [key, step]);
  return { n: Math.min(n, total), more: () => setN((x) => x + step), showAll: () => setN(total), done: n >= total };
}

/** 输入框 + 确认按钮的小表单（改名、设目标价等） */
export function InlineEdit({
  value, onSave, placeholder, type = "text", label, onCancel,
}: {
  value: string; onSave: (v: string) => void; placeholder?: string; type?: string; label: string; onCancel?: () => void;
}) {
  const [v, setV] = useState(value);
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(v.trim());
      }}
    >
      <input className="input !h-7 !w-24 !text-xs" type={type} value={v} placeholder={placeholder} aria-label={label} autoFocus onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onCancel?.()} />
      <button className="btn !h-7 !px-2 !text-xs" type="submit">保存</button>
    </form>
  );
}
