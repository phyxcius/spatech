import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Compass,
  Hotel,
  MapPin,
  MessageCircle,
  Mountain,
  Navigation,
  Pill,
  Plus,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { emitCenterNotification } from '../lib/notifications.ts';
import {
  formatPeruLookupError,
  isValidForeignDoc,
  type PeruDocumentLookupResult,
} from '../lib/peruDocs.ts';
import { isValidApprovalCode, isValidPeruYapePhone } from '../lib/mercadopago.ts';
import {
  AIRPORT_TRANSFER_LEG_CENTAVOS,
  computeClientActivityAmountCentavos,
  CUSCO_ACTIVITIES,
  CUSCO_DESTINATIONS,
  CUSCO_TRAVEL_IDEAS,
  RESIDENT_DISCOUNT_RATE,
  SOROCHE_KIT_PRICE_CENTAVOS,
  TRAVEL_NATIONALITIES,
  TRAVEL_ORIGINS_SUGGESTIONS,
  type TravelActivityItem,
  type TravelDestinationStop,
  type TravelIdea,
} from '../lib/travelCompositorCatalog.ts';
import {
  formatSoles,
  type DirectorioNegocio,
  type MetodoPago,
  type PedidoPublico,
  type ServicioCatalogo,
  type SharedCustomerDoc,
} from '../types.ts';
import {
  YapePlinTransferCheckoutBox,
  type NegocioPagoInfo,
} from './YapePlinTransferCheckoutBox.tsx';

export interface TravelCompositorCuscoProps {
  directorio: DirectorioNegocio[];
  allServicios: ServicioCatalogo[];
  customerDoc: SharedCustomerDoc | null;
  initialQuery?: string;
  onCustomerDocVerified?: (doc: SharedCustomerDoc) => void;
  onOrderCreated: (pedido: PedidoPublico, pin: string) => void;
  onOpenBusinessChat?: (
    negocioId: number,
    negocioName: string,
    product?: { titulo: string; precioCentavos: number; fotoUrl?: string | null }
  ) => void;
  onSwitchToDirectoryMap?: () => void;
}

interface ProviderNoticeItem {
  pedido_codigo: string;
  negocio_id: number;
  negocio_codigo: string;
  negocio_nombre: string;
  rubro: string;
  servicio: string;
  monto_centavos: number;
  estado: string;
}

interface PlannerStopState {
  stop: TravelDestinationStop;
  nights: number;
  includeHotel: boolean;
}

type EngineModeTab = 'AI_TRIPS' | 'TRIP_PLANNER' | 'MULTIDESTINO';
type IdeaCategoryFilter = 'TODAS' | 'CLÁSICO' | 'TREKKING' | 'CULTURAL' | 'LUJO';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const TravelCompositorCusco: React.FC<TravelCompositorCuscoProps> = ({
  directorio,
  allServicios,
  customerDoc,
  initialQuery = '',
  onCustomerDocVerified,
  onOrderCreated,
  onOpenBusinessChat,
  onSwitchToDirectoryMap,
}) => {
  const [engineMode, setEngineMode] = useState<EngineModeTab>('TRIP_PLANNER');
  const [ideas, setIdeas] = useState<TravelIdea[]>(CUSCO_TRAVEL_IDEAS);
  const [destinations, setDestinations] = useState<TravelDestinationStop[]>(CUSCO_DESTINATIONS);
  const [activities, setActivities] = useState<TravelActivityItem[]>(CUSCO_ACTIVITIES);
  const [ideaFilter, setIdeaFilter] = useState<IdeaCategoryFilter>('TODAS');
  const [activeIdeaId, setActiveIdeaId] = useState<string>(CUSCO_TRAVEL_IDEAS[0].id);

  // Parámetros del buscador estilo TravelC
  const [origin, setOrigin] = useState(TRAVEL_ORIGINS_SUGGESTIONS[0]);
  const [nationality, setNationality] = useState(TRAVEL_NATIONALITIES[0]);
  const [travelClass, setTravelClass] = useState<'Turista / Clásico' | 'Boutique 4★' | 'Lujo Panorámico'>('Boutique 4★');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date(Date.now() + 7 * 86400_000);
    return d.toISOString().slice(0, 10);
  });
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [residentDiscount, setResidentDiscount] = useState(false);

  // Estado del compositor
  const [includeTransport, setIncludeTransport] = useState(true);
  const [includeHotelGlobal, setIncludeHotelGlobal] = useState(false);
  const [sorocheKit, setSorocheKit] = useState(true);
  const [extraAcclimNights, setExtraAcclimNights] = useState(0);
  const [selectedActivityIds, setSelectedActivityIds] = useState<string[]>([
    'act-city-sacsayhuaman',
    'act-valle-sagrado-vip',
    'act-machu-picchu-tren',
    'act-almuerzo-aguas-calientes',
  ]);
  const [plannerStops, setPlannerStops] = useState<PlannerStopState[]>(() => [
    { stop: CUSCO_DESTINATIONS[1], nights: 1, includeHotel: false },
    { stop: CUSCO_DESTINATIONS[2], nights: 1, includeHotel: false },
    { stop: CUSCO_DESTINATIONS[0], nights: 2, includeHotel: false },
  ]);
  const [nextDestinationInput, setNextDestinationInput] = useState('');
  const [drawerStopId, setDrawerStopId] = useState<string | null>(null);

  // Checkout Unificado "Un solo pago"
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [clienteNombre, setClienteNombre] = useState(customerDoc?.nombre || '');
  const [clienteTelefono, setClienteTelefono] = useState(customerDoc?.whatsapp || '');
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
          source: customerDoc.tipo === 'RUC' ? 'SUNAT' : customerDoc.tipo === 'EXTRANJERO' ? 'MIGRACIONES_EXTRANJERO' : 'RENIEC',
          fuente: customerDoc.fuente || customerDoc.tipo,
        }
      : null
  );
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('TAPP');
  const [pagoTelefono, setPagoTelefono] = useState('');
  const [pagoCodigoAprobacion, setPagoCodigoAprobacion] = useState('');
  const [payerTappId, setPayerTappId] = useState('');
  const [transferConfirmed, setTransferConfirmed] = useState(false);
  const [selectedPagoInfo, setSelectedPagoInfo] = useState<NegocioPagoInfo | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Confirmación "Tu viaje está en marcha"
  const [confirmedBooking, setConfirmedBooking] = useState<{
    pedido: PedidoPublico;
    pin: string;
    totalCentavos: number;
    resumen: string;
    negocioNombre: string;
    startDate: string;
    adults: number;
    children: number;
    providerNotices: ProviderNoticeItem[];
  } | null>(null);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const leafletLayerRef = useRef<L.LayerGroup | null>(null);

  // Sincronizar con servidor /api/public/travel-compositor/ideas + directorio vivo
  useEffect(() => {
    let mounted = true;
    apiFetch<{
      ideas?: TravelIdea[];
      destinos?: TravelDestinationStop[];
      actividades?: TravelActivityItem[];
    }>('/api/public/travel-compositor/ideas')
      .then((res) => {
        if (!mounted) return;
        if (Array.isArray(res?.ideas) && res.ideas.length > 0) setIdeas(res.ideas);
        if (Array.isArray(res?.destinos) && res.destinos.length > 0) setDestinations(res.destinos);
        if (Array.isArray(res?.actividades) && res.actividades.length > 0) setActivities(res.actividades);
      })
      .catch(() => {
        // Fallback local catálogo completo
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const q = initialQuery.trim().toLowerCase();
    if (!q) return;
    if (/vinicunca|7 colores|humantay|trek/.test(q)) {
      const trekIdea = CUSCO_TRAVEL_IDEAS[1];
      setActiveIdeaId(trekIdea.id);
      setSelectedActivityIds(trekIdea.default_activity_ids);
    } else if (/machu\s*picchu|machupicchu/.test(q)) {
      const mpIdea = CUSCO_TRAVEL_IDEAS[0];
      setActiveIdeaId(mpIdea.id);
      setSelectedActivityIds([
        'act-machu-picchu-tren',
        'act-valle-sagrado-vip',
        'act-almuerzo-aguas-calientes',
      ]);
      setIncludeTransport(true);
      setSorocheKit(true);
    }
  }, [initialQuery]);

  useEffect(() => {
    if (!customerDoc) return;
    if (customerDoc.nombre) setClienteNombre(customerDoc.nombre);
    if (customerDoc.whatsapp) setClienteTelefono(customerDoc.whatsapp);
    setDocTipo(customerDoc.tipo);
    setDocNumero(customerDoc.numero);
    if (customerDoc.direccionFiscal) setClienteDireccionFiscal(customerDoc.direccionFiscal);
    if (customerDoc.verificado) {
      setDocVerificado({
        valid: true,
        validado: true,
        tipo: customerDoc.tipo,
        numero: customerDoc.numero,
        nombre_completo: customerDoc.nombre,
        direccion: customerDoc.direccionFiscal,
        source: customerDoc.tipo === 'RUC' ? 'SUNAT' : customerDoc.tipo === 'EXTRANJERO' ? 'MIGRACIONES_EXTRANJERO' : 'RENIEC',
      });
    }
  }, [customerDoc]);

  const tourismBusinesses = useMemo(
    () => directorio.filter((n) => n.rubro === 'TURISMO'),
    [directorio]
  );

  const primaryAgency = useMemo(() => {
    const firstAct = activities.find((a) => selectedActivityIds.includes(a.id));
    if (firstAct) {
      const byCode = tourismBusinesses.find((b) => b.codigo === firstAct.negocio_codigo);
      if (byCode) return byCode;
    }
    return tourismBusinesses[0] || { id: 3, codigo: 'NEG-TU-01', nombre: 'Apu Salkantay Atelier', zona: 'San Blas, Cusco' };
  }, [activities, selectedActivityIds, tourismBusinesses]);

  // Cargar datos de pago del negocio receptor
  useEffect(() => {
    if (!checkoutOpen || !primaryAgency?.id) return;
    apiFetch<NegocioPagoInfo>(`/api/public/negocios/${primaryAgency.id}/pago-info`)
      .then((info) => setSelectedPagoInfo(info))
      .catch(() => setSelectedPagoInfo(null));
  }, [checkoutOpen, primaryAgency?.id]);

  // Mezclar actividades base con servicios extras vivos de turismo si existen
  const combinedActivities = useMemo<TravelActivityItem[]>(() => {
    const extraFromCatalog: TravelActivityItem[] = allServicios
      .filter((s) => s.categoria === 'TURISMO' && s.disponible !== 0)
      .filter(
        (s) =>
          !activities.some(
            (base) =>
              base.titulo.toLowerCase().slice(0, 14) === s.nombre.toLowerCase().slice(0, 14)
          )
      )
      .slice(0, 4)
      .map((s) => ({
        id: `srv-${s.id}`,
        titulo: s.nombre,
        operador: s.negocio_nombre || 'Agencia Cusco Conectada',
        negocio_codigo: 'NEG-TU-01',
        destino_id: 'cusco-centro',
        duracion: s.duracion_min >= 360 ? 'Día completo' : 'Medio día',
        altitud_m: 3400,
        precio_pp_centavos: s.precio_centavos,
        descripcion: s.descripcion || 'Servicio turístico verificado en tiempo real.',
        servicio_id: s.id,
        negocio_id: s.negocio_id,
      }));
    return [...activities, ...extraFromCatalog];
  }, [activities, allServicios]);

  const selectedActivities = useMemo(
    () => combinedActivities.filter((a) => selectedActivityIds.includes(a.id)),
    [combinedActivities, selectedActivityIds]
  );

  // Construir perfil de altura día a día y detectar alerta de soroche
  const altitudeProfile = useMemo(() => {
    const days: Array<{
      day: number;
      label: string;
      altitude: number;
      highRisk: boolean;
      kind: 'ACLIMATACION' | 'TOUR' | 'SALIDA';
      advice?: string;
    }> = [];

    let dayNum = 1;
    // Día 1 siempre llega a Cusco/Valle con posible actividad inicial
    const firstTour = selectedActivities[0];
    days.push({
      day: dayNum++,
      label: firstTour ? firstTour.titulo : 'Llegada y descanso en Cusco',
      altitude: firstTour ? firstTour.altitud_m : 3399,
      highRisk: (firstTour?.altitud_m ?? 3399) >= 3800,
      kind: 'TOUR',
      advice: 'Vienes desde cerca del nivel del mar: descansa, toma agua de muña y sube despacio.',
    });

    // Noches extra de aclimatación insertadas por el usuario
    for (let i = 0; i < extraAcclimNights; i++) {
      days.push({
        day: dayNum++,
        label: 'Día libre de aclimatación (Valle Sagrado / San Blas)',
        altitude: 2870,
        highRisk: false,
        kind: 'ACLIMATACION',
        advice: 'Aclimatación recomendada por debajo de 3,000 m antes de alta montaña.',
      });
    }

    // Resto de tours seleccionados
    for (let i = 1; i < selectedActivities.length; i++) {
      const act = selectedActivities[i];
      days.push({
        day: dayNum++,
        label: act.titulo,
        altitude: act.altitud_m,
        highRisk: act.altitud_m >= 3800,
        kind: 'TOUR',
      });
    }

    // Día final de salida al aeropuerto
    days.push({
      day: dayNum++,
      label: 'Salida: taxi al aeropuerto',
      altitude: 3399,
      highRisk: false,
      kind: 'SALIDA',
    });

    const highAltDayIdx = days.findIndex((d) => d.altitude >= 3800);
    const lowDaysBeforeHigh =
      highAltDayIdx >= 0
        ? days.slice(0, highAltDayIdx).filter((d) => d.altitude < 3800).length
        : 99;
    const highAltName = highAltDayIdx >= 0 ? days[highAltDayIdx].label : null;
    const needsAcclimatization =
      highAltDayIdx >= 0 && lowDaysBeforeHigh < 2 && extraAcclimNights === 0;

    return {
      days,
      needsAcclimatization,
      highAltName,
    };
  }, [selectedActivities, extraAcclimNights]);

  // Cálculo de costos en tiempo real (espejado exactamente por el servidor al reservar)
  const priceBreakdown = useMemo(() => {
    const rooms = Math.max(1, Math.ceil((adults + children * 0.5) / 2));
    const activitiesCentavos = selectedActivities.reduce(
      (sum, a) => sum + computeClientActivityAmountCentavos(a.precio_pp_centavos, adults, children),
      0
    );
    const stopsHotelCentavos = plannerStops.reduce(
      (sum, s) =>
        sum + (s.includeHotel && s.nights > 0 ? s.stop.noche_hotel_centavos * s.nights * rooms : 0),
      0
    );
    const acclimHotelCentavos = extraAcclimNights * 32000 * rooms;
    const hotelTotalCentavos = stopsHotelCentavos + acclimHotelCentavos;
    const transportCentavos = includeTransport ? AIRPORT_TRANSFER_LEG_CENTAVOS * 2 : 0;
    const sorocheCentavos = sorocheKit ? SOROCHE_KIT_PRICE_CENTAVOS : 0;
    const discountCentavos = residentDiscount
      ? Math.round(activitiesCentavos * RESIDENT_DISCOUNT_RATE)
      : 0;
    const rawSubtotal = activitiesCentavos + hotelTotalCentavos + transportCentavos + sorocheCentavos;
    const totalCentavos = rawSubtotal > 0 ? Math.max(100, rawSubtotal - discountCentavos) : 0;

    const uniqueOperators = new Set<string>();
    selectedActivities.forEach((a) => uniqueOperators.add(a.operador));
    if (includeTransport) uniqueOperators.add('Inka Executive Mobility');
    if (sorocheKit) uniqueOperators.add('Botica Imperial San Blas');
    if (hotelTotalCentavos > 0) uniqueOperators.add('Palacio Nazarenas Suites');

    return {
      activitiesCentavos,
      hotelTotalCentavos,
      transportCentavos,
      sorocheCentavos,
      discountCentavos,
      totalCentavos,
      localBusinessesCount: uniqueOperators.size,
      totalDays: altitudeProfile.days.length,
      hasAtLeastOneService: rawSubtotal > 0,
    };
  }, [
    adults,
    children,
    selectedActivities,
    plannerStops,
    extraAcclimNights,
    includeTransport,
    sorocheKit,
    residentDiscount,
    altitudeProfile.days.length,
  ]);

  const filteredIdeas = useMemo(
    () => (ideaFilter === 'TODAS' ? ideas : ideas.filter((i) => i.categoria === ideaFilter)),
    [ideas, ideaFilter]
  );

  const availableAddDestinations = useMemo(() => {
    const existingIds = new Set(plannerStops.map((s) => s.stop.id));
    const q = nextDestinationInput.trim().toLowerCase();
    return destinations.filter(
      (d) =>
        !existingIds.has(d.id) &&
        (!q || d.nombre.toLowerCase().includes(q) || d.zona.toLowerCase().includes(q))
    );
  }, [destinations, plannerStops, nextDestinationInput]);

  const drawerStop = useMemo(
    () => (drawerStopId ? plannerStops.find((s) => s.stop.id === drawerStopId) || null : null),
    [drawerStopId, plannerStops]
  );

  function applyIdeaToPlanner(idea: TravelIdea) {
    setActiveIdeaId(idea.id);
    const nextStops: PlannerStopState[] = idea.default_stop_ids
      .map((id) => destinations.find((d) => d.id === id))
      .filter((d): d is TravelDestinationStop => Boolean(d))
      .map((stop) => ({
        stop,
        nights: stop.noches_sugeridas || 1,
        includeHotel: includeHotelGlobal,
      }));
    if (nextStops.length > 0) setPlannerStops(nextStops);
    if (idea.default_activity_ids.length > 0) {
      setSelectedActivityIds(idea.default_activity_ids);
    }
    setExtraAcclimNights(0);
    setEngineMode('TRIP_PLANNER');
    emitCenterNotification({
      id: `tc-idea-${idea.id}`,
      title: `Itinerario cargado: ${idea.titulo}`,
      subtitle: `${idea.dias} días · Altitud máx. ${idea.altitud_max_m.toLocaleString('es-PE')} m`,
      detail: 'Puedes escoger o descartar servicios, cambiar fecha, adultos/niños y revisar el balance.',
      tone: 'success',
    });
  }

  function toggleActivity(actId: string) {
    setSelectedActivityIds((prev) => {
      if (prev.includes(actId)) {
        // Evitar dejar el paquete completamente vacío sin ningún servicio
        const otherSelectedCount = prev.length - 1;
        const hasOtherService = includeTransport || sorocheKit || priceBreakdown.hotelTotalCentavos > 0;
        if (otherSelectedCount === 0 && !hasOtherService) return prev;
        return prev.filter((id) => id !== actId);
      }
      return [...prev, actId];
    });
  }

  function addDestinationStop(stop: TravelDestinationStop) {
    setPlannerStops((prev) => [
      ...prev,
      { stop, nights: stop.noches_sugeridas || 1, includeHotel: includeHotelGlobal },
    ]);
    setNextDestinationInput('');
  }

  function updateStopNights(stopId: string, nights: number) {
    const clamped = Math.max(0, Math.min(7, nights));
    setPlannerStops((prev) =>
      prev.map((item) => (item.stop.id === stopId ? { ...item, nights: clamped } : item))
    );
  }

  function toggleStopHotel(stopId: string) {
    setPlannerStops((prev) =>
      prev.map((item) =>
        item.stop.id === stopId ? { ...item, includeHotel: !item.includeHotel } : item
      )
    );
  }

  function removeStop(stopId: string) {
    setPlannerStops((prev) => (prev.length <= 1 ? prev : prev.filter((s) => s.stop.id !== stopId)));
    if (drawerStopId === stopId) setDrawerStopId(null);
  }

  // Inicializar y actualizar Mapa Interactivo de Ruta de Destinos (Leaflet)
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    if (!leafletMapRef.current) {
      const map = L.map(container, {
        center: [-13.42, -72.18],
        zoom: 9,
        zoomControl: true,
        attributionControl: false,
      });
      L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        maxZoom: 18,
      }).addTo(map);
      leafletMapRef.current = map;
      leafletLayerRef.current = L.layerGroup().addTo(map);
    }

    const map = leafletMapRef.current;
    const layer = leafletLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const coordsList: L.LatLngTuple[] = plannerStops.map((s) => [s.stop.lat, s.stop.lng]);
    if (coordsList.length >= 2) {
      L.polyline(coordsList, {
        color: '#041E42',
        weight: 3.5,
        opacity: 0.85,
        dashArray: '8 6',
      }).addTo(layer);
    }

    plannerStops.forEach((item, index) => {
      const icon = L.divIcon({
        className: 'cusco-travel-pin',
        iconSize: [140, 54],
        iconAnchor: [70, 27],
        html: `
          <div style="display:flex;align-items:center;gap:6px;background:#FAF7F0;border:2px solid #041E42;border-radius:999px;padding:3px 9px 3px 3px;box-shadow:0 4px 12px rgba(4,30,66,0.22);cursor:pointer;white-space:nowrap;">
            <span style="width:24px;height:24px;border-radius:999px;background:#041E42;color:#F6C700;font-weight:800;font-size:11px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${index + 1}</span>
            <span style="font-size:11px;font-weight:700;color:#041E42;max-width:96px;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.stop.nombre.split('·')[0].trim())}</span>
          </div>
        `,
      });
      const marker = L.marker([item.stop.lat, item.stop.lng], { icon }).addTo(layer);
      marker.on('click', () => setDrawerStopId(item.stop.id));
    });

    if (coordsList.length > 0) {
      try {
        map.fitBounds(L.latLngBounds(coordsList), { padding: [36, 36], maxZoom: 11 });
      } catch {
        // ignore bounds on unmounted container
      }
    }
  }, [plannerStops]);

  useEffect(() => {
    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, []);

  async function handleVerifyDoc(
    overrideTipo?: 'DNI' | 'RUC' | 'EXTRANJERO',
    overrideNumero?: string
  ): Promise<PeruDocumentLookupResult | null> {
    const reqTipo = overrideTipo || docTipo;
    const raw = (overrideNumero ?? docNumero).trim();
    const clean = reqTipo === 'EXTRANJERO' ? raw.toUpperCase() : raw.replace(/\D/g, '');
    const tipoUse: 'DNI' | 'RUC' | 'EXTRANJERO' =
      reqTipo === 'EXTRANJERO'
        ? 'EXTRANJERO'
        : overrideTipo || (clean.length === 11 ? 'RUC' : clean.length === 8 ? 'DNI' : docTipo);

    if (tipoUse !== docTipo) setDocTipo(tipoUse);
    setDocError(null);
    if (!clean || (tipoUse === 'EXTRANJERO' && !isValidForeignDoc(clean))) {
      setDocError('Ingresa DNI (8 dígitos), RUC (11 dígitos) o Pasaporte/CE válido.');
      return null;
    }

    setDocLoading(true);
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
      if (res.direccion) setClienteDireccionFiscal(res.direccion);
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
      setDocError(formatPeruLookupError(err));
      return null;
    } finally {
      setDocLoading(false);
    }
  }

  async function handleConfirmTravelOrder(e: React.FormEvent) {
    e.preventDefault();
    setCheckoutError(null);

    let activeDoc = docVerificado && (docVerificado.valid || docVerificado.validado) ? docVerificado : null;
    if (!activeDoc) {
      const clean = docTipo === 'EXTRANJERO' ? docNumero.trim().toUpperCase() : docNumero.replace(/\D/g, '');
      if (docTipo === 'EXTRANJERO' && isValidForeignDoc(clean)) {
        activeDoc = await handleVerifyDoc('EXTRANJERO', clean);
      } else if (clean.length === 8 || clean.length === 11) {
        activeDoc = await handleVerifyDoc(clean.length === 11 ? 'RUC' : 'DNI', clean);
      }
    }
    if (!activeDoc || !(activeDoc.valid || activeDoc.validado)) {
      setCheckoutError('Valida tu DNI (8 dígitos), RUC (11 dígitos) o Pasaporte para continuar.');
      return;
    }

    if (clienteNombre.trim().length < 2) {
      setCheckoutError('Ingresa el nombre completo del viajero titular.');
      return;
    }
    if (clienteTelefono.trim().length < 6) {
      setCheckoutError('Ingresa tu número de WhatsApp para recibir los vouchers.');
      return;
    }

    const cleanPayPhone = pagoTelefono.replace(/\D/g, '').slice(0, 9);
    const cleanPayCode = pagoCodigoAprobacion.replace(/\D/g, '').slice(0, 6);
    const cleanPayerTappId = payerTappId.trim();

    if (metodoPago === 'Yape' || metodoPago === 'Plin') {
      if (!isValidPeruYapePhone(cleanPayPhone)) {
        setCheckoutError(`Ingresa tu celular ${metodoPago} de 9 dígitos (empezando en 9).`);
        return;
      }
      if (!isValidApprovalCode(cleanPayCode)) {
        setCheckoutError(`Ingresa el código de aprobación ${metodoPago} de 6 dígitos.`);
        return;
      }
    } else if (metodoPago === 'TAPP') {
      if (cleanPayerTappId.length < 3) {
        setCheckoutError('Ingresa tu ID TAPP (@bcp, DNI o celular de 9 dígitos).');
        return;
      }
      if (priceBreakdown.totalCentavos > 500000) {
        setCheckoutError('Las solicitudes Request to Pay de TAPP permiten hasta S/ 5,000.00.');
        return;
      }
    } else if (metodoPago === 'Tarjeta' && !transferConfirmed) {
      setCheckoutError('Confirma los datos de transferencia bancaria antes de reservar.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        pedido: PedidoPublico;
        cliente_pin: string;
        pedidos_creados?: PedidoPublico[];
        notificaciones_proveedores?: ProviderNoticeItem[];
        total_centavos: number;
        resumen_itinerario: string;
      }>('/api/public/travel-compositor/reservar', {
        method: 'POST',
        body: {
          negocio_id: primaryAgency.id,
          idea_id: activeIdeaId,
          origin,
          nationality,
          travel_class: travelClass,
          start_date: startDate,
          adults,
          children,
          extra_acclim_nights: extraAcclimNights,
          include_transport: includeTransport,
          include_hotel: includeHotelGlobal,
          soroche_kit: sorocheKit,
          resident_discount: residentDiscount,
          selected_activity_ids: selectedActivityIds,
          stops: plannerStops.map((s) => ({
            id: s.stop.id,
            nights: s.nights,
            include_hotel: s.includeHotel,
          })),
          metodo_pago: metodoPago,
          pago_telefono: metodoPago === 'Yape' || metodoPago === 'Plin' ? cleanPayPhone : undefined,
          pago_codigo_aprobacion:
            metodoPago === 'Yape' || metodoPago === 'Plin' ? cleanPayCode : undefined,
          cliente_nombre: clienteNombre.trim() || activeDoc.nombre_completo,
          cliente_telefono: clienteTelefono.trim(),
          cliente_documento_tipo: activeDoc.tipo,
          cliente_documento_numero: activeDoc.numero,
          cliente_documento_verificado: true,
          cliente_direccion_fiscal: (clienteDireccionFiscal || activeDoc.direccion || '').trim() || undefined,
        },
      });

      let finalPedido = res.pedido;
      if (metodoPago === 'TAPP') {
        try {
          const tappRes = await apiFetch<{ transaction_id: string; pago_estado?: string }>(
            '/api/tapp/request-to-pay',
            {
              method: 'POST',
              body: {
                businessId: finalPedido.negocio_id,
                orderId: finalPedido.codigo,
                customerTappId: cleanPayerTappId,
              },
            }
          );
          finalPedido = {
            ...finalPedido,
            pago_gateway: 'TAPP_BCRP',
            pago_referencia: tappRes.transaction_id,
            pago_estado: tappRes.pago_estado || 'PENDIENTE_AUTORIZACION',
          };
        } catch {
          // Si excede reglas o está offline, conserva el pedido creado
        }
      }

      const notices = Array.isArray(res.notificaciones_proveedores)
        ? res.notificaciones_proveedores
        : [
            {
              pedido_codigo: finalPedido.codigo,
              negocio_id: finalPedido.negocio_id,
              negocio_codigo: primaryAgency.codigo,
              negocio_nombre: primaryAgency.nombre,
              rubro: 'TURISMO',
              servicio: finalPedido.item_nombre,
              monto_centavos: res.total_centavos || priceBreakdown.totalCentavos,
              estado: finalPedido.estado,
            },
          ];

      setCheckoutOpen(false);
      setConfirmedBooking({
        pedido: finalPedido,
        pin: res.cliente_pin,
        totalCentavos: res.total_centavos || priceBreakdown.totalCentavos,
        resumen: res.resumen_itinerario,
        negocioNombre: primaryAgency.nombre,
        startDate,
        adults,
        children,
        providerNotices: notices,
      });

      emitCenterNotification({
        id: `tc-booked-${finalPedido.codigo}`,
        sender: `${notices.length} Proveedores Cusco`,
        title: `Tu viaje está en marcha · ${finalPedido.codigo}`,
        subtitle: `${startDate} · ${adults} adultos${children > 0 ? `, ${children} niños` : ''} · PIN ${res.cliente_pin}`,
        detail: `${formatSoles(res.total_centavos || priceBreakdown.totalCentavos)} · Notificado a ${notices.length} proveedor(es) en Reservas Pendientes.`,
        tone: 'success',
        placement: 'top',
        sound: 'payment',
      });
      onOrderCreated(finalPedido, res.cliente_pin);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'No se pudo completar la reserva del viaje.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-6 pb-24">
      {/* ==================================================================== */}
      {/* 1. HERO & MOTOR DE RESERVA MULTIDESTINO CUSCO (LUXURY ANDINO)         */}
      {/* ==================================================================== */}
      <div className="rounded-3xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] overflow-hidden shadow-sm">
        <div className="relative h-52 sm:h-64 w-full overflow-hidden">
          <img
            src="./assets/travel/machu_picchu_hero.jpg"
            alt="Santuario Histórico de Machu Picchu al amanecer"
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(4,30,66,0.28) 0%, rgba(4,30,66,0.65) 68%, rgba(245,242,234,0.98) 100%)',
            }}
          />
          <div className="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
            <div className="bg-white/95 dark:bg-[#0E150F]/90 backdrop-blur-sm border border-[#D5CBB8] dark:border-[#C8AE5E]/30 rounded-2xl px-3.5 py-2 flex items-center gap-2.5 shadow-sm">
              <span className="w-8 h-8 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white flex items-center justify-center font-black text-xs">
                Ch
              </span>
              <div>
                <p className="text-xs font-extrabold text-[#041E42] dark:text-[#F5F2E9] leading-tight">
                  La Chuspa · Compositor de Viaje
                </p>
                <p className="text-[10px] text-[#4F5B69] dark:text-[#C8AE5E] leading-tight">
                  Paquetes Turísticos Cusco · Un solo pago seguro
                </p>
              </div>
            </div>

            {onSwitchToDirectoryMap && (
              <button
                type="button"
                onClick={onSwitchToDirectoryMap}
                className="min-h-[38px] px-3.5 rounded-xl bg-white/95 dark:bg-[#141E16]/95 border border-[#D5CBB8] dark:border-[#C8AE5E]/30 text-[#041E42] dark:text-[#F5F2E9] text-xs font-bold shadow-sm hover:border-[#041E42] dark:hover:border-[#C8AE5E] transition-colors"
              >
                Ver agencias en mapa →
              </button>
            )}
          </div>

          <div className="absolute bottom-4 left-4 right-4 sm:left-6 sm:right-6">
            <p className="text-[11px] uppercase tracking-[0.16em] font-bold text-[#8C7330]">
              Travel Compositor Cusco & Machu Picchu
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42]">
              Arma tu paquete turístico por Cusco con perfil de altura
            </h2>
          </div>
        </div>

        {/* Pestañas del motor + Formulario de parámetros */}
        <div className="p-4 sm:p-6 bg-[#FAF7F0] dark:bg-[#0E150F] border-t border-[#E2D9C6] dark:border-[#C8AE5E]/20 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-1 gap-1">
              {(
                [
                  { id: 'AI_TRIPS', label: 'AI Trips · Ideas' },
                  { id: 'TRIP_PLANNER', label: 'Trip Planner · Mapa' },
                  { id: 'MULTIDESTINO', label: 'Multidestino Cusco' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEngineMode(tab.id)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold transition-all ${
                    engineMode === tab.id
                      ? 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white shadow-xs'
                      : 'text-[#4F5B69] dark:text-[#D5CBB8] hover:text-[#041E42] dark:hover:text-[#C8AE5E]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => applyIdeaToPlanner(ideas[1] || ideas[0])}
              className="min-h-[38px] px-4 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] text-xs font-extrabold inline-flex items-center gap-1.5 chuspa-tactile-btn"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Multi Pack Cusco (5 días)</span>
            </button>
          </div>

          {/* Buscador principal con Fecha calendario, Adultos, Niños y Descuento */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
            <label className="block rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] px-3 py-2">
              <span className="block text-[10px] uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                Origen del viajero
              </span>
              <select
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                className="w-full text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] bg-transparent focus:outline-none mt-0.5"
              >
                {TRAVEL_ORIGINS_SUGGESTIONS.map((orig) => (
                  <option key={orig} value={orig}>
                    {orig}
                  </option>
                ))}
              </select>
            </label>

            <label className="block rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] px-3 py-2">
              <span className="block text-[10px] uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                Nacionalidad
              </span>
              <select
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                className="w-full text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] bg-transparent focus:outline-none mt-0.5"
              >
                {TRAVEL_NATIONALITIES.map((nat) => (
                  <option key={nat} value={nat}>
                    {nat}
                  </option>
                ))}
              </select>
            </label>

            <label className="block rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] px-3 py-2">
              <span className="block text-[10px] uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                Estilo / Clase
              </span>
              <select
                value={travelClass}
                onChange={(e) =>
                  setTravelClass(
                    e.target.value as 'Turista / Clásico' | 'Boutique 4★' | 'Lujo Panorámico'
                  )
                }
                className="w-full text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] bg-transparent focus:outline-none mt-0.5"
              >
                <option value="Turista / Clásico">Turista / Clásico</option>
                <option value="Boutique 4★">Boutique 4★</option>
                <option value="Lujo Panorámico">Lujo Panorámico</option>
              </select>
            </label>

            <label className="block rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] px-3 py-2">
              <span className="block text-[10px] uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Fecha de viaje
              </span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full text-xs font-mono-tabular font-semibold text-[#041E42] dark:text-[#F5F2E9] bg-transparent focus:outline-none mt-0.5"
              />
            </label>

            <div className="rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] px-3 py-2 flex items-center justify-between">
              <div>
                <span className="block text-[10px] uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1">
                  <Users className="w-3 h-3" /> Adultos
                </span>
                <span className="font-mono-tabular text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  {adults}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Restar adulto"
                  onClick={() => setAdults((a) => Math.max(1, a - 1))}
                  className="w-7 h-7 rounded-lg border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                >
                  -
                </button>
                <button
                  type="button"
                  aria-label="Sumar adulto"
                  onClick={() => setAdults((a) => Math.min(12, a + 1))}
                  className="w-7 h-7 rounded-lg border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                >
                  +
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] px-3 py-2 flex items-center justify-between">
              <div>
                <span className="block text-[10px] uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                  Niños (50% dto.)
                </span>
                <span className="font-mono-tabular text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  {children}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Restar niño"
                  onClick={() => setChildren((c) => Math.max(0, c - 1))}
                  className="w-7 h-7 rounded-lg border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                >
                  -
                </button>
                <button
                  type="button"
                  aria-label="Sumar niño"
                  onClick={() => setChildren((c) => Math.min(10, c + 1))}
                  className="w-7 h-7 rounded-lg border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                >
                  +
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setResidentDiscount((v) => !v)}
              className={`rounded-2xl border px-3 py-2 text-left transition-all ${
                residentDiscount
                  ? 'border-[#16A34A] bg-emerald-50 dark:bg-emerald-950/50 text-[#15803D] dark:text-[#4ADE80]'
                  : 'border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] text-[#4F5B69] dark:text-[#D5CBB8]'
              }`}
            >
              <span className="block text-[10px] uppercase tracking-wider font-bold">
                Descuento Residente
              </span>
              <span className="text-xs font-bold">
                {residentDiscount ? '✓ -12% Aplicado' : 'Tarifa Perú (-12%)'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 2. NUESTRAS IDEAS DE VIAJE EN CUSCO (CARDS CURADAS CON FOTOS LOCALES)*/}
      {/* ==================================================================== */}
      <div className="rounded-3xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-[#FAF7F0] dark:bg-[#141E16] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
              Paquetes prearmados listos para personalizar
            </p>
            <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#C8AE5E]">
              Nuestras ideas de viaje en Cusco
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['TODAS', 'CLÁSICO', 'TREKKING', 'CULTURAL', 'LUJO'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setIdeaFilter(cat)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border transition-all ${
                  ideaFilter === cat
                    ? 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white border-[#041E42] dark:border-[#C8AE5E]'
                    : 'bg-white dark:bg-[#18241A] text-[#4F5B69] dark:text-[#D5CBB8] border-[#D5CBB8] dark:border-[#C8AE5E]/20 hover:border-[#041E42] dark:hover:border-[#C8AE5E]'
                }`}
              >
                {cat === 'TODAS' ? 'Todas' : cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {filteredIdeas.map((idea) => {
            const isSelected = activeIdeaId === idea.id;
            return (
              <article
                key={idea.id}
                onClick={() => applyIdeaToPlanner(idea)}
                className={`rounded-2xl border bg-white dark:bg-[#18241A] overflow-hidden cursor-pointer transition-all flex flex-col justify-between chuspa-paper-card ${
                  isSelected
                    ? 'border-[#041E42] dark:border-[#C8AE5E] ring-2 ring-[#F6C700] dark:ring-[#A6904B]'
                    : 'border-[#E2D9C6] dark:border-[#C8AE5E]/20 hover:border-[#041E42] dark:hover:border-[#C8AE5E]'
                }`}
              >
                <div>
                  <div className="relative h-36 bg-[#FAF7F0] dark:bg-[#0E150F]">
                    <img
                      src={idea.imagen}
                      alt={idea.titulo}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-lg bg-white/95 dark:bg-[#0E150F]/90 border border-[#D5CBB8] dark:border-[#C8AE5E]/30 text-[10px] font-extrabold text-[#041E42] dark:text-[#F5F2E9]">
                      {idea.dias} DÍAS · {idea.categoria}
                    </span>
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-lg bg-[#041E42]/90 dark:bg-[#A6904B]/90 text-[#F6C700] dark:text-white font-mono-tabular text-[10px] font-bold">
                      ★ {idea.rating.toFixed(2)}
                    </span>
                  </div>
                  <div className="p-3.5 space-y-1.5">
                    <h4 className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] leading-snug">
                      {idea.titulo}
                    </h4>
                    <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8] line-clamp-2">{idea.resumen}</p>
                    <p className="text-[10px] font-semibold text-[#8C7330] dark:text-[#C8AE5E]">
                      {idea.destinos.join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="px-3.5 py-2.5 border-t border-[#E2D9C6] dark:border-[#C8AE5E]/15 bg-[#FAF7F0] dark:bg-[#141E16] flex items-center justify-between">
                  <div>
                    <span className="block text-[9px] uppercase tracking-wider text-[#4F5B69] dark:text-[#A6904B]">
                      Desde p/p
                    </span>
                    <span className="font-mono-tabular text-sm font-black text-[#041E42] dark:text-[#F6C700]">
                      {formatSoles(idea.precio_desde_centavos)}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#F6C700] text-[#041E42] text-[11px] font-extrabold">
                    {isSelected ? 'En edición ✓' : 'Personalizar'}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 3. TRIP PLANNER SPLIT VIEW: TIMELINE IZQUIERDA + MAPA RUTA DERECHA   */}
      {/* ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Columna Izquierda: Destinos, Transporte y Noches */}
        <div className="lg:col-span-5 rounded-3xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#141E16] p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2D9C6] dark:border-[#C8AE5E]/15">
            <div>
              <h3 className="text-sm font-extrabold text-[#041E42] dark:text-[#C8AE5E]">
                Ruta Multi-Destino en Cusco
              </h3>
              <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8]">
                Toca cualquier destino en la lista o en el mapa para editar noches y tours
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !includeHotelGlobal;
                setIncludeHotelGlobal(next);
                setPlannerStops((prev) => prev.map((s) => ({ ...s, includeHotel: next })));
              }}
              className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold transition-colors ${
                includeHotelGlobal
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-[#16A34A]/40 text-[#15803D] dark:text-[#4ADE80]'
                  : 'bg-[#FAF7F0] dark:bg-[#18241A] border-[#D5CBB8] dark:border-[#C8AE5E]/25 text-[#4F5B69] dark:text-[#D5CBB8]'
              }`}
            >
              {includeHotelGlobal ? '✓ Hoteles ON' : '+ Incluir Hoteles'}
            </button>
          </div>

          {/* Origen & Transporte aeropuerto */}
          <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-[#FAF7F0] dark:bg-[#18241A] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                Origen & Traslado Aeropuerto CUZ
              </p>
              <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">{origin}</p>
            </div>
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#041E42] dark:text-[#F5F2E9] cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={includeTransport}
                onChange={(e) => setIncludeTransport(e.target.checked)}
                className="accent-[#15803D] w-4 h-4"
              />
              <span>Transporte ({formatSoles(AIRPORT_TRANSFER_LEG_CENTAVOS * 2)})</span>
            </label>
          </div>

          {/* Lista de paradas numeradas */}
          <div className="space-y-2.5">
            {plannerStops.map((item, idx) => (
              <div
                key={item.stop.id}
                onClick={() => setDrawerStopId(item.stop.id)}
                className={`rounded-2xl border p-3 transition-all cursor-pointer ${
                  drawerStopId === item.stop.id
                    ? 'border-[#041E42] dark:border-[#C8AE5E] bg-[#FDFBF7] dark:bg-[#18241A] ring-2 ring-[#F6C700]/60 dark:ring-[#A6904B]/60'
                    : 'border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#141E16] hover:border-[#041E42] dark:hover:border-[#C8AE5E]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span className="w-7 h-7 rounded-full bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white font-mono-tabular text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <img
                    src={item.stop.imagen}
                    alt={item.stop.nombre}
                    className="w-12 h-12 rounded-xl object-cover border border-[#E2D9C6] dark:border-[#C8AE5E]/25 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1">
                      <p className="text-xs font-extrabold text-[#041E42] dark:text-[#F5F2E9] truncate">
                        {item.stop.nombre}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeStop(item.stop.id);
                        }}
                        aria-label="Quitar parada"
                        className="text-[#4F5B69] dark:text-[#D5CBB8] hover:text-rose-600 p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8] truncate">
                      {item.stop.zona} ·{' '}
                      <span
                        className={`font-mono-tabular font-bold ${
                          item.stop.altitud_m >= 3800 ? 'text-[#E11D48] dark:text-[#FB7185]' : 'text-[#041E42] dark:text-[#C8AE5E]'
                        }`}
                      >
                        {item.stop.altitud_m.toLocaleString('es-PE')} m
                      </span>
                    </p>

                    <div
                      className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-[#E2D9C6]/70 dark:border-[#C8AE5E]/15"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold text-[#4F5B69] dark:text-[#D5CBB8]">Noches:</span>
                        <button
                          type="button"
                          onClick={() => updateStopNights(item.stop.id, item.nights - 1)}
                          className="w-6 h-6 rounded-lg border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                        >
                          -
                        </button>
                        <span className="font-mono-tabular text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] w-5 text-center">
                          {item.nights}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateStopNights(item.stop.id, item.nights + 1)}
                          className="w-6 h-6 rounded-lg border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                        >
                          +
                        </button>
                      </div>

                      <label className="flex items-center gap-1 text-[11px] font-semibold text-[#041E42] dark:text-[#F5F2E9] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.includeHotel}
                          onChange={() => toggleStopHotel(item.stop.id)}
                          className="accent-[#15803D]"
                        />
                        <Hotel className="w-3 h-3 text-[#8C7330] dark:text-[#C8AE5E]" />
                        <span>Hotel ({formatSoles(item.stop.noche_hotel_centavos)}/N)</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Agregar siguiente destino */}
          {availableAddDestinations.length > 0 && (
            <div className="rounded-2xl border border-dashed border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#18241A] p-3 space-y-2">
              <p className="text-[11px] font-bold text-[#041E42] dark:text-[#C8AE5E]">
                ¿Su próximo destino en Cusco?
              </p>
              <input
                type="text"
                value={nextDestinationInput}
                onChange={(e) => setNextDestinationInput(e.target.value)}
                placeholder="Buscar destino (ej: Humantay, Vinicunca, Valle...)"
                className="w-full min-h-[36px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] text-xs text-[#041E42] dark:text-[#F5F2E9]"
              />
              <div className="flex flex-wrap gap-1.5">
                {availableAddDestinations.map((dest) => (
                  <button
                    key={dest.id}
                    type="button"
                    onClick={() => addDestinationStop(dest)}
                    className="px-2.5 py-1 rounded-xl bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-[#C8AE5E]/25 hover:border-[#041E42] dark:hover:border-[#C8AE5E] text-[11px] font-bold text-[#041E42] dark:text-[#F5F2E9] inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3 text-[#15803D] dark:text-[#4ADE80]" />
                    <span>{dest.nombre.split('·')[0].trim()}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Columna Derecha: Mapa interactivo de rutas en Cusco */}
        <div className="lg:col-span-7 rounded-3xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#141E16] p-3.5 sm:p-4 flex flex-col gap-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#041E42] dark:text-[#C8AE5E]" />
              <span className="text-xs font-extrabold text-[#041E42] dark:text-[#F5F2E9]">
                Mapa Interactivo del Circuito Cusco
              </span>
            </div>
            <span className="text-[11px] font-mono-tabular text-[#4F5B69] dark:text-[#D5CBB8]">
              {plannerStops.length} paradas · Toca un pin para abrir fichas y noches
            </span>
          </div>
          <div
            ref={mapContainerRef}
            className="w-full flex-1 min-h-[310px] sm:min-h-[380px] rounded-2xl overflow-hidden border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-[#FAF7F0] dark:bg-[#0E150F] z-0"
          />
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 4. PERFIL DE ALTURA (ZONA DE SOROCHE 3,800M) + KIT PREVENTIVO        */}
      {/* ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Gráfico de Altitudes */}
        <div className="lg:col-span-7 rounded-3xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#141E16] p-4 sm:p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-[0.16em] font-bold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5">
                <Mountain className="w-3.5 h-3.5" /> Salud de Altura en los Andes
              </p>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                Tu perfil de altura
              </h3>
            </div>
            <span className="px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/30 text-[#E11D48] dark:text-[#FB7185] font-mono-tabular text-[11px] font-bold">
              Límite soroche: 3,800 m
            </span>
          </div>

          {/* Alerta inteligente de aclimatación */}
          {altitudeProfile.needsAcclimatization && (
            <div className="rounded-2xl border-2 border-[#E11D48]/40 bg-rose-50/90 dark:bg-rose-950/35 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-[#E11D48] dark:text-[#FB7185] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-extrabold text-[#9F1239] dark:text-[#FDA4AF]">
                    {altitudeProfile.highAltName} supera los 3,800 m sin aclimatación previa
                  </p>
                  <p className="text-[11px] text-[#881337] dark:text-[#FECDD3] mt-0.5">
                    Recomendamos intercalar 1 noche previa en Valle Sagrado (2,870 m) para reducir riesgo de mal de altura.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExtraAcclimNights((n) => Math.min(3, n + 1))}
                className="min-h-[40px] px-4 rounded-xl bg-[#041E42] dark:bg-[#A6904B] hover:bg-[#0A2B5C] dark:hover:bg-[#917C3D] text-[#F6C700] dark:text-white text-xs font-extrabold whitespace-nowrap shrink-0 chuspa-tactile-btn"
              >
                + Agregar una noche
              </button>
            </div>
          )}

          {extraAcclimNights > 0 && (
            <div className="rounded-2xl border border-[#16A34A]/35 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-[#15803D] dark:text-[#4ADE80]">
              <span className="font-bold">
                ✓ +{extraAcclimNights} noche(s) de aclimatación agregada(s) en Valle Sagrado (2,870 m)
              </span>
              <button
                type="button"
                onClick={() => setExtraAcclimNights(0)}
                className="text-[11px] font-bold underline"
              >
                Restablecer
              </button>
            </div>
          )}

          {/* Barras de elevación con línea punteada 3,800m */}
          <div className="relative pt-6 pb-2 px-2 rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-[#FAF7F0] dark:bg-[#0E150F]">
            {/* Línea 3,800m */}
            <div
              className="absolute left-2 right-2 border-t-2 border-dashed border-[#E11D48]/65 pointer-events-none flex justify-end"
              style={{ bottom: `${Math.round((3800 / 5400) * 140) + 34}px` }}
            >
              <span className="text-[10px] font-mono-tabular font-bold text-[#E11D48] dark:text-[#FB7185] bg-[#FAF7F0] dark:bg-[#0E150F] px-1.5 -mt-2.5">
                3,800 m · zona de soroche
              </span>
            </div>

            <div className="flex items-end justify-around gap-2 h-[180px] pt-6">
              {altitudeProfile.days.map((d) => {
                const barPx = Math.max(24, Math.round((d.altitude / 5400) * 140));
                return (
                  <div
                    key={`alt-day-${d.day}`}
                    className="flex-1 flex flex-col items-center justify-end gap-1.5 min-w-[44px]"
                  >
                    <span
                      className={`font-mono-tabular text-[10px] font-extrabold ${
                        d.highRisk ? 'text-[#E11D48] dark:text-[#FB7185]' : 'text-[#041E42] dark:text-[#C8AE5E]'
                      }`}
                    >
                      {d.altitude.toLocaleString('es-PE')}m
                    </span>
                    <div
                      title={`${d.label} (${d.altitude} m)`}
                      style={{ height: `${barPx}px` }}
                      className={`w-full max-w-[42px] rounded-t-xl border transition-all ${
                        d.highRisk
                          ? 'bg-rose-400/85 border-[#E11D48]'
                          : d.kind === 'ACLIMATACION'
                          ? 'bg-emerald-500/80 border-[#15803D]'
                          : 'bg-[#041E42] dark:bg-[#A6904B] border-[#041E42] dark:border-[#C8AE5E]'
                      }`}
                    />
                    <span className="text-[10px] font-bold text-[#4F5B69] dark:text-[#D5CBB8]">Día {d.day}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Tarjeta automática Kit para el soroche + Resumen del operador */}
        <div className="lg:col-span-5 space-y-4 flex flex-col justify-between">
          <div
            onClick={() => setSorocheKit((v) => !v)}
            className={`rounded-3xl border p-4 sm:p-5 cursor-pointer transition-all flex items-center justify-between gap-3 ${
              sorocheKit
                ? 'border-[#16A34A] bg-emerald-50/70 dark:bg-emerald-950/35 shadow-xs'
                : 'border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#141E16] hover:border-[#041E42] dark:hover:border-[#C8AE5E]'
            }`}
          >
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-2xl bg-white dark:bg-[#18241A] border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                <Pill className="w-5 h-5 text-[#15803D] dark:text-[#4ADE80]" />
              </span>
              <div>
                <p className="text-sm font-extrabold text-[#041E42] dark:text-[#F5F2E9]">Kit para el soroche</p>
                <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8] mt-0.5">
                  Botica Imperial San Blas, recomendado por tu ruta (Oxígeno portátil 15L + Acetazolamida + Muña)
                </p>
                <p className="font-mono-tabular text-xs font-extrabold text-[#15803D] dark:text-[#4ADE80] mt-1">
                  {formatSoles(SOROCHE_KIT_PRICE_CENTAVOS)} · Entrega en tu hotel
                </p>
              </div>
            </div>
            <span
              className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold shrink-0 ${
                sorocheKit
                  ? 'bg-[#16A34A] text-white'
                  : 'bg-[#FAF7F0] dark:bg-[#18241A] border border-[#D5CBB8] dark:border-[#C8AE5E]/25 text-[#041E42] dark:text-[#F5F2E9]'
              }`}
            >
              {sorocheKit ? <Check className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
            </span>
          </div>

          {/* Escoger o descartar cada servicio y proveedor local */}
          <div className="rounded-3xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#141E16] p-4 sm:p-5 space-y-3 shadow-xs flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#041E42] dark:text-[#C8AE5E]">
                  Escoge o descarta servicios de tu paquete
                </h3>
                <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8]">
                  Cada proveedor recibirá su reserva pendiente en tiempo real
                </p>
              </div>
              <span className="text-[11px] font-mono-tabular font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                {selectedActivities.length} servicios activos
              </span>
            </div>
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
              {combinedActivities.map((act) => {
                const active = selectedActivityIds.includes(act.id);
                const highAlt = act.altitud_m >= 3800;
                const lineSubtotal = computeClientActivityAmountCentavos(act.precio_pp_centavos, adults, children);
                return (
                  <div
                    key={act.id}
                    onClick={() => toggleActivity(act.id)}
                    className={`rounded-2xl border p-3 cursor-pointer transition-all flex items-center justify-between gap-2.5 ${
                      active
                        ? 'border-[#16A34A] bg-emerald-50/45 dark:bg-emerald-950/30'
                        : 'border-[#E2D9C6] dark:border-[#C8AE5E]/15 bg-[#FAF7F0] dark:bg-[#18241A] hover:border-[#041E42] dark:hover:border-[#C8AE5E] opacity-85'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-[#041E42]/10 dark:bg-[#C8AE5E]/15 text-[#041E42] dark:text-[#C8AE5E] text-[9px] font-extrabold uppercase">
                          {act.rubro || 'TURISMO'}
                        </span>
                        <p className="text-xs sm:text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] leading-snug">
                          {act.titulo}
                        </p>
                      </div>
                      <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8] truncate">
                        Proveedor: <strong className="text-[#041E42] dark:text-[#F5F2E9]">{act.operador}</strong>
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-[#C8AE5E]/20 text-[10px] font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                          {act.duracion}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg font-mono-tabular text-[10px] font-bold ${
                            highAlt
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-[#E11D48] dark:text-[#FB7185] border border-rose-200 dark:border-rose-500/30'
                              : 'bg-white dark:bg-[#141E16] text-[#041E42] dark:text-[#C8AE5E] border border-[#D5CBB8] dark:border-[#C8AE5E]/20'
                          }`}
                        >
                          {act.altitud_m.toLocaleString('es-PE')} m
                        </span>
                        <span className="text-[10px] font-mono-tabular text-[#4F5B69] dark:text-[#D5CBB8]">
                          Ad {formatSoles(act.precio_pp_centavos)}{children > 0 ? ` · Ni ${formatSoles(Math.round(act.precio_pp_centavos * 0.5))}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="font-mono-tabular text-xs sm:text-sm font-black text-[#041E42] dark:text-[#F6C700]">
                        {formatSoles(lineSubtotal)}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 ${
                          active
                            ? 'bg-[#16A34A] text-white'
                            : 'bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-[#C8AE5E]/25 text-[#041E42] dark:text-[#F5F2E9]'
                        }`}
                      >
                        {active ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Descartar</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            <span>Escoger</span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 5. TU ITINERARIO DÍA A DÍA + BALANCE DETALLADO POR PROVEEDOR         */}
      {/* ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Tu itinerario */}
        <div className="lg:col-span-7 rounded-3xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#141E16] p-4 sm:p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#C8AE5E]">Tu itinerario</h3>
            <span className="text-xs font-mono-tabular text-[#4F5B69] dark:text-[#D5CBB8]">
              Fecha: {startDate} · {adults} ad{children > 0 ? `, ${children} ni` : ''}
            </span>
          </div>

          <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-0.5 before:bg-[#D5CBB8] dark:before:bg-[#C8AE5E]/30">
            {altitudeProfile.days.map((d) => (
              <div key={`it-day-${d.day}`} className="relative">
                <span
                  className={`absolute -left-6 top-1 w-4 h-4 rounded-full border-2 border-white dark:border-[#141E16] shadow-xs ${
                    d.highRisk ? 'bg-[#E11D48]' : 'bg-[#16A34A]'
                  }`}
                />
                <p className="text-xs font-extrabold text-[#041E42] dark:text-[#C8AE5E]">Día {d.day}</p>
                {d.day === 1 && includeTransport && (
                  <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8] mt-0.5">
                    Llegada: taxi privado del aeropuerto/estación ({origin})
                  </p>
                )}
                <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] mt-0.5">{d.label}</p>
                {d.advice && (
                  <p className="text-[11px] text-[#8C7330] dark:text-[#C8AE5E] bg-[#FAF7F0] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#C8AE5E]/20 rounded-xl px-2.5 py-1.5 mt-1">
                    {d.advice}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Balance del paquete / Resumen */}
        <div className="lg:col-span-5 rounded-3xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#141E16] p-4 sm:p-6 space-y-4 chuspa-ticket">
          <div className="flex items-center justify-between pb-3 border-b border-dashed border-[#D5CBB8] dark:border-[#C8AE5E]/25">
            <div>
              <p className="text-[10px] uppercase tracking-[0.16em] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                Balance en vivo · {startDate}
              </p>
              <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Balance de servicios</h3>
            </div>
            <Ticket className="w-5 h-5 text-[#8C7330] dark:text-[#C8AE5E]" />
          </div>

          <div className="space-y-2.5 text-xs">
            {selectedActivities.map((act) => {
              const actLineTotal = computeClientActivityAmountCentavos(act.precio_pp_centavos, adults, children);
              return (
                <div
                  key={`sum-${act.id}`}
                  className="flex items-start justify-between gap-2 pb-2 border-b border-[#E2D9C6]/70 dark:border-[#C8AE5E]/15"
                >
                  <div>
                    <p className="font-bold text-[#041E42] dark:text-[#F5F2E9]">{act.operador}</p>
                    <p className="text-[#4F5B69] dark:text-[#D5CBB8]">
                      {act.titulo} · {adults} ad{children > 0 ? ` + ${children} ni` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono-tabular font-extrabold text-[#041E42] dark:text-[#F6C700]">
                      {formatSoles(actLineTotal)}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleActivity(act.id)}
                      title="Descartar este servicio"
                      className="text-[10px] font-bold text-[#C81E5B] dark:text-[#FDA4AF] hover:underline"
                    >
                      Quitar
                    </button>
                  </div>
                </div>
              );
            })}

            {includeTransport && (
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#E2D9C6]/70 dark:border-[#C8AE5E]/15">
                <div>
                  <p className="font-bold text-[#041E42] dark:text-[#F5F2E9]">Inka Executive Mobility</p>
                  <p className="text-[#4F5B69] dark:text-[#D5CBB8]">Traslado privado ida y vuelta</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-tabular font-extrabold text-[#041E42] dark:text-[#F6C700]">
                    {formatSoles(priceBreakdown.transportCentavos)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIncludeTransport(false)}
                    className="text-[10px] font-bold text-[#C81E5B] dark:text-[#FDA4AF] hover:underline"
                  >
                    Quitar
                  </button>
                </div>
              </div>
            )}

            {sorocheKit && (
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#E2D9C6]/70 dark:border-[#C8AE5E]/15">
                <div>
                  <p className="font-bold text-[#041E42] dark:text-[#F5F2E9]">Botica Imperial San Blas</p>
                  <p className="text-[#4F5B69] dark:text-[#D5CBB8]">Kit preventivo para el soroche</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-tabular font-extrabold text-[#041E42] dark:text-[#F6C700]">
                    {formatSoles(priceBreakdown.sorocheCentavos)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSorocheKit(false)}
                    className="text-[10px] font-bold text-[#C81E5B] dark:text-[#FDA4AF] hover:underline"
                  >
                    Quitar
                  </button>
                </div>
              </div>
            )}

            {priceBreakdown.hotelTotalCentavos > 0 && (
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#E2D9C6]/70 dark:border-[#C8AE5E]/15">
                <div>
                  <p className="font-bold text-[#041E42] dark:text-[#F5F2E9]">Palacio Nazarenas Suites</p>
                  <p className="text-[#4F5B69] dark:text-[#D5CBB8]">
                    Noches de hotel seleccionadas + aclimatación
                  </p>
                </div>
                <span className="font-mono-tabular font-extrabold text-[#041E42] dark:text-[#F6C700] shrink-0">
                  {formatSoles(priceBreakdown.hotelTotalCentavos)}
                </span>
              </div>
            )}

            {priceBreakdown.discountCentavos > 0 && (
              <div className="flex items-center justify-between gap-2 text-[#15803D] dark:text-[#4ADE80] font-bold">
                <span>Descuento Residente (12%)</span>
                <span className="font-mono-tabular">
                  -{formatSoles(priceBreakdown.discountCentavos)}
                </span>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-dashed border-[#D5CBB8] dark:border-[#C8AE5E]/25 flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8]">
                {priceBreakdown.localBusinessesCount} proveedores recibirán reserva pendiente · {priceBreakdown.totalDays} días
              </p>
              <p className="font-mono-tabular text-2xl font-black text-[#041E42] dark:text-[#F6C700]">
                {formatSoles(priceBreakdown.totalCentavos)}
              </p>
            </div>
            <button
              type="button"
              disabled={!priceBreakdown.hasAtLeastOneService}
              onClick={() => {
                setCheckoutError(null);
                setCheckoutOpen(true);
              }}
              className="min-h-[48px] px-5 rounded-2xl bg-[#F6C700] hover:bg-[#E4B800] disabled:opacity-50 border border-[#D9B000] text-[#041E42] text-sm font-extrabold inline-flex items-center gap-1.5 chuspa-tactile-btn"
            >
              <span>Pagar y reservar</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 6. PANEL DESLIZANTE DE DETALLE DE DESTINO (AÑADIR NOCHES / ROUTING)  */}
      {/* ==================================================================== */}
      {drawerStop && (
        <div
          className="fixed inset-0 z-[1050] bg-[#041E42]/50 dark:bg-[#0E150F]/70 backdrop-blur-xs flex justify-end"
          onClick={() => setDrawerStopId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full bg-[#FAF7F0] dark:bg-[#0E150F] border-l border-[#D5CBB8] dark:border-[#C8AE5E]/25 overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-[#C8AE5E]">
                Añadir noches en destino
              </h4>
              <button
                type="button"
                onClick={() => setDrawerStopId(null)}
                className="w-9 h-9 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] flex items-center justify-center text-[#041E42] dark:text-[#F5F2E9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden border border-[#E2D9C6] dark:border-[#C8AE5E]/20 h-44 bg-white dark:bg-[#141E16]">
              <img
                src={drawerStop.stop.imagen}
                alt={drawerStop.stop.nombre}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#141E16] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#4F5B69] dark:text-[#D5CBB8]">Noches en {drawerStop.stop.nombre.split('·')[0]}</span>
                <select
                  value={drawerStop.nights}
                  onChange={(e) => updateStopNights(drawerStop.stop.id, Number(e.target.value))}
                  className="min-h-[38px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'noche' : 'noches'}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                <span>Incluir hotel verificado en este destino</span>
                <input
                  type="checkbox"
                  checked={drawerStop.includeHotel}
                  onChange={() => toggleStopHotel(drawerStop.stop.id)}
                  className="accent-[#15803D] w-4 h-4"
                />
              </label>
            </div>

            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#141E16] p-4 space-y-2.5">
              <p className="text-xs font-extrabold text-[#041E42] dark:text-[#C8AE5E]">Routing & Circuitos sugeridos</p>
              {drawerStop.stop.rutas_sugeridas.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-[#E2D9C6] dark:border-[#C8AE5E]/15 bg-[#FAF7F0] dark:bg-[#18241A] p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">{r.titulo}</p>
                    <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8]">{r.detalle}</p>
                  </div>
                  <span className="font-mono-tabular text-xs font-extrabold text-[#041E42] dark:text-[#F6C700]">
                    {formatSoles(r.precio_centavos)}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#141E16] p-4 space-y-2">
              <p className="text-xs font-extrabold text-[#041E42] dark:text-[#C8AE5E]">Descripción y Ficha Técnica</p>
              <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8] leading-relaxed">{drawerStop.stop.descripcion}</p>
              <table className="w-full text-xs border-collapse mt-2">
                <tbody className="divide-y divide-[#E2D9C6] dark:divide-[#C8AE5E]/15">
                  <tr>
                    <td className="py-2 font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">Nombre</td>
                    <td className="py-2 text-right font-bold text-[#041E42] dark:text-[#F5F2E9]">{drawerStop.stop.nombre}</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">Geolocalización</td>
                    <td className="py-2 text-right font-mono-tabular text-[#041E42] dark:text-[#C8AE5E]">
                      {drawerStop.stop.lat.toFixed(4)}, {drawerStop.stop.lng.toFixed(4)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">Altitud</td>
                    <td className="py-2 text-right font-mono-tabular font-bold text-[#041E42] dark:text-[#C8AE5E]">
                      {drawerStop.stop.altitud_m.toLocaleString('es-PE')} m s. n. m.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">Estación / Aeropuerto</td>
                    <td className="py-2 text-right text-[#041E42] dark:text-[#F5F2E9]">{drawerStop.stop.aeropuerto_cercano}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 7. MODAL "UN SOLO PAGO" CON VERIFICACIÓN RENIEC/SUNAT Y MÉTODOS PERÚ */}
      {/* ==================================================================== */}
      {checkoutOpen && (
        <div
          className="fixed inset-0 z-[1100] bg-[#041E42]/55 dark:bg-[#0E150F]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={() => setCheckoutOpen(false)}
        >
          <form
            onSubmit={handleConfirmTravelOrder}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-3xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#141E16] p-5 sm:p-6 space-y-4 shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.16em] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                  La Chuspa · Travel Compositor
                </p>
                <h3 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Un solo pago</h3>
                <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
                  Distribución automática a {priceBreakdown.localBusinessesCount} negocios locales en Cusco · Agencia líder: {primaryAgency.nombre}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="w-9 h-9 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#18241A] flex items-center justify-center text-[#041E42] dark:text-[#F5F2E9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#18241A] p-3.5 flex items-center justify-between">
              <span className="text-xs font-bold text-[#4F5B69] dark:text-[#D5CBB8]">
                Total paquete ({priceBreakdown.totalDays} días · {adults} ad{children > 0 ? `, ${children} ni` : ''} · {startDate})
              </span>
              <span className="font-mono-tabular text-xl font-black text-[#041E42] dark:text-[#F6C700]">
                {formatSoles(priceBreakdown.totalCentavos)}
              </span>
            </div>

            {/* Verificación DNI / RUC / Extranjero */}
            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#18241A] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80]" />
                  <span>Documento del titular (Boleta / Factura)</span>
                </span>
                <div className="inline-flex rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] p-0.5 text-[11px] font-bold">
                  {(['DNI', 'RUC', 'EXTRANJERO'] as const).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => {
                        setDocTipo(dt);
                        setDocVerificado(null);
                      }}
                      className={`px-2.5 py-1 rounded-lg ${
                        docTipo === dt ? 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white' : 'text-[#4F5B69] dark:text-[#D5CBB8]'
                      }`}
                    >
                      {dt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={docNumero}
                  onChange={(e) => {
                    setDocNumero(e.target.value);
                    setDocVerificado(null);
                  }}
                  placeholder={
                    docTipo === 'DNI'
                      ? 'DNI 8 dígitos'
                      : docTipo === 'RUC'
                      ? 'RUC 11 dígitos'
                      : 'Pasaporte o CE'
                  }
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
                <button
                  type="button"
                  disabled={docLoading}
                  onClick={() => void handleVerifyDoc()}
                  className="min-h-[42px] px-4 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-xs font-bold"
                >
                  {docLoading ? '...' : 'Validar'}
                </button>
              </div>

              {docVerificado && (
                <p className="text-[11px] text-[#15803D] dark:text-[#4ADE80] font-bold">
                  ✓ Verificado ({docVerificado.fuente || docVerificado.source}): {docVerificado.nombre_completo}
                </p>
              )}
              {docError && <p className="text-[11px] text-[#E11D48] dark:text-[#FB7185] font-semibold">{docError}</p>}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <input
                  type="text"
                  value={clienteNombre}
                  onChange={(e) => setClienteNombre(e.target.value)}
                  placeholder="Nombre completo del viajero"
                  className="min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                />
                <input
                  type="tel"
                  value={clienteTelefono}
                  onChange={(e) => setClienteTelefono(e.target.value)}
                  placeholder="WhatsApp (ej: +51984000111)"
                  className="min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
            </div>

            {/* Selector de método de pago: TAPP, Plin, Yape, Tarjeta, Efectivo */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-5 gap-1.5">
                {(['TAPP', 'Plin', 'Yape', 'Tarjeta', 'Efectivo'] as MetodoPago[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMetodoPago(m)}
                    className={`min-h-[40px] rounded-xl border text-xs font-extrabold transition-all ${
                      metodoPago === m
                        ? 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white border-[#041E42] dark:border-[#C8AE5E]'
                        : 'bg-white dark:bg-[#18241A] text-[#4F5B69] dark:text-[#D5CBB8] border-[#D5CBB8] dark:border-[#C8AE5E]/20'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <YapePlinTransferCheckoutBox
                metodoPago={metodoPago}
                amountCentavos={priceBreakdown.totalCentavos}
                negocioNombre={primaryAgency.nombre}
                negocioPagoConfig={selectedPagoInfo}
                phone={pagoTelefono}
                onPhoneChange={setPagoTelefono}
                approvalCode={pagoCodigoAprobacion}
                onApprovalCodeChange={setPagoCodigoAprobacion}
                payerTappId={payerTappId}
                onPayerTappIdChange={setPayerTappId}
                transferConfirmed={transferConfirmed}
                onTransferConfirmedChange={setTransferConfirmed}
              />
            </div>

            {checkoutError && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-[#E11D48] dark:text-[#FDA4AF] font-semibold">
                {checkoutError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-2xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] text-sm font-extrabold chuspa-tactile-btn"
            >
              {submitting
                ? 'Enviando reservas a proveedores...'
                : `Confirmar y pagar ${formatSoles(priceBreakdown.totalCentavos)} con ${metodoPago}`}
            </button>
          </form>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 8. CONFIRMACIÓN "TU VIAJE ESTÁ EN MARCHA" + NOTIFICACIONES A TODOS   */}
      {/* ==================================================================== */}
      {confirmedBooking && (
        <div
          className="fixed inset-0 z-[1120] bg-[#041E42]/55 dark:bg-[#0E150F]/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setConfirmedBooking(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#141E16] p-6 space-y-4 shadow-2xl text-center my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-500/40 text-[#15803D] dark:text-[#4ADE80] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-[0.16em] font-bold text-[#15803D] dark:text-[#4ADE80]">
                Reservas enviadas a {confirmedBooking.providerNotices.length} proveedor(es)
              </p>
              <h3 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#C8AE5E]">
                Tu viaje está en marcha
              </h3>
              <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
                Código maestro: <strong className="font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]">{confirmedBooking.pedido.codigo}</strong> · PIN de seguridad:{' '}
                <strong className="font-mono-tabular text-[#041E42] dark:text-[#F6C700]">{confirmedBooking.pin}</strong>
              </p>
              <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8]">
                Fecha: <strong className="text-[#041E42] dark:text-[#F5F2E9]">{confirmedBooking.startDate}</strong> ·{' '}
                {confirmedBooking.adults} adulto(s)
                {confirmedBooking.children > 0 ? `, ${confirmedBooking.children} niño(s)` : ''}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/20 bg-white dark:bg-[#18241A] p-3.5 text-left text-xs space-y-2">
              <p className="font-extrabold text-[#041E42] dark:text-[#C8AE5E]">
                Notificaciones enviadas a Reservas Pendientes:
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {confirmedBooking.providerNotices.map((prov) => (
                  <div
                    key={prov.pedido_codigo}
                    className="rounded-xl border border-[#E2D9C6] dark:border-[#C8AE5E]/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">{prov.negocio_nombre}</p>
                      <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8] truncate">{prov.servicio}</p>
                      <p className="text-[10px] font-mono-tabular text-[#15803D] dark:text-[#4ADE80] font-bold">
                        {prov.pedido_codigo} · En Reservas Pendientes
                      </p>
                    </div>
                    <span className="font-mono-tabular font-extrabold text-[#041E42] dark:text-[#F6C700] shrink-0">
                      {formatSoles(prov.monto_centavos)}
                    </span>
                  </div>
                ))}
              </div>
              <p className="font-mono-tabular font-extrabold text-[#041E42] dark:text-[#F6C700] pt-1 border-t border-[#E2D9C6] dark:border-[#C8AE5E]/20 flex justify-between">
                <span>Total pagado ({confirmedBooking.pedido.metodo_pago})</span>
                <span>{formatSoles(confirmedBooking.totalCentavos)}</span>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {onOpenBusinessChat && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenBusinessChat(
                      confirmedBooking.pedido.negocio_id,
                      confirmedBooking.negocioNombre,
                      {
                        titulo: confirmedBooking.pedido.item_nombre,
                        precioCentavos: confirmedBooking.totalCentavos,
                      }
                    );
                    setConfirmedBooking(null);
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Abrir chat agencia</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmedBooking(null)}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-xs font-extrabold"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barra fija inferior de resumen estilo Travel Compositor */}
      <div className="fixed bottom-24 left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:max-w-xl z-[750]">
        <div className="rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white/95 dark:bg-[#141E16]/95 backdrop-blur-md px-4 py-2.5 shadow-lg flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">
              {priceBreakdown.localBusinessesCount} proveedores · {adults} ad{children > 0 ? ` + ${children} ni` : ''} · {startDate}
            </p>
            <p className="font-mono-tabular text-lg font-black text-[#041E42] dark:text-[#F6C700]">
              {formatSoles(priceBreakdown.totalCentavos)}
            </p>
          </div>
          <button
            type="button"
            disabled={!priceBreakdown.hasAtLeastOneService}
            onClick={() => {
              setCheckoutError(null);
              setCheckoutOpen(true);
            }}
            className="min-h-[44px] px-5 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] disabled:opacity-50 border border-[#D9B000] text-[#041E42] text-xs font-extrabold inline-flex items-center gap-1.5 chuspa-tactile-btn"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Pagar ({formatSoles(priceBreakdown.totalCentavos)})</span>
          </button>
        </div>
      </div>
    </section>
  );
};
