import { lazy, Suspense, useCallback, useEffect, useState } from "react"
import {
  ApiClientError,
  getAdminProfile,
  getEquipos,
  isAuthenticated,
  logoutAdmin,
  type AdminProfile,
} from "@/api"
import { CatalogSection } from "@/components/public/CatalogSection"
import { Header } from "@/components/public/Header"
import {
  Footer,
  HeroAndBenefits,
  RepairsAndContact,
} from "@/components/public/LandingSections"
import { RentalModal } from "@/components/public/RentalModal"
import { toRentalItem, type RentalItem } from "@/lib/adapters"
import { isAdminPath, navigateTo, usePathname } from "@/lib/router"
import { useTheme } from "@/lib/theme"

// Green Software (Code Splitting): el panel admin y su login solo se descargan
// cuando se accede explícitamente por la ruta oculta administrativa.
const AdminView = lazy(() => import("@/components/admin/AdminView"))
const AdminLogin = lazy(() => import("@/components/admin/AdminLogin"))

export default function App() {
  const { theme, toggleTheme } = useTheme()
  const pathname = usePathname()
  const onAdminRoute = isAdminPath(pathname)

  const [adminUser, setAdminUser] = useState<AdminProfile | null>(null)
  const [authChecking, setAuthChecking] = useState(() => isAuthenticated())
  const [rentalItem, setRentalItem] = useState<RentalItem | null>(null)
  const [products, setProducts] = useState<RentalItem[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState<string | null>(null)

  const reloadCatalog = useCallback(async (showSpinner = false) => {
    if (showSpinner) setCatalogLoading(true)
    setCatalogError(null)
    try {
      const equipos = await getEquipos()
      setProducts(equipos.map(toRentalItem))
    } catch (error: unknown) {
      setCatalogError(
        error instanceof ApiClientError
          ? error.detail
          : "No pudimos conectar con el servidor.",
      )
    } finally {
      setCatalogLoading(false)
    }
  }, [])

  const silentReloadCatalog = useCallback(
    () => reloadCatalog(false),
    [reloadCatalog],
  )

  // Redirige silenciosamente cualquier ruta desconocida (ej. /admin, /login) hacia /.
  useEffect(() => {
    if (pathname !== "/" && !onAdminRoute) {
      navigateTo("/", { replace: true })
    }
  }, [pathname, onAdminRoute])

  // Anti-indexación dinámica (RNF 002): evita que buscadores indexen la ruta oculta.
  useEffect(() => {
    const defaultTitle = "Punto Cumbre Outdoor — Arriendo y Reparación"
    if (!onAdminRoute) {
      document.title = defaultTitle
      return
    }
    document.title = "Panel Administrativo — Punto Cumbre Outdoor"
    const meta = document.createElement("meta")
    meta.name = "robots"
    meta.content = "noindex, nofollow"
    document.head.appendChild(meta)
    return () => {
      meta.remove()
      document.title = defaultTitle
    }
  }, [onAdminRoute])

  // Valida sesión JWT persistida en sessionStorage.
  useEffect(() => {
    if (!isAuthenticated()) {
      setAuthChecking(false)
      return
    }
    let cancelled = false
    getAdminProfile()
      .then((profile) => {
        if (!cancelled) setAdminUser(profile)
      })
      .catch(() => {
        if (!cancelled) {
          logoutAdmin()
          setAdminUser(null)
        }
      })
      .finally(() => {
        if (!cancelled) setAuthChecking(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Carga inicial del catálogo desde FastAPI.
  useEffect(() => {
    void reloadCatalog(true)
  }, [reloadCatalog])

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" })
  }

  const handleAdminExit = () => {
    navigateTo("/")
  }

  const handleAdminLogout = () => {
    logoutAdmin()
    setAdminUser(null)
    navigateTo("/", { replace: true })
  }

  if (onAdminRoute) {
    if (authChecking) {
      return (
        <div className="grid min-h-screen place-items-center bg-snow text-sm text-ink/55">
          Verificando sesión...
        </div>
      )
    }

    if (adminUser) {
      return (
        <Suspense
          fallback={
            <div className="grid min-h-screen place-items-center bg-snow text-sm text-ink/55">
              Cargando panel administrativo...
            </div>
          }
        >
          <AdminView
            adminUser={adminUser}
            products={products}
            theme={theme}
            onToggleTheme={toggleTheme}
            onExit={handleAdminExit}
            onLogout={handleAdminLogout}
            onReloadCatalog={silentReloadCatalog}
          />
        </Suspense>
      )
    }

    return (
      <Suspense
        fallback={
          <div className="grid min-h-screen place-items-center bg-snow text-sm text-ink/55">
            Cargando acceso administrativo...
          </div>
        }
      >
        <AdminLogin
          onExit={handleAdminExit}
          onSuccess={(profile) => setAdminUser(profile)}
        />
      </Suspense>
    )
  }

  return (
    <div className="min-h-full bg-snow text-ink">
      <Header
        theme={theme}
        onToggleTheme={toggleTheme}
        onScrollTo={scrollTo}
      />

      <main>
        <HeroAndBenefits onScrollTo={scrollTo} />
        <CatalogSection
          products={products}
          loading={catalogLoading}
          error={catalogError}
          onRetry={() => void reloadCatalog(true)}
          onSelectItem={setRentalItem}
        />
        <RepairsAndContact onScrollTo={scrollTo} />
      </main>

      <Footer />

      {rentalItem && (
        <RentalModal item={rentalItem} onClose={() => setRentalItem(null)} />
      )}
    </div>
  )
}
