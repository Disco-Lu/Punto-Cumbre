import type { ButtonHTMLAttributes, ReactNode } from "react"
import type { EstadoReserva } from "@/api"
import { STATUS_LABELS } from "@/lib/adapters"

export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "dark" | "light" | "outline"
}) {
  const variants = {
    primary:
      "border-accent bg-accent text-accent-fg hover:border-accent-dark hover:bg-accent-dark",
    dark: "border-slate bg-slate text-white hover:border-slate-light hover:bg-slate-light dark:border-ink/20",
    light: "border-white bg-white text-[#123c24] hover:bg-white/90",
    outline:
      "border-ink/20 bg-transparent text-ink hover:border-accent hover:text-accent-text",
  }

  return (
    <button
      className={`inline-flex min-h-12 items-center justify-center gap-2 border px-6 text-sm font-semibold uppercase tracking-[0.08em] transition-colors ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function SectionLabel({
  children,
  light = false,
}: {
  children: ReactNode
  light?: boolean
}) {
  return (
    <div
      className={`mb-5 flex items-center gap-3 text-xs font-bold uppercase tracking-[0.22em] ${
        light ? "text-accent-soft" : "text-accent-text"
      }`}
    >
      <span className={`h-px w-9 ${light ? "bg-accent-soft" : "bg-accent"}`} />
      {children}
    </div>
  )
}

export function StatusBadge({ status }: { status: EstadoReserva }) {
  const styles: Record<EstadoReserva, string> = {
    pendiente: "bg-accent/20 text-accent-text",
    confirmada: "bg-ink/10 text-ink",
    en_arriendo: "bg-secondary/15 text-secondary",
    devuelta: "bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300",
    cancelada: "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300",
  }

  return (
    <span
      className={`inline-flex px-3 py-1 text-[10px] font-bold uppercase tracking-wider ${styles[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  )
}
