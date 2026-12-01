import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BadgeCheck,
  CarFront,
  Compass,
  Hotel,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  Mic,
  MicOff,
  Pill,
  Search,
  ShieldAlert,
  ShoppingBasket,
  Siren,
  Sparkles,
  Sprout,
  Store,
  Ticket,
  Utensils,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import {
  detectConciergeIntent,
  parseMarketQuery,
  resolveCuscoDestination,
  type RequestedMarketItem,
} from '../lib/cuscoMarkets.ts';
import { apiFetch, speakSpanish, stopSpeaking, subscribeSpeechCadence } from '../lib/api.ts';
import { subscribeAvatarSpeech } from '../lib/heygenAvatar.ts';
import { isSafePhotoUrl } from '../lib/imageUpload.ts';
import { emitCenterNotification } from '../lib/notifications.ts';
import {
  formatPeruLookupError,
  isValidForeignDoc,
  type PeruDocumentLookupResult,
} from '../lib/peruDocs.ts';
import {
  formatSoles,
  OFICIO_TARIFA_LABELS,
  RUBRO_LABELS,
  type ConciergeOpcion,
  type DirectorioNegocio,
  type MetodoPago,
  type OficioNormalizado,
  type PedidoPublico,
  type Rubro,
  type ServicioCatalogo,
  type SharedCustomerDoc,
} from '../types.ts';
import { CuscoGeoMap, type GeoMapPin } from './CuscoGeoMap.tsx';
import {
  EmergencyDispatchCenter,
  SosActiveModalCard,
} from './DispatchAndRouteModules.tsx';
import { MarketComparatorFlow } from './MarketComparatorFlow.tsx';
import {
  BodegaMinimarketModule,
  CampoDirectoModule,
  OficiosModule,
} from './MarketplaceModules.tsx';
import {
  createMercadoPagoYapeToken,
  isValidApprovalCode,
  isValidPeruYapePhone,
  VITE_MP_PUBLIC_KEY,
} from '../lib/mercadopago.ts';
import { ClockTextRollerBox, type RollerTargetTab } from './ClockTextRollerBox.tsx';
import { IncaSolarDiscButton } from './RealisticHumanoidWidget.tsx';
import { RevolutSwitcherBar, type SwitcherCardItem } from './RevolutMerchantSwitcher.tsx';
import { DynamicRubroFields, PerforatedTicketSummary } from './DynamicRubroFields.tsx';
import { TaxiInDriveFlow } from './TaxiInDriveFlow.tsx';
import {
  YapePlinTransferCheckoutBox,
  type NegocioPagoInfo,
} from './YapePlinTransferCheckoutBox.tsx';

interface ClientPortalProps {
  customerDoc?: SharedCustomerDoc | null;
  onCustomerDocVerified?: (doc: SharedCustomerDoc) => void;
  onRequestIdentityGate?: () => void;
  onOrderCreated: (pedido: PedidoPublico, pin: string) => void;
  openAssistantSignal: number;
  openSosSignal?: number;
  initialCoords?: { lat: number; lng: number; gpsVerificado?: boolean } | null;
  externalPromptSignal?: { seq: number; query: string; categoria?: Rubro } | null;
  openBusinessCatalogSignal?: { seq: number; negocioId: number } | null;
  onOpenBusinessChat?: (
    negocioId: number,
    negocioName: string,
    product?: { titulo: string; precioCentavos: number; fotoUrl?: string | null }
  ) => void;
}

type ClientTab =
  | 'CONCIERGE'
  | 'DIVISAS'
  | 'BUTACAS'
  | 'BODEGA'
  | 'OFICIOS'
  | 'CAMPO'
  | 'DESPACHO';

type ConciergeMode = 'SPHERE_IDLE' | 'TAXI_INDRIVE' | 'MARKET_MAP' | 'CATALOG';

interface DivisaRate {
  id: number;
  negocio_id: number;
  negocio_nombre: string;
  zona: string;
  moneda_origen: string;
  moneda_destino: string;
  tasa_compra: number;
  tasa_venta: number;
}

interface SeatRoute {
  id: number;
  negocio_id: number;
  negocio_nombre: string;
  codigo_ruta: string;
  ruta: string;
  unidad: string;
  salida_at: string;
  precio_centavos: number;
  total_asientos: number;
  asientos_ocupados: number[];
}

export const ClientPortal: React.FC<ClientPortalProps> = ({
  customerDoc = null,
  onCustomerDocVerified,
  onRequestIdentityGate,
  onOrderCreated,
  openAssistantSignal,
  openSosSignal = 0,
  initialCoords = null,
  externalPromptSignal = null,
  openBusinessCatalogSignal = null,
  onOpenBusinessChat,
}) => {
  const [subTab, setSubTab] = useState<ClientTab>(() => {
    try {
      const saved = window.sessionStorage.getItem('lachuspa_client_subtab_v1');
      if (
        saved === 'CONCIERGE' ||
        saved === 'DIVISAS' ||
        saved === 'BUTACAS' ||
        saved === 'BODEGA' ||
        saved === 'OFICIOS' ||
        saved === 'CAMPO' ||
        saved === 'DESPACHO'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'CONCIERGE';
  });
  const [conciergeMode, setConciergeMode] = useState<ConciergeMode>('SPHERE_IDLE');
  const [sphereExpanded, setSphereExpanded] = useState(false);

  useEffect(() => {
    try {
      window.sessionStorage.setItem('lachuspa_client_subtab_v1', subTab);
    } catch {
      // ignore storage errors
    }
  }, [subTab]);

  const [query, setQuery] = useState('');
  const [selectedRubro, setSelectedRubro] = useState<Rubro | null>(null);
  const [destino, setDestino] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: initialCoords?.lat ?? -13.5167,
    lng: initialCoords?.lng ?? -71.9788,
  });
  const [gpsStatus, setGpsStatus] = useState<'default' | 'live' | 'denied'>(
    initialCoords?.gpsVerificado ? 'live' : 'default'
  );
  const [loading, setLoading] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [avatarSpeaking, setAvatarSpeaking] = useState(false);
  const [avatarMouthLevel, setAvatarMouthLevel] = useState(0);
  const [lastTranscript, setLastTranscript] = useState<string | null>(null);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [lastResponseMs, setLastResponseMs] = useState<number | null>(null);
  const [replyText, setReplyText] = useState<string>(
    'Presiona el Disco Solar Inca y dime qué necesitas en Cusco: taxi, farmacia, restaurante, tour o market.'
  );
  const [activeCategory, setActiveCategory] = useState<Rubro>('TRANSPORTE');
  const [taxiOpciones, setTaxiOpciones] = useState<ConciergeOpcion[]>([]);
  const [opciones, setOpciones] = useState<ConciergeOpcion[]>([]);
  const [rubroSolicitado, setRubroSolicitado] = useState<string>('');
  const [oficioNormalizado, setOficioNormalizado] = useState<OficioNormalizado | null>(null);
  const [registrosRubroNoEspecificado, setRegistrosRubroNoEspecificado] = useState<ConciergeOpcion[]>([]);
  const [alternativasOtrosRubros, setAlternativasOtrosRubros] = useState<ConciergeOpcion[]>([]);
  const [modoResultado, setModoResultado] = useState<'NEGOCIOS' | 'PRODUCTOS'>('NEGOCIOS');
  const [directorio, setDirectorio] = useState<DirectorioNegocio[]>([]);
  const [allServicios, setAllServicios] = useState<ServicioCatalogo[]>([]);
  const [selectedBusinessDrawer, setSelectedBusinessDrawer] = useState<ConciergeOpcion | null>(null);
  const [selectedCatalogKey, setSelectedCatalogKey] = useState<string | null>(null);
  const [showCatalogPriceTable, setShowCatalogPriceTable] = useState(false);
  const [requestedMarketItems, setRequestedMarketItems] = useState<RequestedMarketItem[]>(() =>
    parseMarketQuery('leche, atún y arroz')
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Hoja de confirmación para servicios generales
  const [selectedOption, setSelectedOption] = useState<ConciergeOpcion | null>(null);
  const [clienteNombre, setClienteNombre] = useState(customerDoc?.nombre || '');
  const [clienteTelefono, setClienteTelefono] = useState(customerDoc?.whatsapp || '');
  const [showEditCustomerData, setShowEditCustomerData] = useState(false);
  const [docTipo, setDocTipo] = useState<'DNI' | 'RUC' | 'EXTRANJERO'>(customerDoc?.tipo || 'DNI');
  const [docNumero, setDocNumero] = useState(customerDoc?.numero || '');
  const [clienteDireccionFiscal, setClienteDireccionFiscal] = useState(
    customerDoc?.direccionFiscal || ''
  );
  const [docVerificado, setDocVerificado] = useState<PeruDocumentLookupResult | null>(
    customerDoc?.verificado
      ? {
          valid: true,
          validado: true,
          tipo: customerDoc.tipo,
          numero: customerDoc.numero,
          nombre_completo: customerDoc.nombre,
          direccion: customerDoc.direccionFiscal,
          source:
            customerDoc.tipo === 'RUC'
              ? 'SUNAT'
              : customerDoc.tipo === 'EXTRANJERO'
              ? 'MIGRACIONES_EXTRANJERO'
              : 'RENIEC',
          fuente: customerDoc.fuente || customerDoc.tipo,
        }
      : null
  );
  const [docLookupLoading, setDocLookupLoading] = useState(false);
  const [docLookupError, setDocLookupError] = useState<string | null>(null);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('Yape');
  const [pagoTelefono, setPagoTelefono] = useState('');
  const [pagoCodigoAprobacion, setPagoCodigoAprobacion] = useState('');
  const [payerTappId, setPayerTappId] = useState('');
  const [transferConfirmed, setTransferConfirmed] = useState(false);
  const [selectedPagoConfig, setSelectedPagoConfig] = useState<NegocioPagoInfo | null>(null);
  const [pendingPaymentOrder, setPendingPaymentOrder] = useState<{
    pedido: PedidoPublico;
    cliente_pin: string;
  } | null>(null);
  const [promotorCodigo, setPromotorCodigo] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Divisas state
  const [divisas, setDivisas] = useState<DivisaRate[]>([]);
  const [divisaOp, setDivisaOp] = useState<'COMPRA' | 'VENTA'>('COMPRA');
  const [divisaMonto, setDivisaMonto] = useState('200');
  const [divisaLockCode, setDivisaLockCode] = useState<{
    codigo_retiro: string;
    monto_destino_pen: number;
    moneda: string;
  } | null>(null);

  // Butacas state
  const [rutasButacas, setRutasButacas] = useState<SeatRoute[]>([]);
  const [selectedSeatRoute, setSelectedSeatRoute] = useState<SeatRoute | null>(null);
  const [selectedSeatNum, setSelectedSeatNum] = useState<number | null>(null);
  const [tourPackage, setTourPackage] = useState<'DIRECTO' | 'AGENCY'>('DIRECTO');
  const [vinicuncaOcupados, setVinicuncaOcupados] = useState<number[]>([1, 2, 5, 6, 9, 12]);
  const [seatSuccess, setSeatSuccess] = useState<{
    codigo_ruta: string;
    asiento_numero: number;
    cliente_pin: string;
    nota?: string;
  } | null>(null);

  // SOS modal
  const [sosOpen, setSosOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const docAlertCooldownRef = useRef<number>(0);

  const isDocValid = Boolean(docVerificado && (docVerificado.valid || docVerificado.validado));

  const sharedCustomerDoc = useMemo<SharedCustomerDoc | null>(() => {
    if (!isDocValid || !docVerificado) return null;
    return {
      tipo: docVerificado.tipo,
      numero: docVerificado.numero,
      nombre: docVerificado.nombre_completo || clienteNombre,
      direccionFiscal: clienteDireccionFiscal || docVerificado.direccion || '',
      whatsapp: clienteTelefono.trim() || customerDoc?.whatsapp,
      paisCodigo: customerDoc?.paisCodigo,
      paisNombre: customerDoc?.paisNombre,
      lat: coords.lat,
      lng: coords.lng,
      gpsVerificado: gpsStatus === 'live',
      verificado: true,
      fuente: docVerificado.fuente || docVerificado.source,
    };
  }, [
    isDocValid,
    docVerificado,
    clienteNombre,
    clienteDireccionFiscal,
    clienteTelefono,
    customerDoc?.whatsapp,
    customerDoc?.paisCodigo,
    customerDoc?.paisNombre,
    coords.lat,
    coords.lng,
    gpsStatus,
  ]);

  useEffect(() => {
    if (initialCoords?.gpsVerificado && typeof initialCoords.lat === 'number' && typeof initialCoords.lng === 'number') {
      setCoords({ lat: initialCoords.lat, lng: initialCoords.lng });
      setGpsStatus('live');
    }
  }, [initialCoords?.gpsVerificado, initialCoords?.lat, initialCoords?.lng]);

  useEffect(() => {
    if (customerDoc?.verificado) {
      setDocTipo(customerDoc.tipo);
      setDocNumero(customerDoc.numero);
      if (customerDoc.nombre) setClienteNombre(customerDoc.nombre);
      if (customerDoc.whatsapp) setClienteTelefono(customerDoc.whatsapp);
      if (customerDoc.direccionFiscal) setClienteDireccionFiscal(customerDoc.direccionFiscal);
      if (customerDoc.gpsVerificado && typeof customerDoc.lat === 'number' && typeof customerDoc.lng === 'number') {
        setCoords({ lat: customerDoc.lat, lng: customerDoc.lng });
        setGpsStatus('live');
      }
      setDocLookupError(null);
      setDocVerificado({
        valid: true,
        validado: true,
        tipo: customerDoc.tipo,
        numero: customerDoc.numero,
        nombre_completo: customerDoc.nombre,
        direccion: customerDoc.direccionFiscal,
        source:
          customerDoc.tipo === 'RUC'
            ? 'SUNAT'
            : customerDoc.tipo === 'EXTRANJERO'
            ? 'MIGRACIONES_EXTRANJERO'
            : 'RENIEC',
        fuente: customerDoc.fuente || customerDoc.tipo,
      });
    }
  }, [
    customerDoc?.verificado,
    customerDoc?.tipo,
    customerDoc?.numero,
    customerDoc?.nombre,
    customerDoc?.whatsapp,
    customerDoc?.gpsVerificado,
  ]);

  useEffect(() => {
    setPendingPaymentOrder(null);
    setPagoCodigoAprobacion('');
    setTransferConfirmed(false);
    const digits = clienteTelefono.replace(/\D/g, '');
    const localNine = digits.length >= 9 ? digits.slice(-9) : '';
    const validPhone = /^9\d{8}$/.test(localNine) ? localNine : '';
    setPagoTelefono(validPhone);
    setPayerTappId((prev) => prev.trim() || validPhone);
    if (!selectedOption) {
      setSelectedPagoConfig(null);
      return;
    }
    const fromDir = directorio.find((n) => n.id === selectedOption.negocio_id);
    if (fromDir) {
      setSelectedPagoConfig({
        mp_public_key: fromDir.mp_public_key,
        mp_yape_configurado: fromDir.mp_yape_configurado,
        yape_numero: fromDir.yape_numero || '',
        plin_numero: fromDir.plin_numero || '',
        banco_nombre: fromDir.banco_nombre,
        banco_titular: fromDir.banco_titular,
        banco_cuenta: fromDir.banco_cuenta,
        banco_cci: fromDir.banco_cci,
        tapp_id: fromDir.tapp_id,
        tapp_tipo_id: fromDir.tapp_tipo_id,
        tapp_verificado_bcrp: fromDir.tapp_verificado_bcrp,
        tapp_proveedor_acceso: fromDir.tapp_proveedor_acceso,
        tapp_configurado: fromDir.tapp_configurado,
      });
    }
    if (selectedOption.negocio_id > 0 && String(selectedOption.categoria) !== 'EMERGENCIA') {
      apiFetch<NegocioPagoInfo>(`/api/public/negocios/${selectedOption.negocio_id}/pago-config`)
        .then((cfg) => setSelectedPagoConfig(cfg))
        .catch(() => {});
    }
  }, [selectedOption?.negocio_id, selectedOption?.servicio_id, selectedOption?.unidad_id]);

  function handleSharedDocSynced(synced: SharedCustomerDoc) {
    setDocTipo(synced.tipo);
    setDocNumero(synced.numero);
    if (synced.nombre) setClienteNombre(synced.nombre);
    if (synced.whatsapp) setClienteTelefono(synced.whatsapp);
    if (synced.direccionFiscal) setClienteDireccionFiscal(synced.direccionFiscal);
    setDocLookupError(null);
    setDocVerificado({
      valid: synced.verificado,
      validado: synced.verificado,
      tipo: synced.tipo,
      numero: synced.numero,
      nombre_completo: synced.nombre,
      direccion: synced.direccionFiscal,
      source:
        synced.tipo === 'RUC'
          ? 'SUNAT'
          : synced.tipo === 'EXTRANJERO'
          ? 'MIGRACIONES_EXTRANJERO'
          : 'RENIEC',
      fuente: synced.fuente || synced.tipo,
    });
    onCustomerDocVerified?.(synced);
  }

  function notifyDocumentAlertIfNeeded(tipoPedidoLabel: string, allowSpeak = true) {
    if (isDocValid) return;
    const now = Date.now();
    if (now - docAlertCooldownRef.current < 450) return;
    docAlertCooldownRef.current = now;
    emitCenterNotification({
      id: `alerta-dni-ruc-${now}`,
      badge: 'IDENTIDAD OBLIGATORIA',
      title: 'Valida tu DNI, RUC o Documento Extranjero',
      subtitle: `${tipoPedidoLabel} · Identidad del titular requerida`,
      detail:
        'Para emitir pedidos a tu nombre debes validar tu DNI (RENIEC), RUC (SUNAT) o Pasaporte/Carné de Extranjería.',
      tone: 'warning',
      meta: 'RENIEC · SUNAT',
      speakText:
        allowSpeak && speakReplies
          ? 'Valida tu documento de identidad para registrar pedidos a tu nombre.'
          : undefined,
    });
    onRequestIdentityGate?.();
  }

  // Precarga silenciosa de unidades reales de taxi y coordenadas de directorio en Cusco
  useEffect(() => {
    apiFetch<{ opciones?: ConciergeOpcion[] }>('/api/public/asistente', {
      method: 'POST',
      body: {
        query: 'taxi disponible desde mi ubicación',
        categoria: 'TRANSPORTE',
        lat: coords.lat,
        lng: coords.lng,
      },
    })
      .then((res) =>
        setTaxiOpciones(
          Array.isArray(res?.opciones)
            ? res.opciones.filter((o) => o.tipo === 'TAXI' && o.categoria === 'TRANSPORTE')
            : []
        )
      )
      .catch(() => {});

    apiFetch<{ negocios?: DirectorioNegocio[]; servicios?: ServicioCatalogo[] }>('/api/public/directorio')
      .then((res) => {
        if (Array.isArray(res?.negocios)) {
          setDirectorio(res.negocios);
        }
        if (Array.isArray(res?.servicios)) {
          setAllServicios(res.servicios);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const unsub1 = subscribeSpeechCadence((ev) => {
      setAvatarSpeaking(ev.speaking);
      setAvatarMouthLevel(ev.level);
    });
    const unsub2 = subscribeAvatarSpeech((ev) => {
      setAvatarSpeaking(ev.speaking);
      setAvatarMouthLevel(ev.level);
    });
    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  useEffect(() => {
    if (externalPromptSignal && externalPromptSignal.seq > 0 && externalPromptSignal.query.trim()) {
      setLastTranscript(externalPromptSignal.query);
      setQuery(externalPromptSignal.query);
      setSphereExpanded(true);
      void handleSearch(externalPromptSignal.query, externalPromptSignal.categoria, true);
      if (!isDocValid) {
        notifyDocumentAlertIfNeeded('Solicitud al Agente', false);
      }
    }
  }, [externalPromptSignal?.seq]);

  useEffect(() => {
    if (!openBusinessCatalogSignal || openBusinessCatalogSignal.seq <= 0) return;
    const targetId = openBusinessCatalogSignal.negocioId;
    let cancelled = false;
    (async () => {
      let dirList = directorio;
      let srvList = allServicios;
      if (!dirList.some((b) => b.id === targetId)) {
        try {
          const res = await apiFetch<{
            negocios?: DirectorioNegocio[];
            servicios?: ServicioCatalogo[];
          }>('/api/public/directorio');
          if (cancelled) return;
          if (Array.isArray(res?.negocios)) {
            dirList = res.negocios;
            setDirectorio(dirList);
          }
          if (Array.isArray(res?.servicios)) {
            srvList = res.servicios;
            setAllServicios(srvList);
          }
        } catch {
          // Non-blocking fallback
        }
      }
      if (cancelled) return;
      const biz = dirList.find((b) => b.id === targetId);
      if (!biz) return;
      const bizSvcs = srvList.filter(
        (s) => s.negocio_id === biz.id && (s.disponible ?? 1) === 1
      );
      const minPrice = bizSvcs.reduce(
        (min, s) => (min === 0 || s.precio_centavos < min ? s.precio_centavos : min),
        0
      );
      const drawerOption: ConciergeOpcion = {
        tipo: 'CATALOGO',
        es_negocio: true,
        total_productos: bizSvcs.length,
        negocio_id: biz.id,
        negocio_nombre: biz.nombre,
        categoria: biz.rubro,
        titulo: biz.nombre,
        descripcion: biz.descripcion || `${RUBRO_LABELS[biz.rubro]} en ${biz.zona}`,
        zona: biz.zona,
        lat: biz.lat,
        lng: biz.lng,
        abierto_ahora: biz.en_linea === 1,
        horario: 'Horario verificado',
        calificacion: biz.calificacion || 4.8,
        eta_min: 15,
        precio_centavos: minPrice,
        mejor_precio: true,
        disponible: biz.en_linea === 1,
        oficio_especifico: biz.oficio_especifico,
        oficio_id: biz.oficio_id || undefined,
      };
      setSubTab('CONCIERGE');
      setConciergeMode('CATALOG');
      setActiveCategory(biz.rubro);
      setModoResultado('NEGOCIOS');
      setRubroSolicitado(biz.oficio_especifico || RUBRO_LABELS[biz.rubro]);
      setOpciones((prev) =>
        prev.some((o) => o.negocio_id === biz.id) ? prev : [drawerOption, ...prev]
      );
      setSelectedBusinessDrawer(drawerOption);
    })();
    return () => {
      cancelled = true;
    };
  }, [openBusinessCatalogSignal?.seq]);

  useEffect(() => {
    if (openAssistantSignal > 0) {
      setSubTab('CONCIERGE');
      setSphereExpanded(true);
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [openAssistantSignal]);

  useEffect(() => {
    if (openSosSignal > 0) {
      setSubTab('CONCIERGE');
      setSosOpen(true);
    }
  }, [openSosSignal]);

  useEffect(() => {
    if (subTab === 'DIVISAS') {
      apiFetch<{ tasas?: DivisaRate[] }>('/api/public/divisas')
        .then((res) => setDivisas(Array.isArray(res?.tasas) ? res.tasas : []))
        .catch(() => {});
    } else if (subTab === 'BUTACAS') {
      apiFetch<{ rutas?: SeatRoute[] }>('/api/public/butacas')
        .then((res) => {
          const rutas = Array.isArray(res?.rutas) ? res.rutas : [];
          setRutasButacas(rutas);
          if (rutas.length > 0) setSelectedSeatRoute(rutas[0]);
        })
        .catch(() => {});
    }
  }, [subTab]);

  function requestGps() {
    if (!navigator.geolocation) {
      setGpsStatus('denied');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus('live');
      },
      () => setGpsStatus('denied'),
      { timeout: 6000 }
    );
  }

  async function handleSearch(customQuery?: string, forcedCat?: Rubro, silent = false) {
    const t0 = performance.now();
    const q = (customQuery ?? query).trim();
    setSubTab('CONCIERGE');
    setErrorMsg(null);

    if (!silent && speakReplies && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.resume();
      } catch {
        // ignore
      }
    }

    // 1. Detectar intención estricta: Taxi, Market, Divisas o Categoría de Negocio
    const parsedIntent = detectConciergeIntent(q);
    const effectiveMode = forcedCat
      ? forcedCat === 'TRANSPORTE'
        ? 'TAXI'
        : forcedCat === 'CASA_CAMBIO'
          ? 'DIVISAS'
          : 'CATALOG'
      : parsedIntent.mode;
    const effectiveRubro: Rubro = forcedCat ?? selectedRubro ?? parsedIntent.rubro;

    if (effectiveMode === 'DIVISAS' || effectiveRubro === 'CASA_CAMBIO') {
      setSubTab('DIVISAS');
      const ms = Math.max(1, Math.round(performance.now() - t0));
      setLastResponseMs(ms);
      const msg = 'Mostrando casas de cambio verificadas en Cusco para cotizar y bloquear tu tasa.';
      setReplyText(msg);
      if (!silent) {
        emitCenterNotification({
          id: `concierge-divisas-${Date.now()}`,
          title: 'Cotizador de Divisas en Cusco',
          subtitle: 'Casas de cambio verificadas listas',
          detail: msg,
          tone: 'ai',
          responseMs: ms,
          speakText: speakReplies && isDocValid ? msg : undefined,
        });
        notifyDocumentAlertIfNeeded('Cambio de Divisas');
      }
      return;
    }

    if (effectiveMode === 'MARKET' && !forcedCat) {
      const parsed = parseMarketQuery(q);
      setRequestedMarketItems(parsed);
      setConciergeMode('MARKET_MAP');
      const ms = Math.max(1, Math.round(performance.now() - t0));
      setLastResponseMs(ms);
      const itemsText = parsed.map((p) => p.label.split(' ')[0]).join(', ');
      const msg = `Mostrando markets abiertos en Cusco con ${itemsText} para comparar precios.`;
      setReplyText(msg);
      if (!silent) {
        emitCenterNotification({
          id: `concierge-market-${Date.now()}`,
          title: 'Comparador Facilito · Markets Abiertos',
          subtitle: `${parsed.length} productos comparados en mapa GPS`,
          detail: msg,
          tone: 'ai',
          responseMs: ms,
          speakText: speakReplies && isDocValid ? msg : undefined,
        });
        notifyDocumentAlertIfNeeded('Compra / Reserva en Market');
      }
      return;
    }

    // 2. Detectar intención Taxi InDrive / Geolocalización (SOLO taxis)
    if (effectiveMode === 'TAXI' || effectiveRubro === 'TRANSPORTE') {
      const nextDestino = parsedIntent.destino || '';
      setDestino(nextDestino);
      setConciergeMode('TAXI_INDRIVE');
      setActiveCategory('TRANSPORTE');
      if (parsedIntent.fromMyLocation || gpsStatus !== 'live') requestGps();

      setLoading(true);
      try {
        const res = await apiFetch<{
          categoria: Rubro;
          respuesta_voz: string;
          destino_sugerido?: string;
          opciones: ConciergeOpcion[];
        }>('/api/public/asistente', {
          method: 'POST',
          body: {
            query: q || 'taxi desde mi ubicación',
            categoria: 'TRANSPORTE',
            lat: coords.lat,
            lng: coords.lng,
            destino: nextDestino || undefined,
          },
        });
        const opts = Array.isArray(res?.opciones)
          ? res.opciones.filter((o) => o.tipo === 'TAXI' && o.categoria === 'TRANSPORTE')
          : [];
        setTaxiOpciones(opts);
        const resolvedDestText = nextDestino || res.destino_sugerido || '';
        if (resolvedDestText && resolvedDestText !== nextDestino) {
          setDestino(resolvedDestText);
        }
        const ms = Math.max(1, Math.round(performance.now() - t0));
        setLastResponseMs(ms);
        const bestTaxi = opts.find((o) => o.mejor_precio) || opts[0];
        const msg = bestTaxi
          ? `Solo taxis disponibles${resolvedDestText ? ` rumbo a ${resolvedDestText}` : ''}: ${bestTaxi.titulo} desde ${formatSoles(bestTaxi.precio_centavos)}. Revisa los pines en el mapa.`
          : 'Taxistas cercanos listos en el mapa. Elige o escribe tu destino en Cusco.';
        setReplyText(msg);
        if (!silent) {
          emitCenterNotification({
            id: `concierge-taxi-${Date.now()}`,
            title: resolvedDestText ? `Taxis hacia ${resolvedDestText}` : 'Taxis Disponibles en tu Ubicación',
            subtitle: bestTaxi
              ? `${bestTaxi.titulo} · ${formatSoles(bestTaxi.precio_centavos)}`
              : 'Taxistas geolocalizados en mapa',
            detail: msg,
            tone: 'ai',
            responseMs: ms,
            speakText: speakReplies && isDocValid ? msg : undefined,
          });
          notifyDocumentAlertIfNeeded('Servicio de Taxi');
        }
      } catch {
        const ms = Math.max(1, Math.round(performance.now() - t0));
        setLastResponseMs(ms);
        setReplyText('Mapa de taxistas listo en Cusco. Elige tu destino y confirma tu unidad.');
        if (!silent) {
          notifyDocumentAlertIfNeeded('Servicio de Taxi');
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    // 3. Otras categorías estrictas del concierge (Farmacia, Restaurante, Turismo, Hotel, Ferretería, Empleos u Oficios Universales)
    setOpciones([]);
    setRegistrosRubroNoEspecificado([]);
    setAlternativasOtrosRubros([]);
    setOficioNormalizado(null);
    setRubroSolicitado(parsedIntent.sectorLabel || RUBRO_LABELS[effectiveRubro]);
    setSelectedBusinessDrawer(null);
    setShowCatalogPriceTable(false);
    setSelectedCatalogKey(null);
    setActiveCategory(effectiveRubro);
    setConciergeMode('CATALOG');
    if (parsedIntent.fromMyLocation || gpsStatus !== 'live') requestGps();
    setLoading(true);
    try {
      const res = await apiFetch<{
        categoria: Rubro;
        rubro_solicitado?: string;
        sin_resultados_exactos?: boolean;
        modo_resultado?: 'NEGOCIOS' | 'PRODUCTOS';
        oficio_normalizado?: OficioNormalizado | null;
        respuesta_voz: string;
        destino_sugerido?: string;
        opciones: ConciergeOpcion[];
        registros_rubro_no_especificado?: ConciergeOpcion[];
        alternativas_otros_rubros?: ConciergeOpcion[];
      }>('/api/public/asistente', {
        method: 'POST',
        body: {
          query: q,
          categoria: forcedCat ?? selectedRubro ?? undefined,
          lat: coords.lat,
          lng: coords.lng,
          destino: parsedIntent.destino || undefined,
        },
      });
      const returnedCat = res.categoria || effectiveRubro;
      const returnedOficio = res.oficio_normalizado || null;
      const safeOpciones = (Array.isArray(res?.opciones) ? res.opciones : []).filter(
        (op) =>
          op.tipo !== 'TAXI' &&
          (op.categoria === returnedCat ||
            (returnedOficio && op.oficio_id === returnedOficio.oficio_id) ||
            op.sector_clave === 'OFICIO_ESPECIFICO') &&
          op.rubro_estado !== 'NO_ESPECIFICADO' &&
          op.rubro_estado !== 'OTRO_RUBRO'
      );
      const unspecifiedList = Array.isArray(res?.registros_rubro_no_especificado)
        ? res.registros_rubro_no_especificado
        : [];
      const otherRubrosList = Array.isArray(res?.alternativas_otros_rubros)
        ? res.alternativas_otros_rubros
        : [];
      const nextModo: 'NEGOCIOS' | 'PRODUCTOS' =
        res.modo_resultado === 'NEGOCIOS' ||
        (safeOpciones.length > 0 && safeOpciones.every((o) => o.es_negocio === true))
          ? 'NEGOCIOS'
          : 'PRODUCTOS';

      setOficioNormalizado(returnedOficio);
      setRubroSolicitado(
        res.rubro_solicitado ||
          returnedOficio?.nombre_oficial ||
          parsedIntent.sectorLabel ||
          RUBRO_LABELS[returnedCat]
      );
      setModoResultado(nextModo);
      setActiveCategory(returnedCat);
      setOpciones(safeOpciones);
      setRegistrosRubroNoEspecificado(unspecifiedList);
      setAlternativasOtrosRubros(otherRubrosList);
      if (safeOpciones.length > 0) {
        const first = safeOpciones[0];
        setSelectedCatalogKey(`${first.negocio_id}-${first.unidad_id || first.servicio_id || 0}`);
      } else {
        setSelectedCatalogKey(null);
      }
      const ms = Math.max(1, Math.round(performance.now() - t0));
      setLastResponseMs(ms);
      const top = safeOpciones[0];
      const richVoice =
        nextModo === 'NEGOCIOS' || !top
          ? res.respuesta_voz
          : `${res.respuesta_voz} Mejor opción: ${top.titulo} en ${top.negocio_nombre} por ${formatSoles(top.precio_centavos)}.`;
      setReplyText(richVoice);
      if (!silent) {
        emitCenterNotification({
          id: `concierge-cat-${Date.now()}`,
          title: `La Chuspa · ${RUBRO_LABELS[returnedCat]}`,
          subtitle:
            nextModo === 'NEGOCIOS'
              ? `${safeOpciones.length} establecimientos disponibles en Cusco`
              : top
              ? `${top.titulo} · ${formatSoles(top.precio_centavos)}`
              : `${safeOpciones.length} opciones encontradas`,
          detail: richVoice,
          tone: 'ai',
          responseMs: ms,
          speakText: speakReplies && isDocValid ? richVoice : undefined,
        });
        notifyDocumentAlertIfNeeded(RUBRO_LABELS[returnedCat]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo consultar el catálogo');
    } finally {
      setLoading(false);
    }
  }

  function handleSpherePress() {
    setSubTab('CONCIERGE');
    setSphereExpanded(true);
    handleVoiceCapture();
    setTimeout(() => inputRef.current?.focus(), 120);
  }

  function runVoiceCommand(phrase: string, rubro?: Rubro) {
    setLastTranscript(phrase);
    setQuery(phrase);
    setSphereExpanded(true);
    setSelectedRubro(rubro ?? null);
    void handleSearch(phrase, rubro);
  }

  function handleVoiceCapture(onFieldCaptured?: (text: string) => void) {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setReplyText(
        'Dictado nativo no disponible en este navegador; usa los comandos rápidos o escribe tu pedido abajo.'
      );
      if (speakReplies) {
        speakSpanish('Escribe o elige qué deseas pedir: taxi, restaurante, botica, tour o market.');
      }
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'es-PE';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setVoiceActive(true);
      setReplyText('Escuchando... dime si necesitas taxi, restaurante, botica, tour o market.');
      rec.onresult = (event: any) => {
        const transcript = (event.results?.[0]?.[0]?.transcript || '').trim();
        setVoiceActive(false);
        if (!transcript) return;
        if (onFieldCaptured) {
          onFieldCaptured(transcript);
          return;
        }
        setLastTranscript(transcript);
        setQuery(transcript);
        setSelectedRubro(null);
        void handleSearch(transcript);
      };
      rec.onerror = () => setVoiceActive(false);
      rec.onend = () => setVoiceActive(false);
      rec.start();
    } catch {
      setVoiceActive(false);
    }
  }

  async function handleVerifyCustomerDoc(
    overrideTipo?: 'DNI' | 'RUC' | 'EXTRANJERO',
    overrideNumero?: string
  ): Promise<PeruDocumentLookupResult | null> {
    const requestedTipo = overrideTipo || docTipo;
    const rawNum = (overrideNumero ?? docNumero).trim();
    const clean = requestedTipo === 'EXTRANJERO' ? rawNum.toUpperCase() : rawNum.replace(/\D/g, '');
    const tipoUse: 'DNI' | 'RUC' | 'EXTRANJERO' =
      requestedTipo === 'EXTRANJERO'
        ? 'EXTRANJERO'
        : overrideTipo || (clean.length === 11 ? 'RUC' : clean.length === 8 ? 'DNI' : docTipo);

    if (tipoUse !== docTipo) setDocTipo(tipoUse);
    setDocLookupError(null);
    if (!clean || (tipoUse === 'EXTRANJERO' && !isValidForeignDoc(clean))) {
      setDocLookupError('Ingresa DNI (8 dígitos), RUC (11 dígitos) o Pasaporte/CE válido.');
      return null;
    }
    setDocLookupLoading(true);
    try {
      const res = await apiFetch<PeruDocumentLookupResult>(
        `/api/public/consulta-documento?tipo=${tipoUse}&numero=${encodeURIComponent(clean)}${
          tipoUse === 'EXTRANJERO' && clienteNombre.trim()
            ? `&nombre=${encodeURIComponent(clienteNombre.trim())}`
            : ''
        }`
      );
      setDocVerificado(res);
      if (res.nombre_completo && (!clienteNombre.trim() || tipoUse !== 'EXTRANJERO')) {
        setClienteNombre(res.nombre_completo);
      }
      if (res.direccion) {
        setClienteDireccionFiscal(res.direccion);
      }
      onCustomerDocVerified?.({
        tipo: res.tipo,
        numero: res.numero,
        nombre: (tipoUse === 'EXTRANJERO' ? clienteNombre.trim() : '') || res.nombre_completo,
        direccionFiscal: res.direccion,
        verificado: true,
        fuente: res.fuente || res.source,
      });
      return res;
    } catch (err) {
      setDocVerificado(null);
      setDocLookupError(formatPeruLookupError(err));
      return null;
    } finally {
      setDocLookupLoading(false);
    }
  }

  async function handleConfirmOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOption) return;
    setSheetError(null);

    let activeDoc = isDocValid ? docVerificado : null;
    if (!activeDoc) {
      const clean =
        docTipo === 'EXTRANJERO' ? docNumero.trim().toUpperCase() : docNumero.replace(/\D/g, '');
      if (docTipo === 'EXTRANJERO' && isValidForeignDoc(clean)) {
        activeDoc = await handleVerifyCustomerDoc('EXTRANJERO', clean);
      } else if (clean.length === 8 || clean.length === 11) {
        activeDoc = await handleVerifyCustomerDoc(clean.length === 11 ? 'RUC' : 'DNI', clean);
      }
    }

    if (!activeDoc || !(activeDoc.valid || activeDoc.validado)) {
      setSheetError(
        'Valida tu DNI (8 dígitos), RUC (11 dígitos) o documento de extranjero para continuar.'
      );
      return;
    }

    const cleanPayPhone = pagoTelefono.replace(/\D/g, '').slice(0, 9);
    const cleanPayCode = pagoCodigoAprobacion.replace(/\D/g, '').slice(0, 6);
    const cleanPayerTappId = payerTappId.trim();
    if (metodoPago === 'Yape' || metodoPago === 'Plin') {
      if (!isValidPeruYapePhone(cleanPayPhone)) {
        setSheetError(`Ingresa tu celular ${metodoPago} de 9 dígitos (empezando en 9).`);
        return;
      }
      if (!isValidApprovalCode(cleanPayCode)) {
        setSheetError(`Ingresa el código de aprobación ${metodoPago} de 6 dígitos.`);
        return;
      }
    } else if (metodoPago === 'TAPP') {
      if (cleanPayerTappId.length < 3) {
        setSheetError(
          'Ingresa tu ID TAPP (@bcp, DNI, RUC o celular de 9 dígitos) para enviar la solicitud Request to Pay.'
        );
        return;
      }
      if (selectedOption.precio_centavos > 500000) {
        setSheetError('Las solicitudes Request to Pay de TAPP permiten hasta S/ 5,000.00 por operación.');
        return;
      }
    } else if (metodoPago === 'Tarjeta' && !transferConfirmed) {
      setSheetError('Confirma los datos de transferencia bancaria del comercio para aprobar la compra.');
      return;
    }

    const finalNombre = (clienteNombre || activeDoc.nombre_completo || '').trim();
    const finalDirFiscal = (clienteDireccionFiscal || activeDoc.direccion || '').trim();

    setSubmittingOrder(true);
    const t0 = performance.now();
    try {
      let orderResult = pendingPaymentOrder;
      const isTaxi = Boolean(selectedOption.tipo === 'TAXI' && selectedOption.unidad_id);

      if (!orderResult) {
        if (isTaxi && selectedOption.unidad_id) {
          const resolvedDest = resolveCuscoDestination(
            destino || 'Plaza de Armas Cusco',
            coords.lat,
            coords.lng
          );
          orderResult = await apiFetch<{ pedido: PedidoPublico; cliente_pin: string }>(
            '/api/public/taxi/pedir',
            {
              method: 'POST',
              body: {
                unidad_id: selectedOption.unidad_id,
                metodo_pago: metodoPago,
                pago_telefono: metodoPago === 'Yape' || metodoPago === 'Plin' ? cleanPayPhone : undefined,
                pago_codigo_aprobacion:
                  metodoPago === 'Yape' || metodoPago === 'Plin' ? cleanPayCode : undefined,
                cliente_nombre: finalNombre,
                cliente_telefono: clienteTelefono,
                cliente_documento_tipo: activeDoc.tipo,
                cliente_documento_numero: activeDoc.numero,
                cliente_documento_verificado: true,
                origen_texto: gpsStatus === 'live' ? 'Mi ubicación GPS' : 'Plaza de Armas, Cusco',
                destino_texto: destino || 'Aeropuerto Velasco Astete',
                origen_lat: coords.lat,
                origen_lng: coords.lng,
                destino_lat: resolvedDest.lat,
                destino_lng: resolvedDest.lng,
                promotor_codigo: promotorCodigo || undefined,
              },
            }
          );
        } else if (selectedOption.servicio_id) {
          orderResult = await apiFetch<{ pedido: PedidoPublico; cliente_pin: string }>(
            '/api/public/pedidos',
            {
              method: 'POST',
              body: {
                negocio_id: selectedOption.negocio_id,
                servicio_id: selectedOption.servicio_id,
                categoria: selectedOption.categoria,
                metodo_pago: metodoPago,
                pago_telefono: metodoPago === 'Yape' || metodoPago === 'Plin' ? cleanPayPhone : undefined,
                pago_codigo_aprobacion:
                  metodoPago === 'Yape' || metodoPago === 'Plin' ? cleanPayCode : undefined,
                cliente_nombre: finalNombre,
                cliente_telefono: clienteTelefono,
                cliente_documento_tipo: activeDoc.tipo,
                cliente_documento_numero: activeDoc.numero,
                cliente_documento_verificado: true,
                cliente_direccion_fiscal: finalDirFiscal || undefined,
                transcripcion: query || selectedOption.titulo,
                promotor_codigo: promotorCodigo || undefined,
              },
            }
          );
        }
      }

      if (!orderResult) return;
      setPendingPaymentOrder(orderResult);

      if (metodoPago === 'Yape' && selectedPagoConfig?.mp_yape_configurado) {
        const pubKey = (selectedPagoConfig.mp_public_key || VITE_MP_PUBLIC_KEY || '').trim();
        if (pubKey) {
          const yapeToken = await createMercadoPagoYapeToken(pubKey, cleanPayPhone, cleanPayCode);
          const payRes = await apiFetch<{
            paymentId?: string | number;
            status: string;
            statusDetail?: string;
            amount: number;
          }>('/api/payments/yape', {
            method: 'POST',
            body: {
              token: yapeToken,
              businessId: orderResult.pedido.negocio_id,
              orderId: orderResult.pedido.id,
            },
          });
          if (payRes.status !== 'approved') {
            setSheetError(
              `El cobro Yape en Mercado Pago devolvió "${payRes.status}"${
                payRes.statusDetail ? ` (${payRes.statusDetail})` : ''
              }. Ingresa un nuevo código de aprobación de 6 dígitos para reintentar.`
            );
            return;
          }
          orderResult = {
            ...orderResult,
            pedido: {
              ...orderResult.pedido,
              pago_gateway: 'MERCADOPAGO_YAPE',
              pago_referencia: payRes.paymentId ? String(payRes.paymentId) : cleanPayCode,
              pago_estado: 'approved',
            },
          };
        }
      }

      if (metodoPago === 'TAPP') {
        const tappRes = await apiFetch<{
          success?: boolean;
          transaction_id: string;
          pago_estado?: string;
          status?: string;
        }>('/api/tapp/request-to-pay', {
          method: 'POST',
          body: {
            businessId: orderResult.pedido.negocio_id,
            orderId: orderResult.pedido.codigo,
            customerTappId: cleanPayerTappId,
          },
        });
        orderResult = {
          ...orderResult,
          pedido: {
            ...orderResult.pedido,
            pago_gateway: 'TAPP_BCRP',
            pago_referencia: tappRes.transaction_id,
            pago_estado: tappRes.pago_estado || 'PENDIENTE_AUTORIZACION',
          },
        };
      }

      const ms = Math.max(1, Math.round(performance.now() - t0));
      setPendingPaymentOrder(null);
      setSelectedOption(null);

      const isPaidMethod =
        metodoPago === 'Yape' ||
        metodoPago === 'Plin' ||
        metodoPago === 'TAPP' ||
        metodoPago === 'Tarjeta';
      emitCenterNotification({
        id: `order-confirm-${orderResult.pedido.codigo}`,
        sender: selectedOption.negocio_nombre,
        title: isTaxi
          ? `Taxi Confirmado · ${orderResult.pedido.codigo}`
          : `Pedido Enviado · ${orderResult.pedido.codigo}`,
        subtitle: `${selectedOption.negocio_nombre} · PIN ${orderResult.cliente_pin}${
          orderResult.pedido.pago_referencia ? ` · Op. #${orderResult.pedido.pago_referencia}` : ''
        }`,
        detail: isTaxi
          ? `Conductor en ruta (${metodoPago}). Pasajero verificado: ${finalNombre} (${activeDoc.tipo} ${activeDoc.numero}).`
          : `${selectedOption.titulo} enviado al panel del negocio (${metodoPago} · ${
              activeDoc.tipo === 'RUC' ? 'Factura' : 'Boleta'
            }).`,
        tone: 'success',
        placement: 'top',
        sound: isPaidMethod ? 'payment' : 'whatsapp',
        responseMs: ms,
        speakText: speakReplies
          ? isTaxi
            ? `Taxi confirmado. Código ${orderResult.pedido.codigo}. Tu PIN es ${orderResult.cliente_pin.split('').join(' ')}.`
            : `Pedido confirmado en ${selectedOption.negocio_nombre}. Tu PIN de entrega es ${orderResult.cliente_pin.split('').join(' ')}.`
          : undefined,
      });
      onOrderCreated(orderResult.pedido, orderResult.cliente_pin);
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : 'Error al confirmar el pedido');
    } finally {
      setSubmittingOrder(false);
    }
  }

  async function handleLockRate(rate: DivisaRate) {
    if (!isDocValid || !docVerificado) {
      setErrorMsg(
        'Es obligatorio ingresar y validar tu DNI (8 dígitos) o RUC (11 dígitos) del titular antes de reservar una tasa de cambio.'
      );
      notifyDocumentAlertIfNeeded('Reserva de Divisas');
      return;
    }
    if (!clienteNombre.trim() || !clienteTelefono.trim()) {
      setErrorMsg('Ingresa tu nombre y WhatsApp en la calculadora para reservar la tasa.');
      return;
    }
    setErrorMsg(null);
    try {
      const res = await apiFetch<{
        codigo_retiro: string;
        monto_destino_pen: number;
        moneda: string;
      }>('/api/public/divisas/reservar', {
        method: 'POST',
        body: {
          negocio_id: rate.negocio_id,
          moneda: rate.moneda_origen,
          operacion: divisaOp,
          monto_origen: Number(divisaMonto) || 100,
          cliente_nombre: clienteNombre,
          cliente_telefono: clienteTelefono,
          cliente_documento_tipo: docVerificado.tipo,
          cliente_documento_numero: docVerificado.numero,
          cliente_documento_verificado: true,
        },
      });
      setDivisaLockCode(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo reservar la tasa');
    }
  }

  async function handleReserveSeat(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSeatRoute || !selectedSeatNum) return;
    if (!isDocValid || !docVerificado) {
      setErrorMsg(
        'Es obligatorio ingresar y validar el DNI (8 dígitos) o RUC (11 dígitos) del titular antes de reservar una butaca.'
      );
      notifyDocumentAlertIfNeeded('Reserva de Butaca');
      return;
    }
    setErrorMsg(null);
    if (selectedSeatRoute.id === 999) {
      const pin = String(Math.floor(1000 + Math.random() * 9000));
      setVinicuncaOcupados((prev) =>
        prev.includes(selectedSeatNum) ? prev : [...prev, selectedSeatNum]
      );
      setSeatSuccess({
        codigo_ruta: tourPackage === 'DIRECTO' ? 'VIN-CORDILLERA' : 'VIN-QESWACHAKA',
        asiento_numero: selectedSeatNum,
        cliente_pin: pin,
        nota:
          tourPackage === 'DIRECTO'
            ? 'Transportes Cordillera Andina (Solo Traslado S/ 45.00)'
            : "Q'eswachaka Perú Tours (Full Agency S/ 85.00)",
      });
      setSelectedSeatNum(null);
      return;
    }
    try {
      const res = await apiFetch<{
        codigo_ruta: string;
        asiento_numero: number;
        cliente_pin: string;
      }>('/api/public/butacas/reservar', {
        method: 'POST',
        body: {
          asiento_servicio_id: selectedSeatRoute.id,
          asiento_numero: selectedSeatNum,
          cliente_nombre: clienteNombre,
          cliente_telefono: clienteTelefono,
          cliente_documento_tipo: docVerificado.tipo,
          cliente_documento_numero: docVerificado.numero,
          cliente_documento_verificado: true,
        },
      });
      setSeatSuccess(res);
      setSelectedSeatNum(null);
      const updated = await apiFetch<{ rutas: SeatRoute[] }>('/api/public/butacas');
      setRutasButacas(updated.rutas);
      const match = updated.rutas.find((r) => r.id === selectedSeatRoute.id);
      if (match) setSelectedSeatRoute(match);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo reservar la butaca');
    }
  }

  const secondaryModules: Array<{
    label: string;
    rubro?: Rubro;
    tab?: ClientTab;
    icon: React.ReactNode;
    prompt?: string;
  }> = [
    { label: 'Gastronomía', rubro: 'RESTAURANTE', icon: <Utensils className="w-4 h-4" />, prompt: 'Quiero un restaurante abierto' },
    { label: 'Botica 24h', rubro: 'FARMACIA', icon: <Pill className="w-4 h-4" />, prompt: 'Quiero una farmacia abierta' },
    { label: 'Tours Privados', rubro: 'TURISMO', icon: <Sparkles className="w-4 h-4" />, prompt: 'Tours en Cusco' },
    { label: 'Hoteles', rubro: 'HOTEL', icon: <Hotel className="w-4 h-4" />, prompt: 'Hoteles disponibles' },
    { label: 'Butacas VIP', tab: 'BUTACAS', icon: <Ticket className="w-4 h-4" /> },
    { label: 'Divisas', tab: 'DIVISAS', icon: <ArrowLeftRight className="w-4 h-4" /> },
    { label: 'Bodega & Vivero', tab: 'BODEGA', icon: <ShoppingBasket className="w-4 h-4" /> },
    { label: 'Oficios', tab: 'OFICIOS', icon: <Wrench className="w-4 h-4" /> },
    { label: 'Campo B2B', tab: 'CAMPO', icon: <Sprout className="w-4 h-4" /> },
    { label: 'Central SOS', tab: 'DESPACHO', icon: <Siren className="w-4 h-4" /> },
  ];

  const catalogMapEntries = useMemo(() => {
    const offsets: Array<[number, number]> = [
      [0.0018, -0.0016],
      [-0.0021, 0.0024],
      [0.0028, 0.0019],
      [-0.0015, -0.0028],
      [0.0034, -0.0008],
      [-0.0029, 0.0009],
    ];
    return opciones
      .filter((op) => op.tipo !== 'TAXI' && op.categoria === activeCategory)
      .map((op, idx) => {
        const key = `${op.negocio_id}-${op.unidad_id || op.servicio_id || idx}`;
        const biz = directorio.find((d) => d.id === op.negocio_id);
        const [dLat, dLng] = offsets[idx % offsets.length];
        const baseLat = op.lat ?? biz?.lat ?? coords.lat;
        const baseLng = op.lng ?? biz?.lng ?? coords.lng;
        const hasRealCoords = Boolean(op.lat || biz?.lat);
        const lat = Number((baseLat + (idx === 0 && hasRealCoords ? 0 : dLat * 0.25)).toFixed(5));
        const lng = Number((baseLng + (idx === 0 && hasRealCoords ? 0 : dLng * 0.25)).toFixed(5));
        const priceText = op.es_negocio
          ? op.horario === '24 horas'
            ? 'Abierta 24h'
            : op.abierto_ahora !== false
            ? 'Abierta'
            : 'Cerrada'
          : op.tipo === 'DIVISA' && op.tasa_compra
          ? `S/ ${op.tasa_compra.toFixed(3)}`
          : formatSoles(op.precio_centavos);
        return { key, op, lat, lng, priceText };
      });
  }, [opciones, activeCategory, directorio, coords.lat, coords.lng]);

  const catalogPins: GeoMapPin[] = useMemo(
    () =>
      catalogMapEntries.map((entry, idx) => ({
        id: entry.key,
        lat: entry.lat,
        lng: entry.lng,
        priceText: entry.priceText,
        sublabel: entry.op.negocio_nombre,
        detailTitle: entry.op.es_negocio
          ? `${entry.op.negocio_nombre} · ${entry.op.zona || 'Cusco'}`
          : `${entry.op.titulo} · ${entry.op.negocio_nombre}`,
        tier:
          entry.op.abierto_ahora === false
            ? 'closed'
            : entry.op.mejor_precio
            ? 'cheapest'
            : idx % 3 === 2
            ? 'high'
            : 'mid',
        kind: 'BUSINESS',
        isOpen: entry.op.abierto_ahora !== false,
      })),
    [catalogMapEntries]
  );

  function openCatalogItemOrBusiness(op: ConciergeOpcion) {
    if (op.tipo === 'DIVISA') {
      setSubTab('DIVISAS');
      return;
    }
    if (op.es_negocio) {
      setSelectedBusinessDrawer(op);
      if (allServicios.length === 0) {
        apiFetch<{ servicios?: ServicioCatalogo[] }>('/api/public/directorio')
          .then((res) => {
            if (Array.isArray(res?.servicios)) setAllServicios(res.servicios);
          })
          .catch(() => {});
      }
      return;
    }
    setSheetError(null);
    setSelectedOption(op);
    if (!isDocValid) {
      notifyDocumentAlertIfNeeded(op.titulo, false);
    }
  }

  const switcherItems: SwitcherCardItem[] = [
    {
      id: 'sw-taxi',
      eyebrow: 'Movilidad Cusco',
      title: 'Taxi InDrive',
      subtitle: 'Unidades GPS cercanas',
      metric: 'Tarifa justa',
      active: subTab === 'CONCIERGE' && conciergeMode === 'TAXI_INDRIVE',
      icon: <CarFront className="w-4 h-4" />,
      onClick: () => {
        setSubTab('CONCIERGE');
        handleSearch('Quiero un taxi al aeropuerto', 'TRANSPORTE', true);
        notifyDocumentAlertIfNeeded('Taxi InDrive', false);
      },
    },
    {
      id: 'sw-markets',
      eyebrow: 'Compras & Víveres',
      title: 'Markets Abiertos',
      subtitle: 'Compara precios locales',
      metric: 'En vivo',
      active: subTab === 'CONCIERGE' && conciergeMode === 'MARKET_MAP',
      icon: <Store className="w-4 h-4" />,
      onClick: () => {
        setSubTab('CONCIERGE');
        handleSearch('leche, atún y arroz', undefined, true);
        notifyDocumentAlertIfNeeded('Markets Abiertos', false);
      },
    },
    {
      id: 'sw-botica',
      eyebrow: 'Salud 24h',
      title: 'Boticas & Soroche',
      subtitle: 'Oxígeno y medicamentos',
      metric: '15 min',
      active: subTab === 'CONCIERGE' && conciergeMode === 'CATALOG' && activeCategory === 'FARMACIA',
      icon: <Pill className="w-4 h-4" />,
      onClick: () => {
        setSubTab('CONCIERGE');
        setSelectedRubro('FARMACIA');
        setQuery('Quiero una farmacia abierta');
        handleSearch('Quiero una farmacia abierta', 'FARMACIA');
      },
    },
    {
      id: 'sw-gastro',
      eyebrow: 'Gastronomía',
      title: 'Restaurantes',
      subtitle: 'Cocina cusqueña y menús',
      metric: 'Abiertos hoy',
      active: subTab === 'CONCIERGE' && conciergeMode === 'CATALOG' && activeCategory === 'RESTAURANTE',
      icon: <Utensils className="w-4 h-4" />,
      onClick: () => {
        setSubTab('CONCIERGE');
        setSelectedRubro('RESTAURANTE');
        setQuery('Quiero un restaurante abierto');
        handleSearch('Quiero un restaurante abierto', 'RESTAURANTE');
      },
    },
    {
      id: 'sw-hotel',
      eyebrow: 'Hotelería & Alojamiento',
      title: 'Hoteles & Housekeeping',
      subtitle: 'Habitaciones y ama de llaves',
      metric: 'Reservas hoy',
      active: subTab === 'CONCIERGE' && conciergeMode === 'CATALOG' && activeCategory === 'HOTEL',
      icon: <Hotel className="w-4 h-4" />,
      onClick: () => {
        setSubTab('CONCIERGE');
        setSelectedRubro('HOTEL');
        setQuery('Reservar habitación de hotel oxigenada');
        handleSearch('Reservar habitación de hotel oxigenada', 'HOTEL');
      },
    },
    {
      id: 'sw-turismo',
      eyebrow: 'Turismo Cusco',
      title: 'Tours & Machu Picchu',
      subtitle: 'Guías oficiales y expediciones',
      metric: 'VIP',
      active: subTab === 'CONCIERGE' && conciergeMode === 'CATALOG' && activeCategory === 'TURISMO',
      icon: <Sparkles className="w-4 h-4" />,
      onClick: () => {
        setSubTab('CONCIERGE');
        setSelectedRubro('TURISMO');
        setQuery('Quiero reservar tour privado a Machu Picchu');
        handleSearch('Quiero reservar tour privado a Machu Picchu', 'TURISMO');
      },
    },
    {
      id: 'sw-oficios',
      eyebrow: 'Oficios & Técnicos',
      title: 'Sastre, Gasfitero, Más',
      subtitle: 'Cualquier oficio del mundo',
      metric: 'A domicilio',
      active: subTab === 'OFICIOS',
      icon: <Wrench className="w-4 h-4" />,
      onClick: () => setSubTab('OFICIOS'),
    },
    {
      id: 'sw-butacas',
      eyebrow: 'Rutas & Tours',
      title: 'Butacas VIP',
      subtitle: 'Vinicunca y rutas Cusco',
      metric: 'Desde S/ 45',
      active: subTab === 'BUTACAS',
      icon: <Ticket className="w-4 h-4" />,
      onClick: () => setSubTab('BUTACAS'),
    },
    {
      id: 'sw-divisas',
      eyebrow: 'Cambio Seguro',
      title: 'Divisas USD/EUR',
      subtitle: 'Bloquea tasa 60 min',
      metric: 'Sin colas',
      active: subTab === 'DIVISAS',
      icon: <ArrowLeftRight className="w-4 h-4" />,
      onClick: () => setSubTab('DIVISAS'),
    },
    {
      id: 'sw-campo',
      eyebrow: 'Productores B2B',
      title: 'Campo Directo',
      subtitle: 'Abastecimiento directo',
      metric: 'Cusco Agro',
      active: subTab === 'CAMPO',
      icon: <Sprout className="w-4 h-4" />,
      onClick: () => setSubTab('CAMPO'),
    },
  ];

  const isCompactSphere = subTab === 'CONCIERGE' && conciergeMode !== 'SPHERE_IDLE';

  return (
    <div className="space-y-6 pb-24 md:pb-12 min-w-0 w-full overflow-x-hidden">
      {/* ==================================================================== */}
      {/* COVER FLOW 3D ESTILO ITUNES + ACCESOS RÁPIDOS POR CATEGORÍA          */}
      {/* ==================================================================== */}
      <RevolutSwitcherBar
        heading="Acceso rápido por servicio · Cover Flow"
        subheading="Desliza el carrusel 3D o toca una portada para cambiar de categoría al instante"
        items={switcherItems}
        rightAction={
          <button
            type="button"
            onClick={() => setSosOpen(true)}
            className="min-h-[38px] px-3 rounded-xl border border-rose-300 bg-rose-50 text-xs font-bold text-[#C81E5B] flex items-center gap-1.5 chuspa-tactile-btn"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Emergencia SOS</span>
          </button>
        }
      />

      {/* ==================================================================== */}
      {/* ENTRADA IMPERIAL CUSCO CÁLIDA CON DISCO SOLAR INCA CENTRADO          */}
      {/* ==================================================================== */}
      <section className="rounded-3xl chuspa-paper-card overflow-hidden">
        <div
          className="px-5 sm:px-8 pt-7 pb-8 text-center relative border-b border-[#E6DFD3]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 38%, rgba(245, 196, 0, 0.24), transparent 62%), linear-gradient(180deg, #FDFBF7 0%, #FBF5E4 55%, #FAF8F5 100%)',
          }}
        >
          <div className="max-w-2xl mx-auto flex flex-col items-center gap-4">
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-[0.16em] font-bold text-[#8A6820]">
                Asistente Inteligente Cusco
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#04334B]">
                Cusco Imperial Concierge
              </h1>
              {conciergeMode !== 'SPHERE_IDLE' && subTab === 'CONCIERGE' && (
                <button
                  type="button"
                  onClick={() => {
                    setConciergeMode('SPHERE_IDLE');
                    setSphereExpanded(false);
                    setShowCatalogPriceTable(false);
                    setSelectedBusinessDrawer(null);
                    setLastTranscript(null);
                    setReplyText(
                      'Presiona el Disco Solar Inca y dime qué necesitas en Cusco: taxi, farmacia, restaurante, tour o market.'
                    );
                  }}
                  className="text-xs font-bold text-[#04334B] hover:underline"
                >
                  ← Volver a la vista inicial
                </button>
              )}
            </div>

            {/* Disco Solar Inca en el centro */}
            <div className="py-1">
              <IncaSolarDiscButton
                sizeClass="w-28 h-28 sm:w-32 sm:h-32"
                listening={voiceActive}
                speaking={avatarSpeaking}
                mouthLevel={avatarMouthLevel}
                onClick={handleSpherePress}
                ariaLabel="Presionar Disco Solar Inca para solicitar"
                title="Presiona el Disco Solar Inca para dictar o activar tu solicitud"
              />
            </div>

            <div className="space-y-1.5 max-w-xl">
              {lastTranscript && (
                <p className="text-xs font-mono-tabular font-semibold text-[#8A6820]">
                  Escuché: «{lastTranscript}»
                </p>
              )}
              <div className="flex items-center justify-center gap-2">
                <p className="text-sm sm:text-base text-[#1C252C] font-medium leading-relaxed">
                  {replyText}
                </p>
                <button
                  type="button"
                  onClick={() => speakSpanish(replyText)}
                  aria-label="Escuchar voz"
                  className="w-9 h-9 rounded-full border border-[#D5CBB8] bg-white text-[#04334B] flex items-center justify-center shrink-0 hover:border-[#04334B] shadow-xs"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              {lastResponseMs !== null && (
                <p className="text-[11px] font-mono-tabular text-[#5A6570]">
                  Respuesta en {lastResponseMs} ms
                </p>
              )}
            </div>

            {/* Buscador táctil centrado bajo el Disco Solar Inca */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSelectedRubro(null);
                handleSearch();
              }}
              className="flex flex-col sm:flex-row gap-2.5 w-full max-w-xl pt-1"
            >
              <div className="relative flex-1 flex items-center">
                <Search className="w-4 h-4 text-[#04334B] absolute left-4 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder='Ej: "Taxi al aeropuerto", "Farmacia abierta", "Sastre en San Blas"'
                  className="w-full min-h-[50px] pl-11 pr-12 rounded-2xl border border-[#D5CBB8] bg-white text-sm sm:text-base text-[#1C252C] placeholder:text-[#5A6570] focus:outline-none focus:border-[#04334B] shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => handleVoiceCapture()}
                  aria-label="Dictar por voz"
                  className={`absolute right-2 w-9 h-9 rounded-xl flex items-center justify-center ${
                    voiceActive ? 'bg-[#E11D48] text-white' : 'text-[#04334B] hover:bg-[#FAF8F5]'
                  }`}
                >
                  {voiceActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-[50px] px-7 rounded-2xl bg-[#F5C400] hover:bg-[#E2B400] border border-[#D9AA00] text-[#04334B] text-sm font-extrabold whitespace-nowrap shrink-0 chuspa-tactile-btn"
              >
                {loading ? 'Buscando...' : 'Solicitar'}
              </button>
            </form>

            {/* Rollo de texto estilo configurador de reloj para buscar categorías en Agente La Chuspa */}
            <ClockTextRollerBox
              value={query}
              onChangeText={(nextText, rubro) => {
                setQuery(nextText);
                setSelectedRubro(rubro || null);
              }}
              onSubmitPrompt={(promptText, rubro, targetTab?: RollerTargetTab) => {
                setQuery(promptText);
                setSelectedRubro(rubro || null);
                if (targetTab === 'DIVISAS' || targetTab === 'BUTACAS' || targetTab === 'CAMPO' || targetTab === 'BODEGA') {
                  setSubTab(targetTab);
                  return;
                }
                if (targetTab === 'OFICIOS' && !rubro) {
                  setSubTab('OFICIOS');
                  return;
                }
                setSubTab('CONCIERGE');
                void handleSearch(promptText, rubro);
              }}
            />
          </div>
        </div>

        {/* Cuerpo inferior de fichas físicas y accesos directos */}
        <div className="p-5 sm:p-6 bg-[#FDFBF7]">
        {!isCompactSphere && (
          <div className="w-full space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => runVoiceCommand('Quiero un taxi al aeropuerto', 'TRANSPORTE')}
                className="min-h-[66px] px-5 py-3.5 rounded-2xl border border-[#D5CBB8] bg-white hover:border-[#04334B] text-left flex items-center justify-between gap-3 transition-colors chuspa-tactile-btn"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#04334B] text-[#F5C400] flex items-center justify-center shrink-0">
                    <CarFront className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#1C252C]">Solicitar Taxi</p>
                    <p className="text-xs text-[#5A6570]">
                      Activa el mapa en vivo con unidades cercanas
                    </p>
                  </div>
                </div>
                <Compass className="w-4 h-4 text-[#04334B] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => runVoiceCommand('Comprar leche, atún y arroz en market abierto')}
                className="min-h-[66px] px-5 py-3.5 rounded-2xl border border-[#D5CBB8] bg-white hover:border-[#04334B] text-left flex items-center justify-between gap-3 transition-colors chuspa-tactile-btn"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#F5C400] text-[#04334B] border border-[#D9AA00] flex items-center justify-center shrink-0">
                    <Store className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#1C252C]">Pedir en Markets Abiertos</p>
                    <p className="text-xs text-[#5A6570]">
                      Compara precios de tiendas y bodegas
                    </p>
                  </div>
                </div>
                <ShoppingBasket className="w-4 h-4 text-[#04334B] shrink-0" />
              </button>
            </div>

            {/* Comandos rápidos para Otros Negocios */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => runVoiceCommand('Quiero un restaurante abierto', 'RESTAURANTE')}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#D5CBB8] bg-white text-xs font-semibold text-[#1C252C] flex items-center gap-1.5 hover:border-[#04334B] chuspa-tactile-btn"
              >
                <Utensils className="w-3.5 h-3.5 text-[#C2410C]" />
                <span>Restaurantes</span>
              </button>
              <button
                type="button"
                onClick={() => runVoiceCommand('Quiero una farmacia abierta', 'FARMACIA')}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#D5CBB8] bg-white text-xs font-semibold text-[#1C252C] flex items-center gap-1.5 hover:border-[#04334B] chuspa-tactile-btn"
              >
                <Pill className="w-3.5 h-3.5 text-[#15803D]" />
                <span>Farmacias 24h</span>
              </button>
              <button
                type="button"
                onClick={() => runVoiceCommand('Quiero reservar tour privado a Machu Picchu', 'TURISMO')}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#D5CBB8] bg-white text-xs font-semibold text-[#1C252C] flex items-center gap-1.5 hover:border-[#04334B] chuspa-tactile-btn"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#8A6820]" />
                <span>Tours Cusco</span>
              </button>
              <button
                type="button"
                onClick={() => runVoiceCommand('Reservar habitación de hotel oxigenada', 'HOTEL')}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#D5CBB8] bg-white text-xs font-semibold text-[#1C252C] flex items-center gap-1.5 hover:border-[#04334B] chuspa-tactile-btn"
              >
                <Hotel className="w-3.5 h-3.5 text-[#04334B]" />
                <span>Hoteles</span>
              </button>
              <button
                type="button"
                onClick={() => runVoiceCommand('Quiero cambiar dólares en casa de cambio')}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#D5CBB8] bg-white text-xs font-semibold text-[#1C252C] flex items-center gap-1.5 hover:border-[#04334B] chuspa-tactile-btn"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#04334B]" />
                <span>Cambiar Dólares</span>
              </button>
            </div>

            {/* Barra compacta GPS / Voz */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setSphereExpanded(true);
                  setTimeout(() => inputRef.current?.focus(), 60);
                }}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#D5CBB8] bg-white text-xs font-semibold text-[#1C252C] hover:border-[#04334B]"
              >
                Escribir otro pedido
              </button>
              <button
                type="button"
                onClick={requestGps}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#D5CBB8] bg-white text-xs font-semibold text-[#1C252C] flex items-center gap-1.5 hover:border-[#04334B]"
              >
                <MapPin className="w-3.5 h-3.5 text-[#15803D]" />
                <span>{gpsStatus === 'live' ? 'GPS Activo' : 'Activar mi GPS'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !speakReplies;
                  setSpeakReplies(next);
                  if (next) speakSpanish(replyText);
                  else stopSpeaking();
                }}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
                  speakReplies
                    ? 'border-[#04334B] bg-[#FFFDF4] text-[#04334B]'
                    : 'border-[#D5CBB8] bg-white text-[#5A6570]'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{speakReplies ? 'Voz Activa' : 'Voz Silenciada'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Barra de acceso rápido a los módulos complementarios */}
        <div className="mt-4 pt-4 chuspa-ticket-divider flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => {
              setSubTab('CONCIERGE');
              handleSearch('Quiero un taxi al aeropuerto', 'TRANSPORTE', true);
              notifyDocumentAlertIfNeeded('Taxi InDrive', false);
            }}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 border ${
              subTab === 'CONCIERGE' && conciergeMode === 'TAXI_INDRIVE'
                ? 'border-[#04334B] bg-[#04334B] text-[#F5C400]'
                : 'border-[#D5CBB8] bg-white text-[#1C252C] hover:border-[#04334B]'
            }`}
          >
            <CarFront className="w-3.5 h-3.5" />
            <span>Taxi InDrive</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubTab('CONCIERGE');
              handleSearch('leche, atún y arroz', undefined, true);
              notifyDocumentAlertIfNeeded('Markets Abiertos', false);
            }}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 border ${
              subTab === 'CONCIERGE' && conciergeMode === 'MARKET_MAP'
                ? 'border-[#04334B] bg-[#04334B] text-[#F5C400]'
                : 'border-[#D5CBB8] bg-white text-[#1C252C] hover:border-[#04334B]'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>Markets Abiertos</span>
          </button>

          {secondaryModules.map((sc) => {
            const active =
              (sc.tab && subTab === sc.tab) ||
              (!sc.tab &&
                subTab === 'CONCIERGE' &&
                conciergeMode === 'CATALOG' &&
                activeCategory === sc.rubro);
            return (
              <button
                key={sc.label}
                type="button"
                onClick={() => {
                  if (sc.tab) {
                    setSubTab(sc.tab);
                  } else if (sc.rubro) {
                    setSelectedRubro(sc.rubro);
                    setQuery(sc.prompt || '');
                    handleSearch(sc.prompt || '', sc.rubro);
                  }
                }}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? 'bg-[#04334B] text-[#F5C400] border-[#04334B]'
                    : 'border-[#D5CBB8] bg-white text-[#1C252C] hover:border-[#04334B]'
                }`}
              >
                {sc.icon}
                <span>{sc.label}</span>
              </button>
            );
          })}
        </div>
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODO 0 (INICIO): SIN MAPA NI LISTA DE PRECIOS HASTA SOLICITAR        */}
      {/* El mapa se activa únicamente cuando el cliente solicita al agente    */}
      {/* ==================================================================== */}

      {/* ==================================================================== */}
      {/* MODO 1: TAXI POR GEOLOCALIZACIÓN (INDRIVE / FACILITO)                */}
      {/* ==================================================================== */}
      {subTab === 'CONCIERGE' && conciergeMode === 'TAXI_INDRIVE' && (
        <TaxiInDriveFlow
          userLat={coords.lat}
          userLng={coords.lng}
          gpsLive={gpsStatus === 'live'}
          onRequestGps={requestGps}
          initialDestination={destino}
          driverCatalog={taxiOpciones}
          speakEnabled={speakReplies}
          customerDoc={sharedCustomerDoc}
          onCustomerDocVerified={handleSharedDocSynced}
          onOrderCreated={onOrderCreated}
        />
      )}

      {/* ==================================================================== */}
      {/* MODO 2: MARKETS ABIERTOS EN MAPA + COMPARADOR DE PRODUCTOS           */}
      {/* ==================================================================== */}
      {subTab === 'CONCIERGE' && conciergeMode === 'MARKET_MAP' && (
        <MarketComparatorFlow
          userLat={coords.lat}
          userLng={coords.lng}
          gpsLive={gpsStatus === 'live'}
          onRequestGps={requestGps}
          requestedItems={requestedMarketItems}
          onChangeItems={setRequestedMarketItems}
          speakEnabled={speakReplies}
          customerDoc={sharedCustomerDoc}
          onCustomerDocVerified={handleSharedDocSynced}
          onOrderCreated={onOrderCreated}
        />
      )}

      {/* ==================================================================== */}
      {/* MODO 3: NEGOCIOS O PRODUCTOS + MAPA CENTRADO + CARRUSEL DERECHO      */}
      {/* ==================================================================== */}
      {subTab === 'CONCIERGE' && conciergeMode === 'CATALOG' && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] font-bold text-[#4285F4] dark:text-[#60A5FA]">
                Precisión por Rubro · La Chuspa · {rubroSolicitado || RUBRO_LABELS[activeCategory]}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#14171F] dark:text-[#F4F1EA]">
                {rubroSolicitado || RUBRO_LABELS[activeCategory]} ({opciones.length}{' '}
                {modoResultado === 'NEGOCIOS' ? 'establecimientos exactos' : 'coincidencias exactas'})
              </h2>
              <p className="text-xs sm:text-sm text-[#6A717E] dark:text-[#98A0AD]">
                {opciones.length === 0
                  ? `Sin coincidencias exactas dentro de ${rubroSolicitado || RUBRO_LABELS[activeCategory]}. No mezclamos otros sectores.`
                  : modoResultado === 'NEGOCIOS'
                  ? 'Mostrando únicamente establecimientos verificados de este rubro · Toca uno para ver sus productos'
                  : 'Filtrado primero por rubro exacto y luego por rol, término o atributo'}
              </p>
              {oficioNormalizado && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1.5 text-[11px]">
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold">
                    {oficioNormalizado.macro_categoria}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#1565F5]/10 border border-[#1565F5]/25 text-[#1565F5] dark:text-[#93C5FD] font-semibold">
                    Tarifa sugerida: {OFICIO_TARIFA_LABELS[oficioNormalizado.tipo_tarifa_sugerida]}
                  </span>
                  {oficioNormalizado.sinonimos.slice(0, 3).map((syn) => (
                    <span
                      key={syn}
                      className="px-2 py-0.5 rounded-lg bg-black/5 dark:bg-white/10 text-[#516478] dark:text-slate-300"
                    >
                      {syn}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {opciones.length === 0 ? (
            <div className="rounded-2xl border border-amber-300/60 dark:border-amber-500/30 bg-white dark:bg-[#0D1322] p-7 sm:p-9 text-center space-y-3 chuspa-google-border">
              <p className="text-sm sm:text-base font-bold text-[#0B2538] dark:text-white">
                No encontramos resultados exactos en el rubro {rubroSolicitado || RUBRO_LABELS[activeCategory]}
                {query.trim() ? ` para «${query.trim()}»` : ''}.
              </p>
              <p className="text-xs text-[#6A717E] dark:text-[#98A0AD] max-w-xl mx-auto">
                {replyText ||
                  'Para evitar confusiones entre sectores parecidos, no mezclamos ofertas de otros rubros como si fueran del mismo sector.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {oficioNormalizado && (
                  <button
                    type="button"
                    onClick={() => setSubTab('OFICIOS')}
                    className="min-h-[44px] px-5 rounded-xl bg-[#04334B] text-[#F5C400] text-xs font-bold"
                  >
                    Solicitar {oficioNormalizado.nombre_oficial} en Oficios Universal
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    handleSearch('', activeCategory);
                  }}
                  className="min-h-[44px] px-5 rounded-xl border border-[#D4AF37]/50 text-xs font-medium text-[#9A7B2C] dark:text-[#E5C158] chuspa-google-btn"
                >
                  Ver establecimientos de {RUBRO_LABELS[activeCategory]}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Mapa grande centrado + Carrusel lateral derecho */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <div className="lg:col-span-8">
                  <CuscoGeoMap
                    mode="MARKET"
                    userLat={coords.lat}
                    userLng={coords.lng}
                    pins={catalogPins}
                    selectedPinId={selectedCatalogKey ?? catalogMapEntries[0]?.key ?? null}
                    onSelectPin={(id) => {
                      setSelectedCatalogKey(id);
                      const found = catalogMapEntries.find((e) => e.key === id);
                      if (!found) return;
                      openCatalogItemOrBusiness(found.op);
                    }}
                    onRequestPinAction={(id) => {
                      const found = catalogMapEntries.find((e) => e.key === id);
                      if (!found) return;
                      openCatalogItemOrBusiness(found.op);
                    }}
                    onRequestGps={requestGps}
                    gpsLive={gpsStatus === 'live'}
                    heightClass="h-[52vh] sm:h-[520px] min-h-[400px]"
                  />
                </div>

                <div className="lg:col-span-4 rounded-3xl border border-[#D8E2EC] dark:border-white/15 bg-white dark:bg-[#052030] p-3.5 flex flex-col max-h-[520px] shadow-md">
                  <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-[#D8E2EC] dark:border-white/10">
                    <div>
                      <p className="text-xs font-bold text-[#0B2538] dark:text-white">
                        {modoResultado === 'NEGOCIOS'
                          ? 'Establecimientos Disponibles'
                          : 'Productos Encontrados'}
                      </p>
                      <p className="text-[10px] text-[#516478] dark:text-slate-400">
                        {modoResultado === 'NEGOCIOS'
                          ? 'Toca un establecimiento para ver sus productos'
                          : 'Desliza de arriba a abajo para elegir'}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-tabular font-bold text-[#1565F5]">
                      {catalogMapEntries.length}
                    </span>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                    {catalogMapEntries.map((entry) => {
                      const selected =
                        (selectedCatalogKey ?? catalogMapEntries[0]?.key) === entry.key;
                      const isBiz = Boolean(entry.op.es_negocio);
                      return (
                        <div
                          key={entry.key}
                          onClick={() => setSelectedCatalogKey(entry.key)}
                          className={`rounded-2xl border p-3 cursor-pointer transition-all space-y-1.5 ${
                            selected
                              ? 'border-[#1565F5] bg-[#EBF3FF]/70 dark:bg-[#1565F5]/15 shadow-sm'
                              : 'border-[#D8E2EC] dark:border-white/10 bg-[#F7FAFC] dark:bg-[#031622]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            {isSafePhotoUrl(entry.op.foto_url) && (
                              <img
                                src={entry.op.foto_url || ''}
                                alt={isBiz ? entry.op.negocio_nombre : entry.op.titulo}
                                referrerPolicy="no-referrer"
                                className="w-12 h-12 rounded-xl object-cover border border-black/10 shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-[#0B2538] dark:text-white truncate">
                                {entry.op.negocio_nombre}
                              </p>
                              <p className="text-[11px] text-[#516478] dark:text-slate-300 line-clamp-2">
                                {isBiz ? entry.op.descripcion : entry.op.titulo}
                              </p>
                            </div>
                            <span className="text-[11px] font-mono-tabular font-extrabold text-[#1565F5] dark:text-[#F5C400] shrink-0">
                              {entry.priceText}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-[10px] text-[#516478] dark:text-slate-400">
                              <span
                                className={
                                  entry.op.abierto_ahora !== false
                                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                    : 'text-rose-500 font-semibold'
                                }
                              >
                                {entry.op.abierto_ahora !== false
                                  ? `Abierta${entry.op.horario ? ` · ${entry.op.horario}` : ''}`
                                  : 'Cerrado'}
                              </span>
                              {' · '}
                              {entry.op.zona || 'Cusco'}
                              {entry.op.distancia_km !== undefined
                                ? ` · ${entry.op.distancia_km.toFixed(1)} km`
                                : ''}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {onOpenBusinessChat && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenBusinessChat(
                                      entry.op.negocio_id,
                                      entry.op.negocio_nombre,
                                      !isBiz
                                        ? {
                                            titulo: entry.op.titulo,
                                            precioCentavos: entry.op.precio_centavos,
                                            fotoUrl: entry.op.foto_url || null,
                                          }
                                        : undefined
                                    );
                                  }}
                                  className="min-h-[30px] px-2.5 rounded-lg bg-[#07C160] hover:bg-[#06AD56] text-white text-[11px] font-bold inline-flex items-center gap-1"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>Chat</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openCatalogItemOrBusiness(entry.op);
                                }}
                                className="min-h-[30px] px-3 rounded-lg bg-[#F5C400] hover:bg-[#E2B400] text-[#04334B] text-[11px] font-extrabold shrink-0"
                              >
                                {isBiz ? 'Ver productos' : 'Solicitar'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Solo mostrar tabla comparativa de precios cuando el usuario pidió un PRODUCTO concreto */}
              {modoResultado === 'PRODUCTOS' && (
                <>
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => setShowCatalogPriceTable((v) => !v)}
                      className="text-xs font-semibold text-[#1565F5] dark:text-[#60A5FA] hover:underline"
                    >
                      {showCatalogPriceTable
                        ? 'Ocultar lista comparativa'
                        : 'Ver lista comparativa de precios →'}
                    </button>
                  </div>

                  {showCatalogPriceTable && (
                    <div className="rounded-3xl border border-[#D8E2EC] dark:border-white/15 bg-white dark:bg-[#052030] p-4 sm:p-5 shadow-md overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#D8E2EC] dark:border-white/10">
                        <div>
                          <h3 className="text-sm font-bold text-[#0B2538] dark:text-white">
                            Lista Comparativa · La Chuspa
                          </h3>
                          <p className="text-[11px] text-[#516478] dark:text-slate-400">
                            Ordenado de menor a mayor tarifa para escoger al proveedor
                          </p>
                        </div>
                        <span className="text-[11px] font-mono-tabular font-semibold text-[#1565F5]">
                          {catalogMapEntries.length} opciones
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-[#D8E2EC] dark:border-white/10 text-[11px] uppercase tracking-wider text-[#516478] dark:text-slate-400">
                              <th className="py-2.5 pr-3 font-semibold">Negocio</th>
                              <th className="py-2.5 pr-3 font-semibold">Servicio / Producto</th>
                          <th className="py-2.5 pr-3 font-semibold">Distancia · ETA</th>
                          <th className="py-2.5 pr-3 font-semibold text-right">Precio</th>
                          <th className="py-2.5 pl-3 font-semibold text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D8E2EC]/70 dark:divide-white/10">
                        {catalogMapEntries.map((entry) => {
                          const op = entry.op;
                          return (
                            <tr
                              key={`tbl-${entry.key}`}
                              onClick={() => setSelectedCatalogKey(entry.key)}
                              className={`cursor-pointer transition-colors ${
                                entry.key === selectedCatalogKey
                                  ? 'bg-[#EBF3FF] dark:bg-[#1565F5]/15'
                                  : 'hover:bg-[#F7FAFC] dark:hover:bg-white/[0.03]'
                              }`}
                            >
                              <td className="py-3 pr-3 font-semibold text-[#0B2538] dark:text-white">
                                <div>{op.negocio_nombre}</div>
                                <div className="text-[10px] font-mono-tabular text-[#516478] dark:text-slate-400">
                                  ★ {op.calificacion.toFixed(2)}
                                </div>
                              </td>
                              <td className="py-3 pr-3 text-[#516478] dark:text-slate-300">
                                <div className="font-medium text-[#0B2538] dark:text-white">
                                  {op.titulo}
                                </div>
                                {op.mejor_precio && (
                                  <span className="text-[10px] font-bold text-[#1565F5] dark:text-[#F5C400]">
                                    Mejor tarifa encontrada
                                  </span>
                                )}
                              </td>
                              <td className="py-3 pr-3 font-mono-tabular text-[#516478] dark:text-slate-400 whitespace-nowrap">
                                {op.distancia_km !== undefined ? `${op.distancia_km.toFixed(1)} km · ` : ''}
                                {op.eta_min} min
                              </td>
                              <td className="py-3 pr-3 text-right font-mono-tabular font-black text-sm whitespace-nowrap text-[#0B2538] dark:text-white">
                                {entry.priceText}
                              </td>
                              <td className="py-3 pl-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (op.tipo === 'DIVISA') {
                                      setSubTab('DIVISAS');
                                    } else {
                                      setSheetError(null);
                                      setSelectedOption(op);
                                      if (!isDocValid) {
                                        notifyDocumentAlertIfNeeded(op.titulo, false);
                                      }
                                    }
                                  }}
                                  className="min-h-[34px] px-3.5 rounded-xl bg-[#F5C400] hover:bg-[#E2B400] text-[#04334B] text-[11px] font-extrabold"
                                >
                                  {op.tipo === 'DIVISA' ? 'Cotizar' : 'Escoger'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
                  )}
                </>
              )}

              {/* Tarjetas completas debajo para detalle extendido */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {catalogMapEntries.map((entry) => {
                  const op = entry.op;
                  const isHighlighted = entry.key === selectedCatalogKey;
                  const isBiz = Boolean(op.es_negocio);
                  return (
                    <article
                      key={entry.key}
                      onClick={() => setSelectedCatalogKey(entry.key)}
                      className={`rounded-2xl border bg-white dark:bg-[#0D1322] p-6 flex flex-col justify-between gap-5 transition-all cursor-pointer ${
                        isHighlighted
                          ? 'border-[#4285F4] ring-2 ring-[#4285F4]/35 shadow-xl'
                          : op.mejor_precio
                          ? 'border-[#D4AF37]/60'
                          : 'border-black/10 dark:border-white/10'
                      }`}
                    >
                      <div className="space-y-2.5">
                        {isSafePhotoUrl(op.foto_url) && (
                          <div className="rounded-xl overflow-hidden border border-black/10 dark:border-white/10 h-40 bg-[#F7FAFC] dark:bg-[#052030]">
                            <img
                              src={op.foto_url || ''}
                              alt={isBiz ? op.negocio_nombre : op.titulo}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2 text-xs text-[#6A717E] dark:text-[#98A0AD]">
                          <span className="truncate">{op.zona || op.negocio_nombre}</span>
                          <span className="font-mono-tabular shrink-0">
                            ★ {op.calificacion.toFixed(2)}
                          </span>
                        </div>
                        <h3 className="font-display text-2xl font-semibold leading-snug text-[#14171F] dark:text-[#F4F1EA]">
                          {isBiz ? op.negocio_nombre : op.titulo}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#555B66] dark:text-[#A3A9B5] leading-relaxed">
                          {op.descripcion}
                        </p>
                        <div className="text-xs text-[#6A717E] dark:text-[#98A0AD] flex flex-wrap items-center gap-2 pt-1">
                          <span>{isBiz ? (op.horario || 'Disponible') : `${op.eta_min} min aprox.`}</span>
                          {op.distancia_km !== undefined && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular">{op.distancia_km.toFixed(1)} km</span>
                            </>
                          )}
                          {!isBiz && op.mejor_precio && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#34A853] font-semibold">Mejor tarifa</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-4 border-t border-black/8 dark:border-white/8">
                        <div>
                          <p className="text-[11px] uppercase tracking-wider text-[#6A717E] dark:text-[#98A0AD]">
                            {isBiz
                              ? 'Estado del establecimiento'
                              : `Tarifa verificada${op.unidad_medida ? ` · por ${op.unidad_medida}` : ''}`}
                          </p>
                          <p className="font-mono-tabular text-xl font-semibold text-[#14171F] dark:text-[#F4F1EA]">
                            {entry.priceText}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {onOpenBusinessChat && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenBusinessChat(
                                  op.negocio_id,
                                  op.negocio_nombre,
                                  !isBiz
                                    ? {
                                        titulo: op.titulo,
                                        precioCentavos: op.precio_centavos,
                                        fotoUrl: op.foto_url || null,
                                      }
                                    : undefined
                                );
                              }}
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Chat</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openCatalogItemOrBusiness(op);
                            }}
                            className="min-h-[44px] px-5 rounded-xl bg-[#F5C400] hover:bg-[#E2B400] text-[#04334B] text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors shadow-xs"
                          >
                            {op.tipo === 'DIVISA' ? 'Cotizar' : isBiz ? 'Ver productos' : 'Solicitar'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* Regla 4: Registros con rubro no especificado (separados y claramente etiquetados) */}
          {registrosRubroNoEspecificado.length > 0 && (
            <div className="rounded-3xl border border-slate-300/80 dark:border-white/15 bg-slate-50/90 dark:bg-[#071B29] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    Rubro no especificado ({registrosRubroNoEspecificado.length})
                  </span>
                  <p className="text-xs text-[#516478] dark:text-slate-300 mt-1">
                    Estos registros no indican con claridad su rubro, por lo que no se presentan como coincidencia exacta de {rubroSolicitado || RUBRO_LABELS[activeCategory]}.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {registrosRubroNoEspecificado.map((op) => (
                  <div
                    key={`unspec-${op.negocio_id}-${op.servicio_id || 0}`}
                    className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1322] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {isSafePhotoUrl(op.foto_url) ? (
                        <img
                          src={op.foto_url || ''}
                          alt={op.es_negocio ? op.negocio_nombre : op.titulo}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover border border-black/10 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-white/5 flex items-center justify-center text-[#516478] shrink-0">
                          <ImageIcon className="w-5 h-5 opacity-50" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">
                          Rubro no especificado
                        </p>
                        <p className="text-sm font-bold text-[#0B2538] dark:text-white truncate">
                          {op.es_negocio ? op.negocio_nombre : op.titulo}
                        </p>
                        <p className="text-xs text-[#516478] dark:text-slate-400 truncate">
                          {op.negocio_nombre} · {op.descripcion}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenBusinessChat && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenBusinessChat(op.negocio_id, op.negocio_nombre, {
                              titulo: op.titulo,
                              precioCentavos: op.precio_centavos,
                              fotoUrl: op.foto_url || null,
                            })
                          }
                          className="min-h-[36px] px-2.5 rounded-xl bg-[#07C160] text-white text-xs font-bold inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openCatalogItemOrBusiness(op)}
                        className="min-h-[36px] px-3.5 rounded-xl border border-slate-300 dark:border-white/20 text-xs font-mono-tabular font-bold text-[#0B2538] dark:text-white shrink-0"
                      >
                        {op.es_negocio ? 'Ver' : formatSoles(op.precio_centavos)}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Regla 5: Alternativas aparte de otros rubros cuando no hubo resultados exactos */}
          {alternativasOtrosRubros.length > 0 && (
            <div className="rounded-3xl border border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/20 p-5 space-y-3">
              <div>
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-md bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200">
                  Alternativas aparte en otros rubros ({alternativasOtrosRubros.length})
                </span>
                <p className="text-xs text-[#516478] dark:text-slate-300 mt-1">
                  Se muestran por separado al no haber resultados exactos en {rubroSolicitado || RUBRO_LABELS[activeCategory]}. No pertenecen al mismo sector.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {alternativasOtrosRubros.map((op) => (
                  <div
                    key={`other-${op.negocio_id}-${op.servicio_id || 0}`}
                    className="rounded-2xl border border-indigo-200/70 dark:border-white/10 bg-white dark:bg-[#0D1322] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {isSafePhotoUrl(op.foto_url) ? (
                        <img
                          src={op.foto_url || ''}
                          alt={op.titulo}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover border border-black/10 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-indigo-100/70 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 shrink-0">
                          <ImageIcon className="w-5 h-5 opacity-60" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[10px] font-extrabold uppercase text-indigo-700 dark:text-indigo-300">
                          Otro rubro: {op.rubro_etiqueta || RUBRO_LABELS[op.categoria]}
                        </p>
                        <p className="text-sm font-bold text-[#0B2538] dark:text-white truncate">
                          {op.titulo}
                        </p>
                        <p className="text-xs text-[#516478] dark:text-slate-400 truncate">
                          {op.negocio_nombre} · {op.zona || 'Cusco'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenBusinessChat && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenBusinessChat(op.negocio_id, op.negocio_nombre, {
                              titulo: op.titulo,
                              precioCentavos: op.precio_centavos,
                              fotoUrl: op.foto_url || null,
                            })
                          }
                          className="min-h-[36px] px-2.5 rounded-xl bg-[#07C160] text-white text-xs font-bold inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openCatalogItemOrBusiness(op)}
                        className="min-h-[36px] px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-mono-tabular font-bold shrink-0"
                      >
                        {formatSoles(op.precio_centavos)}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* SUBVISTA: DIVISAS */}
      {subTab === 'DIVISAS' && (
        <section className="rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121620] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                Mesa de Cambio & Tasas Preferenciales
              </h2>
              <p className="text-xs sm:text-sm text-[#6A717E] dark:text-[#98A0AD]">
                Reserva tu tipo de cambio y obtén un código garantizado de retiro en ventanilla
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDivisaOp('COMPRA')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border ${
                  divisaOp === 'COMPRA'
                    ? 'bg-[#14213D] text-white border-[#14213D] dark:bg-[#D4AF37] dark:text-[#0B0E14] dark:border-[#D4AF37]'
                    : 'border-black/15 dark:border-white/15'
                }`}
              >
                Vender Divisa (Recibes S/)
              </button>
              <button
                type="button"
                onClick={() => setDivisaOp('VENTA')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border ${
                  divisaOp === 'VENTA'
                    ? 'bg-[#14213D] text-white border-[#14213D] dark:bg-[#D4AF37] dark:text-[#0B0E14] dark:border-[#D4AF37]'
                    : 'border-black/15 dark:border-white/15'
                }`}
              >
                Comprar Divisa
              </button>
            </div>
          </div>

          {isDocValid && docVerificado && clienteTelefono.trim().length >= 6 && !showEditCustomerData ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
              <input
                type="number"
                min="10"
                value={divisaMonto}
                onChange={(e) => setDivisaMonto(e.target.value)}
                placeholder="Monto en USD / EUR"
                className="min-h-[44px] px-4 rounded-xl border border-[#2563EB]/30 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm font-mono-tabular"
              />
              <div className="min-h-[44px] px-4 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/8 flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-emerald-700 dark:text-emerald-300 font-semibold">
                  ✓ {clienteNombre} · {docVerificado.tipo} {docVerificado.numero} · {clienteTelefono}
                </span>
                <button
                  type="button"
                  onClick={() => setShowEditCustomerData(true)}
                  className="text-[11px] font-bold text-[#2563EB] dark:text-[#06B6D4] underline shrink-0"
                >
                  Cambiar
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <input
                type="number"
                min="10"
                value={divisaMonto}
                onChange={(e) => setDivisaMonto(e.target.value)}
                placeholder="Monto en USD / EUR"
                className="min-h-[44px] px-4 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm font-mono-tabular"
              />
              <input
                type="text"
                value={clienteNombre}
                onChange={(e) => setClienteNombre(e.target.value)}
                placeholder="Tu nombre completo"
                className="min-h-[44px] px-4 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
              />
              <input
                type="tel"
                value={clienteTelefono}
                onChange={(e) => setClienteTelefono(e.target.value)}
                placeholder="WhatsApp (+51...)"
                className="min-h-[44px] px-4 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
              />
            </div>
          )}

          {divisaLockCode && (
            <div className="rounded-2xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#9A7B2C] dark:text-[#E5C158]">
                  Tasa bloqueada por 60 minutos
                </p>
                <p className="font-mono-tabular text-xl font-semibold">
                  Código: {divisaLockCode.codigo_retiro}
                </p>
              </div>
              <p className="font-mono-tabular text-lg font-semibold">
                Recibes: S/ {divisaLockCode.monto_destino_pen.toFixed(2)}
              </p>
            </div>
          )}

          {!isDocValid && (
            <div className="rounded-2xl border border-amber-500/45 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
              <span>
                <strong>Documento Obligatorio:</strong> valida tu DNI, RUC o documento de extranjero antes de bloquear una tasa.
              </span>
              <button
                type="button"
                onClick={() => onRequestIdentityGate?.()}
                className="px-3 py-1.5 rounded-xl bg-amber-500 text-[#0B0E14] font-bold"
              >
                Identificar Titular
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {divisas.map((r) => {
              const rate = divisaOp === 'COMPRA' ? r.tasa_compra : r.tasa_venta;
              const est = ((Number(divisaMonto) || 0) * rate).toFixed(2);
              return (
                <div
                  key={r.id}
                  className="rounded-2xl border border-black/10 dark:border-white/10 p-5 flex items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <p className="text-xs text-[#6A717E] dark:text-[#98A0AD]">
                      {r.negocio_nombre} · {r.zona}
                    </p>
                    <p className="font-display text-2xl font-semibold">
                      {r.moneda_origen} / {r.moneda_destino}
                    </p>
                    <p className="text-xs font-mono-tabular text-[#6A717E] dark:text-[#98A0AD]">
                      Compra {r.tasa_compra.toFixed(3)} · Venta {r.tasa_venta.toFixed(3)}
                    </p>
                  </div>
                  <div className="text-right space-y-2">
                    <p className="font-mono-tabular text-lg font-semibold">S/ {est}</p>
                    <button
                      type="button"
                      disabled={!isDocValid}
                      onClick={() => handleLockRate(r)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#14213D] dark:bg-[#D4AF37] text-white dark:text-[#0B0E14] text-xs font-semibold whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {isDocValid ? 'Bloquear tasa' : 'Valida DNI/RUC'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SUBVISTA: BUTACAS INTERPROVINCIALES & VAN TURÍSTICA VINICUNCA */}
      {subTab === 'BUTACAS' && (() => {
        const vinicuncaRoute: SeatRoute = {
          id: 999,
          negocio_id: 3,
          negocio_nombre:
            tourPackage === 'DIRECTO'
              ? 'Transportes Cordillera Andina'
              : "Q'eswachaka Perú Tours",
          codigo_ruta: 'TOUR-VINICUNCA-15',
          ruta: 'Tour: Montaña de 7 Colores (Vinicunca)',
          unidad: 'Van Turística Panorámica · 15 Asientos',
          salida_at: 'Diario · 04:30 AM',
          precio_centavos: tourPackage === 'DIRECTO' ? 4500 : 8500,
          total_asientos: 14,
          asientos_ocupados: vinicuncaOcupados,
        };
        const allRoutes = [vinicuncaRoute, ...rutasButacas];
        const activeRoute =
          allRoutes.find((r) => r.id === (selectedSeatRoute?.id ?? 999)) || vinicuncaRoute;

        const seatLabel = (num: number): string => {
          if (num === 1) return 'Copiloto Panorámico';
          if (num >= 11) return 'Fila Trasera (4 asientos)';
          if (num === 2 || num === 5 || num === 8) return 'Ventana Izquierda';
          if (num === 3 || num === 6 || num === 9) return 'Pasillo / Medio';
          return 'Ventana Derecha';
        };

        return (
          <section className="rounded-3xl chuspa-paper-card text-[#1C252C] p-6 sm:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.16em] text-[#8A6820] font-bold">
                  Cotizador Turístico & Mapa de Cabina en Tiempo Real
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C252C] mt-1">
                  Reserva de Butacas VIP & Tours Cusco
                </h2>
                <p className="text-xs sm:text-sm text-[#5A6570]">
                  Compara operador directo vs agencia completa y elige tu asiento exacto (Ventana / Pasillo).
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs bg-[#FAF8F5] border border-[#E6DFD3] px-3.5 py-2 rounded-xl">
                <span className="flex items-center gap-1.5 text-[#15803D] font-semibold">
                  <span className="w-3 h-3 rounded-sm bg-emerald-100 border border-[#15803D]" /> Libre
                </span>
                <span className="flex items-center gap-1.5 text-[#8A6820] font-semibold">
                  <span className="w-3 h-3 rounded-sm bg-[#F5C400] border border-[#D9AA00]" /> Tu Elección
                </span>
                <span className="flex items-center gap-1.5 text-[#5A6570] font-semibold">
                  <span className="w-3 h-3 rounded-sm bg-[#E2DDD3]" /> Ocupado
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  setTourPackage('DIRECTO');
                  setSelectedSeatRoute(vinicuncaRoute);
                  setSelectedSeatNum(null);
                }}
                className={`rounded-2xl border p-4 text-left transition-all chuspa-tactile-btn ${
                  tourPackage === 'DIRECTO' && activeRoute.id === 999
                    ? 'border-[#15803D] bg-[#F2FBF5] ring-2 ring-[#15803D]/25'
                    : 'border-[#E6DFD3] bg-[#FDFBF7] hover:border-[#C5B9A3]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#15803D]">
                    Solo Traslado Directo
                  </span>
                  <span className="font-mono-tabular text-xl font-black text-[#15803D]">
                    S/ 45.00
                  </span>
                </div>
                <p className="font-display text-lg font-bold text-[#1C252C] mt-2">
                  Transportes Cordillera Andina
                </p>
                <p className="text-xs text-[#5A6570] mt-0.5">
                  Ida y vuelta Plaza Regocijo ⇄ Cusipata · Van Sprinter reclinable · Ideal si llevas equipo propio.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTourPackage('AGENCY');
                  setSelectedSeatRoute(vinicuncaRoute);
                  setSelectedSeatNum(null);
                }}
                className={`rounded-2xl border p-4 text-left transition-all chuspa-tactile-btn ${
                  tourPackage === 'AGENCY' && activeRoute.id === 999
                    ? 'border-[#04334B] bg-[#FFFDF4] ring-2 ring-[#F5C400]/70'
                    : 'border-[#E6DFD3] bg-[#FDFBF7] hover:border-[#C5B9A3]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#8A6820]">
                    Full Agency Todo Incluido
                  </span>
                  <span className="font-mono-tabular text-xl font-black text-[#04334B]">
                    S/ 85.00
                  </span>
                </div>
                <p className="font-display text-lg font-bold text-[#1C252C] mt-2">
                  Q&apos;eswachaka Perú Tours
                </p>
                <p className="text-xs text-[#5A6570] mt-0.5">
                  Transporte VIP + Desayuno buffet + Almuerzo andino + Guía oficial + Bastones y oxígeno.
                </p>
              </button>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {allRoutes.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedSeatRoute(r);
                    setSelectedSeatNum(null);
                  }}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-left text-xs transition-colors ${
                    activeRoute.id === r.id
                      ? 'border-[#04334B] bg-[#FFFDF4] text-[#04334B] font-bold'
                      : 'border-[#E6DFD3] bg-[#FAF8F5] text-[#5A6570] hover:border-[#C5B9A3]'
                  }`}
                >
                  <div className="font-bold text-[#1C252C]">{r.ruta}</div>
                  <div className="font-mono-tabular text-[11px]">
                    {r.codigo_ruta} · {r.salida_at} · {formatSoles(r.precio_centavos)}
                  </div>
                </button>
              ))}
            </div>

            {seatSuccess && (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-[#15803D] font-bold uppercase">
                    ✓ Butaca apartada con garantía
                  </p>
                  <p className="text-sm font-bold text-[#1C252C]">
                    {seatSuccess.nota || `Ruta ${seatSuccess.codigo_ruta}`} · Asiento #{seatSuccess.asiento_numero}
                  </p>
                </div>
                <div className="font-mono-tabular text-xl font-black text-[#04334B] bg-white px-4 py-2 rounded-xl border border-emerald-300">
                  PIN Abordaje: {seatSuccess.cliente_pin}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-6 rounded-3xl border border-[#E6DFD3] p-5 bg-[#FAF8F5] space-y-4">
                <div className="flex items-center justify-between text-xs text-[#5A6570] font-medium">
                  <span>{activeRoute.unidad}</span>
                  <span className="font-mono-tabular font-bold text-[#04334B]">
                    {activeRoute.total_asientos - activeRoute.asientos_ocupados.length} libres
                  </span>
                </div>

                {activeRoute.id === 999 ? (
                  <div className="max-w-xs mx-auto space-y-2.5 border border-[#D5CBB8] rounded-3xl p-4 bg-white shadow-xs">
                    <div className="grid grid-cols-4 gap-2 pb-2.5 border-b border-[#E6DFD3]">
                      <div className="col-span-2 h-12 rounded-xl bg-[#FAF8F5] border border-[#E6DFD3] flex items-center justify-center text-[11px] font-bold text-[#5A6570]">
                        Chofer
                      </div>
                      <div className="flex items-center justify-center text-[10px] font-semibold text-[#5A6570]">
                        Guía
                      </div>
                      {[1].map((num) => {
                        const occupied = activeRoute.asientos_ocupados.includes(num);
                        const chosen = selectedSeatNum === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            disabled={occupied}
                            onClick={() => setSelectedSeatNum(num)}
                            className={`h-12 rounded-xl font-mono-tabular text-xs font-bold border transition-all ${
                              occupied
                                ? 'bg-[#ECE6DA] border-[#D5CBB8] text-[#8A949E] cursor-not-allowed line-through'
                                : chosen
                                ? 'bg-[#F5C400] border-[#D9AA00] text-[#04334B] scale-105'
                                : 'bg-emerald-50 border-emerald-400 text-[#15803D] hover:bg-emerald-100'
                            }`}
                          >
                            #{num}
                          </button>
                        );
                      })}
                    </div>

                    {[
                      [2, 3, 4],
                      [5, 6, 7],
                      [8, 9, 10],
                    ].map((row, rIdx) => (
                      <div key={rIdx} className="grid grid-cols-4 gap-2 items-center">
                        {[row[0]].map((num) => {
                          const occupied = activeRoute.asientos_ocupados.includes(num);
                          const chosen = selectedSeatNum === num;
                          return (
                            <button
                              key={num}
                              type="button"
                              disabled={occupied}
                              onClick={() => setSelectedSeatNum(num)}
                              className={`h-12 rounded-xl font-mono-tabular text-xs font-bold border transition-all ${
                                occupied
                                  ? 'bg-[#ECE6DA] border-[#D5CBB8] text-[#8A949E] cursor-not-allowed line-through'
                                  : chosen
                                  ? 'bg-[#F5C400] border-[#D9AA00] text-[#04334B] scale-105'
                                  : 'bg-emerald-50 border-emerald-400 text-[#15803D] hover:bg-emerald-100'
                              }`}
                            >
                              #{num}
                            </button>
                          );
                        })}
                        <div className="text-center text-[9px] font-bold tracking-widest text-[#8A949E]">
                          PASILLO
                        </div>
                        {row.slice(1).map((num) => {
                          const occupied = activeRoute.asientos_ocupados.includes(num);
                          const chosen = selectedSeatNum === num;
                          return (
                            <button
                              key={num}
                              type="button"
                              disabled={occupied}
                              onClick={() => setSelectedSeatNum(num)}
                              className={`h-12 rounded-xl font-mono-tabular text-xs font-bold border transition-all ${
                                occupied
                                  ? 'bg-[#ECE6DA] border-[#D5CBB8] text-[#8A949E] cursor-not-allowed line-through'
                                  : chosen
                                  ? 'bg-[#F5C400] border-[#D9AA00] text-[#04334B] scale-105'
                                  : 'bg-emerald-50 border-emerald-400 text-[#15803D] hover:bg-emerald-100'
                              }`}
                            >
                              #{num}
                            </button>
                          );
                        })}
                      </div>
                    ))}

                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#E6DFD3]">
                      {[11, 12, 13, 14].map((num) => {
                        const occupied = activeRoute.asientos_ocupados.includes(num);
                        const chosen = selectedSeatNum === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            disabled={occupied}
                            onClick={() => setSelectedSeatNum(num)}
                            className={`h-12 rounded-xl font-mono-tabular text-xs font-bold border transition-all ${
                              occupied
                                ? 'bg-[#ECE6DA] border-[#D5CBB8] text-[#8A949E] cursor-not-allowed line-through'
                                : chosen
                                ? 'bg-[#F5C400] border-[#D9AA00] text-[#04334B] scale-105'
                                : 'bg-emerald-50 border-emerald-400 text-[#15803D] hover:bg-emerald-100'
                            }`}
                          >
                            #{num}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-3">
                    {Array.from({ length: activeRoute.total_asientos }, (_, i) => i + 1).map(
                      (num) => {
                        const occupied = activeRoute.asientos_ocupados.includes(num);
                        const chosen = selectedSeatNum === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            disabled={occupied}
                            onClick={() => setSelectedSeatNum(num)}
                            className={`min-h-[48px] rounded-xl font-mono-tabular text-xs font-bold border transition-colors ${
                              occupied
                                ? 'bg-[#ECE6DA] border-[#D5CBB8] text-[#8A949E] cursor-not-allowed line-through'
                                : chosen
                                ? 'bg-[#F5C400] border-[#D9AA00] text-[#04334B]'
                                : 'bg-white border-[#D5CBB8] text-[#1C252C] hover:border-[#04334B]'
                            }`}
                          >
                            #{num}
                          </button>
                        );
                      }
                    )}
                  </div>
                )}
              </div>

              <form onSubmit={handleReserveSeat} className="lg:col-span-6 space-y-4">
                <div className="rounded-2xl chuspa-ticket-card p-4 space-y-1">
                  <span className="text-[11px] uppercase tracking-wider text-[#8A6820] font-bold">
                    Resumen de Butaca
                  </span>
                  <p className="text-sm font-bold text-[#1C252C]">
                    {selectedSeatNum
                      ? `Asiento #${selectedSeatNum} (${activeRoute.id === 999 ? seatLabel(selectedSeatNum) : 'VIP Sprinter'}) · ${formatSoles(activeRoute.precio_centavos)}`
                      : 'Toca un asiento libre en verde en el mapa de cabina'}
                  </p>
                </div>
                <div
                  className={`rounded-2xl border p-3.5 text-xs flex items-center justify-between gap-2 ${
                    isDocValid && docVerificado
                      ? 'border-emerald-300 bg-emerald-50 text-[#15803D]'
                      : 'border-amber-300 bg-[#FFFDF4] text-[#8A6820]'
                  }`}
                >
                  <span className="font-semibold">
                    {isDocValid && docVerificado
                      ? `✓ Titular registrado: ${clienteNombre} · ${docVerificado.tipo} ${docVerificado.numero}${
                          clienteTelefono ? ` · ${clienteTelefono}` : ''
                        }`
                      : 'Obligatorio: valida tu DNI, RUC o Pasaporte para reservar butaca.'}
                  </span>
                  {!isDocValid ? (
                    <button
                      type="button"
                      onClick={() => onRequestIdentityGate?.()}
                      className="px-3 py-1.5 rounded-lg bg-[#F5C400] text-[#04334B] font-bold shrink-0"
                    >
                      Validar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowEditCustomerData((v) => !v)}
                      className="text-xs font-bold text-[#04334B] underline shrink-0"
                    >
                      {showEditCustomerData ? 'Listo' : 'Cambiar'}
                    </button>
                  )}
                </div>
                {(!isDocValid || clienteTelefono.trim().length < 6 || showEditCustomerData) && (
                  <>
                    <input
                      type="text"
                      required
                      value={clienteNombre}
                      onChange={(e) => setClienteNombre(e.target.value)}
                      placeholder="Nombre completo del pasajero"
                      className="w-full min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] bg-white text-sm text-[#1C252C]"
                    />
                    <input
                      type="tel"
                      required
                      value={clienteTelefono}
                      onChange={(e) => setClienteTelefono(e.target.value)}
                      placeholder="WhatsApp (+51...)"
                      className="w-full min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] bg-white text-sm text-[#1C252C]"
                    />
                  </>
                )}
                <button
                  type="submit"
                  disabled={!selectedSeatNum || !isDocValid}
                  onClick={() => {
                    if (!selectedSeatRoute) setSelectedSeatRoute(activeRoute);
                  }}
                  className="w-full min-h-[50px] rounded-xl bg-[#F5C400] hover:bg-[#E2B400] border border-[#D9AA00] text-[#04334B] text-xs font-extrabold uppercase tracking-wider chuspa-tactile-btn disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {!isDocValid
                    ? 'Valida DNI/RUC del titular para apartar'
                    : 'Apartar Butaca con PIN de Garantía'}
                </button>
              </form>
            </div>
          </section>
        );
      })()}

      {subTab === 'BODEGA' && (
        <BodegaMinimarketModule
          customerDoc={sharedCustomerDoc}
          onCustomerDocVerified={handleSharedDocSynced}
        />
      )}
      {subTab === 'OFICIOS' && (
        <OficiosModule
          customerDoc={sharedCustomerDoc}
          onCustomerDocVerified={handleSharedDocSynced}
        />
      )}
      {subTab === 'CAMPO' && (
        <CampoDirectoModule
          customerDoc={sharedCustomerDoc}
          onCustomerDocVerified={handleSharedDocSynced}
        />
      )}
      {subTab === 'DESPACHO' && <EmergencyDispatchCenter />}

      {/* MODAL DE PRODUCTOS DE UN ESTABLECIMIENTO SELECCIONADO */}
      {selectedBusinessDrawer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Productos de ${selectedBusinessDrawer.negocio_nombre}`}
          className="fixed inset-0 z-[115] bg-[#1C252C]/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl chuspa-paper-card p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#8A6820]">
                  {selectedBusinessDrawer.zona || 'Cusco'} ·{' '}
                  {selectedBusinessDrawer.horario || 'Horario verificado'}
                </p>
                <h3 className="font-display text-2xl font-bold text-[#1C252C]">
                  {selectedBusinessDrawer.negocio_nombre}
                </h3>
                <p className="text-xs text-[#5A6570] mt-1">
                  {selectedBusinessDrawer.descripcion}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onOpenBusinessChat && (
                  <button
                    type="button"
                    onClick={() => {
                      const bizId = selectedBusinessDrawer.negocio_id;
                      const bizName = selectedBusinessDrawer.negocio_nombre;
                      setSelectedBusinessDrawer(null);
                      onOpenBusinessChat(bizId, bizName);
                    }}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-xs font-bold inline-flex items-center gap-1.5 chuspa-tactile-btn"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Chat</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedBusinessDrawer(null)}
                  aria-label="Cerrar establecimiento"
                  className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D5CBB8] bg-white flex items-center justify-center text-[#5A6570] hover:text-[#1C252C]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2.5 pt-3 chuspa-ticket-divider">
              {allServicios
                .filter((s) => s.negocio_id === selectedBusinessDrawer.negocio_id)
                .map((srv) => (
                  <div
                    key={srv.id}
                    className="rounded-2xl chuspa-cream-card p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {isSafePhotoUrl(srv.foto_url) ? (
                          <img
                            src={srv.foto_url || ''}
                            alt={srv.nombre}
                            referrerPolicy="no-referrer"
                            className="w-14 h-14 rounded-xl object-cover border border-[#D5CBB8] shrink-0"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-xl bg-white border border-[#E6DFD3] flex items-center justify-center text-[#8A949E] shrink-0">
                            <ImageIcon className="w-5 h-5 opacity-60" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#1C252C] truncate">{srv.nombre}</p>
                          <p className="text-xs text-[#5A6570] line-clamp-2">{srv.descripcion}</p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span className="text-sm font-mono-tabular font-extrabold text-[#04334B]">
                          {formatSoles(srv.precio_centavos)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {onOpenBusinessChat && (
                            <button
                              type="button"
                              onClick={() => {
                                const bizId = selectedBusinessDrawer.negocio_id;
                                const bizName = selectedBusinessDrawer.negocio_nombre;
                                setSelectedBusinessDrawer(null);
                                onOpenBusinessChat(bizId, bizName, {
                                  titulo: srv.nombre,
                                  precioCentavos: srv.precio_centavos,
                                  fotoUrl: srv.foto_url || null,
                                });
                              }}
                              className="min-h-[36px] px-2.5 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-xs font-bold inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Chat</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBusinessDrawer(null);
                              setSheetError(null);
                              setSelectedOption({
                                tipo: 'CATALOGO',
                                es_negocio: false,
                                servicio_id: srv.id,
                                negocio_id: selectedBusinessDrawer.negocio_id,
                                negocio_nombre: selectedBusinessDrawer.negocio_nombre,
                                categoria: srv.categoria,
                                titulo: srv.nombre,
                                descripcion: srv.descripcion,
                                foto_url: srv.foto_url || null,
                                zona: selectedBusinessDrawer.zona,
                                lat: selectedBusinessDrawer.lat,
                                lng: selectedBusinessDrawer.lng,
                                abierto_ahora: selectedBusinessDrawer.abierto_ahora,
                                horario: selectedBusinessDrawer.horario,
                                calificacion: selectedBusinessDrawer.calificacion,
                                distancia_km: selectedBusinessDrawer.distancia_km,
                                eta_min: srv.duracion_min,
                                stock: srv.stock,
                                precio_centavos: srv.precio_centavos,
                                mejor_precio: false,
                                disponible: true,
                                unidad_medida: srv.unidad_medida,
                                atributos: srv.atributos,
                              });
                              if (!isDocValid) {
                                notifyDocumentAlertIfNeeded(srv.nombre, false);
                              }
                            }}
                            className="min-h-[36px] px-3.5 rounded-xl bg-[#F5C400] hover:bg-[#E2B400] border border-[#D9AA00] text-[#04334B] text-xs font-extrabold chuspa-tactile-btn"
                          >
                            Pedir
                          </button>
                        </div>
                      </div>
                    </div>
                    {(srv.atributos || srv.unidad_medida) && (
                      <DynamicRubroFields
                        rubro={srv.categoria}
                        unidadMedida={srv.unidad_medida}
                        atributos={srv.atributos}
                      />
                    )}
                  </div>
                ))}
              {allServicios.filter((s) => s.negocio_id === selectedBusinessDrawer.negocio_id)
                .length === 0 && (
                <p className="text-xs text-[#5A6570] py-4 text-center">
                  Este establecimiento no tiene productos publicados en catálogo en este momento.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* HOJA DE CONFIRMACIÓN DE PEDIDO */}
      {selectedOption && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar solicitud"
          className="fixed inset-0 z-[120] bg-[#1C252C]/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl chuspa-paper-card p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <PerforatedTicketSummary
                  title={selectedOption.titulo}
                  businessName={selectedOption.negocio_nombre}
                  categoryLabel={RUBRO_LABELS[selectedOption.categoria]}
                  totalCentavos={selectedOption.precio_centavos}
                  lines={[
                    {
                      label: 'Entrega / Duración estimada',
                      value: `${selectedOption.eta_min} min`,
                    },
                    ...(selectedOption.unidad_medida
                      ? [{ label: 'Presentación', value: `Por ${selectedOption.unidad_medida}` }]
                      : []),
                    { label: 'Método seleccionado', value: metodoPago },
                  ]}
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedOption(null)}
                aria-label="Cerrar"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D5CBB8] bg-white flex items-center justify-center text-[#5A6570] hover:text-[#1C252C] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedOption.atributos && (
              <DynamicRubroFields
                rubro={selectedOption.categoria}
                unidadMedida={selectedOption.unidad_medida}
                atributos={selectedOption.atributos}
              />
            )}

            {sheetError && (
              <div className="rounded-xl border border-[#C81E5B]/35 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-[#C81E5B]">
                {sheetError}
              </div>
            )}

            <form onSubmit={handleConfirmOrder} className="space-y-4">
              {selectedOption.tipo === 'TAXI' && (
                <div>
                  <label className="block text-xs font-semibold text-[#5A6570] mb-1">
                    Destino en Cusco
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      required
                      value={destino}
                      onChange={(e) => setDestino(e.target.value)}
                      placeholder="Ej: Aeropuerto Velasco Astete / Hotel Belmond"
                      className="w-full min-h-[44px] pl-4 pr-11 rounded-xl border border-[#D5CBB8] bg-white text-sm text-[#1C252C]"
                    />
                    <button
                      type="button"
                      onClick={() => handleVoiceCapture((txt) => setDestino(txt))}
                      aria-label="Dictar destino por voz"
                      className="absolute right-2 w-8 h-8 rounded-lg flex items-center justify-center text-[#5A6570] hover:text-[#04334B]"
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Datos del Titular: si ya ingresó con documento + WhatsApp al entrar, NO se vuelven a pedir */}
              {isDocValid && docVerificado && clienteTelefono.trim().length >= 6 && !showEditCustomerData ? (
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 flex items-start justify-between gap-3">
                  <div className="space-y-0.5 text-xs">
                    <p className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <BadgeCheck className="w-4 h-4 shrink-0" />
                      <span>
                        Titular registrado al ingreso ·{' '}
                        {selectedOption.tipo === 'TAXI'
                          ? 'Identidad de Pasajero'
                          : docVerificado.tipo === 'RUC'
                          ? 'Factura Electrónica'
                          : 'Boleta Electrónica'}
                      </span>
                    </p>
                    <p className="font-semibold text-[#14171F] dark:text-white">
                      {clienteNombre || docVerificado.nombre_completo}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[#555B66] dark:text-[#A3A9B5]">
                      {docVerificado.tipo}: {docVerificado.numero} · WhatsApp: {clienteTelefono}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEditCustomerData(true)}
                    className="text-[11px] font-bold text-[#2563EB] dark:text-[#06B6D4] underline shrink-0"
                  >
                    Cambiar datos
                  </button>
                </div>
              ) : (
                <>
                  <div
                    className={`rounded-2xl border p-3.5 space-y-2.5 ${
                      isDocValid
                        ? 'border-emerald-500/40 bg-emerald-500/8'
                        : 'border-amber-500/45 bg-amber-500/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] uppercase tracking-wider font-bold text-[#1E40AF] dark:text-[#06B6D4]">
                        {selectedOption.tipo === 'TAXI'
                          ? 'Identidad del Pasajero * (Sin facturación electrónica)'
                          : 'DNI (8), RUC (11) o Extranjero *'}
                      </span>
                      <div className="flex items-center gap-2">
                        {isDocValid && docVerificado ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            <BadgeCheck className="w-3.5 h-3.5" /> {docVerificado.tipo}{' '}
                            {selectedOption.tipo === 'TAXI'
                              ? 'Verificado'
                              : `· ${
                                  docVerificado.tipo === 'RUC'
                                    ? 'Factura Electrónica'
                                    : 'Boleta Electrónica'
                                }`}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            Obligatorio
                          </span>
                        )}
                        {showEditCustomerData && (
                          <button
                            type="button"
                            onClick={() => setShowEditCustomerData(false)}
                            className="text-[10px] font-bold text-[#2563EB] dark:text-[#06B6D4] underline"
                          >
                            Ocultar
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <select
                        value={docTipo}
                        onChange={(e) => {
                          setDocTipo(e.target.value as 'DNI' | 'RUC' | 'EXTRANJERO');
                          setDocVerificado(null);
                          setDocLookupError(null);
                        }}
                        className="min-h-[40px] px-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#121620] text-xs font-semibold"
                      >
                        <option value="DNI">DNI (8)</option>
                        <option value="RUC">RUC (11)</option>
                        <option value="EXTRANJERO">Extranjero</option>
                      </select>
                      <input
                        type="text"
                        required
                        inputMode={docTipo === 'EXTRANJERO' ? 'text' : 'numeric'}
                        maxLength={docTipo === 'DNI' ? 8 : docTipo === 'RUC' ? 11 : 20}
                        value={docNumero}
                        onChange={(e) => {
                          if (docTipo === 'EXTRANJERO') {
                            setDocNumero(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''));
                          } else {
                            const digits = e.target.value.replace(/\D/g, '');
                            setDocNumero(digits);
                            if (digits.length > 8 && docTipo !== 'RUC') setDocTipo('RUC');
                          }
                          setDocVerificado(null);
                          setDocLookupError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleVerifyCustomerDoc();
                          }
                        }}
                        placeholder={
                          docTipo === 'DNI'
                            ? 'Ej: 44556677'
                            : docTipo === 'RUC'
                            ? 'Ej: 20601234565'
                            : 'Pasaporte / CE'
                        }
                        className="flex-1 min-h-[40px] px-3 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#121620] text-xs font-mono-tabular"
                      />
                      <button
                        type="button"
                        onClick={() => void handleVerifyCustomerDoc()}
                        disabled={docLookupLoading}
                        className="min-h-[40px] px-3 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white text-xs font-bold whitespace-nowrap"
                      >
                        {docLookupLoading ? 'Validando...' : 'Validar'}
                      </button>
                    </div>
                    {selectedOption.tipo !== 'TAXI' && docTipo === 'RUC' && (
                      <input
                        type="text"
                        value={clienteDireccionFiscal}
                        onChange={(e) => setClienteDireccionFiscal(e.target.value)}
                        placeholder="Dirección fiscal SUNAT (se completa automáticamente)"
                        className="w-full min-h-[38px] px-3 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#121620] text-xs"
                      />
                    )}
                    {docLookupError && <p className="text-[11px] text-[#C81E5B]">{docLookupError}</p>}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[#6A717E] dark:text-[#98A0AD] mb-1">
                        {docTipo === 'RUC' ? 'Razón Social' : 'Nombre completo'}
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          required
                          value={clienteNombre}
                          onChange={(e) => setClienteNombre(e.target.value)}
                          placeholder="Camila Mendoza"
                          className="w-full min-h-[44px] pl-4 pr-10 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => handleVoiceCapture((txt) => setClienteNombre(txt))}
                          aria-label="Dictar nombre por voz"
                          className="absolute right-2 w-7 h-7 rounded-lg flex items-center justify-center text-[#6A717E] hover:text-[#2563EB]"
                        >
                          <Mic className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-[#6A717E] dark:text-[#98A0AD] mb-1">
                        WhatsApp (recibirás tu PIN)
                      </label>
                      <input
                        type="tel"
                        required
                        value={clienteTelefono}
                        onChange={(e) => setClienteTelefono(e.target.value)}
                        placeholder="+51984123456"
                        className="w-full min-h-[44px] px-4 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="space-y-2.5">
                <label className="block text-xs text-[#6A717E] dark:text-[#98A0AD] mb-1.5">
                  Método de pago al concretar
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {(['Yape', 'Plin', 'TAPP', 'Efectivo', 'Tarjeta'] as MetodoPago[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setMetodoPago(m);
                        setSheetError(null);
                      }}
                      className={`min-h-[44px] rounded-xl text-xs font-medium border transition-colors ${
                        metodoPago === m
                          ? 'bg-[#14213D] text-white border-[#14213D] dark:bg-[#D4AF37] dark:text-[#0B0E14] dark:border-[#D4AF37]'
                          : 'border-black/15 dark:border-white/15 text-[#555B66] dark:text-[#A3A9B5]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <YapePlinTransferCheckoutBox
                  metodoPago={metodoPago}
                  amountCentavos={selectedOption.precio_centavos}
                  negocioNombre={selectedOption.negocio_nombre}
                  negocioPagoConfig={selectedPagoConfig}
                  phone={pagoTelefono}
                  onPhoneChange={setPagoTelefono}
                  approvalCode={pagoCodigoAprobacion}
                  onApprovalCodeChange={setPagoCodigoAprobacion}
                  payerTappId={payerTappId}
                  onPayerTappIdChange={setPayerTappId}
                  transferConfirmed={transferConfirmed}
                  onTransferConfirmedChange={setTransferConfirmed}
                  compact
                />
              </div>

              <div>
                <label className="block text-xs text-[#6A717E] dark:text-[#98A0AD] mb-1">
                  Código de promotor o concierge (opcional)
                </label>
                <input
                  type="text"
                  value={promotorCodigo}
                  onChange={(e) => setPromotorCodigo(e.target.value)}
                  placeholder="Ej: CUSCOVIP"
                  className="w-full min-h-[44px] px-4 rounded-xl border border-black/15 dark:border-white/15 bg-[#F8F7F4] dark:bg-[#0B0E14] text-sm uppercase font-mono-tabular"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedOption(null)}
                  className="flex-1 min-h-[48px] rounded-xl border border-black/15 dark:border-white/15 text-sm font-medium text-[#555B66] dark:text-[#B4BAC4] hover:bg-black/5 dark:hover:bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingOrder || docLookupLoading || !isDocValid}
                  className="flex-1 min-h-[48px] rounded-xl bg-[#14213D] dark:bg-[#D4AF37] text-white dark:text-[#0B0E14] text-sm font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submittingOrder
                    ? 'Enviando...'
                    : !isDocValid
                    ? 'Valida DNI/RUC'
                    : 'Confirmar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {sosOpen && (
        <SosActiveModalCard
          onClose={() => setSosOpen(false)}
          onOpenDispatchCenter={() => setSubTab('DESPACHO')}
          coords={coords}
          onRefreshGps={requestGps}
          defaultNombre={clienteNombre}
          defaultTelefono={customerDoc?.whatsapp || clienteTelefono}
          defaultDoc={sharedCustomerDoc || customerDoc}
        />
      )}
    </div>
  );
};
