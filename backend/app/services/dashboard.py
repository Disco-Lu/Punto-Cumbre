"""Servicio de métricas y consolidación para el Dashboard administrativo (RF 009).

Green Software:
- Emplea agregaciones nativas de SQL (GROUP BY, COUNT, SUM) ejecutadas en el motor relacional.
- Filtra series temporales por ventana móvil de 6 meses para no transferir todo el histórico a memoria.
- Compatible con PostgreSQL (Supabase) y SQLite en memoria (tests).
"""

import calendar
from datetime import date, datetime, timedelta, timezone
from typing import Any
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.categoria import Categoria
from app.models.cliente import Cliente
from app.models.detalle_reserva import DetalleReserva
from app.models.equipo import Equipo
from app.models.ingreso_diario import IngresoDiario
from app.models.pago import Pago
from app.models.reserva import Reserva

MESES_ES = ("Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic")
DIAS_ES = ("Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom")
ESTADOS_COMPROMETIDOS = ("pendiente", "confirmada", "en_arriendo")
FECHA_INICIO_INGRESOS = date(2026, 11, 1)


def _ultimos_n_meses(hoy: date, n: int = 6) -> list[tuple[int, int, str, str]]:
    """Retorna los últimos N meses calendario consecutivos en orden cronológico."""
    mes_base = hoy.year * 12 + (hoy.month - 1)
    resultado: list[tuple[int, int, str, str]] = []
    for offset in range(n - 1, -1, -1):
        anio, mes_idx = divmod(mes_base - offset, 12)
        mes = mes_idx + 1
        clave = f"{anio:04d}-{mes:02d}"
        etiqueta = MESES_ES[mes_idx]
        resultado.append((anio, mes, clave, etiqueta))
    return resultado


def _clave_semana(fecha: date) -> str:
    """Retorna la clave ISO semanal YYYY-Www correspondiente al lunes de esa semana."""
    lunes = fecha - timedelta(days=fecha.weekday())
    iso_year, iso_week, _ = lunes.isocalendar()
    return f"{iso_year:04d}-W{iso_week:02d}"


def _ultimas_n_semanas(hoy: date, n: int = 6) -> list[tuple[str, str, str]]:
    """Retorna las últimas N semanas calendario (lunes a domingo) en orden cronológico."""
    lunes_actual = hoy - timedelta(days=hoy.weekday())
    resultado: list[tuple[str, str, str]] = []
    for offset in range(n - 1, -1, -1):
        inicio = lunes_actual - timedelta(weeks=offset)
        fin = inicio + timedelta(days=6)
        clave = _clave_semana(inicio)
        etiqueta = f"{inicio.day:02d} {MESES_ES[inicio.month - 1]}"
        rango = f"{inicio.day:02d} {MESES_ES[inicio.month - 1]} — {fin.day:02d} {MESES_ES[fin.month - 1]}"
        resultado.append((clave, etiqueta, rango))
    return resultado


def _ultimos_n_dias(hoy: date, n: int = 7) -> list[tuple[str, str, str]]:
    """Retorna los últimos N días calendario en orden cronológico."""
    resultado: list[tuple[str, str, str]] = []
    for offset in range(n - 1, -1, -1):
        dia = hoy - timedelta(days=offset)
        clave = dia.isoformat()
        etiqueta = f"{DIAS_ES[dia.weekday()]} {dia.day:02d}"
        rango = f"{dia.day:02d} {MESES_ES[dia.month - 1]} {dia.year}"
        resultado.append((clave, etiqueta, rango))
    return resultado


def _calcular_variacion_pct(actual: float, anterior: float) -> float | None:
    """Calcula la variación porcentual respecto al mes anterior evitando división por cero."""
    if anterior == 0:
        return None
    return round(((actual - anterior) / anterior) * 100, 1)


async def obtener_metricas_dashboard(db: AsyncSession) -> dict[str, Any]:
    """Genera las métricas consolidadas y analíticas de los últimos 6 meses para el Dashboard."""
    # 1. Conteo de reservas por estado
    query_estados = select(Reserva.estado_reserva, func.count(Reserva.id_reserva)).group_by(
        Reserva.estado_reserva
    )
    res_estados = await db.execute(query_estados)
    reservas_por_estado = {estado: count for estado, count in res_estados.all()}

    # Garantizar presencia de todos los estados clave
    estados_completos = {
        "pendiente": reservas_por_estado.get("pendiente", 0),
        "confirmada": reservas_por_estado.get("confirmada", 0),
        "en_arriendo": reservas_por_estado.get("en_arriendo", 0),
        "devuelta": reservas_por_estado.get("devuelta", 0),
        "cancelada": reservas_por_estado.get("cancelada", 0),
    }

    # 2. Total de ingresos acumulados y transacciones de pago
    query_pagos = select(
        func.coalesce(func.sum(Pago.monto_pagado), 0),
        func.count(Pago.id_pago),
    )
    res_pagos = await db.execute(query_pagos)
    total_ingresos, total_transacciones = res_pagos.one()

    # 3. Equipos y stock total en inventario
    query_equipos = select(
        func.count(Equipo.id_equipo),
        func.coalesce(func.sum(Equipo.cantidad), 0),
    )
    res_equipos = await db.execute(query_equipos)
    total_equipos, stock_total = res_equipos.one()

    # 4. Total de categorías y clientes
    total_categorias = (await db.execute(select(func.count(Categoria.id_categoria)))).scalar() or 0
    total_clientes = (await db.execute(select(func.count(Cliente.id_cliente)))).scalar() or 0

    # 5. Últimas 5 reservas con cliente precargado (Green: selectinload evita N+1)
    query_recientes = (
        select(Reserva)
        .options(selectinload(Reserva.cliente))
        .order_by(Reserva.id_reserva.desc())
        .limit(5)
    )
    res_recientes = await db.execute(query_recientes)
    reservas_recientes = res_recientes.scalars().all()

    ultimas_reservas = [
        {
            "id_reserva": r.id_reserva,
            "cliente_nombre": r.cliente.nombre if r.cliente else "Desconocido",
            "cliente_correo": r.cliente.correo if r.cliente else "",
            "fecha_retiro": r.fecha_retiro,
            "fecha_devolucion": r.fecha_devolucion,
            "estado_reserva": r.estado_reserva,
        }
        for r in reservas_recientes
    ]

    # 6. Serie mensual (últimos 6 meses fijos)
    hoy = datetime.now(timezone.utc).date()
    meses = _ultimos_n_meses(hoy, 6)
    inicio_ventana = datetime(meses[0][0], meses[0][1], 1, 0, 0, 0, tzinfo=timezone.utc)

    buckets: dict[str, dict[str, Any]] = {
        clave: {
            "mes": clave,
            "etiqueta": etiqueta,
            "solicitudes": 0,
            "canceladas": 0,
            "ingresos_pagados": 0.0,
            "ingresos_proyectados": 0.0,
        }
        for _, _, clave, etiqueta in meses
    }

    buckets_semanal: dict[str, dict[str, Any]] = {
        clave: {
            "clave": clave,
            "etiqueta": etiqueta,
            "rango": rango,
            "solicitudes": 0,
            "canceladas": 0,
            "ingresos_pagados": 0.0,
            "ingresos_proyectados": 0.0,
        }
        for clave, etiqueta, rango in _ultimas_n_semanas(hoy, 6)
    }

    buckets_diario: dict[str, dict[str, Any]] = {
        clave: {
            "clave": clave,
            "etiqueta": etiqueta,
            "rango": rango,
            "solicitudes": 0,
            "canceladas": 0,
            "ingresos_pagados": 0.0,
            "ingresos_proyectados": 0.0,
        }
        for clave, etiqueta, rango in _ultimos_n_dias(hoy, 7)
    }

    # Reservas dentro de la ventana de 6 meses (Green: precarga selectinload)
    query_ventana_reservas = (
        select(Reserva)
        .options(selectinload(Reserva.detalles).selectinload(DetalleReserva.equipo))
        .where(Reserva.fecha_retiro >= inicio_ventana)
    )
    res_ventana_reservas = await db.execute(query_ventana_reservas)
    for r in res_ventana_reservas.scalars().all():
        clave_mes = f"{r.fecha_retiro.year:04d}-{r.fecha_retiro.month:02d}"
        fecha_r = r.fecha_retiro.date()
        clave_sem = _clave_semana(fecha_r)
        clave_dia = fecha_r.isoformat()

        monto_est = 0.0
        es_cancelada = r.estado_reserva == "cancelada"
        if not es_cancelada and (
            clave_mes in buckets
            or clave_sem in buckets_semanal
            or clave_dia in buckets_diario
        ):
            dias = max(1, (r.fecha_devolucion.date() - fecha_r).days)
            monto_est = (
                sum(float(d.equipo.precio_arriendo) for d in r.detalles if d.equipo)
                * dias
            )

        for clave, grupo in (
            (clave_mes, buckets),
            (clave_sem, buckets_semanal),
            (clave_dia, buckets_diario),
        ):
            if clave not in grupo:
                continue
            grupo[clave]["solicitudes"] += 1
            if es_cancelada:
                grupo[clave]["canceladas"] += 1
            else:
                grupo[clave]["ingresos_proyectados"] += monto_est

    # Pagos dentro de la ventana de 6 meses
    query_ventana_pagos = select(Pago.fecha_pago, Pago.monto_pagado).where(
        Pago.fecha_pago >= inicio_ventana
    )
    res_ventana_pagos = await db.execute(query_ventana_pagos)
    for fecha_pago, monto_pagado in res_ventana_pagos.all():
        monto_f = float(monto_pagado)
        clave_mes = f"{fecha_pago.year:04d}-{fecha_pago.month:02d}"
        fecha_p = fecha_pago.date()
        clave_sem_p = _clave_semana(fecha_p)
        clave_dia_p = fecha_p.isoformat()

        for clave, grupo in (
            (clave_mes, buckets),
            (clave_sem_p, buckets_semanal),
            (clave_dia_p, buckets_diario),
        ):
            if clave in grupo:
                grupo[clave]["ingresos_pagados"] += monto_f

    for grupo in (buckets, buckets_semanal, buckets_diario):
        for item in grupo.values():
            item["ingresos_pagados"] = round(item["ingresos_pagados"], 2)
            item["ingresos_proyectados"] = round(item["ingresos_proyectados"], 2)

    serie_mensual = list(buckets.values())
    serie_semanal = list(buckets_semanal.values())
    serie_diaria = list(buckets_diario.values())
    variacion_semanal_pct = _calcular_variacion_pct(
        serie_semanal[-1]["solicitudes"], serie_semanal[-2]["solicitudes"]
    )
    variacion_diaria_pct = _calcular_variacion_pct(
        serie_diaria[-1]["solicitudes"], serie_diaria[-2]["solicitudes"]
    )

    # 7. Resumen mes actual vs mes anterior
    actual = serie_mensual[-1]
    anterior = serie_mensual[-2]
    usar_pagados = actual["ingresos_pagados"] > 0 or anterior["ingresos_pagados"] > 0
    ingresos_actual = (
        actual["ingresos_pagados"] if usar_pagados else actual["ingresos_proyectados"]
    )
    ingresos_anterior = (
        anterior["ingresos_pagados"] if usar_pagados else anterior["ingresos_proyectados"]
    )

    resumen_mes_actual = {
        "mes_etiqueta": actual["etiqueta"],
        "solicitudes": actual["solicitudes"],
        "solicitudes_mes_anterior": anterior["solicitudes"],
        "variacion_solicitudes_pct": _calcular_variacion_pct(
            actual["solicitudes"], anterior["solicitudes"]
        ),
        "ingresos_pagados": actual["ingresos_pagados"],
        "ingresos_proyectados": actual["ingresos_proyectados"],
        "base_ingresos": "pagados" if usar_pagados else "proyectados",
        "ingresos_actual": ingresos_actual,
        "ingresos_anterior": ingresos_anterior,
        "variacion_ingresos_pct": _calcular_variacion_pct(
            ingresos_actual, ingresos_anterior
        ),
    }

    # 8. Top 5 equipos más arrendados (excluyendo reservas canceladas)
    query_top = (
        select(
            Equipo.id_equipo,
            Equipo.nombre_equipo,
            Equipo.cantidad,
            func.count(DetalleReserva.id_detalle).label("veces_arrendado"),
        )
        .join(DetalleReserva, DetalleReserva.id_equipo == Equipo.id_equipo)
        .join(Reserva, DetalleReserva.id_reserva == Reserva.id_reserva)
        .where(Reserva.estado_reserva != "cancelada")
        .group_by(Equipo.id_equipo, Equipo.nombre_equipo, Equipo.cantidad)
        .order_by(func.count(DetalleReserva.id_detalle).desc(), Equipo.nombre_equipo.asc())
        .limit(5)
    )
    res_top = await db.execute(query_top)
    top_equipos = [
        {
            "id_equipo": row.id_equipo,
            "nombre_equipo": row.nombre_equipo,
            "veces_arrendado": int(row.veces_arrendado),
            "stock_actual": int(row.cantidad),
        }
        for row in res_top.all()
    ]

    # 9. Uso actual del inventario
    unidades_comprometidas = (
        await db.execute(
            select(func.count(DetalleReserva.id_detalle))
            .join(Reserva, DetalleReserva.id_reserva == Reserva.id_reserva)
            .where(Reserva.estado_reserva.in_(ESTADOS_COMPROMETIDOS))
        )
    ).scalar() or 0

    unidades_en_arriendo = (
        await db.execute(
            select(func.count(DetalleReserva.id_detalle))
            .join(Reserva, DetalleReserva.id_reserva == Reserva.id_reserva)
            .where(Reserva.estado_reserva == "en_arriendo")
        )
    ).scalar() or 0

    stock_total_int = int(stock_total or 0)
    tasa_uso_pct = (
        min(100.0, round((int(unidades_comprometidas) / stock_total_int) * 100, 1))
        if stock_total_int > 0
        else 0.0
    )

    uso_inventario = {
        "stock_total": stock_total_int,
        "unidades_comprometidas": int(unidades_comprometidas),
        "unidades_en_arriendo": int(unidades_en_arriendo),
        "tasa_uso_pct": tasa_uso_pct,
    }

    return {
        "resumen_reservas": {
            "total": sum(estados_completos.values()),
            "por_estado": estados_completos,
        },
        "finanzas": {
            "total_ingresos": float(total_ingresos),
            "transacciones_count": total_transacciones,
        },
        "catalogo": {
            "total_equipos": total_equipos,
            "stock_total_unidades": stock_total_int,
            "total_categorias": total_categorias,
        },
        "clientes": {
            "total_registrados": total_clientes,
        },
        "ultimas_reservas": ultimas_reservas,
        "serie_mensual": serie_mensual,
        "serie_semanal": serie_semanal,
        "serie_diaria": serie_diaria,
        "variacion_semanal_pct": variacion_semanal_pct,
        "variacion_diaria_pct": variacion_diaria_pct,
        "resumen_mes_actual": resumen_mes_actual,
        "top_equipos": top_equipos,
        "uso_inventario": uso_inventario,
    }


def _semanas_del_mes(anio: int, mes: int) -> list[tuple[int, date, date]]:
    """Divide un mes calendario en semanas lunes-domingo acotadas al mes."""
    _, dias_en_mes = calendar.monthrange(anio, mes)
    semanas: list[tuple[int, date, date]] = []
    inicio_seg = date(anio, mes, 1)
    for d in range(2, dias_en_mes + 1):
        actual = date(anio, mes, d)
        if actual.weekday() == 0:
            semanas.append((len(semanas) + 1, inicio_seg, actual - timedelta(days=1)))
            inicio_seg = actual
    semanas.append((len(semanas) + 1, inicio_seg, date(anio, mes, dias_en_mes)))
    return semanas


def _extraer_anio(val: Any) -> int | None:
    if val is None:
        return None
    if isinstance(val, (date, datetime)):
        return val.year
    return date.fromisoformat(str(val)[:10]).year


def _calcular_ticket_promedio(
    pagados: float, transacciones: int, proyectados: float, reservas: int
) -> float:
    if transacciones > 0:
        return round(pagados / transacciones, 2)
    if reservas > 0:
        return round(proyectados / reservas, 2)
    return 0.0


async def obtener_detalle_ingresos(
    db: AsyncSession,
    anio: int | None = None,
    mes: int | None = None,
) -> dict[str, Any]:
    """Genera el desglose histórico de ingresos (año, mes, semana y todos los días) desde Nov 2026."""
    hoy = datetime.now(timezone.utc).date()

    max_res_fecha = (await db.execute(select(func.max(Reserva.fecha_retiro)))).scalar()
    max_pago_fecha = (await db.execute(select(func.max(Pago.fecha_pago)))).scalar()

    anios_candidatos = [
        FECHA_INICIO_INGRESOS.year,
        hoy.year,
        anio or FECHA_INICIO_INGRESOS.year,
    ]
    for f in (max_res_fecha, max_pago_fecha):
        y = _extraer_anio(f)
        if y is not None:
            anios_candidatos.append(y)

    max_anio = max(anios_candidatos)
    anios_disponibles = list(range(FECHA_INICIO_INGRESOS.year, max_anio + 1))

    anio_sel = max(
        FECHA_INICIO_INGRESOS.year,
        anio if anio is not None else max(FECHA_INICIO_INGRESOS.year, hoy.year),
    )
    mes_inicio = (
        FECHA_INICIO_INGRESOS.month
        if anio_sel == FECHA_INICIO_INGRESOS.year
        else 1
    )
    meses_validos = list(range(mes_inicio, 13))

    if mes is not None:
        mes_sel = min(12, max(mes_inicio, mes))
    elif anio_sel == hoy.year and hoy.month >= mes_inicio:
        mes_sel = hoy.month
    else:
        mes_sel = mes_inicio

    inicio_anio = datetime(anio_sel, mes_inicio, 1, 0, 0, 0, tzinfo=timezone.utc)
    fin_anio = datetime(anio_sel + 1, 1, 1, 0, 0, 0, tzinfo=timezone.utc)

    buckets_mes: dict[int, dict[str, Any]] = {
        m: {
            "mes": m,
            "clave": f"{anio_sel:04d}-{m:02d}",
            "etiqueta": MESES_ES[m - 1],
            "ingresos_pagados": 0.0,
            "ingresos_proyectados": 0.0,
            "transacciones_count": 0,
            "reservas_count": 0,
        }
        for m in meses_validos
    }

    _, dias_en_mes = calendar.monthrange(anio_sel, mes_sel)
    buckets_dia: dict[str, dict[str, Any]] = {}
    for d in range(1, dias_en_mes + 1):
        fecha_d = date(anio_sel, mes_sel, d)
        buckets_dia[fecha_d.isoformat()] = {
            "fecha": fecha_d.isoformat(),
            "dia": d,
            "dia_semana": DIAS_ES[fecha_d.weekday()],
            "etiqueta": f"{d:02d} {MESES_ES[mes_sel - 1]}",
            "ingresos_pagados": 0.0,
            "ingresos_proyectados": 0.0,
            "transacciones_count": 0,
            "reservas_count": 0,
        }

    # 1. Reservas no canceladas del año seleccionado (ingresos proyectados)
    query_reservas = (
        select(Reserva)
        .options(selectinload(Reserva.detalles).selectinload(DetalleReserva.equipo))
        .where(
            Reserva.estado_reserva != "cancelada",
            Reserva.fecha_retiro >= inicio_anio,
            Reserva.fecha_retiro < fin_anio,
        )
    )
    res_reservas = await db.execute(query_reservas)
    for r in res_reservas.scalars().all():
        fecha_r = r.fecha_retiro.date()
        if fecha_r.year != anio_sel or fecha_r.month not in buckets_mes:
            continue
        dias = max(1, (r.fecha_devolucion.date() - fecha_r).days)
        monto_est = (
            sum(float(d.equipo.precio_arriendo) for d in r.detalles if d.equipo)
            * dias
        )
        buckets_mes[fecha_r.month]["reservas_count"] += 1
        buckets_mes[fecha_r.month]["ingresos_proyectados"] += monto_est

        if fecha_r.month == mes_sel:
            clave_dia = fecha_r.isoformat()
            if clave_dia in buckets_dia:
                buckets_dia[clave_dia]["reservas_count"] += 1
                buckets_dia[clave_dia]["ingresos_proyectados"] += monto_est

    # 2. Pagos reales registrados en el año seleccionado
    query_pagos = (
        select(Pago)
        .options(selectinload(Pago.reserva).selectinload(Reserva.cliente))
        .where(Pago.fecha_pago >= inicio_anio, Pago.fecha_pago < fin_anio)
        .order_by(Pago.fecha_pago.desc())
    )
    res_pagos = await db.execute(query_pagos)
    por_metodo_map: dict[str, dict[str, Any]] = {}
    movimientos_mes: list[dict[str, Any]] = []

    for p in res_pagos.scalars().all():
        fecha_p = p.fecha_pago.date()
        if fecha_p.year != anio_sel or fecha_p.month not in buckets_mes:
            continue
        monto_f = float(p.monto_pagado)
        buckets_mes[fecha_p.month]["transacciones_count"] += 1
        buckets_mes[fecha_p.month]["ingresos_pagados"] += monto_f

        metodo_key = (p.metodo_pago or "otro").strip().lower()
        if metodo_key not in por_metodo_map:
            por_metodo_map[metodo_key] = {"total": 0.0, "transacciones": 0}
        por_metodo_map[metodo_key]["total"] += monto_f
        por_metodo_map[metodo_key]["transacciones"] += 1

        if fecha_p.month == mes_sel:
            clave_dia = fecha_p.isoformat()
            if clave_dia in buckets_dia:
                buckets_dia[clave_dia]["transacciones_count"] += 1
                buckets_dia[clave_dia]["ingresos_pagados"] += monto_f
            movimientos_mes.append(
                {
                    "id_pago": p.id_pago,
                    "id_reserva": p.id_reserva,
                    "cliente_nombre": (
                        p.reserva.cliente.nombre
                        if (p.reserva and p.reserva.cliente)
                        else "Desconocido"
                    ),
                    "fecha_pago": p.fecha_pago,
                    "monto_pagado": round(monto_f, 2),
                    "metodo_pago": p.metodo_pago,
                }
            )

    for grupo in (buckets_mes, buckets_dia):
        for item in grupo.values():
            item["ingresos_pagados"] = round(item["ingresos_pagados"], 2)
            item["ingresos_proyectados"] = round(item["ingresos_proyectados"], 2)

    # 3. Semanas calendario del mes seleccionado
    por_semana: list[dict[str, Any]] = []
    for semana_num, f_ini, f_fin in _semanas_del_mes(anio_sel, mes_sel):
        dias_sem = [
            buckets_dia[(f_ini + timedelta(days=offset)).isoformat()]
            for offset in range((f_fin - f_ini).days + 1)
        ]
        rango = (
            f"{f_ini.day:02d} {MESES_ES[mes_sel - 1]}"
            if f_ini == f_fin
            else f"{f_ini.day:02d} {MESES_ES[mes_sel - 1]} — {f_fin.day:02d} {MESES_ES[mes_sel - 1]}"
        )
        por_semana.append(
            {
                "semana_num": semana_num,
                "clave": f"{anio_sel:04d}-{mes_sel:02d}-S{semana_num}",
                "etiqueta": f"Sem {semana_num}",
                "rango": rango,
                "fecha_inicio": f_ini.isoformat(),
                "fecha_fin": f_fin.isoformat(),
                "ingresos_pagados": round(
                    sum(d["ingresos_pagados"] for d in dias_sem), 2
                ),
                "ingresos_proyectados": round(
                    sum(d["ingresos_proyectados"] for d in dias_sem), 2
                ),
                "transacciones_count": sum(d["transacciones_count"] for d in dias_sem),
                "reservas_count": sum(d["reservas_count"] for d in dias_sem),
            }
        )

    por_mes = list(buckets_mes.values())
    por_dia = list(buckets_dia.values())

    anual_pagados = round(sum(m["ingresos_pagados"] for m in por_mes), 2)
    anual_proyectados = round(sum(m["ingresos_proyectados"] for m in por_mes), 2)
    anual_tx = sum(m["transacciones_count"] for m in por_mes)
    anual_res = sum(m["reservas_count"] for m in por_mes)

    por_metodo_pago = sorted(
        [
            {
                "metodo": k,
                "total": round(v["total"], 2),
                "transacciones": v["transacciones"],
            }
            for k, v in por_metodo_map.items()
        ],
        key=lambda item: item["total"],
        reverse=True,
    )

    resumen_anual = {
        "ingresos_pagados": anual_pagados,
        "ingresos_proyectados": anual_proyectados,
        "transacciones_count": anual_tx,
        "reservas_count": anual_res,
        "ticket_promedio": _calcular_ticket_promedio(
            anual_pagados, anual_tx, anual_proyectados, anual_res
        ),
        "por_metodo_pago": por_metodo_pago,
    }

    mes_data = buckets_mes[mes_sel]
    usar_pagados_mes = mes_data["ingresos_pagados"] > 0
    campo_mejor = "ingresos_pagados" if usar_pagados_mes else "ingresos_proyectados"
    mejor_dia_raw = max(por_dia, key=lambda d: d[campo_mejor], default=None)
    mejor_dia = (
        {
            "fecha": mejor_dia_raw["fecha"],
            "etiqueta": mejor_dia_raw["etiqueta"],
            "monto": mejor_dia_raw[campo_mejor],
        }
        if mejor_dia_raw and mejor_dia_raw[campo_mejor] > 0
        else None
    )

    resumen_mes = {
        "mes": mes_sel,
        "etiqueta": mes_data["etiqueta"],
        "ingresos_pagados": mes_data["ingresos_pagados"],
        "ingresos_proyectados": mes_data["ingresos_proyectados"],
        "transacciones_count": mes_data["transacciones_count"],
        "reservas_count": mes_data["reservas_count"],
        "ticket_promedio": _calcular_ticket_promedio(
            mes_data["ingresos_pagados"],
            mes_data["transacciones_count"],
            mes_data["ingresos_proyectados"],
            mes_data["reservas_count"],
        ),
        "dias_con_movimiento": sum(
            1
            for d in por_dia
            if d["ingresos_pagados"] > 0 or d["ingresos_proyectados"] > 0
        ),
        "total_dias_mes": len(por_dia),
        "mejor_dia": mejor_dia,
    }

    return {
        "fecha_inicio_historico": FECHA_INICIO_INGRESOS.isoformat(),
        "anios_disponibles": anios_disponibles,
        "anio_seleccionado": anio_sel,
        "mes_seleccionado": mes_sel,
        "meses_disponibles": meses_validos,
        "resumen_anual": resumen_anual,
        "resumen_mes": resumen_mes,
        "por_mes": por_mes,
        "por_semana": por_semana,
        "por_dia": por_dia,
        "movimientos_mes": movimientos_mes,
    }


async def consolidar_ingreso_diario(
    db: AsyncSession,
    fecha_dia: date,
    id_admin: int,
) -> IngresoDiario:
    """Calcula y consolida el ingreso total de una fecha dada en la tabla ingreso_diario."""
    # Sumar pagos ocurridos en esa fecha
    query_suma = select(
        func.coalesce(func.sum(Pago.monto_pagado), 0),
        func.count(Pago.id_pago),
    ).where(func.date(Pago.fecha_pago) == fecha_dia)

    res = await db.execute(query_suma)
    total_dia, count_dia = res.one()

    # Buscar si ya existe registro para la fecha
    query_existente = select(IngresoDiario).where(IngresoDiario.fecha == fecha_dia)
    res_existente = await db.execute(query_existente)
    ingreso = res_existente.scalar_one_or_none()

    if ingreso:
        ingreso.total_ingresos = total_dia
        ingreso.transacciones_count = count_dia
    else:
        ingreso = IngresoDiario(
            fecha=fecha_dia,
            total_ingresos=total_dia,
            transacciones_count=count_dia,
            id_admin=id_admin,
        )
        db.add(ingreso)

    await db.commit()
    await db.refresh(ingreso)
    return ingreso
