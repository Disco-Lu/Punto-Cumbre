import { useState } from "react"
import type { EstadoReserva, MetricasDashboard } from "@/api"
import { Icon, type IconName } from "@/components/ui/Icon"
import { currency, STATUS_LABELS } from "@/lib/adapters"

const ESTADO_CHART_META: Record<
  EstadoReserva,
  { color: string; dotClass: string }
> = {
  pendiente: { color: "var(--accent)", dotClass: "bg-accent" },
  confirmada: { color: "var(--accent-soft)", dotClass: "bg-accent-soft" },
  en_arriendo: { color: "#0284c7", dotClass: "bg-sky-600" },
  devuelta: { color: "#16a34a", dotClass: "bg-green-600" },
  cancelada: { color: "#dc2626", dotClass: "bg-red-600" },
}

const ESTADO_ORDER: EstadoReserva[] = [
  "pendiente",
  "confirmada",
  "en_arriendo",
  "devuelta",
  "cancelada",
]

type GranularidadPeriodo = "mes" | "semana" | "dia"

const PERIODO_OPTIONS: ReadonlyArray<{
  key: GranularidadPeriodo
  label: string
}> = [
  { key: "mes", label: "Mes" },
  { key: "semana", label: "Semanas" },
  { key: "dia", label: "Días" },
]

function PeriodoToggle({
  value,
  onChange,
  ariaLabel,
}: {
  value: GranularidadPeriodo
  onChange: (next: GranularidadPeriodo) => void
  ariaLabel: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-1"
    >
      {PERIODO_OPTIONS.map((option) => {
        const isActive = value === option.key
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option.key)}
            className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
              isActive
                ? "bg-accent text-accent-fg"
                : "border border-ink/15 bg-snow text-ink/65 hover:border-accent hover:text-ink"
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

function DeltaBadge({
  pct,
  suffix = "vs mes ant.",
  fallback = "Sin base",
}: {
  pct: number | null
  suffix?: string
  fallback?: string
}) {
  if (pct === null) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-ink/8 text-ink/55">
        {fallback}
      </span>
    )
  }
  const positive = pct > 0
  const neutral = pct === 0
  const tone = neutral
    ? "bg-ink/8 text-ink/60"
    : positive
      ? "bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300"
      : "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"

  const prefix = positive ? "+" : ""
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${tone}`}
    >
      {prefix}
      {pct}% {suffix}
    </span>
  )
}

export function DashboardPanel({
  metrics,
  onGoToIngresos,
  onGoToSolicitudes,
  onGoToInventario,
}: {
  metrics: MetricasDashboard
  onGoToIngresos: () => void
  onGoToSolicitudes: () => void
  onGoToInventario: () => void
}) {
  const serie = metrics.serie_mensual ?? []
  const mesActual = metrics.resumen_mes_actual
  const topEquipos = metrics.top_equipos ?? []
  const uso = metrics.uso_inventario
  const porEstado = metrics.resumen_reservas.por_estado

  const [solicitudesPeriodo, setSolicitudesPeriodo] =
    useState<GranularidadPeriodo>("mes")
  const [ingresosPeriodo, setIngresosPeriodo] =
    useState<GranularidadPeriodo>("mes")
  const [hoveredReqIdx, setHoveredReqIdx] = useState<number | null>(null)
  const [hoveredRevIdx, setHoveredRevIdx] = useState<number | null>(null)

  const normalizarSerieMensual = () =>
    serie.map((p) => ({
      clave: p.mes,
      etiqueta: p.etiqueta,
      rango: p.mes,
      solicitudes: p.solicitudes,
      canceladas: p.canceladas,
      ingresos_pagados: p.ingresos_pagados,
      ingresos_proyectados: p.ingresos_proyectados,
    }))

  const obtenerSeriePorPeriodo = (periodo: GranularidadPeriodo) =>
    periodo === "mes"
      ? normalizarSerieMensual()
      : periodo === "semana"
        ? (metrics.serie_semanal ?? [])
        : (metrics.serie_diaria ?? [])

  const solicitudesSeries = obtenerSeriePorPeriodo(solicitudesPeriodo)
  const ingresosSeries = obtenerSeriePorPeriodo(ingresosPeriodo)

  const solicitudesSubtitulo =
    solicitudesPeriodo === "mes"
      ? "Últimos 6 meses"
      : solicitudesPeriodo === "semana"
        ? "Últimas 6 semanas"
        : "Últimos 7 días"

  const solicitudesTitulo =
    solicitudesPeriodo === "mes"
      ? "Solicitudes por mes"
      : solicitudesPeriodo === "semana"
        ? "Solicitudes por semana"
        : "Solicitudes por día"

  const solicitudesVariacion =
    solicitudesPeriodo === "mes"
      ? mesActual.variacion_solicitudes_pct
      : solicitudesPeriodo === "semana"
        ? metrics.variacion_semanal_pct
        : metrics.variacion_diaria_pct

  const solicitudesSuffix =
    solicitudesPeriodo === "mes"
      ? "vs mes ant."
      : solicitudesPeriodo === "semana"
        ? "vs sem. ant."
        : "vs día ant."

  const ingresosSubtitulo =
    ingresosPeriodo === "mes"
      ? "Últimos 6 meses"
      : ingresosPeriodo === "semana"
        ? "Últimas 6 semanas"
        : "Últimos 7 días"

  const ingresosTitulo =
    ingresosPeriodo === "mes"
      ? "Ingresos mensuales"
      : ingresosPeriodo === "semana"
        ? "Ingresos semanales"
        : "Ingresos diarios"

  const solicitudesGridCols =
    solicitudesSeries.length === 7 ? "grid-cols-7" : "grid-cols-6"
  const ingresosGridCols =
    ingresosSeries.length === 7 ? "grid-cols-7" : "grid-cols-6"

  const maxReqIdx = Math.max(0, solicitudesSeries.length - 1)
  const activeReqIdx = Math.min(hoveredReqIdx ?? maxReqIdx, maxReqIdx)
  const maxRevIdx = Math.max(0, ingresosSeries.length - 1)
  const activeRevIdx = Math.min(hoveredRevIdx ?? maxRevIdx, maxRevIdx)
  const activeReqPoint = solicitudesSeries[activeReqIdx]
  const activeRevPoint = ingresosSeries[activeRevIdx]

  const maxSolicitudes = Math.max(
    1,
    ...solicitudesSeries.map((p) => p.solicitudes),
  )
  const maxIngreso = Math.max(
    1,
    ...ingresosSeries.map((p) =>
      Math.max(p.ingresos_pagados, p.ingresos_proyectados),
    ),
  )

  const reservasActivas =
    (porEstado.pendiente ?? 0) +
    (porEstado.confirmada ?? 0) +
    (porEstado.en_arriendo ?? 0)

  const totalEstados = metrics.resumen_reservas.total
  const radius = 64
  const circumference = 2 * Math.PI * radius

  let accumulatedFraction = 0
  const donutSegments =
    totalEstados > 0
      ? ESTADO_ORDER.map((estado) => {
          const count = porEstado[estado] ?? 0
          const fraction = count / totalEstados
          const length = fraction * circumference
          const offset = -accumulatedFraction * circumference
          accumulatedFraction += fraction
          return {
            estado,
            count,
            pct: Math.round(fraction * 100),
            length,
            offset,
          }
        }).filter((seg) => seg.count > 0)
      : []

  const maxEquipoDemanda = Math.max(
    1,
    ...topEquipos.map((item) => item.veces_arrendado),
  )

  const kpis: Array<{
    label: string
    value: string
    sub: string
    icon: IconName
    badge?: number | null
    badgeFallback?: string
  }> = [
    {
      label: `Solicitudes (${mesActual.mes_etiqueta})`,
      value: String(mesActual.solicitudes),
      sub: `${mesActual.solicitudes_mes_anterior} el mes anterior`,
      icon: "calendar",
      badge: mesActual.variacion_solicitudes_pct,
      badgeFallback: mesActual.solicitudes > 0 ? "Nuevo" : "0 prev.",
    },
    {
      label:
        mesActual.base_ingresos === "pagados"
          ? `Ingreso mensual (${mesActual.mes_etiqueta})`
          : `Ingreso proyectado (${mesActual.mes_etiqueta})`,
      value: currency.format(mesActual.ingresos_actual),
      sub:
        mesActual.base_ingresos === "pagados"
          ? `Proyectado: ${currency.format(mesActual.ingresos_proyectados)}`
          : `Pagado: ${currency.format(mesActual.ingresos_pagados)}`,
      icon: "cart",
      badge: mesActual.variacion_ingresos_pct,
      badgeFallback: mesActual.ingresos_actual > 0 ? "Nuevo" : "Sin base",
    },
    {
      label: "Uso del inventario",
      value: `${uso.tasa_uso_pct}%`,
      sub: `${uso.unidades_comprometidas} de ${uso.stock_total} uds. comprometidas`,
      icon: "package",
    },
    {
      label: "Reservas activas",
      value: String(reservasActivas),
      sub: `${metrics.clientes.total_registrados} clientes registrados`,
      icon: "check",
    },
  ]

  return (
    <div className="mt-8 space-y-6">
      {/* Franja ejecutiva: 4 KPIs del mes actual */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <article key={kpi.label} className="border border-ink/10 bg-card p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-accent-text">
                <Icon name={kpi.icon} className="h-5 w-5" />
              </span>
              {kpi.badge !== undefined ? (
                <DeltaBadge
                  pct={kpi.badge}
                  fallback={kpi.badgeFallback}
                />
              ) : (
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">
                  En vivo
                </span>
              )}
            </div>
            <div className="mt-5 font-display text-4xl font-bold uppercase leading-none">
              {kpi.value}
            </div>
            <div className="mt-2 text-xs font-bold uppercase tracking-wider text-ink/70">
              {kpi.label}
            </div>
            <div className="mt-1 text-xs text-ink/45">{kpi.sub}</div>
          </article>
        ))}
      </div>

      {/* Grilla 2x2 de gráficos analíticos (Últimos 6 meses) */}
      <div className="grid gap-6 xl:grid-cols-2">
        {/* 1. Solicitudes por periodo (Mes / Semanas / Días) */}
        <section className="border border-ink/10 bg-card p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent-text">
                {solicitudesSubtitulo}
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold uppercase">
                {solicitudesTitulo}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <PeriodoToggle
                value={solicitudesPeriodo}
                ariaLabel="Agrupar solicitudes por periodo"
                onChange={(next) => {
                  setSolicitudesPeriodo(next)
                  setHoveredReqIdx(null)
                }}
              />
              <DeltaBadge
                pct={solicitudesVariacion}
                suffix={solicitudesSuffix}
                fallback="Sin base"
              />
            </div>
          </div>

          {activeReqPoint && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border border-ink/10 bg-snow px-3.5 py-2 text-xs">
              <span className="font-bold uppercase tracking-wider text-ink/75">
                {solicitudesPeriodo === "mes"
                  ? `${activeReqPoint.etiqueta} (${activeReqPoint.rango})`
                  : activeReqPoint.rango}
              </span>
              <span className="text-ink/70">
                <strong className="text-ink">{activeReqPoint.solicitudes}</strong>{" "}
                solicitudes
                {activeReqPoint.canceladas > 0
                  ? ` · ${activeReqPoint.canceladas} cancelada(s)`
                  : ""}
              </span>
            </div>
          )}

          <div
            className={`mt-6 grid h-48 ${solicitudesGridCols} items-end gap-2 sm:gap-3 border-b border-ink/12 pb-3 pt-4`}
            onMouseLeave={() => setHoveredReqIdx(null)}
          >
            {solicitudesSeries.map((punto, idx) => {
              const heightPct =
                punto.solicitudes > 0
                  ? Math.max(8, Math.round((punto.solicitudes / maxSolicitudes) * 100))
                  : 4
              const isSelected = idx === activeReqIdx
              return (
                <button
                  key={punto.clave}
                  type="button"
                  onMouseEnter={() => setHoveredReqIdx(idx)}
                  onFocus={() => setHoveredReqIdx(idx)}
                  className="group flex h-full flex-col items-center justify-end gap-2 focus:outline-none"
                  aria-label={`${punto.rango}: ${punto.solicitudes} solicitudes`}
                >
                  <span
                    className={`text-xs font-bold ${
                      isSelected ? "text-accent-text" : "text-ink/55"
                    }`}
                  >
                    {punto.solicitudes}
                  </span>
                  <div className="flex h-32 w-full max-w-[44px] items-end">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full transition-all duration-200 ${
                        punto.solicitudes === 0
                          ? "bg-ink/10"
                          : isSelected
                            ? "bg-accent"
                            : "bg-accent/65 group-hover:bg-accent"
                      }`}
                    />
                  </div>
                </button>
              )
            })}
          </div>
          <div
            className={`mt-2 grid ${solicitudesGridCols} gap-2 sm:gap-3 text-center text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-ink/50`}
          >
            {solicitudesSeries.map((punto, idx) => (
              <span
                key={punto.clave}
                className={idx === activeReqIdx ? "text-accent-text" : ""}
              >
                {punto.etiqueta}
              </span>
            ))}
          </div>
        </section>

        {/* 2. Ingresos por periodo (Mes / Semanas / Días) */}
        <section className="border border-ink/10 bg-card p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent-text">
                {ingresosSubtitulo}
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold uppercase">
                {ingresosTitulo}
              </h2>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <PeriodoToggle
                value={ingresosPeriodo}
                ariaLabel="Agrupar ingresos por periodo"
                onChange={(next) => {
                  setIngresosPeriodo(next)
                  setHoveredRevIdx(null)
                }}
              />
              <div className="flex items-center gap-3 text-[11px] font-semibold text-ink/60">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 bg-accent" />
                  Pagados
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 border border-accent bg-accent/25" />
                  Proyectados
                </span>
                <button
                  type="button"
                  onClick={onGoToIngresos}
                  className="text-xs font-bold uppercase tracking-wider text-accent-text hover:underline"
                >
                  Ver detalle →
                </button>
              </div>
            </div>
          </div>

          {activeRevPoint && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border border-ink/10 bg-snow px-3.5 py-2 text-xs">
              <span className="font-bold uppercase tracking-wider text-ink/75">
                {ingresosPeriodo === "mes"
                  ? `${activeRevPoint.etiqueta} (${activeRevPoint.rango})`
                  : activeRevPoint.rango}
              </span>
              <span className="text-ink/70">
                Pagado:{" "}
                <strong className="text-ink">
                  {currency.format(activeRevPoint.ingresos_pagados)}
                </strong>{" "}
                · Proy.:{" "}
                <strong className="text-ink">
                  {currency.format(activeRevPoint.ingresos_proyectados)}
                </strong>
              </span>
            </div>
          )}

          <div
            className={`mt-6 grid h-48 ${ingresosGridCols} items-end gap-2 sm:gap-3 border-b border-ink/12 pb-3 pt-4`}
            onMouseLeave={() => setHoveredRevIdx(null)}
          >
            {ingresosSeries.map((punto, idx) => {
              const projHeight =
                punto.ingresos_proyectados > 0
                  ? Math.max(
                      8,
                      Math.round((punto.ingresos_proyectados / maxIngreso) * 100),
                    )
                  : 4
              const paidHeight =
                punto.ingresos_pagados > 0
                  ? Math.max(
                      8,
                      Math.round((punto.ingresos_pagados / maxIngreso) * 100),
                    )
                  : 0
              const isSelected = idx === activeRevIdx
              const principal =
                punto.ingresos_pagados > 0
                  ? punto.ingresos_pagados
                  : punto.ingresos_proyectados

              return (
                <button
                  key={punto.clave}
                  type="button"
                  onMouseEnter={() => setHoveredRevIdx(idx)}
                  onFocus={() => setHoveredRevIdx(idx)}
                  className="group flex h-full flex-col items-center justify-end gap-2 focus:outline-none"
                  aria-label={`${punto.rango}: ${currency.format(principal)}`}
                >
                  <span
                    className={`text-[10px] font-bold ${
                      isSelected ? "text-accent-text" : "text-ink/50"
                    }`}
                  >
                    {principal > 0
                      ? principal >= 1000
                        ? `$${Math.round(principal / 1000)}k`
                        : `$${Math.round(principal)}`
                      : "$0"}
                  </span>
                  <div className="flex h-32 w-full max-w-[48px] items-end justify-center gap-1">
                    <div
                      style={{ height: `${projHeight}%` }}
                      className={`w-1/2 border transition-all duration-200 ${
                        punto.ingresos_proyectados === 0
                          ? "border-transparent bg-ink/10"
                          : isSelected
                            ? "border-accent bg-accent/35"
                            : "border-accent/60 bg-accent/20"
                      }`}
                    />
                    <div
                      style={{ height: `${Math.max(4, paidHeight)}%` }}
                      className={`w-1/2 transition-all duration-200 ${
                        punto.ingresos_pagados === 0
                          ? "bg-ink/10"
                          : isSelected
                            ? "bg-accent"
                            : "bg-accent/75 group-hover:bg-accent"
                      }`}
                    />
                  </div>
                </button>
              )
            })}
          </div>
          <div
            className={`mt-2 grid ${ingresosGridCols} gap-2 sm:gap-3 text-center text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-ink/50`}
          >
            {ingresosSeries.map((punto, idx) => (
              <span
                key={punto.clave}
                className={idx === activeRevIdx ? "text-accent-text" : ""}
              >
                {punto.etiqueta}
              </span>
            ))}
          </div>
        </section>

        {/* 3. Distribución por estado (Dona SVG) */}
        <section className="border border-ink/10 bg-card p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent-text">
                Ciclo de arriendos
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold uppercase">
                Distribución por estado
              </h2>
            </div>
            <button
              type="button"
              onClick={onGoToSolicitudes}
              className="text-xs font-bold uppercase tracking-wider text-accent-text hover:underline"
            >
              Ver solicitudes
            </button>
          </div>

          <div className="mt-6 flex flex-col items-center gap-6 sm:flex-row">
            <div className="relative grid h-44 w-44 shrink-0 place-items-center">
              <svg
                viewBox="0 0 180 180"
                className="h-full w-full -rotate-90"
                role="img"
                aria-label={`Total de reservas: ${totalEstados}`}
              >
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="20"
                  className="text-ink/10"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.estado}
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="none"
                    stroke={ESTADO_CHART_META[seg.estado].color}
                    strokeWidth="20"
                    strokeDasharray={`${seg.length} ${circumference - seg.length}`}
                    strokeDashoffset={seg.offset}
                  />
                ))}
              </svg>
              <div className="absolute text-center">
                <div className="font-display text-4xl font-bold leading-none">
                  {totalEstados}
                </div>
                <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-ink/45">
                  Reservas
                </div>
              </div>
            </div>

            <div className="w-full flex-1 space-y-2.5">
              {ESTADO_ORDER.map((estado) => {
                const count = porEstado[estado] ?? 0
                const pct =
                  totalEstados > 0 ? Math.round((count / totalEstados) * 100) : 0
                return (
                  <div
                    key={estado}
                    className="flex items-center justify-between gap-3 border-b border-ink/8 pb-2 text-sm last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-block h-2.5 w-2.5 shrink-0 ${ESTADO_CHART_META[estado].dotClass}`}
                      />
                      <span className="text-ink/80">{STATUS_LABELS[estado]}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <strong className="text-ink">{count}</strong>
                      <span className="w-10 text-right text-ink/45">
                        {pct}%
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* 4. Top 5 Equipos más arrendados + Uso de inventario */}
        <section className="border border-ink/10 bg-card p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent-text">
                Demanda y ocupación
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold uppercase">
                Equipos más arrendados
              </h2>
            </div>
            <button
              type="button"
              onClick={onGoToInventario}
              className="text-xs font-bold uppercase tracking-wider text-accent-text hover:underline"
            >
              Ir a inventario
            </button>
          </div>

          <div className="mt-5 border border-ink/10 bg-snow p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-ink/70">
                Tasa de ocupación del inventario
              </span>
              <span className="font-bold text-accent-text">
                {uso.tasa_uso_pct}%
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden bg-ink/10">
              <div
                style={{ width: `${Math.min(100, Math.max(0, uso.tasa_uso_pct))}%` }}
                className="h-full bg-accent transition-all duration-300"
              />
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-ink/50">
              <span>{uso.unidades_en_arriendo} en terreno ahora</span>
              <span>
                {uso.unidades_comprometidas} comprometidas / {uso.stock_total}{" "}
                totales
              </span>
            </div>
          </div>

          {topEquipos.length > 0 ? (
            <div className="mt-5 space-y-3.5">
              {topEquipos.map((eq, index) => {
                const widthPct = Math.max(
                  10,
                  Math.round((eq.veces_arrendado / maxEquipoDemanda) * 100),
                )
                return (
                  <div key={eq.id_equipo} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="truncate font-semibold text-ink">
                        <span className="mr-1.5 font-bold text-accent-text">
                          #{index + 1}
                        </span>
                        {eq.nombre_equipo}
                      </span>
                      <span className="shrink-0 text-ink/55">
                        <strong className="text-ink">{eq.veces_arrendado}</strong>{" "}
                        {eq.veces_arrendado === 1 ? "arriendo" : "arriendos"} ·
                        Stock {eq.stock_actual}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-ink/10">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className="h-full bg-accent"
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="mt-6 border border-dashed border-ink/15 p-6 text-center text-xs text-ink/45">
              Aún no hay suficientes reservas registradas para armar el ranking
              de equipos.
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
