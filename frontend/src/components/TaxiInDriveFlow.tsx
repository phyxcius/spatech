import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Banknote,
  CarFront,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crosshair,
  Flag,
  Info,
  MapPin,
  Minus,
  Navigation,
  Pencil,
  Plus,
  Route,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Timer,
  X,
} from 'lucide-react';
import { apiFetch, speakSpanish } from '../lib/api.ts';
import {
  computeCuscoTaxiMarketQuote,
  haversineKm,
  resolveCuscoDestination,
} from '../lib/cuscoMarkets.ts';
import { emitCenterNotification } from '../lib/notifications.ts';
import {
  playArcadeMenuConfirm,
  playArcadeMenuWhoosh,
} from '../lib/notificationSounds.ts';
import {
  formatPeruLookupError,
  type PeruDocumentLookupResult,
} from '../lib/peruDocs.ts';
import {
  createMercadoPagoYapeToken,
  isValidApprovalCode,
  isValidPeruYapePhone,
  VITE_MP_PUBLIC_KEY,
} from '../lib/mercadopago.ts';
import {
  formatSoles,
  type ConciergeOpcion,
  type MetodoPago,
  type PedidoPublico,
  type SharedCustomerDoc,
} from '../types.ts';
import { CuscoGeoMap, type GeoMapPin } from './CuscoGeoMap.tsx';
import {
  YapePlinTransferCheckoutBox,
  type NegocioPagoInfo,
} from './YapePlinTransferCheckoutBox.tsx';
import {
  PassengersManifestSection,
  syncPassengersWithLabels,
  toApiPassengersPayload,
  validatePassengersManifest,
  type PassengerEntry,
} from './PassengersManifestSection.tsx';

interface TaxiInDriveFlowProps {
  userLat: number;
  userLng: number;
  gpsLive: boolean;
  onRequestGps: () => void;
  initialDestination?: string;
  initialOfferSoles?: number;
  driverCatalog: ConciergeOpcion[];
  speakEnabled: boolean;
  customerDoc?: SharedCustomerDoc | null;
  onCustomerDocVerified?: (doc: SharedCustomerDoc) => void;
  onOrderCreated: (pedido: PedidoPublico, pin: string) => void;
}

type TaxiFlowStage =
  | 'PICK_DESTINATION'
  | 'CONFIRM_PICKUP'
  | 'CONFIGURE_OFFER'
  | 'SEARCHING_DRIVERS'
  | 'CANCEL_REASON';

type RideTierId = 'TAXI' | 'CONFORT' | 'TAXI_PLUS' | 'XL' | 'CIUDAD' | 'ENTREGAS' | 'FLETE';

interface RideTierSpec {
  id: RideTierId;
  label: string;
  seats: number;
  etaMin: number;
  multiplier: number;
  subtitle: string;
  badge?: 'New' | 'XL';
}

const RIDE_TIERS: RideTierSpec[] = [
  {
    id: 'TAXI',
    label: 'Taxi',
    seats: 4,
    etaMin: 3,
    multiplier: 1.0,
    subtitle: 'Viaja a tu precio',
  },
  {
    id: 'CONFORT',
    label: 'Confort',
    seats: 4,
    etaMin: 4,
    multiplier: 1.2,
    subtitle: 'Conductores y carros seleccionados',
  },
  {
    id: 'TAXI_PLUS',
    label: 'Taxi+',
    seats: 4,
    etaMin: 3,
    multiplier: 1.1,
    subtitle: 'Vehículos recientes y aire limpio',
    badge: 'New',
  },
  {
    id: 'XL',
    label: 'XL',
    seats: 6,
    etaMin: 5,
    multiplier: 1.45,
    subtitle: 'SUV espaciosa para maletas',
    badge: 'XL',
  },
  {
    id: 'CIUDAD',
    label: 'Ciudad a Ciudad',
    seats: 4,
    etaMin: 8,
    multiplier: 1.65,
    subtitle: 'Poroy, Urubamba y Valle Sagrado',
  },
  {
    id: 'ENTREGAS',
    label: 'Entregas',
    seats: 1,
    etaMin: 4,
    multiplier: 0.9,
    subtitle: 'Paquetes rápidos en ciudad',
  },
  {
    id: 'FLETE',
    label: 'Flete',
    seats: 2,
    etaMin: 7,
    multiplier: 1.5,
    subtitle: 'Traslado de bultos y equipaje',
    badge: 'New',
  },
];

interface RecommendedLandmark {
  id: string;
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
}

const RECOMMENDED_CUSCO_LANDMARKS: RecommendedLandmark[] = [
  {
    id: 'lm-aeropuerto',
    label: 'Aeropuerto Alejandro Velasco Astete de Cusco',
    subtitle: 'Av. Velasco Astete s/n · Wanchaq',
    lat: -13.5357,
    lng: -71.9388,
  },
  {
    id: 'lm-terminal',
    label: 'Terminal Terrestre de Cusco',
    subtitle: 'Vía Evitamiento 429 · Santiago',
    lat: -13.5322,
    lng: -71.9642,
  },
  {
    id: 'lm-plaza-armas',
    label: 'Plaza de Armas de Cusco',
    subtitle: 'Portal de Panes · Centro Histórico',
    lat: -13.5167,
    lng: -71.9788,
  },
  {
    id: 'lm-real-plaza',
    label: 'Real Plaza Cusco',
    subtitle: 'Av. de la Cultura 2000 · Wanchaq',
    lat: -13.5249,
    lng: -71.9508,
  },
  {
    id: 'lm-san-pedro',
    label: 'Mercado de San Pedro',
    subtitle: 'Calle Thupaq Amaru · Centro Histórico',
    lat: -13.5211,
    lng: -71.9813,
  },
  {
    id: 'lm-hospital',
    label: 'Hospital Regional del Cusco',
    subtitle: 'Av. de la Cultura s/n · Wanchaq',
    lat: -13.5236,
    lng: -71.9577,
  },
  {
    id: 'lm-san-jeronimo',
    label: 'San Jerónimo, Cusco',
    subtitle: 'Av. La Cultura / Control Sur',
    lat: -13.5438,
    lng: -71.8842,
  },
  {
    id: 'lm-saylla',
    label: 'Saylla, Cusco Sur',
    subtitle: 'Valle Sur · Zona Chicharronera',
    lat: -13.5718,
    lng: -71.8256,
  },
  {
    id: 'lm-oropesa',
    label: 'Oropesa / Tipón, Valle Sur',
    subtitle: 'Carretera Cusco - Urcos · Valle Sur',
    lat: -13.5924,
    lng: -71.7712,
  },
  {
    id: 'lm-poroy',
    label: 'Estación de Poroy (Tren Machu Picchu)',
    subtitle: 'Distrito de Poroy · Cusco',
    lat: -13.4958,
    lng: -72.0447,
  },
];

const PICKUP_ZONES: Array<{ label: string; lat: number; lng: number }> = [
  { label: 'Centro Histórico · Plaza de Armas, Cusco', lat: -13.5167, lng: -71.9788 },
  { label: 'Av. El Sol / Qorikancha, Cusco', lat: -13.5204, lng: -71.9752 },
  { label: 'San Blas / Cuesta San Blas, Cusco', lat: -13.5142, lng: -71.9746 },
  { label: 'Av. La Cultura · Wanchaq, Cusco', lat: -13.5235, lng: -71.9645 },
  { label: 'Magisterio · Av. Collasuyo, Cusco', lat: -13.5245, lng: -71.9512 },
  { label: 'Mercado de Huancaro · Santiago, Cusco', lat: -13.5305, lng: -71.9754 },
  { label: 'Av. Velasco Astete · Aeropuerto, Cusco', lat: -13.5357, lng: -71.9388 },
];

function describePickupLocation(lat: number, lng: number, gpsLive: boolean): string {
  let nearest = PICKUP_ZONES[0];
  let bestDist = Infinity;
  for (const zone of PICKUP_ZONES) {
    const d = haversineKm(lat, lng, zone.lat, zone.lng);
    if (d < bestDist) {
      bestDist = d;
      nearest = zone;
    }
  }
  if (gpsLive) {
    return bestDist <= 1.8 ? `Mi ubicación · ${nearest.label}` : `Mi ubicación GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
  }
  return nearest.label;
}

const FALLBACK_DRIVER_SEEDS = [
  {
    id: 'drv-1',
    unidad_id: 1,
    negocio_id: 1,
    negocio_nombre: 'Cusco Royal Taxi VIP',
    conductor_nombre: 'Carlos Mendoza',
    placa: 'X3K-412',
    modelo: 'Toyota Yaris Sedán',
    calificacion: 4.91,
    viajes: 248,
    lat: -13.5198,
    lng: -71.9742,
    deltaFactor: 0.94,
  },
  {
    id: 'drv-2',
    unidad_id: 2,
    negocio_id: 1,
    negocio_nombre: 'Andes Express Cusco',
    conductor_nombre: 'Katii Huamán',
    placa: 'X4M-809',
    modelo: 'Hyundai Accent Plata',
    calificacion: 4.86,
    viajes: 188,
    lat: -13.5232,
    lng: -71.9695,
    deltaFactor: 1.0,
  },
  {
    id: 'drv-3',
    unidad_id: 3,
    negocio_id: 1,
    negocio_nombre: 'Coripata Ejecutivo',
    conductor_nombre: 'Ruth Quispe',
    placa: 'X2B-651',
    modelo: 'Kia Rio Sedán',
    calificacion: 4.82,
    viajes: 124,
    lat: -13.5152,
    lng: -71.9818,
    deltaFactor: 1.08,
  },
  {
    id: 'drv-4',
    unidad_id: 4,
    negocio_id: 1,
    negocio_nombre: 'Imperial Cab Wanchaq',
    conductor_nombre: 'José Condori',
    placa: 'X5T-194',
    modelo: 'Suzuki Swift Hybrid',
    calificacion: 4.74,
    viajes: 95,
    lat: -13.5262,
    lng: -71.9635,
    deltaFactor: 1.16,
  },
];

const CANCEL_REASONS: Array<{
  id: string;
  label: string;
  icon: 'wait' | 'location' | 'type' | 'accident' | 'better';
}> = [
  { id: 'wait', label: 'El tiempo de espera es muy largo', icon: 'wait' },
  { id: 'location', label: 'Recogida o destino incorrectos', icon: 'location' },
  { id: 'type', label: 'Quiero cambiar el tipo de viaje', icon: 'type' },
  { id: 'accident', label: 'Solicitud accidental', icon: 'accident' },
  { id: 'better', label: 'Se encontró una mejor alternativa', icon: 'better' },
];

interface DriverBidCard {
  id: string;
  unidad_id: number;
  negocio_id: number;
  negocio_nombre: string;
  conductor_nombre: string;
  placa: string;
  modelo: string;
  calificacion: number;
  viajes: number;
  lat: number;
  lng: number;
  distanciaKm: number;
  etaMin: number;
  priceCentavos: number;
  isFairPrice: boolean;
  priceTier: 'cheapest' | 'mid' | 'high';
}

const RideTierIllustration: React.FC<{ tier: RideTierId }> = ({ tier }) => {
  const carColor =
    tier === 'CONFORT'
      ? '#4B5563'
      : tier === 'XL'
        ? '#1F2937'
        : tier === 'ENTREGAS'
          ? '#16A34A'
          : tier === 'FLETE'
            ? '#374151'
            : '#E5E7EB';

  return (
    <div className="relative w-14 h-9 flex items-center justify-center shrink-0">
      {tier === 'XL' && (
        <span className="absolute -top-0.5 left-0.5 z-10 w-5 h-5 rounded-full bg-[#16A34A] text-white text-[9px] font-black flex items-center justify-center shadow">
          XL
        </span>
      )}
      {tier === 'TAXI_PLUS' && (
        <>
          <span className="absolute -bottom-0.5 left-0 z-10 px-1.5 py-0.5 rounded bg-[#C1F11D] text-[#041E42] text-[8px] font-black leading-none shadow">
            New
          </span>
          <Sparkles className="w-3.5 h-3.5 text-[#F6C700] absolute -top-0.5 right-0 z-10" />
        </>
      )}
      {tier === 'FLETE' && (
        <span className="absolute -top-1 right-0 z-10 px-1.5 py-0.5 rounded bg-[#F6C700] text-[#041E42] text-[8px] font-black leading-none shadow">
          New
        </span>
      )}
      <svg viewBox="0 0 64 36" className="w-12 h-8 drop-shadow-sm" aria-hidden="true">
        {tier === 'FLETE' ? (
          <>
            <rect x="6" y="8" width="32" height="18" rx="3" fill="#22C55E" />
            <path d="M38 12h12l6 7v7H38V12z" fill="#374151" />
            <path d="M41 14h7l4 4h-11v-4z" fill="#9CA3AF" />
            <circle cx="17" cy="27" r="4.5" fill="#111827" />
            <circle cx="48" cy="27" r="4.5" fill="#111827" />
          </>
        ) : tier === 'ENTREGAS' ? (
          <>
            <rect x="8" y="8" width="16" height="12" rx="2" fill="#C27849" />
            <path d="M12 22h34c3 0 6 2 6 5H10c0-3 1-5 2-5z" fill="#16A34A" />
            <circle cx="18" cy="28" r="4.5" fill="#111827" />
            <circle cx="46" cy="28" r="4.5" fill="#111827" />
          </>
        ) : (
          <>
            <path
              d={
                tier === 'XL'
                  ? 'M8 21l4-9c1-2 3-3 6-3h24c4 0 7 2 9 6l5 3c2 1 3 3 3 5v3H6v-3c0-1 1-2 2-2z'
                  : 'M7 21l6-8c2-2 4-3 8-3h18c4 0 7 2 10 5l6 3c2 1 3 2 3 4v4H6v-3c0-1 0-2 1-2z'
              }
              fill={carColor}
              stroke="#6B7280"
              strokeWidth="1.2"
            />
            <path d="M16 13h20l6 4H14l2-4z" fill="#1F2937" opacity="0.85" />
            <circle cx="17" cy="27" r="4.5" fill="#111827" />
            <circle cx="17" cy="27" r="2" fill="#D1D5DB" />
            <circle cx="46" cy="27" r="4.5" fill="#111827" />
            <circle cx="46" cy="27" r="2" fill="#D1D5DB" />
          </>
        )}
      </svg>
    </div>
  );
};

export const TaxiInDriveFlow: React.FC<TaxiInDriveFlowProps> = ({
  userLat,
  userLng,
  gpsLive,
  onRequestGps,
  initialDestination,
  initialOfferSoles,
  driverCatalog,
  speakEnabled,
  customerDoc,
  onCustomerDocVerified,
  onOrderCreated,
}) => {
  const initialCleanDest = initialDestination?.trim() || '';
  const [taxiStage, setTaxiStage] = useState<TaxiFlowStage>(() =>
    initialCleanDest ? 'CONFIGURE_OFFER' : 'PICK_DESTINATION'
  );
  const [returnStageFromPickup, setReturnStageFromPickup] = useState<'PICK_DESTINATION' | 'CONFIGURE_OFFER'>(
    initialCleanDest ? 'CONFIGURE_OFFER' : 'PICK_DESTINATION'
  );

  // Punto A (Recogida) y Punto B (Destino)
  const [pickupCoords, setPickupCoords] = useState<{ lat: number; lng: number }>({
    lat: userLat,
    lng: userLng,
  });
  const [manualPickupEdited, setManualPickupEdited] = useState(false);
  const [customPickupText, setCustomPickupText] = useState('');

  const [destinoText, setDestinoText] = useState(initialCleanDest);
  const [destinationInputQuery, setDestinationInputQuery] = useState('');
  const [selectedTier, setSelectedTier] = useState<RideTierId>('TAXI');
  const [offerSoles, setOfferSoles] = useState<number>(initialOfferSoles || 9.5);
  const userEditedOfferRef = useRef<boolean>(Boolean(initialOfferSoles));
  const [offerConfirmPending, setOfferConfirmPending] = useState(false);
  const [autoAccept, setAutoAccept] = useState(false);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('Efectivo');

  // Estado real de espera al presionar "Buscar conductores"
  const [searchingRound, setSearchingRound] = useState(1);
  const [searchSecondsLeft, setSearchSecondsLeft] = useState(59);
  const [viewersCount, setViewersCount] = useState(2);
  const [arrivedDriverCount, setArrivedDriverCount] = useState(0);
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const searchTimersRef = useRef<number[]>([]);

  // Hoja de confirmación final (DNI/Pasajero + Pago + PIN)
  const [confirmDriver, setConfirmDriver] = useState<{
    driver: DriverBidCard;
    finalCentavos: number;
  } | null>(null);
  const [closingDriverAnim, setClosingDriverAnim] = useState<'idle' | 'out-left' | 'out-right'>('idle');
  const [docTipo, setDocTipo] = useState<'DNI' | 'RUC' | 'EXTRANJERO'>(customerDoc?.tipo || 'DNI');
  const [docNumero, setDocNumero] = useState(customerDoc?.numero || '');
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
  const [clienteNombre, setClienteNombre] = useState(customerDoc?.nombre || '');
  const [clienteTelefono, setClienteTelefono] = useState(customerDoc?.whatsapp || '');
  const [promotorCodigo, setPromotorCodigo] = useState('');
  const [pagoTelefono, setPagoTelefono] = useState('');
  const [pagoCodigoAprobacion, setPagoCodigoAprobacion] = useState('');
  const [transferConfirmed, setTransferConfirmed] = useState(false);
  const [driverPagoConfig, setDriverPagoConfig] = useState<NegocioPagoInfo | null>(null);
  const [pendingTaxiOrder, setPendingTaxiOrder] = useState<{
    pedido: PedidoPublico;
    cliente_pin: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [osrmRoute, setOsrmRoute] = useState<{ km: number; etaMin: number } | null>(null);
  const [taxiPassengers, setTaxiPassengers] = useState<PassengerEntry[]>(() =>
    syncPassengersWithLabels(
      [],
      ['Pasajero Titular'],
      customerDoc,
      customerDoc?.nombre || '',
      customerDoc?.whatsapp || ''
    )
  );

  const isDocValid = Boolean(docVerificado && (docVerificado.valid || docVerificado.validado));

  const clearSearchTimers = () => {
    searchTimersRef.current.forEach((id) => window.clearTimeout(id));
    searchTimersRef.current = [];
  };

  useEffect(() => {
    return () => clearSearchTimers();
  }, []);

  // Sincronizar ubicación GPS inicial con Punto A mientras no se mueva manualmente
  useEffect(() => {
    if (!manualPickupEdited) {
      setPickupCoords({ lat: userLat, lng: userLng });
    }
  }, [userLat, userLng, manualPickupEdited]);

  useEffect(() => {
    if (!gpsLive) {
      onRequestGps();
    }
  }, []);

  // Responder si initialDestination cambia externamente desde voz/buscador o planeta
  useEffect(() => {
    const clean = initialDestination?.trim() || '';
    clearSearchTimers();
    setArrivedDriverCount(0);
    setSelectedDriverId('');
    if (clean) {
      setDestinoText(clean);
      setTaxiStage('CONFIGURE_OFFER');
    } else {
      setDestinoText('');
      setDestinationInputQuery('');
      setTaxiStage('PICK_DESTINATION');
    }
  }, [initialDestination]);

  useEffect(() => {
    if (customerDoc?.verificado) {
      setDocTipo(customerDoc.tipo);
      setDocNumero(customerDoc.numero);
      if (customerDoc.nombre) setClienteNombre(customerDoc.nombre);
      if (customerDoc.whatsapp) setClienteTelefono(customerDoc.whatsapp);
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
    customerDoc?.numero,
    customerDoc?.tipo,
    customerDoc?.nombre,
    customerDoc?.whatsapp,
  ]);

  useEffect(() => {
    setTaxiPassengers((prev) => {
      const labels =
        prev.length > 1
          ? ['Pasajero Titular', ...prev.slice(1).map((_, i) => `Pasajero ${i + 2}`)]
          : ['Pasajero Titular'];
      return syncPassengersWithLabels(prev, labels, customerDoc, clienteNombre, clienteTelefono);
    });
  }, [customerDoc, confirmDriver?.driver.unidad_id]);

  useEffect(() => {
    setPendingTaxiOrder(null);
    setPagoCodigoAprobacion('');
    setTransferConfirmed(false);
    setErrorMsg(null);
    const digits = clienteTelefono.replace(/\D/g, '');
    const localNine = digits.length >= 9 ? digits.slice(-9) : '';
    setPagoTelefono(/^9\d{8}$/.test(localNine) ? localNine : '');
    if (!confirmDriver) {
      setDriverPagoConfig(null);
      return;
    }
    apiFetch<NegocioPagoInfo>(
      `/api/public/negocios/${confirmDriver.driver.negocio_id}/pago-config`
    )
      .then((cfg) => setDriverPagoConfig(cfg))
      .catch(() => setDriverPagoConfig(null));
  }, [confirmDriver?.driver.negocio_id, confirmDriver?.driver.unidad_id]);

  const pickupLabel = useMemo(() => {
    if (customPickupText.trim()) return customPickupText.trim();
    return describePickupLocation(pickupCoords.lat, pickupCoords.lng, gpsLive);
  }, [customPickupText, pickupCoords.lat, pickupCoords.lng, gpsLive]);

  const activeTierSpec = useMemo(
    () => RIDE_TIERS.find((item) => item.id === selectedTier) || RIDE_TIERS[0],
    [selectedTier]
  );

  const hasDestination = Boolean(destinoText.trim());
  const showDestinationOnMap =
    hasDestination &&
    (taxiStage === 'CONFIGURE_OFFER' ||
      taxiStage === 'SEARCHING_DRIVERS' ||
      taxiStage === 'CANCEL_REASON');

  const destCoords = useMemo(
    () => resolveCuscoDestination(destinoText, pickupCoords.lat, pickupCoords.lng),
    [destinoText, pickupCoords.lat, pickupCoords.lng]
  );

  const haversineRouteKm = useMemo(() => {
    if (!hasDestination) return 0;
    return Math.max(
      1.0,
      haversineKm(pickupCoords.lat, pickupCoords.lng, destCoords.lat, destCoords.lng)
    );
  }, [hasDestination, pickupCoords.lat, pickupCoords.lng, destCoords.lat, destCoords.lng]);

  const marketQuote = useMemo(
    () =>
      computeCuscoTaxiMarketQuote(
        osrmRoute?.km ?? haversineRouteKm,
        activeTierSpec.multiplier,
        Boolean(osrmRoute?.km)
      ),
    [osrmRoute?.km, haversineRouteKm, activeTierSpec.multiplier]
  );

  const routeDistanceKm = hasDestination ? marketQuote.roadKm : 0;
  const routeEtaMin = hasDestination ? osrmRoute?.etaMin ?? marketQuote.etaMin : 0;
  const minMarketSoles = hasDestination ? marketQuote.minSoles : 7.0;
  const baseRecommendedSoles = hasDestination ? marketQuote.recommendedSoles : 9.5;
  const maxAllowedSoles = Math.max(250, Number((minMarketSoles + 100).toFixed(2)));

  useEffect(() => {
    if (!hasDestination) return;
    setOfferSoles((prev) => {
      if (!userEditedOfferRef.current) {
        return baseRecommendedSoles;
      }
      return prev < minMarketSoles ? minMarketSoles : prev;
    });
  }, [baseRecommendedSoles, minMarketSoles, hasDestination]);

  // Recomendaciones filtradas con distancias reales en ruta desde Punto A
  const filteredRecommendations = useMemo(() => {
    const q = destinationInputQuery.trim().toLowerCase();
    return RECOMMENDED_CUSCO_LANDMARKS.map((lm) => ({
      ...lm,
      distKm: Math.max(
        0.5,
        Number((haversineKm(pickupCoords.lat, pickupCoords.lng, lm.lat, lm.lng) * 1.22).toFixed(1))
      ),
    })).filter(
      (lm) =>
        !q ||
        lm.label.toLowerCase().includes(q) ||
        lm.subtitle.toLowerCase().includes(q)
    );
  }, [destinationInputQuery, pickupCoords.lat, pickupCoords.lng]);

  // Conductores SOLO autos verificados (nunca sprinter/minivan/bus) — se liberan gradualmente al pulsar "Buscar conductores"
  const driverBids = useMemo<DriverBidCard[]>(() => {
    const nonCarRx = /(sprinter|minivan|buseta|staria|\bvan\b|\bbus\b|\bh1\b|coaster)/i;
    const realUnits = driverCatalog.filter(
      (c) =>
        c.tipo === 'TAXI' &&
        c.categoria === 'TRANSPORTE' &&
        c.unidad_id &&
        !nonCarRx.test(`${c.modelo || ''} ${c.titulo || ''} ${c.descripcion || ''}`)
    );
    const offerCentavos = Math.round(offerSoles * 100);
    const floorCentavos = Math.round(minMarketSoles * 100);
    const factors = [1.0, 1.03, 1.09, 1.16];

    const list: DriverBidCard[] =
      realUnits.length > 0
        ? realUnits.map((real, idx) => {
            const seed = FALLBACK_DRIVER_SEEDS[idx % FALLBACK_DRIVER_SEEDS.length];
            const jitter = ((searchingRound + idx) % 3) * 0.0004;
            const lat = (typeof real.lat === 'number' ? real.lat : seed.lat) + jitter;
            const lng = (typeof real.lng === 'number' ? real.lng : seed.lng) - jitter;
            const dist = Math.max(0.4, haversineKm(pickupCoords.lat, pickupCoords.lng, lat, lng));
            const eta = Math.max(2, Math.round(dist * 3.1 + 1));
            const factor = factors[idx % factors.length];
            const rawCentavos = Math.max(
              floorCentavos,
              Math.round((offerCentavos * factor) / 50) * 50
            );
            return {
              id: `real-${real.unidad_id}`,
              unidad_id: real.unidad_id!,
              negocio_id: real.negocio_id,
              negocio_nombre: real.negocio_nombre,
              conductor_nombre: real.conductor_nombre || real.titulo,
              placa: real.placa || 'CUS-VIP',
              modelo: real.modelo || 'Sedán Ejecutivo',
              calificacion: real.calificacion || 4.9,
              viajes: 120 + ((real.unidad_id || 1) * 47) % 180,
              lat,
              lng,
              distanciaKm: dist,
              etaMin: eta,
              priceCentavos: rawCentavos,
              isFairPrice: rawCentavos <= Math.round(baseRecommendedSoles * 100) + 150,
              priceTier: 'mid',
            };
          })
        : FALLBACK_DRIVER_SEEDS.map((seed, idx) => {
            const jitter = ((searchingRound + idx) % 3) * 0.0006;
            const lat = seed.lat + jitter;
            const lng = seed.lng - jitter;
            const dist = Math.max(0.5, haversineKm(pickupCoords.lat, pickupCoords.lng, lat, lng));
            const eta = Math.max(2, Math.round(dist * 3.1 + 1));
            const factor = Math.max(1.0, seed.deltaFactor);
            const rawCentavos = Math.max(
              floorCentavos,
              Math.round((offerCentavos * factor) / 50) * 50
            );
            return {
              id: seed.id,
              unidad_id: seed.unidad_id,
              negocio_id: seed.negocio_id,
              negocio_nombre: seed.negocio_nombre,
              conductor_nombre: seed.conductor_nombre,
              placa: seed.placa,
              modelo: seed.modelo,
              calificacion: seed.calificacion,
              viajes: seed.viajes,
              lat,
              lng,
              distanciaKm: dist,
              etaMin: eta,
              priceCentavos: rawCentavos,
              isFairPrice: rawCentavos <= Math.round(baseRecommendedSoles * 100) + 150,
              priceTier: 'mid',
            };
          });

    list.sort((a, b) => a.priceCentavos - b.priceCentavos);
    const minP = list[0]?.priceCentavos ?? 0;
    const maxP = list[list.length - 1]?.priceCentavos ?? 0;

    return list.map((d, i) => ({
      ...d,
      priceTier:
        i === 0 || d.priceCentavos <= minP
          ? 'cheapest'
          : d.priceCentavos >= maxP
            ? 'high'
            : 'mid',
    }));
  }, [
    driverCatalog,
    offerSoles,
    minMarketSoles,
    searchingRound,
    pickupCoords.lat,
    pickupCoords.lng,
    baseRecommendedSoles,
  ]);

  // ÚNICAMENTE mostrar conductores en tarjeta/mapa después de pulsar "Buscar conductores" y que acepten
  const arrivedDrivers = useMemo(() => {
    if (taxiStage !== 'SEARCHING_DRIVERS' && taxiStage !== 'CANCEL_REASON') {
      return [];
    }
    return driverBids.slice(0, arrivedDriverCount);
  }, [taxiStage, driverBids, arrivedDriverCount]);

  const mapPins: GeoMapPin[] = useMemo(
    () =>
      arrivedDrivers.map((d) => ({
        id: d.id,
        lat: d.lat,
        lng: d.lng,
        priceText: formatSoles(d.priceCentavos),
        sublabel: `${d.etaMin} min · ${d.conductor_nombre.split(' ')[0]}`,
        detailTitle: `${d.conductor_nombre} (${d.modelo} · ${d.placa})`,
        tier: d.priceTier,
        kind: 'DRIVER',
        isOpen: true,
      })),
    [arrivedDrivers]
  );

  // Cuenta regresiva cuando está en "Buscando conductores"
  useEffect(() => {
    if (taxiStage !== 'SEARCHING_DRIVERS') return;
    const interval = window.setInterval(() => {
      setSearchSecondsLeft((prev) => (prev > 1 ? prev - 1 : 59));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [taxiStage]);

  function selectDestinationAndProceed(dest: string) {
    const clean = dest.trim();
    if (!clean) return;
    playArcadeMenuWhoosh();
    clearSearchTimers();
    setArrivedDriverCount(0);
    setSelectedDriverId('');
    setOsrmRoute(null);
    userEditedOfferRef.current = false;
    setDestinoText(clean);
    setDestinationInputQuery('');
    setTaxiStage('CONFIGURE_OFFER');
  }

  function startSearchingDrivers(customFareSoles?: number) {
    if (!hasDestination) {
      setTaxiStage('PICK_DESTINATION');
      return;
    }
    playArcadeMenuConfirm();
    clearSearchTimers();
    if (typeof customFareSoles === 'number') {
      setOfferSoles(customFareSoles);
    }
    setOfferConfirmPending(false);
    setSearchingRound((r) => r + 1);
    setSearchSecondsLeft(59);
    setViewersCount(2);
    setArrivedDriverCount(0);
    setSelectedDriverId('');
    setTaxiStage('SEARCHING_DRIVERS');

    const totalCandidates = Math.max(1, driverBids.length);
    const schedule = [
      window.setTimeout(() => setViewersCount(Math.min(6, totalCandidates + 1)), 900),
      window.setTimeout(() => {
        setViewersCount(Math.min(7, totalCandidates + 2));
        setArrivedDriverCount(1);
        const firstDrv = driverBids[0];
        if (firstDrv) {
          setSelectedDriverId(firstDrv.id);
          if (autoAccept) {
            playArcadeMenuConfirm();
            setConfirmDriver({
              driver: firstDrv,
              finalCentavos: Math.round((customFareSoles ?? offerSoles) * 100),
            });
            return;
          }
          const msg = `${firstDrv.conductor_nombre} (${firstDrv.modelo}) aceptó tu solicitud hacia ${destinoText} por ${formatSoles(firstDrv.priceCentavos)}.`;
          emitCenterNotification({
            title: `Conductor respondió · ${formatSoles(firstDrv.priceCentavos)}`,
            message: msg,
            badge: 'TAXI EN CAMINO',
            tone: 'success',
            speakText: speakEnabled ? msg : undefined,
          });
          if (speakEnabled) speakSpanish(msg);
        }
      }, 2200),
      window.setTimeout(() => {
        if (totalCandidates >= 2) setArrivedDriverCount(2);
      }, 3700),
      window.setTimeout(() => {
        if (totalCandidates >= 3) setArrivedDriverCount(3);
      }, 5200),
      window.setTimeout(() => {
        setArrivedDriverCount(totalCandidates);
      }, 6700),
    ];
    searchTimersRef.current = schedule;
  }

  function cancelSearchWithReason(reasonId: string) {
    clearSearchTimers();
    setArrivedDriverCount(0);
    setSelectedDriverId('');
    setOfferConfirmPending(false);
    if (reasonId === 'location') {
      setTaxiStage('PICK_DESTINATION');
    } else {
      setTaxiStage('CONFIGURE_OFFER');
    }
  }

  async function handleDispatchTaxi(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmDriver) return;
    setErrorMsg(null);

    const manifestError = validatePassengersManifest(taxiPassengers);
    if (manifestError) {
      setErrorMsg(manifestError);
      return;
    }

    const pax1 = taxiPassengers[0];
    const effectiveDocTipo = pax1?.docTipo || docTipo;
    const rawDoc = (pax1?.docNumero || docNumero || '').trim();
    const cleanDoc =
      effectiveDocTipo === 'EXTRANJERO' ? rawDoc.toUpperCase() : rawDoc.replace(/\D/g, '');
    let activeVerif = docVerificado;
    let activeNombre = (pax1?.nombre || clienteNombre).trim();
    const effectiveTel = (pax1?.telefono || clienteTelefono).trim();

    if (
      !activeVerif ||
      !(activeVerif.valid || activeVerif.validado) ||
      (cleanDoc && activeVerif.numero !== cleanDoc)
    ) {
      if (!cleanDoc) {
        setErrorMsg('Es obligatorio validar el DNI, RUC o Pasaporte/CE de Pax 1 para pedir un taxi.');
        return;
      }
      setDocLookupLoading(true);
      try {
        const res = await apiFetch<PeruDocumentLookupResult>(
          `/api/public/consulta-documento?tipo=${effectiveDocTipo}&numero=${encodeURIComponent(cleanDoc)}${
            effectiveDocTipo === 'EXTRANJERO' && activeNombre
              ? `&nombre=${encodeURIComponent(activeNombre)}`
              : ''
          }`
        );
        activeVerif = res;
        setDocVerificado(res);
        if (res.nombre_completo && !activeNombre) {
          activeNombre = res.nombre_completo;
          setClienteNombre(res.nombre_completo);
        }
        onCustomerDocVerified?.({
          tipo: res.tipo,
          numero: res.numero,
          nombre: activeNombre || res.nombre_completo,
          direccionFiscal: res.direccion,
          whatsapp: effectiveTel || undefined,
          verificado: true,
          fuente: res.fuente || res.source,
        });
      } catch (err) {
        setDocLookupLoading(false);
        setErrorMsg(formatPeruLookupError(err));
        return;
      }
      setDocLookupLoading(false);
    }

    if (effectiveTel.length < 6) {
      setErrorMsg('Ingresa el WhatsApp de Pax 1 para recibir tu PIN de abordaje.');
      return;
    }

    const cleanPayPhone = pagoTelefono.replace(/\D/g, '').slice(0, 9);
    const cleanPayCode = pagoCodigoAprobacion.replace(/\D/g, '').slice(0, 6);
    if (metodoPago === 'Yape' || metodoPago === 'Plin') {
      if (!isValidPeruYapePhone(cleanPayPhone)) {
        setErrorMsg(`Ingresa tu celular ${metodoPago} de 9 dígitos (empezando en 9).`);
        return;
      }
      if (!isValidApprovalCode(cleanPayCode)) {
        setErrorMsg(`Ingresa el código de aprobación ${metodoPago} de 6 dígitos.`);
        return;
      }
    } else if (metodoPago === 'Tarjeta' && !transferConfirmed) {
      setErrorMsg('Confirma los datos de transferencia bancaria para aprobar tu viaje.');
      return;
    }

    const pasajerosPayload = toApiPassengersPayload(taxiPassengers);

    setSubmitting(true);
    const t0 = performance.now();
    try {
      let res = pendingTaxiOrder;
      if (!res) {
        res = await apiFetch<{ pedido: PedidoPublico; cliente_pin: string }>(
          '/api/public/taxi/pedir',
          {
            method: 'POST',
            body: {
              unidad_id: confirmDriver.driver.unidad_id,
              metodo_pago: metodoPago,
              pago_telefono: metodoPago === 'Yape' || metodoPago === 'Plin' ? cleanPayPhone : undefined,
              pago_codigo_aprobacion:
                metodoPago === 'Yape' || metodoPago === 'Plin' ? cleanPayCode : undefined,
              cliente_nombre: activeNombre || clienteNombre,
              cliente_telefono: effectiveTel,
              cliente_documento_tipo: activeVerif?.tipo || effectiveDocTipo,
              cliente_documento_numero: activeVerif?.numero || cleanDoc,
              cliente_documento_verificado: Boolean(
                activeVerif && (activeVerif.valid || activeVerif.validado)
              ),
              origen_texto: pickupLabel,
              destino_texto: `${destinoText} (Oferta acordada ${formatSoles(confirmDriver.finalCentavos)})`,
              origen_lat: pickupCoords.lat,
              origen_lng: pickupCoords.lng,
              destino_lat: destCoords.lat,
              destino_lng: destCoords.lng,
              oferta_centavos: confirmDriver.finalCentavos,
              promotor_codigo: promotorCodigo || undefined,
              pasajeros: pasajerosPayload,
            },
          }
        );
        setPendingTaxiOrder(res);
      }

      if (metodoPago === 'Yape' && driverPagoConfig?.mp_yape_configurado) {
        const pubKey = (driverPagoConfig.mp_public_key || VITE_MP_PUBLIC_KEY || '').trim();
        if (pubKey) {
          const yapeToken = await createMercadoPagoYapeToken(pubKey, cleanPayPhone, cleanPayCode);
          const payRes = await apiFetch<{
            paymentId?: string | number;
            status: string;
            statusDetail?: string;
          }>('/api/payments/yape', {
            method: 'POST',
            body: {
              token: yapeToken,
              businessId: res.pedido.negocio_id,
              orderId: res.pedido.id,
            },
          });
          if (payRes.status !== 'approved') {
            setErrorMsg(
              `Cobro Yape "${payRes.status}"${
                payRes.statusDetail ? ` (${payRes.statusDetail})` : ''
              }. Verifica el código de 6 dígitos e intenta de nuevo.`
            );
            return;
          }
          res = {
            ...res,
            pedido: {
              ...res.pedido,
              pago_gateway: 'MERCADOPAGO_YAPE',
              pago_referencia: payRes.paymentId ? String(payRes.paymentId) : cleanPayCode,
              pago_estado: 'approved',
            },
          };
        }
      }

      const latency = Math.round(performance.now() - t0);
      playArcadeMenuConfirm();
      emitCenterNotification({
        sender: confirmDriver.driver.negocio_nombre,
        title: `Taxi Confirmado · ${res.pedido.codigo}`,
        message: `${confirmDriver.driver.conductor_nombre} (${confirmDriver.driver.placa}) en camino rumbo a ${destinoText}. Pago: ${metodoPago}. PIN: ${res.cliente_pin}`,
        badge: 'TAXI VERIFICADO',
        tone: 'success',
        placement: 'top',
        sound: metodoPago === 'Efectivo' ? 'whatsapp' : 'payment',
        responseTimeMs: latency,
        speakText: speakEnabled
          ? `Tu taxi ${res.pedido.codigo} con ${confirmDriver.driver.conductor_nombre} fue asignado. Tu PIN de abordaje es ${res.cliente_pin}.`
          : undefined,
      });
      const confirmedPedido = res.pedido;
      const confirmedPin = res.cliente_pin;
      setPendingTaxiOrder(null);
      clearSearchTimers();
      setClosingDriverAnim('out-right');
      window.setTimeout(() => {
        setClosingDriverAnim('idle');
        setConfirmDriver(null);
        onOrderCreated(confirmedPedido, confirmedPin);
      }, 220);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo solicitar el taxi');
    } finally {
      setSubmitting(false);
    }
  }

  const formattedCountdown = `0:${String(searchSecondsLeft).padStart(2, '0')}`;
  const progressPct = Math.round(((60 - searchSecondsLeft) / 60) * 100);

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* COLUMNA IZQUIERDA (O SUPERIOR EN MÓVIL): MAPA ESTILO INDRIVE CON BARRAS FLOTANTES */}
        <div className="lg:col-span-7 relative rounded-3xl overflow-hidden border border-[#E2D9C6] dark:border-[#C8AE5E]/25 shadow-2xl bg-white dark:bg-[#141E16]">
          <CuscoGeoMap
            mode="TAXI"
            userLat={pickupCoords.lat}
            userLng={pickupCoords.lng}
            originLabel={pickupLabel}
            destLat={showDestinationOnMap ? destCoords.lat : undefined}
            destLng={showDestinationOnMap ? destCoords.lng : undefined}
            destLabel={showDestinationOnMap ? destinoText : undefined}
            routeSummary={
              showDestinationOnMap
                ? `${routeEtaMin} min · ${routeDistanceKm.toFixed(1)} km`
                : undefined
            }
            pins={mapPins}
            selectedPinId={selectedDriverId}
            inDrivePickupStyle
            compactHud
            showExpandToggle
            onMapClick={
              taxiStage === 'CONFIRM_PICKUP'
                ? (lat, lng) => {
                    setManualPickupEdited(true);
                    setCustomPickupText('');
                    setPickupCoords({ lat, lng });
                  }
                : undefined
            }
            onSelectPin={(id) => {
              setSelectedDriverId(id);
              const drv = arrivedDrivers.find((d) => d.id === id);
              if (drv) {
                setConfirmDriver({ driver: drv, finalCentavos: drv.priceCentavos });
              }
            }}
            onRequestPinAction={(id) => {
              const drv = arrivedDrivers.find((d) => d.id === id);
              if (drv) {
                setSelectedDriverId(drv.id);
                setConfirmDriver({ driver: drv, finalCentavos: drv.priceCentavos });
              }
            }}
            onRouteComputed={setOsrmRoute}
            onRequestGps={() => {
              setManualPickupEdited(false);
              setCustomPickupText('');
              onRequestGps();
            }}
            gpsLive={gpsLive}
            heightClass="h-[58vh] sm:h-[64vh] lg:h-[740px] min-h-[430px]"
          />

          {/* Overlay superior en Mapa según etapa */}
          {taxiStage === 'PICK_DESTINATION' && (
            <>
              <div className="absolute top-3.5 left-1/2 -translate-x-1/2 z-[420] max-w-[calc(100%-2rem)]">
                <button
                  type="button"
                  onClick={() => {
                    setReturnStageFromPickup('PICK_DESTINATION');
                    setTaxiStage('CONFIRM_PICKUP');
                  }}
                  className="min-h-[46px] px-4 py-2 rounded-2xl bg-white/97 dark:bg-[#141E16]/97 border border-[#E2D9C6] dark:border-[#C8AE5E]/40 shadow-xl flex items-center gap-3 text-left transition-transform active:scale-[0.98]"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[#4F5B69] dark:text-[#B8B2A4] leading-tight">
                      Punto de recogida
                    </p>
                    <p className="text-xs sm:text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate max-w-[230px] sm:max-w-[300px]">
                      {pickupLabel}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#4F5B69] dark:text-[#C8AE5E] shrink-0" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setManualPickupEdited(false);
                  setCustomPickupText('');
                  setPickupCoords({ lat: userLat, lng: userLng });
                  onRequestGps();
                }}
                aria-label="Usar mi ubicación GPS"
                className="absolute bottom-4 right-4 z-[420] w-12 h-12 rounded-full bg-white dark:bg-[#141E16] border border-[#E2D9C6] dark:border-[#C8AE5E]/40 text-[#041E42] dark:text-[#F5F2E9] shadow-xl flex items-center justify-center hover:bg-[#FAF7F0] dark:hover:bg-[#1B2A1E] active:scale-95 transition-transform"
              >
                <Navigation className="w-5 h-5" />
              </button>
            </>
          )}

          {taxiStage === 'CONFIRM_PICKUP' && (
            <>
              <button
                type="button"
                onClick={() => setTaxiStage(returnStageFromPickup)}
                aria-label="Volver"
                className="absolute top-3.5 left-3.5 z-[420] w-11 h-11 rounded-full bg-white dark:bg-[#141E16] border border-[#E2D9C6] dark:border-[#C8AE5E]/40 text-[#041E42] dark:text-[#F5F2E9] shadow-xl flex items-center justify-center"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-[420] max-w-[78%]">
                <div className="px-4 py-2 rounded-full bg-[#111827]/95 text-white text-xs sm:text-sm font-bold shadow-xl truncate border border-white/15">
                  {pickupLabel}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setManualPickupEdited(false);
                  setCustomPickupText('');
                  setPickupCoords({ lat: userLat, lng: userLng });
                  onRequestGps();
                }}
                className="absolute bottom-4 right-4 z-[420] min-h-[44px] px-4 rounded-full bg-white dark:bg-[#141E16] border border-[#E2D9C6] dark:border-[#C8AE5E]/40 text-[#041E42] dark:text-[#F5F2E9] text-xs sm:text-sm font-bold shadow-xl flex items-center gap-2 hover:bg-[#FAF7F0] dark:hover:bg-[#1B2A1E] active:scale-95 transition-transform"
              >
                <Navigation className="w-4 h-4" />
                <span>Estoy aquí</span>
              </button>
            </>
          )}

          {(taxiStage === 'CONFIGURE_OFFER' ||
            taxiStage === 'SEARCHING_DRIVERS' ||
            taxiStage === 'CANCEL_REASON') && (
            <>
              <div className="absolute top-3 left-3 right-3 z-[420] rounded-2xl bg-white/97 dark:bg-[#141E16]/97 border border-[#E2D9C6] dark:border-[#C8AE5E]/35 shadow-xl px-3.5 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (taxiStage === 'SEARCHING_DRIVERS') {
                        setTaxiStage('CANCEL_REASON');
                      } else {
                        setTaxiStage('PICK_DESTINATION');
                      }
                    }}
                    aria-label="Volver"
                    className="w-9 h-9 rounded-full bg-[#F3F1EA] dark:bg-[#1E2C20] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReturnStageFromPickup('CONFIGURE_OFFER');
                      setTaxiStage('CONFIRM_PICKUP');
                    }}
                    className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-[#111827] text-white flex items-center justify-center shrink-0">
                        <MapPin className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-[#041E42] dark:text-[#F5F2E9] truncate">
                        {pickupLabel}
                      </span>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#F3F1EA] dark:bg-[#1E2C20] text-[11px] font-bold text-[#041E42] dark:text-[#C8AE5E] shrink-0">
                      Editar
                    </span>
                  </button>
                </div>

                <div className="h-px bg-[#EFEAE0] dark:bg-[#243227]" />

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                      <Flag className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                        {destinoText}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-[#4F5B69] dark:text-[#B8B2A4]">
                        ~{routeEtaMin} min · {routeDistanceKm.toFixed(1)} km
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTaxiStage('PICK_DESTINATION')}
                    title="Cambiar destino"
                    className="w-9 h-9 rounded-full bg-[#F3F1EA] dark:bg-[#1E2C20] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* COLUMNA DERECHA (O BOTTOM SHEET EN MÓVIL): PANEL INTERACTIVO INDRIVE */}
        <div className="lg:col-span-5">
          {/* ================================================================ */}
          {/* ETAPA 1: ELEGIR DESTINO + SOLO RECOMENDACIONES DE LA CIUDAD      */}
          {/* ================================================================ */}
          {taxiStage === 'PICK_DESTINATION' && (
            <div className="rounded-3xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#141E16] p-4 sm:p-5 shadow-2xl space-y-4">
              <div className="w-10 h-1 bg-[#D8D0BE] dark:bg-[#2E3D31] rounded-full mx-auto lg:hidden" />

              {/* Carrusel horizontal de categorías estilo inDrive (solo autos y entregas urbanas) */}
              <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
                {RIDE_TIERS.map((tier) => {
                  const active = selectedTier === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setSelectedTier(tier.id)}
                      className={`min-w-[82px] px-2.5 py-2 rounded-2xl flex flex-col items-center justify-center gap-1 border transition-colors shrink-0 ${
                        active
                          ? 'bg-[#E5F2FF] dark:bg-[#1D56F0]/20 border-[#1D56F0]/45 dark:border-[#C8AE5E] text-[#041E42] dark:text-[#F5F2E9]'
                          : 'bg-transparent border-transparent hover:bg-[#FAF7F0] dark:hover:bg-[#1B281E] text-[#4F5B69] dark:text-[#B8B2A4]'
                      }`}
                    >
                      <RideTierIllustration tier={tier.id} />
                      <span className="text-[11px] font-bold whitespace-nowrap">{tier.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Buscador principal "¿A dónde y por cuánto?" */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (destinationInputQuery.trim()) {
                    selectDestinationAndProceed(destinationInputQuery);
                  }
                }}
                className="relative"
              >
                <Search className="w-5 h-5 text-[#4F5B69] dark:text-[#B8B2A4] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={destinationInputQuery}
                  onChange={(e) => setDestinationInputQuery(e.target.value)}
                  placeholder="¿A dónde y por cuánto?"
                  className="w-full min-h-[52px] pl-12 pr-24 rounded-2xl bg-[#F3F1EA] dark:bg-[#1A261C] border border-[#E2D9C6] dark:border-[#2E3D31] text-base font-medium text-[#041E42] dark:text-[#F5F2E9] placeholder:text-[#4F5B69] dark:placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#041E42] dark:focus:border-[#C8AE5E]"
                />
                {destinationInputQuery.trim() && (
                  <button
                    type="submit"
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[38px] px-3 rounded-xl bg-[#C1F11D] hover:bg-[#B1DF16] text-[#041E42] text-xs font-extrabold transition-colors"
                  >
                    Continuar
                  </button>
                )}
              </form>

              {/* Opción directa cuando escribe un destino personalizado */}
              {destinationInputQuery.trim().length >= 2 && (
                <button
                  type="button"
                  onClick={() => selectDestinationAndProceed(destinationInputQuery)}
                  className="w-full min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-[#FAF7F0] dark:bg-[#1A261C] border border-[#C8AE5E]/45 flex items-center justify-between gap-3 text-left hover:border-[#041E42] dark:hover:border-[#C8AE5E]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-full bg-[#C1F11D] text-[#041E42] flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                        Ir a &ldquo;{destinationInputQuery.trim()}&rdquo;
                      </p>
                      <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                        Establecer como destino en Cusco
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#4F5B69] shrink-0" />
                </button>
              )}

              {/* Lista ÚNICA de lugares recomendados de Cusco (sin taxis ni precios aún) */}
              <div className="divide-y divide-[#EFEAE0] dark:divide-[#243227]">
                {filteredRecommendations.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => selectDestinationAndProceed(lm.label)}
                    className="w-full min-h-[58px] py-3 px-1 flex items-center justify-between gap-3 text-left hover:bg-[#FAF7F0] dark:hover:bg-[#1A261C] rounded-xl transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-9 h-9 rounded-full bg-[#F3F1EA] dark:bg-[#1E2C20] text-[#4F5B69] dark:text-[#C8AE5E] flex items-center justify-center shrink-0">
                        <MapPin className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#041E42] dark:text-[#F5F2E9] leading-snug">
                          {lm.label}
                        </p>
                        <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4] truncate">
                          {lm.subtitle}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-tabular text-xs sm:text-sm font-medium text-[#4F5B69] dark:text-[#B8B2A4] shrink-0">
                      {lm.distKm.toFixed(1).replace('.', ',')} km
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* ETAPA 2: CONFIRMAR PUNTO DE RECOGIDA (ESTILO INDRIVE FOTO 6)     */}
          {/* ================================================================ */}
          {taxiStage === 'CONFIRM_PICKUP' && (
            <div className="rounded-3xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#141E16] p-5 shadow-2xl space-y-4">
              <div className="w-10 h-1 bg-[#D8D0BE] dark:bg-[#2E3D31] rounded-full mx-auto lg:hidden" />

              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  Confirma tu punto de recogida
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setManualPickupEdited(false);
                    setCustomPickupText('');
                    setPickupCoords({ lat: userLat, lng: userLng });
                    onRequestGps();
                  }}
                  className="text-xs font-bold text-[#1D56F0] dark:text-[#C8AE5E] flex items-center gap-1 shrink-0"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Mi GPS
                </button>
              </div>

              <div className="rounded-2xl bg-[#F3F1EA] dark:bg-[#1A261C] border border-[#E2D9C6] dark:border-[#2E3D31] px-4 py-3 flex items-center gap-3">
                <span className="w-8 h-8 rounded-full bg-[#111827] text-white flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4" />
                </span>
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-medium text-[#4F5B69] dark:text-[#B8B2A4]">
                    De (toca el mapa o escribe tu dirección exacta)
                  </label>
                  <input
                    type="text"
                    value={customPickupText || pickupLabel}
                    onChange={(e) => setCustomPickupText(e.target.value)}
                    className="w-full bg-transparent text-sm font-semibold text-[#041E42] dark:text-[#F5F2E9] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setTaxiStage(returnStageFromPickup)}
                className="w-full min-h-[52px] rounded-2xl bg-[#C1F11D] hover:bg-[#B1DF16] text-[#041E42] font-extrabold text-base shadow-md transition-colors active:scale-[0.99]"
              >
                Aplicar
              </button>
            </div>
          )}

          {/* ================================================================ */}
          {/* ETAPA 3: CONFIGURAR OFERTA Y MÉTODO DE PAGO -> BUSCAR CONDUCTORES*/}
          {/* ================================================================ */}
          {taxiStage === 'CONFIGURE_OFFER' && (
            <div className="rounded-3xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#141E16] p-4 sm:p-5 shadow-2xl space-y-4">
              <div className="w-10 h-1 bg-[#D8D0BE] dark:bg-[#2E3D31] rounded-full mx-auto lg:hidden" />

              {/* Tarjeta principal del tipo seleccionado (sin lista de conductores todavía) */}
              <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#2E3D31] p-4 space-y-4 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <RideTierIllustration tier={selectedTier} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-base font-bold text-[#041E42] dark:text-[#F5F2E9]">
                          {activeTierSpec.label}
                        </p>
                        <Info className="w-3.5 h-3.5 text-[#7B8694]" />
                      </div>
                      <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                        {activeTierSpec.seats} asientos · ~{activeTierSpec.etaMin} min
                      </p>
                      <p className="text-xs font-medium text-[#4F5B69] dark:text-[#C8CFC4]">
                        {activeTierSpec.subtitle}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      userEditedOfferRef.current = false;
                      setOfferSoles(baseRecommendedSoles);
                    }}
                    title="Restablecer tarifa recomendada"
                    className="w-9 h-9 rounded-full bg-white dark:bg-[#1F2D21] border border-[#E2D9C6] dark:border-[#2E3D31] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center shrink-0"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>

                {/* Stepper - S/ X.XX + con tope mínimo de mercado por km */}
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    aria-label="Bajar tarifa"
                    disabled={offerSoles <= minMarketSoles}
                    onClick={() => {
                      userEditedOfferRef.current = true;
                      setOfferSoles((v) =>
                        Math.max(minMarketSoles, Number((v - 0.5).toFixed(2)))
                      );
                    }}
                    className="w-12 h-12 rounded-full bg-white dark:bg-[#1F2D21] border border-[#E2D9C6] dark:border-[#2E3D31] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center shadow-sm hover:border-[#041E42] dark:hover:border-[#C8AE5E] active:scale-95 transition-transform disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Minus className="w-5 h-5" />
                  </button>
                  <div className="text-center">
                    <p className="font-mono-tabular text-3xl font-extrabold text-[#041E42] dark:text-[#F5F2E9]">
                      S/{offerSoles.toFixed(2)}
                    </p>
                    <p className="text-[11px] font-medium text-[#4F5B69] dark:text-[#B8B2A4]">
                      Mínimo ({routeDistanceKm.toFixed(1)} km):{' '}
                      <strong className="font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]">
                        S/ {minMarketSoles.toFixed(2)}
                      </strong>{' '}
                      · Rec.{' '}
                      <strong className="font-mono-tabular text-[#16A34A] dark:text-[#4ADE80]">
                        S/ {baseRecommendedSoles.toFixed(2)}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Subir tarifa"
                    onClick={() => {
                      userEditedOfferRef.current = true;
                      setOfferSoles((v) =>
                        Math.min(maxAllowedSoles, Number((v + 0.5).toFixed(2)))
                      );
                    }}
                    className="w-12 h-12 rounded-full bg-white dark:bg-[#1F2D21] border border-[#E2D9C6] dark:border-[#2E3D31] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center shadow-sm hover:border-[#041E42] dark:hover:border-[#C8AE5E] active:scale-95 transition-transform"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Categorías alternativas de vehículos (Confort, Taxi+, XL) */}
              <div className="space-y-1.5">
                {RIDE_TIERS.filter((t) => t.id !== selectedTier && ['TAXI', 'CONFORT', 'TAXI_PLUS', 'XL'].includes(t.id)).map(
                  (tier) => {
                    const estQuote = computeCuscoTaxiMarketQuote(
                      osrmRoute?.km ?? haversineRouteKm,
                      tier.multiplier,
                      Boolean(osrmRoute?.km)
                    );
                    const estFare = estQuote.recommendedSoles;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => {
                          userEditedOfferRef.current = false;
                          setSelectedTier(tier.id);
                          setOfferSoles(estFare);
                        }}
                        className="w-full min-h-[56px] px-3 py-2 rounded-2xl hover:bg-[#FAF7F0] dark:hover:bg-[#1A261C] flex items-center justify-between gap-3 text-left transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <RideTierIllustration tier={tier.id} />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]">
                              {tier.label}
                            </p>
                            <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] truncate">
                              {tier.seats} asientos · ~{tier.etaMin} min · {tier.subtitle}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono-tabular text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] shrink-0">
                          ~S/{estFare.toFixed(2)}
                        </span>
                      </button>
                    );
                  }
                )}
              </div>

              {/* Switch "Aceptar automáticamente la oferta" + selector de pago */}
              <div className="pt-2 border-t border-[#EFEAE0] dark:border-[#243227] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#041E42] dark:text-[#F5F2E9]">
                    <Navigation className="w-4 h-4 text-[#041E42] dark:text-[#C8AE5E] shrink-0" />
                    <span>
                      Aceptar automáticamente la oferta de{' '}
                      <strong className="font-mono-tabular">S/{offerSoles.toFixed(2)}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoAccept}
                    onClick={() => setAutoAccept((v) => !v)}
                    className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${
                      autoAccept ? 'bg-[#16A34A]' : 'bg-[#E5E2D9] dark:bg-[#2E3D31]'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        autoAccept ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Selector de pago: Efectivo / Yape / Plin / TAPP / Tarjeta */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <span className="w-8 h-8 rounded-lg bg-[#16A34A]/15 text-[#16A34A] dark:text-[#4ADE80] flex items-center justify-center shrink-0">
                    <Banknote className="w-4 h-4" />
                  </span>
                  {(['Efectivo', 'Yape', 'Plin', 'TAPP', 'Tarjeta'] as MetodoPago[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMetodoPago(m)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition-colors ${
                        metodoPago === m
                          ? 'bg-[#041E42] dark:bg-[#A6904B] text-[#C1F11D] dark:text-[#0E150F] border-transparent'
                          : 'border-[#E2D9C6] dark:border-[#2E3D31] text-[#4F5B69] dark:text-[#B8B2A4]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => startSearchingDrivers()}
                  className="w-full min-h-[52px] rounded-2xl bg-[#C1F11D] hover:bg-[#B1DF16] text-[#041E42] font-extrabold text-base flex items-center justify-center gap-2 shadow-md transition-colors active:scale-[0.99]"
                >
                  <span>Buscar conductores</span>
                </button>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* ETAPA 4: BUSCANDO CONDUCTORES -> ESPERANDO Y OFERTAS EN VIVO     */}
          {/* ================================================================ */}
          {(taxiStage === 'SEARCHING_DRIVERS' || taxiStage === 'CANCEL_REASON') && (
            <div className="rounded-3xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#141E16] shadow-2xl overflow-hidden">
              {/* Banner superior: N conductores están viendo tu solicitud */}
              <div className="bg-[#F3F1EA] dark:bg-[#1A261C] px-4 py-2.5 flex items-center justify-between gap-2 border-b border-[#E2D9C6] dark:border-[#243227]">
                <p className="text-xs sm:text-sm font-medium text-[#041E42] dark:text-[#F5F2E9]">
                  {viewersCount} conductores están viendo tu solicitud
                </p>
                <div className="flex -space-x-2 shrink-0">
                  {driverBids.slice(0, 4).map((drv) => (
                    <span
                      key={`av-${drv.id}`}
                      className="w-7 h-7 rounded-full bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] border-2 border-white dark:border-[#141E16] text-[10px] font-bold flex items-center justify-center"
                    >
                      {drv.conductor_nombre
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                <div className="w-10 h-1 bg-[#D8D0BE] dark:bg-[#2E3D31] rounded-full mx-auto lg:hidden" />

                {/* Encabezado: Buscando conductores + Timer */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                      {arrivedDrivers.length === 0
                        ? 'Buscando conductores'
                        : `${arrivedDrivers.length} ${
                            arrivedDrivers.length === 1 ? 'conductor aceptó' : 'conductores disponibles'
                          }`}
                    </h3>
                    <span className="font-mono-tabular text-lg font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                      {formattedCountdown}
                    </span>
                  </div>
                  <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#1D56F0] dark:text-[#60A5FA]" />
                    <span>Todos los conductores están verificados</span>
                  </p>
                  <div className="h-1 w-full rounded-full bg-[#EFEAE0] dark:bg-[#243227] overflow-hidden">
                    <div
                      style={{ width: `${Math.max(12, progressPct)}%` }}
                      className="h-full bg-[#041E42] dark:bg-[#C1F11D] transition-all duration-700"
                    />
                  </div>
                </div>

                {/* Ofertas entrantes de taxistas (solo cuando ya aceptaron la solicitud) */}
                {arrivedDrivers.length > 0 && (
                  <div className="space-y-2.5">
                    {arrivedDrivers.map((drv) => {
                      const isSel = drv.id === selectedDriverId;
                      return (
                        <article
                          key={`arr-${drv.id}`}
                          onClick={() => setSelectedDriverId(drv.id)}
                          className={`rounded-2xl border p-3.5 transition-all cursor-pointer ${
                            isSel
                              ? 'border-[#16A34A] dark:border-[#C8AE5E] bg-[#16A34A]/5 dark:bg-[#A6904B]/10'
                              : 'border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-[#041E42] dark:bg-[#C8AE5E]/20 text-[#F6C700] dark:text-[#C8AE5E] font-bold flex items-center justify-center text-xs shrink-0">
                                {drv.conductor_nombre
                                  .split(' ')
                                  .map((w) => w[0])
                                  .join('')
                                  .slice(0, 2)}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-sm text-[#041E42] dark:text-[#F5F2E9] truncate">
                                    {drv.conductor_nombre}
                                  </span>
                                  <BadgeCheck className="w-3.5 h-3.5 text-[#1D56F0] shrink-0" />
                                  <span className="text-xs font-mono-tabular text-[#8C7330] dark:text-[#F6C700] flex items-center gap-0.5">
                                    <Star className="w-3 h-3 fill-[#F6C700] text-[#F6C700]" />
                                    {drv.calificacion.toFixed(2)}
                                  </span>
                                </div>
                                <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] truncate">
                                  {drv.modelo} ·{' '}
                                  <span className="font-mono-tabular">{drv.placa}</span>
                                </p>
                                <p className="text-[11px] text-[#16A34A] dark:text-[#4ADE80] font-semibold mt-0.5 flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  <span>
                                    Llega en {drv.etaMin} min · {drv.distanciaKm.toFixed(1)} km
                                  </span>
                                </p>
                              </div>
                            </div>
                            <p className="font-mono-tabular text-lg font-black text-[#041E42] dark:text-[#F5F2E9] shrink-0">
                              {formatSoles(drv.priceCentavos)}
                            </p>
                          </div>

                          <div className="mt-3 flex gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDriver({
                                  driver: drv,
                                  finalCentavos: drv.priceCentavos,
                                });
                              }}
                              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#C1F11D] hover:bg-[#B1DF16] text-[#041E42] font-extrabold text-xs sm:text-sm transition-colors"
                            >
                              Aceptar por {formatSoles(drv.priceCentavos)}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDriver({
                                  driver: drv,
                                  finalCentavos: Math.round(offerSoles * 100),
                                });
                              }}
                              className="min-h-[44px] px-3 rounded-xl border border-[#D8D0BE] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#141E16] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                            >
                              Mi oferta S/{offerSoles.toFixed(2)}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {/* Booster de oferta durante la búsqueda */}
                <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      aria-label="Bajar tarifa ofrecida"
                      disabled={offerSoles <= minMarketSoles}
                      onClick={() => {
                        userEditedOfferRef.current = true;
                        setOfferSoles((v) =>
                          Math.max(minMarketSoles, Number((v - 0.5).toFixed(2)))
                        );
                        setOfferConfirmPending(true);
                      }}
                      className="w-11 h-11 rounded-full bg-white dark:bg-[#1F2D21] border border-[#E2D9C6] dark:border-[#2E3D31] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <p className="font-mono-tabular text-2xl font-extrabold text-[#041E42] dark:text-[#F5F2E9]">
                      S/{offerSoles.toFixed(2)}
                    </p>
                    <button
                      type="button"
                      aria-label="Subir tarifa ofrecida"
                      onClick={() => {
                        userEditedOfferRef.current = true;
                        setOfferSoles((v) =>
                          Math.min(maxAllowedSoles, Number((v + 0.5).toFixed(2)))
                        );
                        setOfferConfirmPending(true);
                      }}
                      className="w-11 h-11 rounded-full bg-white dark:bg-[#1F2D21] border border-[#E2D9C6] dark:border-[#2E3D31] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!offerConfirmPending}
                    onClick={() => startSearchingDrivers(offerSoles)}
                    className={`w-full min-h-[44px] rounded-xl text-sm font-bold transition-colors ${
                      offerConfirmPending
                        ? 'bg-[#C1F11D] hover:bg-[#B1DF16] text-[#041E42]'
                        : 'bg-[#EFEAE0] dark:bg-[#223024] text-[#7B8694] cursor-default'
                    }`}
                  >
                    Confirmar
                  </button>
                </div>

                {/* Autoaceptar al conductor más cercano */}
                <div className="flex items-center justify-between gap-3 py-1">
                  <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#041E42] dark:text-[#F5F2E9]">
                    <Navigation className="w-4 h-4 shrink-0" />
                    <span>
                      Aceptar automáticamente al conductor más cercano por{' '}
                      <strong className="font-mono-tabular">S/{offerSoles.toFixed(2)}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoAccept}
                    onClick={() => setAutoAccept((v) => !v)}
                    className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${
                      autoAccept ? 'bg-[#16A34A]' : 'bg-[#E5E2D9] dark:bg-[#2E3D31]'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        autoAccept ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Resumen de precio + ruta A -> B */}
                <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] p-3.5 space-y-2.5 text-xs sm:text-sm">
                  <div className="flex items-center gap-2.5 font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                    <Banknote className="w-4 h-4 text-[#16A34A]" />
                    <span className="font-mono-tabular">S/{offerSoles.toFixed(2)}</span>
                    <span className="text-[#4F5B69] dark:text-[#B8B2A4] font-normal">
                      · {metodoPago}
                    </span>
                  </div>
                  <div className="h-px bg-[#E5E0D4] dark:bg-[#243227]" />
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-[#041E42] dark:text-[#F5F2E9]">
                      <MapPin className="w-4 h-4 text-[#041E42] dark:text-[#C8AE5E] shrink-0" />
                      <span className="truncate">{pickupLabel}</span>
                    </div>
                    <div className="flex items-center gap-2 font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                      <Flag className="w-4 h-4 text-[#16A34A] shrink-0" />
                      <span className="truncate">{destinoText}</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setTaxiStage('CANCEL_REASON')}
                  className="w-full min-h-[48px] rounded-2xl bg-[#F3F1EA] hover:bg-[#EAE6DC] dark:bg-[#1F2D21] dark:hover:bg-[#28392B] text-[#041E42] dark:text-[#F5F2E9] font-bold text-sm transition-colors"
                >
                  Cancelar solicitud
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* ETAPA 5: HOJA "¿POR QUÉ QUIERES CANCELAR?" (FOTO 3 INDRIVE)          */}
      {/* ==================================================================== */}
      {taxiStage === 'CANCEL_REASON' && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[1370] bg-black/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#141E16] border border-[#E2D9C6] dark:border-[#C8AE5E]/30 p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg sm:text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                ¿Por qué quieres cancelar?
              </h3>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setTaxiStage('SEARCHING_DRIVERS')}
                className="w-9 h-9 rounded-full bg-[#F3F1EA] dark:bg-[#1E2C20] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#18241A] px-3.5 py-2.5 flex items-center gap-3">
              <div className="flex -space-x-2 shrink-0">
                {driverBids.slice(0, 3).map((d) => (
                  <span
                    key={`cr-${d.id}`}
                    className="w-8 h-8 rounded-full bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] border-2 border-white dark:border-[#141E16] text-[10px] font-bold flex items-center justify-center"
                  >
                    {d.conductor_nombre
                      .split(' ')
                      .map((w) => w[0])
                      .join('')
                      .slice(0, 2)}
                  </span>
                ))}
                <span className="w-8 h-8 rounded-full bg-white dark:bg-[#223024] border-2 border-[#E2D9C6] text-[11px] font-bold text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center">
                  +{Math.max(4, driverBids.length)}
                </span>
              </div>
              <p className="text-xs sm:text-sm font-medium text-[#4F5B69] dark:text-[#C8CFC4]">
                conductores están cerca
              </p>
            </div>

            <div className="divide-y divide-[#EFEAE0] dark:divide-[#243227]">
              {CANCEL_REASONS.map((reason) => (
                <button
                  key={reason.id}
                  type="button"
                  onClick={() => cancelSearchWithReason(reason.id)}
                  className="w-full min-h-[52px] py-3 px-1 flex items-center justify-between gap-3 text-left hover:bg-[#FAF7F0] dark:hover:bg-[#18241A] rounded-xl transition-colors"
                >
                  <div className="flex items-center gap-3 text-sm font-medium text-[#041E42] dark:text-[#F5F2E9]">
                    <span className="w-8 h-8 rounded-lg bg-[#F3F1EA] dark:bg-[#1E2C20] flex items-center justify-center text-[#041E42] dark:text-[#C8AE5E] shrink-0">
                      {reason.icon === 'wait' && <Timer className="w-4 h-4" />}
                      {reason.icon === 'location' && <MapPin className="w-4 h-4" />}
                      {reason.icon === 'type' && <CarFront className="w-4 h-4" />}
                      {reason.icon === 'accident' && <AlertTriangle className="w-4 h-4" />}
                      {reason.icon === 'better' && <Route className="w-4 h-4" />}
                    </span>
                    <span>{reason.label}</span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#7B8694] shrink-0" />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setTaxiStage('SEARCHING_DRIVERS')}
              className="w-full min-h-[48px] rounded-2xl bg-[#F3F1EA] hover:bg-[#EAE6DC] dark:bg-[#1F2D21] text-[#041E42] dark:text-[#F5F2E9] font-bold text-sm"
            >
              Omitir
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL DE CONFIRMACIÓN FINAL CON PASAJEROS (PAX 1+), PAGO Y PIN        */}
      {/* ==================================================================== */}
      {confirmDriver && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[1380] bg-black/82 flex items-end sm:items-center justify-center p-4"
        >
          <form
            onSubmit={handleDispatchTaxi}
            className={`game3d-card w-full max-w-md rounded-3xl bg-white dark:bg-[#141E16] p-6 space-y-4 max-h-[92vh] overflow-y-auto chuspa-google-border sf-fly-left ${
              closingDriverAnim === 'out-left'
                ? 'sf-fly-out-left'
                : closingDriverAnim === 'out-right'
                  ? 'sf-fly-out-right'
                  : ''
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider font-bold text-[#16A34A] dark:text-[#4ADE80]">
                  Confirmar Conductor InDrive
                </p>
                <h3 className="font-display text-2xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                  {confirmDriver.driver.conductor_nombre} · {confirmDriver.driver.placa}
                </h3>
                <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                  {confirmDriver.driver.modelo} · Llega en {confirmDriver.driver.etaMin} min rumbo
                  a {destinoText}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono-tabular text-xl font-black text-[#16A34A] dark:text-[#4ADE80]">
                  {formatSoles(confirmDriver.finalCentavos)}
                </p>
                <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">{metodoPago}</p>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-[#E11D48]/40 bg-[#E11D48]/10 p-3 text-xs text-[#E11D48] dark:text-[#FB7185]">
                {errorMsg}
              </div>
            )}

            <div className="space-y-2.5">
              <PassengersManifestSection
                passengers={taxiPassengers}
                onChange={setTaxiPassengers}
                customerDoc={customerDoc}
                title="Pasajeros del Viaje (Pax 1 automático)"
                itemNoun="Pasajero"
                allowAddRemove
                maxExtra={4}
                minCount={1}
              />
              <input
                type="text"
                value={promotorCodigo}
                onChange={(e) => setPromotorCodigo(e.target.value)}
                placeholder="Código referido (opcional)"
                className="w-full min-h-[42px] px-4 rounded-xl border border-[#D8D0BE] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] placeholder:text-[#7B8694] text-xs uppercase font-mono-tabular"
              />
            </div>

            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4]">
                Método de pago del traslado
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {(['Efectivo', 'Yape', 'Plin', 'TAPP', 'Tarjeta'] as MetodoPago[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMetodoPago(m);
                      setErrorMsg(null);
                    }}
                    className={`min-h-[40px] rounded-xl text-[11px] font-bold border ${
                      metodoPago === m
                        ? 'bg-[#041E42] dark:bg-[#A6904B] text-[#C1F11D] dark:text-[#0E150F] border-transparent'
                        : 'border-[#D8D0BE] dark:border-[#C8AE5E]/25 text-[#041E42] dark:text-[#F5F2E9]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <YapePlinTransferCheckoutBox
                metodoPago={metodoPago}
                amountCentavos={confirmDriver.finalCentavos}
                negocioNombre={confirmDriver.driver.negocio_nombre}
                negocioPagoConfig={driverPagoConfig}
                phone={pagoTelefono}
                onPhoneChange={setPagoTelefono}
                approvalCode={pagoCodigoAprobacion}
                onApprovalCodeChange={setPagoCodigoAprobacion}
                transferConfirmed={transferConfirmed}
                onTransferConfirmedChange={setTransferConfirmed}
                compact
              />
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  playArcadeMenuWhoosh();
                  setClosingDriverAnim('out-left');
                  window.setTimeout(() => {
                    setClosingDriverAnim('idle');
                    setConfirmDriver(null);
                  }, 220);
                }}
                className="flex-1 min-h-[46px] rounded-2xl border border-[#D8D0BE] dark:border-[#C8AE5E]/25 text-[#041E42] dark:text-[#F5F2E9] text-xs font-semibold sf-arcade-btn"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || docLookupLoading || !isDocValid}
                className="flex-[2] min-h-[46px] rounded-2xl bg-[#C1F11D] hover:bg-[#B1DF16] text-[#041E42] text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed chuspa-tactile-btn sf-arcade-btn"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Enviando...'
                    : !isDocValid
                      ? 'Valida documento del titular'
                      : 'Pedir Taxi y Ver PIN'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
