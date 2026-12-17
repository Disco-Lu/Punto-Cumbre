"""Pruebas BDD / Integración: Administración, Seguridad JWT, Dashboard y Contrato SDD."""

from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Cliente, DetalleReserva, Equipo, Pago, Reserva


# ── Seguridad y Autenticación (RNF 002) ──────────────────────────────────────

async def test_login_admin_valido_invalido_y_rutas_protegidas(
    client: httpx.AsyncClient,
):
    """RNF 002: Login con JWT y protección estricta de rutas /admin/*."""
    # Acceso sin token -> 401
    r_no_auth = await client.get("/api/v1/admin/dashboard/metricas")
    assert r_no_auth.status_code == 401

    # Acceso con token falso -> 401
    r_bad_tok = await client.get(
        "/api/v1/admin/auth/me", headers={"Authorization": "Bearer token-falso"}
    )
    assert r_bad_tok.status_code == 401

    # Contraseña incorrecta -> 401
    r_wrong = await client.post(
        "/api/v1/admin/auth/login",
        json={"username": "admin", "password": "incorrecta"},
    )
    assert r_wrong.status_code == 401

    # Login correcto -> 200 + JWT funcional
    r_ok = await client.post(
        "/api/v1/admin/auth/login",
        json={"username": "admin", "password": "admin123"},
    )
    assert r_ok.status_code == 200
    token = r_ok.json()["access_token"]

    r_me = await client.get(
        "/api/v1/admin/auth/me", headers={"Authorization": f"Bearer {token}"}
    )
    assert r_me.status_code == 200
    assert r_me.json()["username"] == "admin"


async def test_login_admin_bloquea_fuerza_bruta_con_429(
    client: httpx.AsyncClient,
):
    """RNF 002: Bloquea IP tras 5 intentos fallidos en 15 minutos con HTTP 429."""
    attacker_headers = {"X-Forwarded-For": "203.0.113.10"}

    # 5 intentos fallidos permitidos -> 401 cada uno
    for _ in range(5):
        r_fail = await client.post(
            "/api/v1/admin/auth/login",
            headers=attacker_headers,
            json={"username": "admin", "password": "incorrecta"},
        )
        assert r_fail.status_code == 401

    # 6to intento bloqueado incluso con la contraseña correcta -> 429 + Retry-After
    r_blocked = await client.post(
        "/api/v1/admin/auth/login",
        headers=attacker_headers,
        json={"username": "admin", "password": "admin123"},
    )
    assert r_blocked.status_code == 429
    assert "retry-after" in r_blocked.headers
    assert int(r_blocked.headers["retry-after"]) > 0

    # Otra IP distinta no está bloqueada y puede iniciar sesión limpiando sus intentos previos
    other_headers = {"X-Forwarded-For": "10.0.0.99"}
    r_other_fail = await client.post(
        "/api/v1/admin/auth/login",
        headers=other_headers,
        json={"username": "admin", "password": "incorrecta"},
    )
    assert r_other_fail.status_code == 401

    r_other_ok = await client.post(
        "/api/v1/admin/auth/login",
        headers=other_headers,
        json={"username": "admin", "password": "admin123"},
    )
    assert r_other_ok.status_code == 200


# ── CRUD Categorías y Equipos (RF 008, HU07, HU09) ───────────────────────────

async def test_crud_categorias_e_integridad_referencial(
    client: httpx.AsyncClient,
    sample_equipment: Equipo,
    admin_headers: dict[str, str],
):
    """HU07: Crear, editar, evitar duplicados y proteger categorías con equipos."""
    # Crear nueva categoría
    r_create = await client.post(
        "/api/v1/admin/categorias",
        headers=admin_headers,
        json={
            "nombre_categoria": "Mochilas técnicas",
            "descripcion": "Mochilas de 40L a 70L",
            "id_admin": 1,
        },
    )
    assert r_create.status_code == 201
    cat_id = r_create.json()["id_categoria"]

    # Duplicado -> 400
    r_dup = await client.post(
        "/api/v1/admin/categorias",
        headers=admin_headers,
        json={"nombre_categoria": "mochilas técnicas", "id_admin": 1},
    )
    assert r_dup.status_code == 400

    # Actualizar
    r_upd = await client.put(
        f"/api/v1/admin/categorias/{cat_id}",
        headers=admin_headers,
        json={"nombre_categoria": "Mochilas de alta montaña", "descripcion": "Actualizada"},
    )
    assert r_upd.status_code == 200
    assert r_upd.json()["nombre_categoria"] == "Mochilas de alta montaña"

    # Eliminar categoría vacía -> OK
    r_del_ok = await client.delete(
        f"/api/v1/admin/categorias/{cat_id}", headers=admin_headers
    )
    assert r_del_ok.status_code == 200

    # Eliminar categoría 1 (tiene sample_equipment asociado) -> bloqueado 400
    r_del_blocked = await client.delete(
        "/api/v1/admin/categorias/1", headers=admin_headers
    )
    assert r_del_blocked.status_code == 400


async def test_crud_equipos_y_bloqueo_con_arriendo_activo(
    client: httpx.AsyncClient, admin_headers: dict[str, str]
):
    """RF 008 / HU07 / HU09: Crear, actualizar stock/precio y bloquear borrado si está arrendado."""
    r_new = await client.post(
        "/api/v1/admin/equipos",
        headers=admin_headers,
        json={
            "id_categoria": 1,
            "nombre_equipo": "Crampón Grivel G12",
            "caracteristicas": "12 puntas clásico.",
            "precio_arriendo": 9500,
            "cantidad": 4,
            "id_admin": 1,
        },
    )
    assert r_new.status_code == 201
    eq_id = r_new.json()["id_equipo"]

    # Actualizar precio y stock
    r_upd = await client.put(
        f"/api/v1/admin/equipos/{eq_id}",
        headers=admin_headers,
        json={"precio_arriendo": 10500, "cantidad": 6},
    )
    assert r_upd.status_code == 200
    assert r_upd.json()["cantidad"] == 6

    # Crear reserva activa con este equipo
    cot = await client.post(
        "/api/v1/cotizaciones",
        json={
            "nombre_cliente": "Matías Ríos",
            "correo_cliente": "matias@ejemplo.cl",
            "telefono_cliente": "+56977777777",
            "fecha_retiro": "2026-12-01T12:00:00Z",
            "fecha_devolucion": "2026-12-03T12:00:00Z",
            "equipos_ids": [eq_id],
        },
    )
    reserva_id = cot.json()["id_reserva"]

    # Intentar eliminar equipo con reserva activa -> 400
    r_del_fail = await client.delete(
        f"/api/v1/admin/equipos/{eq_id}", headers=admin_headers
    )
    assert r_del_fail.status_code == 400

    # Cancelar reserva y volver a probar eliminación (nota: detalle_reserva mantiene FK histórica,
    # pero probamos eliminación directa sobre un equipo nuevo sin reservas)
    await client.patch(
        f"/api/v1/admin/reservas/{reserva_id}/estado",
        headers=admin_headers,
        json={"estado_reserva": "cancelada"},
    )

    r_free = await client.post(
        "/api/v1/admin/equipos",
        headers=admin_headers,
        json={
            "id_categoria": 1,
            "nombre_equipo": "Equipo Temporal",
            "caracteristicas": "Para borrado limpio.",
            "precio_arriendo": 5000,
            "cantidad": 1,
            "id_admin": 1,
        },
    )
    free_id = r_free.json()["id_equipo"]
    r_del_ok = await client.delete(
        f"/api/v1/admin/equipos/{free_id}", headers=admin_headers
    )
    assert r_del_ok.status_code == 200


# ── Pagos y Dashboard (RF 009) ───────────────────────────────────────────────

async def test_pagos_y_metricas_dashboard(
    client: httpx.AsyncClient,
    sample_equipment: Equipo,
    admin_headers: dict[str, str],
):
    """RF 009: Registrar pago confirma reserva y actualiza métricas del dashboard."""
    cot = await client.post(
        "/api/v1/cotizaciones",
        json={
            "nombre_cliente": "Elena Paredes",
            "correo_cliente": "elena@ejemplo.cl",
            "telefono_cliente": "+56988888888",
            "fecha_retiro": "2026-12-01T12:00:00Z",
            "fecha_devolucion": "2026-12-04T12:00:00Z",
            "equipos_ids": [sample_equipment.id_equipo],
        },
    )
    reserva_id = cot.json()["id_reserva"]

    # Registrar pago -> promueve reserva pendiente -> confirmada
    r_pago = await client.post(
        "/api/v1/admin/pagos",
        headers=admin_headers,
        json={
            "id_reserva": reserva_id,
            "monto_pagado": 24000,
            "metodo_pago": "transferencia",
        },
    )
    assert r_pago.status_code == 201

    # Verificar que la reserva pasó a confirmada
    r_res = await client.get(
        f"/api/v1/admin/reservas/{reserva_id}", headers=admin_headers
    )
    assert r_res.json()["estado_reserva"] == "confirmada"

    # Verificar métricas del dashboard
    r_dash = await client.get(
        "/api/v1/admin/dashboard/metricas", headers=admin_headers
    )
    assert r_dash.status_code == 200
    dash = r_dash.json()
    assert dash["resumen_reservas"]["total"] == 1
    assert dash["resumen_reservas"]["por_estado"]["confirmada"] == 1
    assert dash["finanzas"]["total_ingresos"] == 24000.0
    assert dash["finanzas"]["transacciones_count"] == 1
    assert dash["catalogo"]["total_equipos"] == 1
    assert dash["catalogo"]["stock_total_unidades"] == 2


async def test_dashboard_retorna_series_mensuales_top_equipos_y_uso_inventario(
    client: httpx.AsyncClient,
    db_session: AsyncSession,
    sample_equipment: Equipo,
    admin_headers: dict[str, str],
):
    """RF 009: El Dashboard retorna 6 meses, variación mensual, top equipos y uso de inventario."""
    ahora = datetime.now(timezone.utc)
    inicio_mes_actual = datetime(ahora.year, ahora.month, 1, 12, 0, 0, tzinfo=timezone.utc)
    # Día dentro del mes calendario anterior
    fecha_mes_anterior = inicio_mes_actual - timedelta(days=10)

    # 1. Reserva en el mes actual via endpoint + pago registrado
    cot = await client.post(
        "/api/v1/cotizaciones",
        json={
            "nombre_cliente": "Cliente Mes Actual",
            "correo_cliente": "mes.actual@ejemplo.cl",
            "telefono_cliente": "+56912340000",
            "fecha_retiro": ahora.isoformat(),
            "fecha_devolucion": (ahora + timedelta(days=2)).isoformat(),
            "equipos_ids": [sample_equipment.id_equipo],
        },
    )
    assert cot.status_code == 201
    reserva_actual_id = cot.json()["id_reserva"]

    r_pago = await client.post(
        "/api/v1/admin/pagos",
        headers=admin_headers,
        json={
            "id_reserva": reserva_actual_id,
            "monto_pagado": 16000,
            "metodo_pago": "transferencia",
        },
    )
    assert r_pago.status_code == 201

    # 2. Segunda reserva en el mes calendario anterior (insertada en BD)
    cliente_prev = Cliente(
        nombre="Cliente Mes Anterior",
        correo="mes.anterior@ejemplo.cl",
        telefono="+56999990000",
    )
    db_session.add(cliente_prev)
    await db_session.flush()

    reserva_prev = Reserva(
        id_cliente=cliente_prev.id_cliente,
        fecha_retiro=fecha_mes_anterior,
        fecha_devolucion=fecha_mes_anterior + timedelta(days=3),
        estado_reserva="en_arriendo",
    )
    db_session.add(reserva_prev)
    await db_session.flush()

    db_session.add(
        DetalleReserva(
            id_reserva=reserva_prev.id_reserva,
            id_equipo=sample_equipment.id_equipo,
        )
    )
    await db_session.commit()

    # Consultar métricas consolidadas
    r_dash = await client.get(
        "/api/v1/admin/dashboard/metricas", headers=admin_headers
    )
    assert r_dash.status_code == 200
    dash = r_dash.json()

    # Serie mensual de 6 meses exactos
    serie = dash["serie_mensual"]
    assert len(serie) == 6
    assert serie[-1]["solicitudes"] >= 1
    assert serie[-1]["ingresos_pagados"] == 16000.0
    assert serie[-2]["solicitudes"] == 1
    assert serie[-2]["ingresos_proyectados"] == 24000.0  # 3 días * $8.000

    # Series semanal (6 semanas) y diaria (7 días)
    expected_keys = {
        "clave",
        "etiqueta",
        "rango",
        "solicitudes",
        "canceladas",
        "ingresos_pagados",
        "ingresos_proyectados",
    }
    serie_semanal = dash["serie_semanal"]
    assert len(serie_semanal) == 6
    assert serie_semanal[-1]["solicitudes"] >= 1
    assert serie_semanal[-1]["ingresos_pagados"] == 16000.0
    assert serie_semanal[-1]["ingresos_proyectados"] >= 16000.0
    for punto in serie_semanal:
        assert expected_keys <= punto.keys()

    serie_diaria = dash["serie_diaria"]
    assert len(serie_diaria) == 7
    assert serie_diaria[-1]["solicitudes"] >= 1
    assert serie_diaria[-1]["ingresos_pagados"] == 16000.0
    assert serie_diaria[-1]["ingresos_proyectados"] >= 16000.0
    for punto in serie_diaria:
        assert expected_keys <= punto.keys()

    assert "variacion_semanal_pct" in dash
    assert "variacion_diaria_pct" in dash

    # Resumen del mes actual y variación
    resumen_mes = dash["resumen_mes_actual"]
    assert resumen_mes["solicitudes"] >= 1
    assert resumen_mes["solicitudes_mes_anterior"] == 1
    assert "variacion_solicitudes_pct" in resumen_mes
    assert resumen_mes["base_ingresos"] == "pagados"
    assert resumen_mes["ingresos_actual"] == 16000.0

    # Top equipos
    top = dash["top_equipos"]
    assert len(top) >= 1
    assert top[0]["id_equipo"] == sample_equipment.id_equipo
    assert top[0]["veces_arrendado"] == 2

    # Uso de inventario
    uso = dash["uso_inventario"]
    assert uso["stock_total"] == 2
    assert uso["unidades_comprometidas"] == 2
    assert uso["unidades_en_arriendo"] == 1
    assert uso["tasa_uso_pct"] == 100.0


async def test_detalle_ingresos_desde_noviembre_2026_mensual_semanal_y_diario(
    client: httpx.AsyncClient,
    db_session: AsyncSession,
    sample_equipment: Equipo,
    admin_headers: dict[str, str],
):
    """RF 009: El detalle histórico parte en Nov 2026 y desglosa por año, mes, semana y todos los días."""
    cliente = Cliente(
        nombre="Cliente Histórico",
        correo="historico@ejemplo.cl",
        telefono="+56911112222",
    )
    db_session.add(cliente)
    await db_session.flush()

    # 1. Reserva activa el 15-Nov-2026 (2 días * $8.000 = $16.000 proyectado) + Pago $10.000
    res_nov = Reserva(
        id_cliente=cliente.id_cliente,
        fecha_retiro=datetime(2026, 11, 15, 12, 0, 0, tzinfo=timezone.utc),
        fecha_devolucion=datetime(2026, 11, 17, 12, 0, 0, tzinfo=timezone.utc),
        estado_reserva="confirmada",
    )
    db_session.add(res_nov)
    await db_session.flush()
    db_session.add(
        DetalleReserva(id_reserva=res_nov.id_reserva, id_equipo=sample_equipment.id_equipo)
    )
    db_session.add(
        Pago(
            id_reserva=res_nov.id_reserva,
            monto_pagado=10000,
            fecha_pago=datetime(2026, 11, 15, 15, 0, 0, tzinfo=timezone.utc),
            metodo_pago="transferencia",
        )
    )

    # 2. Reserva cancelada el 20-Nov-2026 -> NO debe sumar en proyectados
    res_cancel = Reserva(
        id_cliente=cliente.id_cliente,
        fecha_retiro=datetime(2026, 11, 20, 12, 0, 0, tzinfo=timezone.utc),
        fecha_devolucion=datetime(2026, 11, 22, 12, 0, 0, tzinfo=timezone.utc),
        estado_reserva="cancelada",
    )
    db_session.add(res_cancel)
    await db_session.flush()
    db_session.add(
        DetalleReserva(id_reserva=res_cancel.id_reserva, id_equipo=sample_equipment.id_equipo)
    )

    # 3. Reserva activa el 10-Dic-2026 (3 días * $8.000 = $24.000 proyectado)
    res_dic = Reserva(
        id_cliente=cliente.id_cliente,
        fecha_retiro=datetime(2026, 12, 10, 12, 0, 0, tzinfo=timezone.utc),
        fecha_devolucion=datetime(2026, 12, 13, 12, 0, 0, tzinfo=timezone.utc),
        estado_reserva="pendiente",
    )
    db_session.add(res_dic)
    await db_session.flush()
    db_session.add(
        DetalleReserva(id_reserva=res_dic.id_reserva, id_equipo=sample_equipment.id_equipo)
    )
    await db_session.commit()

    # Consultar Noviembre 2026
    r_nov = await client.get(
        "/api/v1/admin/dashboard/ingresos?anio=2026&mes=11",
        headers=admin_headers,
    )
    assert r_nov.status_code == 200
    nov = r_nov.json()
    assert nov["fecha_inicio_historico"] == "2026-11-01"
    assert nov["meses_disponibles"] == [11, 12]
    assert len(nov["por_mes"]) == 2
    assert len(nov["por_dia"]) == 30

    dia_15 = nov["por_dia"][14]
    assert dia_15["fecha"] == "2026-11-15"
    assert dia_15["ingresos_pagados"] == 10000.0
    assert dia_15["ingresos_proyectados"] == 16000.0

    dia_20 = nov["por_dia"][19]
    assert dia_20["fecha"] == "2026-11-20"
    assert dia_20["ingresos_proyectados"] == 0.0

    assert sum(s["ingresos_pagados"] for s in nov["por_semana"]) == nov["resumen_mes"]["ingresos_pagados"]
    assert sum(s["ingresos_proyectados"] for s in nov["por_semana"]) == nov["resumen_mes"]["ingresos_proyectados"]
    assert len(nov["movimientos_mes"]) == 1
    assert nov["movimientos_mes"][0]["cliente_nombre"] == "Cliente Histórico"
    assert nov["resumen_anual"]["por_metodo_pago"] == [
        {"metodo": "transferencia", "total": 10000.0, "transacciones": 1}
    ]
    assert nov["resumen_anual"]["ingresos_proyectados"] == 40000.0

    # Consultar Diciembre 2026 -> 31 días
    r_dic = await client.get(
        "/api/v1/admin/dashboard/ingresos?anio=2026&mes=12",
        headers=admin_headers,
    )
    assert r_dic.status_code == 200
    dic = r_dic.json()
    assert len(dic["por_dia"]) == 31
    assert dic["resumen_mes"]["ingresos_proyectados"] == 24000.0

    # Consultar año 2027 -> 12 meses disponibles y 31 días en enero
    r_2027 = await client.get(
        "/api/v1/admin/dashboard/ingresos?anio=2027&mes=1",
        headers=admin_headers,
    )
    assert r_2027.status_code == 200
    y27 = r_2027.json()
    assert y27["meses_disponibles"] == list(range(1, 13))
    assert len(y27["por_mes"]) == 12
    assert len(y27["por_dia"]) == 31


# ── Validación de Contrato SDD y Green Software ──────────────────────────────

async def test_contrato_openapi_y_health_green(client: httpx.AsyncClient):
    """SDD + Green Software: OpenAPI válido con todos los endpoints y healthcheck."""
    r_health = await client.get("/api/v1/health")
    assert r_health.status_code == 200
    health = r_health.json()
    assert health["status"] == "ok"
    assert "orjson" in health["green_features"]["json_serializer"]

    r_spec = await client.get("/api/v1/openapi.json")
    assert r_spec.status_code == 200
    spec = r_spec.json()
    paths = set(spec["paths"].keys())
    expected_paths = {
        "/api/v1/health",
        "/api/v1/categorias",
        "/api/v1/equipos",
        "/api/v1/equipos/{id_equipo}",
        "/api/v1/equipos/{id_equipo}/disponibilidad",
        "/api/v1/cotizaciones",
        "/api/v1/reservas",
        "/api/v1/admin/auth/login",
        "/api/v1/admin/auth/me",
        "/api/v1/admin/categorias",
        "/api/v1/admin/equipos",
        "/api/v1/admin/reservas",
        "/api/v1/admin/reservas/{id_reserva}/estado",
        "/api/v1/admin/pagos",
        "/api/v1/admin/dashboard/metricas",
        "/api/v1/admin/dashboard/ingresos",
    }
    missing = expected_paths - paths
    assert not missing, f"Rutas faltantes en el contrato OpenAPI: {missing}"
