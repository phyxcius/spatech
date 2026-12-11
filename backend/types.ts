export const RUBROS = [
  'TRANSPORTE',
  'TURISMO',
  'HOTEL',
  'RESTAURANTE',
  'FARMACIA',
  'CASA_CAMBIO',
] as const;

export type Rubro = (typeof RUBROS)[number];

export const ESTADOS_PEDIDO = [
  'PENDIENTE_CONFIRMACION',
  'CONFIRMADO_PREPARACION',
  'ENTREGADO_PAGADO',
  'CANCELADO',
] as const;

export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

export const METODOS_PAGO = ['Yape', 'Plin', 'TAPP', 'Efectivo', 'Tarjeta'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

export type TappTipoId = 'alias' | 'dni' | 'ruc' | 'telefono';
export type TappProveedorAcceso = 'gmoney' | 'niubiz_tapp' | 'kasnet' | 'otro';

export interface TappIntegrationPreset {
  negocio: {
    nombre: string;
    rubro_detectado: string;
    tapp_id_configurado: string;
  };
  tapp_integration: {
    metodo_principal: 'request_to_pay' | 'qr_dinamico' | 'cobro_recurrente';
    tiempo_expiracion_solicitud: string;
    limite_monto_sugerido: number;
    mensajes_cliente: {
      solicitud_enviada: string;
      pago_confirmado: string;
    };
  };
}

export const METODOS_RECARGA = ['Yape', 'Plin', 'Transferencia'] as const;
export type MetodoRecarga = (typeof METODOS_RECARGA)[number];

export const TIPOS_LEDGER = [
  'RECARGA',
  'AJUSTE',
  'RETENCION',
  'LIBERACION',
  'COMISION',
  'CREDITO_REFERIDO',
  'INGRESO_PLATAFORMA',
] as const;

export type TipoLedger = (typeof TIPOS_LEDGER)[number];

export const ESTADOS_REGLA = ['ACTIVO', 'INCUMPLIMIENTO', 'ESTAFA'] as const;
export type EstadoRegla = (typeof ESTADOS_REGLA)[number];

export type OficioTipoTarifa =
  | 'por_hora'
  | 'por_proyecto_cotizacion'
  | 'por_prenda'
  | 'por_servicio_fijo'
  | 'por_dia';

export type OficioTipoDato = 'texto' | 'numero' | 'seleccion' | 'booleano';

export interface OficioAtributoClave {
  clave: string;
  etiqueta: string;
  tipo_dato: OficioTipoDato;
  opciones?: string[];
}

export interface OficioNormalizado {
  oficio_id: string;
  nombre_oficial: string;
  macro_categoria: string;
  sinonimos: string[];
  modalidades_disponibles: string[];
  tipo_tarifa_sugerida: OficioTipoTarifa;
  atributos_clave: OficioAtributoClave[];
  etiquetas_busqueda: string[];
  rubro_base?: Rubro;
  generado_por?: 'semilla_universal' | 'gemini' | 'ia_universal_local';
  uso_count?: number;
}

export interface AiCampoEspecifico {
  key: string;
  label: string;
  tipo: 'text' | 'number' | 'select' | 'boolean';
  placeholder: string;
  unidad?: string;
  opciones?: string[];
}

export interface AiModuloOperativo {
  id: string;
  titulo: string;
  descripcion: string;
  tipo_herramienta:
    | 'CALCULADORA_MEDIDAS'
    | 'COTIZADOR_VOLUMEN'
    | 'CHECKIN_CUPO'
    | 'POSTULACIONES'
    | 'COMANDA_COCINA'
    | 'RECETARIO_STOCK'
    | 'INFO';
}

export interface AiCatalogoItemSugerido {
  nombre: string;
  descripcion: string;
  precio_centavos: number;
  unidad_medida: string;
  stock: number;
  duracion_min?: number;
  atributos?: Record<string, string>;
}

export interface AiBusinessPanelSchema {
  rubro_base: Rubro;
  rubro_usuario: string;
  rubro_titulo: string;
  macro_categoria?: string;
  oficio_especifico?: string;
  oficio_id?: string;
  sinonimos?: string[];
  tipo_tarifa_sugerida?: OficioTipoTarifa;
  subtitulo_panel: string;
  badge_panel: string;
  tema_color: {
    primaryHex: string;
    accentHex: string;
  };
  terminologia: {
    clienteLabel: string;
    pedidoLabel: string;
    catalogoLabel: string;
    nuevoItemBtn: string;
  };
  unidades_medida: string[];
  campos_especificos: AiCampoEspecifico[];
  modulos_panel: AiModuloOperativo[];
  catalogo_inicial: AiCatalogoItemSugerido[];
  generado_por: 'gemini' | 'ia_estatico';
  updated_at: string;
}

export interface NegocioRow {
  id: number;
  codigo: string;
  rubro: Rubro;
  nombre: string;
  telefono: string;
  descripcion: string;
  lat: number;
  lng: number;
  zona: string;
  en_linea: number;
  activo: number;
  saldo: number;
  saldo_retenido: number;
  calificacion: number;
  horario_apertura?: string;
  horario_cierre?: string;
  abierto_24h?: number;
  metodos_pago_aceptados?: string;
  auto_aceptar_pedidos?: number;
  alerta_voz_activa?: number;
  tarifa_minima_centavos?: number;
  radio_cobertura_km?: number;
  tipo_persona?: 'NATURAL' | 'JURIDICA';
  documento_tipo?: 'DNI' | 'RUC';
  documento_numero?: string | null;
  razon_social?: string | null;
  tipo_negocio?: string;
  macro_categoria?: string;
  oficio_especifico?: string;
  oficio_id?: string | null;
  modalidades_venta?: string;
  panel_ia_json?: string | null;
  estado_regla?: EstadoRegla;
  motivo_estado?: string | null;
  mp_public_key?: string | null;
  mp_access_token?: string | null;
  yape_numero?: string | null;
  plin_numero?: string | null;
  banco_nombre?: string | null;
  banco_titular?: string | null;
  banco_cuenta?: string | null;
  banco_cci?: string | null;
  tapp_id?: string | null;
  tapp_tipo_id?: TappTipoId | null;
  tapp_verificado_bcrp?: number;
  tapp_proveedor_acceso?: TappProveedorAcceso | null;
  tapp_proveedor_api_key?: string | null;
  beta_catalog_seeded?: number;
  catalogo_limpiado_manual?: number;
  created_at: string;
}

export interface ReglaComisionRow {
  rubro: Rubro;
  porcentaje_plataforma: number;
  porcentaje_referido: number;
  updated_at: string;
}

export interface PedidoRow {
  id: number;
  codigo: string;
  negocio_id: number;
  referido_negocio_id: number | null;
  promotor_codigo: string | null;
  categoria: Rubro;
  servicio_id: number | null;
  unidad_id: number | null;
  item_nombre: string;
  transcripcion: string;
  monto_centavos: number;
  metodo_pago: string;
  estado: EstadoPedido;
  cliente_nombre: string;
  cliente_telefono: string;
  cliente_documento_tipo?: 'DNI' | 'RUC' | 'EXTRANJERO' | null;
  cliente_documento_numero?: string | null;
  cliente_documento_verificado?: number;
  cliente_direccion_fiscal?: string | null;
  comprobante_tipo?: 'BOLETA' | 'FACTURA' | 'RECIBO' | null;
  comprobante_serie?: string | null;
  comprobante_numero?: string | null;
  comprobante_emitido_at?: string | null;
  comprobante_hash?: string | null;
  comprobante_sunat_estado?: string | null;
  origen_texto: string | null;
  destino_texto: string | null;
  origen_lat: number | null;
  origen_lng: number | null;
  destino_lat?: number | null;
  destino_lng?: number | null;
  conductor_lat?: number | null;
  conductor_lng?: number | null;
  unidad_lat?: number | null;
  unidad_lng?: number | null;
  distancia_km: number | null;
  eta_min: number | null;
  fecha_hora_reserva: string | null;
  pin_hash: string;
  pin_salt: string;
  pin_cifrado: string | null;
  intentos_pin: number;
  pin_bloqueado: number;
  pin_validado?: number;
  pin_validado_at?: string | null;
  viaje_etapa?: 'HACIA_PASAJERO' | 'EN_RUTA_DESTINO' | 'LLEGADO_DESTINO' | 'FINALIZADO' | null;
  comision_plataforma_centavos: number;
  comision_referido_centavos: number;
  comision_retenida_centavos: number;
  contraoferta_centavos: number | null;
  motivo_cancelacion: string | null;
  pago_gateway?: string | null;
  pago_referencia?: string | null;
  pago_estado?: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export class HttpError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
