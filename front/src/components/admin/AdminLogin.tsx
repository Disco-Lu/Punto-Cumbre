import { FormEvent, useState } from "react"
import {
  ApiClientError,
  getAdminProfile,
  loginAdmin,
  logoutAdmin,
  type AdminProfile,
} from "@/api"
import { Icon } from "@/components/ui/Icon"
import { Button } from "@/components/ui/primitives"

export default function AdminLogin({
  onExit,
  onSuccess,
}: {
  onExit: () => void
  onSuccess: (profile: AdminProfile) => void
}) {
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const submitLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading) return

    const formData = new FormData(event.currentTarget)
    const username = String(formData.get("username")).trim()
    const password = String(formData.get("password"))

    if (!username || !password) {
      setError("Ingresa tu usuario y contraseña.")
      return
    }

    setError("")
    setLoading(true)
    try {
      await loginAdmin({ username, password })
      const profile = await getAdminProfile()
      onSuccess(profile)
    } catch (err: unknown) {
      logoutAdmin()
      setError(
        err instanceof ApiClientError
          ? err.detail
          : "No pudimos conectar con el servidor de autenticación.",
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-snow p-4 text-ink">
      <div className="my-8 w-full max-w-md border border-ink/10 bg-card text-ink shadow-2xl">
        <div className="relative bg-slate px-7 py-8 text-white">
          <span className="grid h-12 w-12 place-items-center border border-accent-soft/60 text-accent-soft">
            <Icon name="lock" className="h-6 w-6" />
          </span>
          <div className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-accent-soft">
            Acceso restringido
          </div>
          <h2 className="mt-2 font-display text-4xl font-bold uppercase leading-none">
            Panel administrativo
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-white/55">
            Ingresa tus credenciales para gestionar arriendos e inventario.
          </p>
        </div>

        <form onSubmit={submitLogin} className="space-y-5 p-7">
          <label className="block text-xs font-bold uppercase tracking-wider text-ink/55">
            Usuario
            <input
              required
              autoFocus
              name="username"
              type="text"
              autoComplete="username"
              placeholder="admin"
              disabled={loading}
              onChange={() => setError("")}
              className="mt-2 h-12 w-full border border-ink/15 bg-snow px-3 text-sm font-normal normal-case tracking-normal text-ink outline-none placeholder:text-ink/35 focus:border-accent disabled:opacity-60"
            />
          </label>
          <label className="block text-xs font-bold uppercase tracking-wider text-ink/55">
            Contraseña
            <input
              required
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Ingresa tu contraseña"
              disabled={loading}
              onChange={() => setError("")}
              className="mt-2 h-12 w-full border border-ink/15 bg-snow px-3 text-sm font-normal normal-case tracking-normal text-ink outline-none placeholder:text-ink/35 focus:border-accent disabled:opacity-60"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="border-l-2 border-accent bg-accent/12 px-4 py-3 text-sm text-accent-text"
            >
              {error}
            </div>
          )}

          <Button
            type="submit"
            disabled={loading}
            className="w-full disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Verificando credenciales..." : "Ingresar al panel"}{" "}
            <Icon name="arrow" />
          </Button>
          <button
            type="button"
            onClick={onExit}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 py-2 text-xs font-bold uppercase tracking-wider text-ink/50 transition-colors hover:text-accent-text disabled:opacity-40"
          >
            <Icon name="arrow" className="h-4 w-4 rotate-180" /> Volver al sitio
            público
          </button>
          <p className="text-center text-[11px] leading-relaxed text-ink/40">
            Acceso exclusivo para el equipo de Punto Cumbre Outdoor.
          </p>
        </form>
      </div>
    </div>
  )
}
