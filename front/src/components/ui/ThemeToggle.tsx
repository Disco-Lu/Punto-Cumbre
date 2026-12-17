import { Icon } from "@/components/ui/Icon"
import type { Theme } from "@/lib/theme"

export function ThemeToggle({
  theme,
  onToggle,
  variant = "header",
}: {
  theme: Theme
  onToggle: () => void
  variant?: "header" | "mobile" | "sidebar"
}) {
  const isDark = theme === "dark"
  const label = isDark ? "Modo claro" : "Modo oscuro"
  const ariaLabel = isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"
  const icon = isDark ? "sun" : "moon"

  if (variant === "mobile") {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={isDark}
        aria-label={ariaLabel}
        className="flex w-full items-center gap-2 py-3 text-left text-sm text-white/85 transition-colors hover:text-accent-soft"
      >
        <Icon name={icon} className="h-4 w-4 text-accent-soft" />
        <span>{label}</span>
      </button>
    )
  }

  if (variant === "sidebar") {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={isDark}
        aria-label={ariaLabel}
        className="flex min-h-11 w-full items-center gap-3 px-4 text-sm font-semibold text-white/65 transition-colors hover:bg-white/5 hover:text-accent-soft"
      >
        <Icon name={icon} className="h-5 w-5" />
        <span>{label}</span>
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={isDark}
      aria-label={ariaLabel}
      title={ariaLabel}
      className="inline-flex h-10 items-center gap-2 border border-white/20 px-3 text-xs font-semibold uppercase tracking-wider text-white/85 transition-colors hover:border-accent-soft hover:text-accent-soft"
    >
      <Icon name={icon} className="h-4 w-4" />
      <span className="hidden xl:inline">{label}</span>
    </button>
  )
}
