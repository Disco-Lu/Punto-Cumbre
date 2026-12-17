import { useEffect, useState } from "react"

const NAVIGATE_EVENT = "punto-cumbre:navigate"

export function normalizePath(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return "/"
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`
  const collapsed = withLeading.replace(/\/{2,}/g, "/")
  if (collapsed.length > 1 && collapsed.endsWith("/")) {
    return collapsed.slice(0, -1)
  }
  return collapsed
}

export const ADMIN_PATH = normalizePath(
  import.meta.env.VITE_ADMIN_PATH || "/gestion-cumbre-9k4x",
)

export function isAdminPath(pathname: string): boolean {
  return normalizePath(pathname) === ADMIN_PATH
}

export function navigateTo(path: string, options?: { replace?: boolean }): void {
  const target = normalizePath(path)
  if (options?.replace) {
    window.history.replaceState(null, "", target)
  } else {
    window.history.pushState(null, "", target)
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT))
}

export function usePathname(): string {
  const [pathname, setPathname] = useState(() =>
    normalizePath(window.location.pathname),
  )

  useEffect(() => {
    const sync = () => setPathname(normalizePath(window.location.pathname))
    window.addEventListener("popstate", sync)
    window.addEventListener(NAVIGATE_EVENT, sync)
    return () => {
      window.removeEventListener("popstate", sync)
      window.removeEventListener(NAVIGATE_EVENT, sync)
    }
  }, [])

  return pathname
}
