import { useState } from "react"
import type { DetalleIngresosResponse } from "@/api"
import { Icon } from "@/components/ui/Icon"
import { Button } from "@/components/ui/primitives"
import { currency, formatDate } from "@/lib/adapters"

type VistaIngresos = "mensual" | "semanal" | "diario"

const VISTA_OPTIONS: ReadonlyArray<{ key: VistaIngresos; label: string }> = [
  { key: "mensual", label: "Mensual" },
  { key: "semanal", label: "Semanal" },
  { key: "diario", label: "Diario" },
]

interface ChartPoint {
  key: string
  label: string
  detailLabel: string
  pagados: number
  proyectados: number
  reservas: number
  pagos: number
}

function formatCompactMoney(amount: number): string {
  if (amount <= 0) return "$0"
  if (amount >= 1000) return `$${Math.round(amount / 1000)}k`
  return `$${Math.round(amount)}`
}

export function IngresosPanel({
  data,
  loading,
  selectedYear,
  selectedMonth,
  onSelectYear,
  onSelectMonth,
}: {
  data: DetalleIngresosResponse | null
  loading: boolean
  selectedYear: number
  selectedMonth: number
  onSelectYear: (year: number) => void
  onSelectMonth: (month: number) => void
}) {
  const [vista, setVista] = useState<VistaIngresos>("diario")
  const [onlyWithActivity, setOnlyWithActivity] = useState(false)
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)

  if (loading && !data) {
    return (
      <div className="mt-8 border border-ink/10 bg-card p-10 text-center text-sm text-ink/55">
        Cargando detalle histórico de ingresos desde noviembre 2026...
      </div>
    )
  }

  if (!data) {
    return (
      <div className="mt-8 border border-dashed border-ink/20 bg-card p-10 text-center text-sm text-ink/55">
        No hay información de ingresos disponible en este momento.
      </div>
    )
  }

  const {
    anios_disponibles,
    anio_seleccionado,
    mes_seleccionado,
    resumen_anual,
    resumen_mes,
    por_mes,
    por_semana,
    por_dia,
    movimientos_mes,
  } = data

  const chartPoints: ChartPoint[] =
    vista === "mensual"
      ? por_mes.map((m) => ({
          key: m.clave,
          label: m.etiqueta,
          detailLabel: `${m.etiqueta} ${anio_seleccionado}`,
          pagados: m.ingresos_pagados,
          proyectados: m.ingresos_proyectados,
          reservas: m.reservas_count,
          pagos: m.transacciones_count,
        }))
      : vista === "semanal"
        ? por_semana.map((s) => ({
            key: s.clave,
            label: s.etiqueta,
            detailLabel: `${s.etiqueta} (${s.rango})`,
            pagados: s.ingresos_pagados,
            proyectados: s.ingresos_proyectados,
            reservas: s.reservas_count,
            pagos: s.transacciones_count,
          }))
        : por_dia.map((d) => ({
            key: d.fecha,
            label: String(d.dia),
            detailLabel: `${d.dia_semana} ${d.etiqueta} ${anio_seleccionado}`,
            pagados: d.ingresos_pagados,
            proyectados: d.ingresos_proyectados,
            reservas: d.reservas_count,
            pagos: d.transacciones_count,
          }))

  const activePoint =
    chartPoints.find((p) => p.key === hoveredKey) ??
    (vista === "mensual"
      ? chartPoints.find(
          (p) =>
            p.key ===
            `${anio_seleccionado}-${String(mes_seleccionado).padStart(2, "0")}`,
        )
      : undefined) ??
    chartPoints[chartPoints.length - 1]

  const maxAmount = Math.max(
    1,
    ...chartPoints.map((p) => Math.max(p.pagados, p.proyectados)),
  )

  const visibleDays = onlyWithActivity
    ? por_dia.filter(
        (d) =>
          d.ingresos_pagados > 0 ||
          d.ingresos_proyectados > 0 ||
          d.reservas_count > 0 ||
          d.transacciones_count > 0,
      )
    : por_dia

  const maxMetodoTotal = Math.max(
    1,
    ...resumen_anual.por_metodo_pago.map((item) => item.total),
  )

  const exportCsv = () => {
    const escapeCsv = (val: string | number) =>
      `"${String(val).replace(/"/g, '""')}"`

    let headers: string[] = []
    let rows: string[] = []
    let filename = ""

    if (vista === "mensual") {
      headers = [
        "Periodo",
        "Mes",
        "Arriendos",
        "Pagos",
        "Proyectado (CLP)",
        "Pagado (CLP)",
      ]
      rows = por_mes.map((m) =>
        [
          m.clave,
          m.etiqueta,
          m.reservas_count,
          m.transacciones_count,
          m.ingresos_proyectados,
          m.ingresos_pagados,
        ]
          .map(escapeCsv)
          .join(","),
      )
      filename = `ingresos-mensuales-${anio_seleccionado}.csv`
    } else if (vista === "semanal") {
      headers = [
        "Semana",
        "Rango",
        "Arriendos",
        "Pagos",
        "Proyectado (CLP)",
        "Pagado (CLP)",
      ]
      rows = por_semana.map((s) =>
        [
          s.etiqueta,
          s.rango,
          s.reservas_count,
          s.transacciones_count,
          s.ingresos_proyectados,
          s.ingresos_pagados,
        ]
          .map(escapeCsv)
          .join(","),
      )
      filename = `ingresos-semanales-${anio_seleccionado}-${String(mes_seleccionado).padStart(2, "0")}.csv`
    } else {
      headers = [
        "Fecha",
        "Día",
        "Arriendos",
        "Pagos",
        "Proyectado (CLP)",
        "Pagado (CLP)",
      ]
      rows = visibleDays.map((d) =>
        [
          d.fecha,
          d.dia_semana,
          d.reservas_count,
          d.transacciones_count,
          d.ingresos_proyectados,
          d.ingresos_pagados,
        ]
          .map(escapeCsv)
          .join(","),
      )
      filename = `ingresos-diarios-${anio_seleccionado}-${String(mes_seleccionado).padStart(2, "0")}.csv`
    }

    const blob = new Blob([`\uFEFF${[headers.join(","), ...rows].join("\n")}`], {
      type: "text/csv;charset=utf-8;",
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="mt-8 space-y-6">
      {/* Barra de control temporal: Año, Mes (desde Nov 2026), Vista y Exportar CSV */}
      <section className="border border-ink/10 bg-card p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent-text">
                Histórico desde Nov 2026
              </span>
              <span className="text-xs text-ink/30">·</span>
              <div
                role="group"
                aria-label="Seleccionar año"
                className="flex flex-wrap gap-1.5"
              >
                {anios_disponibles.map((year) => {
                  const isActive = year === selectedYear
                  return (
                    <button
                      key={year}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setHoveredKey(null)
                        onSelectYear(year)
                      }}
                      className={`px-3 py-1 text-xs font-bold uppercase tracking-wider transition ${
                        isActive
                          ? "bg-accent text-accent-fg"
                          : "border border-ink/15 bg-snow text-ink/70 hover:border-accent hover:text-ink"
                      }`}
                    >
                      {year}
                    </button>
                  )
                })}
              </div>
            </div>

            <div
              role="group"
              aria-label="Seleccionar mes"
              className="flex flex-wrap gap-1.5"
            >
              {por_mes.map((m) => {
                const isActive = m.mes === selectedMonth
                return (
                  <button
                    key={m.clave}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setHoveredKey(null)
                      onSelectMonth(m.mes)
                    }}
                    className={`px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition ${
                      isActive
                        ? "bg-slate text-white dark:bg-accent dark:text-accent-fg"
                        : "border border-ink/15 bg-snow text-ink/65 hover:border-accent hover:text-ink"
                    }`}
                  >
                    {m.etiqueta}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Nivel de detalle de ingresos"
              className="inline-flex items-center gap-1"
            >
              {VISTA_OPTIONS.map((opt) => {
                const isActive = vista === opt.key
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setHoveredKey(null)
                      setVista(opt.key)
                    }}
                    className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                      isActive
                        ? "bg-accent text-accent-fg"
                        : "border border-ink/15 bg-snow text-ink/65 hover:border-accent hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>

            <Button
              variant="dark"
              className="min-h-9 shrink-0 px-4 py-2 text-xs"
              onClick={exportCsv}
            >
              Exportar CSV
            </Button>
          </div>
        </div>
      </section>

      {/* 4 KPIs del periodo seleccionado */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="border border-ink/10 bg-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-accent-text">
              <Icon name="wallet" className="h-5 w-5" />
            </span>
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">
              Recaudado
            </span>
          </div>
          <div className="mt-5 font-display text-4xl font-bold uppercase leading-none">
            {currency.format(resumen_mes.ingresos_pagados)}
          </div>
          <div className="mt-2 text-xs font-bold uppercase tracking-wider text-ink/70">
            Pagados ({resumen_mes.etiqueta} {anio_seleccionado})
          </div>
          <div className="mt-1 text-xs text-ink/45">
            Acumulado {anio_seleccionado}:{" "}
            {currency.format(resumen_anual.ingresos_pagados)}
          </div>
        </article>

        <article className="border border-ink/10 bg-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-accent-text">
              <Icon name="cart" className="h-5 w-5" />
            </span>
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">
              Arriendos
            </span>
          </div>
          <div className="mt-5 font-display text-4xl font-bold uppercase leading-none">
            {currency.format(resumen_mes.ingresos_proyectados)}
          </div>
          <div className="mt-2 text-xs font-bold uppercase tracking-wider text-ink/70">
            Proyectados ({resumen_mes.etiqueta} {anio_seleccionado})
          </div>
          <div className="mt-1 text-xs text-ink/45">
            Acumulado {anio_seleccionado}:{" "}
            {currency.format(resumen_anual.ingresos_proyectados)}
          </div>
        </article>

        <article className="border border-ink/10 bg-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-accent-text">
              <Icon name="check" className="h-5 w-5" />
            </span>
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">
              Operación
            </span>
          </div>
          <div className="mt-5 font-display text-4xl font-bold uppercase leading-none">
            {resumen_mes.reservas_count}
          </div>
          <div className="mt-2 text-xs font-bold uppercase tracking-wider text-ink/70">
            Arriendos ({resumen_mes.etiqueta})
          </div>
          <div className="mt-1 text-xs text-ink/45">
            {resumen_mes.transacciones_count} pago(s) · Ticket prom.{" "}
            {currency.format(resumen_mes.ticket_promedio)}
          </div>
        </article>

        <article className="border border-ink/10 bg-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-accent-text">
              <Icon name="calendar" className="h-5 w-5" />
            </span>
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">
              Cobertura
            </span>
          </div>
          <div className="mt-5 font-display text-4xl font-bold uppercase leading-none">
            {resumen_mes.dias_con_movimiento}/{resumen_mes.total_dias_mes}
          </div>
          <div className="mt-2 text-xs font-bold uppercase tracking-wider text-ink/70">
            Días con movimiento
          </div>
          <div className="mt-1 text-xs text-ink/45">
            {resumen_mes.mejor_dia
              ? `Mejor día: ${resumen_mes.mejor_dia.etiqueta} (${currency.format(resumen_mes.mejor_dia.monto)})`
              : "Sin movimiento en el mes"}
          </div>
        </article>
      </div>

      {/* Gráfico de barras del nivel seleccionado (Mensual / Semanal / Diario) */}
      <section className="border border-ink/10 bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent-text">
              {vista === "mensual"
                ? `Año ${anio_seleccionado} (${por_mes.length} meses)`
                : vista === "semanal"
                  ? `${resumen_mes.etiqueta} ${anio_seleccionado} (${por_semana.length} semanas)`
                  : `${resumen_mes.etiqueta} ${anio_seleccionado} (Todos los ${por_dia.length} días)`}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold uppercase">
              {vista === "mensual"
                ? "Evolución mensual de ingresos"
                : vista === "semanal"
                  ? "Desglose semanal del mes"
                  : "Detalle diario completo del mes"}
            </h2>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-semibold text-ink/60">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 bg-accent" />
              Pagados
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 border border-accent bg-accent/25" />
              Proyectados
            </span>
          </div>
        </div>

        {activePoint && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border border-ink/10 bg-snow px-3.5 py-2 text-xs">
            <span className="font-bold uppercase tracking-wider text-ink/75">
              {activePoint.detailLabel}
            </span>
            <span className="text-ink/70">
              Pagado:{" "}
              <strong className="text-ink">
                {currency.format(activePoint.pagados)}
              </strong>{" "}
              · Proyectado:{" "}
              <strong className="text-ink">
                {currency.format(activePoint.proyectados)}
              </strong>{" "}
              · {activePoint.reservas} arriendo(s) · {activePoint.pagos} pago(s)
            </span>
          </div>
        )}

        <div className="mt-6 overflow-x-auto pb-1">
          <div
            className={vista === "diario" ? "min-w-[680px]" : "w-full"}
            onMouseLeave={() => setHoveredKey(null)}
          >
            <div className="flex h-48 items-end gap-1.5 sm:gap-2 border-b border-ink/12 pb-3 pt-4">
              {chartPoints.map((punto) => {
                const projHeight =
                  punto.proyectados > 0
                    ? Math.max(8, Math.round((punto.proyectados / maxAmount) * 100))
                    : 4
                const paidHeight =
                  punto.pagados > 0
                    ? Math.max(8, Math.round((punto.pagados / maxAmount) * 100))
                    : 0
                const isSelected = activePoint?.key === punto.key
                const principal =
                  punto.pagados > 0 ? punto.pagados : punto.proyectados

                return (
                  <button
                    key={punto.key}
                    type="button"
                    onMouseEnter={() => setHoveredKey(punto.key)}
                    onFocus={() => setHoveredKey(punto.key)}
                    onClick={() => {
                      if (vista === "mensual") {
                        const monthNum = Number(punto.key.split("-")[1])
                        if (!Number.isNaN(monthNum)) {
                          onSelectMonth(monthNum)
                        }
                      }
                    }}
                    className="group flex h-full flex-1 min-w-0 flex-col items-center justify-end gap-2 focus:outline-none"
                    aria-label={`${punto.detailLabel}: pagado ${currency.format(punto.pagados)}, proyectado ${currency.format(punto.proyectados)}`}
                  >
                    {vista !== "diario" && (
                      <span
                        className={`text-[10px] font-bold ${
                          isSelected ? "text-accent-text" : "text-ink/50"
                        }`}
                      >
                        {formatCompactMoney(principal)}
                      </span>
                    )}
                    <div
                      className={`flex h-32 w-full items-end justify-center gap-0.5 ${
                        vista === "diario" ? "max-w-[18px]" : "max-w-[44px]"
                      }`}
                    >
                      <div
                        style={{ height: `${projHeight}%` }}
                        className={`w-1/2 border transition-all duration-150 ${
                          punto.proyectados === 0
                            ? "border-transparent bg-ink/10"
                            : isSelected
                              ? "border-accent bg-accent/35"
                              : "border-accent/60 bg-accent/20"
                        }`}
                      />
                      <div
                        style={{ height: `${Math.max(4, paidHeight)}%` }}
                        className={`w-1/2 transition-all duration-150 ${
                          punto.pagados === 0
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
            <div className="mt-2 flex gap-1.5 sm:gap-2 text-center text-[10px] font-bold uppercase tracking-wider text-ink/50">
              {chartPoints.map((punto) => (
                <span
                  key={punto.key}
                  className={`flex-1 min-w-0 truncate ${
                    activePoint?.key === punto.key ? "text-accent-text" : ""
                  }`}
                >
                  {punto.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Tabla detallada de la vista seleccionada */}
      <section className="border border-ink/10 bg-card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-2xl font-bold uppercase">
              {vista === "mensual"
                ? `Registro mensual · ${anio_seleccionado}`
                : vista === "semanal"
                  ? `Registro semanal · ${resumen_mes.etiqueta} ${anio_seleccionado}`
                  : `Calendario diario · ${resumen_mes.etiqueta} ${anio_seleccionado}`}
            </h3>
            <p className="mt-1 text-xs text-ink/50">
              {vista === "mensual"
                ? "Haz clic en cualquier mes para inspeccionar sus semanas y días."
                : vista === "semanal"
                  ? "Semanas calendario lunes a domingo dentro del mes seleccionado."
                  : `Mostrando ${visibleDays.length} de ${por_dia.length} días del mes.`}
            </p>
          </div>

          {vista === "diario" && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink/70">
              <input
                type="checkbox"
                checked={onlyWithActivity}
                onChange={(e) => setOnlyWithActivity(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Solo días con movimiento
            </label>
          )}
        </div>

        <div className="overflow-x-auto">
          {vista === "mensual" && (
            <table className="w-full min-w-[580px] text-left text-sm">
              <thead className="border-b border-ink/12 text-[10px] font-bold uppercase tracking-wider text-ink/50">
                <tr>
                  <th className="py-2.5 pr-4">Mes</th>
                  <th className="py-2.5 px-4 text-right">Arriendos</th>
                  <th className="py-2.5 px-4 text-right">Pagos</th>
                  <th className="py-2.5 px-4 text-right">Proyectado</th>
                  <th className="py-2.5 pl-4 text-right">Pagado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/8">
                {por_mes.map((m) => {
                  const isCurrent = m.mes === selectedMonth
                  return (
                    <tr
                      key={m.clave}
                      onClick={() => {
                        onSelectMonth(m.mes)
                        setVista("diario")
                      }}
                      className={`cursor-pointer transition-colors hover:bg-snow ${
                        isCurrent ? "bg-accent/8" : ""
                      }`}
                    >
                      <td className="py-3 pr-4 font-semibold">
                        {m.etiqueta} {anio_seleccionado}{" "}
                        <span className="ml-1 text-[10px] text-ink/45">
                          ({m.clave})
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">{m.reservas_count}</td>
                      <td className="py-3 px-4 text-right">
                        {m.transacciones_count}
                      </td>
                      <td className="py-3 px-4 text-right text-ink/75">
                        {currency.format(m.ingresos_proyectados)}
                      </td>
                      <td className="py-3 pl-4 text-right font-bold text-accent-text">
                        {currency.format(m.ingresos_pagados)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          {vista === "semanal" && (
            <table className="w-full min-w-[580px] text-left text-sm">
              <thead className="border-b border-ink/12 text-[10px] font-bold uppercase tracking-wider text-ink/50">
                <tr>
                  <th className="py-2.5 pr-4">Semana</th>
                  <th className="py-2.5 px-4">Rango</th>
                  <th className="py-2.5 px-4 text-right">Arriendos</th>
                  <th className="py-2.5 px-4 text-right">Pagos</th>
                  <th className="py-2.5 px-4 text-right">Proyectado</th>
                  <th className="py-2.5 pl-4 text-right">Pagado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/8">
                {por_semana.map((s) => (
                  <tr key={s.clave} className="hover:bg-snow">
                    <td className="py-3 pr-4 font-semibold">{s.etiqueta}</td>
                    <td className="py-3 px-4 text-xs text-ink/60">{s.rango}</td>
                    <td className="py-3 px-4 text-right">{s.reservas_count}</td>
                    <td className="py-3 px-4 text-right">
                      {s.transacciones_count}
                    </td>
                    <td className="py-3 px-4 text-right text-ink/75">
                      {currency.format(s.ingresos_proyectados)}
                    </td>
                    <td className="py-3 pl-4 text-right font-bold text-accent-text">
                      {currency.format(s.ingresos_pagados)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {vista === "diario" && (
            <table className="w-full min-w-[580px] text-left text-sm">
              <thead className="border-b border-ink/12 text-[10px] font-bold uppercase tracking-wider text-ink/50">
                <tr>
                  <th className="py-2.5 pr-4">Fecha</th>
                  <th className="py-2.5 px-4">Día</th>
                  <th className="py-2.5 px-4 text-right">Arriendos</th>
                  <th className="py-2.5 px-4 text-right">Pagos</th>
                  <th className="py-2.5 px-4 text-right">Proyectado</th>
                  <th className="py-2.5 pl-4 text-right">Pagado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/8">
                {visibleDays.length > 0 ? (
                  visibleDays.map((d) => {
                    const hasData =
                      d.ingresos_pagados > 0 || d.ingresos_proyectados > 0
                    return (
                      <tr
                        key={d.fecha}
                        className={`hover:bg-snow ${
                          hasData ? "" : "text-ink/45"
                        }`}
                      >
                        <td className="py-2.5 pr-4 font-semibold">
                          {d.etiqueta}
                          <span className="ml-2 text-[10px] font-normal text-ink/40">
                            {d.fecha}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-xs uppercase tracking-wider">
                          {d.dia_semana}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {d.reservas_count}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {d.transacciones_count}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {currency.format(d.ingresos_proyectados)}
                        </td>
                        <td
                          className={`py-2.5 pl-4 text-right font-bold ${
                            d.ingresos_pagados > 0
                              ? "text-accent-text"
                              : "text-ink/40"
                          }`}
                        >
                          {currency.format(d.ingresos_pagados)}
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-xs text-ink/50"
                    >
                      No hay días con movimiento en {resumen_mes.etiqueta}{" "}
                      {anio_seleccionado}. Desmarca el filtro para ver todos los{" "}
                      {por_dia.length} días del mes.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Bloque inferior: Métodos de pago del año + Pagos registrados del mes */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="border border-ink/10 bg-card p-6">
          <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent-text">
            Recaudación {anio_seleccionado}
          </div>
          <h3 className="mt-1 font-display text-2xl font-bold uppercase">
            Ingresos por método de pago
          </h3>

          {resumen_anual.por_metodo_pago.length > 0 ? (
            <div className="mt-5 space-y-3.5">
              {resumen_anual.por_metodo_pago.map((item) => {
                const widthPct = Math.max(
                  10,
                  Math.round((item.total / maxMetodoTotal) * 100),
                )
                return (
                  <div key={item.metodo} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold uppercase tracking-wider text-ink">
                        {item.metodo}
                      </span>
                      <span className="text-ink/60">
                        <strong className="text-ink">
                          {currency.format(item.total)}
                        </strong>{" "}
                        · {item.transacciones} tx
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
              Aún no se registran pagos confirmados en {anio_seleccionado}.
            </div>
          )}
        </section>

        <section className="border border-ink/10 bg-card p-6">
          <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent-text">
            Detalle de caja
          </div>
          <h3 className="mt-1 font-display text-2xl font-bold uppercase">
            Pagos en {resumen_mes.etiqueta} {anio_seleccionado}
          </h3>

          {movimientos_mes.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-ink/12 text-[10px] font-bold uppercase tracking-wider text-ink/50">
                  <tr>
                    <th className="py-2 pr-3">Reserva</th>
                    <th className="py-2 px-3">Cliente</th>
                    <th className="py-2 px-3">Fecha</th>
                    <th className="py-2 px-3">Método</th>
                    <th className="py-2 pl-3 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/8">
                  {movimientos_mes.map((mov) => (
                    <tr key={mov.id_pago}>
                      <td className="py-2.5 pr-3 font-bold">
                        #{mov.id_reserva}
                      </td>
                      <td className="py-2.5 px-3">{mov.cliente_nombre}</td>
                      <td className="py-2.5 px-3 text-ink/60">
                        {formatDate(mov.fecha_pago)}
                      </td>
                      <td className="py-2.5 px-3 uppercase text-ink/70">
                        {mov.metodo_pago}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-bold text-accent-text">
                        {currency.format(mov.monto_pagado)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-6 border border-dashed border-ink/15 p-6 text-center text-xs text-ink/45">
              Sin pagos registrados en {resumen_mes.etiqueta} {anio_seleccionado}
              .
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
