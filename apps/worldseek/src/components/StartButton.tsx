"use client";
import { useRouter } from "@/router";
import { useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { ensureIdentity, setToken } from "@/lib/identity";

export default function StartButton({ body, className = "btn btn-primary", children }: { body: object; className?: string; children: ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        className={className}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const token = await ensureIdentity();
            const res = await apiFetch("/api/game", { method: "POST", body: JSON.stringify(body) });
            const j = await res.json();
            if (!res.ok) throw new Error(j.error);
            if (j.token) setToken(j.token);
            else if (token) setToken(token);
            router.push(`/game/${j.id}`);
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        {busy ? "正在出题…" : children}
      </button>
      {error && <span role="alert" className="block text-xs text-rose">{error}</span>}
    </>
  );
}
