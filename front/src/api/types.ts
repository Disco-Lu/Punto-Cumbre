/**
 * Tipos de datos TypeScript sincronizados con los esquemas Pydantic del Backend FastAPI.
 */

export interface Categoria {
  id_categoria: number
  nombre_categoria: string
  descripcion: string | null
  id_admin: number
}

export interface CategoriaCreate {
  nombre_categoria: string
  descripcion?: string | null
  id_admin: number
}

export interface Equipo {
  id_equipo: number
  id_categoria: number
  nombre_equipo: string
  caracteristicas: string
  precio_arriendo: number
  cantidad: number
  id_admin: number
  categoria?: Categoria | null
}

export interface EquipoCreate {
  id_categoria: number
  nombre_equipo: string
  caracteristicas: string
  precio_arriendo: number
  cantidad: number
  id_admin: number
}

export interface EquipoUpdate {
  id_categoria?: number
  nombre_equipo?: string
  caracteristicas?: string
  precio_arriendo?: number
  cantidad?: number
}

export interface DisponibilidadResponse {
  id_equipo: number
  cantidad_total: number
  cantidad_reservada: number
  cantidad_disponible: number
  esta_disponible: boolean
}

export interface Cliente {
  id_cliente: number
  nombre: string
  correo: string
  telefono: string
  fecha_registro: string
}

export type EstadoReserva =
  | "pendiente"
  | "confirmada"
  | "en_arriendo"
  | "devuelta"
  | "cancelada"

export interface DetalleReserva {
  id_detalle: number
  id_reserva: number
  id_equipo: number
  equipo?: Equipo | null
}

export interface ReservaConDetalles {
  id_reserva: number
  id_cliente: number
  fecha_retiro: string
  fecha_devolucion: string
  estado_reserva: EstadoReserva
  cliente?: Cliente | null
  detalles: DetalleReserva[]
}

export interface SolicitudCotizacionRequest {
  nombre_cliente: string
  correo_cliente: string
  telefono_cliente: string
  fecha_retiro: string
  fecha_devolucion: string
  equipos_ids: number[]
}

export interface EquipoCotizadoItem {
  id_equipo: number
  nombre_equipo: string
  precio_arriendo_dia: number
}

export interface ResumenCotizacionResponse {
  id_cotizacion: number
  id_reserva: number
  estado_cotizacion: string
  fecha_solicitud: string
  cliente: {
    id_cliente: number
    nombre: string
    correo: string
    telefono: string
  }
  arriendo: {
    fecha_retiro: string
    fecha_devolucion: string
    total_dias: number
    equipos: EquipoCotizadoItem[]
    total_estimado: number
  }
}

export interface AdminLoginRequest {
  username: string
  password: string
}

export interface AdminLoginResponse {
  access_token: string
  token_type: string
  expires_in: number
}

export interface AdminProfile {
  id_admin: number
  username: string
}

export interface PuntoMensualDashboard {
  mes: string
  etiqueta: string
  solicitudes: number
  canceladas: number
  ingresos_pagados: number
  ingresos_proyectados: number
}

export interface PuntoTemporalSolicitudes {
  clave: string
  etiqueta: string
  rango: string
  solicitudes: number
  canceladas: number
  ingresos_pagados: number
  ingresos_proyectados: number
}

export interface ResumenMesActual {
  mes_etiqueta: string
  solicitudes: number
  solicitudes_mes_anterior: number
  variacion_solicitudes_pct: number | null
  ingresos_pagados: number
  ingresos_proyectados: number
  base_ingresos: "pagados" | "proyectados"
  ingresos_actual: number
  ingresos_anterior: number
  variacion_ingresos_pct: number | null
}

export interface TopEquipoDashboard {
  id_equipo: number
  nombre_equipo: string
  veces_arrendado: number
  stock_actual: number
}

export interface UsoInventarioDashboard {
  stock_total: number
  unidades_comprometidas: number
  unidades_en_arriendo: number
  tasa_uso_pct: number
}

export interface MetricasDashboard {
  resumen_reservas: {
    total: number
    por_estado: Record<EstadoReserva, number>
  }
  finanzas: {
    total_ingresos: number
    transacciones_count: number
  }
  catalogo: {
    total_equipos: number
    stock_total_unidades: number
    total_categorias: number
  }
  clientes: {
    total_registrados: number
  }
  ultimas_reservas: Array<{
    id_reserva: number
    cliente_nombre: string
    cliente_correo: string
    fecha_retiro: string
    fecha_devolucion: string
    estado_reserva: EstadoReserva
  }>
  serie_mensual: PuntoMensualDashboard[]
  serie_semanal: PuntoTemporalSolicitudes[]
  serie_diaria: PuntoTemporalSolicitudes[]
  variacion_semanal_pct: number | null
  variacion_diaria_pct: number | null
  resumen_mes_actual: ResumenMesActual
  top_equipos: TopEquipoDashboard[]
  uso_inventario: UsoInventarioDashboard
}

export interface MetodoPagoResumen {
  metodo: string
  total: number
  transacciones: number
}

export interface IngresoMensualItem {
  mes: number
  clave: string
  etiqueta: string
  ingresos_pagados: number
  ingresos_proyectados: number
  transacciones_count: number
  reservas_count: number
}

export interface IngresoSemanalItem {
  semana_num: number
  clave: string
  etiqueta: string
  rango: string
  fecha_inicio: string
  fecha_fin: string
  ingresos_pagados: number
  ingresos_proyectados: number
  transacciones_count: number
  reservas_count: number
}

export interface IngresoDiarioItem {
  fecha: string
  dia: number
  dia_semana: string
  etiqueta: string
  ingresos_pagados: number
  ingresos_proyectados: number
  transacciones_count: number
  reservas_count: number
}

export interface MovimientoPagoItem {
  id_pago: number
  id_reserva: number
  cliente_nombre: string
  fecha_pago: string
  monto_pagado: number
  metodo_pago: string
}

export interface DetalleIngresosResponse {
  fecha_inicio_historico: string
  anios_disponibles: number[]
  anio_seleccionado: number
  mes_seleccionado: number
  meses_disponibles: number[]
  resumen_anual: {
    ingresos_pagados: number
    ingresos_proyectados: number
    transacciones_count: number
    reservas_count: number
    ticket_promedio: number
    por_metodo_pago: MetodoPagoResumen[]
  }
  resumen_mes: {
    mes: number
    etiqueta: string
    ingresos_pagados: number
    ingresos_proyectados: number
    transacciones_count: number
    reservas_count: number
    ticket_promedio: number
    dias_con_movimiento: number
    total_dias_mes: number
    mejor_dia: {
      fecha: string
      etiqueta: string
      monto: number
    } | null
  }
  por_mes: IngresoMensualItem[]
  por_semana: IngresoSemanalItem[]
  por_dia: IngresoDiarioItem[]
  movimientos_mes: MovimientoPagoItem[]
}

export interface ApiError {
  detail: string
}
