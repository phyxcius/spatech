import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BadgeCheck,
  BedDouble,
  Bell,
  BellRing,
  Calendar,
  Camera,
  CarFront,
  Check,
  CheckCircle2,
  ClipboardList,
  Compass,
  Crosshair,
  FileCheck2,
  Flag,
  Gauge,
  History,
  Image as ImageIcon,
  KeyRound,
  ListChecks,
  LogOut,
  MapPin,
  MessageCircle,
  Navigation,
  Pencil,
  Phone,
  Plane,
  Plus,
  Power,
  Printer,
  RefreshCw,
  Route,
  Send,
  Settings,
  Star,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, ApiError, playLuxuryChime, speakSpanish } from '../lib/api.ts';
import { buildClientFallbackPanelForRubro } from '../lib/aiPanelBuilder.ts';
import { haversineKm } from '../lib/cuscoMarkets.ts';
import {
  enableFcmPushNotifications,
  getFcmStatus,
  notifyOrderPaidViaServiceWorker,
  subscribeFcmStatus,
  subscribeOrderPaidEvents,
  type FcmPushState,
} from '../lib/fcmPush.ts';
import { subscribeFirebaseRtdbPath } from '../lib/firebaseRtdb.ts';
import { useI18n } from '../lib/i18n.tsx';
import { compressCatalogImageFile, isSafePhotoUrl } from '../lib/imageUpload.ts';
import {
  playInDriveNotificationSound,
  playWhatsAppNotificationSound,
} from '../lib/notificationSounds.ts';
import { emitCenterNotification } from '../lib/notifications.ts';
import { mapOficioAtributosToCampos } from '../lib/oficiosUniversal.ts';
import {
  formatPeruLookupError,
  type PeruDocumentLookupResult,
} from '../lib/peruDocs.ts';
import {
  BUSINESS_CATEGORIES,
  ESTADO_LABELS,
  formatSoles,
  RUBRO_LABELS,
  SALE_MODALITIES,
  type AiBusinessPanelSchema,
  type BusinessChatThread,
  type ComprobanteElectronico,
  type DirectorioNegocio,
  type MetodoPago,
  type MetodoRecarga,
  type OficioNormalizado,
  type PedidoNegocio,
  type Rubro,
} from '../types.ts';
import { OficioAutocomplete } from './OficioAutocomplete.tsx';
import { AiBusinessBuilder, AiDynamicToolsBar } from './AiBusinessBuilder.tsx';
import { BusinessConfigTab } from './BusinessConfigTab.tsx';
import { CuscoGeoMap, type GeoMapPin } from './CuscoGeoMap.tsx';
import {
  ColectivoSeatControl,
  EmergencyDispatchCenter,
  PinKeypadCard,
} from './DispatchAndRouteModules.tsx';
import { DynamicRubroFields, PerforatedTicketSummary } from './DynamicRubroFields.tsx';
import { ElectronicInvoiceModal } from './ElectronicInvoiceModal.tsx';
import { BusinessRollerBox, type BusinessRollerItem } from './BusinessRollerBox.tsx';
import {
  ExecutiveKpiStrip,
  type ExecutiveMetricItem,
} from './RevolutMerchantSwitcher.tsx';

type BizTab =
  | 'NUEVOS'
  | 'CHATS'
  | 'EN_CURSO'
  | 'HISTORIAL'
  | 'REFERIDOS'
  | 'RUTAS_SOS'
  | 'CONFIGURACION'
  | 'GESTION';

interface NegocioSession {
  token: string;
  negocioId: number;
  nombre: string;
  codigo: string;
  rubro: Rubro;
}

interface ResumenData {
  negocio: {
    id: number;
    codigo: string;
    rubro: Rubro;
    nombre: string;
    telefono?: string;
    descripcion?: string;
    zona: string;
    lat?: number;
    lng?: number;
    en_linea: boolean;
    horario_apertura?: string;
    horario_cierre?: string;
    abierto_24h?: boolean | number;
    metodos_pago_aceptados?: string;
    auto_aceptar_pedidos?: boolean | number;
    alerta_voz_activa?: boolean | number;
    tarifa_minima_centavos?: number;
    radio_cobertura_km?: number;
    tipo_persona?: 'NATURAL' | 'JURIDICA';
    documento_tipo?: 'DNI' | 'RUC';
    documento_numero?: string;
    razon_social?: string;
    tipo_negocio?: string;
    modalidades_venta?: string[];
    panel_ia?: AiBusinessPanelSchema | null;
    mp_public_key?: string;
    mp_yape_configurado?: boolean;
    mp_access_token_masked?: string;
    yape_numero?: string;
    plin_numero?: string;
    banco_nombre?: string;
    banco_titular?: string;
    banco_cuenta?: string;
    banco_cci?: string;
    saldo: number;
    saldo_retenido: number;
    saldo_libre: number;
  };
  regla_comision: {
    porcentaje_plataforma: number;
    porcentaje_referido: number;
  };
  movimientos: Array<{
    id: number;
    tipo: string;
    monto_centavos: number;
    retenido_delta_centavos: number;
    saldo_posterior_centavos: number;
    referencia: string;
    motivo: string | null;
    created_at: string;
  }>;
  recargas: Array<{
    id: number;
    monto_centavos: number;
    metodo: string;
    codigo_operacion: string;
    estado: string;
    motivo_rechazo: string | null;
    created_at: string;
  }>;
  servicios: Array<{
    id: number;
    nombre: string;
    descripcion?: string;
    foto_url?: string | null;
    precio_centavos: number;
    unidad_medida?: string;
    atributos?: Record<string, string> | null;
    stock: number;
    disponible: number;
  }>;
  unidades: Array<{
    id: number;
    conductor_nombre: string;
    placa: string;
    modelo: string;
    color?: string;
    lat?: number;
    lng?: number;
    calificacion?: number;
    tarifa_base_centavos?: number;
    tarifa_km_centavos?: number;
    estado: string;
    certificada: number;
  }>;
  tasas: Array<{
    id: number;
    moneda_origen: string;
    moneda_destino: string;
    tasa_compra: number;
    tasa_venta: number;
  }>;
  chats_sin_leer?: number;
  facturacion_apisperu_activa?: boolean;
  referidos_stats?: {
    acreditado_centavos: number;
    pendiente_centavos: number;
    aceptados_count: number;
    completados_count: number;
  };
}

const RUBRO_PANEL_THEME: Record<
  Rubro,
  {
    badge: string;
    cardBg: string;
    tileBg: string;
    accentText: string;
    activeTab: string;
    primaryBtn: string;
  }
> = {
  TRANSPORTE: {
    badge: 'Panel Taxista · Movilidad Cusco',
    cardBg: 'glass-card-elevated',
    tileBg: 'border-[#041E42]/10 dark:border-white/10 bg-white/60 dark:bg-[#18241A]',
    accentText: 'text-[#8C7330] dark:text-[#C8AE5E]',
    activeTab: 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] border-[#041E42] dark:border-[#A6904B] chuspa-tactile-btn',
    primaryBtn: 'bg-[#F6C700] dark:bg-[#A6904B] text-[#041E42] dark:text-[#0E150F] hover:bg-[#E4B800] dark:hover:bg-[#917C3D] border border-[#D9B000] dark:border-[#8C7330] chuspa-tactile-btn',
  },
  FARMACIA: {
    badge: 'Panel Botica 24h · Salud & Atención',
    cardBg: 'glass-card-elevated',
    tileBg: 'border-[#041E42]/10 dark:border-white/10 bg-white/60 dark:bg-[#18241A]',
    accentText: 'text-[#16A34A] dark:text-[#4ADE80]',
    activeTab: 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] border-[#041E42] dark:border-[#A6904B] chuspa-tactile-btn',
    primaryBtn: 'bg-[#16A34A] text-white hover:bg-[#15803D] chuspa-tactile-btn',
  },
  RESTAURANTE: {
    badge: 'Panel Comercio & Gastronomía',
    cardBg: 'glass-card-elevated',
    tileBg: 'border-[#041E42]/10 dark:border-white/10 bg-white/60 dark:bg-[#18241A]',
    accentText: 'text-[#8C7330] dark:text-[#C8AE5E]',
    activeTab: 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] border-[#041E42] dark:border-[#A6904B] chuspa-tactile-btn',
    primaryBtn: 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] hover:bg-[#0A2B5C] dark:hover:bg-[#917C3D] chuspa-tactile-btn',
  },
  TURISMO: {
    badge: 'Panel Turismo VIP · Guías Cusco',
    cardBg: 'glass-card-elevated',
    tileBg: 'border-[#041E42]/10 dark:border-white/10 bg-white/60 dark:bg-[#18241A]',
    accentText: 'text-[#1D56F0] dark:text-[#60A5FA]',
    activeTab: 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] border-[#041E42] dark:border-[#A6904B] chuspa-tactile-btn',
    primaryBtn: 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] hover:bg-[#0A2B5C] dark:hover:bg-[#917C3D] chuspa-tactile-btn',
  },
  HOTEL: {
    badge: 'Panel Hotelería & Hospedaje',
    cardBg: 'glass-card-elevated',
    tileBg: 'border-[#041E42]/10 dark:border-white/10 bg-white/60 dark:bg-[#18241A]',
    accentText: 'text-[#8C7330] dark:text-[#C8AE5E]',
    activeTab: 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] border-[#041E42] dark:border-[#A6904B] chuspa-tactile-btn',
    primaryBtn: 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] hover:bg-[#0A2B5C] dark:hover:bg-[#917C3D] chuspa-tactile-btn',
  },
  CASA_CAMBIO: {
    badge: 'Panel Mesa de Cambio · Divisas',
    cardBg: 'glass-card-elevated',
    tileBg: 'border-[#041E42]/10 dark:border-white/10 bg-white/60 dark:bg-[#18241A]',
    accentText: 'text-[#16A34A] dark:text-[#4ADE80]',
    activeTab: 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] border-[#041E42] dark:border-[#A6904B] chuspa-tactile-btn',
    primaryBtn: 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] hover:bg-[#0A2B5C] dark:hover:bg-[#917C3D] chuspa-tactile-btn',
  },
};

const DEMO_ACCESS_GUIDE: Array<{ codigo: string; rubro: string; pin: string; nota: string }> = [
  { codigo: 'NEG-TX-01', rubro: 'Transporte VIP', pin: '2468', nota: 'Con saldo y unidades' },
  { codigo: 'NEG-TX-02', rubro: 'Transporte', pin: '1357', nota: 'Saldo S/ 0.00 (prueba 402)' },
  { codigo: 'NEG-RC-01', rubro: 'Alquiler Autos 4x4', pin: '4321', nota: 'Andes Rent a Car CUZ' },
  { codigo: 'NEG-TU-01', rubro: 'Turismo & Atracciones', pin: '3691', nota: 'Guías Machu Picchu' },
  { codigo: 'NEG-VU-01', rubro: 'Vuelos & Paquetes', pin: '8520', nota: 'Cusco Sky & Paquetes' },
  { codigo: 'NEG-HO-01', rubro: 'Hotel (Booking)', pin: '9513', nota: 'Palacio Nazarenas · Suites' },
  { codigo: 'NEG-RE-01', rubro: 'Restaurante', pin: '5792', nota: 'Alta cocina cusqueña' },
  { codigo: 'NEG-FA-01', rubro: 'Farmacia', pin: '7531', nota: 'Botica 24h Soroche' },
  { codigo: 'NEG-CC-01', rubro: 'Casa de Cambio', pin: '7419', nota: 'Tasas USD / EUR' },
];

const BIZ_SESSION_STORAGE_KEY = 'lachuspa_biz_session_v1';
const BIZ_TAB_STORAGE_KEY = 'lachuspa_biz_tab_v1';

interface BizWorkflowDraft {
  tab?: BizTab;
  authMode?: 'LOGIN' | 'REGISTER';
  driverSubTab?: 'SOLICITUDES' | 'DESEMPENO';
  multiQuery?: string;
  multiRubro?: string;
}

function readBizDualJson<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw =
      window.sessionStorage.getItem(key) || window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeBizDualJson(key: string, value: unknown): void {
  const payload = JSON.stringify(value);
  try {
    window.sessionStorage.setItem(key, payload);
  } catch {
    // ignore storage errors
  }
  try {
    window.localStorage.setItem(key, payload);
  } catch {
    // ignore storage errors
  }
}

function removeBizDualStorage(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function readPersistedBizSession(): NegocioSession | null {
  const parsed = readBizDualJson<NegocioSession>(BIZ_SESSION_STORAGE_KEY);
  return parsed && typeof parsed.token === 'string' && parsed.negocioId ? parsed : null;
}

export const BusinessPanel: React.FC = () => {
  const { t } = useI18n();
  const initialBizDraft = useMemo(
    () => readBizDualJson<BizWorkflowDraft>(BIZ_TAB_STORAGE_KEY) || {},
    []
  );
  const [directorio, setDirectorio] = useState<DirectorioNegocio[]>([]);
  const [session, setSession] = useState<NegocioSession | null>(() => readPersistedBizSession());
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER'>(() =>
    initialBizDraft.authMode === 'REGISTER' ? 'REGISTER' : 'LOGIN'
  );
  const [loginCodigo, setLoginCodigo] = useState('NEG-TX-01');
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  // Registro de nuevo negocio multirubro con RUC/DNI + Categoría + Modalidades
  const [regRubro, setRegRubro] = useState<Rubro>('RESTAURANTE');
  const [regTipoPersona, setRegTipoPersona] = useState<'NATURAL' | 'JURIDICA'>('JURIDICA');
  const [regDocNumero, setRegDocNumero] = useState('');
  const [regRazonSocial, setRegRazonSocial] = useState('');
  const [regDocVerificado, setRegDocVerificado] = useState<PeruDocumentLookupResult | null>(null);
  const [regDocLoading, setRegDocLoading] = useState(false);
  const [regTipoNegocio, setRegTipoNegocio] = useState<string>(BUSINESS_CATEGORIES[0]);
  const [regMacroCategoria, setRegMacroCategoria] = useState<string>('');
  const [regOficioEspecifico, setRegOficioEspecifico] = useState<string>('');
  const [regOficioId, setRegOficioId] = useState<string>('');
  const [regSelectedOficio, setRegSelectedOficio] = useState<OficioNormalizado | null>(null);
  const [regModalidades, setRegModalidades] = useState<string[]>(['Unidad', 'Kilo']);
  const [regNombre, setRegNombre] = useState('');
  const [regTelefono, setRegTelefono] = useState('');
  const [regZona, setRegZona] = useState('Centro Histórico, Cusco');
  const [regLat, setRegLat] = useState<number>(-13.5167);
  const [regLng, setRegLng] = useState<number>(-71.9788);
  const [regGpsStatus, setRegGpsStatus] = useState<'idle' | 'loading' | 'live' | 'denied'>('idle');
  const [regPin, setRegPin] = useState('');
  const [regPanelIa, setRegPanelIa] = useState<AiBusinessPanelSchema | null>(null);

  const [tab, setTab] = useState<BizTab>(() => {
    const t = initialBizDraft.tab;
    return t === 'NUEVOS' ||
      t === 'CHATS' ||
      t === 'EN_CURSO' ||
      t === 'HISTORIAL' ||
      t === 'REFERIDOS' ||
      t === 'RUTAS_SOS' ||
      t === 'CONFIGURACION' ||
      t === 'GESTION'
      ? t
      : 'NUEVOS';
  });
  const [resumen, setResumen] = useState<ResumenData | null>(null);
  const [pedidos, setPedidos] = useState<PedidoNegocio[]>([]);
  const [pinInputs, setPinInputs] = useState<Record<number, string>>({});
  const [pinSubmittingId, setPinSubmittingId] = useState<number | null>(null);
  const [pinErrors, setPinErrors] = useState<Record<number, string | null>>({});
  const [acceptingOrderId, setAcceptingOrderId] = useState<number | null>(null);
  const [rejectingOrderId, setRejectingOrderId] = useState<number | null>(null);
  const [orderCardErrors, setOrderCardErrors] = useState<Record<number, string | null>>({});
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [invoiceModal, setInvoiceModal] = useState<{
    order?: PedidoNegocio;
    comprobante?: ComprobanteElectronico;
  } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [fcmState, setFcmState] = useState<FcmPushState>(() => getFcmStatus().state);
  const [fcmActivating, setFcmActivating] = useState(false);
  const seenPendingIdsRef = useRef<Set<number>>(new Set());
  const seenPaidOrderIdsRef = useRef<Set<number>>(new Set());
  const seededOrdersRef = useRef(false);
  const canNotifyIncomingRef = useRef(true);
  const arrivedTriggeredIdsRef = useRef<Set<number>>(new Set());
  const arrivalInFlightRef = useRef(false);
  const [arrivalModalOrder, setArrivalModalOrder] = useState<PedidoNegocio | null>(null);

  useEffect(() => subscribeFcmStatus((next) => setFcmState(next)), []);

  // Recarga modal
  const [recargaOpen, setRecargaOpen] = useState(false);
  const [recargaSoles, setRecargaSoles] = useState('100');
  const [recargaMetodo, setRecargaMetodo] = useState<MetodoRecarga>('Yape');
  const [recargaOpCode, setRecargaOpCode] = useState('');

  // Reservar referido & Canal Multiservicios B2B
  const [guias, setGuias] = useState<
    Array<{
      servicio_id: number;
      negocio_id: number;
      nombre: string;
      negocio_nombre: string;
      precio_centavos: number;
    }>
  >([]);
  const [multiServicios, setMultiServicios] = useState<
    Array<{
      servicio_id: number;
      servicio_nombre: string;
      servicio_descripcion?: string;
      precio_centavos: number;
      duracion_min?: number;
      unidad_medida?: string;
      negocio_id: number;
      negocio_codigo?: string;
      negocio_nombre: string;
      rubro: Rubro;
      tipo_negocio?: string;
      oficio_especifico?: string;
      zona?: string;
      calificacion?: number;
      telefono?: string;
      porcentaje_referido: number;
      comision_estimada_centavos: number;
    }>
  >([]);
  const [flotaTurismo, setFlotaTurismo] = useState<
    Array<{
      id: string;
      title: string;
      subtitle?: string;
      kind?: string;
      providerName?: string;
      zone?: string;
      capacity?: number;
      pricePen?: number;
    }>
  >([]);
  const [multiQuery, setMultiQuery] = useState(() => initialBizDraft.multiQuery || '');
  const [multiRubro, setMultiRubro] = useState<string>(() => initialBizDraft.multiRubro || 'TODOS');
  const [multiLoading, setMultiLoading] = useState(false);
  const [refGuiaKey, setRefGuiaKey] = useState('');
  const [refClienteNombre, setRefClienteNombre] = useState('');
  const [refClienteTelefono, setRefClienteTelefono] = useState('');
  const [refFechaHora, setRefFechaHora] = useState('Mañana · 07:30 AM');
  const [refMetodoPago, setRefMetodoPago] = useState<MetodoPago>('Efectivo');

  // Nuevo servicio catálogo + subida de fotos de cualquier tamaño
  const [newServNombre, setNewServNombre] = useState('');
  const [newServPrecioSoles, setNewServPrecioSoles] = useState('');
  const [newServDesc, setNewServDesc] = useState('');
  const [newServUnidadMedida, setNewServUnidadMedida] = useState('Unidad');
  const [newServCustomUnidad, setNewServCustomUnidad] = useState('');
  const [newServAtributos, setNewServAtributos] = useState<Record<string, string>>({});
  const [newServFotoUrl, setNewServFotoUrl] = useState('');
  const [newServFotoLoading, setNewServFotoLoading] = useState(false);
  const [newServFotoError, setNewServFotoError] = useState<string | null>(null);
  const [updatingServFotoId, setUpdatingServFotoId] = useState<number | null>(null);

  // Panel Especializado por Categoría (Hotel Booking / Agencia Atracciones & Vuelos / Alquiler de Autos 4x4)
  const [catHotelRoomType, setCatHotelRoomType] = useState<'Habitación Doble' | 'Suite Matrimonial' | 'Suite Familiar' | 'Suite Claustro'>('Habitación Doble');
  const [catHotelBeds, setCatHotelBeds] = useState('2 Camas / 2 Huéspedes');
  const [catHotelBreakfast, setCatHotelBreakfast] = useState(true);
  const [catHotelFreeCancel, setCatHotelFreeCancel] = useState(true);
  const [catHotelOxygen, setCatHotelOxygen] = useState(true);
  const [catHotelPrice, setCatHotelPrice] = useState('420');
  const [catTourMode, setCatTourMode] = useState<'ATRACCION' | 'VUELO'>('ATRACCION');
  const [catTourTitle, setCatTourTitle] = useState('Machu Picchu & Valle Sagrado');
  const [catTourDays, setCatTourDays] = useState('2');
  const [catTourItinerary, setCatTourItinerary] = useState('Día 1: Valle Sagrado y tren · Día 2: Ciudadela Machu Picchu con guía oficial');
  const [catTourFlightRoute, setCatTourFlightRoute] = useState('LIM → CUZ');
  const [catTourAirline, setCatTourAirline] = useState('LATAM Airlines');
  const [catTourCabin, setCatTourCabin] = useState('Económica + Equipaje');
  const [catTourPrice, setCatTourPrice] = useState('480');
  const [catFleetMode, setCatFleetMode] = useState<'RENT_A_CAR' | 'TRASLADO'>('RENT_A_CAR');
  const [catFleetModel, setCatFleetModel] = useState('Toyota Hilux 4x4 Automática');
  const [catFleetTransmission, setCatFleetTransmission] = useState('Automática · 4x4');
  const [catFleetPickup, setCatFleetPickup] = useState('Aeropuerto Cusco (CUZ)');
  const [catFleetPrice, setCatFleetPrice] = useState('290');
  const [catSaving, setCatSaving] = useState(false);

  // Chat sincronizado Cliente <-> Negocio + Notificaciones estilo WhatsApp
  const [chatThreads, setChatThreads] = useState<BusinessChatThread[]>([]);
  const [chatsUnreadTotal, setChatsUnreadTotal] = useState(0);
  const [activeChatUserId, setActiveChatUserId] = useState<number | null>(null);
  const [chatReplyText, setChatReplyText] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const seededChatMsgIdsRef = useRef(false);
  const seenClientMsgIdsRef = useRef<Set<number>>(new Set());

  // Modo Conductor (TRANSPORTE) & SUNAT (Otros rubros)
  const [driverSubTab, setDriverSubTab] = useState<'SOLICITUDES' | 'DESEMPENO'>(() =>
    initialBizDraft.driverSubTab === 'DESEMPENO' ? 'DESEMPENO' : 'SOLICITUDES'
  );
  const [activeUnitId, setActiveUnitId] = useState<number | null>(null);
  const [selectedRideOrder, setSelectedRideOrder] = useState<PedidoNegocio | null>(null);
  const [selectedBizOrder, setSelectedBizOrder] = useState<PedidoNegocio | null>(null);
  const [customCounterOpen, setCustomCounterOpen] = useState(false);
  const [customCounterSoles, setCustomCounterSoles] = useState('');
  const [driverGpsSending, setDriverGpsSending] = useState(false);
  const [sunatSendingId, setSunatSendingId] = useState<number | null>(null);
  const [movFilterMode, setMovFilterMode] = useState<'HOY' | 'MES' | 'HISTORICO'>('HOY');
  const [movSelectedDate, setMovSelectedDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const pinSectionRef = useRef<HTMLDivElement | null>(null);
  const tabContentRef = useRef<HTMLDivElement | null>(null);
  const inFlightWorkspaceRef = useRef(false);
  const debounceRefreshTimerRef = useRef<number | null>(null);
  const hasLoadedMultiRef = useRef(false);

  async function refreshDirectorio() {
    try {
      const res = await apiFetch<{ negocios?: DirectorioNegocio[] }>('/api/public/directorio');
      if (Array.isArray(res?.negocios)) {
        setDirectorio(res.negocios);
      }
    } catch {
      // keep existing directorio list
    }
  }

  useEffect(() => {
    void refreshDirectorio();
  }, []);

  useEffect(() => {
    if (session) {
      writeBizDualJson(BIZ_SESSION_STORAGE_KEY, session);
    } else {
      removeBizDualStorage(BIZ_SESSION_STORAGE_KEY);
    }
  }, [session]);

  useEffect(() => {
    writeBizDualJson(BIZ_TAB_STORAGE_KEY, {
      tab,
      authMode,
      driverSubTab,
      multiQuery,
      multiRubro,
    });
  }, [tab, authMode, driverSubTab, multiQuery, multiRubro]);

  useEffect(() => {
    if (!session) {
      seededOrdersRef.current = false;
      seenPendingIdsRef.current.clear();
      seenPaidOrderIdsRef.current.clear();
      seededChatMsgIdsRef.current = false;
      seenClientMsgIdsRef.current.clear();
      hasLoadedMultiRef.current = false;
      inFlightWorkspaceRef.current = false;
      setChatThreads([]);
      setChatsUnreadTotal(0);
      setActiveChatUserId(null);
      return;
    }

    const scheduleWorkspaceRefresh = () => {
      if (debounceRefreshTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(debounceRefreshTimerRef.current);
      }
      debounceRefreshTimerRef.current = window.setTimeout(() => {
        debounceRefreshTimerRef.current = null;
        void loadWorkspace(true);
      }, 350);
    };

    void loadWorkspace(true);
    const id = setInterval(() => void loadWorkspace(true), 5000);
    const unsubPedidos = subscribeFirebaseRtdbPath('pedidos', scheduleWorkspaceRefresh);
    const unsubFcmEvents = subscribeFirebaseRtdbPath('fcm_events', scheduleWorkspaceRefresh);
    const unsubFcmLocal = subscribeOrderPaidEvents(scheduleWorkspaceRefresh);
    const unsubNegocios = subscribeFirebaseRtdbPath('negocios', scheduleWorkspaceRefresh);
    const unsubChats = subscribeFirebaseRtdbPath('usuario_chats', scheduleWorkspaceRefresh);
    return () => {
      clearInterval(id);
      if (debounceRefreshTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(debounceRefreshTimerRef.current);
        debounceRefreshTimerRef.current = null;
      }
      unsubPedidos();
      unsubFcmEvents();
      unsubFcmLocal();
      unsubNegocios();
      unsubChats();
    };
  }, [session?.negocioId, session?.token]);

  async function loadWorkspace(silent = false) {
    if (!session) return;
    if (silent && inFlightWorkspaceRef.current) return;
    inFlightWorkspaceRef.current = true;
    const t0 = performance.now();
    try {
      const [resRes, pedRes, guiasRes, chatsRes] = await Promise.all([
        apiFetch<ResumenData>(`/api/negocio/${session.negocioId}/resumen`, {
          token: session.token,
        }),
        apiFetch<{ pedidos?: PedidoNegocio[] }>(`/api/negocio/${session.negocioId}/pedidos`, {
          token: session.token,
        }),
        apiFetch<{ guias?: any[] }>(`/api/negocio/${session.negocioId}/guias-disponibles`, {
          token: session.token,
        }),
        apiFetch<{ threads?: BusinessChatThread[]; unread_total?: number }>(
          `/api/negocio/${session.negocioId}/chats`,
          { token: session.token }
        ).catch(() => ({ threads: [], unread_total: 0 })),
      ]);
      if (resRes?.negocio) {
        const nextUnidades = Array.isArray(resRes.unidades) ? resRes.unidades : [];
        setResumen({
          ...resRes,
          movimientos: Array.isArray(resRes.movimientos) ? resRes.movimientos : [],
          recargas: Array.isArray(resRes.recargas) ? resRes.recargas : [],
          servicios: Array.isArray(resRes.servicios) ? resRes.servicios : [],
          unidades: nextUnidades,
          tasas: Array.isArray(resRes.tasas) ? resRes.tasas : [],
        });
        if (nextUnidades.length > 0) {
          setActiveUnitId((prev) =>
            prev && nextUnidades.some((u) => u.id === prev) ? prev : nextUnidades[0].id
          );
        }
      }
      const nextPedidos = Array.isArray(pedRes?.pedidos) ? pedRes.pedidos : [];
      const nextGuias = Array.isArray(guiasRes?.guias) ? guiasRes.guias : [];
      const nextThreads = Array.isArray(chatsRes?.threads) ? chatsRes.threads : [];
      setPedidos(nextPedidos);
      setChatThreads(nextThreads);
      setChatsUnreadTotal(Number(chatsRes?.unread_total || 0));
      setActiveChatUserId((prev) =>
        prev && nextThreads.some((t) => t.usuario_id === prev)
          ? prev
          : nextThreads[0]?.usuario_id ?? null
      );

      // Notificación estilo WhatsApp + sonido cuando llega un mensaje nuevo de un cliente
      const incomingClientMsgs: Array<{ id: number; thread: BusinessChatThread; texto: string }> = [];
      for (const th of nextThreads) {
        for (const msg of th.mensajes || []) {
          if (msg.remitente === 'USER') {
            incomingClientMsgs.push({ id: msg.id, thread: th, texto: msg.texto });
          }
        }
      }
      if (!seededChatMsgIdsRef.current) {
        seededChatMsgIdsRef.current = true;
        seenClientMsgIdsRef.current = new Set(incomingClientMsgs.map((m) => m.id));
      } else {
        const newClientMsgs = incomingClientMsgs.filter(
          (m) => !seenClientMsgIdsRef.current.has(m.id)
        );
        if (newClientMsgs.length > 0) {
          const newestChat = newClientMsgs[newClientMsgs.length - 1];
          emitCenterNotification({
            id: `biz-chat-${newestChat.id}`,
            sender: `${newestChat.thread.cliente_nombre} · WhatsApp Chat`,
            title: `Nuevo mensaje para ${resRes?.negocio?.nombre || session.nombre}`,
            subtitle: newestChat.texto.slice(0, 110),
            detail: `${newestChat.thread.documento_tipo} ${newestChat.thread.documento_numero} · ${newestChat.thread.whatsapp_masked}`,
            tone: 'success',
            placement: 'top',
            sound: 'whatsapp',
            speakText:
              soundEnabled && resRes?.negocio?.alerta_voz_activa !== false
                ? `Nuevo mensaje de ${newestChat.thread.cliente_nombre}: ${newestChat.texto}`
                : undefined,
          });
          for (const m of newClientMsgs) seenClientMsgIdsRef.current.add(m.id);
        }
      }

      setSelectedRideOrder((prev) =>
        prev ? nextPedidos.find((p) => p.id === prev.id && p.estado === 'PENDIENTE_CONFIRMACION') || null : null
      );
      setSelectedBizOrder((prev) =>
        prev ? nextPedidos.find((p) => p.id === prev.id && p.estado === 'PENDIENTE_CONFIRMACION') || null : null
      );
      setGuias(nextGuias);
      if (nextGuias.length > 0 && !refGuiaKey) {
        const g = nextGuias[0];
        setRefGuiaKey(`${g.negocio_id}:${g.servicio_id}`);
      }

      if (tab === 'REFERIDOS' || !hasLoadedMultiRef.current) {
        hasLoadedMultiRef.current = true;
        void fetchMultiservicios(multiQuery, multiRubro, true);
      }

      const pendingItems = nextPedidos.filter(
        (p) => p.estado === 'PENDIENTE_CONFIRMACION' && p.negocio_id === session.negocioId
      );

      const activeTaxi =
        session.rubro === 'TRANSPORTE'
          ? nextPedidos.find(
              (p) => p.estado === 'CONFIRMADO_PREPARACION' && p.negocio_id === session.negocioId
            ) || null
          : null;

      let isNearFinishOrIdle = true;
      if (session.rubro === 'TRANSPORTE' && activeTaxi) {
        if (activeTaxi.pin_validado === 1) {
          if (activeTaxi.viaje_etapa === 'LLEGADO_DESTINO') {
            isNearFinishOrIdle = true;
          } else {
            const unidadesList = Array.isArray(resRes?.unidades) ? resRes.unidades : [];
            const drvUnit =
              unidadesList.find((u) => u.id === activeUnitId) ||
              unidadesList.find((u) => u.id === activeTaxi.unidad_id) ||
              unidadesList[0];
            const drvLat =
              drvUnit?.lat ?? activeTaxi.conductor_lat ?? resRes?.negocio?.lat ?? -13.5174;
            const drvLng =
              drvUnit?.lng ?? activeTaxi.conductor_lng ?? resRes?.negocio?.lng ?? -71.9765;
            const dLat = activeTaxi.destino_lat ?? -13.5356;
            const dLng = activeTaxi.destino_lng ?? -71.9388;
            const remKm = haversineKm(drvLat, drvLng, dLat, dLng);
            const remEta = Math.max(0, Math.round(remKm * 3.1 + 1));
            isNearFinishOrIdle = remKm <= 1.0 || remEta <= 3;
          }
        } else {
          // Recién aceptado o yendo al Punto A: NO interrumpir al conductor
          isNearFinishOrIdle = false;
        }
      }
      canNotifyIncomingRef.current = isNearFinishOrIdle;

      if (
        activeTaxi &&
        activeTaxi.pin_validado === 1 &&
        activeTaxi.viaje_etapa === 'LLEGADO_DESTINO' &&
        !arrivedTriggeredIdsRef.current.has(activeTaxi.id)
      ) {
        arrivedTriggeredIdsRef.current.add(activeTaxi.id);
        setArrivalModalOrder(activeTaxi);
      }

      const paidOrdersNow = nextPedidos.filter((p) => {
        const pg = String(p.pago_estado || '').trim().toUpperCase();
        return pg === 'PAGADO' || pg === 'APPROVED' || p.estado === 'ENTREGADO_PAGADO';
      });

      if (!seededOrdersRef.current) {
        seededOrdersRef.current = true;
        seenPaidOrderIdsRef.current = new Set(paidOrdersNow.map((p) => p.id));
        if (isNearFinishOrIdle) {
          seenPendingIdsRef.current = new Set(pendingItems.map((p) => p.id));
        }
      } else {
        for (const paidOrd of paidOrdersNow) {
          if (!seenPaidOrderIdsRef.current.has(paidOrd.id)) {
            seenPaidOrderIdsRef.current.add(paidOrd.id);
            void notifyOrderPaidViaServiceWorker({
              orderCode: paidOrd.codigo,
              amountCentavos: paidOrd.monto_centavos,
              businessName: resRes?.negocio?.nombre || session.nombre,
              paymentGateway: paidOrd.pago_gateway || paidOrd.metodo_pago,
              paymentRef: paidOrd.pago_referencia || undefined,
              source: 'RTDB',
            });
          }
        }
        if (isNearFinishOrIdle) {
          const ms = Math.max(1, Math.round(performance.now() - t0));
          for (const newest of pendingItems) {
            if (!seenPendingIdsRef.current.has(newest.id)) {
              const docLabel =
                newest.cliente_documento_numero && newest.cliente_documento_tipo
                  ? ` · ${newest.cliente_documento_tipo} ${newest.cliente_documento_numero}`
                  : '';
              emitCenterNotification({
                id: `biz-ord-${newest.id}-${newest.estado}`,
                sender:
                  activeTaxi && session.rubro === 'TRANSPORTE'
                    ? 'Radar inDrive La Chuspa'
                    : resRes.negocio.nombre,
                title:
                  activeTaxi && session.rubro === 'TRANSPORTE'
                    ? `Próximo Pasajero Cerca · ${newest.codigo}`
                    : `Nuevo Pedido · ${newest.codigo}`,
                subtitle: `${newest.item_nombre} · ${formatSoles(newest.monto_centavos)}`,
                detail: `Cliente: ${newest.cliente_nombre}${docLabel}`,
                tone: 'ai',
                placement: 'top',
                sound: 'indriver',
                responseMs: ms,
                speakText:
                  soundEnabled && resRes?.negocio?.alerta_voz_activa !== false
                    ? activeTaxi && session.rubro === 'TRANSPORTE'
                      ? `Atención conductor, estás por finalizar tu ruta y hay otro pasajero pidiendo taxi por ${(
                          newest.monto_centavos / 100
                        ).toFixed(2)} soles.`
                      : `Nuevo pedido para ${resRes.negocio.nombre}: ${newest.item_nombre}, por ${(
                          newest.monto_centavos / 100
                        ).toFixed(2)} soles.`
                    : undefined,
              });
            }
          }
          seenPendingIdsRef.current = new Set(pendingItems.map((p) => p.id));
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSession(null);
        setLoginError('Tu sesión expiró por seguridad (15 min). Ingresa nuevamente.');
      } else if (!silent) {
        setActionMsg({
          type: 'err',
          text: err instanceof Error ? err.message : 'Error cargando datos',
        });
      }
    } finally {
      inFlightWorkspaceRef.current = false;
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await apiFetch<{
        token: string;
        negocio: {
          id: number;
          codigo: string;
          rubro: Rubro;
          nombre: string;
        };
      }>('/api/negocio/login', {
        method: 'POST',
        body: { codigo: loginCodigo, pin: loginPin },
      });
      setSession({
        token: res.token,
        negocioId: res.negocio.id,
        nombre: res.negocio.nombre,
        codigo: res.negocio.codigo,
        rubro: res.negocio.rubro,
      });
      setLoginPin('');
      setActionMsg(null);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'No se pudo iniciar sesión');
    }
  }

  async function handleQuickSwitchBusiness(codigo: string) {
    const demoMatch = DEMO_ACCESS_GUIDE.find((d) => d.codigo === codigo);
    if (!demoMatch) {
      setSession(null);
      setAuthMode('LOGIN');
      setLoginCodigo(codigo);
      setLoginPin('');
      setLoginError('Ingresa el PIN de 4 dígitos para acceder a este comercio.');
      return;
    }
    setLoginError(null);
    try {
      const res = await apiFetch<{
        token: string;
        negocio: {
          id: number;
          codigo: string;
          rubro: Rubro;
          nombre: string;
        };
      }>('/api/negocio/login', {
        method: 'POST',
        body: { codigo: demoMatch.codigo, pin: demoMatch.pin },
      });
      setSession({
        token: res.token,
        negocioId: res.negocio.id,
        nombre: res.negocio.nombre,
        codigo: res.negocio.codigo,
        rubro: res.negocio.rubro,
      });
      setLoginCodigo(demoMatch.codigo);
      setLoginPin('');
      setTab('NUEVOS');
      setActionMsg({
        type: 'ok',
        text: `Cambiado a ${res.negocio.nombre} (${res.negocio.codigo}).`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo cambiar de negocio',
      });
    }
  }

  async function handleLookupRegDoc() {
    const docTipo = regTipoPersona === 'NATURAL' ? 'DNI' : 'RUC';
    const clean = regDocNumero.replace(/\D/g, '');
    setLoginError(null);
    if (!clean) {
      setLoginError(`Ingresa el ${docTipo} para validar con RENIEC/SUNAT.`);
      return;
    }
    setRegDocLoading(true);
    try {
      const res = await apiFetch<PeruDocumentLookupResult>(
        `/api/public/consulta-documento?tipo=${docTipo}&numero=${encodeURIComponent(clean)}`
      );
      setRegDocVerificado(res);
      if (res.nombre_completo) {
        setRegRazonSocial(res.nombre_completo);
        if (!regNombre.trim()) setRegNombre(res.nombre_completo);
      }
    } catch (err) {
      setRegDocVerificado(null);
      setLoginError(formatPeruLookupError(err));
    } finally {
      setRegDocLoading(false);
    }
  }

  function handleRequestRegGps() {
    if (!navigator.geolocation) {
      setRegGpsStatus('denied');
      return;
    }
    setRegGpsStatus('loading');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setRegLat(pos.coords.latitude);
        setRegLng(pos.coords.longitude);
        setRegGpsStatus('live');
      },
      () => setRegGpsStatus('denied'),
      { enableHighAccuracy: true, timeout: 7000 }
    );
  }

  async function handleUpdateWorkspaceGps() {
    if (!session) return;
    if (!navigator.geolocation) {
      setActionMsg({ type: 'err', text: 'Tu navegador no permite geolocalización GPS.' });
      return;
    }
    setDriverGpsSending(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await apiFetch(`/api/negocio/${session.negocioId}/configuracion`, {
            method: 'PUT',
            body: {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            },
            token: session.token,
          });
          setActionMsg({
            type: 'ok',
            text: `Ubicación GPS del negocio actualizada (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}).`,
          });
          await loadWorkspace(true);
        } catch (err) {
          setActionMsg({
            type: 'err',
            text: err instanceof Error ? err.message : 'No se pudo guardar el GPS del negocio',
          });
        } finally {
          setDriverGpsSending(false);
        }
      },
      () => {
        setDriverGpsSending(false);
        setActionMsg({
          type: 'err',
          text: 'Permite el acceso a tu ubicación GPS para ubicar tu negocio en el mapa.',
        });
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  }

  async function handleRegisterBusiness(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    const docTipo = regTipoPersona === 'NATURAL' ? 'DNI' : 'RUC';
    try {
      const res = await apiFetch<{
        token: string;
        negocio: {
          id: number;
          codigo: string;
          rubro: Rubro;
          nombre: string;
        };
      }>('/api/public/negocios/registro', {
        method: 'POST',
        body: {
          rubro: regRubro,
          nombre: regNombre,
          telefono: regTelefono,
          zona: regZona,
          lat: regLat,
          lng: regLng,
          pin: regPin,
          tipo_persona: regTipoPersona,
          documento_tipo: docTipo,
          documento_numero: regDocNumero.replace(/\D/g, ''),
          razon_social: regRazonSocial || regNombre,
          tipo_negocio: regTipoNegocio,
          macro_categoria: regMacroCategoria || regPanelIa?.macro_categoria || undefined,
          oficio_especifico:
            regOficioEspecifico || regPanelIa?.oficio_especifico || regTipoNegocio,
          oficio_id: regOficioId || regPanelIa?.oficio_id || undefined,
          modalidades_venta: regModalidades,
          panel_ia: regPanelIa || undefined,
          catalogo_inicial: regPanelIa?.catalogo_inicial || undefined,
        },
      });
      setSession({
        token: res.token,
        negocioId: res.negocio.id,
        nombre: res.negocio.nombre,
        codigo: res.negocio.codigo,
        rubro: res.negocio.rubro,
      });
      setTab('GESTION');
      setActionMsg({
        type: 'ok',
        text: `¡Negocio registrado! Tu código de acceso es ${res.negocio.codigo}. ${
          regPanelIa
            ? `Tu panel IA de "${regPanelIa.rubro_titulo}" y catálogo inicial ya están listos.`
            : 'Configura ahora tus horarios, tarifas y catálogo.'
        }`,
      });
      void refreshDirectorio();
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'No se pudo registrar el negocio');
    }
  }

  async function handleToggleOnline() {
    if (!session || !resumen) return;
    try {
      const nextOnline = !resumen.negocio.en_linea;
      await apiFetch(`/api/negocio/${session.negocioId}/estado`, {
        method: 'PATCH',
        body: { en_linea: nextOnline },
        token: session.token,
      });
      setActionMsg({
        type: 'ok',
        text: nextOnline
          ? 'Tu negocio está EN LÍNEA recibiendo pedidos.'
          : 'Tu negocio quedó PAUSADO temporalmente.',
      });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error cambiando estado',
      });
    }
  }

  async function handleAccept(pedidoId: number) {
    if (!session || acceptingOrderId === pedidoId || rejectingOrderId === pedidoId) return;
    setActionMsg(null);
    setOrderCardErrors((prev) => ({ ...prev, [pedidoId]: null }));
    setAcceptingOrderId(pedidoId);
    try {
      const res = await apiFetch<{ ok: boolean; pedido?: PedidoNegocio }>(
        `/api/negocio/${session.negocioId}/pedidos/${pedidoId}/aceptar`,
        {
          method: 'POST',
          body: {},
          token: session.token,
        }
      );

      setPedidos((prev) =>
        prev.map((item) => {
          if (item.id !== pedidoId) return item;
          if (res?.pedido) return { ...item, ...res.pedido };
          return {
            ...item,
            estado: 'CONFIRMADO_PREPARACION',
            viaje_etapa: item.categoria === 'TRANSPORTE' ? 'HACIA_PASAJERO' : item.viaje_etapa,
          };
        })
      );
      setSelectedBizOrder((prev) => (prev?.id === pedidoId ? null : prev));

      const successText =
        session.rubro === 'TRANSPORTE'
          ? 'Viaje aceptado. Sigue la ruta en el mapa hacia el Punto A para recoger al pasajero.'
          : 'Pedido aceptado. Comisión retenida en garantía y enviado a En Curso.';
      setActionMsg({ type: 'ok', text: successText });
      emitCenterNotification({
        id: `biz-accept-ok-${pedidoId}`,
        badge: 'Pedido Aceptado · La Chuspa',
        sender: session.nombre,
        title: `¡Pedido aceptado!`,
        subtitle: `${session.nombre} · ${session.codigo}`,
        detail: successText,
        tone: 'success',
        placement: 'center',
        sound: 'accepted',
      });
      if (session.rubro === 'TRANSPORTE') {
        setTab('EN_CURSO');
      }
      void loadWorkspace(true);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'No se pudo aceptar el pedido';
      const isInsufficient =
        (err instanceof ApiError && err.status === 402) || /saldo insuficiente/i.test(errMsg);
      setOrderCardErrors((prev) => ({ ...prev, [pedidoId]: errMsg }));
      setActionMsg({ type: 'err', text: errMsg });
      emitCenterNotification({
        id: `biz-accept-err-${pedidoId}`,
        sender: session.nombre,
        title: isInsufficient ? 'Saldo insuficiente para aceptar' : 'No se pudo aceptar pedido',
        subtitle: session.codigo,
        detail: errMsg,
        tone: 'warning',
        placement: 'top',
      });
      if (isInsufficient) {
        setRecargaOpen(true);
      }
    } finally {
      setAcceptingOrderId((cur) => (cur === pedidoId ? null : cur));
    }
  }

  async function handleReject(pedidoId: number) {
    if (!session || acceptingOrderId === pedidoId || rejectingOrderId === pedidoId) return;
    setActionMsg(null);
    setOrderCardErrors((prev) => ({ ...prev, [pedidoId]: null }));
    setRejectingOrderId(pedidoId);
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/pedidos/${pedidoId}/rechazar`, {
        method: 'POST',
        body: { motivo: 'Sin disponibilidad en este momento' },
        token: session.token,
      });
      setPedidos((prev) =>
        prev.map((item) => (item.id === pedidoId ? { ...item, estado: 'CANCELADO' } : item))
      );
      setSelectedBizOrder((prev) => (prev?.id === pedidoId ? null : prev));
      setActionMsg({ type: 'ok', text: 'Solicitud rechazada.' });
      void loadWorkspace(true);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error al rechazar';
      setOrderCardErrors((prev) => ({ ...prev, [pedidoId]: errMsg }));
      setActionMsg({ type: 'err', text: errMsg });
    } finally {
      setRejectingOrderId((cur) => (cur === pedidoId ? null : cur));
    }
  }

  async function handleToggleDriverAvailability() {
    if (!session || !resumen) return;
    const unit =
      resumen.unidades.find((u) => u.id === activeUnitId) || resumen.unidades[0];
    if (!unit) {
      await handleToggleOnline();
      return;
    }
    const nextUnitEstado = unit.estado === 'DISPONIBLE' ? 'OCUPADO' : 'DISPONIBLE';
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/unidades/${unit.id}`, {
        method: 'PATCH',
        body: { estado: nextUnitEstado },
        token: session.token,
      });
      if (nextUnitEstado === 'DISPONIBLE' && !resumen.negocio.en_linea) {
        await apiFetch(`/api/negocio/${session.negocioId}/estado`, {
          method: 'PATCH',
          body: { en_linea: true },
          token: session.token,
        });
      }
      setActionMsg({
        type: 'ok',
        text:
          nextUnitEstado === 'DISPONIBLE'
            ? `Unidad ${unit.placa} en modo DISPONIBLE recibiendo solicitudes.`
            : `Unidad ${unit.placa} marcada como OCUPADA.`,
      });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error cambiando disponibilidad del conductor',
      });
    }
  }

  async function handleSendDriverGps() {
    if (!session || !resumen) return;
    const unit =
      resumen.unidades.find((u) => u.id === activeUnitId) || resumen.unidades[0];
    if (!unit) return;
    setDriverGpsSending(true);
    const pushCoords = async (lat: number, lng: number, sourceLabel: string) => {
      try {
        await apiFetch(`/api/negocio/${session.negocioId}/unidades/${unit.id}`, {
          method: 'PATCH',
          body: { lat, lng },
          token: session.token,
        });
        setActionMsg({
          type: 'ok',
          text: `GPS de ${unit.placa} (${sourceLabel}) sincronizado en mapa en vivo: ${lat.toFixed(4)}, ${lng.toFixed(4)}.`,
        });
        await loadWorkspace(true);
      } catch (err) {
        setActionMsg({
          type: 'err',
          text: err instanceof Error ? err.message : 'Error enviando ubicación GPS',
        });
      } finally {
        setDriverGpsSending(false);
      }
    };

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          void pushCoords(pos.coords.latitude, pos.coords.longitude, 'GPS del dispositivo');
        },
        () => {
          const baseLat = unit.lat ?? resumen.negocio.lat ?? -13.5174;
          const baseLng = unit.lng ?? resumen.negocio.lng ?? -71.9765;
          void pushCoords(
            Number((baseLat + 0.0008).toFixed(5)),
            Number((baseLng - 0.0006).toFixed(5)),
            'GPS Cusco Centro'
          );
        },
        { timeout: 5000 }
      );
    } else {
      const baseLat = unit.lat ?? resumen.negocio.lat ?? -13.5174;
      const baseLng = unit.lng ?? resumen.negocio.lng ?? -71.9765;
      await pushCoords(
        Number((baseLat + 0.0008).toFixed(5)),
        Number((baseLng - 0.0006).toFixed(5)),
        'GPS Cusco Centro'
      );
    }
  }

  async function handleSendCounterOffer(pedidoId: number, montoCentavos: number) {
    if (!session) return;
    setActionMsg(null);
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/pedidos/${pedidoId}/contraoferta`, {
        method: 'POST',
        body: { monto_centavos: montoCentavos },
        token: session.token,
      });
      setCustomCounterOpen(false);
      setCustomCounterSoles('');
      setActionMsg({
        type: 'ok',
        text: `Contraoferta de ${formatSoles(montoCentavos)} enviada al pasajero en vivo.`,
      });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo enviar la contraoferta',
      });
    }
  }

  async function handleEmitirSunat(pedidoId: number) {
    if (!session || session.rubro === 'TRANSPORTE') return;
    setSunatSendingId(pedidoId);
    setActionMsg(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        enviado_apisperu: boolean;
        mensaje?: string | null;
        comprobante: ComprobanteElectronico;
      }>(`/api/negocio/${session.negocioId}/pedidos/${pedidoId}/emitir-sunat`, {
        method: 'POST',
        body: {},
        token: session.token,
      });
      setActionMsg({
        type: 'ok',
        text: `Comprobante ${res.comprobante.numero_completo} actualizado (${res.comprobante.sunat_estado || 'REGISTRADA_LOCAL'}).`,
      });
      setInvoiceModal({ comprobante: res.comprobante });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error enviando comprobante a SUNAT',
      });
    } finally {
      setSunatSendingId(null);
    }
  }

  async function submitTaxiPinVerify(pedidoId: number) {
    if (!session || pinSubmittingId === pedidoId) return;
    setActionMsg(null);
    setPinErrors((prev) => ({ ...prev, [pedidoId]: null }));
    setPinSubmittingId(pedidoId);
    try {
      const res = await apiFetch<{ ok: boolean; pedido?: PedidoNegocio }>(
        `/api/negocio/${session.negocioId}/pedidos/${pedidoId}/validar-pin`,
        {
          method: 'POST',
          body: { pin: (pinInputs[pedidoId] || '').trim() },
          token: session.token,
        }
      );
      setPedidos((prev) =>
        prev.map((item) =>
          item.id === pedidoId
            ? {
                ...item,
                ...(res?.pedido || {}),
                estado: (res?.pedido?.estado || 'CONFIRMADO_PREPARACION') as PedidoNegocio['estado'],
                pin_validado: 1,
                viaje_etapa: (res?.pedido?.viaje_etapa || 'EN_RUTA_DESTINO') as PedidoNegocio['viaje_etapa'],
              }
            : item
        )
      );
      setPinInputs((prev) => ({ ...prev, [pedidoId]: '' }));
      setPinErrors((prev) => ({ ...prev, [pedidoId]: null }));
      setActionMsg({
        type: 'ok',
        text: 'PIN verificado · Pasajero a bordo. Mapa centrado en tu GPS rumbo al Destino B (el viaje sigue en curso).',
      });
      if (soundEnabled) {
        playLuxuryChime();
        speakSpanish('PIN verificado. Pasajero a bordo. Iniciando recorrido hacia el destino.');
      }
      await loadWorkspace(true);
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Error validando PIN del pasajero';
      setPinErrors((prev) => ({ ...prev, [pedidoId]: errText }));
      setActionMsg({
        type: 'err',
        text: errText,
      });
      await loadWorkspace(true);
    } finally {
      setPinSubmittingId(null);
    }
  }

  async function handleMarkArrivedAtDestination(pedido: PedidoNegocio) {
    if (!session || arrivalInFlightRef.current) return;
    arrivalInFlightRef.current = true;
    arrivedTriggeredIdsRef.current.add(pedido.id);
    try {
      const res = await apiFetch<{ ok: boolean; pedido?: PedidoNegocio }>(
        `/api/negocio/${session.negocioId}/pedidos/${pedido.id}/etapa`,
        {
          method: 'PATCH',
          body: { etapa: 'LLEGADO_DESTINO' },
          token: session.token,
        }
      );
      const updated = res?.pedido || { ...pedido, viaje_etapa: 'LLEGADO_DESTINO' as const };
      setArrivalModalOrder(updated);
      if (soundEnabled) {
        playLuxuryChime();
        speakSpanish('Usted ha llegado a su destino. Presione finalizar viaje para cerrar y liquidar.');
      }
      emitCenterNotification({
        id: `taxi-arrived-${pedido.id}`,
        title: '¡Usted ha llegado a su destino!',
        subtitle: `${pedido.destino_texto || 'Destino B'} · ${formatSoles(pedido.monto_centavos)}`,
        detail: `Pasajero: ${pedido.cliente_nombre}. Pulsa Finalizar Viaje para completar.`,
        tone: 'ai',
        placement: 'center',
        sound: 'indriver',
      });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo marcar la llegada al destino',
      });
    } finally {
      arrivalInFlightRef.current = false;
    }
  }

  async function handleStepDriverTowardDestination(
    pedido: PedidoNegocio,
    stepMode: 'STEP' | 'ARRIVE'
  ) {
    if (!session || !resumen) return;
    const unit =
      resumen.unidades.find((u) => u.id === activeUnitId) ||
      resumen.unidades.find((u) => u.id === pedido.unidad_id) ||
      resumen.unidades[0];
    if (!unit) return;
    const dLat = pedido.destino_lat ?? -13.5356;
    const dLng = pedido.destino_lng ?? -71.9388;
    const curLat = unit.lat ?? pedido.conductor_lat ?? pedido.origen_lat ?? -13.5167;
    const curLng = unit.lng ?? pedido.conductor_lng ?? pedido.origen_lng ?? -71.9788;
    const nextLat =
      stepMode === 'ARRIVE' ? dLat : Number((curLat + (dLat - curLat) * 0.65).toFixed(6));
    const nextLng =
      stepMode === 'ARRIVE' ? dLng : Number((curLng + (dLng - curLng) * 0.65).toFixed(6));

    setDriverGpsSending(true);
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/unidades/${unit.id}`, {
        method: 'PATCH',
        body: { lat: nextLat, lng: nextLng },
        token: session.token,
      });
      const distAfter = haversineKm(nextLat, nextLng, dLat, dLng);
      if (stepMode === 'ARRIVE' || distAfter <= 0.15) {
        await handleMarkArrivedAtDestination(pedido);
      } else {
        setActionMsg({
          type: 'ok',
          text: `Avance GPS hacia Destino B: faltan ${distAfter.toFixed(2)} km.`,
        });
        await loadWorkspace(true);
      }
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error actualizando posición GPS',
      });
    } finally {
      setDriverGpsSending(false);
    }
  }

  async function handleFinalizeTaxiTrip(pedidoId: number) {
    if (!session) return;
    setActionMsg(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        puntos_otorgados: number;
        pedido?: PedidoNegocio;
      }>(`/api/negocio/${session.negocioId}/pedidos/${pedidoId}/finalizar-viaje`, {
        method: 'POST',
        body: {},
        token: session.token,
      });
      setArrivalModalOrder(null);
      setPinInputs((prev) => ({ ...prev, [pedidoId]: '' }));
      setActionMsg({
        type: 'ok',
        text: `¡Viaje finalizado y liquidado! (+${res.puntos_otorgados} pts al pasajero). Tu unidad vuelve a estar Disponible.`,
      });
      if (soundEnabled) playLuxuryChime();
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo finalizar el viaje',
      });
    }
  }

  async function submitPinValidation(pedidoId: number) {
    if (!session || pinSubmittingId === pedidoId) return;
    setActionMsg(null);
    setPinErrors((prev) => ({ ...prev, [pedidoId]: null }));
    setPinSubmittingId(pedidoId);
    try {
      const res = await apiFetch<{
        puntos_otorgados: number;
        pedido?: PedidoNegocio;
        comprobante?: ComprobanteElectronico;
      }>(
        `/api/negocio/${session.negocioId}/pedidos/${pedidoId}/entregar`,
        {
          method: 'POST',
          body: { pin: (pinInputs[pedidoId] || '').trim() },
          token: session.token,
        }
      );
      const isTaxi =
        session.rubro === 'TRANSPORTE' || res.pedido?.categoria === 'TRANSPORTE';
      setActionMsg({
        type: 'ok',
        text: isTaxi
          ? `PIN validado. Traslado completado y liquidado (+${res.puntos_otorgados} pts al pasajero).`
          : `PIN validado. Servicio completado y liquidado (+${res.puntos_otorgados} pts al cliente). Comprobante listo para imprimir.`,
      });
      setPinInputs((prev) => ({ ...prev, [pedidoId]: '' }));
      setPinErrors((prev) => ({ ...prev, [pedidoId]: null }));
      if (!isTaxi && (res.comprobante || res.pedido)) {
        setInvoiceModal({ order: res.pedido, comprobante: res.comprobante });
      }
      await loadWorkspace(true);
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Error validando PIN';
      setPinErrors((prev) => ({ ...prev, [pedidoId]: errText }));
      setActionMsg({
        type: 'err',
        text: errText,
      });
      await loadWorkspace(true);
    } finally {
      setPinSubmittingId(null);
    }
  }

  async function handleValidatePin(e: React.FormEvent, pedidoId: number) {
    e.preventDefault();
    await submitPinValidation(pedidoId);
  }

  async function handleRequestRecharge(e: React.FormEvent) {
    e.preventDefault();
    if (!session) return;
    setActionMsg(null);
    try {
      const centavos = Math.round((Number(recargaSoles) || 0) * 100);
      await apiFetch(`/api/negocio/${session.negocioId}/recargas`, {
        method: 'POST',
        body: {
          monto_centavos: centavos,
          metodo: recargaMetodo,
          codigo_operacion: recargaOpCode,
        },
        token: session.token,
      });
      setRecargaOpen(false);
      setRecargaOpCode('');
      setActionMsg({
        type: 'ok',
        text: 'Solicitud de recarga enviada en estado PENDIENTE para aprobación del administrador.',
      });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error solicitando recarga',
      });
    }
  }

  async function fetchMultiservicios(
    qOverride?: string,
    rubroOverride?: string,
    silent = false
  ) {
    if (!session) return;
    if (!silent) setMultiLoading(true);
    try {
      const qVal = qOverride ?? multiQuery;
      const rVal = rubroOverride ?? multiRubro;
      const params = new URLSearchParams();
      if (qVal.trim()) params.set('q', qVal.trim());
      if (rVal && rVal !== 'TODOS') params.set('rubro', rVal);
      const res = await apiFetch<{
        servicios?: typeof multiServicios;
        flota_turismo?: typeof flotaTurismo;
      }>(`/api/negocio/${session.negocioId}/multiservicios?${params.toString()}`, {
        token: session.token,
      });
      const list = Array.isArray(res?.servicios) ? res.servicios : [];
      setMultiServicios(list);
      setFlotaTurismo(Array.isArray(res?.flota_turismo) ? res.flota_turismo : []);
      if (list.length > 0 && !refGuiaKey) {
        setRefGuiaKey(`${list[0].negocio_id}:${list[0].servicio_id}`);
      }
    } catch {
      // keep previous multiservicios snapshot
    } finally {
      if (!silent) setMultiLoading(false);
    }
  }

  async function handleCreateReferral(e: React.FormEvent) {
    e.preventDefault();
    if (!session || !refGuiaKey) return;
    const [negIdStr, servIdStr] = refGuiaKey.split(':');
    setActionMsg(null);
    try {
      const res = await apiFetch<{ pedido: PedidoNegocio }>(
        `/api/negocio/${session.negocioId}/reservas-referidas`,
        {
          method: 'POST',
          body: {
            negocio_destino_id: Number(negIdStr),
            servicio_id: Number(servIdStr),
            cliente_nombre: refClienteNombre,
            cliente_telefono: refClienteTelefono,
            fecha_hora_reserva: refFechaHora,
            metodo_pago: refMetodoPago,
          },
          token: session.token,
        }
      );
      setRefClienteNombre('');
      setRefClienteTelefono('');
      setActionMsg({
        type: 'ok',
        text: `Recomendación ${res.pedido.codigo} enviada al comercio socio. Al finalizar, ingresa su PIN de 4 dígitos aquí para cobrar tu comisión B2B.`,
      });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error creando reserva referida',
      });
    }
  }

  async function handleNewServFotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNewServFotoLoading(true);
    setNewServFotoError(null);
    try {
      const compressedDataUrl = await compressCatalogImageFile(file);
      setNewServFotoUrl(compressedDataUrl);
    } catch (err) {
      setNewServFotoError(err instanceof Error ? err.message : 'No se pudo procesar la foto.');
    } finally {
      setNewServFotoLoading(false);
    }
  }

  async function handleUpdateExistingServFoto(servicioId: number, file: File | null) {
    if (!session || !file) return;
    setUpdatingServFotoId(servicioId);
    setActionMsg(null);
    try {
      const compressedDataUrl = await compressCatalogImageFile(file);
      await apiFetch(`/api/negocio/${session.negocioId}/servicios/${servicioId}`, {
        method: 'PATCH',
        body: { foto_url: compressedDataUrl },
        token: session.token,
      });
      setActionMsg({ type: 'ok', text: 'Foto del catálogo actualizada y visible en búsquedas.' });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo actualizar la foto del producto',
      });
    } finally {
      setUpdatingServFotoId(null);
    }
  }

  async function handleClearExistingServFoto(servicioId: number) {
    if (!session) return;
    setUpdatingServFotoId(servicioId);
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/servicios/${servicioId}`, {
        method: 'PATCH',
        body: { foto_url: null },
        token: session.token,
      });
      setActionMsg({ type: 'ok', text: 'Foto removida del producto.' });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo quitar la foto',
      });
    } finally {
      setUpdatingServFotoId(null);
    }
  }

  async function handleMarkChatRead(usuarioId: number) {
    if (!session) return;
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/chats/${usuarioId}/leer`, {
        method: 'POST',
        body: {},
        token: session.token,
      });
      setChatThreads((prev) =>
        prev.map((t) => (t.usuario_id === usuarioId ? { ...t, unread_count: 0 } : t))
      );
      setChatsUnreadTotal((prev) => {
        const target = chatThreads.find((t) => t.usuario_id === usuarioId);
        return Math.max(0, prev - (target?.unread_count || 0));
      });
    } catch {
      // silent mark read
    }
  }

  async function handleSendBusinessChatReply(
    e?: React.FormEvent,
    overrideText?: string,
    overrideMeta?: Record<string, unknown>,
    tipoContenido: 'TEXTO' | 'TARJETA' = 'TEXTO'
  ) {
    if (e) e.preventDefault();
    if (!session || !activeChatUserId || chatSending) return;
    const textToSend = (overrideText ?? chatReplyText).trim();
    if (!textToSend) return;
    setChatSending(true);
    try {
      const res = await apiFetch<{ message: any }>(
        `/api/negocio/${session.negocioId}/chats/${activeChatUserId}/mensaje`,
        {
          method: 'POST',
          body: {
            texto: textToSend,
            tipo_contenido: tipoContenido,
            meta: overrideMeta,
          },
          token: session.token,
        }
      );
      if (!overrideText) setChatReplyText('');
      if (soundEnabled) playWhatsAppNotificationSound();
      if (res?.message) {
        setChatThreads((prev) =>
          prev.map((t) =>
            t.usuario_id === activeChatUserId
              ? {
                  ...t,
                  unread_count: 0,
                  last_message: res.message.texto,
                  last_message_at: res.message.created_at,
                  last_message_id: res.message.id,
                  mensajes: [...t.mensajes, res.message],
                }
              : t
          )
        );
      }
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo enviar la respuesta al cliente',
      });
    } finally {
      setChatSending(false);
    }
  }

  async function handleAddService(e: React.FormEvent) {
    e.preventDefault();
    if (!session) return;
    setActionMsg(null);
    const unidadFinal =
      newServUnidadMedida === '__CUSTOM__'
        ? newServCustomUnidad.trim() || 'Unidad'
        : newServUnidadMedida;
    const cleanAtributos: Record<string, string> = {};
    for (const [k, v] of Object.entries(newServAtributos)) {
      if (v && v.trim()) cleanAtributos[k] = v.trim();
    }
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/servicios`, {
        method: 'POST',
        body: {
          nombre: newServNombre,
          descripcion: newServDesc,
          foto_url: newServFotoUrl || undefined,
          precio_centavos: Math.round((Number(newServPrecioSoles) || 0) * 100),
          unidad_medida: unidadFinal,
          atributos: Object.keys(cleanAtributos).length > 0 ? cleanAtributos : undefined,
          stock: 20,
          duracion_min: 45,
        },
        token: session.token,
      });
      setNewServNombre('');
      setNewServPrecioSoles('');
      setNewServDesc('');
      setNewServFotoUrl('');
      setNewServFotoError(null);
      setNewServCustomUnidad('');
      setNewServAtributos({});
      setActionMsg({
        type: 'ok',
        text: `Ítem publicado por "${unidadFinal}" en tu catálogo.`,
      });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error agregando servicio',
      });
    }
  }

  async function handleQuickPublishCategoryOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!session || catSaving) return;
    setCatSaving(true);
    setActionMsg(null);
    try {
      let nombre = '';
      let descripcion = '';
      let priceNum = 100;
      let unidad = 'Unidad';
      let duracionMin = 60;
      const atributos: Record<string, string> = {};

      if (session.rubro === 'HOTEL') {
        nombre = `${catHotelRoomType} · ${catHotelBeds}`;
        const extras = [
          catHotelBreakfast ? 'Desayuno incluido' : null,
          catHotelFreeCancel ? 'Cancelación gratis' : null,
          catHotelOxygen ? 'Habitación oxigenada' : null,
        ].filter(Boolean);
        descripcion = `Reserva tipo Booking en Cusco${extras.length ? ` · ${extras.join(' · ')}` : ''}.`;
        priceNum = Math.max(10, Number(catHotelPrice) || 420);
        unidad = 'Noche';
        duracionMin = 1440;
        atributos.tipo_habitacion = catHotelRoomType;
        atributos.capacidad = catHotelBeds;
        atributos.desayuno = catHotelBreakfast ? 'Incluido' : 'Opcional';
        atributos.cancelacion = catHotelFreeCancel ? 'Gratis' : 'Flexible';
      } else if (session.rubro === 'TURISMO') {
        if (catTourMode === 'VUELO') {
          nombre = `Vuelo ${catTourFlightRoute} · ${catTourAirline}`;
          descripcion = `Cabina ${catTourCabin} con selección de asiento y cobertura de viaje Cusco.`;
          priceNum = Math.max(10, Number(catTourPrice) || 360);
          unidad = 'Boleto';
          duracionMin = 85;
          atributos.tipo_servicio = 'Vuelo Comercial';
          atributos.ruta = catTourFlightRoute;
          atributos.aerolinea = catTourAirline;
          atributos.cabina = catTourCabin;
        } else {
          const daysCount = Math.max(1, Math.min(10, Number(catTourDays) || 1));
          nombre = `${catTourTitle.trim() || 'Tour Cusco'} (${daysCount} ${daysCount === 1 ? 'Día' : 'Días'})`;
          descripcion = catTourItinerary.trim() || `Itinerario guiado de ${daysCount} día(s) por Cusco y Machu Picchu.`;
          priceNum = Math.max(10, Number(catTourPrice) || 480);
          unidad = daysCount > 1 ? `Paquete ${daysCount}D` : 'Persona';
          duracionMin = daysCount * 480;
          atributos.tipo_servicio = 'Atracción & Paquete';
          atributos.duracion_dias = `${daysCount} día(s)`;
          atributos.itinerario = descripcion.slice(0, 140);
        }
      } else {
        if (catFleetMode === 'RENT_A_CAR') {
          nombre = `${catFleetModel.trim() || 'SUV 4x4'} (Alquiler Diario)`;
          descripcion = `${catFleetTransmission} · Recojo en ${catFleetPickup} · Seguro todo riesgo incluido.`;
          priceNum = Math.max(10, Number(catFleetPrice) || 290);
          unidad = 'Día';
          duracionMin = 1440;
          atributos.modalidad = 'Alquiler de Auto';
          atributos.transmision = catFleetTransmission;
          atributos.punto_recojo = catFleetPickup;
        } else {
          nombre = `Traslado Privado · ${catFleetPickup} (${catFleetModel})`;
          descripcion = `Recojo puntual con letrero personalizado, monitoreo de vuelo y chofer bilingüe.`;
          priceNum = Math.max(10, Number(catFleetPrice) || 120);
          unidad = 'Traslado';
          duracionMin = 60;
          atributos.modalidad = 'Traslado VIP';
          atributos.vehiculo = catFleetModel;
          atributos.punto_recojo = catFleetPickup;
        }
      }

      await apiFetch(`/api/negocio/${session.negocioId}/servicios`, {
        method: 'POST',
        body: {
          nombre,
          descripcion,
          precio_centavos: Math.round(priceNum * 100),
          unidad_medida: unidad,
          atributos,
          stock: 12,
          duracion_min: duracionMin,
        },
        token: session.token,
      });
      setActionMsg({
        type: 'ok',
        text: `Publicado en catálogo y buscador La Chuspa: ${nombre} (${formatSoles(Math.round(priceNum * 100))}).`,
      });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo publicar la tarifa de categoría',
      });
    } finally {
      setCatSaving(false);
    }
  }

  async function handleDeleteServiceFromMgmt(servicioId: number) {
    if (!session) return;
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/servicios/${servicioId}`, {
        method: 'DELETE',
        token: session.token,
      });
      setActionMsg({ type: 'ok', text: 'Ítem eliminado del catálogo.' });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error eliminando servicio',
      });
    }
  }

  async function handleUpdateRate(tasaId: number, tasaCompra: number, tasaVenta: number) {
    if (!session) return;
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/divisas/${tasaId}`, {
        method: 'PATCH',
        body: { tasa_compra: tasaCompra, tasa_venta: tasaVenta },
        token: session.token,
      });
      setActionMsg({ type: 'ok', text: 'Tasa de cambio actualizada.' });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error actualizando tasa',
      });
    }
  }

  const activeEnRouteTaxi =
    session?.rubro === 'TRANSPORTE'
      ? pedidos.find(
          (p) =>
            p.estado === 'CONFIRMADO_PREPARACION' &&
            p.negocio_id === session.negocioId &&
            p.pin_validado === 1 &&
            p.viaje_etapa !== 'LLEGADO_DESTINO'
        ) || null
      : null;

  useEffect(() => {
    if (!session || session.rubro !== 'TRANSPORTE' || !activeEnRouteTaxi || !resumen) {
      return;
    }
    const unit =
      resumen.unidades.find((u) => u.id === activeUnitId) ||
      resumen.unidades.find((u) => u.id === activeEnRouteTaxi.unidad_id) ||
      resumen.unidades[0];
    if (!unit || typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    let lastSentAt = 0;
    const dLat = activeEnRouteTaxi.destino_lat ?? -13.5356;
    const dLng = activeEnRouteTaxi.destino_lng ?? -71.9388;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSentAt < 3500) return;
        lastSentAt = now;
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;
        void apiFetch(`/api/negocio/${session.negocioId}/unidades/${unit.id}`, {
          method: 'PATCH',
          body: { lat: nextLat, lng: nextLng },
          token: session.token,
        })
          .then(() => {
            const distKm = haversineKm(nextLat, nextLng, dLat, dLng);
            if (distKm <= 0.15 && !arrivedTriggeredIdsRef.current.has(activeEnRouteTaxi.id)) {
              void handleMarkArrivedAtDestination(activeEnRouteTaxi);
            }
          })
          .catch(() => {
            // silent GPS tick retry on next interval
          });
      },
      () => {
        // user declined live geolocation watch
      },
      { enableHighAccuracy: true, maximumAge: 2500, timeout: 8000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [
    session?.negocioId,
    session?.rubro,
    session?.token,
    activeEnRouteTaxi?.id,
    activeEnRouteTaxi?.pin_validado,
    activeEnRouteTaxi?.viaje_etapa,
    activeUnitId,
  ]);

  const rollerBusinesses: BusinessRollerItem[] = (() => {
    const map = new Map<string, BusinessRollerItem>();
    for (const d of DEMO_ACCESS_GUIDE) {
      const rubro: Rubro =
        d.codigo.startsWith('NEG-TX') || d.codigo.startsWith('NEG-RC')
          ? 'TRANSPORTE'
          : d.codigo.startsWith('NEG-TU') || d.codigo.startsWith('NEG-VU')
          ? 'TURISMO'
          : d.codigo.startsWith('NEG-HO')
          ? 'HOTEL'
          : d.codigo.startsWith('NEG-RE')
          ? 'RESTAURANTE'
          : d.codigo.startsWith('NEG-FA')
          ? 'FARMACIA'
          : 'CASA_CAMBIO';
      map.set(d.codigo, {
        codigo: d.codigo,
        nombre: d.nota,
        rubro,
        demoPin: d.pin,
      });
    }
    if (Array.isArray(directorio)) {
      for (const b of directorio) {
        const demo = DEMO_ACCESS_GUIDE.find((d) => d.codigo === b.codigo);
        map.set(b.codigo, {
          codigo: b.codigo,
          nombre: b.nombre,
          rubro: b.rubro,
          zona: b.zona,
          demoPin: demo?.pin,
        });
      }
    }
    return Array.from(map.values());
  })();

  if (!session) {
    return (
      <div className="flex-1 w-full min-h-[calc(100dvh-3.5rem)] bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] px-4 sm:px-8 py-6 sm:py-10 pb-24 flex flex-col">
        <div className="w-full max-w-2xl mx-auto flex-1 flex flex-col space-y-6">
          <div className="text-center space-y-1.5 pt-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8C7330] dark:text-[#C8AE5E]">
              Portal Multinegocio La Chuspa
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
              {authMode === 'LOGIN' ? 'Acceso al Panel del Negocio' : 'Registra y Configura tu Negocio'}
            </h1>
            <p className="text-xs sm:text-sm text-[#4F5B69] dark:text-[#B8B2A4]">
              {authMode === 'LOGIN'
                ? 'Sesión protegida con PIN de 4 dígitos. Selecciona tu comercio en el rollo y digita tu PIN.'
                : 'Crea tu cuenta de prestador (Taxi, Restaurante, Botica, Turismo, Hotel, Oficio o Divisas) y configura tu panel.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#EFE9DA] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227]">
            <button
              type="button"
              onClick={() => {
                setAuthMode('LOGIN');
                setLoginError(null);
              }}
              className={`min-h-[44px] rounded-xl text-xs font-bold transition-colors ${
                authMode === 'LOGIN'
                  ? 'bg-white dark:bg-[#A6904B] text-[#041E42] dark:text-[#0E150F] shadow-xs'
                  : 'text-[#4F5B69] dark:text-[#B8B2A4] hover:text-[#041E42] dark:hover:text-[#F5F2E9]'
              }`}
            >
              Ya tengo código
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('REGISTER');
                setLoginError(null);
              }}
              className={`min-h-[44px] rounded-xl text-xs font-bold transition-colors ${
                authMode === 'REGISTER'
                  ? 'bg-white dark:bg-[#A6904B] text-[#041E42] dark:text-[#0E150F] shadow-xs'
                  : 'text-[#4F5B69] dark:text-[#B8B2A4] hover:text-[#041E42] dark:hover:text-[#F5F2E9]'
              }`}
            >
              Crear Nuevo Negocio
            </button>
          </div>

          {loginError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-500/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 font-semibold">
              {loginError}
            </div>
          )}

          {authMode === 'LOGIN' ? (
            <form onSubmit={handleLogin} className="w-full space-y-5">
              <BusinessRollerBox
                title="Rollo de Negocios · Selecciona tu comercio"
                subtitle="Gira o busca tu negocio por nombre, rubro o código"
                items={rollerBusinesses}
                selectedCodigo={loginCodigo}
                onSelectCodigo={(codigo, autoPin) => {
                  setLoginCodigo(codigo);
                  if (autoPin) setLoginPin(autoPin);
                  setLoginError(null);
                }}
                onConfirmCodigo={(codigo, autoPin) => {
                  setLoginCodigo(codigo);
                  if (autoPin) {
                    setLoginPin(autoPin);
                    void handleQuickSwitchBusiness(codigo);
                  }
                }}
                confirmLabel="Cargar negocio"
              />

              <div>
                <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  PIN de 4 dígitos ({loginCodigo})
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E] absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={loginPin}
                    onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full min-h-[48px] pl-10 pr-4 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-lg font-mono-tabular tracking-[0.35em] text-[#041E42] dark:text-[#F5F2E9]"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] text-sm font-bold chuspa-tactile-btn"
              >
                Ingresar al Panel
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterBusiness} className="max-w-4xl mx-auto space-y-4">
              {/* Agente IA Multi-Rubro: crea automáticamente el panel de control y unidades para cualquier negocio */}
              <AiBusinessBuilder
                nombreComercial={regNombre}
                zona={regZona}
                value={regPanelIa}
                onChange={(schema) => {
                  setRegPanelIa(schema);
                  setRegRubro(schema.rubro_base);
                  setRegTipoNegocio(schema.rubro_titulo);
                  setRegMacroCategoria(schema.macro_categoria || '');
                  setRegOficioEspecifico(schema.oficio_especifico || schema.rubro_titulo);
                  setRegOficioId(schema.oficio_id || '');
                  if (schema.unidades_medida.length > 0) {
                    setRegModalidades(schema.unidades_medida);
                    setNewServUnidadMedida(schema.unidades_medida[0]);
                  }
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div>
                  <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                    Rubro operativo base
                  </label>
                  <select
                    value={regRubro}
                    onChange={(e) => setRegRubro(e.target.value as Rubro)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
                  >
                    {(['TRANSPORTE', 'RESTAURANTE', 'FARMACIA', 'TURISMO', 'HOTEL', 'CASA_CAMBIO'] as Rubro[]).map(
                      (r) => (
                        <option key={r} value={r}>
                          {RUBRO_LABELS[r]}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <OficioAutocomplete
                    value={regOficioEspecifico || regTipoNegocio}
                    selectedOficio={regSelectedOficio}
                    label="Oficio o Categoría Universal (busca o crea cualquiera)"
                    placeholder="Ej: Sastre, Gasfitero, Pintor, Técnico de celulares, Ferretería..."
                    onSelectOficio={(oficio) => {
                      setRegSelectedOficio(oficio);
                      setRegTipoNegocio(oficio.nombre_oficial);
                      setRegMacroCategoria(oficio.macro_categoria);
                      setRegOficioEspecifico(oficio.nombre_oficial);
                      setRegOficioId(oficio.oficio_id);
                      setRegRubro(oficio.rubro_base || 'RESTAURANTE');
                      if (oficio.modalidades_disponibles.length > 0) {
                        setRegModalidades(oficio.modalidades_disponibles);
                        setNewServUnidadMedida(oficio.modalidades_disponibles[0]);
                      }
                      const panelAuto = buildClientFallbackPanelForRubro({
                        rubro_usuario: oficio.nombre_oficial,
                        nombre: regNombre || undefined,
                      });
                      const customCampos =
                        oficio.atributos_clave.length > 0
                          ? mapOficioAtributosToCampos(oficio.atributos_clave)
                          : panelAuto.campos_especificos;
                      setRegPanelIa({
                        ...panelAuto,
                        macro_categoria: oficio.macro_categoria,
                        oficio_especifico: oficio.nombre_oficial,
                        oficio_id: oficio.oficio_id,
                        sinonimos: oficio.sinonimos,
                        tipo_tarifa_sugerida: oficio.tipo_tarifa_sugerida,
                        campos_especificos: customCampos,
                      });
                    }}
                  />
                </div>
              </div>

              {/* Persona Natural DNI o Jurídica RUC */}
              <div className="rounded-2xl chuspa-cream-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={regTipoPersona}
                    onChange={(e) => {
                      setRegTipoPersona(e.target.value as 'NATURAL' | 'JURIDICA');
                      setRegDocVerificado(null);
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9]"
                  >
                    <option value="JURIDICA">Persona Jurídica (RUC)</option>
                    <option value="NATURAL">Persona Natural (DNI)</option>
                  </select>
                  {regDocVerificado?.validado && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16A34A] dark:text-[#4ADE80]">
                      <BadgeCheck className="w-3.5 h-3.5" /> Verificado
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={regTipoPersona === 'NATURAL' ? 8 : 11}
                    value={regDocNumero}
                    onChange={(e) => {
                      setRegDocNumero(e.target.value.replace(/\D/g, ''));
                      setRegDocVerificado(null);
                    }}
                    placeholder={regTipoPersona === 'NATURAL' ? 'DNI (8 dígitos)' : 'RUC (11 dígitos)'}
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                  />
                  <button
                    type="button"
                    onClick={handleLookupRegDoc}
                    disabled={regDocLoading}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] text-xs font-bold whitespace-nowrap chuspa-tactile-btn"
                  >
                    {regDocLoading ? 'Validando...' : 'Validar RENIEC/SUNAT'}
                  </button>
                </div>
                {regRazonSocial && (
                  <p className="text-[11px] text-[#16A34A] dark:text-[#4ADE80] font-semibold">
                    Titular: {regRazonSocial}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4]">
                  Modalidades de venta (Kilos, Arrobas, Unidades, etc.)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SALE_MODALITIES.map((mod) => {
                    const active = regModalidades.includes(mod);
                    return (
                      <button
                        key={mod}
                        type="button"
                        onClick={() =>
                          setRegModalidades((prev) =>
                            prev.includes(mod)
                              ? prev.length > 1
                                ? prev.filter((x) => x !== mod)
                                : prev
                              : [...prev, mod]
                          )
                        }
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                          active
                            ? 'bg-[#16A34A] text-white border-[#16A34A]'
                            : 'border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-[#4F5B69] dark:text-[#B8B2A4]'
                        }`}
                      >
                        {mod}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="text"
                required
                value={regNombre}
                onChange={(e) => setRegNombre(e.target.value)}
                placeholder="Nombre comercial (ej. Minimarket Imperial Cusco)"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="tel"
                  required
                  value={regTelefono}
                  onChange={(e) => setRegTelefono(e.target.value)}
                  placeholder="WhatsApp (+51...)"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={regPin}
                  onChange={(e) => setRegPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="PIN 4 dígitos"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-sm font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
              <input
                type="text"
                required
                value={regZona}
                onChange={(e) => setRegZona(e.target.value)}
                placeholder="Dirección o zona en Cusco"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
              />
              <div className="rounded-2xl border border-[#1D56F0]/25 dark:border-[#1D56F0]/40 bg-[#F4F8FF] dark:bg-blue-950/30 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-[#1D56F0] dark:text-[#93C5FD]">
                      {regGpsStatus === 'live'
                        ? `GPS del negocio activo (${regLat.toFixed(4)}, ${regLng.toFixed(4)})`
                        : 'Ubicación Real en Google Maps del Negocio'}
                    </p>
                    <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
                      Toca el mapa para fijar tu local o presiona Activar GPS para ubicarte automáticamente.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestRegGps}
                    disabled={regGpsStatus === 'loading'}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#1D56F0] hover:bg-[#1647CC] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 chuspa-tactile-btn"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>{regGpsStatus === 'loading' ? 'Ubicando...' : regGpsStatus === 'live' ? 'GPS Listo' : 'Activar GPS'}</span>
                  </button>
                </div>
                <CuscoGeoMap
                  mode="MARKET"
                  userLat={regLat}
                  userLng={regLng}
                  originLabel={regNombre.trim() || 'Tu Negocio'}
                  pins={[
                    {
                      id: 'reg-store-pin',
                      lat: regLat,
                      lng: regLng,
                      priceText: regPanelIa?.rubro_titulo || RUBRO_LABELS[regRubro],
                      sublabel: regZona,
                      detailTitle: regNombre.trim() || 'Ubicación de tu negocio',
                      tier: 'cheapest',
                      kind: 'MARKET',
                      isOpen: true,
                    },
                  ]}
                  gpsLive={regGpsStatus === 'live'}
                  onRequestGps={handleRequestRegGps}
                  onMapClick={(latVal, lngVal) => {
                    setRegLat(latVal);
                    setRegLng(lngVal);
                    setRegGpsStatus('live');
                  }}
                  heightClass="h-[220px] sm:h-[260px]"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] text-sm font-bold chuspa-tactile-btn"
              >
                {regPanelIa
                  ? `Crear Panel IA (${regPanelIa.rubro_titulo}) y Entrar`
                  : 'Crear y Configurar Mi Panel'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const nuevos = pedidos.filter(
    (p) => p.estado === 'PENDIENTE_CONFIRMACION' && p.negocio_id === session.negocioId
  );
  const enCurso = pedidos.filter(
    (p) => p.estado === 'CONFIRMADO_PREPARACION' && p.negocio_id === session.negocioId
  );
  const historial = pedidos.filter(
    (p) =>
      (p.estado === 'ENTREGADO_PAGADO' || p.estado === 'CANCELADO') &&
      p.negocio_id === session.negocioId
  );
  const referidosPorMi = pedidos.filter((p) => p.referido_negocio_id === session.negocioId);
  const roleTheme = RUBRO_PANEL_THEME[session.rubro] || RUBRO_PANEL_THEME.RESTAURANTE;
  const panelIa = resumen?.negocio?.panel_ia || null;

  const activeTaxiTrip = session.rubro === 'TRANSPORTE' ? enCurso[0] || null : null;
  const activeTaxiUnit =
    session.rubro === 'TRANSPORTE' && resumen
      ? resumen.unidades.find((u) => u.id === activeUnitId) ||
        resumen.unidades.find((u) => u.id === activeTaxiTrip?.unidad_id) ||
        resumen.unidades[0] ||
        null
      : null;
  let canNotifyNextRide = true;
  let activeTaxiRemKm = 0;
  let activeTaxiRemEta = 0;
  if (activeTaxiTrip) {
    const drvLat =
      activeTaxiUnit?.lat ??
      activeTaxiTrip.conductor_lat ??
      resumen?.negocio.lat ??
      -13.5174;
    const drvLng =
      activeTaxiUnit?.lng ??
      activeTaxiTrip.conductor_lng ??
      resumen?.negocio.lng ??
      -71.9765;
    const dLat = activeTaxiTrip.destino_lat ?? -13.5356;
    const dLng = activeTaxiTrip.destino_lng ?? -71.9388;
    activeTaxiRemKm = haversineKm(drvLat, drvLng, dLat, dLng);
    activeTaxiRemEta = Math.max(0, Math.round(activeTaxiRemKm * 3.1 + 1));
    canNotifyNextRide =
      activeTaxiTrip.pin_validado === 1 &&
      (activeTaxiTrip.viaje_etapa === 'LLEGADO_DESTINO' ||
        activeTaxiRemKm <= 1.0 ||
        activeTaxiRemEta <= 3);
  }

  const executiveMetrics: ExecutiveMetricItem[] = resumen
    ? [
        {
          id: 'saldo-libre',
          label: 'Disponible Libre',
          value: formatSoles(resumen.negocio.saldo_libre),
          hint: `Comisión ${resumen.regla_comision.porcentaje_plataforma}%`,
          tone: 'positive',
        },
        {
          id: 'saldo-total',
          label: 'Saldo Total',
          value: formatSoles(resumen.negocio.saldo),
          hint: 'Cuenta operativa',
        },
        {
          id: 'saldo-retenido',
          label: 'Retenido en Curso',
          value: formatSoles(resumen.negocio.saldo_retenido),
          hint: 'Se libera al validar PIN',
          tone: 'warning',
        },
        {
          id: 'pedidos-hoy',
          label: 'Pedidos Activos',
          value: `${nuevos.length + enCurso.length}`,
          hint: `${nuevos.length} nuevos · ${enCurso.length} en curso`,
          tone: 'accent',
        },
        {
          id: 'comisiones-b2b',
          label: 'Comisiones B2B',
          value: formatSoles(resumen.referidos_stats?.acreditado_centavos || 0),
          hint: `${resumen.referidos_stats?.aceptados_count || 0} en curso · ${resumen.referidos_stats?.completados_count || 0} pagadas (+${resumen.regla_comision.porcentaje_referido ?? 5}%)`,
          tone: 'positive',
        },
      ]
    : [];

  return (
    <div className={`w-full min-h-[calc(100dvh-3.5rem)] bg-[#FAF7F0] dark:bg-[#0E150F] px-3 sm:px-6 py-4 sm:py-6 space-y-5 ${session.rubro === 'TRANSPORTE' ? 'pb-36 md:pb-24' : 'pb-24 md:pb-12'}`}>
      <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
        <div className="flex-1 min-w-0">
          <BusinessRollerBox
            compact={true}
            title={`Rollo de Negocios · ${session.nombre}`}
            subtitle={`Panel activo: ${session.codigo}`}
            items={rollerBusinesses}
            selectedCodigo={session.codigo}
            onSelectCodigo={() => {}}
            onConfirmCodigo={(codigo) => {
              if (codigo !== session.codigo) {
                void handleQuickSwitchBusiness(codigo);
              }
            }}
            confirmLabel="Cambiar negocio"
          />
        </div>
        <button
          type="button"
          onClick={() => setSession(null)}
          className="glass-badge glass-badge-danger min-h-[44px] px-4 rounded-2xl shrink-0 chuspa-tactile-btn"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Salir</span>
        </button>
      </div>

      {/* Cabecera del Conductor (TRANSPORTE Liquid Glass) vs Otros Negocios */}
      {session.rubro === 'TRANSPORTE' ? (
        <section className="glass-card-elevated rounded-3xl overflow-hidden">
          <div className="border-b border-[#041E42]/10 dark:border-white/10 text-[#041E42] dark:text-[#F5F2E9] px-4 py-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#F6C700] dark:bg-[#A6904B] border border-[#D9B000] dark:border-[#8C7330] text-[#041E42] dark:text-[#0E150F] flex items-center justify-center text-xl shadow-xs shrink-0">
                🚕
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8C7330] dark:text-[#C8AE5E]">
                  Panel Taxista · {session.codigo}
                </p>
                <h1 className="font-display text-lg sm:text-xl font-bold truncate leading-tight text-[#041E42] dark:text-[#F5F2E9]">
                  {activeTaxiUnit?.conductor_nombre || session.nombre}
                </h1>
                <button
                  type="button"
                  onClick={() => void handleToggleDriverAvailability()}
                  className={`mt-1 glass-badge ${
                    activeTaxiUnit?.estado === 'DISPONIBLE' || resumen?.negocio.en_linea
                      ? 'glass-badge-success'
                      : 'glass-badge-danger'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      activeTaxiUnit?.estado === 'DISPONIBLE' || resumen?.negocio.en_linea
                        ? 'bg-emerald-500'
                        : 'bg-rose-500'
                    }`}
                  />
                  <span className="truncate">
                    {activeTaxiUnit?.estado === 'DISPONIBLE' || resumen?.negocio.en_linea
                      ? `En Servicio · GPS Cusco Activo${activeTaxiUnit ? ` (${activeTaxiUnit.placa})` : ''}`
                      : 'Pausado · Toca para activarte'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {resumen && (
                <button
                  type="button"
                  onClick={() => setRecargaOpen(true)}
                  title="Saldo libre / Recargar"
                  className="min-h-[42px] px-3.5 rounded-xl bg-white/80 dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] text-xs font-mono-tabular font-bold text-[#041E42] dark:text-[#C8AE5E] flex items-center gap-1.5 chuspa-tactile-btn"
                >
                  <Wallet className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E]" />
                  <span>{formatSoles(resumen.negocio.saldo_libre)}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-label={soundEnabled ? 'Silenciar alertas' : 'Activar alertas'}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-white/80 dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] flex items-center justify-center"
              >
                <Bell className={`w-4 h-4 ${soundEnabled ? 'text-[#8C7330] dark:text-[#C8AE5E]' : 'text-[#4F5B69] dark:text-[#9CA3AF]'}`} />
              </button>
              <button
                type="button"
                onClick={() => setSession(null)}
                className="glass-badge glass-badge-danger min-h-[42px] px-3.5 rounded-xl"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Salir</span>
              </button>
            </div>
          </div>

          <div className="bg-emerald-500/12 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 px-4 py-2.5 sm:px-6 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
              <div className="min-w-0 leading-tight">
                <p className="font-bold truncate">GPS Satelital Conectado</p>
                <p className="text-[11px] opacity-85 truncate">
                  Transmitiendo en vivo · {nuevos.length} solicitud(es) · {enCurso.length} en ruta
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={!activeTaxiUnit || driverGpsSending}
              onClick={() => void handleSendDriverGps()}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-50 chuspa-tactile-btn"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${driverGpsSending ? 'animate-spin' : ''}`} />
              <span>{driverGpsSending ? 'Calibrando...' : 'Calibrar'}</span>
            </button>
          </div>
        </section>
      ) : (
        <section
          style={panelIa ? { borderColor: `${panelIa.tema_color.primaryHex}55` } : undefined}
          className={`rounded-3xl p-5 sm:p-6 space-y-5 ${roleTheme.cardBg}`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p
                style={panelIa ? { color: panelIa.tema_color.primaryHex } : undefined}
                className={`text-xs uppercase tracking-[0.16em] font-bold ${roleTheme.accentText}`}
              >
                {panelIa?.badge_panel || roleTheme.badge} · {session.codigo}
              </p>
              <h1 className="font-display text-3xl font-bold text-[#041E42] dark:text-[#F5F2E9] mt-0.5">
                {session.nombre}
              </h1>
              {panelIa && (
                <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4] mt-0.5">
                  {panelIa.rubro_titulo} — {panelIa.subtitulo_panel}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {resumen && (
                <button
                  type="button"
                  onClick={handleToggleOnline}
                  className={`glass-badge min-h-[44px] px-3.5 rounded-xl whitespace-nowrap shrink-0 ${
                    resumen.negocio.en_linea ? 'glass-badge-success' : 'glass-badge-danger'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{resumen.negocio.en_linea ? 'En Línea' : 'Pausado'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#E2D9C6] dark:border-[#243227] bg-white/80 dark:bg-[#18241A] text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Bell className={`w-3.5 h-3.5 ${soundEnabled ? 'text-[#8C7330] dark:text-[#C8AE5E]' : 'text-[#4F5B69] dark:text-[#9CA3AF]'}`} />
                <span>{soundEnabled ? 'Voz & Timbre' : 'Silenciado'}</span>
              </button>
              {fcmState !== 'unsupported' && (
                <button
                  type="button"
                  disabled={fcmActivating}
                  onClick={async () => {
                    setFcmActivating(true);
                    const res = await enableFcmPushNotifications({
                      negocioId: session.negocioId,
                      role: 'BUSINESS',
                    });
                    setFcmActivating(false);
                    if (res.ok) {
                      setActionMsg({
                        type: 'ok',
                        text: 'Alertas push FCM y Service Worker activadas para órdenes PAGADAS.',
                      });
                    } else if (res.message) {
                      setActionMsg({ type: 'err', text: res.message });
                    }
                  }}
                  className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    fcmState === 'fcm-ready' || fcmState === 'sw-ready'
                      ? 'glass-badge glass-badge-success'
                      : 'border border-[#E2D9C6] dark:border-[#243227] bg-white/80 dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9]'
                  }`}
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>
                    {fcmActivating
                      ? 'Activando...'
                      : fcmState === 'fcm-ready' || fcmState === 'sw-ready'
                      ? 'Push FCM Activo'
                      : 'Activar Push FCM'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleUpdateWorkspaceGps()}
                disabled={driverGpsSending}
                className="glass-badge glass-badge-info min-h-[44px] px-3.5 rounded-xl whitespace-nowrap shrink-0"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{driverGpsSending ? 'Ubicando...' : 'GPS Celular'}</span>
              </button>
              <button
                type="button"
                onClick={() => loadWorkspace(false)}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#E2D9C6] dark:border-[#243227] bg-white/80 dark:bg-[#18241A] text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Actualizar</span>
              </button>
              <button
                type="button"
                onClick={() => setRecargaOpen(true)}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${roleTheme.primaryBtn}`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Recargar Saldo</span>
              </button>
            </div>
          </div>

          {executiveMetrics.length > 0 && (
            <div className="pt-2 border-t border-[#E2D9C6] dark:border-[#243227]">
              <ExecutiveKpiStrip metrics={executiveMetrics} />
            </div>
          )}

          {/* Pestañas */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'NUEVOS', label: `Reservas Pendientes (${nuevos.length})` },
                {
                  id: 'CHATS',
                  label:
                    chatsUnreadTotal > 0
                      ? `Chat Clientes (${chatsUnreadTotal})`
                      : `Chat Clientes (${chatThreads.length})`,
                },
                { id: 'EN_CURSO', label: `En curso (${enCurso.length})` },
                { id: 'HISTORIAL', label: `Historial (${historial.length})` },
                { id: 'REFERIDOS', label: `Canal Multiservicios (${referidosPorMi.length})` },
                { id: 'RUTAS_SOS', label: 'Ruta Colectivo & Despacho' },
                { id: 'CONFIGURACION', label: 'Configurar Mi Panel' },
                { id: 'GESTION', label: 'Catálogo y Movimientos' },
              ] as Array<{ id: BizTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  if (t.id === 'CHATS' && activeChatUserId) {
                    const activeTh = chatThreads.find((x) => x.usuario_id === activeChatUserId);
                    if (activeTh && activeTh.unread_count > 0) {
                      void handleMarkChatRead(activeChatUserId);
                    }
                  }
                  if (typeof window !== 'undefined' && window.innerWidth < 768) {
                    window.setTimeout(() => {
                      tabContentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 60);
                  }
                }}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 ${
                  tab === t.id
                    ? roleTheme.activeTab
                    : t.id === 'CHATS' && chatsUnreadTotal > 0
                    ? 'glass-badge glass-badge-success'
                    : 'border-[#E2D9C6] dark:border-[#243227] bg-[#FAF7F0] dark:bg-[#141E16] text-[#4F5B69] dark:text-[#D5CBB8] hover:border-[#8C7330] dark:hover:border-[#C8AE5E]'
                }`}
              >
                {t.id === 'CONFIGURACION' && <Settings className="w-3.5 h-3.5" />}
                {t.id === 'CHATS' && <MessageCircle className="w-3.5 h-3.5" />}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div ref={tabContentRef} className="scroll-mt-3" />

      {actionMsg && (
        <div
          className={`glass-badge w-full justify-start rounded-2xl px-4 py-3 text-xs sm:text-sm ${
            actionMsg.type === 'ok' ? 'glass-badge-success' : 'glass-badge-danger'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      {/* TAB NUEVOS (TRANSPORTE: Panel Operativo cálido + Solicitudes y Viajes Asignados) */}
      {tab === 'NUEVOS' && session.rubro === 'TRANSPORTE' && (() => {
        const activeUnit =
          resumen?.unidades.find((u) => u.id === activeUnitId) || resumen?.unidades[0];
        const isDriverAvailable = activeUnit ? activeUnit.estado === 'DISPONIBLE' : Boolean(resumen?.negocio.en_linea);

        return (
          <div className="space-y-4">
            {executiveMetrics.length > 0 && <ExecutiveKpiStrip metrics={executiveMetrics} />}

            {/* Tarjeta Principal Panel Operativo (cálida y táctil) */}
            <div className="rounded-3xl chuspa-paper-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8C7330] dark:text-[#C8AE5E]">
                    Panel Operativo
                  </p>
                  <h2 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9] mt-0.5">
                    {enCurso.length > 0 ? 'Mis Viajes Asignados' : 'Solicitudes Disponibles'}
                  </h2>
                  <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] mt-0.5">
                    Tienes {enCurso.length} carrera(s) activa(s) y {nuevos.length} solicitud(es) esperando respuesta.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleDriverAvailability()}
                  className="p-1 rounded-full bg-[#FAF7F0] dark:bg-[#18241A] border border-[#D5CBB8] dark:border-[#2E3D31] inline-flex items-center gap-1 shrink-0 min-h-[44px]"
                >
                  <span
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold ${
                      !isDriverAvailable ? 'bg-[#BE123C] text-white' : 'text-[#4F5B69] dark:text-[#B8B2A4]'
                    }`}
                  >
                    Ocupado
                  </span>
                  <span
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold ${
                      isDriverAvailable ? 'bg-[#16A34A] text-white' : 'text-[#4F5B69] dark:text-[#B8B2A4]'
                    }`}
                  >
                    Disponible
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {resumen && resumen.unidades.length > 1 && (
                  <select
                    value={activeUnit?.id ?? ''}
                    onChange={(e) => setActiveUnitId(Number(e.target.value))}
                    className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#18241A] border border-[#D5CBB8] dark:border-[#2E3D31] text-[#041E42] dark:text-[#F5F2E9] text-xs font-semibold"
                  >
                    {resumen.unidades.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.conductor_nombre} · {u.placa}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => setTab('CHATS')}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1.5 chuspa-tactile-btn"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>
                    Chats{chatsUnreadTotal > 0 ? ` (${chatsUnreadTotal})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('CONFIGURACION')}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] hover:bg-[#F0ECE1] dark:hover:bg-[#1F2D21] border border-[#D5CBB8] dark:border-[#2E3D31] text-[#041E42] dark:text-[#F5F2E9] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Mi Taxi</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('RUTAS_SOS')}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] hover:bg-[#F0ECE1] dark:hover:bg-[#1F2D21] border border-[#D5CBB8] dark:border-[#2E3D31] text-[#041E42] dark:text-[#F5F2E9] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Route className="w-3.5 h-3.5" />
                  <span>Colectivo &amp; SOS</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('REFERIDOS')}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] hover:bg-[#F0ECE1] dark:hover:bg-[#1F2D21] border border-[#D5CBB8] dark:border-[#2E3D31] text-[#041E42] dark:text-[#F5F2E9] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Canal Multiservicios ({referidosPorMi.length})</span>
                </button>
              </div>
            </div>

            {/* Tarjeta de Viaje Asignado Activo */}
            {enCurso.map((p) => {
              const pinDone = p.pin_validado === 1;
              const arrived = p.viaje_etapa === 'LLEGADO_DESTINO';
              return (
                <article
                  key={`assigned-${p.id}`}
                  className="rounded-3xl chuspa-ticket-card border-2 border-[#A6904B]/55 p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E] shrink-0" />
                        <span className="truncate">{p.cliente_nombre}</span>
                      </p>
                      <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] truncate">
                        {p.item_nombre} · {p.codigo}
                      </p>
                      <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] truncate">
                        Destino: {p.destino_texto || 'Destino en Cusco'}
                      </p>
                    </div>
                    <p className="font-mono-tabular text-xl font-extrabold text-[#16A34A] dark:text-[#4ADE80] shrink-0">
                      {formatSoles(p.monto_centavos)}
                    </p>
                  </div>

                  {activeTaxiTrip?.id === p.id && (
                    <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                      {canNotifyNextRide
                        ? `Estás a ${activeTaxiRemEta} min (${activeTaxiRemKm.toFixed(1)} km) de llegar: alertas de nuevos viajes ACTIVADAS.`
                        : pinDone
                          ? `En ruta al Destino B (${activeTaxiRemEta} min restantes).`
                          : 'Dirígete al Punto A para recoger al pasajero y validar su PIN.'}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-2.5 chuspa-ticket-divider">
                    <span className="text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                      {arrived
                        ? 'Llegó a Destino'
                        : pinDone
                          ? 'Pasajero a Bordo'
                          : 'En Camino al Pasajero'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab('EN_CURSO')}
                      className="min-h-[44px] px-4 rounded-xl bg-[#041E42] dark:bg-[#A6904B] hover:bg-[#0A2B5C] dark:hover:bg-[#917C3D] text-[#F6C700] dark:text-[#0E150F] text-xs font-extrabold inline-flex items-center gap-1.5 chuspa-tactile-btn"
                    >
                      <span>Abrir Ruta</span>
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}

            {/* Solicitudes Entrantes estilo inDrive + Radar en Mapa */}
            {nuevos.length === 0 ? (
              <div className="rounded-3xl chuspa-paper-card p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                  Sin solicitudes nuevas esperando en este momento.
                </p>
                <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                  Mantén el servicio en Disponible y pulsa «Calibrar» arriba para actualizar tu GPS en vivo.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E]">
                    Solicitudes de pasajeros ({nuevos.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('EN_CURSO')}
                    className="text-xs font-bold text-[#1D56F0] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>Ver mapa radar</span>
                  </button>
                </div>

                {nuevos.map((p) => {
                  const kmStr = (p.distancia_km ?? 2.8).toFixed(1).replace('.', ',');
                  const etaStr = `${p.eta_min ?? 6} min`;
                  return (
                    <article
                      key={p.id}
                      onClick={() => {
                        setSelectedRideOrder(p);
                        setCustomCounterOpen(false);
                      }}
                      className="rounded-3xl chuspa-ticket-card border-2 border-[#A6904B]/40 p-4 sm:p-5 hover:border-[#041E42] dark:hover:border-[#C8AE5E] transition-colors cursor-pointer space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-full bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] flex items-center justify-center font-display font-bold text-lg shrink-0">
                            {p.cliente_nombre.slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">{p.cliente_nombre}</p>
                            <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] font-mono-tabular">
                              ★ 4.9 · {etaStr} · ~{kmStr} km · {p.metodo_pago}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono-tabular text-xl font-extrabold text-[#16A34A] dark:text-[#4ADE80]">
                            {formatSoles(p.monto_centavos)}
                          </p>
                          <p className="text-[11px] font-semibold text-[#8C7330] dark:text-[#C8AE5E]">
                            {p.contraoferta_centavos ? 'Contraoferta' : 'Tarifa cliente'}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] p-3 space-y-1.5 text-xs">
                        <p className="flex items-center gap-2 font-medium text-[#041E42] dark:text-[#F5F2E9] truncate">
                          <span className="w-5 h-5 rounded-full bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] text-[10px] font-extrabold inline-flex items-center justify-center shrink-0">
                            A
                          </span>
                          <span className="truncate">{p.origen_texto || 'Ubicación GPS del pasajero'}</span>
                        </p>
                        <p className="flex items-center gap-2 text-[#4F5B69] dark:text-[#B8B2A4] truncate">
                          <span className="w-5 h-5 rounded-full bg-[#16A34A] text-white text-[10px] font-extrabold inline-flex items-center justify-center shrink-0">
                            B
                          </span>
                          <span className="truncate">{p.destino_texto || 'Destino en Cusco'}</span>
                        </p>
                      </div>

                      <div
                        className="flex flex-wrap items-center justify-between gap-2 pt-1 chuspa-ticket-divider"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {p.pago_estado && (
                            <span className="font-bold text-[#16A34A] dark:text-[#4ADE80]">
                              {p.pago_estado}
                              {p.pago_referencia ? ` #${p.pago_referencia}` : ''}
                            </span>
                          )}
                          {p.cliente_documento_numero && (
                            <span className="inline-flex items-center gap-1 font-mono-tabular text-[#16A34A] dark:text-[#4ADE80] font-semibold">
                              <BadgeCheck className="w-3.5 h-3.5" />
                              {p.cliente_documento_tipo || 'DNI'}: {p.cliente_documento_numero}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 ml-auto">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRideOrder(p);
                              setCustomCounterOpen(false);
                            }}
                            className="min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] text-xs font-bold inline-flex items-center gap-1"
                          >
                            <MapPin className="w-3.5 h-3.5 text-[#1D56F0] dark:text-[#60A5FA]" />
                            <span>Ver Ruta</span>
                          </button>
                          <button
                            type="button"
                            disabled={acceptingOrderId === p.id || rejectingOrderId === p.id}
                            onClick={() => void handleAccept(p.id)}
                            className="min-h-[44px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1 chuspa-tactile-btn"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{acceptingOrderId === p.id ? 'Aceptando...' : 'Aceptar'}</span>
                          </button>
                        </div>
                      </div>
                      {orderCardErrors[p.id] && (
                        <div className="rounded-xl border border-[#BE123C]/35 bg-[#FFF1F2] dark:bg-rose-950/35 px-3 py-2 text-xs font-semibold text-[#9F1239] dark:text-rose-200">
                          {orderCardErrors[p.id]}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB NUEVOS (Negocios no-taxi con Mapa Centrado + Fichas Perforadas) */}
      {tab === 'NUEVOS' && session.rubro !== 'TRANSPORTE' && (() => {
        const bizLat = resumen?.negocio.lat ?? -13.5167;
        const bizLng = resumen?.negocio.lng ?? -71.9788;
        const bizOrderPins: GeoMapPin[] = nuevos.map((p, idx) => {
          const angle = (idx * 68 * Math.PI) / 180;
          const radius = 0.0028 + (idx % 3) * 0.0014;
          return {
            id: `biz-ord-${p.id}`,
            lat: p.origen_lat ?? bizLat + Math.sin(angle) * radius,
            lng: p.origen_lng ?? bizLng + Math.cos(angle) * radius,
            priceText: formatSoles(p.monto_centavos),
            sublabel: p.cliente_nombre,
            detailTitle: p.item_nombre,
            tier: p.monto_centavos >= 5000 ? 'cheapest' : 'mid',
            kind: 'MARKET',
            isOpen: true,
          };
        });

        return (
          <div className="space-y-4">
            {panelIa && <AiDynamicToolsBar panelIa={panelIa} />}
            <section className="chuspa-paper-card p-3 sm:p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  Mapa de pedidos entrantes ({nuevos.length}) · Pulsa un pin para abrir la ficha del cliente
                </p>
                <span className="text-[11px] font-mono-tabular font-semibold text-[#4F5B69] dark:text-[#B8B2A4]">
                  {resumen?.negocio.zona || 'Cusco'}
                </span>
              </div>
              <div className="rounded-2xl overflow-hidden border border-[#E2D9C6] dark:border-[#243227]">
                <CuscoGeoMap
                  mode="MARKET"
                  userLat={bizLat}
                  userLng={bizLng}
                  originLabel={resumen?.negocio.nombre || 'Tu local'}
                  pins={bizOrderPins}
                  selectedPinId={selectedBizOrder ? `biz-ord-${selectedBizOrder.id}` : null}
                  onSelectPin={(pinId) => {
                    const found = nuevos.find((p) => `biz-ord-${p.id}` === pinId);
                    if (found) setSelectedBizOrder(found);
                  }}
                  onRequestPinAction={(pinId) => {
                    const found = nuevos.find((p) => `biz-ord-${p.id}` === pinId);
                    if (found) setSelectedBizOrder(found);
                  }}
                  heightClass="h-[300px] sm:h-[360px]"
                />
              </div>
            </section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {nuevos.length === 0 ? (
                <div className="md:col-span-2 chuspa-paper-card p-10 text-center text-sm font-medium text-[#4F5B69] dark:text-[#B8B2A4]">
                  No hay solicitudes nuevas en este momento. Solo recibes pedidos de tu categoría ({RUBRO_LABELS[session.rubro]}).
                </div>
              ) : (
                nuevos.map((p) => (
                  <article
                    key={p.id}
                    onClick={() => setSelectedBizOrder(p)}
                    className="chuspa-ticket-card p-5 space-y-4 cursor-pointer hover:border-[#A6904B] transition-colors"
                  >
                    <PerforatedTicketSummary
                      code={p.codigo}
                      title={p.item_nombre}
                      businessName={`Cliente: ${p.cliente_nombre}`}
                      categoryLabel={p.metodo_pago}
                      totalCentavos={p.monto_centavos}
                      lines={[
                        ...(p.transcripcion ? [{ label: 'Detalle', value: p.transcripcion }] : []),
                        ...(p.pago_estado ? [{ label: 'Pago', value: p.pago_estado }] : []),
                        ...(p.cliente_documento_numero
                          ? [
                              {
                                label: p.cliente_documento_tipo || 'DNI',
                                value: `${p.cliente_documento_numero}${
                                  p.cliente_documento_verificado ? ' · Verificado' : ''
                                }`,
                              },
                            ]
                          : []),
                        ...(p.pago_referencia
                          ? [{ label: 'Operación', value: `#${p.pago_referencia}` }]
                          : []),
                      ]}
                    />

                    {orderCardErrors[p.id] && (
                      <div className="rounded-xl border border-[#BE123C]/35 bg-[#FFF1F2] dark:bg-rose-950/35 px-3 py-2 text-xs font-semibold text-[#9F1239] dark:text-rose-200">
                        {orderCardErrors[p.id]}
                      </div>
                    )}

                    <div
                      className="flex flex-wrap gap-2.5 pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedBizOrder(p)}
                        className="min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center gap-1.5"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#041E42] dark:text-[#C8AE5E]" />
                        <span>Ver ficha</span>
                      </button>
                      <button
                        type="button"
                        disabled={acceptingOrderId === p.id || rejectingOrderId === p.id}
                        onClick={() => void handleReject(p.id)}
                        className="flex-1 min-h-[44px] rounded-xl border border-[#F2C6CE] dark:border-rose-700/60 bg-[#FFF5F7] dark:bg-rose-950/35 text-[#B91C1C] dark:text-rose-300 text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        <X className="w-4 h-4" />
                        <span>{rejectingOrderId === p.id ? 'Rechazando...' : 'Rechazar'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={acceptingOrderId === p.id || rejectingOrderId === p.id}
                        onClick={() => void handleAccept(p.id)}
                        className="flex-1 min-h-[44px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-1.5 chuspa-tactile-btn"
                      >
                        <Check className="w-4 h-4" />
                        <span>{acceptingOrderId === p.id ? 'Aceptando...' : 'Aceptar'}</span>
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB CHATS SINCRONIZADOS CON CLIENTES LA CHUSPA */}
      {tab === 'CHATS' && (() => {
        const activeThread =
          chatThreads.find((t) => t.usuario_id === activeChatUserId) || chatThreads[0] || null;
        return (
          <section className="chuspa-paper-card overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[540px]">
            {/* Lista de clientes */}
            <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-[#E2D9C6] dark:border-[#243227] bg-[#FAF7F0] dark:bg-[#141E16] flex flex-col">
              <div className="px-4 py-3.5 border-b border-[#E2D9C6] dark:border-[#243227] bg-[#F5F2EA] dark:bg-[#18241A] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-extrabold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80]" />
                    <span>Chats de Clientes</span>
                  </h2>
                  <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
                    Consultas sincronizadas desde La Chuspa Chat
                  </p>
                </div>
                {chatsUnreadTotal > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#16A34A] text-white text-[11px] font-bold font-mono-tabular">
                    {chatsUnreadTotal}
                  </span>
                )}
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#E2D9C6]/70 dark:divide-[#243227] max-h-[480px]">
                {chatThreads.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#4F5B69] dark:text-[#B8B2A4] space-y-2">
                    <p className="font-bold text-[#041E42] dark:text-[#F5F2E9]">Aún no hay chats de clientes.</p>
                    <p>
                      Cuando un cliente te escriba desde tu catálogo, aparecerá aquí con alerta sonora y notificación WhatsApp.
                    </p>
                  </div>
                ) : (
                  chatThreads.map((th) => {
                    const isActive = activeThread?.usuario_id === th.usuario_id;
                    return (
                      <button
                        key={th.usuario_id}
                        type="button"
                        onClick={() => {
                          setActiveChatUserId(th.usuario_id);
                          if (th.unread_count > 0) void handleMarkChatRead(th.usuario_id);
                        }}
                        className={`w-full px-4 py-3 text-left flex items-start gap-3 transition-colors ${
                          isActive ? 'bg-emerald-50 dark:bg-emerald-950/35' : 'hover:bg-[#F5F2EA] dark:hover:bg-[#18241A]'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] font-bold text-xs flex items-center justify-center shrink-0">
                          {th.cliente_nombre.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold truncate text-[#041E42] dark:text-[#F5F2E9]">
                              {th.cliente_nombre}
                            </p>
                            {th.unread_count > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-[#16A34A] text-white text-[10px] font-bold font-mono-tabular shrink-0">
                                {th.unread_count}
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-[#4F5B69] dark:text-[#B8B2A4] truncate">
                            {th.documento_tipo} {th.documento_numero} · {th.whatsapp_masked}
                          </p>
                          <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8] truncate mt-0.5">
                            {th.last_message}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Conversación activa */}
            <div className="md:col-span-8 flex flex-col bg-[#F5F2EA] dark:bg-[#0E150F]">
              {activeThread ? (
                <>
                  <div className="px-4 py-3 bg-white dark:bg-[#141E16] border-b border-[#E2D9C6] dark:border-[#243227] flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                        {activeThread.cliente_nombre}
                      </p>
                      <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
                        {activeThread.documento_tipo} {activeThread.documento_numero} · WhatsApp {activeThread.whatsapp_masked}
                      </p>
                    </div>
                    {activeThread.unread_count > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkChatRead(activeThread.usuario_id)}
                        className="min-h-[36px] px-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 text-[#16A34A] dark:text-[#4ADE80] text-[11px] font-bold"
                      >
                        Marcar como leído
                      </button>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[380px]">
                    {activeThread.mensajes.map((msg) => {
                      const isBusiness = msg.remitente !== 'USER';
                      const prodPhoto = isSafePhotoUrl(msg.meta?.producto_foto_url)
                        ? msg.meta?.producto_foto_url || ''
                        : '';
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isBusiness ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm shadow-xs space-y-2 ${
                              isBusiness
                                ? 'bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-300 dark:border-emerald-700/60 text-[#041E42] dark:text-[#F5F2E9] rounded-tr-xs'
                                : 'bg-white dark:bg-[#141E16] text-[#041E42] dark:text-[#F5F2E9] border border-[#E2D9C6] dark:border-[#243227] rounded-tl-xs'
                            }`}
                          >
                            {msg.meta?.producto_titulo && (
                              <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] p-2 flex items-center gap-2.5">
                                {prodPhoto ? (
                                  <img
                                    src={prodPhoto}
                                    alt={msg.meta.producto_titulo}
                                    referrerPolicy="no-referrer"
                                    className="w-11 h-11 rounded-lg object-cover shrink-0 border border-[#E2D9C6] dark:border-[#243227]"
                                  />
                                ) : (
                                  <div className="w-11 h-11 rounded-lg bg-white dark:bg-[#141E16] border border-[#E2D9C6] dark:border-[#243227] flex items-center justify-center shrink-0">
                                    <ImageIcon className="w-4 h-4 text-[#4F5B69] dark:text-[#B8B2A4]" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="text-xs font-bold truncate text-[#041E42] dark:text-[#F5F2E9]">
                                    {msg.meta.producto_titulo}
                                  </p>
                                  {typeof msg.meta.producto_precio_centavos === 'number' && (
                                    <p className="font-mono-tabular text-[11px] font-extrabold text-[#16A34A] dark:text-[#4ADE80]">
                                      {formatSoles(msg.meta.producto_precio_centavos)}
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}
                            <p className="leading-relaxed whitespace-pre-wrap">{msg.texto}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Barra rápida para compartir productos del catálogo con foto y precio */}
                  {resumen && resumen.servicios.length > 0 && (
                    <div className="px-3 py-2 bg-[#FAF7F0] dark:bg-[#141E16] border-t border-[#E2D9C6] dark:border-[#243227] flex items-center gap-2 overflow-x-auto">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#C8AE5E] shrink-0">
                        Enviar producto:
                      </span>
                      {resumen.servicios.slice(0, 6).map((srv) => (
                        <button
                          key={`share-srv-${srv.id}`}
                          type="button"
                          disabled={chatSending}
                          onClick={() =>
                            void handleSendBusinessChatReply(
                              undefined,
                              `📦 ${srv.nombre} — ${formatSoles(srv.precio_centavos)} (${srv.unidad_medida || 'Unidad'}). ¿Deseas confirmar tu pedido?`,
                              {
                                producto_titulo: srv.nombre,
                                producto_precio_centavos: srv.precio_centavos,
                                producto_foto_url: srv.foto_url || null,
                              },
                              'TARJETA'
                            )
                          }
                          className="min-h-[36px] px-2.5 rounded-lg border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-[11px] font-semibold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5 shrink-0 hover:border-[#16A34A]"
                        >
                          {isSafePhotoUrl(srv.foto_url) && (
                            <img
                              src={srv.foto_url || ''}
                              alt={srv.nombre}
                              referrerPolicy="no-referrer"
                              className="w-5 h-5 rounded object-cover"
                            />
                          )}
                          <span className="truncate max-w-[140px]">{srv.nombre}</span>
                          <span className="font-mono-tabular text-[#16A34A] dark:text-[#4ADE80] font-bold">
                            {formatSoles(srv.precio_centavos)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void handleSendBusinessChatReply(e)}
                    className="p-3 bg-white dark:bg-[#141E16] border-t border-[#E2D9C6] dark:border-[#243227] flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={chatReplyText}
                      onChange={(e) => setChatReplyText(e.target.value)}
                      placeholder={`Responder a ${activeThread.cliente_nombre} (notificación WhatsApp)...`}
                      className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
                    />
                    <button
                      type="submit"
                      disabled={!chatReplyText.trim() || chatSending}
                      className="min-h-[44px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 shrink-0 chuspa-tactile-btn"
                    >
                      <Send className="w-4 h-4" />
                      <span>{chatSending ? 'Enviando...' : 'Responder'}</span>
                    </button>
                  </form>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                  Selecciona una conversación para responder en tiempo real al cliente.
                </div>
              )}
            </div>
          </section>
        );
      })()}

      {/* TAB EN CURSO / NAVEGAR EN RUTA */}
      {tab === 'EN_CURSO' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {enCurso.length === 0 ? (
            session.rubro === 'TRANSPORTE' ? (
              (() => {
                const drvLat = activeTaxiUnit?.lat ?? resumen?.negocio.lat ?? -13.5174;
                const drvLng = activeTaxiUnit?.lng ?? resumen?.negocio.lng ?? -71.9765;
                const radarPins: GeoMapPin[] = nuevos.map((p, idx) => {
                  const angle = (idx * 72 * Math.PI) / 180;
                  return {
                    id: `ride-${p.id}`,
                    lat: p.origen_lat ?? drvLat + Math.sin(angle) * 0.0045,
                    lng: p.origen_lng ?? drvLng + Math.cos(angle) * 0.0045,
                    priceText: formatSoles(p.monto_centavos),
                    sublabel: p.cliente_nombre,
                    detailTitle: `${p.origen_texto || 'Pasajero'} → ${p.destino_texto || 'Cusco'}`,
                    tier: p.monto_centavos >= 2000 ? 'cheapest' : 'mid',
                    kind: 'DRIVER',
                    isOpen: true,
                  };
                });
                return (
                  <div className="md:col-span-2 chuspa-paper-card overflow-hidden">
                    <CuscoGeoMap
                      mode="TAXI"
                      driverNavStyle
                      driverNavInfoText={`Radar en Vivo · ${nuevos.length} solicitudes`}
                      driverNavStartLabel="Solicitudes"
                      onDriverNavStart={() => setTab('NUEVOS')}
                      userLat={drvLat}
                      userLng={drvLng}
                      originLabel={
                        activeTaxiUnit
                          ? `${activeTaxiUnit.conductor_nombre} (${activeTaxiUnit.placa})`
                          : 'Mi Taxi GPS'
                      }
                      pins={radarPins}
                      selectedPinId={selectedRideOrder ? `ride-${selectedRideOrder.id}` : null}
                      onSelectPin={(pinId) => {
                        const found = nuevos.find((p) => `ride-${p.id}` === pinId);
                        if (found) {
                          setSelectedRideOrder(found);
                          setCustomCounterOpen(false);
                        }
                      }}
                      onRequestPinAction={(pinId) => {
                        const found = nuevos.find((p) => `ride-${p.id}` === pinId);
                        if (found) {
                          setSelectedRideOrder(found);
                          setCustomCounterOpen(false);
                        }
                      }}
                      onRequestGps={() => void handleSendDriverGps()}
                      gpsLive={driverGpsSending}
                      heightClass="h-[340px] sm:h-[420px]"
                    />
                    <div className="p-5 flex flex-wrap items-center justify-between gap-3 bg-[#FAF7F0] dark:bg-[#141E16] border-t border-[#E2D9C6] dark:border-[#243227]">
                      <div>
                        <p className="text-sm font-extrabold text-[#041E42] dark:text-[#F5F2E9]">Sin carrera activa asignada</p>
                        <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                          Toca un pin en el mapa o revisa tus solicitudes para iniciar un recorrido.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('NUEVOS')}
                        className="min-h-[44px] px-4 rounded-xl bg-[#041E42] dark:bg-[#A6904B] hover:bg-[#0A2B5C] dark:hover:bg-[#917C3D] text-[#F6C700] dark:text-[#0E150F] text-xs font-extrabold chuspa-tactile-btn"
                      >
                        Ver Solicitudes ({nuevos.length})
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="md:col-span-2 chuspa-paper-card p-10 text-center text-sm font-medium text-[#4F5B69] dark:text-[#B8B2A4]">
                Sin servicios en curso.
              </div>
            )
          ) : (
            enCurso.map((p) => {
              const isTaxiOrder = p.categoria === 'TRANSPORTE' || session.rubro === 'TRANSPORTE';
              if (isTaxiOrder) {
                const activeUnit =
                  resumen?.unidades.find((u) => u.id === activeUnitId) ||
                  resumen?.unidades.find((u) => u.id === p.unidad_id) ||
                  resumen?.unidades[0];
                const oLat = p.origen_lat ?? -13.5167;
                const oLng = p.origen_lng ?? -71.9788;
                const dLat = p.destino_lat ?? -13.5356;
                const dLng = p.destino_lng ?? -71.9388;
                const drvLat =
                  activeUnit?.lat ??
                  p.conductor_lat ??
                  p.unidad_lat ??
                  resumen?.negocio.lat ??
                  -13.5174;
                const drvLng =
                  activeUnit?.lng ??
                  p.conductor_lng ??
                  p.unidad_lng ??
                  resumen?.negocio.lng ??
                  -71.9765;
                const pickupKm = Math.max(0.2, haversineKm(drvLat, drvLng, oLat, oLng));
                const pickupEta = Math.max(1, Math.round(pickupKm * 3.2 + 1));
                const tripKm = Math.max(0.8, p.distancia_km ?? haversineKm(oLat, oLng, dLat, dLng));
                const tripEta = p.eta_min || Math.max(4, Math.round(tripKm * 3.1 + 2));
                const pinValidated = p.pin_validado === 1;
                const arrivedDest = p.viaje_etapa === 'LLEGADO_DESTINO';
                const remDestKm = haversineKm(drvLat, drvLng, dLat, dLng);
                const remDestEta = Math.max(0, Math.round(remDestKm * 3.1 + 1));
                const nearFinish = pinValidated && (arrivedDest || remDestKm <= 1.0 || remDestEta <= 3);
                const phoneDigits = (p.cliente_telefono || '').replace(/\D/g, '');
                const waDigits = phoneDigits.startsWith('51')
                  ? phoneDigits
                  : phoneDigits.length === 9
                    ? `51${phoneDigits}`
                    : phoneDigits;

                return (
                  <article
                    key={p.id}
                    className="md:col-span-2 chuspa-paper-card overflow-hidden"
                  >
                    {/* Mapa limpio estilo Google Maps con HUD superior (tiempo/km, Iniciar, recentrar, Maps, Waze) */}
                    <CuscoGeoMap
                      mode="TAXI"
                      driverNavStyle
                      driverNavInfoText={
                        pinValidated
                          ? `${remDestEta} min (${remDestKm.toFixed(1)} km)`
                          : `${pickupEta} min (${pickupKm.toFixed(1)} km)`
                      }
                      driverNavStartLabel={
                        arrivedDest
                          ? 'Finalizar'
                          : pinValidated
                            ? 'Avanzar'
                            : 'Iniciar'
                      }
                      onDriverNavStart={() => {
                        if (!pinValidated) {
                          pinSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          return;
                        }
                        if (arrivedDest) {
                          setArrivalModalOrder(p);
                          return;
                        }
                        void handleStepDriverTowardDestination(p, 'STEP');
                      }}
                      userLat={oLat}
                      userLng={oLng}
                      originLabel={p.origen_texto || 'Recoger pasajero (A)'}
                      destLat={dLat}
                      destLng={dLng}
                      destLabel={p.destino_texto || 'Destino (B)'}
                      driverLat={drvLat}
                      driverLng={drvLng}
                      driverLabel={
                        activeUnit
                          ? `${activeUnit.conductor_nombre} (${activeUnit.placa})`
                          : p.conductor_nombre
                            ? `${p.conductor_nombre} (${p.placa || 'Taxi'})`
                            : 'Mi Taxi GPS'
                      }
                      followDriver={pinValidated}
                      activeLeg={pinValidated ? 'TO_DESTINATION' : 'TO_PICKUP'}
                      gpsLive={Boolean(activeUnit?.lat && activeUnit?.lng) || pinValidated}
                      onRequestGps={() => void handleSendDriverGps()}
                      pins={[]}
                      heightClass="h-[320px] sm:h-[380px]"
                    />

                    {/* Hoja cálida inferior estilo navegación del conductor */}
                    <div className="p-4 sm:p-6 space-y-4 bg-[#FAF7F0] dark:bg-[#141E16] border-t border-[#E2D9C6] dark:border-[#243227]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-2xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] flex items-center justify-center font-display font-bold text-xl shrink-0 shadow-xs">
                            {p.cliente_nombre.slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0 space-y-1">
                            <h3 className="font-display text-lg sm:text-xl font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                              {p.cliente_nombre}
                            </h3>
                            <p className="text-xs px-2.5 py-1 rounded-lg bg-white dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] text-[#041E42] dark:text-[#F5F2E9] font-semibold inline-block max-w-full truncate">
                              {p.item_nombre} · {p.codigo}
                            </p>
                            {p.cliente_documento_numero && (
                              <p className="flex items-center gap-1 text-[11px] font-mono-tabular text-[#16A34A] dark:text-[#4ADE80] font-semibold">
                                <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {p.cliente_documento_tipo || 'DNI'}: {p.cliente_documento_numero}
                                </span>
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono-tabular text-2xl font-extrabold text-[#16A34A] dark:text-[#4ADE80] leading-none">
                            {formatSoles(p.monto_centavos)}
                          </p>
                          <span className="mt-1.5 inline-block px-2.5 py-0.5 rounded-full bg-white dark:bg-[#18241A] border border-[#D5CBB8] dark:border-[#2E3D31] text-[10px] font-extrabold uppercase tracking-wider text-[#041E42] dark:text-[#F5F2E9]">
                            {p.metodo_pago}
                          </span>
                        </div>
                      </div>

                      {/* Caja Partida A -> Destino B */}
                      <div className="chuspa-cream-card p-3.5 space-y-2.5 text-xs">
                        <div className="flex items-start gap-2.5">
                          <span className="w-6 h-6 rounded-full bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                            A
                          </span>
                          <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#B8B2A4]">
                              {pinValidated ? 'Partida (Pasajero a bordo)' : 'Partida / Recojo'}
                            </p>
                            <p className="text-sm font-semibold text-[#041E42] dark:text-[#F5F2E9] leading-snug">
                              {p.origen_texto || 'Ubicación GPS del pasajero'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-2.5 pt-2 border-t border-[#E2D9C6] dark:border-[#243227]">
                          <span className="w-6 h-6 rounded-full bg-[#16A34A] text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                            B
                          </span>
                          <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#B8B2A4]">
                              Entrega / Destino ({tripEta} min · {tripKm.toFixed(1)} km)
                            </p>
                            <p className="text-sm font-semibold text-[#041E42] dark:text-[#F5F2E9] leading-snug">
                              {p.destino_texto || 'Destino en Cusco'}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Botones Llamar y WhatsApp */}
                      <div className="grid grid-cols-2 gap-3">
                        <a
                          href={phoneDigits ? `tel:${phoneDigits}` : '#'}
                          className="min-h-[44px] rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center gap-2 hover:bg-[#FAF7F0] dark:hover:bg-[#1F2D21]"
                        >
                          <Phone className="w-4 h-4 text-[#041E42] dark:text-[#C8AE5E]" />
                          <span>Llamar</span>
                        </a>
                        <a
                          href={waDigits ? `https://wa.me/${waDigits}` : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 text-xs font-bold text-[#16A34A] dark:text-[#4ADE80] flex items-center justify-center gap-2 hover:bg-emerald-100 dark:hover:bg-emerald-950/55"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>WhatsApp</span>
                        </a>
                      </div>

                      {/* Paso 1: Validar PIN (no finaliza aún) -> Paso 2: Recorrido en tiempo real hasta Finalizar */}
                      <div ref={pinSectionRef}>
                        {p.referido_negocio_id ? (
                          <div className="rounded-xl border border-[#D9B000]/50 dark:border-[#A6904B]/45 bg-[#FFFBEB] dark:bg-amber-950/30 p-4 space-y-1">
                            <p className="text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                              Reserva referida por {p.referidor_nombre || `Socio #${p.referido_negocio_id}`}
                            </p>
                            <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                              Entrega este PIN al referidor al terminar para que liquide tu comisión:
                            </p>
                            <p className="font-mono-tabular text-2xl font-bold tracking-[0.25em] text-[#041E42] dark:text-[#F5F2E9] pt-1">
                              {p.pin_prestador || '----'}
                            </p>
                          </div>
                        ) : p.pin_bloqueado === 1 ? (
                          <p className="text-xs text-[#B91C1C] dark:text-rose-300 font-semibold">
                            PIN bloqueado tras 5 intentos fallidos. Solo el pasajero puede cancelar el viaje.
                          </p>
                        ) : !pinValidated ? (
                          <div className="space-y-2.5">
                            <div className="rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] px-3.5 py-2.5 text-xs text-[#041E42] dark:text-[#F5F2E9]">
                              <p className="font-bold text-[#041E42] dark:text-[#C8AE5E]">
                                Paso 1 · Validar PIN del pasajero al abordar
                              </p>
                              <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4] mt-0.5">
                                Al validar el PIN de 4 dígitos el viaje NO finaliza aún: el mapa centrará tu GPS para iniciar la ruta hacia el Destino B.
                              </p>
                            </div>
                            <PinKeypadCard
                              value={pinInputs[p.id] || ''}
                              disabled={pinSubmittingId === p.id}
                              onChange={(next) => {
                                setPinErrors((prev) => ({ ...prev, [p.id]: null }));
                                setPinInputs((prev) => ({
                                  ...prev,
                                  [p.id]: next.replace(/\D/g, '').slice(0, 4),
                                }));
                              }}
                              onSubmit={() => void submitTaxiPinVerify(p.id)}
                              submitLabel={
                                pinSubmittingId === p.id
                                  ? 'Validando PIN...'
                                  : 'Validar PIN del Pasajero (Iniciar Viaje)'
                              }
                              attemptsInfo={`Intentos fallidos: ${p.intentos_pin}/5`}
                            />
                            {pinErrors[p.id] && (
                              <div className="rounded-xl border border-[#F2C6CE] dark:border-rose-700/60 bg-[#FFF5F7] dark:bg-rose-950/35 px-3 py-2 text-xs font-semibold text-[#B91C1C] dark:text-rose-200">
                                {pinErrors[p.id]}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="rounded-2xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 p-4 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#16A34A] dark:text-[#4ADE80]">
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>PIN Verificado · Pasajero a bordo</span>
                                </p>
                                <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4] mt-0.5">
                                  {nearFinish
                                    ? 'Estás a ≤ 3 min de llegar: alertas de nuevos viajes ACTIVADAS.'
                                    : 'En ruta hacia Destino B · alertas en pausa hasta los minutos finales.'}
                                </p>
                              </div>
                              <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#18241A] border border-emerald-300 dark:border-emerald-700/60 text-[#041E42] dark:text-[#F5F2E9] font-mono-tabular text-xs font-bold shrink-0">
                                {remDestEta} min · {remDestKm.toFixed(1)} km
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                disabled={driverGpsSending || arrivedDest}
                                onClick={() => void handleStepDriverTowardDestination(p, 'STEP')}
                                className="min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                              >
                                <Navigation className="w-3.5 h-3.5 text-[#041E42] dark:text-[#C8AE5E]" />
                                <span>Avanzar GPS en ruta</span>
                              </button>
                              <button
                                type="button"
                                disabled={driverGpsSending}
                                onClick={() =>
                                  arrivedDest
                                    ? setArrivalModalOrder(p)
                                    : void handleStepDriverTowardDestination(p, 'ARRIVE')
                                }
                                className="min-h-[44px] px-3 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 chuspa-tactile-btn"
                              >
                                <Flag className="w-3.5 h-3.5" />
                                <span>
                                  {arrivedDest ? 'Finalizar Viaje' : '¡Ya llegué al Destino B!'}
                                </span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              }

              return (
                <article
                  key={p.id}
                  className="chuspa-ticket-card p-5 space-y-4"
                >
                  <PerforatedTicketSummary
                    code={p.codigo}
                    title={p.item_nombre}
                    businessName={`Cliente: ${p.cliente_nombre} · ${p.cliente_telefono}`}
                    categoryLabel={p.metodo_pago}
                    totalCentavos={p.monto_centavos}
                    lines={[
                      { label: 'Retención', value: formatSoles(p.comision_retenida_centavos) },
                      ...(p.pago_estado ? [{ label: 'Estado pago', value: p.pago_estado }] : []),
                      ...(p.cliente_documento_numero
                        ? [
                            {
                              label: p.cliente_documento_tipo || 'DNI',
                              value: p.cliente_documento_numero,
                            },
                          ]
                        : []),
                      ...(p.pago_referencia
                        ? [{ label: 'Operación', value: `#${p.pago_referencia}` }]
                        : []),
                    ]}
                  />

                  {p.referido_negocio_id ? (
                    <div className="rounded-xl border border-[#D9B000]/50 dark:border-[#A6904B]/45 bg-[#FFFBEB] dark:bg-amber-950/30 p-4 space-y-1">
                      <p className="text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                        Reserva referida por {p.referidor_nombre || `Socio #${p.referido_negocio_id}`}
                      </p>
                      <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                        Entrega este PIN al referidor al terminar para que liquide tu comisión:
                      </p>
                      <p className="font-mono-tabular text-2xl font-bold tracking-[0.25em] text-[#041E42] dark:text-[#F5F2E9] pt-1">
                        {p.pin_prestador || '----'}
                      </p>
                    </div>
                  ) : p.pin_bloqueado === 1 ? (
                    <p className="text-xs text-[#B91C1C] dark:text-rose-300 font-semibold">
                      PIN bloqueado tras 5 intentos fallidos. Solo el cliente puede cancelar el pedido.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <PinKeypadCard
                        value={pinInputs[p.id] || ''}
                        disabled={pinSubmittingId === p.id}
                        onChange={(next) => {
                          setPinErrors((prev) => ({ ...prev, [p.id]: null }));
                          setPinInputs((prev) => ({
                            ...prev,
                            [p.id]: next.replace(/\D/g, '').slice(0, 4),
                          }));
                        }}
                        onSubmit={() => void submitPinValidation(p.id)}
                        submitLabel={pinSubmittingId === p.id ? 'Validando PIN...' : 'Validar PIN y Cobrar'}
                        attemptsInfo={`Intentos fallidos: ${p.intentos_pin}/5`}
                      />
                      {pinErrors[p.id] && (
                        <div className="rounded-xl border border-[#F2C6CE] dark:border-rose-700/60 bg-[#FFF5F7] dark:bg-rose-950/35 px-3 py-2 text-xs font-semibold text-[#B91C1C] dark:text-rose-200">
                          {pinErrors[p.id]}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB HISTORIAL (TRANSPORTE: Mis Movimientos y Liquidación Cálida) */}
      {tab === 'HISTORIAL' &&
        (session.rubro === 'TRANSPORTE' ? (
          (() => {
            const completedTrips = historial.filter((h) => h.estado === 'ENTREGADO_PAGADO');
            const filteredTrips = completedTrips.filter((t) => {
              const dt = (t.created_at || '').slice(0, 10);
              if (movFilterMode === 'HOY') {
                return !dt || dt === movSelectedDate;
              }
              if (movFilterMode === 'MES') {
                return !dt || dt.slice(0, 7) === movSelectedDate.slice(0, 7);
              }
              return true;
            });
            const totalRecaudado = filteredTrips.reduce((s, t) => s + t.monto_centavos, 0);
            const totalEfectivo = filteredTrips
              .filter((t) => t.metodo_pago === 'Efectivo')
              .reduce((s, t) => s + t.monto_centavos, 0);
            const totalDigital = filteredTrips
              .filter((t) => t.metodo_pago !== 'Efectivo')
              .reduce((s, t) => s + t.monto_centavos, 0);

            return (
              <div className="space-y-4">
                {/* Tarjeta Cálida Control de Viajes & Caja + Imprimir */}
                <div className="chuspa-paper-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 bg-[#FAF7F0] dark:bg-[#141E16]">
                  <div className="space-y-1.5">
                    <span className="inline-block px-3 py-1 rounded-full bg-[#F6C700]/18 dark:bg-[#A6904B]/18 border border-[#D9B000]/50 dark:border-[#A6904B]/45 text-[#8C7330] dark:text-[#C8AE5E] text-[10px] font-extrabold uppercase tracking-wider">
                      Control de Viajes &amp; Caja
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42] dark:text-[#F5F2E9] leading-tight">
                      Mis Movimientos y Liquidación
                    </h2>
                    <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                      Conductor: {activeTaxiUnit?.conductor_nombre || session.nombre}
                      {activeTaxiUnit ? ` · ${activeTaxiUnit.placa}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[44px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold inline-flex items-center gap-2 chuspa-tactile-btn"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Imprimir</span>
                  </button>
                </div>

                {/* Filtro de Calendario */}
                <div className="chuspa-paper-card p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">
                      <Calendar className="w-4 h-4 text-[#041E42] dark:text-[#C8AE5E]" />
                      <span>Filtro de Calendario:</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'HOY', label: 'Hoy' },
                          { id: 'MES', label: 'Mes' },
                          { id: 'HISTORICO', label: 'Histórico' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setMovFilterMode(opt.id)}
                          className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold transition-colors ${
                            movFilterMode === opt.id
                              ? 'bg-[#041E42] dark:bg-[#A6904B] text-white dark:text-[#0E150F] shadow-xs'
                              : 'bg-[#FAF7F0] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] text-[#4F5B69] dark:text-[#B8B2A4]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                      Seleccionar día específico:
                    </label>
                    <input
                      type="date"
                      value={movSelectedDate}
                      onChange={(e) => setMovSelectedDate(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm font-mono-tabular font-semibold text-[#041E42] dark:text-[#F5F2E9]"
                    />
                  </div>
                </div>

                {/* Grid KPI 2x2 */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="chuspa-cream-card p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#B8B2A4]">
                      Viajes Completados
                    </p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#041E42] dark:text-[#C8AE5E] mt-1">
                      🚕 {filteredTrips.length} viajes
                    </p>
                  </div>
                  <div className="chuspa-cream-card p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#B8B2A4]">
                      Total Recaudado
                    </p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#16A34A] dark:text-[#4ADE80] mt-1">
                      {formatSoles(totalRecaudado)}
                    </p>
                  </div>
                  <div className="chuspa-cream-card p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#B8B2A4]">
                      Efectivo en Mano
                    </p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#041E42] dark:text-[#F5F2E9] mt-1">
                      {formatSoles(totalEfectivo)}
                    </p>
                    <p className="text-[10px] text-[#4F5B69] dark:text-[#B8B2A4] mt-0.5">A entregar / caja</p>
                  </div>
                  <div className="chuspa-cream-card p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#B8B2A4]">
                      Yape / Plin / Tarjeta
                    </p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#742284] dark:text-purple-300 mt-1">
                      {formatSoles(totalDigital)}
                    </p>
                    <p className="text-[10px] text-[#4F5B69] dark:text-[#B8B2A4] mt-0.5">Cobro digital directo</p>
                  </div>
                </div>

                {/* Detalle de Viajes Completados */}
                <div className="chuspa-paper-card p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-[#041E42] dark:text-[#F5F2E9]">
                      Detalle de Viajes Completados ({filteredTrips.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setTab('GESTION')}
                      className="text-xs font-bold text-[#1D56F0] dark:text-[#C8AE5E] hover:underline"
                    >
                      Libro contable ({resumen?.movimientos.length || 0})
                    </button>
                  </div>
                  {filteredTrips.length === 0 ? (
                    <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] py-4 text-center">
                      No hay carreras completadas para este filtro. Cambia a «Histórico» para ver todas.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E2D9C6] dark:divide-[#243227]">
                      {filteredTrips.map((t) => (
                        <div key={t.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                              {t.cliente_nombre} · {t.destino_texto || t.item_nombre}
                            </p>
                            <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
                              {t.codigo} · {t.metodo_pago} · Comisión {formatSoles(t.comision_retenida_centavos)}
                            </p>
                          </div>
                          <p className="font-mono-tabular text-sm font-extrabold text-[#16A34A] dark:text-[#4ADE80] shrink-0">
                            {formatSoles(t.monto_centavos)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          <div className="chuspa-paper-card overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm text-[#041E42] dark:text-[#F5F2E9]">
              <thead className="border-b border-[#E2D9C6] dark:border-[#243227] bg-[#FAF7F0] dark:bg-[#18241A] text-[#4F5B69] dark:text-[#B8B2A4]">
                <tr>
                  <th className="py-3.5 px-4 font-bold">Código</th>
                  <th className="py-3.5 px-4 font-bold">Cliente / Doc.</th>
                  <th className="py-3.5 px-4 font-bold">Servicio</th>
                  <th className="py-3.5 px-4 font-bold">Estado</th>
                  <th className="py-3.5 px-4 font-bold text-right">Monto</th>
                  <th className="py-3.5 px-4 font-bold text-right">Comisión</th>
                  <th className="py-3.5 px-4 font-bold text-right">Comprobante SUNAT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2D9C6] dark:divide-[#243227]">
                {historial.map((p) => (
                  <tr key={p.id} className="hover:bg-[#FAF7F0] dark:hover:bg-[#18241A]/60">
                    <td className="py-3 px-4 font-mono-tabular font-semibold">{p.codigo}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{p.cliente_nombre}</div>
                      {p.cliente_documento_numero && (
                        <div className="text-[11px] font-mono-tabular text-[#16A34A] dark:text-[#4ADE80]">
                          {p.cliente_documento_tipo || 'DNI'}: {p.cliente_documento_numero}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">{p.item_nombre}</td>
                    <td className="py-3 px-4">{ESTADO_LABELS[p.estado]}</td>
                    <td className="py-3 px-4 font-mono-tabular font-bold text-right">
                      {formatSoles(p.monto_centavos)}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-right text-[#4F5B69] dark:text-[#B8B2A4]">
                      {formatSoles(p.comision_retenida_centavos)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {p.estado === 'ENTREGADO_PAGADO' ? (
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {p.comprobante_sunat_estado && (
                            <span className="text-[10px] font-mono-tabular font-bold text-[#16A34A] dark:text-[#4ADE80]">
                              {p.comprobante_sunat_estado}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setInvoiceModal({ order: p })}
                            className="min-h-[36px] px-3 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-white dark:text-[#0E150F] text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap chuspa-tactile-btn"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>
                              {p.cliente_documento_tipo === 'RUC' ? 'Factura' : 'Boleta / Recibo'}
                            </span>
                          </button>
                          {p.comprobante_sunat_estado !== 'ACEPTADA_SUNAT' && (
                            <button
                              type="button"
                              disabled={sunatSendingId === p.id}
                              onClick={() => void handleEmitirSunat(p.id)}
                              className="min-h-[36px] px-3 rounded-xl border border-[#16A34A]/35 bg-[#ECFDF5] dark:bg-emerald-950/35 text-[#16A34A] dark:text-[#4ADE80] text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                            >
                              <FileCheck2 className="w-3.5 h-3.5" />
                              <span>
                                {sunatSendingId === p.id ? 'Enviando...' : 'Enviar a SUNAT'}
                              </span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {/* TAB CANAL MULTISERVICIOS & RESERVAS REFERIDAS B2B */}
      {tab === 'REFERIDOS' && (() => {
        const selectedPartner =
          multiServicios.find((s) => `${s.negocio_id}:${s.servicio_id}` === refGuiaKey) || null;
        const pctBase = resumen?.regla_comision?.porcentaje_referido ?? 5;
        return (
          <div className="space-y-6">
            {/* Buscador Multiservicios Cross-Rubro (Guías, Restaurantes, Agricultores, Taxis, Hoteles, Farmacias) */}
            <section className="chuspa-paper-card p-5 sm:p-6 space-y-4 border-2 border-[#C8AE5E]/50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#8C7330] dark:text-[#F6C700]">
                    Economía B2B La Chuspa · Gana +{pctBase}% por cada cliente recomendado
                  </span>
                  <h2 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                    {t.bizMultiservicesTitle}
                  </h2>
                  <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                    Busca cualquier comercio aliado (guía turístico, restaurante por nombre, agricultor con papa o quinua orgánica, taxi o hotel). Cuando acepten y completes el PIN, recibes tu comisión.
                  </p>
                </div>
                <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-2.5 text-right">
                  <span className="block text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                    {t.bizEarnedB2bLabel}
                  </span>
                  <span className="font-mono-tabular text-lg font-black text-[#16A34A] dark:text-[#4ADE80]">
                    {formatSoles(resumen?.referidos_stats?.acreditado_centavos || 0)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={multiQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMultiQuery(val);
                    void fetchMultiservicios(val, multiRubro, true);
                  }}
                  placeholder="Buscar por nombre del negocio, restaurante, agricultor, tour, producto..."
                  className="flex-1 min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
                />
                <button
                  type="button"
                  onClick={() => void fetchMultiservicios(multiQuery, multiRubro, false)}
                  className="min-h-[44px] px-5 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] text-xs font-extrabold whitespace-nowrap chuspa-tactile-btn"
                >
                  {multiLoading ? 'Buscando...' : t.bizSearchPartnersBtn}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'TODOS', label: 'Todos los rubros' },
                  { id: 'TURISMO', label: 'Guías & Turismo' },
                  { id: 'RESTAURANTE', label: 'Restaurantes' },
                  { id: 'AGRICULTOR', label: 'Agricultores & Campo' },
                  { id: 'HOTEL', label: 'Hoteles' },
                  { id: 'TRANSPORTE', label: 'Taxis & Autos' },
                  { id: 'FARMACIA', label: 'Farmacias' },
                ].map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => {
                      setMultiRubro(pill.id);
                      void fetchMultiservicios(multiQuery, pill.id, false);
                    }}
                    className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold border transition-colors ${
                      multiRubro === pill.id
                        ? 'bg-[#041E42] text-[#F6C700] border-[#041E42] dark:bg-[#A6904B] dark:text-[#0E150F]'
                        : 'bg-white dark:bg-[#18241A] text-[#4F5B69] dark:text-[#C8CFC4] border-[#D5CBB8] dark:border-white/15'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              {multiServicios.length === 0 ? (
                <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] py-4 text-center">
                  No se encontraron servicios para este filtro. Prueba otro término o cambia de rubro.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[360px] overflow-y-auto pr-1">
                  {multiServicios.map((srv) => {
                    const keyStr = `${srv.negocio_id}:${srv.servicio_id}`;
                    const isSel = refGuiaKey === keyStr;
                    return (
                      <div
                        key={keyStr}
                        className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition-all ${
                          isSel
                            ? 'border-[#16A34A] bg-emerald-50/70 dark:bg-emerald-950/30 ring-2 ring-[#16A34A]/40'
                            : 'border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#101812]'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-[#041E42]/10 dark:bg-[#F6C700]/15 text-[#041E42] dark:text-[#F6C700] text-[10px] font-extrabold uppercase truncate">
                              {srv.oficio_especifico || srv.tipo_negocio || RUBRO_LABELS[srv.rubro]}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-[#15803D] dark:text-[#4ADE80] font-mono-tabular text-[10px] font-black shrink-0">
                              Ganas {srv.porcentaje_referido}% (+{formatSoles(srv.comision_estimada_centavos)})
                            </span>
                          </div>
                          <h3 className="text-xs font-extrabold text-[#041E42] dark:text-[#F5F2E9] line-clamp-2">
                            {srv.servicio_nombre}
                          </h3>
                          <p className="text-[11px] font-semibold text-[#8C7330] dark:text-[#C8AE5E] truncate">
                            {srv.negocio_nombre} · {srv.zona || 'Cusco'}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E2D9C6]/70 dark:border-white/10">
                          <span className="font-mono-tabular text-sm font-black text-[#041E42] dark:text-white">
                            {formatSoles(srv.precio_centavos)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setRefGuiaKey(keyStr)}
                            className={`min-h-[34px] px-3 rounded-xl text-[11px] font-extrabold ${
                              isSel
                                ? 'bg-[#16A34A] text-white'
                                : 'bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42]'
                            }`}
                          >
                            {isSel ? '✓ Seleccionado' : 'Recomendar'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* BUSCADOR EXCLUSIVO DE BUSES Y SPRINTERS SOLO PARA AGENCIAS DE TURISMO */}
            {session.rubro === 'TURISMO' && (
              <section className="chuspa-paper-card p-5 sm:p-6 space-y-3 border-2 border-[#1D56F0]/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#1D56F0] dark:text-[#60A5FA]">
                      Exclusivo Agencias de Turismo · Flota Mayor Cusco
                    </span>
                    <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                      Buscador Privado de Sprinters, Minivans y Buses ({flotaTurismo.length})
                    </h3>
                  </div>
                </div>
                {flotaTurismo.length === 0 ? (
                  <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                    No hay Sprinters o Buses coincidentes con la búsqueda actual.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {flotaTurismo.map((unit) => (
                      <div
                        key={unit.id}
                        className="rounded-2xl border border-[#1D56F0]/30 bg-white dark:bg-[#101812] p-3.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-[#1D56F0]/12 text-[#1D56F0] dark:text-[#60A5FA] text-[10px] font-extrabold uppercase">
                            {unit.kind || 'Sprinter / Bus'}
                          </span>
                          <span className="font-mono-tabular text-xs font-black text-[#16A34A] dark:text-[#4ADE80]">
                            S/ {unit.pricePen || 120}
                          </span>
                        </div>
                        <p className="text-xs font-extrabold text-[#041E42] dark:text-white">{unit.title}</p>
                        <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4]">
                          {unit.providerName || 'Operador Flota Cusco'} · {unit.capacity || 15} pax · {unit.zone || 'Cusco'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleCreateReferral}
                className="lg:col-span-5 chuspa-paper-card p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E]" />
                  <h2 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                    Enviar Solicitud / Recomendación
                  </h2>
                </div>
                {selectedPartner ? (
                  <div className="rounded-2xl border border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 text-xs space-y-1">
                    <p className="font-extrabold text-[#041E42] dark:text-white">
                      {selectedPartner.negocio_nombre} · {selectedPartner.servicio_nombre}
                    </p>
                    <p className="font-bold text-[#15803D] dark:text-[#4ADE80]">
                      Tarifa {formatSoles(selectedPartner.precio_centavos)} · Tu comisión {selectedPartner.porcentaje_referido}% = {formatSoles(selectedPartner.comision_estimada_centavos)}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                    Selecciona un socio en el Canal Multiservicios arriba o elige directo de la lista. Al validar el PIN del prestador ganas tu comisión al instante.
                  </p>
                )}
                <select
                  value={refGuiaKey}
                  onChange={(e) => setRefGuiaKey(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-medium text-[#041E42] dark:text-[#F5F2E9]"
                >
                  {(multiServicios.length > 0
                    ? multiServicios.map((s) => ({
                        key: `${s.negocio_id}:${s.servicio_id}`,
                        label: `${s.negocio_nombre} · ${s.servicio_nombre} (${formatSoles(s.precio_centavos)})`,
                      }))
                    : guias.map((g) => ({
                        key: `${g.negocio_id}:${g.servicio_id}`,
                        label: `${g.negocio_nombre} · ${g.nombre} (${formatSoles(g.precio_centavos)})`,
                      }))
                  ).map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={refClienteNombre}
                  onChange={(e) => setRefClienteNombre(e.target.value)}
                  placeholder="Nombre del turista / cliente"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
                />
                <input
                  type="tel"
                  required
                  value={refClienteTelefono}
                  onChange={(e) => setRefClienteTelefono(e.target.value)}
                  placeholder="WhatsApp del cliente"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={refFechaHora}
                    onChange={(e) => setRefFechaHora(e.target.value)}
                    placeholder="Fecha y hora"
                    className="min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                  />
                  <select
                    value={refMetodoPago}
                    onChange={(e) => setRefMetodoPago(e.target.value as MetodoPago)}
                    className="min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                  >
                    <option value="Efectivo">Efectivo</option>
                    <option value="Yape">Yape</option>
                    <option value="Plin">Plin</option>
                    <option value="TAPP">TAPP</option>
                    <option value="Tarjeta">Tarjeta</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[48px] rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-sm font-bold flex items-center justify-center gap-2 chuspa-tactile-btn"
                >
                  <Send className="w-4 h-4" />
                  <span>Enviar Recomendación B2B</span>
                </button>
              </form>

              <div className="lg:col-span-7 space-y-4">
                {referidosPorMi.length === 0 ? (
                  <div className="chuspa-paper-card p-10 text-center text-sm font-medium text-[#4F5B69] dark:text-[#B8B2A4]">
                    Aún no has recomendado servicios o productos a otros negocios socios.
                  </div>
                ) : (
                  referidosPorMi.map((p) => {
                    const estCommission = Math.round((p.monto_centavos * pctBase) / 100);
                    return (
                      <article
                        key={p.id}
                        className="chuspa-ticket-card p-5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-mono-tabular text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                              {p.codigo} · {ESTADO_LABELS[p.estado]}
                            </p>
                            <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">{p.item_nombre}</h3>
                            <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                              Socio prestador: {p.prestador_nombre} · Cliente: {p.cliente_nombre}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono-tabular text-lg font-extrabold text-[#041E42] dark:text-[#F5F2E9]">
                              {formatSoles(p.monto_centavos)}
                            </p>
                            <p className="font-mono-tabular text-[11px] font-bold text-[#16A34A] dark:text-[#4ADE80]">
                              Comisión B2B: +{formatSoles(p.comision_referido_centavos || estCommission)}
                            </p>
                          </div>
                        </div>

                        {p.estado === 'CONFIRMADO_PREPARACION' && p.pin_bloqueado === 0 && (
                          <form onSubmit={(e) => handleValidatePin(e, p.id)} className="flex gap-2">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={4}
                              required
                              value={pinInputs[p.id] || ''}
                              onChange={(e) =>
                                setPinInputs((prev) => ({
                                  ...prev,
                                  [p.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                                }))
                              }
                              placeholder="PIN de 4 dígitos del prestador"
                              className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] font-mono-tabular text-sm text-[#041E42] dark:text-[#F5F2E9]"
                            />
                            <button
                              type="submit"
                              className="min-h-[44px] px-5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold whitespace-nowrap chuspa-tactile-btn"
                            >
                              Validar PIN y Cobrar
                            </button>
                          </form>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB RUTA COLECTIVO & DESPACHO SOS */}
      {tab === 'RUTAS_SOS' && (
        <div className="space-y-6">
          <ColectivoSeatControl />
          <EmergencyDispatchCenter />
        </div>
      )}

      {/* TAB CONFIGURACIÓN COMPLETA DEL PANEL DEL NEGOCIO */}
      {tab === 'CONFIGURACION' && !resumen && (
        <div className="chuspa-paper-card p-6 text-center space-y-2">
          <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]">
            Cargando configuración de tu negocio...
          </p>
          <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
            Sincronizando credenciales, horarios y métodos de pago.
          </p>
        </div>
      )}
      {tab === 'CONFIGURACION' && resumen && (
        <BusinessConfigTab
          negocioId={session.negocioId}
          token={session.token}
          resumen={resumen}
          onRefresh={() => loadWorkspace(true)}
          onFeedback={(msg) => setActionMsg(msg)}
        />
      )}

      {/* TAB GESTION */}
      {tab === 'GESTION' && !resumen && (
        <div className="chuspa-paper-card p-6 text-center space-y-2">
          <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]">
            Cargando catálogo y movimientos...
          </p>
          <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
            Preparando tus habitaciones, productos y saldos contables.
          </p>
        </div>
      )}
      {tab === 'GESTION' && resumen && (() => {
        const availableUnits = Array.from(
          new Set([
            ...(panelIa?.unidades_medida || []),
            ...(resumen.negocio.modalidades_venta || []),
            ...SALE_MODALITIES,
          ])
        );

        return (
          <div className="space-y-6">
            {session.rubro !== 'CASA_CAMBIO' && (
              <div className="chuspa-paper-card p-5 space-y-3 border-2 border-[#C8AE5E]/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                    Mi Catálogo Activo ({resumen.servicios.length})
                  </h3>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                    Visible al instante en reservas
                  </span>
                </div>
                {resumen.servicios.length === 0 ? (
                  <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                    Tu catálogo está vacío. Agrega tu primer producto, servicio o habitación abajo.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[28rem] overflow-y-auto pr-1">
                    {resumen.servicios.map((s) => {
                      const hasPhoto = isSafePhotoUrl(s.foto_url);
                      const isUpdatingPhoto = updatingServFotoId === s.id;
                      return (
                        <div
                          key={s.id}
                          className="chuspa-cream-card p-3 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            {hasPhoto ? (
                              <img
                                src={s.foto_url || ''}
                                alt={s.nombre}
                                referrerPolicy="no-referrer"
                                className="w-14 h-14 rounded-xl object-cover border border-[#D5CBB8] dark:border-[#2E3D31] shrink-0"
                              />
                            ) : (
                              <div className="w-14 h-14 rounded-xl bg-white dark:bg-[#141E16] border border-[#E2D9C6] dark:border-[#243227] flex items-center justify-center text-[#4F5B69] dark:text-[#B8B2A4] shrink-0">
                                <ImageIcon className="w-5 h-5 opacity-60" />
                              </div>
                            )}
                            <div className="min-w-0 space-y-1 flex-1">
                              <p className="font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">{s.nombre}</p>
                              <p className="font-mono-tabular text-[11px] text-[#16A34A] dark:text-[#4ADE80] font-bold">
                                {formatSoles(s.precio_centavos)} / {s.unidad_medida || 'Unidad'} · Stock {s.stock}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <label className="text-[11px] font-semibold text-[#1D56F0] dark:text-[#C8AE5E] hover:underline cursor-pointer inline-flex items-center gap-1">
                                  <Camera className="w-3 h-3" />
                                  <span>
                                    {isUpdatingPhoto
                                      ? 'Subiendo...'
                                      : hasPhoto
                                      ? 'Cambiar foto'
                                      : 'Subir foto'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    disabled={isUpdatingPhoto}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0] || null;
                                      e.target.value = '';
                                      void handleUpdateExistingServFoto(s.id, f);
                                    }}
                                    className="hidden"
                                  />
                                </label>
                                {hasPhoto && (
                                  <button
                                    type="button"
                                    disabled={isUpdatingPhoto}
                                    onClick={() => void handleClearExistingServFoto(s.id)}
                                    className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4] hover:text-[#B91C1C] dark:hover:text-rose-400"
                                  >
                                    Quitar foto
                                  </button>
                                )}
                              </div>
                              <DynamicRubroFields
                                mode="display"
                                schema={panelIa}
                                unidadMedida={s.unidad_medida}
                                atributos={s.atributos}
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteServiceFromMgmt(s.id)}
                            title="Eliminar del catálogo"
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#B91C1C] dark:text-rose-400 hover:bg-[#FFF5F7] dark:hover:bg-rose-950/35 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {panelIa && <AiDynamicToolsBar panelIa={panelIa} />}

            {/* Panel de Control Especializado por Categoría (Hoteles Booking / Agencias & Vuelos / Rent a Car & Traslados) */}
            {(session.rubro === 'HOTEL' || session.rubro === 'TURISMO' || session.rubro === 'TRANSPORTE') && (
              <form
                onSubmit={(e) => void handleQuickPublishCategoryOffer(e)}
                className="chuspa-paper-card p-5 sm:p-6 space-y-4 border-2 border-[#C8AE5E]/45"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-10 h-10 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] flex items-center justify-center shrink-0">
                      {session.rubro === 'HOTEL' ? (
                        <BedDouble className="w-5 h-5" />
                      ) : session.rubro === 'TURISMO' ? (
                        catTourMode === 'VUELO' ? <Plane className="w-5 h-5" /> : <Compass className="w-5 h-5" />
                      ) : (
                        <CarFront className="w-5 h-5" />
                      )}
                    </span>
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#8C7330] dark:text-[#C8AE5E]">
                        Panel Especializado por Categoría
                      </p>
                      <h2 className="font-display text-xl sm:text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                        {session.rubro === 'HOTEL'
                          ? 'Gestor de Habitaciones estilo Booking'
                          : session.rubro === 'TURISMO'
                          ? 'Control Agencia de Turismo · Atracciones & Vuelos'
                          : 'Flota Alquiler de Autos 4x4 & Traslados'}
                      </h2>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold">
                    Sincronizado con La Chuspa
                  </span>
                </div>

                {session.rubro === 'HOTEL' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                          Tipo de Habitación
                        </label>
                        <select
                          value={catHotelRoomType}
                          onChange={(e) => setCatHotelRoomType(e.target.value as typeof catHotelRoomType)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                        >
                          <option value="Habitación Doble">Habitación Doble</option>
                          <option value="Suite Matrimonial">Suite Matrimonial</option>
                          <option value="Suite Familiar">Suite Familiar</option>
                          <option value="Suite Claustro">Suite Claustro</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                          Camas y Capacidad
                        </label>
                        <input
                          type="text"
                          value={catHotelBeds}
                          onChange={(e) => setCatHotelBeds(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                          Tarifa por Noche (S/)
                        </label>
                        <input
                          type="number"
                          min="20"
                          step="1"
                          value={catHotelPrice}
                          onChange={(e) => setCatHotelPrice(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] font-mono-tabular text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: 'Desayuno incluido', val: catHotelBreakfast, set: setCatHotelBreakfast },
                        { label: 'Cancelación gratis', val: catHotelFreeCancel, set: setCatHotelFreeCancel },
                        { label: 'Oxígeno en habitación', val: catHotelOxygen, set: setCatHotelOxygen },
                      ].map((t) => (
                        <button
                          key={t.label}
                          type="button"
                          onClick={() => t.set(!t.val)}
                          className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 ${
                            t.val
                              ? 'bg-[#041E42] text-[#F6C700] border-[#041E42] dark:bg-[#A6904B] dark:text-[#0E150F]'
                              : 'bg-[#FAF7F0] dark:bg-[#18241A] text-[#4F5B69] dark:text-[#B8B2A4] border-[#D5CBB8]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {session.rubro === 'TURISMO' && (
                  <div className="space-y-3">
                    <div className="inline-flex gap-1.5 p-1 rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] border border-[#D5CBB8] dark:border-[#2E3D31]">
                      <button
                        type="button"
                        onClick={() => setCatTourMode('ATRACCION')}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold ${
                          catTourMode === 'ATRACCION'
                            ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-[#0E150F]'
                            : 'text-[#4F5B69] dark:text-[#B8B2A4]'
                        }`}
                      >
                        Atracciones &amp; Paquetes por Días
                      </button>
                      <button
                        type="button"
                        onClick={() => setCatTourMode('VUELO')}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold ${
                          catTourMode === 'VUELO'
                            ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-[#0E150F]'
                            : 'text-[#4F5B69] dark:text-[#B8B2A4]'
                        }`}
                      >
                        Vuelos LIM ↔ CUZ
                      </button>
                    </div>

                    {catTourMode === 'ATRACCION' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                            Nombre del Tour o Paquete
                          </label>
                          <input
                            type="text"
                            value={catTourTitle}
                            onChange={(e) => setCatTourTitle(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                            Duración (Días)
                          </label>
                          <select
                            value={catTourDays}
                            onChange={(e) => setCatTourDays(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                          >
                            <option value="1">1 Día (Full Day)</option>
                            <option value="2">2 Días / 1 Noche</option>
                            <option value="3">3 Días / 2 Noches</option>
                            <option value="4">4 Días / 3 Noches</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                            Tarifa Adulto (S/)
                          </label>
                          <input
                            type="number"
                            min="20"
                            value={catTourPrice}
                            onChange={(e) => setCatTourPrice(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] font-mono-tabular text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                            Itinerario por Días (Día 1 · Día 2...)
                          </label>
                          <input
                            type="text"
                            value={catTourItinerary}
                            onChange={(e) => setCatTourItinerary(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                            Ruta Aérea
                          </label>
                          <input
                            type="text"
                            value={catTourFlightRoute}
                            onChange={(e) => setCatTourFlightRoute(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                            Aerolínea
                          </label>
                          <select
                            value={catTourAirline}
                            onChange={(e) => setCatTourAirline(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                          >
                            <option value="LATAM Airlines">LATAM Airlines</option>
                            <option value="SKY Airline">SKY Airline</option>
                            <option value="JetSMART">JetSMART</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                            Cabina / Equipaje
                          </label>
                          <input
                            type="text"
                            value={catTourCabin}
                            onChange={(e) => setCatTourCabin(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                            Tarifa Boleto (S/)
                          </label>
                          <input
                            type="number"
                            min="50"
                            value={catTourPrice}
                            onChange={(e) => setCatTourPrice(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] font-mono-tabular text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {session.rubro === 'TRANSPORTE' && (
                  <div className="space-y-3">
                    <div className="inline-flex gap-1.5 p-1 rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] border border-[#D5CBB8] dark:border-[#2E3D31]">
                      <button
                        type="button"
                        onClick={() => setCatFleetMode('RENT_A_CAR')}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold ${
                          catFleetMode === 'RENT_A_CAR'
                            ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-[#0E150F]'
                            : 'text-[#4F5B69] dark:text-[#B8B2A4]'
                        }`}
                      >
                        Alquiler de Autos 4x4 / SUV
                      </button>
                      <button
                        type="button"
                        onClick={() => setCatFleetMode('TRASLADO')}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold ${
                          catFleetMode === 'TRASLADO'
                            ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-[#0E150F]'
                            : 'text-[#4F5B69] dark:text-[#B8B2A4]'
                        }`}
                      >
                        Traslados Aeropuerto / Sprinter
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                          Vehículo / Unidad
                        </label>
                        <input
                          type="text"
                          value={catFleetModel}
                          onChange={(e) => setCatFleetModel(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                          Transmisión / Tracción
                        </label>
                        <select
                          value={catFleetTransmission}
                          onChange={(e) => setCatFleetTransmission(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                        >
                          <option value="Automática · 4x4">Automática · 4x4</option>
                          <option value="Mecánica · 4x4">Mecánica · 4x4</option>
                          <option value="Van Turística 11 pax">Van Turística 11 pax</option>
                          <option value="Sprinter Ejecutiva 16 pax">Sprinter Ejecutiva 16 pax</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                          Punto de Recojo
                        </label>
                        <input
                          type="text"
                          value={catFleetPickup}
                          onChange={(e) => setCatFleetPickup(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                          {catFleetMode === 'RENT_A_CAR' ? 'Tarifa por Día (S/)' : 'Tarifa Traslado (S/)'}
                        </label>
                        <input
                          type="number"
                          min="30"
                          value={catFleetPrice}
                          onChange={(e) => setCatFleetPrice(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] font-mono-tabular text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={catSaving}
                  className={`min-h-[44px] px-5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-60 ${roleTheme.primaryBtn}`}
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {catSaving
                      ? 'Publicando en catálogo...'
                      : session.rubro === 'HOTEL'
                      ? 'Publicar Habitación al Catálogo Booking'
                      : session.rubro === 'TURISMO'
                      ? catTourMode === 'VUELO'
                        ? 'Publicar Tarifa de Vuelo'
                        : 'Publicar Atracción / Paquete por Días'
                      : catFleetMode === 'RENT_A_CAR'
                      ? 'Publicar Vehículo 4x4 en Alquiler'
                      : 'Publicar Tarifa de Traslado'}
                  </span>
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-6">
                {session.rubro !== 'CASA_CAMBIO' && (
                  <form
                    onSubmit={handleAddService}
                    className="chuspa-paper-card p-6 space-y-3.5"
                  >
                    <div>
                      <h2 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                        {panelIa?.terminologia.catalogoLabel || 'Agregar a mi Catálogo'}
                      </h2>
                      {panelIa && (
                        <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
                          Formulario adaptado por IA para {panelIa.rubro_titulo}
                        </p>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      value={newServNombre}
                      onChange={(e) => setNewServNombre(e.target.value)}
                      placeholder={
                        panelIa
                          ? `Nombre (${panelIa.terminologia.nuevoItemBtn})`
                          : 'Nombre del producto o servicio'
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="number"
                        step="0.1"
                        min="0.5"
                        required
                        value={newServPrecioSoles}
                        onChange={(e) => setNewServPrecioSoles(e.target.value)}
                        placeholder="Precio S/ (ej. 25.00)"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                      />
                      <select
                        value={newServUnidadMedida}
                        onChange={(e) => setNewServUnidadMedida(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9]"
                      >
                        {availableUnits.map((mod) => (
                          <option key={mod} value={mod}>
                            Por {mod}
                          </option>
                        ))}
                        <option value="__CUSTOM__">Otra unidad personalizada...</option>
                      </select>
                    </div>

                    {newServUnidadMedida === '__CUSTOM__' && (
                      <input
                        type="text"
                        required
                        value={newServCustomUnidad}
                        onChange={(e) => setNewServCustomUnidad(e.target.value)}
                        placeholder="Escribe la unidad (ej. Pulgada 3/4, Metro lineal, Amperio, Grano)"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                      />
                    )}

                    {/* Campos técnicos específicos generados por IA según el rubro */}
                    <DynamicRubroFields
                      mode="form"
                      schema={panelIa}
                      rubro={session.rubro}
                      unidadMedida={
                        newServUnidadMedida === '__CUSTOM__'
                          ? newServCustomUnidad
                          : newServUnidadMedida
                      }
                      values={newServAtributos}
                      onChangeValue={(k, v) =>
                        setNewServAtributos((prev) => ({ ...prev, [k]: v }))
                      }
                    />

                    <input
                      type="text"
                      value={newServDesc}
                      onChange={(e) => setNewServDesc(e.target.value)}
                      placeholder="Descripción breve o marca"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
                    />

                    {/* Subida de foto de cualquier tamaño (optimizada automáticamente en el navegador) */}
                    <div className="rounded-xl border border-dashed border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5">
                          <Camera className="w-4 h-4 text-[#041E42] dark:text-[#C8AE5E]" />
                          <span>Foto del producto o servicio (cualquier tamaño)</span>
                        </span>
                        {newServFotoUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewServFotoUrl('');
                              setNewServFotoError(null);
                            }}
                            className="text-[11px] font-semibold text-[#B91C1C] dark:text-rose-400 hover:underline"
                          >
                            Quitar foto
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        {newServFotoUrl ? (
                          <img
                            src={newServFotoUrl}
                            alt="Vista previa del producto"
                            referrerPolicy="no-referrer"
                            className="w-16 h-16 rounded-xl object-cover border border-[#D5CBB8] dark:border-[#2E3D31] shrink-0"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-xl bg-white dark:bg-[#141E16] border border-[#E2D9C6] dark:border-[#243227] flex items-center justify-center text-[#4F5B69] dark:text-[#B8B2A4] shrink-0">
                            <ImageIcon className="w-6 h-6 opacity-60" />
                          </div>
                        )}
                        <label className="flex-1 min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-[#2E3D31] text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center gap-2 cursor-pointer hover:border-[#041E42] dark:hover:border-[#C8AE5E]">
                          <Camera className="w-3.5 h-3.5 text-[#041E42] dark:text-[#C8AE5E]" />
                          <span>
                            {newServFotoLoading
                              ? 'Optimizando imagen...'
                              : newServFotoUrl
                              ? 'Cambiar foto seleccionada'
                              : 'Subir foto desde galería o cámara'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => void handleNewServFotoChange(e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                      {newServFotoError && (
                        <p className="text-[11px] text-[#B91C1C] dark:text-rose-400">{newServFotoError}</p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={newServFotoLoading}
                      className={`w-full min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 chuspa-tactile-btn ${roleTheme.primaryBtn}`}
                    >
                      <Plus className="w-4 h-4" />
                      <span>
                        {panelIa?.terminologia.nuevoItemBtn || `Publicar en ${RUBRO_LABELS[session.rubro]}`}
                      </span>
                    </button>
                  </form>
                )}

                {session.rubro === 'CASA_CAMBIO' && resumen.tasas.length > 0 && (
                  <div className="chuspa-paper-card p-6 space-y-4">
                    <h2 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Mis Tasas de Cambio</h2>
                    {resumen.tasas.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-3 text-xs text-[#041E42] dark:text-[#F5F2E9]">
                        <span className="font-bold">
                          {t.moneda_origen}/{t.moneda_destino}
                        </span>
                        <span className="font-mono-tabular">
                          Compra {t.tasa_compra.toFixed(3)} · Venta {t.tasa_venta.toFixed(3)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateRate(
                              t.id,
                              Number((t.tasa_compra + 0.005).toFixed(3)),
                              Number((t.tasa_venta + 0.005).toFixed(3))
                            )
                          }
                          className="min-h-[40px] px-3 rounded-lg border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] font-mono-tabular font-semibold"
                        >
                          +0.005
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="chuspa-paper-card p-6 space-y-3">
                  <h2 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Recargas Solicitadas</h2>
                  {resumen.recargas.length === 0 ? (
                    <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">Sin recargas registradas.</p>
                  ) : (
                    resumen.recargas.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between text-xs py-2 border-b border-[#E2D9C6] dark:border-[#243227] last:border-0"
                      >
                        <div>
                          <p className="font-mono-tabular font-bold text-[#041E42] dark:text-[#F5F2E9]">{r.codigo_operacion}</p>
                          <p className="text-[#4F5B69] dark:text-[#B8B2A4]">
                            {r.metodo} · {r.estado}
                          </p>
                        </div>
                        <p className="font-mono-tabular font-bold text-[#041E42] dark:text-[#F5F2E9]">{formatSoles(r.monto_centavos)}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Libro de movimientos del negocio */}
              <div className="lg:col-span-7 chuspa-paper-card p-6 space-y-4 overflow-x-auto">
                <h2 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Mis Movimientos Contables</h2>
                <table className="w-full text-left text-xs text-[#041E42] dark:text-[#F5F2E9]">
                  <thead className="border-b border-[#E2D9C6] dark:border-[#243227] bg-[#FAF7F0] dark:bg-[#18241A] text-[#4F5B69] dark:text-[#B8B2A4]">
                    <tr>
                      <th className="py-2.5 px-2 font-bold">Tipo</th>
                      <th className="py-2.5 px-2 font-bold">Referencia</th>
                      <th className="py-2.5 px-2 font-bold text-right">Saldo Δ</th>
                      <th className="py-2.5 px-2 font-bold text-right">Retenido Δ</th>
                      <th className="py-2.5 px-2 font-bold text-right">Saldo Post.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2D9C6] dark:divide-[#243227]">
                    {resumen.movimientos.map((m) => (
                      <tr key={m.id} className="hover:bg-[#FAF7F0] dark:hover:bg-[#18241A]/60">
                        <td className="py-2.5 px-2 font-semibold">{m.tipo}</td>
                        <td className="py-2.5 px-2 font-mono-tabular">{m.referencia}</td>
                        <td className="py-2.5 px-2 font-mono-tabular text-right">
                          {m.monto_centavos >= 0 ? '+' : ''}
                          {formatSoles(m.monto_centavos)}
                        </td>
                        <td className="py-2.5 px-2 font-mono-tabular text-right text-[#4F5B69] dark:text-[#B8B2A4]">
                          {m.retenido_delta_centavos >= 0 ? '+' : ''}
                          {formatSoles(m.retenido_delta_centavos)}
                        </td>
                        <td className="py-2.5 px-2 font-mono-tabular text-right font-bold">
                          {formatSoles(m.saldo_posterior_centavos)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL RECARGA SALDO */}
      {recargaOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Recargar Saldo"
          className="fixed inset-0 z-[120] bg-black/78 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md chuspa-paper-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Recargar Saldo Prepago</h3>
              <button
                type="button"
                onClick={() => setRecargaOpen(false)}
                aria-label="Cerrar recarga"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
              Envía tu Yape/Plin/Transferencia a La Chuspa (máx. S/ 5,000) e ingresa el código de operación único. El administrador aprobará tu saldo.
            </p>
            <form onSubmit={handleRequestRecharge} className="space-y-3">
              <input
                type="number"
                min="1"
                max="5000"
                step="1"
                required
                value={recargaSoles}
                onChange={(e) => setRecargaSoles(e.target.value)}
                placeholder="Monto en Soles"
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] font-mono-tabular text-sm text-[#041E42] dark:text-[#F5F2E9]"
              />
              <select
                value={recargaMetodo}
                onChange={(e) => setRecargaMetodo(e.target.value as MetodoRecarga)}
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
              >
                <option value="Yape">Yape</option>
                <option value="Plin">Plin</option>
                <option value="Transferencia">Transferencia Bancaria</option>
              </select>
              <input
                type="text"
                required
                value={recargaOpCode}
                onChange={(e) => setRecargaOpCode(e.target.value)}
                placeholder="Código de operación único (ej. YP-849201)"
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] font-mono-tabular text-sm uppercase text-[#041E42] dark:text-[#F5F2E9]"
              />
              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-sm font-bold chuspa-tactile-btn"
              >
                Registrar Solicitud de Recarga
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL SOLICITUD DE VIAJE MODO CONDUCTOR */}
      {selectedRideOrder && session.rubro === 'TRANSPORTE' && (() => {
        const unit =
          resumen?.unidades.find((u) => u.id === activeUnitId) || resumen?.unidades[0];
        const oLat = selectedRideOrder.origen_lat ?? -13.5167;
        const oLng = selectedRideOrder.origen_lng ?? -71.9788;
        const dLat = selectedRideOrder.destino_lat ?? -13.5356;
        const dLng = selectedRideOrder.destino_lng ?? -71.9388;
        const drvLat = unit?.lat ?? selectedRideOrder.conductor_lat ?? -13.5174;
        const drvLng = unit?.lng ?? selectedRideOrder.conductor_lng ?? -71.9765;
        const baseCentavos = selectedRideOrder.monto_centavos;
        const offer10 = Math.max(500, Math.round((baseCentavos * 1.1) / 10) * 10);
        const offer20 = Math.max(500, Math.round((baseCentavos * 1.2) / 10) * 10);
        const kmLabel = `${(selectedRideOrder.distancia_km ?? 2.8).toFixed(1)} km`;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Solicitud de viaje"
            className="fixed inset-0 z-[120] bg-black/78 flex items-center justify-center p-2 sm:p-4"
          >
            <div className="w-full max-w-xl chuspa-paper-card overflow-hidden max-h-[94vh] flex flex-col">
              <div className="px-5 py-3.5 flex items-center justify-between border-b border-[#E2D9C6] dark:border-[#243227] bg-[#FAF7F0] dark:bg-[#141E16]">
                <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Solicitud de viaje</h3>
                <button
                  type="button"
                  onClick={() => setSelectedRideOrder(null)}
                  aria-label="Cerrar solicitud de viaje"
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto flex-1 bg-[#FAF7F0] dark:bg-[#0E150F]">
                <CuscoGeoMap
                  mode="TAXI"
                  userLat={oLat}
                  userLng={oLng}
                  originLabel={selectedRideOrder.origen_texto || 'Punto A'}
                  destLat={dLat}
                  destLng={dLng}
                  destLabel={selectedRideOrder.destino_texto || 'Destino B'}
                  driverLat={drvLat}
                  driverLng={drvLng}
                  driverLabel={unit ? `${unit.conductor_nombre} (${unit.placa})` : 'Tu Unidad'}
                  driverEtaBadge={`${selectedRideOrder.eta_min ?? 6} min\n${kmLabel}`}
                  routeBadge={`14 min\n${kmLabel}`}
                  pins={[]}
                  heightClass="h-[240px] sm:h-[280px]"
                />

                <div className="p-5 space-y-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] flex items-center justify-center font-display font-bold text-lg shrink-0">
                      {selectedRideOrder.cliente_nombre.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-xs font-mono-tabular text-[#4F5B69] dark:text-[#B8B2A4]">
                          ~{kmLabel}
                        </span>
                        <span className="font-mono-tabular text-2xl font-extrabold text-[#041E42] dark:text-[#F5F2E9]">
                          {formatSoles(baseCentavos)}
                        </span>
                        <span className="text-xs font-bold text-[#16A34A] dark:text-[#4ADE80]">
                          Precio justo
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">
                        {selectedRideOrder.cliente_nombre}{' '}
                        {selectedRideOrder.cliente_documento_numero && (
                          <span className="font-mono-tabular text-[#16A34A] dark:text-[#4ADE80]">
                            · {selectedRideOrder.cliente_documento_tipo || 'DNI'}:{' '}
                            {selectedRideOrder.cliente_documento_numero}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                        Pasajero verificado · Sin facturación electrónica en taxi
                      </p>
                    </div>
                  </div>

                  <div className="chuspa-cream-card p-3.5 space-y-2 text-sm">
                    <div className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-[#041E42] dark:bg-[#A6904B] text-white dark:text-[#0E150F] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        A
                      </span>
                      <p className="font-semibold text-[#041E42] dark:text-[#F5F2E9] leading-snug">
                        {selectedRideOrder.origen_texto || 'Ubicación GPS del pasajero'}
                      </p>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-[#16A34A] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        B
                      </span>
                      <p className="text-[#4F5B69] dark:text-[#B8B2A4] leading-snug">
                        {selectedRideOrder.destino_texto || 'Destino en Cusco'}
                      </p>
                    </div>
                    <div className="pt-1">
                      <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[#F6C700]/18 dark:bg-[#A6904B]/20 border border-[#D9B000]/50 dark:border-[#A6904B]/45 text-[#8C7330] dark:text-[#C8AE5E] text-xs font-bold">
                        {selectedRideOrder.metodo_pago}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const id = selectedRideOrder.id;
                      setSelectedRideOrder(null);
                      void handleAccept(id);
                    }}
                    className="w-full min-h-[50px] rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-base font-extrabold chuspa-tactile-btn"
                  >
                    Aceptar por {formatSoles(baseCentavos)}
                  </button>

                  <div className="space-y-2 pt-1">
                    <p className="text-center text-xs font-bold text-[#4F5B69] dark:text-[#B8B2A4]">
                      Ofrece tu tarifa
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSendCounterOffer(selectedRideOrder.id, offer10)}
                        className="min-h-[44px] rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] font-mono-tabular text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] hover:border-[#041E42] dark:hover:border-[#C8AE5E]"
                      >
                        {formatSoles(offer10)}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSendCounterOffer(selectedRideOrder.id, offer20)}
                        className="min-h-[44px] rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] font-mono-tabular text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] hover:border-[#041E42] dark:hover:border-[#C8AE5E]"
                      >
                        {formatSoles(offer20)}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomCounterOpen((v) => !v);
                          setCustomCounterSoles(((baseCentavos + 200) / 100).toFixed(2));
                        }}
                        aria-label="Editar contraoferta personalizada"
                        className="min-h-[44px] rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center hover:border-[#041E42] dark:hover:border-[#C8AE5E]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    </div>

                    {customCounterOpen && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const centavos = Math.round((Number(customCounterSoles) || 0) * 100);
                          if (centavos >= 500) {
                            void handleSendCounterOffer(selectedRideOrder.id, centavos);
                          }
                        }}
                        className="flex gap-2 pt-1"
                      >
                        <input
                          type="number"
                          min="5"
                          step="0.5"
                          required
                          value={customCounterSoles}
                          onChange={(e) => setCustomCounterSoles(e.target.value)}
                          placeholder="Monto S/"
                          className="flex-1 min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] font-mono-tabular text-sm text-[#041E42] dark:text-[#F5F2E9]"
                        />
                        <button
                          type="submit"
                          className="min-h-[44px] px-4 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-white dark:text-[#0E150F] text-xs font-bold whitespace-nowrap chuspa-tactile-btn"
                        >
                          Enviar oferta
                        </button>
                      </form>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedRideOrder(null)}
                    className="w-full min-h-[46px] rounded-2xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL POPUP SOLICITUD DE PEDIDO (NEGOCIOS NO-TAXI) */}
      {selectedBizOrder && session.rubro !== 'TRANSPORTE' && (() => {
        const bizLat = resumen?.negocio.lat ?? -13.5167;
        const bizLng = resumen?.negocio.lng ?? -71.9788;
        const orderLat = selectedBizOrder.origen_lat ?? bizLat + 0.0028;
        const orderLng = selectedBizOrder.origen_lng ?? bizLng + 0.0028;
        const comprobanteLabel =
          (selectedBizOrder.cliente_documento_tipo || 'DNI') === 'RUC'
            ? 'Factura Electrónica (RUC 11 dígitos)'
            : 'Boleta de Venta Electrónica';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Detalle del pedido entrante"
            className="fixed inset-0 z-[120] bg-black/78 flex items-center justify-center p-2 sm:p-4"
          >
            <div className="w-full max-w-xl chuspa-paper-card overflow-hidden max-h-[94vh] flex flex-col">
              <div className="px-5 py-3.5 flex items-center justify-between border-b border-[#E2D9C6] dark:border-[#243227] bg-[#FAF7F0] dark:bg-[#141E16]">
                <div>
                  <p className="text-[11px] font-mono-tabular uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                    {selectedBizOrder.codigo} · {selectedBizOrder.metodo_pago}
                  </p>
                  <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Pedido entrante del cliente</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBizOrder(null)}
                  aria-label="Cerrar pedido entrante"
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto flex-1 bg-[#FAF7F0] dark:bg-[#0E150F]">
                <CuscoGeoMap
                  mode="MARKET"
                  userLat={orderLat}
                  userLng={orderLng}
                  originLabel={`Cliente: ${selectedBizOrder.cliente_nombre}`}
                  destLat={bizLat}
                  destLng={bizLng}
                  destLabel={resumen?.negocio.nombre || 'Tu local'}
                  pins={[
                    {
                      id: `popup-biz-${selectedBizOrder.id}`,
                      lat: orderLat,
                      lng: orderLng,
                      priceText: formatSoles(selectedBizOrder.monto_centavos),
                      sublabel: selectedBizOrder.cliente_nombre,
                      detailTitle: selectedBizOrder.item_nombre,
                      tier: 'cheapest',
                      kind: 'MARKET',
                      isOpen: true,
                    },
                  ]}
                  heightClass="h-[210px] sm:h-[250px]"
                />

                <div className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">{selectedBizOrder.item_nombre}</h4>
                      <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] mt-1">
                        {selectedBizOrder.transcripcion}
                      </p>
                    </div>
                    <p className="font-mono-tabular text-2xl font-extrabold shrink-0 text-[#16A34A] dark:text-[#4ADE80]">
                      {formatSoles(selectedBizOrder.monto_centavos)}
                    </p>
                  </div>

                  <div className="chuspa-cream-card p-4 space-y-1.5 text-xs">
                    <p className="font-bold text-[#041E42] dark:text-[#F5F2E9]">
                      Titular: {selectedBizOrder.cliente_nombre}
                    </p>
                    {selectedBizOrder.cliente_documento_numero && (
                      <p className="font-mono-tabular text-[#16A34A] dark:text-[#4ADE80] font-bold flex items-center gap-1.5">
                        <BadgeCheck className="w-4 h-4 shrink-0" />
                        <span>
                          {selectedBizOrder.cliente_documento_tipo || 'DNI'}: {selectedBizOrder.cliente_documento_numero}
                          {selectedBizOrder.cliente_documento_verificado ? ' · Verificado RENIEC/SUNAT' : ''}
                        </span>
                      </p>
                    )}
                    {selectedBizOrder.cliente_direccion_fiscal && (
                      <p className="text-[#4F5B69] dark:text-[#B8B2A4]">
                        Dirección fiscal: {selectedBizOrder.cliente_direccion_fiscal}
                      </p>
                    )}
                    <p className="text-[#8C7330] dark:text-[#C8AE5E] font-semibold">
                      Comprobante al finalizar: {comprobanteLabel}
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="button"
                      disabled={
                        acceptingOrderId === selectedBizOrder.id ||
                        rejectingOrderId === selectedBizOrder.id
                      }
                      onClick={() => {
                        void handleReject(selectedBizOrder.id);
                      }}
                      className="flex-1 min-h-[48px] rounded-2xl border border-[#F2C6CE] dark:border-rose-700/60 bg-[#FFF5F7] dark:bg-rose-950/35 text-[#B91C1C] dark:text-rose-200 text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <X className="w-4 h-4" />
                      <span>
                        {rejectingOrderId === selectedBizOrder.id ? 'Rechazando...' : 'Rechazar'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={
                        acceptingOrderId === selectedBizOrder.id ||
                        rejectingOrderId === selectedBizOrder.id
                      }
                      onClick={() => {
                        void handleAccept(selectedBizOrder.id);
                      }}
                      className="flex-1 min-h-[48px] rounded-2xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-1.5 chuspa-tactile-btn"
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {acceptingOrderId === selectedBizOrder.id
                          ? 'Aceptando...'
                          : 'Aceptar Pedido'}
                      </span>
                    </button>
                  </div>
                  {orderCardErrors[selectedBizOrder.id] && (
                    <div className="rounded-xl border border-[#BE123C]/35 dark:border-rose-700/60 bg-[#FFF1F2] dark:bg-rose-950/35 px-3 py-2 text-xs font-semibold text-[#9F1239] dark:text-rose-200">
                      {orderCardErrors[selectedBizOrder.id]}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TARJETA CENTRADA DE LLEGADA AL DESTINO (TAXI) */}
      {arrivalModalOrder && session.rubro === 'TRANSPORTE' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Usted ha llegado a su destino"
          className="fixed inset-0 z-[130] bg-black/78 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md chuspa-paper-card p-6 space-y-5 text-center">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#ECFDF5] dark:bg-emerald-950/40 border border-[#16A34A]/35 text-[#16A34A] dark:text-[#4ADE80] flex items-center justify-center shadow-xs">
              <Flag className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-mono-tabular uppercase tracking-[0.18em] text-[#16A34A] dark:text-[#4ADE80] font-bold">
                Ruta completada · {arrivalModalOrder.codigo}
              </p>
              <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                ¡Usted ha llegado a su destino!
              </h3>
              <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                Destino B: <span className="font-bold text-[#041E42] dark:text-[#F5F2E9]">{arrivalModalOrder.destino_texto || 'Destino en Cusco'}</span>
              </p>
            </div>

            <div className="chuspa-cream-card p-4 flex items-center justify-between text-left">
              <div>
                <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">Pasajero</p>
                <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]">{arrivalModalOrder.cliente_nombre}</p>
                <p className="text-[11px] text-[#16A34A] dark:text-[#4ADE80] font-semibold">
                  Pago: {arrivalModalOrder.metodo_pago}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">Tarifa total</p>
                <p className="font-mono-tabular text-2xl font-extrabold text-[#16A34A] dark:text-[#4ADE80]">
                  {formatSoles(arrivalModalOrder.monto_centavos)}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => void handleFinalizeTaxiTrip(arrivalModalOrder.id)}
                className="w-full min-h-[52px] rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-base font-extrabold chuspa-tactile-btn flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>Finalizar Viaje</span>
              </button>
              <button
                type="button"
                onClick={() => setArrivalModalOrder(null)}
                className="w-full min-h-[44px] rounded-xl text-xs font-bold text-[#4F5B69] dark:text-[#B8B2A4] hover:underline"
              >
                Mantener mapa abierto
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL COMPROBANTE ELECTRÓNICO (SOLO NEGOCIOS NO-TAXI) */}
      {invoiceModal && session.rubro !== 'TRANSPORTE' && (
        <ElectronicInvoiceModal
          order={invoiceModal.order}
          comprobante={invoiceModal.comprobante}
          onClose={() => setInvoiceModal(null)}
        />
      )}

      {/* MENÚ INFERIOR CON CENTER BUTTON PARA EL TAXISTA (Solicitudes | Navegar en Ruta | Mis Movimientos) */}
      {session.rubro === 'TRANSPORTE' && (
        <nav
          aria-label="Menú inferior Center Button del taxista"
          className="sticky bottom-[60px] md:bottom-3 z-30 mx-auto max-w-2xl game3d-card rounded-2xl bg-[#FAF7F0]/97 dark:bg-[#141E16]/97 px-2 py-1.5 grid grid-cols-3 items-end gap-1"
        >
          {/* Botón Izquierdo: Solicitudes */}
          <button
            type="button"
            onClick={() => setTab('NUEVOS')}
            className={`relative min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-all ${
              tab === 'NUEVOS'
                ? 'bg-white dark:bg-[#18241A] border border-[#D5CBB8] dark:border-[#2E3D31] text-[#041E42] dark:text-[#C8AE5E]'
                : 'text-[#4F5B69] dark:text-[#B8B2A4] hover:bg-white/70 dark:hover:bg-[#18241A]/60'
            }`}
          >
            <div className="relative">
              <ClipboardList className="w-5 h-5" />
              {nuevos.length + enCurso.length > 0 && (
                <span
                  className={`absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full text-[9px] font-extrabold flex items-center justify-center ${
                    canNotifyNextRide && nuevos.length > 0
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F]'
                  }`}
                >
                  {nuevos.length > 0 ? nuevos.length : enCurso.length}
                </span>
              )}
            </div>
            <span className="truncate max-w-full px-1">
              Solicitudes ({nuevos.length > 0 ? nuevos.length : enCurso.length})
            </span>
          </button>

          {/* CENTER BUTTON: Navegar en Ruta */}
          <button
            type="button"
            onClick={() => setTab('EN_CURSO')}
            className="relative flex flex-col items-center justify-center pb-0.5 group"
          >
            <span
              className={`-mt-4 w-12 h-12 rounded-2xl flex items-center justify-center shadow-md border-2 transition-transform group-active:scale-95 ${
                tab === 'EN_CURSO'
                  ? 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] border-[#FAF7F0] dark:border-[#141E16] scale-105'
                  : 'bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#C8AE5E] border-[#D5CBB8] dark:border-[#2E3D31]'
              }`}
            >
              <Compass className="w-5 h-5" />
            </span>
            <span
              className={`mt-1 text-[11px] font-extrabold truncate max-w-full px-1 ${
                tab === 'EN_CURSO' ? 'text-[#041E42] dark:text-[#C8AE5E]' : 'text-[#4F5B69] dark:text-[#B8B2A4]'
              }`}
            >
              Navegar en Ruta
            </span>
          </button>

          {/* Botón Derecho: Mis Movimientos */}
          <button
            type="button"
            onClick={() => setTab('HISTORIAL')}
            className={`relative min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-all ${
              tab === 'HISTORIAL'
                ? 'bg-white dark:bg-[#18241A] border border-[#D5CBB8] dark:border-[#2E3D31] text-[#041E42] dark:text-[#C8AE5E]'
                : 'text-[#4F5B69] dark:text-[#B8B2A4] hover:bg-white/70 dark:hover:bg-[#18241A]/60'
            }`}
          >
            <BarChart3 className="w-5 h-5" />
            <span className="truncate max-w-full px-1">Mis Movimientos</span>
          </button>
        </nav>
      )}
    </div>
  );
};
