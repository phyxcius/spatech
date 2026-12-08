import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BadgeCheck,
  BedDouble,
  CarFront,
  Compass,
  Hotel,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  Mic,
  Pill,
  Plane,
  PlaneLanding,
  Send,
  ShieldAlert,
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
import { apiFetch, speakSpanish, subscribeSpeechCadence } from '../lib/api.ts';
import { subscribeFirebaseRtdbPath } from '../lib/firebaseRtdb.ts';
import { subscribeAvatarSpeech } from '../lib/heygenAvatar.ts';
import { useI18n } from '../lib/i18n.tsx';
import { isSafePhotoUrl } from '../lib/imageUpload.ts';
import { emitCenterNotification } from '../lib/notifications.ts';
import {
  playArcadeMenuConfirm,
  playArcadeMenuWhoosh,
} from '../lib/notificationSounds.ts';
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
  type ReservableDateKey,
  type ReservableShiftKey,
  type ReservableUnit,
  type Rubro,
  type ServicioCatalogo,
  type SharedCustomerDoc,
} from '../types.ts';
import {
  AERIAL_DATE_OPTIONS,
  AERIAL_SHIFT_OPTIONS,
  buildSeedReservableUnits,
  conciergeOpcionesToReservableUnits,
  generateRoomsForHotel,
  generateSeatsForVehicle,
  generateSlotsForService,
  inferAerialTypeFilterFromQuery,
  inferRoomTypeFilterFromQuery,
  mergeDirectoryAndRoutesIntoReservables,
  reservableUnitsToConciergeOpciones,
  type AerialTypeFilter,
  type RoomTypeFilter,
} from '../lib/reservableUnits.ts';
import { AerialSkyReservationMap } from './AerialSkyReservationMap.tsx';
import { ReservableResourceModal } from './ReservableResourceModal.tsx';
import {
  EmergencyDispatchCenter,
  readPersistedActiveSosTicket,
  SosActiveModalCard,
  writePersistedActiveSosTicket,
  type ActiveSosTicketSummary,
  type EmergencyItem,
} from './DispatchAndRouteModules.tsx';
import { GenerativeBentoFlipcards } from './GenerativeBentoFlipcards.tsx';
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
import { RevolutSwitcherBar, type SwitcherCardItem } from './RevolutMerchantSwitcher.tsx';
import { DynamicRubroFields, PerforatedTicketSummary } from './DynamicRubroFields.tsx';
import { TaxiInDriveFlow } from './TaxiInDriveFlow.tsx';
import { BookingCuscoHub } from './BookingCuscoHub.tsx';
import type { Cusco3DLandmarkAction, Cusco3DScenarioId } from './cusco3d/cusco3dModels.ts';
import { GoogleEarthExplorerModal } from './GoogleEarthExplorerModal.tsx';
import type { BookingPillarTab } from '../lib/bookingTourismCatalog.ts';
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
  openVoiceSignal?: number;
  initialCoords?: { lat: number; lng: number; gpsVerificado?: boolean } | null;
  externalPromptSignal?: { seq: number; query: string; categoria?: Rubro } | null;
  openBusinessCatalogSignal?: { seq: number; negocioId: number } | null;
  earthPlanetSignal?: { seq: number; planet: Cusco3DLandmarkAction } | null;
  onOpenBusinessChat?: (
    negocioId: number,
    negocioName: string,
    product?: { titulo: string; precioCentavos: number; fotoUrl?: string | null }
  ) => void;
  onStaticHomeChange?: (isStaticHome: boolean) => void;
  on3DScenarioChange?: (scenario: Cusco3DScenarioId) => void;
}

type ClientTab =
  | 'CONCIERGE'
  | 'BOOKING_HUB'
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
  openVoiceSignal = 0,
  initialCoords = null,
  externalPromptSignal = null,
  openBusinessCatalogSignal = null,
  earthPlanetSignal = null,
  onOpenBusinessChat,
  onStaticHomeChange,
  on3DScenarioChange,
}) => {
  const [activeEarthPlanet, setActiveEarthPlanet] = useState<Cusco3DLandmarkAction | null>(null);
  const [skyPlanetContext, setSkyPlanetContext] = useState<{
    seq: number;
    planet: Cusco3DLandmarkAction;
    label: string;
    ctaLabel: string | null;
    focusCenter: { lat: number; lng: number } | null;
  } | null>(null);

  useEffect(() => {
    if (!earthPlanetSignal || earthPlanetSignal.seq <= 0) return;
    const p = earthPlanetSignal.planet;
    setActiveEarthPlanet(null);
    setButacasViewMode('AERIAL');
    setSubTab('BUTACAS');

    if (p === 'ALOJAMIENTO') {
      setAerialTypeFilter('hotel');
      setAerialRoomFilter('all');
      setAerialRadiusKm(10);
      setSkyPlanetContext({
        seq: earthPlanetSignal.seq,
        planet: p,
        label: 'Planeta Alojamiento · Sky View',
        ctaLabel: 'Catálogo Booking Hoteles',
        focusCenter: null,
      });
    } else if (p === 'VUELOS') {
      setAerialTypeFilter('all');
      setAerialRoomFilter('all');
      setAerialRadiusKm(10);
      setSkyPlanetContext({
        seq: earthPlanetSignal.seq,
        planet: p,
        label: 'Aeropuerto CUZ · Vuelos Sky',
        ctaLabel: 'Comparador Vuelos LIM ↔ CUZ',
        focusCenter: { lat: -13.5357, lng: -71.9388 },
      });
    } else if (p === 'COCHES') {
      setAerialTypeFilter('sprinter_van');
      setAerialRoomFilter('all');
      setAerialRadiusKm(10);
      setSkyPlanetContext({
        seq: earthPlanetSignal.seq,
        planet: p,
        label: 'Planeta Alquiler 4x4 · Sky View',
        ctaLabel: 'Catálogo 4x4 & SUV Booking',
        focusCenter: null,
      });
    } else if (p === 'ATRACCIONES') {
      setAerialTypeFilter('service');
      setAerialRoomFilter('all');
      setAerialRadiusKm(25);
      setSkyPlanetContext({
        seq: earthPlanetSignal.seq,
        planet: p,
        label: 'Machu Picchu & Tours · Sky View',
        ctaLabel: 'Paquetes & Tours Machu Picchu',
        focusCenter: null,
      });
    } else if (p === 'TRASLADOS') {
      setAerialTypeFilter('sprinter_van');
      setAerialRoomFilter('all');
      setAerialRadiusKm(25);
      setSkyPlanetContext({
        seq: earthPlanetSignal.seq,
        planet: p,
        label: 'Traslados VIP · Sky View',
        ctaLabel: 'Ver Butacas & Traslados VIP',
        focusCenter: null,
      });
    } else if (p === 'TAXI') {
      setAerialTypeFilter('sprinter_van');
      setAerialRoomFilter('all');
      setAerialRadiusKm(5);
      setSkyPlanetContext({
        seq: earthPlanetSignal.seq,
        planet: p,
        label: 'Pedir Taxi · GPS Sky View',
        ctaLabel: 'Tarifa InDrive A→B',
        focusCenter: null,
      });
    } else if (p === 'COMERCIOS') {
      setAerialTypeFilter('all');
      setAerialRoomFilter('all');
      setAerialRadiusKm(10);
      setSkyPlanetContext({
        seq: earthPlanetSignal.seq,
        planet: p,
        label: 'Comercios Cusco · Sky View',
        ctaLabel: 'Ver Dynamic Flipcard',
        focusCenter: null,
      });
    } else {
      setAerialTypeFilter('all');
      setAerialRoomFilter('all');
      setAerialRadiusKm(10);
      setSkyPlanetContext({
        seq: earthPlanetSignal.seq,
        planet: p,
        label: 'Cusco 360° · Vista Sky',
        ctaLabel: null,
        focusCenter: null,
      });
    }
  }, [earthPlanetSignal?.seq]);
  const [subTab, setSubTab] = useState<ClientTab>(() => {
    try {
      const saved = window.sessionStorage.getItem('lachuspa_client_subtab_v1');
      if (
        saved === 'CONCIERGE' ||
        saved === 'BOOKING_HUB' ||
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
  const [bookingInitialTab, setBookingInitialTab] = useState<BookingPillarTab>('ALOJAMIENTO');
  const [bookingActiveTab, setBookingActiveTab] = useState<BookingPillarTab>('ALOJAMIENTO');
  const [bookingTabSeq, setBookingTabSeq] = useState(0);
  const [bookingInitialQuery, setBookingInitialQuery] = useState<string>('');
  const [conciergeMode, setConciergeMode] = useState<ConciergeMode>('SPHERE_IDLE');
  const [catalogForceMode, setCatalogForceMode] = useState<'AERIAL_SKY' | 'FLIPCARD' | 'BENTO_MAP'>('AERIAL_SKY');
  const [catalogViewSeq, setCatalogViewSeq] = useState(0);
  const [sphereExpanded, setSphereExpanded] = useState(false);
  const [liveVoiceMode, setLiveVoiceMode] = useState(false);
  const [voiceInputText, setVoiceInputText] = useState('');
  const speechRecRef = useRef<any>(null);

  useEffect(() => {
    onStaticHomeChange?.(subTab === 'CONCIERGE' && conciergeMode === 'SPHERE_IDLE');
  }, [subTab, conciergeMode, onStaticHomeChange]);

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
  const [speakReplies] = useState(true);
  const [lastResponseMs, setLastResponseMs] = useState<number | null>(null);
  const [replyText, setReplyText] = useState<string>(
    'Busca cualquier cosa. Desde un taxi o pedir una pizza o pollo a la brasa. Presiona el botón y habla.'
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
  const [tourismViewMode, setTourismViewMode] = useState<'COMPOSITOR' | 'MAPA_AGENCIAS'>('COMPOSITOR');
  const resultsSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!on3DScenarioChange) return;
    let next: Cusco3DScenarioId = 'HOME';
    if (subTab === 'BOOKING_HUB') {
      next = bookingActiveTab;
    } else if (subTab === 'BUTACAS') {
      next = 'MAPA_SKY';
    } else if (subTab === 'DESPACHO') {
      next = 'SOS';
    } else if (subTab === 'DIVISAS' || subTab === 'BODEGA' || subTab === 'OFICIOS' || subTab === 'CAMPO') {
      next = 'COMERCIOS';
    } else if (subTab === 'CONCIERGE') {
      if (conciergeMode === 'SPHERE_IDLE') next = 'HOME';
      else if (conciergeMode === 'TAXI_INDRIVE') next = 'TAXI';
      else if (conciergeMode === 'MARKET_MAP') next = 'MAPA_SKY';
      else if (conciergeMode === 'CATALOG') {
        if (activeCategory === 'TRANSPORTE') next = 'TAXI';
        else if (activeCategory === 'HOTEL') next = 'ALOJAMIENTO';
        else if (activeCategory === 'TURISMO') next = 'ATRACCIONES';
        else next = 'COMERCIOS';
      }
    }
    on3DScenarioChange(next);
  }, [subTab, conciergeMode, activeCategory, bookingActiveTab, on3DScenarioChange]);

  function scrollToResults() {
    window.setTimeout(() => {
      resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }
  const [selectedBusinessDrawer, setSelectedBusinessDrawer] = useState<ConciergeOpcion | null>(null);
  const [selectedCatalogKey, setSelectedCatalogKey] = useState<string | null>(null);
  const [showCatalogPriceTable, setShowCatalogPriceTable] = useState(false);
  const [showRoller, setShowRoller] = useState(false);
  const [showCoverFlow, setShowCoverFlow] = useState(false);
  const [requestedMarketItems, setRequestedMarketItems] = useState<RequestedMarketItem[]>(() =>
    parseMarketQuery('leche, atún y arroz')
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Hoja de confirmación para servicios generales
  const [selectedOption, setSelectedOption] = useState<ConciergeOpcion | null>(null);
  const [closingOptionAnim, setClosingOptionAnim] = useState<'idle' | 'out-left' | 'out-right'>('idle');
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

  // Butacas & Mapa Aéreo Sky View state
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
  const [butacasViewMode, setButacasViewMode] = useState<'AERIAL' | 'VINICUNCA'>('AERIAL');
  const [reservablesBase, setReservablesBase] = useState<ReservableUnit[]>(() =>
    buildSeedReservableUnits()
  );
  const [aerialTypeFilter, setAerialTypeFilter] = useState<AerialTypeFilter>('all');
  const [aerialRoomFilter, setAerialRoomFilter] = useState<RoomTypeFilter>('all');
  const [aerialRadiusKm, setAerialRadiusKm] = useState<number>(10);
  const [aerialDateFilter, setAerialDateFilter] = useState<ReservableDateKey>('today');
  const [aerialShiftFilter, setAerialShiftFilter] = useState<ReservableShiftKey>('all');
  const [aerialFleetSearchActive, setAerialFleetSearchActive] = useState(false);
  const [activeReservableUnit, setActiveReservableUnit] = useState<ReservableUnit | null>(null);
  const [preselectedRoomId, setPreselectedRoomId] = useState<string | null>(null);

  // SOS modal + persistencia en vivo de auxilio activo
  const { t } = useI18n();
  const [sosOpen, setSosOpen] = useState(false);
  const [activeSosTicket, setActiveSosTicket] = useState<ActiveSosTicketSummary | null>(() =>
    readPersistedActiveSosTicket()
  );

  useEffect(() => {
    const code = activeSosTicket?.codigo;
    if (!code || sosOpen) return;
    let active = true;
    const syncTicket = async () => {
      try {
        const res = await apiFetch<{ emergencias: EmergencyItem[] }>('/api/public/emergencias');
        if (!active) return;
        const match = (res.emergencias || []).find((e) => e.codigo === code);
        if (!match) return;
        setActiveSosTicket((prev) => {
          if (!prev || prev.codigo !== code) return prev;
          const next: ActiveSosTicketSummary = {
            ...prev,
            estado: match.estado,
            atendida_por: match.atendida_por || prev.atendida_por,
            unidad_lat: typeof match.unidad_lat === 'number' ? match.unidad_lat : prev.unidad_lat,
            unidad_lng: typeof match.unidad_lng === 'number' ? match.unidad_lng : prev.unidad_lng,
            distancia_km:
              typeof match.distancia_km === 'number' ? match.distancia_km : prev.distancia_km,
            eta_min: typeof match.eta_min === 'number' ? match.eta_min : prev.eta_min,
          };
          writePersistedActiveSosTicket(next);
          return next;
        });
      } catch {
        // silent poll
      }
    };
    void syncTicket();
    const timer = window.setInterval(syncTicket, 3500);
    const unsub = subscribeFirebaseRtdbPath('emergencias', syncTicket);
    return () => {
      active = false;
      window.clearInterval(timer);
      unsub();
    };
  }, [activeSosTicket?.codigo, sosOpen]);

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

    const fetchReservablesAndRoutes = () => {
      apiFetch<{ units?: ReservableUnit[] }>('/api/public/reservables')
        .then((res) => {
          if (Array.isArray(res?.units) && res.units.length > 0) {
            setReservablesBase(res.units);
          }
        })
        .catch(() => {});
      apiFetch<{ rutas?: SeatRoute[] }>('/api/public/butacas')
        .then((res) => {
          const rutas = Array.isArray(res?.rutas) ? res.rutas : [];
          setRutasButacas(rutas);
        })
        .catch(() => {});
    };
    fetchReservablesAndRoutes();
    const unsubReservables = subscribeFirebaseRtdbPath('reservables', fetchReservablesAndRoutes);
    const unsubButacas = subscribeFirebaseRtdbPath('butacas', fetchReservablesAndRoutes);
    return () => {
      unsubReservables();
      unsubButacas();
    };
  }, []);

  const aerialUnits = useMemo(
    () =>
      mergeDirectoryAndRoutesIntoReservables({
        baseUnits: reservablesBase,
        directorio,
        servicios: allServicios,
        rutasButacas,
      }),
    [reservablesBase, directorio, allServicios, rutasButacas]
  );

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
      if (externalPromptSignal.categoria === 'TURISMO') {
        scrollToResults();
      }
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
      setLiveVoiceMode(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [openAssistantSignal]);

  useEffect(() => {
    if (openSosSignal > 0) {
      setSubTab('CONCIERGE');
      setSosOpen(true);
    }
  }, [openSosSignal]);

  useEffect(() => {
    if (openVoiceSignal > 0) {
      setSubTab('CONCIERGE');
      setSphereExpanded(true);
      setLiveVoiceMode(true);
      handleVoiceCapture();
    }
  }, [openVoiceSignal]);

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
          setSelectedSeatRoute((prev) =>
            prev
              ? prev.id === 999
                ? prev
                : rutas.find((r) => r.id === prev.id) || rutas[0] || null
              : null
          );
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

  function openBookingHubTab(pillar: BookingPillarTab, customQuery = '') {
    playArcadeMenuConfirm();
    const friendlyTitle =
      pillar === 'ALOJAMIENTO'
        ? 'Alojamiento Cusco'
        : pillar === 'VUELOS'
        ? 'Vuelos LIM ↔ CUZ'
        : pillar === 'COCHES'
        ? 'Alquiler de coches Cusco'
        : pillar === 'ATRACCIONES'
        ? 'Atracciones & Paquetes Cusco'
        : 'Traslados Aeropuerto CUZ';
    const cleanQ = customQuery.startsWith('booking:') ? '' : customQuery;
    setLastTranscript(cleanQ || friendlyTitle);
    setQuery(cleanQ);
    setBookingInitialTab(pillar);
    setBookingTabSeq((n) => n + 1);
    setBookingInitialQuery(cleanQ);
    setSubTab('BOOKING_HUB');
    setReplyText(
      pillar === 'ALOJAMIENTO'
        ? 'Buscador de Alojamiento estilo Booking en Cusco y Valle Sagrado listo.'
        : pillar === 'VUELOS'
        ? 'Comparador de Vuelos LIM ↔ CUZ con selección de asientos y XCover listo.'
        : pillar === 'COCHES'
        ? 'Alquiler de Coches y 4x4 desde el Aeropuerto de Cusco listo.'
        : pillar === 'ATRACCIONES'
        ? 'Catálogo de Atracciones, Machu Picchu y Armador de Paquetes a Medida listo.'
        : 'Traslados privados Aeropuerto CUZ, Ollantaytambo y hoteles listo.'
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSearch(customQuery?: string, forcedCat?: Rubro, silent = false) {
    const t0 = performance.now();
    const q = (customQuery ?? query).trim();
    if (/^comercios\s*:?\s*flipcard$/i.test(q)) {
      openComerciosFlipcard();
      return;
    }
    setCatalogForceMode('AERIAL_SKY');
    setCatalogViewSeq((n) => n + 1);
    setSubTab('CONCIERGE');
    setErrorMsg(null);

    if (!silent && speakReplies && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.resume();
      } catch {
        // ignore
      }
    }

    if (!forcedCat) {
      if (/\b(booking:vuelos|vuelo|vuelos|avion|avión|aerolinea|latam|sky\s*airline|jetsmart|boletos?\s*aereos?)\b/i.test(q)) {
        openBookingHubTab('VUELOS', q);
        return;
      }
      if (/\b(booking:coches|alquiler\s*de\s*coches?|alquiler\s*de\s*autos?|alquilar\s*(un\s*)?(coche|auto|carro|camioneta|4x4)|rent\s*a\s*car)\b/i.test(q)) {
        openBookingHubTab('COCHES', q);
        return;
      }
      if (/\b(booking:traslados|traslado|traslados|transfer\s*aeropuerto|shuttle\s*aeropuerto)\b/i.test(q)) {
        openBookingHubTab('TRASLADOS', q);
        return;
      }
      if (/\b(booking:atracciones|atracciones|cosas\s*que\s*hacer|armar\s*paquete|paquete\s*a\s*medida)\b/i.test(q)) {
        openBookingHubTab('ATRACCIONES', q);
        return;
      }
      if (/\b(booking:alojamiento|buscar\s*alojamiento|booking\s*hotel)\b/i.test(q)) {
        openBookingHubTab('ALOJAMIENTO', q);
        return;
      }
    }

    const inferredType = inferAerialTypeFilterFromQuery(q);
    const inferredRoom = inferRoomTypeFilterFromQuery(q);
    setAerialFleetSearchActive(false);
    setAerialRoomFilter(inferredRoom);
    setAerialTypeFilter(
      !forcedCat && (inferredType !== 'all' || inferredRoom !== 'all')
        ? inferredRoom !== 'all'
          ? 'hotel'
          : inferredType
        : forcedCat === 'HOTEL'
        ? 'hotel'
        : 'all'
    );
    setAerialShiftFilter('all');
    setAerialDateFilter('today');
    const needsRegionalRadius =
      /\b(urubamba|ollantaytambo|pisac|calca|valle\s*sagrado|machu\s*picchu|puno|chinchero|vinicunca)\b/i.test(
        q
      );
    setAerialRadiusKm(needsRegionalRadius ? 25 : 10);

    if (
      !forcedCat &&
      /\b(sprinter|staria|h1|minivan|butaca|butacas|asientos|mapa\s*aereo|sky\s*view|vehiculo\s*completo|bus\s*turistico|bus\s*panoramico|reservar\s*bus|reservar\s*van|reservar\s*sprinter|mapa\s*reservas)\b/i.test(
        q
      )
    ) {
      const inferredFilter = inferAerialTypeFilterFromQuery(q);
      const matchingUnits = aerialUnits.filter((u) => {
        if (inferredFilter === 'all') return true;
        if (inferredFilter === 'sprinter_van') return u.type === 'sprinter' || u.type === 'van';
        return u.type === inferredFilter;
      });
      const fleetOptions = reservableUnitsToConciergeOpciones(
        matchingUnits.length > 0 ? matchingUnits : aerialUnits,
        directorio
      );
      setAerialTypeFilter(inferredFilter);
      setAerialFleetSearchActive(true);
      setActiveCategory(
        inferredFilter === 'hotel'
          ? 'HOTEL'
          : inferredFilter === 'service'
          ? 'TURISMO'
          : 'TRANSPORTE'
      );
      setModoResultado('NEGOCIOS');
      setRubroSolicitado(
        inferredFilter === 'hotel'
          ? 'Hoteles & Suites · Mapa Aéreo'
          : inferredFilter === 'bus'
          ? 'Buses Turísticos · Mapa Aéreo'
          : 'Sprinter, Van, Bus & Hoteles · Mapa Aéreo'
      );
      setOpciones(fleetOptions);
      setRegistrosRubroNoEspecificado([]);
      setAlternativasOtrosRubros([]);
      setOficioNormalizado(null);
      setConciergeMode('CATALOG');
      setLastTranscript(q);
      if (!silent) {
        scrollToResults();
      }
      const ms = Math.max(1, Math.round(performance.now() - t0));
      setLastResponseMs(ms);
      const msg =
        'Mostrando Mapa Aéreo Sky View con unidades Sprinter, H1, Staria, Bus, Hoteles y Servicios listos para elegir asiento o habitación.';
      setReplyText(msg);
      if (!silent) {
        emitCenterNotification({
          id: `concierge-aerial-${Date.now()}`,
          title: 'Mapa Aéreo Sky View · Reservas',
          subtitle: 'Pines en tiempo real y croquis interactivo',
          detail: msg,
          tone: 'ai',
          responseMs: ms,
          speakText: speakReplies && isDocValid ? msg : undefined,
        });
        notifyDocumentAlertIfNeeded('Reserva Mapa Aéreo');
      }
      return;
    }

    // 1. Detectar intención estricta: Taxi, Market, Divisas o Categoría de Negocio
    const parsedIntent = detectConciergeIntent(q);
    const activeSelectedRubro = q.length > 0 ? null : selectedRubro;
    const effectiveMode = forcedCat
      ? forcedCat === 'TRANSPORTE'
        ? 'TAXI'
        : forcedCat === 'CASA_CAMBIO'
          ? 'DIVISAS'
          : 'CATALOG'
      : parsedIntent.mode;
    const effectiveRubro: Rubro = forcedCat ?? activeSelectedRubro ?? parsedIntent.rubro;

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
      if (!silent) {
        scrollToResults();
      }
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
      if (!silent) {
        scrollToResults();
      }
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
    if (effectiveRubro === 'TURISMO') {
      const wantsCompositor = /\b(armar\s*paquete|itinerario|multi.?destino|paquetes?\s*cusco)\b/i.test(q);
      setTourismViewMode(wantsCompositor ? 'COMPOSITOR' : 'MAPA_AGENCIAS');
    }
    setConciergeMode('CATALOG');
    if (!silent) {
      scrollToResults();
    }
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
          categoria: forcedCat ?? activeSelectedRubro ?? undefined,
          lat: coords.lat,
          lng: coords.lng,
          destino: parsedIntent.destino || undefined,
        },
      });
      const returnedCat = res.categoria || effectiveRubro;
      const returnedOficio = res.oficio_normalizado || null;
      let safeOpciones = (Array.isArray(res?.opciones) ? res.opciones : []).filter(
        (op) =>
          op.tipo !== 'TAXI' &&
          (op.categoria === returnedCat ||
            (returnedOficio && op.oficio_id === returnedOficio.oficio_id) ||
            op.sector_clave === 'OFICIO_ESPECIFICO') &&
          op.rubro_estado !== 'NO_ESPECIFICADO' &&
          op.rubro_estado !== 'OTRO_RUBRO'
      );

      if (returnedCat === 'HOTEL' || inferredRoom !== 'all') {
        setAerialTypeFilter('hotel');
        if (safeOpciones.length === 0) {
          const hotelUnits = aerialUnits.filter((u) => u.type === 'hotel');
          safeOpciones = reservableUnitsToConciergeOpciones(hotelUnits, directorio);
        }
      }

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
      if (returnedCat === 'TURISMO') {
        const wantsCompositor = /\b(armar\s*paquete|itinerario|multi.?destino|paquetes?\s*cusco)\b/i.test(q);
        setTourismViewMode(wantsCompositor ? 'COMPOSITOR' : 'MAPA_AGENCIAS');
      }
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
      const hotelRoomSummary =
        (returnedCat === 'HOTEL' || inferredRoom !== 'all') && inferredRoom !== 'all'
          ? `Mapa Aéreo Sky View listo con hoteles que tienen habitación ${inferredRoom} disponible dentro de ${needsRegionalRadius ? 25 : 10} km.`
          : null;
      const richVoice =
        hotelRoomSummary ||
        (nextModo === 'NEGOCIOS' || !top
          ? res.respuesta_voz
          : `${res.respuesta_voz} Mejor opción: ${top.titulo} en ${top.negocio_nombre} por ${formatSoles(top.precio_centavos)}.`);
      setReplyText(richVoice);
      if (!silent) {
        emitCenterNotification({
          id: `concierge-cat-${Date.now()}`,
          title:
            inferredRoom !== 'all'
              ? `Hoteles · Habitación ${inferredRoom} en Cusco`
              : `La Chuspa · ${RUBRO_LABELS[returnedCat]}`,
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
      if (effectiveRubro === 'HOTEL' || inferredRoom !== 'all') {
        const hotelUnits = aerialUnits.filter((u) => u.type === 'hotel');
        const fallbackOpts = reservableUnitsToConciergeOpciones(hotelUnits, directorio);
        setAerialTypeFilter('hotel');
        setOpciones(fallbackOpts);
        setModoResultado('NEGOCIOS');
        setReplyText(
          inferredRoom !== 'all'
            ? `Mostrando hoteles con habitación ${inferredRoom} disponible en el Mapa Aéreo Sky View.`
            : 'Mostrando hoteles disponibles en Cusco en el Mapa Aéreo Sky View.'
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'No se pudo consultar el catálogo');
      }
    } finally {
      setLoading(false);
    }
  }

  function stopVoiceListeningOnly() {
    try {
      speechRecRef.current?.abort?.();
    } catch {
      // ignore abort errors
    }
    speechRecRef.current = null;
    setVoiceActive(false);
  }

  function stopLiveVoice() {
    stopVoiceListeningOnly();
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore speech cancel errors
    }
    setLiveVoiceMode(false);
  }

  function handleSpherePress() {
    setSubTab('CONCIERGE');
    setSphereExpanded(true);
    setLiveVoiceMode(true);
    handleVoiceCapture();
  }

  function handleVoiceCapture(onFieldCaptured?: (text: string) => void) {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setReplyText(
        'Dictado nativo no disponible en este navegador; escribe en la barra La Chuspa y presiona enviar.'
      );
      if (speakReplies) {
        speakSpanish('Escribe lo que deseas buscar o pedir en Cusco.');
      }
      return;
    }
    try {
      stopVoiceListeningOnly();
      const rec = new SpeechRec();
      speechRecRef.current = rec;
      rec.lang = 'es-PE';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setVoiceActive(true);
      setReplyText('Escuchando con La Chuspa... di qué necesitas, por ejemplo: quiero un taxi, pizza o pollo a la brasa.');
      rec.onresult = (event: any) => {
        const transcript = (event.results?.[0]?.[0]?.transcript || '').trim();
        speechRecRef.current = null;
        setVoiceActive(false);
        if (!transcript) return;
        if (onFieldCaptured) {
          onFieldCaptured(transcript);
          return;
        }
        setLastTranscript(transcript);
        setVoiceInputText(transcript);
        setQuery(transcript);
        setSelectedRubro(null);
        void handleSearch(transcript);
      };
      rec.onerror = () => {
        speechRecRef.current = null;
        setVoiceActive(false);
      };
      rec.onend = () => {
        speechRecRef.current = null;
        setVoiceActive(false);
      };
      rec.start();
    } catch {
      speechRecRef.current = null;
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
      setClosingOptionAnim('out-right');
      const closedSnapshot = selectedOption;
      window.setTimeout(() => {
        setClosingOptionAnim('idle');
        setSelectedOption(null);
        onOrderCreated(orderResult.pedido, orderResult.cliente_pin);
      }, 220);

      const isPaidMethod =
        metodoPago === 'Yape' ||
        metodoPago === 'Plin' ||
        metodoPago === 'TAPP' ||
        metodoPago === 'Tarjeta';
      emitCenterNotification({
        id: `order-confirm-${orderResult.pedido.codigo}`,
        sender: closedSnapshot.negocio_nombre,
        title: isTaxi
          ? `Taxi Confirmado · ${orderResult.pedido.codigo}`
          : `Pedido Enviado · ${orderResult.pedido.codigo}`,
        subtitle: `${closedSnapshot.negocio_nombre} · PIN ${orderResult.cliente_pin}${
          orderResult.pedido.pago_referencia ? ` · Op. #${orderResult.pedido.pago_referencia}` : ''
        }`,
        detail: isTaxi
          ? `Conductor en ruta (${metodoPago}). Pasajero verificado: ${finalNombre} (${activeDoc.tipo} ${activeDoc.numero}).`
          : `${closedSnapshot.titulo} enviado al panel del negocio (${metodoPago} · ${
              activeDoc.tipo === 'RUC' ? 'Factura' : 'Boleta'
            }).`,
        tone: 'success',
        placement: 'top',
        sound: isPaidMethod ? 'payment' : 'whatsapp',
        responseMs: ms,
        speakText: speakReplies
          ? isTaxi
            ? `Taxi confirmado. Código ${orderResult.pedido.codigo}. Tu PIN es ${orderResult.cliente_pin.split('').join(' ')}.`
            : `Pedido confirmado en ${closedSnapshot.negocio_nombre}. Tu PIN de entrega es ${orderResult.cliente_pin.split('').join(' ')}.`
          : undefined,
      });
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


  const featuredHomeOpciones = useMemo<ConciergeOpcion[]>(() => {
    if (directorio.length === 0) return [];
    return directorio.map((biz) => {
      const svcs = allServicios.filter(
        (s) => s.negocio_id === biz.id && (s.disponible ?? 1) === 1
      );
      const minPrice = svcs.reduce(
        (min, s) => (min === 0 || s.precio_centavos < min ? s.precio_centavos : min),
        0
      );
      const firstPhoto = svcs.find((s) => Boolean(s.foto_url))?.foto_url || null;
      return {
        tipo: 'CATALOGO',
        es_negocio: true,
        total_productos: svcs.length,
        negocio_id: biz.id,
        negocio_nombre: biz.nombre,
        categoria: biz.rubro,
        titulo: biz.nombre,
        descripcion:
          biz.descripcion ||
          `${biz.oficio_especifico || RUBRO_LABELS[biz.rubro]} verificado en ${biz.zona || 'Cusco'}`,
        foto_url: firstPhoto,
        zona: biz.zona,
        lat: biz.lat,
        lng: biz.lng,
        abierto_ahora: biz.en_linea === 1,
        horario: biz.en_linea === 1 ? 'Atención hoy' : 'Horario sujeto a reserva',
        calificacion: biz.calificacion || 4.8,
        eta_min: 15,
        precio_centavos: minPrice,
        mejor_precio: minPrice > 0,
        disponible: biz.en_linea === 1,
        oficio_especifico: biz.oficio_especifico,
        oficio_id: biz.oficio_id || undefined,
      };
    });
  }, [directorio, allServicios]);

  function handleResetHome() {
    playArcadeMenuWhoosh();
    setSubTab('CONCIERGE');
    setConciergeMode('SPHERE_IDLE');
    setCatalogForceMode('AERIAL_SKY');
    setSphereExpanded(false);
    setVoiceInputText('');
    setShowCatalogPriceTable(false);
    setSelectedBusinessDrawer(null);
    setAerialRoomFilter('all');
    setPreselectedRoomId(null);
    setLastTranscript(null);
    setQuery('');
    setSelectedRubro(null);
    setReplyText(
      'Busca cualquier cosa. Desde un taxi o pedir una pizza o pollo a la brasa. Habla o escribe con La Chuspa.'
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openComerciosFlipcard() {
    playArcadeMenuConfirm();
    setSubTab('CONCIERGE');
    setErrorMsg(null);
    setCatalogForceMode('FLIPCARD');
    setCatalogViewSeq((n) => n + 1);
    setAerialFleetSearchActive(true);
    setActiveCategory('RESTAURANTE');
    setModoResultado('NEGOCIOS');
    setRubroSolicitado('Comercios y Negocios Variados en Cusco');
    setOficioNormalizado(null);
    setRegistrosRubroNoEspecificado([]);
    setAlternativasOtrosRubros([]);
    setSelectedBusinessDrawer(null);
    setSelectedCatalogKey(null);
    setQuery('Comercios en Cusco');
    setLastTranscript('Comercios en Cusco');
    const comerciosOpts =
      featuredHomeOpciones.length > 0
        ? featuredHomeOpciones
        : reservableUnitsToConciergeOpciones(aerialUnits, directorio);
    setOpciones(comerciosOpts);
    setConciergeMode('CATALOG');
    setReplyText('Mostrando comercios variados en Cusco en vista Dynamic Flipcard.');
    scrollToResults();
  }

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

  function openReservableOrOption(unit: ReservableUnit, roomId?: string | null) {
    playArcadeMenuConfirm();
    setPreselectedRoomId(roomId ?? null);
    const isVeh = unit.type === 'sprinter' || unit.type === 'van' || unit.type === 'bus';
    let hydrated = unit;
    if (isVeh && (!unit.seats || unit.seats.length === 0)) {
      const seatPrice = unit.priceFrom > 0 ? unit.priceFrom : unit.type === 'bus' ? 35 : 28;
      const cap = unit.capacity || (unit.type === 'bus' ? 24 : unit.type === 'sprinter' ? 15 : 9);
      hydrated = {
        ...unit,
        capacity: cap,
        priceFrom: seatPrice,
        fullVehiclePrice: unit.fullVehiclePrice || Number((seatPrice * cap * 0.85).toFixed(2)),
        seats: generateSeatsForVehicle(
          unit.type as 'sprinter' | 'van' | 'bus',
          cap,
          seatPrice,
          unit.isAvailable ? [1] : [1, 2, 3]
        ),
      };
    } else if (unit.type === 'hotel' && (!unit.rooms || unit.rooms.length === 0)) {
      const hotelPrice = unit.priceFrom > 0 ? unit.priceFrom : 220;
      hydrated = {
        ...unit,
        priceFrom: hotelPrice,
        rooms: generateRoomsForHotel(hotelPrice, unit.isAvailable ? [] : ['room-101', 'room-102']),
      };
    } else if (!isVeh && unit.type !== 'hotel' && (!unit.serviceSlots || unit.serviceSlots.length === 0)) {
      const slotPrice = unit.priceFrom > 0 ? unit.priceFrom : 65;
      hydrated = {
        ...unit,
        priceFrom: slotPrice,
        serviceSlots: generateSlotsForService(slotPrice),
      };
    }
    setActiveReservableUnit(hydrated);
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
      id: 'sw-botica',
      eyebrow: 'Salud 24h',
      title: 'Boticas & Soroche',
      subtitle: 'Farmacias y boticas conectadas',
      metric: '15 min',
      active: subTab === 'CONCIERGE' && conciergeMode === 'CATALOG' && activeCategory === 'FARMACIA',
      icon: <Pill className="w-4 h-4" />,
      onClick: () => {
        setSubTab('CONCIERGE');
        setSelectedRubro('FARMACIA');
        setQuery('');
        void handleSearch('', 'FARMACIA');
      },
    },
    {
      id: 'sw-gastro',
      eyebrow: 'Gastronomía',
      title: 'Restaurantes',
      subtitle: 'Locales gastronómicos conectados',
      metric: 'Abiertos hoy',
      active: subTab === 'CONCIERGE' && conciergeMode === 'CATALOG' && activeCategory === 'RESTAURANTE',
      icon: <Utensils className="w-4 h-4" />,
      onClick: () => {
        setSubTab('CONCIERGE');
        setSelectedRubro('RESTAURANTE');
        setQuery('');
        void handleSearch('', 'RESTAURANTE');
      },
    },
    {
      id: 'sw-hotel',
      eyebrow: 'Hotelería & Alojamiento',
      title: 'Hoteles & Housekeeping',
      subtitle: 'Hospedajes conectados en Cusco',
      metric: 'Reservas hoy',
      active: subTab === 'CONCIERGE' && conciergeMode === 'CATALOG' && activeCategory === 'HOTEL',
      icon: <Hotel className="w-4 h-4" />,
      onClick: () => {
        setSubTab('CONCIERGE');
        setSelectedRubro('HOTEL');
        setQuery('');
        void handleSearch('', 'HOTEL');
      },
    },
    {
      id: 'sw-alojamiento',
      eyebrow: 'Booking Cusco',
      title: 'Alojamiento',
      subtitle: 'Casonas, hoteles y habitaciones',
      metric: 'Ofertas -15%',
      active: subTab === 'BOOKING_HUB' && bookingInitialTab === 'ALOJAMIENTO',
      icon: <BedDouble className="w-4 h-4" />,
      onClick: () => openBookingHubTab('ALOJAMIENTO'),
    },
    {
      id: 'sw-vuelos',
      eyebrow: 'Vuelos Perú',
      title: 'Vuelos LIM ↔ CUZ',
      subtitle: 'Sky, LATAM y asientos',
      metric: 'Desde S/ 148',
      active: subTab === 'BOOKING_HUB' && bookingInitialTab === 'VUELOS',
      icon: <Plane className="w-4 h-4" />,
      onClick: () => openBookingHubTab('VUELOS'),
    },
    {
      id: 'sw-coches',
      eyebrow: 'Rent a Car',
      title: 'Alquiler de coches',
      subtitle: '4x4, SUVs y vans en Cusco',
      metric: 'Alamo · Sixt',
      active: subTab === 'BOOKING_HUB' && bookingInitialTab === 'COCHES',
      icon: <CarFront className="w-4 h-4" />,
      onClick: () => openBookingHubTab('COCHES'),
    },
    {
      id: 'sw-turismo',
      eyebrow: 'Tours & Paquetes',
      title: 'Atracciones & Machu Picchu',
      subtitle: 'Tours y Arma tu Paquete',
      metric: '3,686 planes',
      active: subTab === 'BOOKING_HUB' && bookingInitialTab === 'ATRACCIONES',
      icon: <Compass className="w-4 h-4" />,
      onClick: () => openBookingHubTab('ATRACCIONES'),
    },
    {
      id: 'sw-traslados',
      eyebrow: 'Aeropuerto & Estación',
      title: 'Traslados VIP',
      subtitle: 'CUZ, Plaza y Ollantaytambo',
      metric: 'Desde S/ 32',
      active: subTab === 'BOOKING_HUB' && bookingInitialTab === 'TRASLADOS',
      icon: <PlaneLanding className="w-4 h-4" />,
      onClick: () => openBookingHubTab('TRASLADOS'),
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
      eyebrow: 'Mapa Aéreo Sky View',
      title: 'Sprinter, Van & Hoteles',
      subtitle: 'Croquis de asientos y reservas',
      metric: 'Desde S/ 45',
      active: subTab === 'BUTACAS',
      icon: <Ticket className="w-4 h-4" />,
      onClick: () => {
        setButacasViewMode('AERIAL');
        setSubTab('BUTACAS');
      },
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

  const handleToggleRoller = () => {
    setShowRoller((prev) => {
      const next = !prev;
      if (next) setShowCoverFlow(false);
      return next;
    });
  };

  const handleToggleCoverFlow = () => {
    setShowCoverFlow((prev) => {
      const next = !prev;
      if (next) setShowRoller(false);
      return next;
    });
  };

  const navPanelsNode = (showCoverFlow || showRoller) ? (
    <div className="space-y-4">
      {showCoverFlow && (
        <RevolutSwitcherBar
          heading="Cover Flow 3D · Acceso rápido por servicio"
          subheading="Desliza el carrusel 3D y toca para abrir sus negocios conectados"
          items={switcherItems}
          rightAction={
            <button
              type="button"
              onClick={() => setSosOpen(true)}
              className="min-h-[38px] px-3 rounded-xl border border-rose-300 bg-rose-50 text-xs font-bold text-[#C81E5B] flex items-center gap-1.5 chuspa-tactile-btn"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{t.authOpSos}</span>
            </button>
          }
        />
      )}

      {showRoller && (
        <div className="rounded-3xl chuspa-paper-card p-4 sm:p-5">
          <ClockTextRollerBox
            value={query}
            onChangeText={(nextText, rubro) => {
              setQuery(nextText);
              setSelectedRubro(rubro || null);
            }}
            onSubmitPrompt={(promptText, rubro, targetTab?: RollerTargetTab) => {
              setShowRoller(false);
              setQuery(promptText);
              setSelectedRubro(rubro || null);
              if (
                targetTab === 'DIVISAS' ||
                targetTab === 'BUTACAS' ||
                targetTab === 'CAMPO' ||
                targetTab === 'BODEGA'
              ) {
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
      )}
    </div>
  ) : null;

  return (
    <div
      className={`min-w-0 w-full overflow-x-hidden ${
        subTab === 'CONCIERGE' && conciergeMode === 'SPHERE_IDLE'
          ? 'space-y-1.5 pb-16'
          : 'space-y-6 pb-28'
      }`}
    >
      {/* ==================================================================== */}
      {/* BANNER ACTIVO SOS EN TIEMPO REAL PARA EL CLIENTE QUE PIDIÓ AUXILIO   */}
      {/* ==================================================================== */}
      {activeSosTicket && (
        <div
          role="region"
          aria-label="Solicitud SOS activa en tiempo real"
          className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm ${
            activeSosTicket.estado === 'ATENDIDA'
              ? 'bg-emerald-50 border-emerald-300 text-[#065F46]'
              : 'bg-rose-50 border-rose-300 text-[#9F1239]'
          }`}
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white ${
                activeSosTicket.estado === 'ATENDIDA'
                  ? 'bg-[#07C160]'
                  : 'bg-[#E11D48]'
              }`}
            >
              <ShieldAlert className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-md bg-white border border-current/20 font-mono-tabular text-[11px] font-black">
                  #{activeSosTicket.codigo}
                </span>
                <span className="text-xs sm:text-sm font-extrabold">
                  {activeSosTicket.estado === 'ATENDIDA'
                    ? t.clientSosBannerEnRoute
                    : t.clientSosBannerWaiting}
                </span>
              </div>
              <p className="text-xs opacity-90 truncate mt-0.5">
                {activeSosTicket.estado === 'ATENDIDA'
                  ? `${activeSosTicket.atendida_por || activeSosTicket.entidad} · ETA ~${
                      activeSosTicket.eta_min ?? 4
                    } min`
                  : `${activeSosTicket.entidad} · ${activeSosTicket.herido}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSosOpen(true)}
            className={`min-h-[44px] px-4 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 shadow-xs ${
              activeSosTicket.estado === 'ATENDIDA'
                ? 'bg-[#07C160] hover:bg-[#06AD56] text-white'
                : 'bg-[#E11D48] hover:bg-rose-600 text-white'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>{t.clientSosViewLiveMap}</span>
          </button>
        </div>
      )}

      {/* ==================================================================== */}
      {/* BARRA COMPACTA DE SOLICITUD ACTIVA (SIN DISCO SOLAR NI CAJA INICIAL) */}
      {/* ==================================================================== */}
      {(subTab !== 'CONCIERGE' || conciergeMode !== 'SPHERE_IDLE') && (
        <div className="glass-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 sf-fly-left">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={handleResetHome}
              className="min-h-[40px] px-3 rounded-xl glass-card-interactive text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 sf-arcade-btn"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Inicio</span>
            </button>
            <div className="min-w-0">
              {lastTranscript && (
                <p className="text-[11px] font-bold text-[#8C7330] dark:text-[#F6C700] truncate">
                  Solicitaste: «{lastTranscript}»
                </p>
              )}
              <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4] truncate">
                {replyText}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                playArcadeMenuConfirm();
                handleSpherePress();
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] dark:border-[#C8AE5E]/50 dark:text-white text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 chuspa-tactile-btn sf-arcade-btn"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Hablar / Otro pedido</span>
            </button>
            <button
              type="button"
              onClick={() => speakSpanish(replyText)}
              aria-label="Escuchar respuesta"
              className="min-h-[40px] min-w-[40px] rounded-xl glass-card-interactive text-[#041E42] dark:text-[#C8AE5E] flex items-center justify-center sf-arcade-btn"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="glass-badge glass-badge-danger w-full justify-start rounded-2xl px-4 py-3 text-sm">
          {errorMsg}
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODO 0 (UNIVERSO 3D · PLANETAS FLOTANTES DEL MENÚ SIN BLOQUEO 2D)    */}
      {/* ==================================================================== */}
      {subTab === 'CONCIERGE' && conciergeMode === 'SPHERE_IDLE' && (
        <section
          aria-label="Universo 3D La Chuspa · Planetas Interactivos"
          className="pointer-events-none h-[calc(100dvh-11.5rem)] min-h-[340px] w-full"
        />
      )}

      {/* ==================================================================== */}
      {/* MODO 1: TAXI -> DYNAMIC VIEWS FLIPCARD (POR DEFECTO) + FLUJO INDRIVE */}
      {/* ==================================================================== */}
      <div ref={resultsSectionRef} className="scroll-mt-36 space-y-5">
      {subTab === 'CONCIERGE' && conciergeMode === 'TAXI_INDRIVE' && (() => {
        const taxiFlipOptions: ConciergeOpcion[] =
          taxiOpciones.length > 0
            ? taxiOpciones
            : directorio
                .filter((b) => b.rubro === 'TRANSPORTE')
                .map((b) => ({
                  tipo: 'TAXI',
                  es_negocio: true,
                  negocio_id: b.id,
                  negocio_nombre: b.nombre,
                  categoria: 'TRANSPORTE',
                  titulo: b.nombre,
                  descripcion: b.descripcion || `Taxi verificado en ${b.zona || 'Cusco'}`,
                  zona: b.zona,
                  lat: b.lat,
                  lng: b.lng,
                  abierto_ahora: b.en_linea === 1,
                  horario: b.en_linea === 1 ? 'Disponible ahora' : 'Sujeto a disponibilidad',
                  calificacion: b.calificacion || 4.8,
                  eta_min: 5,
                  precio_centavos: 1200,
                  mejor_precio: true,
                  disponible: b.en_linea === 1,
                }));

        const taxiAerialUnits = conciergeOpcionesToReservableUnits({
          opciones: taxiFlipOptions,
          directorio,
          servicios: allServicios,
          baseUnits: aerialUnits,
          userLat: coords.lat,
          userLng: coords.lng,
        });

        return (
          <div className="space-y-6">
            {taxiFlipOptions.length > 0 && (
              <GenerativeBentoFlipcards
                defaultViewMode="AERIAL_SKY"
                eyebrow="Mapa Aéreo Sky View · Explora Cusco"
                title={`Taxis y Movilidad Conectada en Cusco (${taxiFlipOptions.length})`}
                subtitle="Mapa Aéreo Sky View & Reserva Visual abierto por defecto. Toca un pin verde para confirmar tu unidad, o cambia a Dynamic Flipcard, Bento + Mapa, Rollo de Categorías o Cover Flow 3D."
                query={query || 'quiero un taxi'}
                activeCategory="TRANSPORTE"
                modoResultado="NEGOCIOS"
                opciones={taxiFlipOptions}
                directorio={directorio}
                allServicios={allServicios}
                userLat={coords.lat}
                userLng={coords.lng}
                gpsLive={gpsStatus === 'live'}
                onRequestGps={requestGps}
                selectedKey={selectedCatalogKey}
                onSelectKey={(k) => setSelectedCatalogKey(k)}
                onOrderOption={(op) => openCatalogItemOrBusiness(op)}
                onOpenBusinessChat={onOpenBusinessChat}
                onResetHome={handleResetHome}
                onQuickPrompt={(promptQ, cat) => {
                  setQuery(promptQ);
                  setSelectedRubro(cat || null);
                  void handleSearch(promptQ, cat);
                }}
                showRoller={showRoller}
                onToggleRoller={handleToggleRoller}
                showCoverFlow={showCoverFlow}
                onToggleCoverFlow={handleToggleCoverFlow}
                extraNavPanel={navPanelsNode}
                renderAerialMap={({ onSwitchToView, onOpenRoller, onOpenCoverFlow }) => (
                  <AerialSkyReservationMap
                    embedded
                    fullScreenDefault
                    units={taxiAerialUnits}
                    userLat={coords.lat}
                    userLng={coords.lng}
                    gpsLive={gpsStatus === 'live'}
                    onRequestGps={requestGps}
                    typeFilter={aerialTypeFilter}
                    onChangeTypeFilter={setAerialTypeFilter}
                    roomFilter={aerialRoomFilter}
                    onChangeRoomFilter={setAerialRoomFilter}
                    radiusKm={aerialRadiusKm}
                    onChangeRadiusKm={setAerialRadiusKm}
                    dateFilter={aerialDateFilter}
                    onChangeDateFilter={setAerialDateFilter}
                    shiftFilter={aerialShiftFilter}
                    onChangeShiftFilter={setAerialShiftFilter}
                    onOpenUnitModal={openReservableOrOption}
                    onSwitchToView={onSwitchToView}
                    onOpenRoller={onOpenRoller}
                    onOpenCoverFlow={onOpenCoverFlow}
                  />
                )}
              />
            )}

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
          </div>
        );
      })()}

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
              <p className="text-[11px] uppercase tracking-[0.18em] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                {activeCategory === 'TURISMO' && tourismViewMode === 'COMPOSITOR'
                  ? 'La Chuspa · Turismo Cusco & Machu Picchu'
                  : `Precisión por Rubro · La Chuspa · ${rubroSolicitado || RUBRO_LABELS[activeCategory]}`}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                {activeCategory === 'TURISMO' && tourismViewMode === 'COMPOSITOR'
                  ? 'Paquetes Turísticos a Machu Picchu y Cusco'
                  : `${rubroSolicitado || RUBRO_LABELS[activeCategory]} (${opciones.length} ${
                      modoResultado === 'NEGOCIOS' ? 'establecimientos exactos' : 'coincidencias exactas'
                    })`}
              </h2>
              <p className="text-xs sm:text-sm text-[#4F5B69] dark:text-[#B9C4BA]">
                {activeCategory === 'TURISMO' && tourismViewMode === 'COMPOSITOR'
                  ? 'Escoge o descarta cada servicio, define fecha de calendario y pasajeros (adultos/niños) y paga con TAPP, Plin, Yape, Tarjeta o Efectivo'
                  : opciones.length === 0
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
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#1D56F0]/10 border border-[#1D56F0]/25 text-[#1D56F0] dark:text-[#93C5FD] font-semibold">
                    Tarifa sugerida: {OFICIO_TARIFA_LABELS[oficioNormalizado.tipo_tarifa_sugerida]}
                  </span>
                  {oficioNormalizado.sinonimos.slice(0, 3).map((syn) => (
                    <span
                      key={syn}
                      className="px-2 py-0.5 rounded-lg bg-[#EFE9DA] dark:bg-[#1F2D21] text-[#4F5B69] dark:text-[#D5CBB8]"
                    >
                      {syn}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {activeCategory === 'TURISMO' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#141E16] p-2">
              <div className="inline-flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setTourismViewMode('COMPOSITOR')}
                  className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold transition-all ${
                    tourismViewMode === 'COMPOSITOR'
                      ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-white shadow-xs'
                      : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#D5D1C5] border border-[#D5CBB8] dark:border-white/15 hover:border-[#041E42]'
                  }`}
                >
                  Atracciones &amp; Armar Paquete Cusco
                </button>
                <button
                  type="button"
                  onClick={() => setTourismViewMode('MAPA_AGENCIAS')}
                  className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold transition-all ${
                    tourismViewMode === 'MAPA_AGENCIAS'
                      ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-white shadow-xs'
                      : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#D5D1C5] border border-[#D5CBB8] dark:border-white/15 hover:border-[#041E42]'
                  }`}
                >
                  Agencias y Guías Conectados en Mapa ({opciones.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('Mapa Aéreo · Sprinter, Van, Bus & Hoteles');
                    void handleSearch('mapa aereo sprinter van bus hoteles');
                  }}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-extrabold transition-all bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] border border-[#D9B000] shadow-xs"
                >
                  Mapa Aéreo · Sprinter, Van &amp; Hoteles
                </button>
              </div>
              <span className="text-[11px] font-semibold text-[#8C7330] dark:text-[#C8AE5E] px-2">
                {tourismViewMode === 'COMPOSITOR'
                  ? 'Catálogo estilo Booking + Arma tu paquete a medida'
                  : 'Explorando operadores conectados en GPS'}
              </span>
            </div>
          )}

          {activeCategory === 'TURISMO' && tourismViewMode === 'COMPOSITOR' ? (
            <BookingCuscoHub
              initialTab="ATRACCIONES"
              initialQuery={query}
              directorio={directorio}
              aerialUnits={aerialUnits}
              customerDoc={sharedCustomerDoc}
              onCustomerDocVerified={handleSharedDocSynced}
              onRequestIdentityGate={onRequestIdentityGate}
              onOrderCreated={onOrderCreated}
              onOpenSkyMap={(typeF, roomF) => {
                if (typeF) setAerialTypeFilter(typeF);
                if (roomF) setAerialRoomFilter(roomF);
                setButacasViewMode('AERIAL');
                setSubTab('BUTACAS');
              }}
              onBackHome={handleResetHome}
              speakReplies={speakReplies}
            />
          ) : opciones.length === 0 ? (
            <div className="rounded-2xl border border-[#C8AE5E]/50 dark:border-[#C8AE5E]/35 bg-white dark:bg-[#141E16] p-7 sm:p-9 text-center space-y-3 chuspa-google-border">
              <p className="text-sm sm:text-base font-bold text-[#041E42] dark:text-[#F5F2E9]">
                No encontramos resultados exactos en el rubro {rubroSolicitado || RUBRO_LABELS[activeCategory]}
                {query.trim() ? ` para «${query.trim()}»` : ''}.
              </p>
              <p className="text-xs text-[#4F5B69] dark:text-[#B9C4BA] max-w-xl mx-auto">
                {replyText ||
                  'Para evitar confusiones entre sectores parecidos, no mezclamos ofertas de otros rubros como si fueran del mismo sector.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {oficioNormalizado && (
                  <button
                    type="button"
                    onClick={() => setSubTab('OFICIOS')}
                    className="min-h-[44px] px-5 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-xs font-bold"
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
                  className="min-h-[44px] px-5 rounded-xl border border-[#A6904B]/50 text-xs font-medium text-[#8C7330] dark:text-[#C8AE5E] chuspa-google-btn"
                >
                  Ver establecimientos de {RUBRO_LABELS[activeCategory]}
                </button>
              </div>
            </div>
          ) : (() => {
            const visibleCatalogOpciones = aerialFleetSearchActive
              ? opciones
              : opciones.filter(
                  (op) => op.tipo !== 'TAXI' && op.categoria === activeCategory
                );
            const conciergeUnits = conciergeOpcionesToReservableUnits({
              opciones: visibleCatalogOpciones,
              directorio,
              servicios: allServicios,
              baseUnits: aerialUnits,
              userLat: coords.lat,
              userLng: coords.lng,
            });
            const hotelSeedUnits = aerialUnits.filter((u) => u.type === 'hotel');
            const catalogAerialUnits = aerialFleetSearchActive
              ? aerialUnits
              : activeCategory === 'HOTEL' || aerialTypeFilter === 'hotel' || aerialRoomFilter !== 'all'
              ? [
                  ...conciergeUnits,
                  ...hotelSeedUnits.filter(
                    (hu) => !conciergeUnits.some((cu) => cu.id === hu.id || cu.businessId === hu.businessId)
                  ),
                ]
              : conciergeUnits;

            return (
              <GenerativeBentoFlipcards
                key={`bento-${catalogViewSeq}`}
                defaultViewMode={catalogForceMode}
                eyebrow={
                  catalogForceMode === 'FLIPCARD'
                    ? 'Dynamic Flipcard · Comercios Conectados en Cusco'
                    : 'Mapa Aéreo Sky View & Reserva Visual · Explora Cusco'
                }
                title={`${rubroSolicitado || RUBRO_LABELS[activeCategory]} (${visibleCatalogOpciones.length} ${
                  modoResultado === 'NEGOCIOS' ? 'negocios' : 'opciones'
                })`}
                subtitle={
                  catalogForceMode === 'FLIPCARD'
                    ? 'Tarjetas interactivas de comercios variados en Cusco. Toca una tarjeta para girarla o explorar su catálogo, o cambia al Mapa Aéreo Sky View.'
                    : 'Mapa Aéreo Sky View & Reserva Visual activo por defecto. Toca un pin verde para ver o reservar al instante, o cambia a Dynamic Flipcard, Bento + Mapa, Rollo de Categorías o Cover Flow 3D.'
                }
                query={query}
                activeCategory={activeCategory}
                modoResultado={modoResultado}
                opciones={visibleCatalogOpciones}
                directorio={directorio}
                allServicios={allServicios}
                userLat={coords.lat}
                userLng={coords.lng}
                gpsLive={gpsStatus === 'live'}
                onRequestGps={requestGps}
                selectedKey={selectedCatalogKey}
                onSelectKey={(k) => setSelectedCatalogKey(k)}
                onOrderOption={(op) => openCatalogItemOrBusiness(op)}
                onOpenBusinessChat={onOpenBusinessChat}
                onResetHome={handleResetHome}
                onQuickPrompt={(promptQ, cat) => {
                  setQuery(promptQ);
                  setSelectedRubro(cat || null);
                  void handleSearch(promptQ, cat);
                }}
                showPriceTable={showCatalogPriceTable}
                onTogglePriceTable={() => setShowCatalogPriceTable((v) => !v)}
                showRoller={showRoller}
                onToggleRoller={handleToggleRoller}
                showCoverFlow={showCoverFlow}
                onToggleCoverFlow={handleToggleCoverFlow}
                extraNavPanel={navPanelsNode}
                renderAerialMap={({ onSwitchToView, onOpenRoller, onOpenCoverFlow }) => (
                  <AerialSkyReservationMap
                    embedded
                    fullScreenDefault
                    units={catalogAerialUnits}
                    userLat={coords.lat}
                    userLng={coords.lng}
                    gpsLive={gpsStatus === 'live'}
                    onRequestGps={requestGps}
                    typeFilter={aerialTypeFilter}
                    onChangeTypeFilter={setAerialTypeFilter}
                    roomFilter={aerialRoomFilter}
                    onChangeRoomFilter={setAerialRoomFilter}
                    radiusKm={aerialRadiusKm}
                    onChangeRadiusKm={setAerialRadiusKm}
                    dateFilter={aerialDateFilter}
                    onChangeDateFilter={setAerialDateFilter}
                    shiftFilter={aerialShiftFilter}
                    onChangeShiftFilter={setAerialShiftFilter}
                    onOpenUnitModal={openReservableOrOption}
                    onSwitchToView={onSwitchToView}
                    onOpenRoller={onOpenRoller}
                    onOpenCoverFlow={onOpenCoverFlow}
                  />
                )}
              />
            );
          })()}

          {/* Regla 4: Registros con rubro no especificado (separados y claramente etiquetados) */}
          {registrosRubroNoEspecificado.length > 0 && (
            <div className="rounded-3xl border border-[#D8D0BE] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#141E16] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-md bg-[#EFE9DA] dark:bg-[#1F2D21] text-[#4F5B69] dark:text-[#D5CBB8]">
                    Rubro no especificado ({registrosRubroNoEspecificado.length})
                  </span>
                  <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] mt-1">
                    Estos registros no indican con claridad su rubro, por lo que no se presentan como coincidencia exacta de {rubroSolicitado || RUBRO_LABELS[activeCategory]}.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {registrosRubroNoEspecificado.map((op) => (
                  <div
                    key={`unspec-${op.negocio_id}-${op.servicio_id || 0}`}
                    className="rounded-2xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#0E150F] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {isSafePhotoUrl(op.foto_url) ? (
                        <img
                          src={op.foto_url || ''}
                          alt={op.es_negocio ? op.negocio_nombre : op.titulo}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover border border-[#E2D9C6] dark:border-[#243227] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] flex items-center justify-center text-[#7B8694] shrink-0">
                          <ImageIcon className="w-5 h-5 opacity-50" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase text-[#8C7330] dark:text-[#C8AE5E]">
                          Rubro no especificado
                        </p>
                        <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                          {op.es_negocio ? op.negocio_nombre : op.titulo}
                        </p>
                        <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] truncate">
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
                          className="min-h-[36px] px-2.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openCatalogItemOrBusiness(op)}
                        className="min-h-[36px] px-3.5 rounded-xl border border-[#D8D0BE] dark:border-[#2E3D31] text-xs font-mono-tabular font-bold text-[#041E42] dark:text-[#F5F2E9] shrink-0"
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
            <div className="rounded-3xl border border-[#1D56F0]/25 dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#141E16] p-5 space-y-3">
              <div>
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-md bg-[#1D56F0]/10 dark:bg-[#C8AE5E]/15 text-[#1D56F0] dark:text-[#C8AE5E]">
                  Alternativas aparte en otros rubros ({alternativasOtrosRubros.length})
                </span>
                <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] mt-1">
                  Se muestran por separado al no haber resultados exactos en {rubroSolicitado || RUBRO_LABELS[activeCategory]}. No pertenecen al mismo sector.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {alternativasOtrosRubros.map((op) => (
                  <div
                    key={`other-${op.negocio_id}-${op.servicio_id || 0}`}
                    className="rounded-2xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#0E150F] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {isSafePhotoUrl(op.foto_url) ? (
                        <img
                          src={op.foto_url || ''}
                          alt={op.titulo}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover border border-[#E2D9C6] dark:border-[#243227] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] flex items-center justify-center text-[#1D56F0] dark:text-[#60A5FA] shrink-0">
                          <ImageIcon className="w-5 h-5 opacity-70" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[10px] font-extrabold uppercase text-[#1D56F0] dark:text-[#60A5FA]">
                          Otro rubro: {op.rubro_etiqueta || RUBRO_LABELS[op.categoria]}
                        </p>
                        <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                          {op.titulo}
                        </p>
                        <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] truncate">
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
      </div>

      {/* SUBVISTA: SUPER-APP TURISMO BOOKING CUSCO (5 PILARES) */}
      {subTab === 'BOOKING_HUB' && (
        <BookingCuscoHub
          initialTab={bookingInitialTab}
          initialTabSeq={bookingTabSeq}
          initialQuery={bookingInitialQuery}
          directorio={directorio}
          aerialUnits={aerialUnits}
          customerDoc={sharedCustomerDoc}
          onCustomerDocVerified={handleSharedDocSynced}
          onRequestIdentityGate={onRequestIdentityGate}
          onOrderCreated={onOrderCreated}
          onOpenSkyMap={(typeF, roomF) => {
            if (typeF) setAerialTypeFilter(typeF);
            if (roomF) setAerialRoomFilter(roomF);
            setButacasViewMode('AERIAL');
            setSubTab('BUTACAS');
          }}
          onActiveTabChange={setBookingActiveTab}
          onBackHome={handleResetHome}
          speakReplies={speakReplies}
        />
      )}

      {/* SUBVISTA: DIVISAS */}
      {subTab === 'DIVISAS' && (
        <section className="rounded-3xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#041E42] dark:text-[#C8AE5E]">
                Mesa de Cambio & Tasas Preferenciales
              </h2>
              <p className="text-xs sm:text-sm text-[#4F5B69] dark:text-[#B9C4BA]">
                Reserva tu tipo de cambio y obtén un código garantizado de retiro en ventanilla
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDivisaOp('COMPRA')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border ${
                  divisaOp === 'COMPRA'
                    ? 'bg-[#041E42] text-[#F6C700] border-[#041E42] dark:bg-[#A6904B] dark:text-white dark:border-[#A6904B]'
                    : 'border-[#D5CBB8] dark:border-white/15'
                }`}
              >
                Vender Divisa (Recibes S/)
              </button>
              <button
                type="button"
                onClick={() => setDivisaOp('VENTA')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border ${
                  divisaOp === 'VENTA'
                    ? 'bg-[#041E42] text-[#F6C700] border-[#041E42] dark:bg-[#A6904B] dark:text-white dark:border-[#A6904B]'
                    : 'border-[#D5CBB8] dark:border-white/15'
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
                className="min-h-[44px] px-4 rounded-xl border border-[#1D56F0]/35 bg-[#FAF7F0] dark:bg-[#0E150F] text-sm font-mono-tabular"
              />
              <div className="min-h-[44px] px-4 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/8 flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-emerald-700 dark:text-emerald-300 font-semibold">
                  ✓ {clienteNombre} · {docVerificado.tipo} {docVerificado.numero} · {clienteTelefono}
                </span>
                <button
                  type="button"
                  onClick={() => setShowEditCustomerData(true)}
                  className="text-[11px] font-bold text-[#1D56F0] dark:text-[#C8AE5E] underline shrink-0"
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
                className="min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#0E150F] text-sm font-mono-tabular"
              />
              <input
                type="text"
                value={clienteNombre}
                onChange={(e) => setClienteNombre(e.target.value)}
                placeholder="Tu nombre completo"
                className="min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#0E150F] text-sm"
              />
              <input
                type="tel"
                value={clienteTelefono}
                onChange={(e) => setClienteTelefono(e.target.value)}
                placeholder="WhatsApp (+51...)"
                className="min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#0E150F] text-sm"
              />
            </div>
          )}

          {divisaLockCode && (
            <div className="rounded-2xl border border-[#C8AE5E]/50 bg-[#A6904B]/12 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E]">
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
            <div className="rounded-2xl border border-[#C8AE5E]/50 bg-[#A6904B]/12 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#041E42] dark:text-[#F5F2E9]">
              <span>
                <strong>Documento Obligatorio:</strong> valida tu DNI, RUC o documento de extranjero antes de bloquear una tasa.
              </span>
              <button
                type="button"
                onClick={() => onRequestIdentityGate?.()}
                className="px-3 py-1.5 rounded-xl bg-[#F6C700] text-[#041E42] font-bold"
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
                  className="rounded-2xl border border-[#E2D9C6] dark:border-white/10 p-5 flex items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <p className="text-xs text-[#4F5B69] dark:text-[#B9C4BA]">
                      {r.negocio_nombre} · {r.zona}
                    </p>
                    <p className="font-display text-2xl font-semibold">
                      {r.moneda_origen} / {r.moneda_destino}
                    </p>
                    <p className="text-xs font-mono-tabular text-[#4F5B69] dark:text-[#B9C4BA]">
                      Compra {r.tasa_compra.toFixed(3)} · Venta {r.tasa_venta.toFixed(3)}
                    </p>
                  </div>
                  <div className="text-right space-y-2">
                    <p className="font-mono-tabular text-lg font-semibold">S/ {est}</p>
                    <button
                      type="button"
                      disabled={!isDocValid}
                      onClick={() => handleLockRate(r)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-xs font-semibold whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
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

      {/* SUBVISTA: MAPA AÉREO SKY VIEW + BUTACAS INTERPROVINCIALES */}
      {subTab === 'BUTACAS' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#141E16] p-2">
            <div className="inline-flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setButacasViewMode('AERIAL')}
                className={`min-h-[42px] px-4 rounded-xl text-xs font-extrabold transition-all ${
                  butacasViewMode === 'AERIAL'
                    ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-white shadow-xs'
                    : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#D5D1C5] border border-[#D5CBB8] dark:border-white/15 hover:border-[#041E42]'
                }`}
              >
                Mapa Aéreo Sky View · Sprinter, Van, Bus &amp; Hoteles ({aerialUnits.length})
              </button>
              <button
                type="button"
                onClick={() => setButacasViewMode('VINICUNCA')}
                className={`min-h-[42px] px-4 rounded-xl text-xs font-extrabold transition-all ${
                  butacasViewMode === 'VINICUNCA'
                    ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-white shadow-xs'
                    : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#D5D1C5] border border-[#D5CBB8] dark:border-white/15 hover:border-[#041E42]'
                }`}
              >
                Butacas Rápidas · Vinicunca &amp; Rutas ({rutasButacas.length + 1})
              </button>
            </div>
            <span className="text-[11px] font-semibold text-[#8C7330] dark:text-[#C8AE5E] px-2">
              Sincronizado con Firebase RTDB
            </span>
          </div>

          {butacasViewMode === 'AERIAL' ? (
            <AerialSkyReservationMap
              key={`sky-planet-${skyPlanetContext?.seq || 0}`}
              fullScreenDefault
              units={aerialUnits}
              userLat={coords.lat}
              userLng={coords.lng}
              gpsLive={gpsStatus === 'live'}
              onRequestGps={requestGps}
              typeFilter={aerialTypeFilter}
              onChangeTypeFilter={setAerialTypeFilter}
              roomFilter={aerialRoomFilter}
              onChangeRoomFilter={setAerialRoomFilter}
              radiusKm={aerialRadiusKm}
              onChangeRadiusKm={setAerialRadiusKm}
              dateFilter={aerialDateFilter}
              onChangeDateFilter={setAerialDateFilter}
              shiftFilter={aerialShiftFilter}
              onChangeShiftFilter={setAerialShiftFilter}
              onOpenUnitModal={openReservableOrOption}
              activePlanetLabel={skyPlanetContext?.label || null}
              planetCtaLabel={skyPlanetContext?.ctaLabel || null}
              focusCenter={skyPlanetContext?.focusCenter || null}
              onExitFullScreen={() => {
                if (skyPlanetContext) {
                  setSkyPlanetContext(null);
                  setSubTab('CONCIERGE');
                  setConciergeMode('SPHERE_IDLE');
                }
              }}
              onPlanetCtaAction={() => {
                const pl = skyPlanetContext?.planet;
                setSkyPlanetContext(null);
                if (pl === 'ALOJAMIENTO') openBookingHubTab('ALOJAMIENTO');
                else if (pl === 'VUELOS') openBookingHubTab('VUELOS');
                else if (pl === 'COCHES') openBookingHubTab('COCHES');
                else if (pl === 'ATRACCIONES') openBookingHubTab('ATRACCIONES');
                else if (pl === 'TRASLADOS') setButacasViewMode('VINICUNCA');
                else if (pl === 'TAXI') {
                  setSubTab('CONCIERGE');
                  setQuery('quiero un taxi');
                  void handleSearch('quiero un taxi', 'TRANSPORTE');
                } else if (pl === 'COMERCIOS') {
                  openComerciosFlipcard();
                }
              }}
            />
          ) : (() => {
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
          <section className="rounded-3xl chuspa-paper-card text-[#041E42] p-6 sm:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.16em] text-[#8C7330] font-bold">
                  Cotizador Turístico & Mapa de Cabina en Tiempo Real
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42] mt-1">
                  Reserva de Butacas VIP & Tours Cusco
                </h2>
                <p className="text-xs sm:text-sm text-[#4F5B69]">
                  Compara operador directo vs agencia completa y elige tu asiento exacto (Ventana / Pasillo).
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs bg-[#FAF7F0] border border-[#E2D9C6] px-3.5 py-2 rounded-xl">
                <span className="flex items-center gap-1.5 text-[#15803D] font-semibold">
                  <span className="w-3 h-3 rounded-sm bg-emerald-100 border border-[#15803D]" /> Libre
                </span>
                <span className="flex items-center gap-1.5 text-[#8C7330] font-semibold">
                  <span className="w-3 h-3 rounded-sm bg-[#F6C700] border border-[#D9B000]" /> Tu Elección
                </span>
                <span className="flex items-center gap-1.5 text-[#4F5B69] font-semibold">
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
                    : 'border-[#E2D9C6] bg-[#FAF7F0] hover:border-[#C8AE5E]'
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
                <p className="font-display text-lg font-bold text-[#041E42] mt-2">
                  Transportes Cordillera Andina
                </p>
                <p className="text-xs text-[#4F5B69] mt-0.5">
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
                    ? 'border-[#041E42] bg-[#FFFDF2] ring-2 ring-[#F6C700]/70'
                    : 'border-[#E2D9C6] bg-[#FAF7F0] hover:border-[#C8AE5E]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#8C7330]">
                    Full Agency Todo Incluido
                  </span>
                  <span className="font-mono-tabular text-xl font-black text-[#041E42]">
                    S/ 85.00
                  </span>
                </div>
                <p className="font-display text-lg font-bold text-[#041E42] mt-2">
                  Q&apos;eswachaka Perú Tours
                </p>
                <p className="text-xs text-[#4F5B69] mt-0.5">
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
                      ? 'border-[#041E42] bg-[#FFFDF2] text-[#041E42] font-bold'
                      : 'border-[#E2D9C6] bg-[#FAF7F0] text-[#4F5B69] hover:border-[#C8AE5E]'
                  }`}
                >
                  <div className="font-bold text-[#041E42]">{r.ruta}</div>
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
                  <p className="text-sm font-bold text-[#041E42]">
                    {seatSuccess.nota || `Ruta ${seatSuccess.codigo_ruta}`} · Asiento #{seatSuccess.asiento_numero}
                  </p>
                </div>
                <div className="font-mono-tabular text-xl font-black text-[#041E42] bg-white px-4 py-2 rounded-xl border border-emerald-300">
                  PIN Abordaje: {seatSuccess.cliente_pin}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-6 rounded-3xl border border-[#E2D9C6] dark:border-[#C8AE5E]/30 p-5 bg-[#FAF7F0] dark:bg-[#141E16] space-y-4">
                <div className="flex items-center justify-between text-xs text-[#4F5B69] dark:text-[#C8CFC4] font-medium">
                  <span>{activeRoute.unidad}</span>
                  <span className="font-mono-tabular font-bold text-[#041E42] dark:text-[#F6C700]">
                    {Math.max(0, activeRoute.total_asientos - activeRoute.asientos_ocupados.length)} libres
                  </span>
                </div>

                {activeRoute.id === 999 ? (
                  <div className="max-w-xs mx-auto space-y-2.5 border border-[#D5CBB8] dark:border-[#C8AE5E]/35 rounded-3xl p-4 bg-white dark:bg-[#0E150F] shadow-xs">
                    <div className="grid grid-cols-4 gap-2 pb-2.5 border-b border-[#E2D9C6] dark:border-white/15">
                      <div className="col-span-2 h-12 rounded-xl bg-[#FAF7F0] dark:bg-[#1B271D] border border-[#E2D9C6] dark:border-white/15 flex items-center justify-center text-[11px] font-bold text-[#4F5B69] dark:text-[#C8CFC4]">
                        Chofer
                      </div>
                      <div className="flex items-center justify-center text-[10px] font-semibold text-[#4F5B69] dark:text-[#C8CFC4]">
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
                                ? 'bg-[#ECE6DA] dark:bg-[#1E2820] border-[#D5CBB8] dark:border-white/10 text-[#7B8694] cursor-not-allowed line-through'
                                : chosen
                                ? 'bg-[#F6C700] border-[#D9B000] text-[#041E42] scale-105'
                                : 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 text-[#15803D] dark:text-[#4ADE80] hover:bg-emerald-100'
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
                                  ? 'bg-[#ECE6DA] dark:bg-[#1E2820] border-[#D5CBB8] dark:border-white/10 text-[#7B8694] cursor-not-allowed line-through'
                                  : chosen
                                  ? 'bg-[#F6C700] border-[#D9B000] text-[#041E42] scale-105'
                                  : 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 text-[#15803D] dark:text-[#4ADE80] hover:bg-emerald-100'
                              }`}
                            >
                              #{num}
                            </button>
                          );
                        })}
                        <div className="text-center text-[9px] font-bold tracking-widest text-[#7B8694]">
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
                                  ? 'bg-[#ECE6DA] dark:bg-[#1E2820] border-[#D5CBB8] dark:border-white/10 text-[#7B8694] cursor-not-allowed line-through'
                                  : chosen
                                  ? 'bg-[#F6C700] border-[#D9B000] text-[#041E42] scale-105'
                                  : 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 text-[#15803D] dark:text-[#4ADE80] hover:bg-emerald-100'
                              }`}
                            >
                              #{num}
                            </button>
                          );
                        })}
                      </div>
                    ))}

                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#E2D9C6] dark:border-white/15">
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
                                ? 'bg-[#ECE6DA] dark:bg-[#1E2820] border-[#D5CBB8] dark:border-white/10 text-[#7B8694] cursor-not-allowed line-through'
                                : chosen
                                ? 'bg-[#F6C700] border-[#D9B000] text-[#041E42] scale-105'
                                : 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 text-[#15803D] dark:text-[#4ADE80] hover:bg-emerald-100'
                            }`}
                          >
                            #{num}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (() => {
                  const totalRouteSeats = Math.max(6, activeRoute.total_asientos || 15);
                  const remainingRouteSeats = Array.from(
                    { length: Math.max(0, totalRouteSeats - 1) },
                    (_, i) => i + 2
                  );
                  const routeRows: number[][] = [];
                  for (let i = 0; i < remainingRouteSeats.length; i += 3) {
                    routeRows.push(remainingRouteSeats.slice(i, i + 3));
                  }
                  return (
                    <div className="max-w-xs mx-auto space-y-2.5 border border-[#D5CBB8] dark:border-[#C8AE5E]/35 rounded-3xl p-4 bg-white dark:bg-[#0E150F] shadow-xs">
                      <div className="grid grid-cols-4 gap-2 pb-2.5 border-b border-[#E2D9C6] dark:border-white/15">
                        <div className="col-span-2 h-12 rounded-xl bg-[#FAF7F0] dark:bg-[#1B271D] border border-[#E2D9C6] dark:border-white/15 flex items-center justify-center text-[11px] font-bold text-[#4F5B69] dark:text-[#C8CFC4]">
                          Chofer
                        </div>
                        <div className="flex items-center justify-center text-[10px] font-semibold text-[#4F5B69] dark:text-[#C8CFC4]">
                          Puerta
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
                                  ? 'bg-[#ECE6DA] dark:bg-[#1E2820] border-[#D5CBB8] dark:border-white/10 text-[#7B8694] cursor-not-allowed line-through'
                                  : chosen
                                  ? 'bg-[#F6C700] border-[#D9B000] text-[#041E42] scale-105'
                                  : 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 text-[#15803D] dark:text-[#4ADE80] hover:bg-emerald-100'
                              }`}
                            >
                              #{num}
                            </button>
                          );
                        })}
                      </div>
                      {routeRows.map((row, rIdx) => (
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
                                    ? 'bg-[#ECE6DA] dark:bg-[#1E2820] border-[#D5CBB8] dark:border-white/10 text-[#7B8694] cursor-not-allowed line-through'
                                    : chosen
                                    ? 'bg-[#F6C700] border-[#D9B000] text-[#041E42] scale-105'
                                    : 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 text-[#15803D] dark:text-[#4ADE80] hover:bg-emerald-100'
                                }`}
                              >
                                #{num}
                              </button>
                            );
                          })}
                          <div className="text-center text-[9px] font-bold tracking-widest text-[#7B8694]">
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
                                    ? 'bg-[#ECE6DA] dark:bg-[#1E2820] border-[#D5CBB8] dark:border-white/10 text-[#7B8694] cursor-not-allowed line-through'
                                    : chosen
                                    ? 'bg-[#F6C700] border-[#D9B000] text-[#041E42] scale-105'
                                    : 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 text-[#15803D] dark:text-[#4ADE80] hover:bg-emerald-100'
                                }`}
                              >
                                #{num}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <form onSubmit={handleReserveSeat} className="lg:col-span-6 space-y-4">
                <div className="rounded-2xl chuspa-ticket-card p-4 space-y-1">
                  <span className="text-[11px] uppercase tracking-wider text-[#8C7330] font-bold">
                    Resumen de Butaca
                  </span>
                  <p className="text-sm font-bold text-[#041E42]">
                    {selectedSeatNum
                      ? `Asiento #${selectedSeatNum} (${activeRoute.id === 999 ? seatLabel(selectedSeatNum) : 'VIP Sprinter'}) · ${formatSoles(activeRoute.precio_centavos)}`
                      : 'Toca un asiento libre en verde en el mapa de cabina'}
                  </p>
                </div>
                <div
                  className={`rounded-2xl border p-3.5 text-xs flex items-center justify-between gap-2 ${
                    isDocValid && docVerificado
                      ? 'border-emerald-300 bg-emerald-50 text-[#15803D]'
                      : 'border-[#C8AE5E]/55 bg-[#FFFDF2] text-[#8C7330]'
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
                      className="px-3 py-1.5 rounded-lg bg-[#F6C700] text-[#041E42] font-bold shrink-0"
                    >
                      Validar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowEditCustomerData((v) => !v)}
                      className="text-xs font-bold text-[#041E42] underline shrink-0"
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
                      className="w-full min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] bg-white text-sm text-[#041E42]"
                    />
                    <input
                      type="tel"
                      required
                      value={clienteTelefono}
                      onChange={(e) => setClienteTelefono(e.target.value)}
                      placeholder="WhatsApp (+51...)"
                      className="w-full min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] bg-white text-sm text-[#041E42]"
                    />
                  </>
                )}
                <button
                  type="submit"
                  disabled={!selectedSeatNum || !isDocValid}
                  onClick={() => {
                    if (!selectedSeatRoute) setSelectedSeatRoute(activeRoute);
                  }}
                  className="w-full min-h-[50px] rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] text-xs font-extrabold uppercase tracking-wider chuspa-tactile-btn disabled:opacity-40 disabled:cursor-not-allowed"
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
        </div>
      )}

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
          className="pointer-events-auto fixed inset-0 z-[1150] bg-[#041E42]/68 dark:bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl chuspa-paper-card p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#8C7330]">
                  {selectedBusinessDrawer.zona || 'Cusco'} ·{' '}
                  {selectedBusinessDrawer.horario || 'Horario verificado'}
                </p>
                <h3 className="font-display text-2xl font-bold text-[#041E42]">
                  {selectedBusinessDrawer.negocio_nombre}
                </h3>
                <p className="text-xs text-[#4F5B69] mt-1">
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
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1.5 chuspa-tactile-btn"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Chat</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedBusinessDrawer(null)}
                  aria-label="Cerrar establecimiento"
                  className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D5CBB8] bg-white flex items-center justify-center text-[#4F5B69] hover:text-[#041E42]"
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
                          <div className="w-14 h-14 rounded-xl bg-white border border-[#E2D9C6] flex items-center justify-center text-[#7B8694] shrink-0">
                            <ImageIcon className="w-5 h-5 opacity-60" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#041E42] truncate">{srv.nombre}</p>
                          <p className="text-xs text-[#4F5B69] line-clamp-2">{srv.descripcion}</p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span className="text-sm font-mono-tabular font-extrabold text-[#041E42]">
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
                              className="min-h-[36px] px-2.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1"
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
                            className="min-h-[36px] px-3.5 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] text-xs font-extrabold chuspa-tactile-btn"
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
                <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] py-4 text-center">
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
          className="pointer-events-auto fixed inset-0 z-[1380] bg-[#041E42]/68 dark:bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl chuspa-paper-card p-6 space-y-5 max-h-[90vh] overflow-y-auto sf-fly-left ${
              closingOptionAnim === 'out-left'
                ? 'sf-fly-out-left'
                : closingOptionAnim === 'out-right'
                ? 'sf-fly-out-right'
                : ''
            }`}
          >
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
                onClick={() => {
                  playArcadeMenuWhoosh();
                  setClosingOptionAnim('out-left');
                  window.setTimeout(() => {
                    setClosingOptionAnim('idle');
                    setSelectedOption(null);
                  }, 220);
                }}
                aria-label="Cerrar"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] flex items-center justify-center text-[#4F5B69] dark:text-[#D5CBB8] hover:text-[#041E42] dark:hover:text-[#F5F2E9] shrink-0 sf-arcade-btn"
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
              <div className="rounded-xl border border-[#E11D48]/35 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs font-medium text-[#E11D48] dark:text-[#FB7185]">
                {sheetError}
              </div>
            )}

            <form onSubmit={handleConfirmOrder} className="space-y-4">
              {selectedOption.tipo === 'TAXI' && (
                <div>
                  <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#D5CBB8] mb-1">
                    Destino en Cusco
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      required
                      value={destino}
                      onChange={(e) => setDestino(e.target.value)}
                      placeholder="Ej: Aeropuerto Velasco Astete / Hotel Belmond"
                      className="w-full min-h-[44px] pl-4 pr-11 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#0E150F] text-sm text-[#041E42] dark:text-[#F5F2E9] placeholder:text-[#7B8694]"
                    />
                    <button
                      type="button"
                      onClick={() => handleVoiceCapture((txt) => setDestino(txt))}
                      aria-label="Dictar destino por voz"
                      className="absolute right-2 w-8 h-8 rounded-lg flex items-center justify-center text-[#4F5B69] hover:text-[#041E42] dark:text-[#C8AE5E]"
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Datos del Titular: si ya ingresó con documento + WhatsApp al entrar, NO se vuelven a pedir */}
              {isDocValid && docVerificado && clienteTelefono.trim().length >= 6 && !showEditCustomerData ? (
                <div className="rounded-2xl border border-[#16A34A]/40 bg-[#16A34A]/10 p-3.5 flex items-start justify-between gap-3">
                  <div className="space-y-0.5 text-xs">
                    <p className="font-bold text-[#15803D] dark:text-[#4ADE80] flex items-center gap-1.5">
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
                    <p className="font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                      {clienteNombre || docVerificado.nombre_completo}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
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
                        className="min-h-[40px] px-2.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs font-semibold"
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
                        className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs font-mono-tabular placeholder:text-[#7B8694]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleVerifyCustomerDoc()}
                        disabled={docLookupLoading}
                        className="min-h-[40px] px-3 rounded-xl bg-[#1D56F0] hover:bg-[#1647CC] text-white text-xs font-bold whitespace-nowrap"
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
                        className="w-full min-h-[38px] px-3 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-white dark:bg-[#141E16] text-xs"
                      />
                    )}
                    {docLookupError && <p className="text-[11px] text-[#C81E5B]">{docLookupError}</p>}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[#4F5B69] dark:text-[#B9C4BA] mb-1">
                        {docTipo === 'RUC' ? 'Razón Social' : 'Nombre completo'}
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          required
                          value={clienteNombre}
                          onChange={(e) => setClienteNombre(e.target.value)}
                          placeholder="Camila Mendoza"
                          className="w-full min-h-[44px] pl-4 pr-10 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#0E150F] text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => handleVoiceCapture((txt) => setClienteNombre(txt))}
                          aria-label="Dictar nombre por voz"
                          className="absolute right-2 w-7 h-7 rounded-lg flex items-center justify-center text-[#4F5B69] hover:text-[#1D56F0]"
                        >
                          <Mic className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-[#4F5B69] dark:text-[#B9C4BA] mb-1">
                        WhatsApp (recibirás tu PIN)
                      </label>
                      <input
                        type="tel"
                        required
                        value={clienteTelefono}
                        onChange={(e) => setClienteTelefono(e.target.value)}
                        placeholder="+51984123456"
                        className="w-full min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#0E150F] text-sm"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="space-y-2.5">
                <label className="block text-xs text-[#4F5B69] dark:text-[#B9C4BA] mb-1.5">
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
                          ? 'bg-[#041E42] text-[#F6C700] border-[#041E42] dark:bg-[#A6904B] dark:text-white dark:border-[#A6904B]'
                          : 'border-[#D5CBB8] dark:border-white/15 text-[#4F5B69] dark:text-[#B9C4BA]'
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
                <label className="block text-xs text-[#4F5B69] dark:text-[#B9C4BA] mb-1">
                  Código de promotor o concierge (opcional)
                </label>
                <input
                  type="text"
                  value={promotorCodigo}
                  onChange={(e) => setPromotorCodigo(e.target.value)}
                  placeholder="Ej: CUSCOVIP"
                  className="w-full min-h-[44px] px-4 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#0E150F] text-sm uppercase font-mono-tabular"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    playArcadeMenuWhoosh();
                    setClosingOptionAnim('out-left');
                    window.setTimeout(() => {
                      setClosingOptionAnim('idle');
                      setSelectedOption(null);
                    }, 220);
                  }}
                  className="flex-1 min-h-[48px] rounded-xl border border-[#D5CBB8] dark:border-white/15 text-sm font-medium text-[#4F5B69] dark:text-[#B9C4BA] hover:bg-black/5 dark:hover:bg-white/5 sf-arcade-btn"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingOrder || docLookupLoading || !isDocValid}
                  className="flex-1 min-h-[48px] rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed sf-arcade-btn"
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
          onActiveTicketChange={setActiveSosTicket}
        />
      )}

      {/* Barra flotante inferior de voz ampliada La Chuspa (sin +, cámara ni micro suelto) */}
      <div className="pointer-events-auto fixed bottom-2.5 inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-xl z-[950]">
        {!liveVoiceMode ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = voiceInputText.trim();
              if (!trimmed) {
                setLiveVoiceMode(true);
                handleVoiceCapture();
                return;
              }
              setLastTranscript(trimmed);
              setQuery(trimmed);
              setSelectedRubro(null);
              setShowRoller(false);
              setShowCoverFlow(false);
              void handleSearch(trimmed);
            }}
            aria-label="Barra de agente La Chuspa"
            className="game3d-card w-full rounded-full bg-[#041E42]/96 dark:bg-[#141E16]/96 border-2 border-[#C8AE5E]/75 shadow-[0_18px_46px_-12px_rgba(4,30,66,0.85)] px-2.5 py-1.5 flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={voiceInputText}
              onChange={(e) => setVoiceInputText(e.target.value)}
              placeholder="Pregúntale a La Chuspa..."
              className="flex-1 min-w-0 bg-transparent text-sm text-[#FAF7F0] placeholder:text-[#D5CBB8]/80 px-3 py-2 focus:outline-none"
            />

            {voiceInputText.trim() && (
              <button
                type="submit"
                disabled={loading}
                aria-label="Enviar consulta"
                className="w-10 h-10 rounded-full bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] flex items-center justify-center shrink-0 transition-colors disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setLiveVoiceMode(true);
                handleVoiceCapture();
              }}
              aria-label="Hablar con La Chuspa"
              title="Hablar en vivo con La Chuspa"
              className="h-11 min-w-[122px] sm:min-w-[152px] px-4 rounded-full bg-[#1D56F0] hover:bg-[#1647CC] text-white ring-1 ring-[#60A5FA]/50 flex items-center justify-center gap-2 shrink-0 transition-transform active:scale-95 shadow-[0_6px_18px_rgba(29,86,240,0.45)]"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
                <rect x="4.5" y="10" width="2.2" height="4" rx="1.1" fill="currentColor" />
                <rect x="8.8" y="6" width="2.2" height="12" rx="1.1" fill="currentColor" />
                <rect x="13.1" y="8" width="2.2" height="8" rx="1.1" fill="currentColor" />
                <rect x="17.4" y="10" width="2.2" height="4" rx="1.1" fill="currentColor" />
              </svg>
              <span className="text-xs font-extrabold tracking-wide">Hablar</span>
            </button>
          </form>
        ) : (
          <div
            role="region"
            aria-label="La Chuspa · Conversación por voz"
            className="game3d-card w-full rounded-full bg-[#0E150F]/97 border-2 border-[#C8AE5E]/75 shadow-[0_20px_54px_-10px_rgba(4,30,66,0.9)] px-2 py-1.5 flex items-center justify-between gap-2"
          >
            <button
              type="button"
              onClick={() => {
                if (voiceActive) {
                  stopVoiceListeningOnly();
                } else {
                  handleVoiceCapture();
                }
              }}
              aria-label={voiceActive ? 'Escuchando · Pulsa para pausar' : 'Pulsa para hablar con La Chuspa'}
              className={`chuspa-live-voice-orb ${
                voiceActive || avatarSpeaking ? 'is-active' : ''
              } h-12 flex-1 min-w-[180px] rounded-full border border-[#60A5FA]/50 overflow-hidden flex items-center justify-center gap-2.5 px-5 transition-transform active:scale-[0.98]`}
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-white shrink-0 relative z-10" aria-hidden="true">
                <rect x="4.5" y="10" width="2.2" height="4" rx="1.1" fill="currentColor" />
                <rect x="8.8" y="6" width="2.2" height="12" rx="1.1" fill="currentColor" />
                <rect x="13.1" y="8" width="2.2" height="8" rx="1.1" fill="currentColor" />
                <rect x="17.4" y="10" width="2.2" height="4" rx="1.1" fill="currentColor" />
              </svg>
              <span className="relative z-10 text-xs sm:text-sm font-extrabold tracking-wide text-white/95 drop-shadow-sm truncate">
                {voiceActive ? 'Escuchando...' : loading ? 'Buscando...' : 'Habla con La Chuspa'}
              </span>
            </button>

            <button
              type="button"
              onClick={stopLiveVoice}
              aria-label="Cerrar voz La Chuspa"
              title="Finalizar voz"
              className="w-11 h-11 rounded-full bg-[#18241A] hover:bg-[#E11D48]/25 border border-[#C8AE5E]/30 text-[#F5F2E9] flex items-center justify-center shrink-0 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>

      <ReservableResourceModal
        unit={activeReservableUnit}
        initialRoomFilter={aerialRoomFilter}
        preselectedRoomId={preselectedRoomId}
        dateLabel={
          AERIAL_DATE_OPTIONS.find((d) => d.key === aerialDateFilter)?.label || 'Hoy'
        }
        shiftLabel={
          AERIAL_SHIFT_OPTIONS.find((s) => s.key === aerialShiftFilter)?.label || 'Turno elegido'
        }
        customerDoc={sharedCustomerDoc}
        defaultName={clienteNombre}
        defaultPhone={clienteTelefono}
        directorio={directorio}
        speakReplies={speakReplies}
        onClose={() => {
          setActiveReservableUnit(null);
          setPreselectedRoomId(null);
        }}
        onRequestIdentityGate={onRequestIdentityGate}
        onUnitUpdated={(updated) => {
          setReservablesBase((prev) => {
            const exists = prev.some((u) => u.id === updated.id);
            return exists
              ? prev.map((u) => (u.id === updated.id ? updated : u))
              : [updated, ...prev];
          });
          setActiveReservableUnit(updated);
        }}
        onOrderCreated={onOrderCreated}
      />

      <GoogleEarthExplorerModal
        planet={activeEarthPlanet}
        userLat={coords.lat}
        userLng={coords.lng}
        units={aerialUnits}
        directorio={directorio}
        onClose={() => setActiveEarthPlanet(null)}
        onOpenBookingPillar={(pillar, customQuery) => {
          openBookingHubTab(pillar, customQuery);
        }}
        onOpenTaxiInDrive={() => {
          setQuery('quiero un taxi');
          void handleSearch('quiero un taxi', 'TRANSPORTE');
        }}
        onOpenComerciosFlipcard={openComerciosFlipcard}
        onOpenSkyReservationMap={() => {
          setQuery('Mapa Aéreo · Sprinter, Van, Bus & Hoteles');
          void handleSearch('mapa aereo sprinter van bus hoteles');
        }}
        onOpenReservableUnit={(unit) => openReservableOrOption(unit)}
        onOpenBusinessDrawer={(negocioId) => {
          const hit = featuredHomeOpciones.find((o) => o.negocio_id === negocioId);
          if (hit) openCatalogItemOrBusiness(hit);
        }}
      />
    </div>
  );
};
