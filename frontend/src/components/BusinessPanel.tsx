import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BadgeCheck,
  Bell,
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
import { subscribeFirebaseRtdbPath } from '../lib/firebaseRtdb.ts';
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
import { ElectronicInvoiceModal } from './ElectronicInvoiceModal.tsx';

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
    badge: 'Panel Taxista · Cockpit Lima & Asfalto',
    cardBg:
      'border-[#84CC16]/45 bg-gradient-to-br from-[#F7FEE7] via-white to-[#ECFDF5] dark:from-[#0A140D] dark:via-[#0B0F12] dark:to-[#0A1812]',
    tileBg: 'border-[#84CC16]/25 bg-white/80 dark:bg-[#070B09]/90',
    accentText: 'text-[#4D7C0F] dark:text-[#B6F02B]',
    activeTab:
      'bg-[#B6F02B] text-[#0B0E14] border-[#84CC16] shadow-md chuspa-google-btn',
    primaryBtn:
      'bg-[#B6F02B] text-[#0B0E14] hover:bg-[#a6e01f] chuspa-google-btn',
  },
  FARMACIA: {
    badge: 'Panel Botica 24h · Esmeralda Clínica',
    cardBg:
      'border-emerald-500/45 bg-gradient-to-br from-[#ECFDF5] via-white to-[#ECFEFF] dark:from-[#051B16] dark:via-[#081214] dark:to-[#061C24]',
    tileBg: 'border-emerald-500/25 bg-white/85 dark:bg-[#061210]/90',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    activeTab:
      'bg-emerald-500 text-[#051612] border-emerald-400 shadow-md chuspa-google-btn',
    primaryBtn:
      'bg-gradient-to-r from-emerald-500 to-teal-500 text-white chuspa-google-btn',
  },
  RESTAURANTE: {
    badge: 'Panel Gastronomía · Cobre & Carmesí',
    cardBg:
      'border-orange-500/40 bg-gradient-to-br from-[#FFF7ED] via-white to-[#FFF1F2] dark:from-[#1B0D07] dark:via-[#110B0D] dark:to-[#1C0B13]',
    tileBg: 'border-orange-500/25 bg-white/85 dark:bg-[#140A08]/90',
    accentText: 'text-orange-700 dark:text-orange-300',
    activeTab:
      'bg-gradient-to-r from-orange-500 to-rose-500 text-white border-orange-400 shadow-md chuspa-google-btn',
    primaryBtn:
      'bg-gradient-to-r from-orange-500 to-rose-500 text-white chuspa-google-btn',
  },
  TURISMO: {
    badge: 'Panel Turismo VIP · Índigo Cusco',
    cardBg:
      'border-indigo-500/40 bg-gradient-to-br from-[#EEF2FF] via-white to-[#F0F9FF] dark:from-[#0B1026] dark:via-[#0B0E16] dark:to-[#0B192C]',
    tileBg: 'border-indigo-500/25 bg-white/85 dark:bg-[#090D1F]/90',
    accentText: 'text-indigo-700 dark:text-sky-300',
    activeTab:
      'bg-gradient-to-r from-indigo-500 to-sky-500 text-white border-indigo-400 shadow-md chuspa-google-btn',
    primaryBtn:
      'bg-gradient-to-r from-indigo-500 to-sky-500 text-white chuspa-google-btn',
  },
  HOTEL: {
    badge: 'Panel Hotelería · Amatista Real',
    cardBg:
      'border-purple-500/40 bg-gradient-to-br from-[#FAF5FF] via-white to-[#EEF2FF] dark:from-[#160C26] dark:via-[#0E0B16] dark:to-[#1B0E2E]',
    tileBg: 'border-purple-500/25 bg-white/85 dark:bg-[#11091F]/90',
    accentText: 'text-purple-700 dark:text-purple-300',
    activeTab:
      'bg-gradient-to-r from-purple-500 to-fuchsia-500 text-white border-purple-400 shadow-md chuspa-google-btn',
    primaryBtn:
      'bg-gradient-to-r from-purple-500 to-fuchsia-500 text-white chuspa-google-btn',
  },
  CASA_CAMBIO: {
    badge: 'Panel Mesa de Cambio · Zafiro Perla',
    cardBg:
      'border-cyan-500/40 bg-gradient-to-br from-[#F0F9FF] via-white to-[#F0FDFA] dark:from-[#07161F] dark:via-[#091118] dark:to-[#061D1C]',
    tileBg: 'border-cyan-500/25 bg-white/85 dark:bg-[#071219]/90',
    accentText: 'text-cyan-700 dark:text-cyan-300',
    activeTab:
      'bg-gradient-to-r from-cyan-500 to-emerald-500 text-[#051318] border-cyan-400 shadow-md chuspa-google-btn',
    primaryBtn:
      'bg-gradient-to-r from-cyan-500 to-emerald-500 text-[#051318] chuspa-google-btn',
  },
};

const DEMO_ACCESS_GUIDE: Array<{ codigo: string; rubro: string; pin: string; nota: string }> = [
  { codigo: 'NEG-TX-01', rubro: 'Transporte VIP', pin: '2468', nota: 'Con saldo y unidades' },
  { codigo: 'NEG-TX-02', rubro: 'Transporte', pin: '1357', nota: 'Saldo S/ 0.00 (prueba 402)' },
  { codigo: 'NEG-TU-01', rubro: 'Turismo', pin: '3691', nota: 'Guías Machu Picchu' },
  { codigo: 'NEG-RE-01', rubro: 'Restaurante', pin: '5792', nota: 'Alta cocina cusqueña' },
  { codigo: 'NEG-FA-01', rubro: 'Farmacia', pin: '7531', nota: 'Botica 24h Soroche' },
  { codigo: 'NEG-CC-01', rubro: 'Casa de Cambio', pin: '7419', nota: 'Tasas USD / EUR' },
];

export const BusinessPanel: React.FC = () => {
  const [directorio, setDirectorio] = useState<DirectorioNegocio[]>([]);
  const [session, setSession] = useState<NegocioSession | null>(null);
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [loginCodigo, setLoginCodigo] = useState('NEG-TX-01');
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [showDemoGuide, setShowDemoGuide] = useState(false);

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

  const [tab, setTab] = useState<BizTab>('NUEVOS');
  const [resumen, setResumen] = useState<ResumenData | null>(null);
  const [pedidos, setPedidos] = useState<PedidoNegocio[]>([]);
  const [pinInputs, setPinInputs] = useState<Record<number, string>>({});
  const [pinSubmittingId, setPinSubmittingId] = useState<number | null>(null);
  const [pinErrors, setPinErrors] = useState<Record<number, string | null>>({});
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [invoiceModal, setInvoiceModal] = useState<{
    order?: PedidoNegocio;
    comprobante?: ComprobanteElectronico;
  } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const seenPendingIdsRef = useRef<Set<number>>(new Set());
  const seededOrdersRef = useRef(false);
  const canNotifyIncomingRef = useRef(true);
  const arrivedTriggeredIdsRef = useRef<Set<number>>(new Set());
  const arrivalInFlightRef = useRef(false);
  const [arrivalModalOrder, setArrivalModalOrder] = useState<PedidoNegocio | null>(null);

  // Recarga modal
  const [recargaOpen, setRecargaOpen] = useState(false);
  const [recargaSoles, setRecargaSoles] = useState('100');
  const [recargaMetodo, setRecargaMetodo] = useState<MetodoRecarga>('Yape');
  const [recargaOpCode, setRecargaOpCode] = useState('');

  // Reservar referido
  const [guias, setGuias] = useState<
    Array<{
      servicio_id: number;
      negocio_id: number;
      nombre: string;
      negocio_nombre: string;
      precio_centavos: number;
    }>
  >([]);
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

  // Chat sincronizado Cliente <-> Negocio + Notificaciones estilo WhatsApp
  const [chatThreads, setChatThreads] = useState<BusinessChatThread[]>([]);
  const [chatsUnreadTotal, setChatsUnreadTotal] = useState(0);
  const [activeChatUserId, setActiveChatUserId] = useState<number | null>(null);
  const [chatReplyText, setChatReplyText] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const seededChatMsgIdsRef = useRef(false);
  const seenClientMsgIdsRef = useRef<Set<number>>(new Set());

  // Modo Conductor (TRANSPORTE) & SUNAT (Otros rubros)
  const [driverSubTab, setDriverSubTab] = useState<'SOLICITUDES' | 'DESEMPENO'>('SOLICITUDES');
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
    if (!session) {
      seededOrdersRef.current = false;
      seenPendingIdsRef.current.clear();
      seededChatMsgIdsRef.current = false;
      seenClientMsgIdsRef.current.clear();
      setChatThreads([]);
      setChatsUnreadTotal(0);
      setActiveChatUserId(null);
      return;
    }
    void loadWorkspace(true);
    const id = setInterval(() => void loadWorkspace(true), 2500);
    const unsubPedidos = subscribeFirebaseRtdbPath('pedidos', () => {
      void loadWorkspace(true);
    });
    const unsubNegocios = subscribeFirebaseRtdbPath('negocios', () => {
      void loadWorkspace(true);
    });
    const unsubChats = subscribeFirebaseRtdbPath('usuario_chats', () => {
      void loadWorkspace(true);
    });
    return () => {
      clearInterval(id);
      unsubPedidos();
      unsubNegocios();
      unsubChats();
    };
  }, [session?.negocioId, session?.token]);

  async function loadWorkspace(silent = false) {
    if (!session) return;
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
          if (soundEnabled) playWhatsAppNotificationSound();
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

      if (!seededOrdersRef.current) {
        seededOrdersRef.current = true;
        if (isNearFinishOrIdle) {
          seenPendingIdsRef.current = new Set(pendingItems.map((p) => p.id));
        }
      } else if (isNearFinishOrIdle) {
        const ms = Math.max(1, Math.round(performance.now() - t0));
        for (const newest of pendingItems) {
          if (!seenPendingIdsRef.current.has(newest.id)) {
            if (soundEnabled) playInDriveNotificationSound();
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
    if (!session) return;
    setActionMsg(null);
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/pedidos/${pedidoId}/aceptar`, {
        method: 'POST',
        body: {},
        token: session.token,
      });
      setActionMsg({
        type: 'ok',
        text:
          session.rubro === 'TRANSPORTE'
            ? 'Viaje aceptado. Sigue la ruta en el mapa hacia el Punto A para recoger al pasajero.'
            : 'Pedido aceptado. Comisión retenida en garantía.',
      });
      await loadWorkspace(true);
      if (session.rubro === 'TRANSPORTE') {
        setTab('EN_CURSO');
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        setActionMsg({ type: 'err', text: err.message });
        setRecargaOpen(true);
      } else {
        setActionMsg({
          type: 'err',
          text: err instanceof Error ? err.message : 'No se pudo aceptar el pedido',
        });
      }
    }
  }

  async function handleReject(pedidoId: number) {
    if (!session) return;
    setActionMsg(null);
    try {
      await apiFetch(`/api/negocio/${session.negocioId}/pedidos/${pedidoId}/rechazar`, {
        method: 'POST',
        body: { motivo: 'Sin disponibilidad en este momento' },
        token: session.token,
      });
      setActionMsg({ type: 'ok', text: 'Solicitud rechazada.' });
      await loadWorkspace(true);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al rechazar',
      });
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
        text: `Reserva referida ${res.pedido.codigo} enviada al guía. Al finalizar, el guía te dará su PIN para validarlo aquí y recibir tu crédito interno.`,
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

  if (!session) {
    return (
      <div className={`${authMode === 'REGISTER' ? 'max-w-3xl' : 'max-w-lg'} mx-auto py-8 pb-24 transition-all`}>
        <div className="rounded-3xl border border-[#2563EB]/25 bg-white dark:bg-[#0D1426] p-6 sm:p-8 space-y-6 shadow-2xl chuspa-google-border">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-[0.2em] text-[#9A7B2C] dark:text-[#D4AF37]">
              Portal Multinegocio La Chuspa
            </p>
            <h1 className="font-display text-3xl font-semibold">
              {authMode === 'LOGIN' ? 'Acceso al Panel del Negocio' : 'Registra y Configura tu Negocio'}
            </h1>
            <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
              {authMode === 'LOGIN'
                ? 'Sesión protegida con PIN de 4 dígitos (bloqueo automático tras 3 intentos fallidos).'
                : 'Crea tu cuenta de prestador (Taxi, Restaurante, Botica, Turismo, Hotel o Divisas) y configura tu panel.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F8F7F4] dark:bg-[#0B0E14] border border-black/10 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setAuthMode('LOGIN');
                setLoginError(null);
              }}
              className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                authMode === 'LOGIN'
                  ? 'bg-[#14213D] dark:bg-[#D4AF37] text-white dark:text-[#0B0E14]'
                  : 'text-[#6A717E] dark:text-[#98A0AD]'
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
              className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                authMode === 'REGISTER'
                  ? 'bg-[#14213D] dark:bg-[#D4AF37] text-white dark:text-[#0B0E14]'
                  : 'text-[#6A717E] dark:text-[#98A0AD]'
              }`}
            >
              Crear Nuevo Negocio
            </button>
          </div>

          {loginError && (
            <div className="rounded-xl border border-[#C81E5B]/40 bg-[#C81E5B]/10 px-4 py-3 text-xs text-[#C81E5B]">
              {loginError}
            </div>
          )}

          {authMode === 'LOGIN' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs text-[#6A717E] dark:text-[#98A0AD] mb-1">
                  Selecciona tu negocio
                </label>
                <select
                  value={loginCodigo}
                  onChange={(e) => setLoginCodigo(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
                >
                  {(Array.isArray(directorio) && directorio.length > 0
                    ? directorio
                    : DEMO_ACCESS_GUIDE.map((d, idx) => ({
                        id: idx + 1,
                        codigo: d.codigo,
                        nombre: d.nota,
                        rubro: (d.codigo.startsWith('NEG-TX')
                          ? 'TRANSPORTE'
                          : d.codigo.startsWith('NEG-TU')
                          ? 'TURISMO'
                          : d.codigo.startsWith('NEG-RE')
                          ? 'RESTAURANTE'
                          : d.codigo.startsWith('NEG-FA')
                          ? 'FARMACIA'
                          : 'CASA_CAMBIO') as Rubro,
                      }))
                  ).map((b) => (
                    <option key={b.id} value={b.codigo}>
                      {b.codigo} · {b.nombre} ({RUBRO_LABELS[b.rubro]})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#6A717E] dark:text-[#98A0AD] mb-1">
                  PIN de 4 dígitos
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#8A8F99] absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={loginPin}
                    onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full min-h-[48px] pl-10 pr-4 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-lg font-mono-tabular tracking-[0.35em]"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-[#14213D] dark:bg-[#D4AF37] text-white dark:text-[#0B0E14] text-sm font-semibold"
              >
                Ingresar al Panel
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterBusiness} className="space-y-4">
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
                  <label className="block text-xs text-[#6A717E] dark:text-[#98A0AD] mb-1">
                    Rubro operativo base
                  </label>
                  <select
                    value={regRubro}
                    onChange={(e) => setRegRubro(e.target.value as Rubro)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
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
              <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F7F4] dark:bg-[#0B0E14] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={regTipoPersona}
                    onChange={(e) => {
                      setRegTipoPersona(e.target.value as 'NATURAL' | 'JURIDICA');
                      setRegDocVerificado(null);
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#121620] text-xs font-semibold"
                  >
                    <option value="JURIDICA">Persona Jurídica (RUC)</option>
                    <option value="NATURAL">Persona Natural (DNI)</option>
                  </select>
                  {regDocVerificado?.validado && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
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
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#121620] text-xs font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={handleLookupRegDoc}
                    disabled={regDocLoading}
                    className="min-h-[40px] px-3 rounded-xl bg-[#14213D] dark:bg-[#D4AF37] text-white dark:text-[#0B0E14] text-xs font-bold whitespace-nowrap"
                  >
                    {regDocLoading ? 'Validando...' : 'Validar RENIEC/SUNAT'}
                  </button>
                </div>
                {regRazonSocial && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    Titular: {regRazonSocial}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <span className="block text-[11px] text-[#6A717E] dark:text-[#98A0AD]">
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
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                          active
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'border-black/15 dark:border-white/15 text-[#6A717E]'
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
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="tel"
                  required
                  value={regTelefono}
                  onChange={(e) => setRegTelefono(e.target.value)}
                  placeholder="WhatsApp (+51...)"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={regPin}
                  onChange={(e) => setRegPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="PIN 4 dígitos"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm font-mono-tabular"
                />
              </div>
              <input
                type="text"
                required
                value={regZona}
                onChange={(e) => setRegZona(e.target.value)}
                placeholder="Dirección o zona en Cusco"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
              />
              <div className="rounded-2xl border border-[#2563EB]/25 bg-[#2563EB]/6 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-[#1E40AF] dark:text-[#06B6D4]">
                      {regGpsStatus === 'live'
                        ? `GPS del negocio activo (${regLat.toFixed(4)}, ${regLng.toFixed(4)})`
                        : 'Ubicación Real en Google Maps del Negocio'}
                    </p>
                    <p className="text-[10px] text-[#6A717E] dark:text-[#98A0AD]">
                      Toca el mapa para fijar tu local o presiona Activar GPS para ubicarte automáticamente.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestRegGps}
                    disabled={regGpsStatus === 'loading'}
                    className="min-h-[36px] px-3 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white text-[11px] font-bold flex items-center gap-1.5 shrink-0"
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
                className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white text-sm font-bold chuspa-google-btn"
              >
                {regPanelIa
                  ? `Crear Panel IA (${regPanelIa.rubro_titulo}) y Entrar`
                  : 'Crear y Configurar Mi Panel'}
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-black/10 dark:border-white/10">
            <button
              type="button"
              onClick={() => setShowDemoGuide((v) => !v)}
              className="text-xs text-[#9A7B2C] dark:text-[#E5C158] hover:underline"
            >
              {showDemoGuide ? 'Ocultar credenciales de prueba' : 'Ver credenciales de prueba (entorno demo)'}
            </button>
            {showDemoGuide && (
              <div className="mt-3 space-y-1.5 text-xs">
                {DEMO_ACCESS_GUIDE.map((item) => (
                  <button
                    key={item.codigo}
                    type="button"
                    onClick={() => {
                      setLoginCodigo(item.codigo);
                      setLoginPin(item.pin);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-black/8 dark:border-white/8 hover:border-[#D4AF37]/50 text-left"
                  >
                    <span>
                      <span className="font-mono-tabular font-semibold">{item.codigo}</span> · {item.rubro}
                    </span>
                    <span className="font-mono-tabular text-[#6A717E] dark:text-[#98A0AD]">
                      PIN {item.pin} · {item.nota}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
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

  return (
    <div className={`space-y-5 ${session.rubro === 'TRANSPORTE' ? 'pb-36 md:pb-24' : 'pb-24 md:pb-12'}`}>
      {/* Cabecera del Conductor (TRANSPORTE estilo Púrpura + Barra GPS) vs Otros Negocios */}
      {session.rubro === 'TRANSPORTE' ? (
        <section className="rounded-3xl overflow-hidden shadow-xl border border-purple-800/30">
          <div className="bg-gradient-to-r from-[#4C1D95] via-[#6B21A8] to-[#581C87] text-white px-4 py-3.5 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#7C3AED] border border-white/25 flex items-center justify-center text-xl shadow-md shrink-0">
                🚕
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-lg sm:text-xl font-bold truncate leading-tight">
                  {activeTaxiUnit?.conductor_nombre || session.nombre}
                </h1>
                <button
                  type="button"
                  onClick={() => void handleToggleDriverAvailability()}
                  className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-purple-100 hover:text-white"
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      activeTaxiUnit?.estado === 'DISPONIBLE' || resumen?.negocio.en_linea
                        ? 'bg-[#22C55E]'
                        : 'bg-rose-400'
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

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {resumen && (
                <button
                  type="button"
                  onClick={() => setRecargaOpen(true)}
                  title="Saldo libre / Recargar"
                  className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-mono-tabular font-bold flex items-center gap-1.5"
                >
                  <Wallet className="w-3.5 h-3.5 text-[#FACC15]" />
                  <span>{formatSoles(resumen.negocio.saldo_libre)}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-label={soundEnabled ? 'Silenciar alertas' : 'Activar alertas'}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center"
              >
                <Bell className={`w-4 h-4 ${soundEnabled ? 'text-[#FACC15]' : 'text-white/50'}`} />
              </button>
              <button
                type="button"
                onClick={() => setSession(null)}
                className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Salir</span>
              </button>
            </div>
          </div>

          <div className="bg-[#064E3B] text-white px-4 py-2 sm:px-6 flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E] shrink-0" />
              <div className="min-w-0 leading-tight">
                <p className="font-bold truncate">GPS Satelital Conectado</p>
                <p className="text-[10px] text-emerald-200 truncate">
                  Transmitiendo en vivo · {nuevos.length} solicitud(es) · {enCurso.length} en ruta
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={!activeTaxiUnit || driverGpsSending}
              onClick={() => void handleSendDriverGps()}
              className="min-h-[32px] px-3 rounded-lg bg-[#059669] hover:bg-[#10B981] border border-emerald-400/40 text-white text-[11px] font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${driverGpsSending ? 'animate-spin' : ''}`} />
              <span>{driverGpsSending ? 'Calibrando...' : 'Calibrar'}</span>
            </button>
          </div>
        </section>
      ) : (
        <section
          style={panelIa ? { borderColor: `${panelIa.tema_color.primaryHex}66` } : undefined}
          className={`rounded-3xl border p-6 space-y-5 shadow-2xl chuspa-google-border ${roleTheme.cardBg}`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p
                style={panelIa ? { color: panelIa.tema_color.primaryHex } : undefined}
                className={`text-xs uppercase tracking-[0.16em] font-bold ${roleTheme.accentText}`}
              >
                {panelIa?.badge_panel || roleTheme.badge} · {session.codigo}
              </p>
              <h1 className="font-display text-3xl font-semibold mt-0.5">{session.nombre}</h1>
              {panelIa && (
                <p className="text-xs text-[#6A717E] dark:text-[#98A0AD] mt-0.5">
                  {panelIa.rubro_titulo} — {panelIa.subtitulo_panel}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {resumen && (
                <button
                  type="button"
                  onClick={handleToggleOnline}
                  className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${
                    resumen.negocio.en_linea
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-500'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{resumen.negocio.en_linea ? 'En Línea ●' : 'Pausado'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                className="min-h-[44px] px-3.5 rounded-xl border border-black/10 dark:border-white/10 text-xs flex items-center gap-1.5"
              >
                <Bell className={`w-3.5 h-3.5 ${soundEnabled ? 'text-[#D4AF37]' : 'text-[#8A8F99]'}`} />
                <span>{soundEnabled ? 'Voz & Timbre' : 'Silenciado'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleUpdateWorkspaceGps()}
                disabled={driverGpsSending}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#2563EB]/30 bg-[#2563EB]/10 text-[#1E40AF] dark:text-[#06B6D4] text-xs font-semibold flex items-center gap-1.5"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{driverGpsSending ? 'Ubicando...' : 'GPS Celular'}</span>
              </button>
              <button
                type="button"
                onClick={() => loadWorkspace(false)}
                className="min-h-[44px] px-3.5 rounded-xl border border-black/10 dark:border-white/10 text-xs flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Actualizar</span>
              </button>
              <button
                type="button"
                onClick={() => setRecargaOpen(true)}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${roleTheme.primaryBtn}`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Recargar Saldo</span>
              </button>
              <button
                type="button"
                onClick={() => setSession(null)}
                className="min-h-[44px] px-3.5 rounded-xl border border-black/10 dark:border-white/10 text-xs flex items-center gap-1.5 text-[#C81E5B]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Salir</span>
              </button>
            </div>
          </div>

          {/* Strip financiero 3 columnas */}
          {resumen && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-black/8 dark:border-white/8">
              <div className={`p-4 rounded-2xl border ${roleTheme.tileBg}`}>
                <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">Saldo Total</p>
                <p className="font-mono-tabular text-2xl font-semibold mt-1">
                  {formatSoles(resumen.negocio.saldo)}
                </p>
              </div>
              <div className={`p-4 rounded-2xl border ${roleTheme.tileBg}`}>
                <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">Retenido en Curso</p>
                <p className="font-mono-tabular text-2xl font-semibold mt-1 text-[#D97706]">
                  {formatSoles(resumen.negocio.saldo_retenido)}
                </p>
              </div>
              <div className={`p-4 rounded-2xl border ${roleTheme.tileBg}`}>
                <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
                  Disponible Libre (Comisión {resumen.regla_comision.porcentaje_plataforma}%)
                </p>
                <p className="font-mono-tabular text-2xl font-semibold mt-1 text-[#1FA855]">
                  {formatSoles(resumen.negocio.saldo_libre)}
                </p>
              </div>
            </div>
          )}

          {/* Pestañas */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'NUEVOS', label: `Nuevos (${nuevos.length})` },
                {
                  id: 'CHATS',
                  label:
                    chatsUnreadTotal > 0
                      ? `Chat Clientes (${chatsUnreadTotal})`
                      : `Chat Clientes (${chatThreads.length})`,
                },
                { id: 'EN_CURSO', label: `En curso (${enCurso.length})` },
                { id: 'HISTORIAL', label: `Historial (${historial.length})` },
                { id: 'REFERIDOS', label: `Reservas Referidas (${referidosPorMi.length})` },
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
                }}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 ${
                  tab === t.id
                    ? roleTheme.activeTab
                    : t.id === 'CHATS' && chatsUnreadTotal > 0
                    ? 'border-[#07C160]/50 bg-[#07C160]/10 text-[#07C160]'
                    : 'border-black/10 dark:border-white/10 text-[#555B66] dark:text-[#A3A9B5]'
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

      {actionMsg && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm ${
            actionMsg.type === 'ok'
              ? 'border-[#1FA855]/40 bg-[#1FA855]/10 text-[#1FA855]'
              : 'border-[#C81E5B]/40 bg-[#C81E5B]/10 text-[#C81E5B]'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      {/* TAB NUEVOS (TRANSPORTE: Panel Operativo Púrpura + Solicitudes y Viajes Asignados) */}
      {tab === 'NUEVOS' && session.rubro === 'TRANSPORTE' && (() => {
        const activeUnit =
          resumen?.unidades.find((u) => u.id === activeUnitId) || resumen?.unidades[0];
        const isDriverAvailable = activeUnit ? activeUnit.estado === 'DISPONIBLE' : Boolean(resumen?.negocio.en_linea);

        return (
          <div className="space-y-4">
            {/* Tarjeta Principal Púrpura estilo PANEL OPERATIVO */}
            <div className="rounded-3xl bg-gradient-to-br from-[#581C87] via-[#6B21A8] to-[#7C3AED] text-white p-5 sm:p-6 shadow-xl space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#FACC15]">
                    Panel Operativo
                  </p>
                  <h2 className="font-display text-2xl font-bold mt-0.5">
                    {enCurso.length > 0 ? 'Mis Viajes Asignados' : 'Solicitudes Disponibles'}
                  </h2>
                  <p className="text-xs text-purple-100 mt-0.5">
                    Tienes {enCurso.length} carrera(s) activa(s) y {nuevos.length} solicitud(es) esperando respuesta.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleDriverAvailability()}
                  className="p-1 rounded-full bg-black/25 border border-white/20 inline-flex items-center gap-1 shrink-0"
                >
                  <span
                    className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                      !isDriverAvailable ? 'bg-[#EF4444] text-white' : 'text-purple-200'
                    }`}
                  >
                    Ocupado
                  </span>
                  <span
                    className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                      isDriverAvailable ? 'bg-[#22C55E] text-white' : 'text-purple-200'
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
                    className="min-h-[36px] px-3 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-semibold"
                  >
                    {resumen.unidades.map((u) => (
                      <option key={u.id} value={u.id} className="text-[#0B0E14]">
                        {u.conductor_nombre} · {u.placa}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => setTab('CHATS')}
                  className="min-h-[34px] px-3 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-[11px] font-bold inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>
                    Chats{chatsUnreadTotal > 0 ? ` (${chatsUnreadTotal})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('CONFIGURACION')}
                  className="min-h-[34px] px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-[11px] font-bold inline-flex items-center gap-1.5"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Mi Taxi</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('RUTAS_SOS')}
                  className="min-h-[34px] px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-[11px] font-bold inline-flex items-center gap-1.5"
                >
                  <Route className="w-3.5 h-3.5" />
                  <span>Colectivo &amp; SOS</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('REFERIDOS')}
                  className="min-h-[34px] px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-[11px] font-bold inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Referidos ({referidosPorMi.length})</span>
                </button>
              </div>
            </div>

            {/* Tarjeta de Viaje Asignado Activo (estilo Rosa S/ 55.00 + Abrir Ruta) */}
            {enCurso.map((p) => {
              const pinDone = p.pin_validado === 1;
              const arrived = p.viaje_etapa === 'LLEGADO_DESTINO';
              return (
                <article
                  key={`assigned-${p.id}`}
                  className="rounded-3xl border-2 border-[#7C3AED] bg-white dark:bg-[#121620] p-4 sm:p-5 shadow-md space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-bold text-[#14171F] dark:text-white flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#7C3AED] shrink-0" />
                        <span className="truncate">{p.cliente_nombre}</span>
                      </p>
                      <p className="text-xs text-[#555B66] dark:text-[#CBD5E1] truncate">
                        🚕 {p.item_nombre} · {p.codigo}
                      </p>
                      <p className="text-xs text-[#6A717E] dark:text-[#98A0AD] truncate">
                        📍 {p.destino_texto || 'Destino en Cusco'}
                      </p>
                    </div>
                    <p className="font-mono-tabular text-xl font-extrabold text-[#16A34A] shrink-0">
                      {formatSoles(p.monto_centavos)}
                    </p>
                  </div>

                  {activeTaxiTrip?.id === p.id && (
                    <p className="text-[11px] text-[#555B66] dark:text-[#98A0AD]">
                      {canNotifyNextRide
                        ? `Estás a ${activeTaxiRemEta} min (${activeTaxiRemKm.toFixed(1)} km) de llegar: alertas de nuevos viajes ACTIVADAS.`
                        : pinDone
                          ? `En ruta al Destino B (${activeTaxiRemEta} min restantes).`
                          : 'Dirígete al Punto A para recoger al pasajero y validar su PIN.'}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/8 dark:border-white/8">
                    <span className="px-3 py-1 rounded-full bg-purple-100 dark:bg-purple-900/40 text-[#5B21B6] dark:text-purple-200 text-xs font-bold">
                      {arrived
                        ? '🏁 Llegó a Destino'
                        : pinDone
                          ? '🚕 Pasajero a Bordo'
                          : '🚕 En Camino'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab('EN_CURSO')}
                      className="min-h-[40px] px-4 rounded-full bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md"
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
              <div className="rounded-3xl border border-purple-200 dark:border-white/10 bg-white dark:bg-[#121620] p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-[#14171F] dark:text-white">
                  Sin solicitudes nuevas esperando en este momento.
                </p>
                <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
                  Mantén el servicio en Disponible y pulsa «Calibrar» arriba para actualizar tu GPS en vivo.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#5B21B6] dark:text-purple-300">
                    Solicitudes de pasajeros ({nuevos.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('EN_CURSO')}
                    className="text-xs font-bold text-[#6D28D9] dark:text-purple-300 hover:underline inline-flex items-center gap-1"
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
                      className="rounded-3xl border-2 border-[#7C3AED]/70 bg-white dark:bg-[#121620] p-4 sm:p-5 shadow-md hover:border-[#6D28D9] transition-colors cursor-pointer space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-full bg-[#6D28D9] text-white flex items-center justify-center font-display font-bold text-lg shrink-0">
                            {p.cliente_nombre.slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold truncate">{p.cliente_nombre}</p>
                            <p className="text-[11px] text-[#6A717E] dark:text-[#98A0AD]">
                              ★ 4.9 · {etaStr} · ~{kmStr} km · {p.metodo_pago}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono-tabular text-xl font-extrabold text-[#16A34A]">
                            {formatSoles(p.monto_centavos)}
                          </p>
                          <p className="text-[10px] font-semibold text-[#7C3AED]">
                            {p.contraoferta_centavos ? 'Contraoferta' : 'Tarifa cliente'}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#0B0E14] border border-black/8 dark:border-white/10 p-3 space-y-1.5 text-xs">
                        <p className="flex items-center gap-2 font-medium truncate">
                          <span className="w-5 h-5 rounded-full bg-[#5B21B6] text-white text-[10px] font-extrabold inline-flex items-center justify-center shrink-0">
                            A
                          </span>
                          <span className="truncate">{p.origen_texto || 'Ubicación GPS del pasajero'}</span>
                        </p>
                        <p className="flex items-center gap-2 text-[#555B66] dark:text-[#CBD5E1] truncate">
                          <span className="w-5 h-5 rounded-full bg-[#16A34A] text-white text-[10px] font-extrabold inline-flex items-center justify-center shrink-0">
                            B
                          </span>
                          <span className="truncate">{p.destino_texto || 'Destino en Cusco'}</span>
                        </p>
                      </div>

                      <div
                        className="flex flex-wrap items-center justify-between gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {p.pago_estado && (
                            <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                              {p.pago_estado}
                              {p.pago_referencia ? ` #${p.pago_referencia}` : ''}
                            </span>
                          )}
                          {p.cliente_documento_numero && (
                            <span className="inline-flex items-center gap-1 font-mono-tabular text-emerald-700 dark:text-emerald-300 font-semibold">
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
                            className="min-h-[38px] px-3 rounded-full border border-purple-300 dark:border-white/20 text-[#5B21B6] dark:text-purple-200 text-xs font-bold inline-flex items-center gap-1"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Ver Ruta</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAccept(p.id)}
                            className="min-h-[38px] px-4 rounded-full bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-extrabold inline-flex items-center gap-1 shadow"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Aceptar</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB NUEVOS (Negocios no-taxi con Mapa Centrado + Popup Superpuesto) */}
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
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <p className="text-xs font-semibold text-[#14213D] dark:text-[#E5C158]">
                  Mapa de pedidos entrantes ({nuevos.length}) · Pulsa un pin de precio para abrir la ficha del cliente
                </p>
                <span className="text-[11px] font-mono-tabular text-[#6A717E] dark:text-[#98A0AD]">
                  {resumen?.negocio.zona || 'Cusco'}
                </span>
              </div>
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {nuevos.length === 0 ? (
                <div className="md:col-span-2 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-10 text-center text-sm text-[#6A717E] dark:text-[#98A0AD]">
                  No hay solicitudes nuevas en este momento. Solo recibes pedidos de tu categoría ({RUBRO_LABELS[session.rubro]}).
                </div>
              ) : (
                nuevos.map((p) => (
                  <article
                    key={p.id}
                    onClick={() => setSelectedBizOrder(p)}
                    className="rounded-2xl border border-[#D4AF37]/40 bg-white dark:bg-[#121620] p-6 space-y-4 cursor-pointer hover:border-[#D4AF37] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono-tabular text-xs text-[#9A7B2C] dark:text-[#E5C158]">
                          {p.codigo} · {p.metodo_pago}
                          {p.pago_estado ? ` · ${p.pago_estado}` : ''}
                          {p.pago_referencia ? ` (#${p.pago_referencia})` : ''}
                        </p>
                        <h3 className="font-display text-2xl font-semibold mt-1">{p.item_nombre}</h3>
                        <p className="text-xs text-[#6A717E] dark:text-[#98A0AD] mt-1">
                          Cliente: {p.cliente_nombre} · {p.transcripcion}
                        </p>
                        {p.cliente_documento_numero && (
                          <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-emerald-700 dark:text-emerald-300 font-semibold">
                            <BadgeCheck className="w-3.5 h-3.5" />
                            {p.cliente_documento_tipo || 'DNI'}: {p.cliente_documento_numero}{' '}
                            {p.cliente_documento_verificado ? '· RENIEC/SUNAT Verificado' : ''}
                          </p>
                        )}
                      </div>
                      <p className="font-mono-tabular text-xl font-semibold shrink-0">
                        {formatSoles(p.monto_centavos)}
                      </p>
                    </div>

                    <div
                      className="flex flex-wrap gap-2.5 pt-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedBizOrder(p)}
                        className="min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Ver ficha</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReject(p.id)}
                        className="flex-1 min-h-[44px] rounded-xl border border-[#C81E5B]/40 text-[#C81E5B] text-sm font-semibold flex items-center justify-center gap-1.5"
                      >
                        <X className="w-4 h-4" />
                        <span>Rechazar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAccept(p.id)}
                        className="flex-1 min-h-[44px] rounded-xl bg-[#1FA855] text-white text-sm font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Check className="w-4 h-4" />
                        <span>Aceptar</span>
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB CHATS SINCRONIZADOS CON CLIENTES WECHAT */}
      {tab === 'CHATS' && (() => {
        const activeThread =
          chatThreads.find((t) => t.usuario_id === activeChatUserId) || chatThreads[0] || null;
        return (
          <section className="rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] overflow-hidden shadow-xl grid grid-cols-1 md:grid-cols-12 min-h-[540px]">
            {/* Lista de clientes */}
            <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-black/10 dark:border-white/10 flex flex-col">
              <div className="px-4 py-3.5 bg-[#04334B] text-white flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4 text-[#07C160]" />
                    <span>Chats de Clientes</span>
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Consultas sincronizadas desde La Chuspa WeChat
                  </p>
                </div>
                {chatsUnreadTotal > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#07C160] text-white text-[11px] font-bold font-mono-tabular">
                    {chatsUnreadTotal}
                  </span>
                )}
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-black/5 dark:divide-white/5 max-h-[480px]">
                {chatThreads.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#6A717E] dark:text-[#98A0AD] space-y-2">
                    <p className="font-semibold">Aún no hay chats de clientes.</p>
                    <p>
                      Cuando un cliente te escriba desde tu catálogo o WeChat, aparecerá aquí con alerta sonora y notificación WhatsApp.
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
                          isActive
                            ? 'bg-[#E5F7ED] dark:bg-[#07C160]/15'
                            : 'hover:bg-black/3 dark:hover:bg-white/5'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-xl bg-[#04334B] text-[#F5C400] font-bold text-xs flex items-center justify-center shrink-0">
                          {th.cliente_nombre.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold truncate text-[#14171F] dark:text-white">
                              {th.cliente_nombre}
                            </p>
                            {th.unread_count > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-[#07C160] text-white text-[10px] font-bold font-mono-tabular shrink-0">
                                {th.unread_count}
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-[#6A717E] dark:text-[#98A0AD] truncate">
                            {th.documento_tipo} {th.documento_numero} · {th.whatsapp_masked}
                          </p>
                          <p className="text-[11px] text-[#555B66] dark:text-slate-300 truncate mt-0.5">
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
            <div className="md:col-span-8 flex flex-col bg-[#EDEDED] dark:bg-[#09121C]">
              {activeThread ? (
                <>
                  <div className="px-4 py-3 bg-white dark:bg-[#121620] border-b border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#14171F] dark:text-white truncate">
                        {activeThread.cliente_nombre}
                      </p>
                      <p className="text-[11px] text-[#6A717E] dark:text-[#98A0AD]">
                        {activeThread.documento_tipo} {activeThread.documento_numero} · WhatsApp {activeThread.whatsapp_masked}
                      </p>
                    </div>
                    {activeThread.unread_count > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkChatRead(activeThread.usuario_id)}
                        className="min-h-[34px] px-3 rounded-lg bg-[#07C160]/15 text-[#07C160] text-[11px] font-bold"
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
                                ? 'bg-[#95EC69] text-[#111827] rounded-tr-xs'
                                : 'bg-white dark:bg-[#16202F] text-[#14171F] dark:text-white border border-black/8 dark:border-white/10 rounded-tl-xs'
                            }`}
                          >
                            {msg.meta?.producto_titulo && (
                              <div className="rounded-xl bg-black/5 dark:bg-white/10 p-2 flex items-center gap-2.5">
                                {prodPhoto ? (
                                  <img
                                    src={prodPhoto}
                                    alt={msg.meta.producto_titulo}
                                    referrerPolicy="no-referrer"
                                    className="w-11 h-11 rounded-lg object-cover shrink-0 border border-black/10"
                                  />
                                ) : (
                                  <div className="w-11 h-11 rounded-lg bg-[#04334B]/10 flex items-center justify-center shrink-0">
                                    <ImageIcon className="w-4 h-4 opacity-60" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="text-xs font-bold truncate">
                                    {msg.meta.producto_titulo}
                                  </p>
                                  {typeof msg.meta.producto_precio_centavos === 'number' && (
                                    <p className="font-mono-tabular text-[11px] font-extrabold text-[#04334B] dark:text-[#F5C400]">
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
                    <div className="px-3 py-2 bg-white/80 dark:bg-[#121620] border-t border-black/8 dark:border-white/10 flex items-center gap-2 overflow-x-auto">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#6A717E] shrink-0">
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
                          className="min-h-[32px] px-2.5 rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#0B0E14] text-[11px] font-semibold flex items-center gap-1.5 shrink-0 hover:border-[#07C160]"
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
                          <span className="font-mono-tabular text-[#07C160] font-bold">
                            {formatSoles(srv.precio_centavos)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void handleSendBusinessChatReply(e)}
                    className="p-3 bg-white dark:bg-[#121620] border-t border-black/10 dark:border-white/10 flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={chatReplyText}
                      onChange={(e) => setChatReplyText(e.target.value)}
                      placeholder={`Responder a ${activeThread.cliente_nombre} (notificación WhatsApp)...`}
                      className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
                    />
                    <button
                      type="submit"
                      disabled={!chatReplyText.trim() || chatSending}
                      className="min-h-[44px] px-4 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 shrink-0"
                    >
                      <Send className="w-4 h-4" />
                      <span>{chatSending ? 'Enviando...' : 'Responder'}</span>
                    </button>
                  </form>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-[#6A717E] dark:text-[#98A0AD]">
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
                  <div className="md:col-span-2 rounded-3xl overflow-hidden border border-purple-200 dark:border-white/15 bg-white dark:bg-[#121620] shadow-xl">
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
                    <div className="p-5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold">Sin carrera activa asignada</p>
                        <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
                          Toca un pin en el mapa o revisa tus solicitudes para iniciar un recorrido.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('NUEVOS')}
                        className="min-h-[42px] px-4 rounded-full bg-[#6D28D9] text-white text-xs font-extrabold"
                      >
                        Ver Solicitudes ({nuevos.length})
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="md:col-span-2 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-10 text-center text-sm text-[#6A717E] dark:text-[#98A0AD]">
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
                    className="md:col-span-2 rounded-3xl overflow-hidden border border-purple-200 dark:border-white/15 bg-white dark:bg-[#121620] shadow-xl"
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

                    {/* Hoja blanca inferior estilo navegación del conductor */}
                    <div className="p-4 sm:p-6 space-y-4">
                      {/* Pasajero + Monto en verde + Método de pago */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-full bg-[#6D28D9] text-white flex items-center justify-center font-display font-bold text-xl shrink-0 shadow">
                            {p.cliente_nombre.slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0 space-y-1">
                            <h3 className="font-display text-lg sm:text-xl font-bold truncate">
                              {p.cliente_nombre}
                            </h3>
                            <p className="text-xs px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-900/30 text-[#5B21B6] dark:text-purple-200 font-semibold inline-block max-w-full truncate">
                              {p.item_nombre} · {p.codigo}
                            </p>
                            {p.cliente_documento_numero && (
                              <p className="flex items-center gap-1 text-[11px] font-mono-tabular text-emerald-600 dark:text-emerald-400 font-semibold">
                                <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {p.cliente_documento_tipo || 'DNI'}: {p.cliente_documento_numero} (Sin factura)
                                </span>
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono-tabular text-2xl font-extrabold text-[#16A34A] leading-none">
                            {formatSoles(p.monto_centavos)}
                          </p>
                          <span className="mt-1.5 inline-block px-2.5 py-0.5 rounded-full bg-[#F1F5F9] dark:bg-white/10 text-[10px] font-extrabold uppercase tracking-wider text-[#334155] dark:text-slate-200">
                            {p.metodo_pago}
                          </span>
                        </div>
                      </div>

                      {/* Caja Partida A -> Destino B */}
                      <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0B0E14] p-3.5 space-y-2.5 text-xs">
                        <div className="flex items-start gap-2.5">
                          <span className="w-6 h-6 rounded-full bg-[#5B21B6] text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                            A
                          </span>
                          <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                              {pinValidated ? 'Partida (Pasajero a bordo)' : 'Partida / Recojo'}
                            </p>
                            <p className="text-sm font-semibold text-[#0F172A] dark:text-white leading-snug">
                              {p.origen_texto || 'Ubicación GPS del pasajero'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-2.5 pt-2 border-t border-black/6 dark:border-white/6">
                          <span className="w-6 h-6 rounded-full bg-[#16A34A] text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                            B
                          </span>
                          <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                              Entrega / Destino ({tripEta} min · {tripKm.toFixed(1)} km)
                            </p>
                            <p className="text-sm font-semibold text-[#0F172A] dark:text-white leading-snug">
                              {p.destino_texto || 'Destino en Cusco'}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Botones Llamar y WhatsApp */}
                      <div className="grid grid-cols-2 gap-3">
                        <a
                          href={phoneDigits ? `tel:${phoneDigits}` : '#'}
                          className="min-h-[44px] rounded-2xl border border-black/12 dark:border-white/15 bg-white dark:bg-[#0B0E14] text-xs font-bold text-[#1E293B] dark:text-white flex items-center justify-center gap-2 hover:bg-slate-50"
                        >
                          <Phone className="w-4 h-4 text-[#6D28D9]" />
                          <span>Llamar</span>
                        </a>
                        <a
                          href={waDigits ? `https://wa.me/${waDigits}` : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] rounded-2xl border border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-bold text-[#15803D] dark:text-emerald-300 flex items-center justify-center gap-2 hover:bg-emerald-100/70"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>WhatsApp</span>
                        </a>
                      </div>

                      {/* Paso 1: Validar PIN (no finaliza aún) -> Paso 2: Recorrido en tiempo real hasta Finalizar */}
                      <div ref={pinSectionRef}>
                        {p.referido_negocio_id ? (
                          <div className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-4 space-y-1">
                            <p className="text-xs font-semibold text-[#9A7B2C] dark:text-[#E5C158]">
                              Reserva referida por {p.referidor_nombre || `Socio #${p.referido_negocio_id}`}
                            </p>
                            <p className="text-xs text-[#555B66] dark:text-[#A3A9B5]">
                              Entrega este PIN al referidor al terminar para que liquide tu comisión:
                            </p>
                            <p className="font-mono-tabular text-2xl font-bold tracking-[0.25em] pt-1">
                              {p.pin_prestador || '----'}
                            </p>
                          </div>
                        ) : p.pin_bloqueado === 1 ? (
                          <p className="text-xs text-[#C81E5B] font-medium">
                            PIN bloqueado tras 5 intentos fallidos. Solo el pasajero puede cancelar el viaje.
                          </p>
                        ) : !pinValidated ? (
                          <div className="space-y-2.5">
                            <div className="rounded-xl border border-purple-500/30 bg-purple-50 dark:bg-purple-950/30 px-3.5 py-2.5 text-xs text-[#14171F] dark:text-[#F5F2EA]">
                              <p className="font-bold text-[#5B21B6] dark:text-purple-200">
                                Paso 1 · Validar PIN del pasajero al abordar
                              </p>
                              <p className="text-[11px] text-[#555B66] dark:text-[#CBD5E1] mt-0.5">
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
                              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-[#C81E5B] dark:text-red-300">
                                {pinErrors[p.id]}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/8 p-4 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>PIN Verificado · Pasajero a bordo</span>
                                </p>
                                <p className="text-[11px] text-[#555B66] dark:text-[#A3A9B5] mt-0.5">
                                  {nearFinish
                                    ? 'Estás a ≤ 3 min de llegar: alertas de nuevos viajes ACTIVADAS.'
                                    : 'En ruta hacia Destino B · alertas en pausa hasta los minutos finales.'}
                                </p>
                              </div>
                              <span className="px-2.5 py-1 rounded-lg bg-purple-100 dark:bg-purple-900/40 text-[#5B21B6] dark:text-purple-200 font-mono-tabular text-xs font-bold shrink-0">
                                {remDestEta} min · {remDestKm.toFixed(1)} km
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                disabled={driverGpsSending || arrivedDest}
                                onClick={() => void handleStepDriverTowardDestination(p, 'STEP')}
                                className="min-h-[44px] px-3 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#0B0E14] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                              >
                                <Navigation className="w-3.5 h-3.5 text-[#6D28D9]" />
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
                                className="min-h-[44px] px-3 rounded-xl bg-gradient-to-r from-[#16A34A] to-[#059669] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-md"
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
                  className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-6 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono-tabular text-xs text-[#9A7B2C] dark:text-[#E5C158]">
                        {p.codigo} · Retención: {formatSoles(p.comision_retenida_centavos)}
                      </p>
                      <h3 className="font-display text-2xl font-semibold mt-1">{p.item_nombre}</h3>
                      <p className="text-xs text-[#6A717E] dark:text-[#98A0AD] mt-1">
                        Cliente: {p.cliente_nombre} · {p.cliente_telefono}
                      </p>
                      {p.cliente_documento_numero && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-mono-tabular text-emerald-600 dark:text-emerald-400 font-semibold">
                          <BadgeCheck className="w-3.5 h-3.5" /> {p.cliente_documento_tipo || 'DNI'}: {p.cliente_documento_numero}
                        </p>
                      )}
                      {p.pago_estado && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-mono-tabular text-[#742284] dark:text-[#E9B8F5] font-semibold">
                          Pago: {p.pago_estado}
                          {p.pago_referencia ? ` · Op. #${p.pago_referencia}` : ''}
                        </p>
                      )}
                    </div>
                    <p className="font-mono-tabular text-xl font-semibold shrink-0">
                      {formatSoles(p.monto_centavos)}
                    </p>
                  </div>

                  {p.referido_negocio_id ? (
                    <div className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-4 space-y-1">
                      <p className="text-xs font-semibold text-[#9A7B2C] dark:text-[#E5C158]">
                        Reserva referida por {p.referidor_nombre || `Socio #${p.referido_negocio_id}`}
                      </p>
                      <p className="text-xs text-[#555B66] dark:text-[#A3A9B5]">
                        Entrega este PIN al referidor al terminar para que liquide tu comisión:
                      </p>
                      <p className="font-mono-tabular text-2xl font-bold tracking-[0.25em] pt-1">
                        {p.pin_prestador || '----'}
                      </p>
                    </div>
                  ) : p.pin_bloqueado === 1 ? (
                    <p className="text-xs text-[#C81E5B] font-medium">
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
                        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-[#C81E5B] dark:text-red-300">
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

      {/* TAB HISTORIAL (TRANSPORTE: Mis Movimientos y Liquidación estilo Screenshot 170302) */}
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
                {/* Tarjeta Morada Control de Viajes & Caja + Imprimir */}
                <div className="rounded-3xl bg-gradient-to-br from-[#4C1D95] via-[#581C87] to-[#312E81] text-white p-5 sm:p-6 shadow-xl flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <span className="inline-block px-3 py-1 rounded-full bg-[#FACC15] text-[#0B0E14] text-[10px] font-extrabold uppercase tracking-wider">
                      Control de Viajes &amp; Caja
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
                      Mis Movimientos y Liquidación
                    </h2>
                    <p className="text-xs text-purple-100">
                      Conductor: {activeTaxiUnit?.conductor_nombre || session.nombre}
                      {activeTaxiUnit ? ` · ${activeTaxiUnit.placa}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[42px] px-4 rounded-xl bg-[#059669] hover:bg-[#10B981] text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-md"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Imprimir</span>
                  </button>
                </div>

                {/* Filtro de Calendario */}
                <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#121620] p-4 sm:p-5 space-y-3 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#14171F] dark:text-white">
                      <Calendar className="w-4 h-4 text-[#6D28D9]" />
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
                          className={`min-h-[34px] px-3.5 rounded-xl text-xs font-bold transition-colors ${
                            movFilterMode === opt.id
                              ? 'bg-[#6D28D9] text-white shadow'
                              : 'bg-[#F1F5F9] dark:bg-white/10 text-[#475569] dark:text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                      Seleccionar día específico:
                    </label>
                    <input
                      type="date"
                      value={movSelectedDate}
                      onChange={(e) => setMovSelectedDate(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-black/12 dark:border-white/15 bg-[#F8FAFC] dark:bg-[#0B0E14] text-sm font-mono-tabular font-semibold"
                    />
                  </div>
                </div>

                {/* Grid KPI 2x2 */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#121620] p-4 shadow-sm">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Viajes Completados
                    </p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#5B21B6] dark:text-purple-300 mt-1">
                      🚕 {filteredTrips.length} viajes
                    </p>
                  </div>
                  <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#121620] p-4 shadow-sm">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Total Recaudado
                    </p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#16A34A] mt-1">
                      {formatSoles(totalRecaudado)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#121620] p-4 shadow-sm">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Efectivo en Mano
                    </p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#14171F] dark:text-white mt-1">
                      {formatSoles(totalEfectivo)}
                    </p>
                    <p className="text-[10px] text-[#64748B] mt-0.5">A entregar / caja</p>
                  </div>
                  <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#121620] p-4 shadow-sm">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Yape / Plin / Tarjeta
                    </p>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#6D28D9] dark:text-purple-300 mt-1">
                      {formatSoles(totalDigital)}
                    </p>
                    <p className="text-[10px] text-[#64748B] mt-0.5">Cobro digital directo</p>
                  </div>
                </div>

                {/* Detalle de Viajes Completados */}
                <div className="rounded-3xl border border-black/8 dark:border-white/10 bg-white dark:bg-[#121620] p-4 sm:p-5 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold">
                      Detalle de Viajes Completados ({filteredTrips.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setTab('GESTION')}
                      className="text-xs font-bold text-[#6D28D9] dark:text-purple-300 hover:underline"
                    >
                      Libro contable ({resumen?.movimientos.length || 0})
                    </button>
                  </div>
                  {filteredTrips.length === 0 ? (
                    <p className="text-xs text-[#6A717E] dark:text-[#98A0AD] py-4 text-center">
                      No hay carreras completadas para este filtro. Cambia a «Histórico» para ver todas.
                    </p>
                  ) : (
                    <div className="divide-y divide-black/8 dark:divide-white/8">
                      {filteredTrips.map((t) => (
                        <div key={t.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold truncate">
                              {t.cliente_nombre} · {t.destino_texto || t.item_nombre}
                            </p>
                            <p className="text-[11px] text-[#64748B]">
                              {t.codigo} · {t.metodo_pago} · Comisión {formatSoles(t.comision_retenida_centavos)}
                            </p>
                          </div>
                          <p className="font-mono-tabular text-sm font-extrabold text-[#16A34A] shrink-0">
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
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-black/10 dark:border-white/10 text-[#6A717E] dark:text-[#98A0AD]">
                <tr>
                  <th className="py-3.5 px-4 font-medium">Código</th>
                  <th className="py-3.5 px-4 font-medium">Cliente / Doc.</th>
                  <th className="py-3.5 px-4 font-medium">Servicio</th>
                  <th className="py-3.5 px-4 font-medium">Estado</th>
                  <th className="py-3.5 px-4 font-medium text-right">Monto</th>
                  <th className="py-3.5 px-4 font-medium text-right">Comisión</th>
                  <th className="py-3.5 px-4 font-medium text-right">Comprobante SUNAT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/8 dark:divide-white/8">
                {historial.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-mono-tabular">{p.codigo}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium">{p.cliente_nombre}</div>
                      {p.cliente_documento_numero && (
                        <div className="text-[11px] font-mono-tabular text-emerald-600 dark:text-emerald-400">
                          {p.cliente_documento_tipo || 'DNI'}: {p.cliente_documento_numero}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">{p.item_nombre}</td>
                    <td className="py-3 px-4">{ESTADO_LABELS[p.estado]}</td>
                    <td className="py-3 px-4 font-mono-tabular text-right">
                      {formatSoles(p.monto_centavos)}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-right">
                      {formatSoles(p.comision_retenida_centavos)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {p.estado === 'ENTREGADO_PAGADO' ? (
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {p.comprobante_sunat_estado && (
                            <span className="text-[10px] font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300">
                              {p.comprobante_sunat_estado}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setInvoiceModal({ order: p })}
                            className="min-h-[36px] px-3 rounded-xl bg-[#14213D] dark:bg-[#D4AF37] text-white dark:text-[#0B0E14] text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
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
                              className="min-h-[36px] px-3 rounded-xl border border-emerald-600/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                            >
                              <FileCheck2 className="w-3.5 h-3.5" />
                              <span>
                                {sunatSendingId === p.id ? 'Enviando...' : 'Enviar a SUNAT'}
                              </span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#8A8F99]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {/* TAB RESERVAS REFERIDAS */}
      {tab === 'REFERIDOS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateReferral}
            className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#D4AF37]" />
              <h2 className="font-display text-2xl font-semibold">Reservar Guía para Cliente</h2>
            </div>
            <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
              Reserva un tour verificado para tu pasajero. Al finalizar, ingresa el PIN que te entregará el guía para ganar crédito interno en tu saldo.
            </p>
            <select
              value={refGuiaKey}
              onChange={(e) => setRefGuiaKey(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-xs"
            >
              {guias.map((g) => (
                <option key={`${g.negocio_id}:${g.servicio_id}`} value={`${g.negocio_id}:${g.servicio_id}`}>
                  {g.negocio_nombre} · {g.nombre} ({formatSoles(g.precio_centavos)})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={refClienteNombre}
              onChange={(e) => setRefClienteNombre(e.target.value)}
              placeholder="Nombre del turista"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
            />
            <input
              type="tel"
              required
              value={refClienteTelefono}
              onChange={(e) => setRefClienteTelefono(e.target.value)}
              placeholder="WhatsApp del turista"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={refFechaHora}
                onChange={(e) => setRefFechaHora(e.target.value)}
                placeholder="Fecha y hora"
                className="min-h-[44px] px-3 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-xs"
              />
              <select
                value={refMetodoPago}
                onChange={(e) => setRefMetodoPago(e.target.value as MetodoPago)}
                className="min-h-[44px] px-3 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-xs"
              >
                <option value="Efectivo">Efectivo</option>
                <option value="Yape">Yape</option>
                <option value="Plin">Plin</option>
                <option value="Tarjeta">Tarjeta</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#14213D] dark:bg-[#D4AF37] text-white dark:text-[#0B0E14] text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>Enviar Reserva Referida</span>
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {referidosPorMi.length === 0 ? (
              <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-10 text-center text-sm text-[#6A717E] dark:text-[#98A0AD]">
                Aún no has referido servicios a otros socios.
              </div>
            ) : (
              referidosPorMi.map((p) => (
                <article
                  key={p.id}
                  className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono-tabular text-xs text-[#9A7B2C] dark:text-[#E5C158]">
                        {p.codigo} · {ESTADO_LABELS[p.estado]}
                      </p>
                      <h3 className="font-display text-xl font-semibold">{p.item_nombre}</h3>
                      <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
                        Prestador: {p.prestador_nombre} · Turista: {p.cliente_nombre}
                      </p>
                    </div>
                    <p className="font-mono-tabular text-lg font-semibold">
                      {formatSoles(p.monto_centavos)}
                    </p>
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
                        placeholder="PIN entregado por el prestador"
                        className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] font-mono-tabular text-sm"
                      />
                      <button
                        type="submit"
                        className="min-h-[44px] px-5 rounded-xl bg-[#1FA855] text-white text-xs font-semibold whitespace-nowrap"
                      >
                        Validar y Ganar Crédito
                      </button>
                    </form>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB RUTA COLECTIVO & DESPACHO SOS */}
      {tab === 'RUTAS_SOS' && (
        <div className="space-y-6">
          <ColectivoSeatControl />
          <EmergencyDispatchCenter />
        </div>
      )}

      {/* TAB CONFIGURACIÓN COMPLETA DEL PANEL DEL NEGOCIO */}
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
            {panelIa && <AiDynamicToolsBar panelIa={panelIa} />}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-6">
                {session.rubro !== 'TRANSPORTE' && session.rubro !== 'CASA_CAMBIO' && (
                  <form
                    onSubmit={handleAddService}
                    className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-6 space-y-3.5"
                  >
                    <div>
                      <h2 className="font-display text-2xl font-semibold">
                        {panelIa?.terminologia.catalogoLabel || 'Agregar a mi Catálogo'}
                      </h2>
                      {panelIa && (
                        <p className="text-[11px] text-[#6A717E] dark:text-[#98A0AD]">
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
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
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
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm font-mono-tabular"
                      />
                      <select
                        value={newServUnidadMedida}
                        onChange={(e) => setNewServUnidadMedida(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-xs font-semibold"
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
                        className="w-full min-h-[40px] px-3.5 rounded-xl border border-[#2563EB]/35 bg-[#F8F7F4] dark:bg-[#0B0E14] text-xs"
                      />
                    )}

                    {/* Campos técnicos específicos generados por IA según el rubro */}
                    {panelIa && panelIa.campos_especificos.length > 0 && (
                      <div className="rounded-xl border border-[#2563EB]/25 bg-[#2563EB]/5 p-3 space-y-2.5">
                        <p className="text-[11px] font-bold text-[#1E40AF] dark:text-[#93C5FD]">
                          Especificaciones técnicas ({panelIa.rubro_titulo})
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {panelIa.campos_especificos.map((campo) => (
                            <div key={campo.key}>
                              <label className="block text-[10px] font-semibold text-[#555B66] dark:text-[#CBD5E1] mb-0.5">
                                {campo.label}
                                {campo.unidad ? ` (${campo.unidad})` : ''}
                              </label>
                              {campo.tipo === 'boolean' ? (
                                <div className="grid grid-cols-2 gap-1.5">
                                  {(['Sí', 'No'] as const).map((opt) => {
                                    const active = (newServAtributos[campo.key] || '') === opt;
                                    return (
                                      <button
                                        key={opt}
                                        type="button"
                                        onClick={() =>
                                          setNewServAtributos((prev) => ({
                                            ...prev,
                                            [campo.key]: active ? '' : opt,
                                          }))
                                        }
                                        className={`min-h-[36px] rounded-lg border text-xs font-semibold transition-colors ${
                                          active
                                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                            : 'border-black/15 dark:border-white/15 bg-white dark:bg-[#0B0E14] text-[#555B66] dark:text-[#CBD5E1]'
                                        }`}
                                      >
                                        {opt}
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : campo.tipo === 'select' && Array.isArray(campo.opciones) && campo.opciones.length > 0 ? (
                                <select
                                  value={newServAtributos[campo.key] || ''}
                                  onChange={(e) =>
                                    setNewServAtributos((prev) => ({
                                      ...prev,
                                      [campo.key]: e.target.value,
                                    }))
                                  }
                                  className="w-full min-h-[36px] px-2.5 rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#0B0E14] text-xs"
                                >
                                  <option value="">Seleccionar...</option>
                                  {campo.opciones.map((op) => (
                                    <option key={op} value={op}>
                                      {op}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type={campo.tipo === 'number' ? 'number' : 'text'}
                                  step="any"
                                  value={newServAtributos[campo.key] || ''}
                                  onChange={(e) =>
                                    setNewServAtributos((prev) => ({
                                      ...prev,
                                      [campo.key]: e.target.value,
                                    }))
                                  }
                                  placeholder={campo.placeholder}
                                  className="w-full min-h-[36px] px-2.5 rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#0B0E14] text-xs"
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <input
                      type="text"
                      value={newServDesc}
                      onChange={(e) => setNewServDesc(e.target.value)}
                      placeholder="Descripción breve o marca"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
                    />

                    {/* Subida de foto de cualquier tamaño (optimizada automáticamente en el navegador) */}
                    <div className="rounded-xl border border-dashed border-[#1565F5]/40 bg-[#1565F5]/5 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#14171F] dark:text-white flex items-center gap-1.5">
                          <Camera className="w-4 h-4 text-[#1565F5]" />
                          <span>Foto del producto o servicio (cualquier tamaño)</span>
                        </span>
                        {newServFotoUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewServFotoUrl('');
                              setNewServFotoError(null);
                            }}
                            className="text-[11px] font-semibold text-[#C81E5B] hover:underline"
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
                            className="w-16 h-16 rounded-xl object-cover border border-black/15 shrink-0"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-xl bg-white dark:bg-[#0B0E14] border border-black/10 dark:border-white/10 flex items-center justify-center text-[#6A717E] shrink-0">
                            <ImageIcon className="w-6 h-6 opacity-60" />
                          </div>
                        )}
                        <label className="flex-1 min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#0B0E14] border border-black/15 dark:border-white/15 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer hover:border-[#1565F5]">
                          <Camera className="w-3.5 h-3.5 text-[#1565F5]" />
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
                        <p className="text-[11px] text-[#C81E5B]">{newServFotoError}</p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={newServFotoLoading}
                      className={`w-full min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60 ${roleTheme.primaryBtn}`}
                    >
                      <Plus className="w-4 h-4" />
                      <span>
                        {panelIa?.terminologia.nuevoItemBtn || `Publicar en ${RUBRO_LABELS[session.rubro]}`}
                      </span>
                    </button>
                  </form>
                )}

                {session.rubro !== 'TRANSPORTE' && session.rubro !== 'CASA_CAMBIO' && (
                  <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-5 space-y-3">
                    <h3 className="font-display text-xl font-semibold">
                      Mi Catálogo Activo ({resumen.servicios.length})
                    </h3>
                    {resumen.servicios.length === 0 ? (
                      <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
                        Agrega tu primer producto o servicio arriba.
                      </p>
                    ) : (
                      <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                        {resumen.servicios.map((s) => {
                          const hasPhoto = isSafePhotoUrl(s.foto_url);
                          const isUpdatingPhoto = updatingServFotoId === s.id;
                          return (
                            <div
                              key={s.id}
                              className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F8F7F4] dark:bg-[#0B0E14] p-3 flex items-start justify-between gap-3 text-xs"
                            >
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                {hasPhoto ? (
                                  <img
                                    src={s.foto_url || ''}
                                    alt={s.nombre}
                                    referrerPolicy="no-referrer"
                                    className="w-14 h-14 rounded-xl object-cover border border-black/10 shrink-0"
                                  />
                                ) : (
                                  <div className="w-14 h-14 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center text-[#6A717E] shrink-0">
                                    <ImageIcon className="w-5 h-5 opacity-60" />
                                  </div>
                                )}
                                <div className="min-w-0 space-y-1 flex-1">
                                  <p className="font-semibold truncate">{s.nombre}</p>
                                  <p className="font-mono-tabular text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                                    {formatSoles(s.precio_centavos)} / {s.unidad_medida || 'Unidad'} · Stock {s.stock}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                    <label className="text-[11px] font-semibold text-[#1565F5] hover:underline cursor-pointer inline-flex items-center gap-1">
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
                                        className="text-[11px] text-[#6A717E] hover:text-[#C81E5B]"
                                      >
                                        Quitar foto
                                      </button>
                                    )}
                                  </div>
                                  {s.atributos && Object.keys(s.atributos).length > 0 && (
                                    <div className="flex flex-wrap gap-1 pt-0.5">
                                      {Object.entries(s.atributos).map(([k, v]) => (
                                        <span
                                          key={k}
                                          className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[10px] text-[#555B66] dark:text-[#CBD5E1]"
                                        >
                                          {k}: {v}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleDeleteServiceFromMgmt(s.id)}
                                title="Eliminar del catálogo"
                                className="p-1.5 rounded-lg text-[#C81E5B] hover:bg-[#C81E5B]/10 shrink-0"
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

            {session.rubro === 'CASA_CAMBIO' && resumen.tasas.length > 0 && (
              <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold">Mis Tasas de Cambio</h2>
                {resumen.tasas.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold">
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
                      className="min-h-[40px] px-3 rounded-lg border border-black/15 dark:border-white/15"
                    >
                      +0.005
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-6 space-y-3">
              <h2 className="font-display text-xl font-semibold">Recargas Solicitadas</h2>
              {resumen.recargas.length === 0 ? (
                <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">Sin recargas registradas.</p>
              ) : (
                resumen.recargas.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between text-xs py-2 border-b border-black/8 dark:border-white/8 last:border-0"
                  >
                    <div>
                      <p className="font-mono-tabular font-semibold">{r.codigo_operacion}</p>
                      <p className="text-[#6A717E] dark:text-[#98A0AD]">
                        {r.metodo} · {r.estado}
                      </p>
                    </div>
                    <p className="font-mono-tabular font-semibold">{formatSoles(r.monto_centavos)}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Libro de movimientos del negocio */}
          <div className="lg:col-span-7 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-6 space-y-4 overflow-x-auto">
            <h2 className="font-display text-2xl font-semibold">Mis Movimientos Contables</h2>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-black/10 dark:border-white/10 text-[#6A717E] dark:text-[#98A0AD]">
                <tr>
                  <th className="py-2.5 pr-3">Tipo</th>
                  <th className="py-2.5 pr-3">Referencia</th>
                  <th className="py-2.5 pr-3 text-right">Saldo Δ</th>
                  <th className="py-2.5 pr-3 text-right">Retenido Δ</th>
                  <th className="py-2.5 text-right">Saldo Post.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/8 dark:divide-white/8">
                {resumen.movimientos.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-3 font-medium">{m.tipo}</td>
                    <td className="py-2.5 pr-3 font-mono-tabular">{m.referencia}</td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-right">
                      {m.monto_centavos >= 0 ? '+' : ''}
                      {formatSoles(m.monto_centavos)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-right">
                      {m.retenido_delta_centavos >= 0 ? '+' : ''}
                      {formatSoles(m.retenido_delta_centavos)}
                    </td>
                    <td className="py-2.5 font-mono-tabular text-right font-semibold">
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
          className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#121620] border border-black/10 dark:border-white/15 chuspa-google-border p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold">Recargar Saldo Prepago</h3>
              <button
                type="button"
                onClick={() => setRecargaOpen(false)}
                aria-label="Cerrar recarga"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-black/10 dark:border-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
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
                className="w-full min-h-[44px] px-4 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] font-mono-tabular text-sm"
              />
              <select
                value={recargaMetodo}
                onChange={(e) => setRecargaMetodo(e.target.value as MetodoRecarga)}
                className="w-full min-h-[44px] px-4 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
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
                className="w-full min-h-[44px] px-4 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] font-mono-tabular text-sm uppercase"
              />
              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-[#14213D] dark:bg-[#D4AF37] text-white dark:text-[#0B0E14] text-sm font-semibold"
              >
                Registrar Solicitud de Recarga
              </button>
            </form>
          </div>
        </div>
      )}
      {/* MODAL SOLICITUD DE VIAJE MODO CONDUCTOR (ESTILO INDRIVE) */}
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
            className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
          >
            <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#121620] border border-black/15 dark:border-white/15 chuspa-google-border overflow-hidden shadow-2xl max-h-[94vh] flex flex-col">
              <div className="px-5 py-3.5 flex items-center justify-between border-b border-black/10 dark:border-white/10">
                <h3 className="font-display text-xl font-semibold">Solicitud de viaje</h3>
                <button
                  type="button"
                  onClick={() => setSelectedRideOrder(null)}
                  aria-label="Cerrar solicitud de viaje"
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-black/10 dark:border-white/10 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto flex-1">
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
                    <div className="w-12 h-12 rounded-full bg-[#EFECE6] dark:bg-[#1E2534] border border-black/10 dark:border-white/10 flex items-center justify-center font-display font-bold text-lg shrink-0">
                      {selectedRideOrder.cliente_nombre.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-xs font-mono-tabular text-[#6A717E] dark:text-[#98A0AD]">
                          ~{kmLabel}
                        </span>
                        <span className="font-mono-tabular text-2xl font-extrabold">
                          {formatSoles(baseCentavos)}
                        </span>
                        <span className="text-xs font-semibold text-purple-600 dark:text-purple-400">
                          Precio justo
                        </span>
                      </div>
                      <p className="text-xs font-semibold">
                        {selectedRideOrder.cliente_nombre}{' '}
                        {selectedRideOrder.cliente_documento_numero && (
                          <span className="font-mono-tabular text-emerald-600 dark:text-emerald-400">
                            · {selectedRideOrder.cliente_documento_tipo || 'DNI'}:{' '}
                            {selectedRideOrder.cliente_documento_numero}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
                        Pasajero verificado · Sin facturación electrónica en taxi
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 text-sm">
                    <div className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-[#2563EB] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        A
                      </span>
                      <p className="font-medium leading-snug">
                        {selectedRideOrder.origen_texto || 'Ubicación GPS del pasajero'}
                      </p>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-md bg-[#16A34A] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        B
                      </span>
                      <p className="text-[#555B66] dark:text-[#A3A9B5] leading-snug">
                        {selectedRideOrder.destino_texto || 'Destino en Cusco'}
                      </p>
                    </div>
                    <div className="pt-1">
                      <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[#B6F02B] text-[#0B0E14] text-xs font-bold">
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
                    className="w-full min-h-[50px] rounded-2xl bg-[#B6F02B] hover:bg-[#a6e01f] text-[#0B0E14] text-base font-extrabold shadow-md"
                  >
                    Aceptar por {formatSoles(baseCentavos)}
                  </button>

                  <div className="space-y-2 pt-1">
                    <p className="text-center text-xs font-semibold text-[#6A717E] dark:text-[#98A0AD]">
                      Ofrece tu tarifa
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSendCounterOffer(selectedRideOrder.id, offer10)}
                        className="min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 bg-[#F8F7F4] dark:bg-[#0B0E14] font-mono-tabular text-sm font-bold hover:border-[#B6F02B]"
                      >
                        {formatSoles(offer10)}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSendCounterOffer(selectedRideOrder.id, offer20)}
                        className="min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 bg-[#F8F7F4] dark:bg-[#0B0E14] font-mono-tabular text-sm font-bold hover:border-[#B6F02B]"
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
                        className="min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 bg-[#F8F7F4] dark:bg-[#0B0E14] flex items-center justify-center hover:border-[#B6F02B]"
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
                          className="flex-1 min-h-[42px] px-3 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] font-mono-tabular text-sm"
                        />
                        <button
                          type="submit"
                          className="min-h-[42px] px-4 rounded-xl bg-[#14213D] dark:bg-[#D4AF37] text-white dark:text-[#0B0E14] text-xs font-bold whitespace-nowrap"
                        >
                          Enviar oferta
                        </button>
                      </form>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedRideOrder(null)}
                    className="w-full min-h-[46px] rounded-2xl bg-[#EFECE6] dark:bg-[#0B0E14] text-sm font-bold"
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
            className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
          >
            <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#121620] border border-black/15 dark:border-white/15 chuspa-google-border overflow-hidden shadow-2xl max-h-[94vh] flex flex-col">
              <div className="px-5 py-3.5 flex items-center justify-between border-b border-black/10 dark:border-white/10">
                <div>
                  <p className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#9A7B2C] dark:text-[#E5C158]">
                    {selectedBizOrder.codigo} · {selectedBizOrder.metodo_pago}
                  </p>
                  <h3 className="font-display text-xl font-semibold">Pedido entrante del cliente</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBizOrder(null)}
                  aria-label="Cerrar pedido entrante"
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-black/10 dark:border-white/10 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto flex-1">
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
                      <h4 className="font-display text-2xl font-semibold">{selectedBizOrder.item_nombre}</h4>
                      <p className="text-xs text-[#6A717E] dark:text-[#98A0AD] mt-1">
                        {selectedBizOrder.transcripcion}
                      </p>
                    </div>
                    <p className="font-mono-tabular text-2xl font-extrabold shrink-0 text-[#1FA855]">
                      {formatSoles(selectedBizOrder.monto_centavos)}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F7F4] dark:bg-[#0B0E14] p-4 space-y-1.5 text-xs">
                    <p className="font-semibold">
                      Titular: {selectedBizOrder.cliente_nombre}
                    </p>
                    {selectedBizOrder.cliente_documento_numero && (
                      <p className="font-mono-tabular text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1.5">
                        <BadgeCheck className="w-4 h-4 shrink-0" />
                        <span>
                          {selectedBizOrder.cliente_documento_tipo || 'DNI'}: {selectedBizOrder.cliente_documento_numero}
                          {selectedBizOrder.cliente_documento_verificado ? ' · Verificado RENIEC/SUNAT' : ''}
                        </span>
                      </p>
                    )}
                    {selectedBizOrder.cliente_direccion_fiscal && (
                      <p className="text-[#555B66] dark:text-[#A3A9B5]">
                        Dirección fiscal: {selectedBizOrder.cliente_direccion_fiscal}
                      </p>
                    )}
                    <p className="text-[#9A7B2C] dark:text-[#E5C158] font-medium">
                      Comprobante al finalizar: {comprobanteLabel}
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedBizOrder.id;
                        setSelectedBizOrder(null);
                        void handleReject(id);
                      }}
                      className="flex-1 min-h-[48px] rounded-2xl border border-[#C81E5B]/45 text-[#C81E5B] text-sm font-bold flex items-center justify-center gap-1.5"
                    >
                      <X className="w-4 h-4" />
                      <span>Rechazar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedBizOrder.id;
                        setSelectedBizOrder(null);
                        void handleAccept(id);
                      }}
                      className="flex-1 min-h-[48px] rounded-2xl bg-[#1FA855] text-white text-sm font-bold flex items-center justify-center gap-1.5 shadow-md"
                    >
                      <Check className="w-4 h-4" />
                      <span>Aceptar Pedido</span>
                    </button>
                  </div>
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
          className="fixed inset-0 z-[130] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#121620] border border-[#84CC16]/50 chuspa-google-border p-6 space-y-5 shadow-2xl text-center">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-[#B6F02B] to-[#16A34A] text-[#0B0E14] flex items-center justify-center shadow-lg">
              <Flag className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-mono-tabular uppercase tracking-[0.18em] text-emerald-600 dark:text-[#B6F02B] font-bold">
                Ruta completada · {arrivalModalOrder.codigo}
              </p>
              <h3 className="font-display text-2xl sm:text-3xl font-bold">
                ¡Usted ha llegado a su destino!
              </h3>
              <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
                Destino B: <span className="font-semibold text-[#14171F] dark:text-white">{arrivalModalOrder.destino_texto || 'Destino en Cusco'}</span>
              </p>
            </div>

            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F7F4] dark:bg-[#0B0E14] p-4 flex items-center justify-between text-left">
              <div>
                <p className="text-[11px] text-[#6A717E] dark:text-[#98A0AD]">Pasajero</p>
                <p className="text-sm font-bold">{arrivalModalOrder.cliente_nombre}</p>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                  Pago: {arrivalModalOrder.metodo_pago}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-[#6A717E] dark:text-[#98A0AD]">Tarifa total</p>
                <p className="font-mono-tabular text-2xl font-extrabold text-emerald-600 dark:text-[#B6F02B]">
                  {formatSoles(arrivalModalOrder.monto_centavos)}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => void handleFinalizeTaxiTrip(arrivalModalOrder.id)}
                className="w-full min-h-[52px] rounded-2xl bg-[#B6F02B] hover:bg-[#a6e01f] text-[#0B0E14] text-base font-extrabold shadow-lg chuspa-google-btn flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>Finalizar Viaje</span>
              </button>
              <button
                type="button"
                onClick={() => setArrivalModalOrder(null)}
                className="w-full min-h-[40px] rounded-xl text-xs font-semibold text-[#6A717E] dark:text-[#98A0AD] hover:underline"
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
          className="sticky bottom-[60px] md:bottom-3 z-30 mx-auto max-w-2xl rounded-2xl border border-purple-200/80 dark:border-purple-800/60 bg-white/95 dark:bg-[#0E0B1A]/95 backdrop-blur-xl shadow-2xl px-2 py-1.5 grid grid-cols-3 items-end gap-1"
        >
          {/* Botón Izquierdo: Solicitudes */}
          <button
            type="button"
            onClick={() => setTab('NUEVOS')}
            className={`relative min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-all ${
              tab === 'NUEVOS'
                ? 'bg-purple-50 dark:bg-purple-900/40 text-[#5B21B6] dark:text-purple-200'
                : 'text-[#64748B] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <div className="relative">
              <ClipboardList className="w-5 h-5" />
              {nuevos.length + enCurso.length > 0 && (
                <span
                  className={`absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full text-[9px] font-extrabold flex items-center justify-center ${
                    canNotifyNextRide && nuevos.length > 0
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-[#6D28D9] text-white'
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
              className={`-mt-4 w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg border-2 transition-transform group-active:scale-95 ${
                tab === 'EN_CURSO'
                  ? 'bg-gradient-to-br from-[#6D28D9] to-[#4C1D95] text-white border-white shadow-purple-500/40 scale-105'
                  : 'bg-white dark:bg-[#1E1635] text-[#6D28D9] dark:text-purple-200 border-purple-200 dark:border-purple-700'
              }`}
            >
              <Compass className="w-5 h-5" />
            </span>
            <span
              className={`mt-1 text-[11px] font-extrabold truncate max-w-full px-1 ${
                tab === 'EN_CURSO'
                  ? 'text-[#5B21B6] dark:text-purple-200'
                  : 'text-[#475569] dark:text-slate-300'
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
                ? 'bg-purple-50 dark:bg-purple-900/40 text-[#5B21B6] dark:text-purple-200'
                : 'text-[#64748B] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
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
