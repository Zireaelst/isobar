"use client";

import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";

/** Shared building blocks so every page speaks the same visual language. */

type Variant = "primary" | "secondary" | "yes" | "no" | "ghost" | "signal" | "alert";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-foreground text-background hover:bg-foreground/90",
  secondary: "border border-border text-foreground hover:border-muted hover:bg-card",
  yes: "bg-signal/15 text-signal-soft ring-1 ring-inset ring-signal/40 hover:bg-signal hover:text-background",
  no: "bg-alert/10 text-alert ring-1 ring-inset ring-alert/30 hover:bg-alert hover:text-background",
  ghost: "text-muted hover:text-foreground",
  signal: "bg-signal text-background hover:bg-signal/90",
  alert: "bg-alert text-background hover:bg-alert/90",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "px-3 py-1.5 text-[11px]", md: "px-4 py-2.5 text-xs", lg: "px-5 py-3.5 text-sm" };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 font-mono uppercase tracking-[0.12em] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${sizes[size]} ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Chip({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "live" | "signal" | "alert" }) {
  const tones = {
    default: "border-border text-muted",
    live: "border-alert/40 text-alert",
    signal: "border-signal/40 text-signal-soft",
    alert: "border-alert/40 text-alert",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] ${tones[tone]}`}>
      {tone === "live" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-alert" />}
      {children}
    </span>
  );
}

export function Label({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground ${className}`}>{children}</span>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse bg-border-low ${className}`} />;
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={onClose} />
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto border border-border bg-card shadow-2xl sm:mx-4">
        <div className="flex items-center justify-between border-b border-border-low px-5 py-3">
          <Label>{title}</Label>
          <button onClick={onClose} className="font-mono text-xs text-muted hover:text-foreground" aria-label="Close">
            ESC ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Stat({ label, value, unit, tone }: { label: string; value: ReactNode; unit?: string; tone?: "signal" | "alert" }) {
  const color = tone === "signal" ? "text-signal-soft" : tone === "alert" ? "text-alert" : "";
  return (
    <div className="grid gap-1.5 bg-card p-4">
      <Label>{label}</Label>
      <span className={`font-pixel text-2xl tabular-nums ${color}`}>
        {value} {unit && <small className="text-sm text-muted-foreground">{unit}</small>}
      </span>
    </div>
  );
}

export function countdown(seconds: number) {
  if (seconds <= 0) return "0:00";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}:${String(s).padStart(2, "0")}`;
}
