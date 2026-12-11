import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BadgeCheck,
  BedDouble,
  Calendar,
  CarFront,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Lock,
  Luggage,
  MapPin,
  Maximize2,
  Minus,
  Mountain,
  Plane,
  PlaneLanding,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Star,
  Ticket,
  TrainFront,
  Unlock,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import { emitCenterNotification } from '../lib/notifications.ts';
import {
  playArcadeMenuConfirm,
  playArcadeMenuWhoosh,
} from '../lib/notificationSounds.ts';
import {
  BOOKING_AIRPORTS,
  BOOKING_ATTRACTIONS_CATALOG,
  BOOKING_ATTRACTIONS_NEARBY,
  BOOKING_CAR_RENTALS,
  BOOKING_FLIGHTS_CATALOG,
  BOOKING_HOTELS_CATALOG,
  BOOKING_PILLAR_META,
  BOOKING_TRANSFER_TIERS,
  CAR_RENTAL_FAQS,
  CAR_RENTAL_SUPPLIERS,
  CUSTOM_PACKAGE_CIRCUITS,
  CUSTOM_PACKAGE_PRESETS,
  CUSTOM_PACKAGE_TOURS,
  CUSTOM_PACKAGE_TRAINS,
  mergeHotelsWithAerialUnits,
  PERU_CAR_CITY_BENCHMARKS,
  PERU_DISCOVER_CITIES,
  POPULAR_FLIGHTS_LIST,
  resolveTargetNegocioId,
  TRANSFER_FAQS,
  TRANSFER_HOW_IT_WORKS,
  TRANSFER_LOCATIONS_CUSCO,
  type BookingAttractionItem,
  type BookingCarRentalOffer,
  type BookingFlightOffer,
  type BookingHotelProperty,
  type BookingHotelRoomOption,
  type BookingPillarTab,
  type BookingTransferTier,
  type PackageAgencyKey,
} from '../lib/bookingTourismCatalog.ts';
import {
  formatPeruLookupError,
  isValidForeignDoc,
  type PeruDocumentLookupResult,
} from '../lib/peruDocs.ts';
import {
  createMercadoPagoYapeToken,
  isValidApprovalCode,
  isValidPeruYapePhone,
  VITE_MP_PUBLIC_KEY,
} from '../lib/mercadopago.ts';
import {
  LODGING_CATEGORY_OPTIONS,
  ROOM_TYPE_FILTER_LABELS,
  unitMatchesLodgingFilter,
  type AerialTypeFilter,
  type LodgingCategoryFilter,
  type RoomTypeFilter,
} from '../lib/reservableUnits.ts';
import type {
  DirectorioNegocio,
  MetodoPago,
  PedidoPublico,
  ReservableUnit,
  Rubro,
  SharedCustomerDoc,
} from '../types.ts';
import { YapePlinTransferCheckoutBox } from './YapePlinTransferCheckoutBox.tsx';
import {
  PassengersManifestSection,
  syncPassengersWithLabels,
  toApiPassengersPayload,
  validatePassengersManifest,
  type PassengerEntry,
} from './PassengersManifestSection.tsx';

export interface BookingCuscoHubProps {
  initialTab?: BookingPillarTab;
  initialTabSeq?: number;
  initialQuery?: string;
  selectedZone?: {
    city: string;
    bookingCity: string;
    label: string;
  } | null;
  hideCategorySwitcher?: boolean;
  directorio: DirectorioNegocio[];
  aerialUnits: ReservableUnit[];
  customerDoc?: SharedCustomerDoc | null;
  onCustomerDocVerified?: (doc: SharedCustomerDoc) => void;
  onRequestIdentityGate?: () => void;
  onOrderCreated: (pedido: PedidoPublico, pin: string) => void;
  onOpenSkyMap: (
    typeFilter?: AerialTypeFilter,
    roomFilter?: RoomTypeFilter,
    lodgingFilter?: LodgingCategoryFilter
  ) => void;
  onActiveTabChange?: (tab: BookingPillarTab) => void;
  onBackHome?: () => void;
  speakReplies?: boolean;
}

interface PendingBookingCheckout {
  title: string;
  subtitle: string;
  rubro: Rubro;
  fallbackNegocioId: number;
  amountPen: number;
  summaryLines: Array<{ label: string; value: string }>;
  allowPayAtProperty?: boolean;
  metaNote: string;
  paxLabels?: string[];
  allowAddPax?: boolean;
  paxTitle?: string;
}

const PILLAR_ICONS: Record<BookingPillarTab, React.ReactNode> = {
  ALOJAMIENTO: <BedDouble className="w-4 h-4 shrink-0" />,
  VUELOS: <Plane className="w-4 h-4 shrink-0" />,
  COCHES: <CarFront className="w-4 h-4 shrink-0" />,
  ATRACCIONES: <Compass className="w-4 h-4 shrink-0" />,
  TRASLADOS: <PlaneLanding className="w-4 h-4 shrink-0" />,
};

type BookingCalTarget =
  | 'FLIGHT_DEPART'
  | 'FLIGHT_RETURN'
  | 'CAR_PICKUP'
  | 'CAR_RETURN'
  | 'PKG_START'
  | 'TRANSFER_OUT'
  | 'TRANSFER_RETURN';

function formatIsoToShortBookingDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d} ${months[(m - 1) % 12]} ${y}`;
}

function seededShuffle<T>(arr: readonly T[], seed: number): T[] {
  const copy = [...arr];
  let s = Math.abs(seed || 1) % 2147483647;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function formatPen(amount: number): string {
  return `S/ ${amount.toLocaleString('es-PE', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export const BookingCuscoHub: React.FC<BookingCuscoHubProps> = ({
  initialTab = 'ALOJAMIENTO',
  initialTabSeq = 0,
  initialQuery = '',
  selectedZone = null,
  hideCategorySwitcher = false,
  directorio,
  aerialUnits,
  customerDoc = null,
  onCustomerDocVerified,
  onRequestIdentityGate,
  onOrderCreated,
  onOpenSkyMap,
  onActiveTabChange,
  onBackHome,
  speakReplies = true,
}) => {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<BookingPillarTab>(initialTab);
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [bookingCalModal, setBookingCalModal] = useState<{
    target: BookingCalTarget;
    title: string;
    monthIdx: 0 | 1;
  } | null>(null);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      onActiveTabChange?.(initialTab);
    }
  }, [initialTab, initialTabSeq, onActiveTabChange]);

  const handleSelectTab = (next: BookingPillarTab) => {
    if (next === activeTab) return;
    const order: BookingPillarTab[] = [
      'ALOJAMIENTO',
      'VUELOS',
      'COCHES',
      'ATRACCIONES',
      'TRASLADOS',
    ];
    setTabDirection(order.indexOf(next) >= order.indexOf(activeTab) ? 1 : -1);
    playArcadeMenuConfirm();
    setActiveTab(next);
    onActiveTabChange?.(next);
  };

  const [photoPopup, setPhotoPopup] = useState<{
    photos: string[];
    index: number;
    title: string;
  } | null>(null);

  const openPhotoPopup = (photos: string[], index: number, title: string) => {
    const clean = photos.filter(Boolean);
    if (clean.length === 0) return;
    playArcadeMenuConfirm();
    setPhotoPopup({
      photos: clean,
      index: Math.max(0, Math.min(index, clean.length - 1)),
      title,
    });
  };

  // ============================================================================
  // SHARED BOOKING CHECKOUT STATE (SINCRONIZADO CON /api/public/pedidos)
  // ============================================================================
  const [checkoutItem, setCheckoutItem] = useState<PendingBookingCheckout | null>(null);
  const [closingCheckoutAnim, setClosingCheckoutAnim] = useState<'idle' | 'out-left' | 'out-right'>('idle');
  const [payAtPropertyChoice, setPayAtPropertyChoice] = useState(false);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('Yape');
  const [clienteNombre, setClienteNombre] = useState(customerDoc?.nombre || '');
  const [clienteTelefono, setClienteTelefono] = useState(customerDoc?.whatsapp || '');
  const [docTipo, setDocTipo] = useState<'DNI' | 'RUC' | 'EXTRANJERO'>(customerDoc?.tipo || 'DNI');
  const [docNumero, setDocNumero] = useState(customerDoc?.numero || '');
  const [clienteDirFiscal, setClienteDirFiscal] = useState(customerDoc?.direccionFiscal || '');
  const [docLookupLoading, setDocLookupLoading] = useState(false);
  const [docLookupError, setDocLookupError] = useState<string | null>(null);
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
  const [pagoTelefono, setPagoTelefono] = useState('');
  const [pagoCodigoAprobacion, setPagoCodigoAprobacion] = useState('');
  const [payerTappId, setPayerTappId] = useState('');
  const [transferConfirmed, setTransferConfirmed] = useState(false);
  const [submittingCheckout, setSubmittingCheckout] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutPassengers, setCheckoutPassengers] = useState<PassengerEntry[]>(() =>
    syncPassengersWithLabels([], ['Titular Principal'], customerDoc, customerDoc?.nombre || '', customerDoc?.whatsapp || '')
  );

  useEffect(() => {
    if (customerDoc?.verificado) {
      setDocTipo(customerDoc.tipo);
      setDocNumero(customerDoc.numero);
      if (customerDoc.nombre) setClienteNombre(customerDoc.nombre);
      if (customerDoc.whatsapp) setClienteTelefono(customerDoc.whatsapp);
      if (customerDoc.direccionFiscal) setClienteDirFiscal(customerDoc.direccionFiscal);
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
  }, [customerDoc]);

  const isDocValid = Boolean(docVerificado && (docVerificado.valid || docVerificado.validado));

  useEffect(() => {
    if (!checkoutItem) return;
    const labels =
      checkoutItem.paxLabels && checkoutItem.paxLabels.length > 0
        ? checkoutItem.paxLabels
        : ['Titular Principal'];
    setCheckoutPassengers((prev) =>
      syncPassengersWithLabels(prev, labels, customerDoc, clienteNombre, clienteTelefono)
    );
  }, [checkoutItem, customerDoc]);

  useEffect(() => {
    const digits = clienteTelefono.replace(/\D/g, '');
    const localNine = digits.length >= 9 ? digits.slice(-9) : '';
    const validPhone = /^9\d{8}$/.test(localNine) ? localNine : '';
    if (validPhone && !pagoTelefono) setPagoTelefono(validPhone);
    if (validPhone && !payerTappId) setPayerTappId(validPhone);
  }, [clienteTelefono]);

  const openCheckout = (item: PendingBookingCheckout) => {
    playArcadeMenuConfirm();
    setCheckoutError(null);
    setPayAtPropertyChoice(Boolean(item.allowPayAtProperty));
    const labels =
      item.paxLabels && item.paxLabels.length > 0 ? item.paxLabels : ['Titular Principal'];
    setCheckoutPassengers(
      syncPassengersWithLabels([], labels, customerDoc, clienteNombre, clienteTelefono)
    );
    setCheckoutItem(item);
  };

  async function verifyInlineDoc(
    overrideTipo?: 'DNI' | 'RUC' | 'EXTRANJERO',
    overrideNumero?: string,
    overrideNombre?: string
  ) {
    const useTipo = overrideTipo || docTipo;
    const rawNum = overrideNumero ?? docNumero;
    const clean =
      useTipo === 'EXTRANJERO' ? rawNum.trim().toUpperCase() : rawNum.replace(/\D/g, '');
    const tipoUse: 'DNI' | 'RUC' | 'EXTRANJERO' =
      useTipo === 'EXTRANJERO' ? 'EXTRANJERO' : clean.length === 11 ? 'RUC' : 'DNI';
    if (!clean || (tipoUse === 'EXTRANJERO' && !isValidForeignDoc(clean))) {
      setDocLookupError('Ingresa DNI (8), RUC (11) o Pasaporte/CE válido.');
      return null;
    }
    setDocLookupLoading(true);
    setDocLookupError(null);
    try {
      const res = await apiFetch<PeruDocumentLookupResult>(
        `/api/public/consulta-documento?tipo=${tipoUse}&numero=${encodeURIComponent(clean)}${
          tipoUse === 'EXTRANJERO' && overrideNombre?.trim()
            ? `&nombre=${encodeURIComponent(overrideNombre.trim())}`
            : ''
        }`
      );
      setDocVerificado(res);
      if (res.nombre_completo && !clienteNombre.trim()) setClienteNombre(res.nombre_completo);
      if (res.direccion) setClienteDirFiscal(res.direccion);
      onCustomerDocVerified?.({
        tipo: res.tipo,
        numero: res.numero,
        nombre: overrideNombre?.trim() || clienteNombre.trim() || res.nombre_completo,
        direccionFiscal: res.direccion,
        whatsapp: clienteTelefono.trim() || undefined,
        verificado: true,
        fuente: res.fuente || res.source,
      });
      return res;
    } catch (err) {
      setDocLookupError(formatPeruLookupError(err));
      return null;
    } finally {
      setDocLookupLoading(false);
    }
  }

  async function handleConfirmBookingOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutItem) return;
    setCheckoutError(null);

    const manifestError = validatePassengersManifest(checkoutPassengers);
    if (manifestError) {
      setCheckoutError(manifestError);
      return;
    }

    const pax1 = checkoutPassengers[0];
    const effectiveNombre = (pax1?.nombre || clienteNombre).trim();
    const effectiveTel = (pax1?.telefono || clienteTelefono).trim();
    const effectiveDocTipo = pax1?.docTipo || docTipo;
    const effectiveDocNum = (pax1?.docNumero || docNumero || '').trim();

    let activeDoc = isDocValid ? docVerificado : null;
    if (!activeDoc || (effectiveDocNum && activeDoc.numero !== effectiveDocNum)) {
      activeDoc = await verifyInlineDoc(effectiveDocTipo, effectiveDocNum, effectiveNombre);
    }
    if (!activeDoc || !(activeDoc.valid || activeDoc.validado)) {
      setCheckoutError('Valida el DNI, RUC o documento extranjero de Pax 1 para emitir la reserva.');
      return;
    }
    if (effectiveNombre.length < 2 || effectiveTel.length < 6) {
      setCheckoutError('Ingresa el nombre completo y WhatsApp de Pax 1 para recibir tu PIN de confirmación.');
      return;
    }

    const effectiveMetodo: MetodoPago = payAtPropertyChoice ? 'Efectivo' : metodoPago;
    const cleanPayPhone = pagoTelefono.replace(/\D/g, '').slice(0, 9);
    const cleanPayCode = pagoCodigoAprobacion.replace(/\D/g, '').slice(0, 6);
    const cleanTapp = payerTappId.trim();

    if (!payAtPropertyChoice) {
      if (effectiveMetodo === 'Yape' || effectiveMetodo === 'Plin') {
        if (!isValidPeruYapePhone(cleanPayPhone)) {
          setCheckoutError(`Ingresa tu celular ${effectiveMetodo} de 9 dígitos (empezando en 9).`);
          return;
        }
        if (!isValidApprovalCode(cleanPayCode)) {
          setCheckoutError(`Ingresa el código de aprobación ${effectiveMetodo} de 6 dígitos.`);
          return;
        }
      } else if (effectiveMetodo === 'TAPP') {
        if (cleanTapp.length < 3) {
          setCheckoutError('Ingresa tu ID TAPP (@bcp, DNI, RUC o celular).');
          return;
        }
      } else if (effectiveMetodo === 'Tarjeta' && !transferConfirmed) {
        setCheckoutError('Confirma los datos bancarios para continuar.');
        return;
      }
    }

    const target = resolveTargetNegocioId(
      directorio,
      checkoutItem.rubro,
      checkoutItem.fallbackNegocioId
    );
    const amountCentavos = Math.max(100, Math.round(checkoutItem.amountPen * 100));
    const pasajerosPayload = toApiPassengersPayload(checkoutPassengers);

    setSubmittingCheckout(true);
    try {
      const orderRes = await apiFetch<{ pedido: PedidoPublico; cliente_pin: string }>(
        '/api/public/pedidos',
        {
          method: 'POST',
          body: {
            negocio_id: target.negocioId,
            categoria: checkoutItem.rubro,
            metodo_pago: effectiveMetodo,
            pago_telefono:
              !payAtPropertyChoice && (effectiveMetodo === 'Yape' || effectiveMetodo === 'Plin')
                ? cleanPayPhone
                : undefined,
            pago_codigo_aprobacion:
              !payAtPropertyChoice && (effectiveMetodo === 'Yape' || effectiveMetodo === 'Plin')
                ? cleanPayCode
                : undefined,
            cliente_nombre: effectiveNombre,
            cliente_telefono: effectiveTel,
            cliente_documento_tipo: activeDoc.tipo,
            cliente_documento_numero: activeDoc.numero,
            cliente_documento_verificado: true,
            cliente_direccion_fiscal: clienteDirFiscal || undefined,
            transcripcion: `${checkoutItem.title} · ${checkoutItem.metaNote}`,
            monto_centavos: amountCentavos,
            detalle_servicio: `${checkoutItem.title} (${checkoutItem.subtitle})`,
            pasajeros: pasajerosPayload,
          },
        }
      );

      const targetBiz = directorio.find((b) => b.id === target.negocioId);
      if (!payAtPropertyChoice && effectiveMetodo === 'Yape' && targetBiz?.mp_yape_configurado) {
        const pubKey = (targetBiz.mp_public_key || VITE_MP_PUBLIC_KEY || '').trim();
        if (pubKey) {
          const yapeToken = await createMercadoPagoYapeToken(pubKey, cleanPayPhone, cleanPayCode);
          await apiFetch('/api/payments/yape', {
            method: 'POST',
            body: {
              token: yapeToken,
              businessId: orderRes.pedido.negocio_id,
              orderId: orderRes.pedido.id,
            },
          });
        }
      }

      if (!payAtPropertyChoice && effectiveMetodo === 'TAPP') {
        await apiFetch('/api/tapp/request-to-pay', {
          method: 'POST',
          body: {
            businessId: orderRes.pedido.negocio_id,
            orderId: orderRes.pedido.codigo,
            customerTappId: cleanTapp,
          },
        });
      }

      playArcadeMenuConfirm();
      emitCenterNotification({
        id: `booking-confirm-${orderRes.pedido.codigo}`,
        sender: target.negocioNombre,
        title: `Reserva Confirmada · ${orderRes.pedido.codigo}`,
        subtitle: `${checkoutItem.title} · PIN ${orderRes.cliente_pin}`,
        detail: `${payAtPropertyChoice ? 'Pago al llegar al alojamiento' : effectiveMetodo} · ${formatPen(
          checkoutItem.amountPen
        )}`,
        tone: 'success',
        placement: 'top',
        sound: payAtPropertyChoice ? 'whatsapp' : 'payment',
        speakText: speakReplies
          ? `Reserva confirmada. Código ${orderRes.pedido.codigo}. Tu PIN es ${orderRes.cliente_pin
              .split('')
              .join(' ')}.`
          : undefined,
      });
      setClosingCheckoutAnim('out-right');
      window.setTimeout(() => {
        setClosingCheckoutAnim('idle');
        setCheckoutItem(null);
        onOrderCreated(orderRes.pedido, orderRes.cliente_pin);
      }, 220);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'No se pudo procesar la reserva');
    } finally {
      setSubmittingCheckout(false);
    }
  }

  // ============================================================================
  // STATE TAB 1: ALOJAMIENTO (BOOKING SEARCH, FECHAS FLEXIBLES, DETAIL & ROOMS)
  // ============================================================================
  const allHotels = useMemo(
    () => mergeHotelsWithAerialUnits(BOOKING_HOTELS_CATALOG, aerialUnits),
    [aerialUnits]
  );
  const [hotelDest, setHotelDest] = useState<string>(selectedZone?.bookingCity || 'Cuzco');
  useEffect(() => {
    if (selectedZone?.bookingCity) {
      setHotelDest(selectedZone.bookingCity);
    }
  }, [selectedZone?.bookingCity]);
  const [hotelStartDay, setHotelStartDay] = useState<number>(7);
  const [hotelEndDay, setHotelEndDay] = useState<number>(9);
  const [hotelDateMode, setHotelDateMode] = useState<'CALENDAR' | 'FLEXIBLE'>('CALENDAR');
  const [hotelFlexDelta, setHotelFlexDelta] = useState<'exact' | '1' | '2' | '3'>('1');
  const [hotelFlexStay, setHotelFlexStay] = useState<'weekend' | 'week' | 'month' | 'other'>('weekend');
  const [hotelFlexMonths, setHotelFlexMonths] = useState<string[]>(['Dic 2026']);
  const [hotelDateModalOpen, setHotelDateModalOpen] = useState(false);
  const [hotelOccupancyOpen, setHotelOccupancyOpen] = useState(false);
  const [hotelAdults, setHotelAdults] = useState(2);
  const [hotelChildren, setHotelChildren] = useState(0);
  const [hotelRoomsCount, setHotelRoomsCount] = useState(1);
  const [hotelWorkTrip, setHotelWorkTrip] = useState(false);
  const [hotelLodgingFilter, setHotelLodgingFilter] = useState<LodgingCategoryFilter>('all');
  const [hotelRoomTypeFilter, setHotelRoomTypeFilter] = useState<RoomTypeFilter>('all');
  const [hotelSortBy, setHotelSortBy] = useState<'recommended' | 'price_asc' | 'score_desc'>('recommended');
  const [hotelDealsOnly, setHotelDealsOnly] = useState(false);
  const [selectedHotel, setSelectedHotel] = useState<BookingHotelProperty | null>(null);
  const [hotelGalleryIdx, setHotelGalleryIdx] = useState(0);

  const hotelNights = Math.max(1, hotelEndDay - hotelStartDay);

  const filteredHotels = useMemo(() => {
    const destNorm = hotelDest.trim().toLowerCase();
    const list = allHotels.filter((h) => {
      if (destNorm && destNorm !== 'todos' && destNorm !== 'perú') {
        const hit =
          h.city.toLowerCase().includes(destNorm) ||
          h.zone.toLowerCase().includes(destNorm) ||
          h.name.toLowerCase().includes(destNorm);
        if (!hit && destNorm !== 'cusco') return false;
        if (destNorm === 'cusco' && !h.city.toLowerCase().includes('cuzco') && !h.zone.toLowerCase().includes('cusco')) {
          return false;
        }
      }
      if (hotelDealsOnly && !h.discountBadge) return false;
      if (
        hotelLodgingFilter !== 'all' &&
        !unitMatchesLodgingFilter(
          {
            type: 'hotel',
            name: h.name,
            model: h.description,
            lodgingCategory: h.lodgingCategory,
            stars: h.stars,
            hasPool: h.hasPool,
          },
          hotelLodgingFilter
        )
      ) {
        return false;
      }
      if (hotelRoomTypeFilter !== 'all') {
        return h.rooms.some((r) => r.roomType === hotelRoomTypeFilter && r.unitsLeft > 0);
      }
      return true;
    });
    const sorted = [...list];
    if (hotelSortBy === 'price_asc') {
      sorted.sort((a, b) => (a.rooms[0]?.pricePen || 0) - (b.rooms[0]?.pricePen || 0));
    } else if (hotelSortBy === 'score_desc') {
      sorted.sort((a, b) => b.score - a.score);
    }
    return sorted;
  }, [allHotels, hotelDest, hotelDealsOnly, hotelLodgingFilter, hotelRoomTypeFilter, hotelSortBy]);

  // ============================================================================
  // STATE TAB 2: VUELOS (BUSCADOR, RESULTADOS Y CHECKOUT 4 PASOS)
  // ============================================================================
  const [flightTripMode, setFlightTripMode] = useState<'ROUNDTRIP' | 'ONEWAY' | 'MULTI'>('ROUNDTRIP');
  const [flightOrigin, setFlightOrigin] = useState('LIM');
  const [flightDest, setFlightDest] = useState('CUZ');
  const [flightDepartDate, setFlightDepartDate] = useState('2026-12-10');
  const [flightReturnDate, setFlightReturnDate] = useState('2026-12-14');
  const [flightPassengers, setFlightPassengers] = useState(1);
  const [flightCabinFilter, setFlightCabinFilter] = useState<'all' | 'Turista' | 'Turista Premium'>('all');
  const [flightDirectOnly, setFlightDirectOnly] = useState(true);
  const [flightSortTab, setFlightSortTab] = useState<'BEST' | 'CHEAPEST' | 'DIRECT_CHEAPEST'>('BEST');
  const [flightPopRegion, setFlightPopRegion] = useState<'NACIONAL' | 'INTERNACIONAL'>('NACIONAL');
  const [activeFlightCheckout, setActiveFlightCheckout] = useState<{
    flight: BookingFlightOffer;
    step: 1 | 2 | 3 | 4;
    addCheckedBag: boolean;
    selectedSeats: string[];
    addXCover: boolean;
    addFlexibleTicket: boolean;
  } | null>(null);

  const filteredFlights = useMemo(() => {
    const list = BOOKING_FLIGHTS_CATALOG.filter((f) => {
      if (flightOrigin && f.origin !== flightOrigin) return false;
      if (flightDest && f.destination !== flightDest) return false;
      if (flightDirectOnly && f.stops > 0) return false;
      if (flightCabinFilter !== 'all' && f.cabinClass !== flightCabinFilter) return false;
      return true;
    });
    const finalList = list.length > 0 ? [...list] : [...BOOKING_FLIGHTS_CATALOG];
    if (flightSortTab === 'CHEAPEST') {
      finalList.sort((a, b) => a.pricePen - b.pricePen);
    } else if (flightSortTab === 'DIRECT_CHEAPEST') {
      finalList.sort((a, b) => (a.stops !== b.stops ? a.stops - b.stops : a.pricePen - b.pricePen));
    } else {
      finalList.sort((a, b) => (a.tag === 'Lo mejor' ? -1 : b.tag === 'Lo mejor' ? 1 : a.pricePen - b.pricePen));
    }
    return finalList;
  }, [flightOrigin, flightDest, flightDirectOnly, flightCabinFilter, flightSortTab]);

  // ============================================================================
  // STATE TAB 3: ALQUILER DE COCHES
  // ============================================================================
  const [carPickupLoc, setCarPickupLoc] = useState('Aeropuerto Cuzco (CUZ)');
  const [carReturnDifferent, setCarReturnDifferent] = useState(false);
  const [carReturnLoc, setCarReturnLoc] = useState('Centro Histórico Cusco');
  const [carPickupDate, setCarPickupDate] = useState('2026-12-10');
  const [carPickupTime, setCarPickupTime] = useState('10:00');
  const [carReturnDate, setCarReturnDate] = useState('2026-12-13');
  const [carReturnTime, setCarReturnTime] = useState('10:00');
  const [carDriver3065, setCarDriver3065] = useState(true);
  const [carCategoryFilter, setCarCategoryFilter] = useState<'Todos' | BookingCarRentalOffer['category']>('Todos');
  const [openCarFaqIdx, setOpenCarFaqIdx] = useState<number | null>(0);

  const carRentalDays = useMemo(() => {
    const t1 = new Date(carPickupDate).getTime();
    const t2 = new Date(carReturnDate).getTime();
    if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 3;
    return Math.max(1, Math.round((t2 - t1) / 86400000));
  }, [carPickupDate, carReturnDate]);

  const filteredCars = useMemo(
    () =>
      BOOKING_CAR_RENTALS.filter((c) =>
        carCategoryFilter === 'Todos' ? true : c.category === carCategoryFilter
      ),
    [carCategoryFilter]
  );

  // ============================================================================
  // STATE TAB 4: ATRACCIONES & ARMA TU PAQUETE (NATIVO LA CHUSPA)
  // ============================================================================
  const [attrMode, setAttrMode] = useState<'ATTRACTIONS' | 'CUSTOM_PACKAGE'>(() =>
    /\b(paquete|armar|machu\s*picchu|itinerario|tren)\b/i.test(initialQuery)
      ? 'CUSTOM_PACKAGE'
      : 'ATTRACTIONS'
  );
  const [attrSearchQuery, setAttrSearchQuery] = useState(initialQuery || '');
  const [attrCategoryFilter, setAttrCategoryFilter] = useState<string>('Todos');
  const [selectedAttraction, setSelectedAttraction] = useState<BookingAttractionItem | null>(null);
  const [attrPhotoIdx, setAttrPhotoIdx] = useState(0);
  const [attrDateModalOpen, setAttrDateModalOpen] = useState(false);
  const [attrDateMode, setAttrDateMode] = useState<'CALENDAR' | 'FLEXIBLE'>('CALENDAR');
  const [attrStartDay, setAttrStartDay] = useState<number>(8);
  const [attrFlexDelta, setAttrFlexDelta] = useState<'exact' | '1' | '2' | '3'>('1');
  const [attrFlexMonths, setAttrFlexMonths] = useState<string[]>(['Dic 2026']);
  const [activeItineraryDay, setActiveItineraryDay] = useState<number>(1);
  const [attrSelectedTime, setAttrSelectedTime] = useState('08:00');
  const [attrSelectedLang, setAttrSelectedLang] = useState('Español');
  const [qtyAdult, setQtyAdult] = useState(2);
  const [qtyYouth, setQtyYouth] = useState(0);
  const [qtyJunior, setQtyJunior] = useState(0);
  const [qtyInfant, setQtyInfant] = useState(0);
  const [openAttrFaqIdx, setOpenAttrFaqIdx] = useState<number | null>(0);

  const attrDurationDays = Math.max(1, selectedAttraction?.durationDays || 1);
  const attrEndDay = attrStartDay + attrDurationDays - 1;
  const attrSelectedDateLabel =
    attrDateMode === 'CALENDAR'
      ? attrDurationDays > 1
        ? `${attrStartDay} dic – ${attrEndDay} dic (${attrDurationDays} días)${
            attrFlexDelta !== 'exact' ? ` · ±${attrFlexDelta}d` : ''
          }`
        : `${attrStartDay} dic 2026${attrFlexDelta !== 'exact' ? ` · ±${attrFlexDelta}d` : ''}`
      : `Flexible · ${attrFlexMonths.join(', ')}`;

  // Custom Package Builder State (Ruleta Ciega + Bloqueo de Agencia Única)
  const [pkgAdults, setPkgAdults] = useState(2);
  const [pkgChildren, setPkgChildren] = useState(0);
  const [pkgNights, setPkgNights] = useState(3);
  const [pkgStartDate, setPkgStartDate] = useState('2026-12-12');
  const [pkgHotelId, setPkgHotelId] = useState<string>(BOOKING_HOTELS_CATALOG[0].id);
  const [pkgIncludeFlight, setPkgIncludeFlight] = useState(false);
  const [pkgTrainId, setPkgTrainId] = useState<string>(CUSTOM_PACKAGE_TRAINS[1].id);
  const [pkgCircuitId, setPkgCircuitId] = useState<string>(CUSTOM_PACKAGE_CIRCUITS[0].id);
  const [pkgTourIds, setPkgTourIds] = useState<string[]>([]);
  const [pkgIncludeTransfer, setPkgIncludeTransfer] = useState(true);
  const [pkgShuffleSeed, setPkgShuffleSeed] = useState<number>(() => Date.now());
  const [pkgAgencySearch, setPkgAgencySearch] = useState('');
  const [lockedAgencyKey, setLockedAgencyKey] = useState<PackageAgencyKey | null>(null);
  const [lockedAgencyName, setLockedAgencyName] = useState<string | null>(null);

  const visiblePackageTours = useMemo(() => {
    const shuffled = seededShuffle(CUSTOM_PACKAGE_TOURS, pkgShuffleSeed);
    const q = pkgAgencySearch.trim().toLowerCase();
    return shuffled.filter((t) => {
      if (lockedAgencyKey && t.agencyKey !== lockedAgencyKey) return false;
      if (q && !t.agencyName.toLowerCase().includes(q) && !t.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [pkgShuffleSeed, lockedAgencyKey, pkgAgencySearch]);

  const visiblePackageTrains = useMemo(() => {
    const q = pkgAgencySearch.trim().toLowerCase();
    const list = CUSTOM_PACKAGE_TRAINS.filter((t) => {
      if (lockedAgencyKey && t.agencyKey !== lockedAgencyKey) return false;
      if (q && !t.agencyName.toLowerCase().includes(q) && !t.name.toLowerCase().includes(q)) return false;
      return true;
    });
    return list.length > 0 || lockedAgencyKey || q ? list : CUSTOM_PACKAGE_TRAINS;
  }, [lockedAgencyKey, pkgAgencySearch]);

  const visiblePackageCircuits = useMemo(() => {
    const q = pkgAgencySearch.trim().toLowerCase();
    const list = CUSTOM_PACKAGE_CIRCUITS.filter((c) => {
      if (lockedAgencyKey && c.agencyKey !== lockedAgencyKey) return false;
      if (q && !c.agencyName.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
    return list.length > 0 || lockedAgencyKey || q ? list : CUSTOM_PACKAGE_CIRCUITS;
  }, [lockedAgencyKey, pkgAgencySearch]);

  const lockPackageAgency = (key: PackageAgencyKey, name: string) => {
    setLockedAgencyKey(key);
    setLockedAgencyName(name);
    const matchingTrain = CUSTOM_PACKAGE_TRAINS.find((t) => t.agencyKey === key);
    if (matchingTrain) setPkgTrainId(matchingTrain.id);
    const matchingCircuit = CUSTOM_PACKAGE_CIRCUITS.find((c) => c.agencyKey === key);
    if (matchingCircuit) setPkgCircuitId(matchingCircuit.id);
  };

  const resetPackageAgencyLock = () => {
    playArcadeMenuWhoosh();
    setLockedAgencyKey(null);
    setLockedAgencyName(null);
    setPkgTourIds([]);
    setPkgShuffleSeed(Date.now() + Math.floor(Math.random() * 9999));
  };

  const filteredAttractions = useMemo(() => {
    const q = attrSearchQuery.trim().toLowerCase();
    return BOOKING_ATTRACTIONS_CATALOG.filter((a) => {
      if (attrCategoryFilter !== 'Todos' && a.category !== attrCategoryFilter && a.destination !== attrCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.destination.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [attrSearchQuery, attrCategoryFilter]);

  const packageQuote = useMemo(() => {
    const hotel = BOOKING_HOTELS_CATALOG.find((h) => h.id === pkgHotelId) || BOOKING_HOTELS_CATALOG[0];
    const hotelPricePerNight = hotel.rooms[0]?.pricePen || 200;
    const roomsNeeded = Math.max(1, Math.ceil((pkgAdults + pkgChildren * 0.5) / 2));
    const hotelTotal = hotelPricePerNight * pkgNights * roomsNeeded;

    const train = CUSTOM_PACKAGE_TRAINS.find((t) => t.id === pkgTrainId) || CUSTOM_PACKAGE_TRAINS[0];
    const circuit = CUSTOM_PACKAGE_CIRCUITS.find((c) => c.id === pkgCircuitId) || CUSTOM_PACKAGE_CIRCUITS[0];
    const paxEffective = pkgAdults + pkgChildren * 0.75;
    const trainTotal = Math.round(train.pricePerPersonPen * paxEffective);
    const circuitTotal = Math.round(circuit.pricePerPersonPen * paxEffective);

    const selectedTours = CUSTOM_PACKAGE_TOURS.filter((t) => pkgTourIds.includes(t.id));
    const toursTotal = selectedTours.reduce(
      (sum, t) => sum + Math.round(t.pricePerPersonPen * paxEffective),
      0
    );

    const flightTotal = pkgIncludeFlight ? Math.round(318 * paxEffective) : 0;
    const transferTotal = pkgIncludeTransfer ? 140 : 0;
    const subtotal = hotelTotal + trainTotal + circuitTotal + toursTotal + flightTotal + transferTotal;
    const discount = Math.round(subtotal * 0.1);
    const totalPen = Math.max(0, subtotal - discount);
    const effectiveAgencyKey = lockedAgencyKey || selectedTours[0]?.agencyKey || train.agencyKey;
    const effectiveAgencyName = lockedAgencyName || selectedTours[0]?.agencyName || train.agencyName;

    return {
      hotel,
      train,
      circuit,
      selectedTours,
      hotelTotal,
      trainTotal,
      circuitTotal,
      toursTotal,
      flightTotal,
      transferTotal,
      subtotal,
      discount,
      totalPen,
      effectiveAgencyKey,
      effectiveAgencyName,
    };
  }, [
    pkgHotelId,
    pkgNights,
    pkgAdults,
    pkgChildren,
    pkgTrainId,
    pkgCircuitId,
    pkgTourIds,
    pkgIncludeFlight,
    pkgIncludeTransfer,
    lockedAgencyKey,
    lockedAgencyName,
  ]);

  // ============================================================================
  // STATE TAB 5: TRASLADOS
  // ============================================================================
  const [transferRoundTrip, setTransferRoundTrip] = useState(false);
  const [transferOrigin, setTransferOrigin] = useState(TRANSFER_LOCATIONS_CUSCO[0].label);
  const [transferDest, setTransferDest] = useState(TRANSFER_LOCATIONS_CUSCO[1].label);
  const [transferDate, setTransferDate] = useState('2026-12-10');
  const [transferTime, setTransferTime] = useState('09:30');
  const [transferReturnDate, setTransferReturnDate] = useState('2026-12-14');
  const [transferPassengers, setTransferPassengers] = useState(2);
  const [openTransferFaqIdx, setOpenTransferFaqIdx] = useState<number | null>(0);

  const estimatedTransferKm = useMemo(() => {
    const combined = `${transferOrigin} ${transferDest}`.toLowerCase();
    if (combined.includes('ollantaytambo')) return 62;
    if (combined.includes('urubamba')) return 54;
    if (combined.includes('poroy')) return 14;
    return 6;
  }, [transferOrigin, transferDest]);

  const computeTransferPrice = (tier: BookingTransferTier): number => {
    const oneWay = Math.round(tier.basePricePen + estimatedTransferKm * tier.perKmPen * 0.55);
    return transferRoundTrip ? Math.round(oneWay * 2 * 0.92) : oneWay;
  };

  return (
    <section
      aria-label="Booking Turismo Cusco La Chuspa"
      className="space-y-5 min-w-0 w-full"
    >
      {/* CABECERA LUXURY ANDINO */}
      <div className="rounded-3xl bg-[#041E42] dark:bg-[#0E150F] border border-[#C8AE5E]/40 text-white p-4 sm:p-6 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBackHome && !hideCategorySwitcher && (
              <button
                type="button"
                onClick={() => {
                  playArcadeMenuWhoosh();
                  onBackHome();
                }}
                className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/18 border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 sf-arcade-btn"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Inicio</span>
              </button>
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#F6C700]">
                La Chuspa Travel · Luxury Andino Cusco
              </p>
              <h2 className="font-display text-xl sm:text-3xl font-bold text-white leading-tight truncate">
                {hideCategorySwitcher
                  ? BOOKING_PILLAR_META.find((p) => p.id === activeTab)?.label || 'Viajes Cusco & Machu Picchu'
                  : 'Super-App de Viajes Cusco & Machu Picchu'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playArcadeMenuConfirm();
              onOpenSkyMap(activeTab === 'ALOJAMIENTO' ? 'hotel' : 'all', 'all');
            }}
            className="min-h-[42px] px-4 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-sm sf-arcade-btn"
          >
            <MapPin className="w-4 h-4" />
            <span>Mapa Aéreo Sky View</span>
          </button>
        </div>

        {/* BARRA HORIZONTAL DE 5 PÍLDORAS (VISIBLE SOLO EN MODO MULTI-PILAR) */}
        {!hideCategorySwitcher && (
          <div
            role="tablist"
            aria-label="Servicios principales de turismo Cusco"
            className="flex items-center gap-2 overflow-x-auto pb-1 chuspa-edge-scroll"
          >
            {BOOKING_PILLAR_META.map((pillar) => {
              const isActive = activeTab === pillar.id;
              return (
                <button
                  key={pillar.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectTab(pillar.id)}
                  className={`min-h-[44px] px-4 rounded-full text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-all sf-arcade-btn ${
                    isActive
                      ? 'bg-white/18 text-[#F6C700] border-2 border-[#F6C700] shadow-[0_0_20px_rgba(246,199,0,0.28)]'
                      : 'bg-white/6 hover:bg-white/12 text-white/85 border border-white/20'
                  }`}
                >
                  {PILLAR_ICONS[pillar.id]}
                  <span>{pillar.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* CONTENIDO ANIMADO POR PILAR (TRANSICIÓN TIPO VIDEOJUEGO STREET FIGHTER) */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${activeTab}-${selectedHotel?.id || 'list'}-${selectedAttraction?.id || 'list'}`}
          initial={{ opacity: 0, x: tabDirection * 32, scale: 0.985 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: tabDirection * -28, scale: 0.985 }}
          transition={{ type: 'spring', stiffness: 310, damping: 26 }}
          className="space-y-5"
        >
          {/* ================================================================= */}
          {/* TAB 1: ALOJAMIENTO (BUSCADOR BOOKING + DETALLE + HABITACIONES)    */}
          {/* ================================================================= */}
          {activeTab === 'ALOJAMIENTO' && !selectedHotel && (
            <div className="space-y-6">
              {/* Buscador con borde oro inca estilo Booking */}
              <div className="rounded-3xl chuspa-paper-card border-2 border-[#F6C700] p-4 sm:p-5 space-y-3 shadow-md">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  <div className="md:col-span-4 rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#141E16] px-3.5 py-2.5 flex items-center gap-2.5">
                    <Search className="w-4 h-4 text-[#8C7330] dark:text-[#F6C700] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#C8CFC4]">
                        Destino en Perú
                      </label>
                      <select
                        value={hotelDest}
                        onChange={(e) => setHotelDest(e.target.value)}
                        className="w-full bg-transparent text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] focus:outline-none"
                      >
                        <option value="Cuzco">Cuzco (Centro Histórico &amp; San Blas)</option>
                        <option value="Urubamba">Urubamba · Valle Sagrado</option>
                        <option value="Aguas Calientes">Aguas Calientes · Machu Picchu</option>
                        <option value="Puno">Puno · Lago Titicaca</option>
                        <option value="Arequipa">Arequipa · Ciudad Blanca</option>
                        <option value="Lima">Lima · Miraflores &amp; Centro</option>
                        <option value="Todos">Todo Perú &amp; Cusco</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setHotelDateModalOpen(true)}
                    className="md:col-span-4 rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#141E16] px-3.5 py-2.5 flex items-center gap-2.5 text-left hover:border-[#041E42] dark:hover:border-[#F6C700] transition-colors"
                  >
                    <Calendar className="w-4 h-4 text-[#8C7330] dark:text-[#F6C700] shrink-0" />
                    <div className="min-w-0">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#C8CFC4]">
                        Fechas de estadía
                      </span>
                      <span className="block text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                        {hotelDateMode === 'CALENDAR'
                          ? `${hotelStartDay} dic – ${hotelEndDay} dic (${hotelNights} ${
                              hotelNights === 1 ? 'noche' : 'noches'
                            })${hotelFlexDelta !== 'exact' ? ` · ±${hotelFlexDelta}d` : ''}`
                          : `Flexible · ${
                              hotelFlexStay === 'weekend'
                                ? 'Fin de semana'
                                : hotelFlexStay === 'week'
                                ? '1 semana'
                                : '1 mes'
                            } (${hotelFlexMonths.join(', ')})`}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setHotelOccupancyOpen((v) => !v)}
                    className="md:col-span-4 rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#141E16] px-3.5 py-2.5 flex items-center gap-2.5 text-left hover:border-[#041E42] dark:hover:border-[#F6C700] transition-colors"
                  >
                    <Users className="w-4 h-4 text-[#8C7330] dark:text-[#F6C700] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#4F5B69] dark:text-[#C8CFC4]">
                        Huéspedes y habitaciones
                      </span>
                      <span className="block text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                        {hotelAdults} adultos · {hotelChildren} niños · {hotelRoomsCount} hab.
                      </span>
                    </div>
                  </button>
                </div>

                {/* Selector de ocupación inline */}
                {hotelOccupancyOpen && (
                  <div className="rounded-2xl border border-[#C8AE5E]/40 bg-[#FAF7F0] dark:bg-[#141E16] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
                    {[
                      { label: 'Adultos', val: hotelAdults, set: setHotelAdults, min: 1 },
                      { label: 'Niños', val: hotelChildren, set: setHotelChildren, min: 0 },
                      { label: 'Habitaciones', val: hotelRoomsCount, set: setHotelRoomsCount, min: 1 },
                    ].map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-2 bg-white dark:bg-[#1B271D] px-3 py-2 rounded-xl border border-[#E2D9C6] dark:border-white/10">
                        <span className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">
                          {row.label}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => row.set((v) => Math.max(row.min, v - 1))}
                            className="w-8 h-8 rounded-lg border border-[#D5CBB8] dark:border-white/20 flex items-center justify-center text-[#041E42] dark:text-white"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono-tabular text-sm font-bold w-5 text-center">
                            {row.val}
                          </span>
                          <button
                            type="button"
                            onClick={() => row.set((v) => Math.min(8, v + 1))}
                            className="w-8 h-8 rounded-lg border border-[#D5CBB8] dark:border-white/20 flex items-center justify-center text-[#041E42] dark:text-white"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hotelWorkTrip}
                        onChange={(e) => setHotelWorkTrip(e.target.checked)}
                        className="w-4 h-4 accent-[#041E42]"
                      />
                      <span>Viajo por trabajo</span>
                    </label>
                  </div>
                )}

                {/* Tipo de Alojamiento (Estrellas, Boutique, Hospedaje, Hostel, Airbnb, Casas de campo) */}
                <div className="space-y-1.5 pt-1">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E]">
                    Tipo de Alojamiento
                  </span>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {LODGING_CATEGORY_OPTIONS.map((opt) => (
                      <button
                        key={`hub-lg-${opt.key}`}
                        type="button"
                        onClick={() => {
                          playArcadeMenuConfirm();
                          setHotelLodgingFilter(opt.key);
                        }}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                          hotelLodgingFilter === opt.key
                            ? 'bg-[#16A34A] text-white border-[#16A34A]'
                            : 'bg-[#F4FAF6] dark:bg-[#162219] text-[#041E42] dark:text-[#D5EFE0] border-[#CBE3D1] dark:border-white/15'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tipo de Habitación + Ordenamiento */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
                    {(Object.keys(ROOM_TYPE_FILTER_LABELS) as RoomTypeFilter[]).map((rt) => (
                      <button
                        key={rt}
                        type="button"
                        onClick={() => {
                          playArcadeMenuConfirm();
                          setHotelRoomTypeFilter(rt);
                        }}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                          hotelRoomTypeFilter === rt
                            ? 'bg-[#041E42] text-[#F6C700] border-[#041E42] dark:bg-[#A6904B] dark:text-white'
                            : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#D5CBB8] border-[#D5CBB8] dark:border-white/15'
                        }`}
                      >
                        {rt === 'all' ? 'Todas las habitaciones' : `Hab. ${ROOM_TYPE_FILTER_LABELS[rt]}`}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setHotelDealsOnly((v) => !v)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                        hotelDealsOnly
                          ? 'bg-[#16A34A] text-white border-[#16A34A]'
                          : 'bg-white dark:bg-[#1B271D] text-[#15803D] dark:text-[#4ADE80] border-emerald-400/50'
                      }`}
                    >
                      Ofertas -15%
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={hotelSortBy}
                      onChange={(e) => setHotelSortBy(e.target.value as any)}
                      className="min-h-[40px] px-3 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-white dark:bg-[#1B271D] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                    >
                      <option value="recommended">Ordenar: Recomendados</option>
                      <option value="price_asc">Precio más bajo</option>
                      <option value="score_desc">Mejor puntuación</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSkyMap(
                          'hotel',
                          hotelRoomTypeFilter === 'all' ? 'all' : hotelRoomTypeFilter,
                          hotelLodgingFilter
                        )
                      }
                      className="min-h-[40px] px-4 rounded-xl bg-[#1D56F0] hover:bg-[#1647CC] text-white text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs sf-arcade-btn"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Mostrar en el mapa</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Destacados Booking: Reserva ahora paga en el alojamiento + Descubre Perú */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-4 rounded-3xl glass-spotlight p-5 flex flex-col justify-between gap-3 border border-[#C8AE5E]/35">
                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-[#15803D] dark:text-[#4ADE80] text-[11px] font-extrabold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Beneficio Viajero
                    </span>
                    <h3 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F6C700]">
                      Reserva ahora, paga en el alojamiento
                    </h3>
                    <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4] leading-relaxed">
                      Cancelación gratis en casonas del Centro Histórico, Valle Sagrado y Aguas Calientes. Sin cargos sorpresa.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHotelDealsOnly(true)}
                    className="min-h-[42px] px-4 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-xs font-extrabold self-start sf-arcade-btn"
                  >
                    Ver ofertas de fin de semana
                  </button>
                </div>

                <div className="lg:col-span-8 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                      Descubre Perú &amp; Cusco
                    </h3>
                    <span className="text-xs font-semibold text-[#8C7330] dark:text-[#C8AE5E]">
                      {filteredHotels.length} alojamientos verificados
                    </span>
                  </div>
                  <div className="flex gap-3 overflow-x-auto pb-2 chuspa-edge-scroll">
                    {PERU_DISCOVER_CITIES.map((c) => (
                      <button
                        key={c.city}
                        type="button"
                        onClick={() => setHotelDest(c.city)}
                        className={`w-48 shrink-0 rounded-2xl overflow-hidden border text-left transition-all ${
                          hotelDest === c.city
                            ? 'border-[#F6C700] ring-2 ring-[#F6C700]/40'
                            : 'border-[#E2D9C6] dark:border-[#C8AE5E]/25'
                        } bg-white dark:bg-[#141E16]`}
                      >
                        <div className="h-24 w-full overflow-hidden relative">
                          <img src={c.photo} alt={c.city} className="w-full h-full object-cover" />
                          <span className="absolute bottom-1.5 left-2 px-2 py-0.5 rounded-md bg-[#041E42]/85 text-[10px] font-bold text-[#F6C700]">
                            Desde {formatPen(c.avgPricePen)}/noche
                          </span>
                        </div>
                        <div className="p-2.5">
                          <p className="text-sm font-extrabold text-[#041E42] dark:text-white">{c.city}</p>
                          <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4] truncate">
                            {c.properties.toLocaleString('es-PE')} alojamientos
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Lista de Alojamientos estilo Booking */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredHotels.map((hotel) => {
                  const matchingRooms =
                    hotelRoomTypeFilter === 'all'
                      ? hotel.rooms
                      : hotel.rooms.filter((r) => r.roomType === hotelRoomTypeFilter);
                  const bestRoom = matchingRooms[0] || hotel.rooms[0];
                  const totalStay = (bestRoom?.pricePen || 180) * hotelNights * hotelRoomsCount;
                  return (
                    <article
                      key={hotel.id}
                      className="rounded-3xl chuspa-paper-card overflow-hidden flex flex-col sm:flex-row border border-[#E2D9C6] dark:border-[#C8AE5E]/25 hover:border-[#F6C700] transition-all"
                    >
                      <button
                        type="button"
                        onClick={() => openPhotoPopup(hotel.photos, 0, hotel.name)}
                        aria-label={`Ampliar fotos de ${hotel.name}`}
                        className="sm:w-48 h-48 sm:h-auto relative shrink-0 overflow-hidden group text-left"
                      >
                        <img
                          src={hotel.photos[0]}
                          alt={hotel.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute top-2.5 right-2.5 px-2 py-1 rounded-lg bg-black/82 text-white text-[10px] font-bold inline-flex items-center gap-1 border border-white/25">
                          <Maximize2 className="w-3 h-3" /> {hotel.photos.length}
                        </span>
                        {hotel.discountBadge && (
                          <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#16A34A] text-white text-[10px] font-extrabold shadow">
                            {hotel.discountBadge}
                          </span>
                        )}
                        {hotel.geniusBadge && (
                          <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-[#041E42]/90 text-[#F6C700] text-[10px] font-extrabold border border-[#F6C700]/40">
                            {hotel.geniusBadge}
                          </span>
                        )}
                      </button>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-3 min-w-0">
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 text-[#F6C700]">
                                {Array.from({ length: hotel.stars }).map((_, i) => (
                                  <Star key={i} className="w-3 h-3 fill-current" />
                                ))}
                              </div>
                              <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-[#F5F2E9] leading-snug">
                                {hotel.name}
                              </h4>
                              <p className="text-xs font-semibold text-[#1D56F0] dark:text-[#C8AE5E] truncate">
                                {hotel.zone} · {hotel.distanceCenterLabel}
                              </p>
                            </div>
                            <div className="shrink-0 flex items-center gap-1.5">
                              <div className="text-right hidden sm:block">
                                <p className="text-xs font-bold text-[#041E42] dark:text-white">
                                  {hotel.scoreLabel}
                                </p>
                                <p className="text-[10px] text-[#4F5B69] dark:text-[#C8CFC4]">
                                  {hotel.reviewCount} comentarios
                                </p>
                              </div>
                              <span className="w-9 h-9 rounded-xl rounded-bl-sm bg-[#041E42] text-[#F6C700] font-mono-tabular text-sm font-black flex items-center justify-center">
                                {hotel.score.toFixed(1).replace('.', ',')}
                              </span>
                            </div>
                          </div>

                          {bestRoom && (
                            <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 p-2.5 text-xs space-y-1">
                              <p className="font-bold text-[#041E42] dark:text-[#F5F2E9]">
                                {bestRoom.name} · {bestRoom.sizeM2} m²
                              </p>
                              <p className="text-[11px] text-[#15803D] dark:text-[#4ADE80] font-semibold">
                                ✓ {bestRoom.breakfastIncluded ? 'Desayuno incluido' : 'Tarifa flexible'} ·{' '}
                                {bestRoom.noPrepayment ? 'Sin pago por adelantado' : 'Confirmación inmediata'}
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="flex items-end justify-between gap-3 pt-2 border-t border-[#E2D9C6] dark:border-white/10">
                          <div>
                            <p className="text-[10px] text-[#4F5B69] dark:text-[#C8CFC4]">
                              {hotelNights} {hotelNights === 1 ? 'noche' : 'noches'}, {hotelAdults} adultos
                            </p>
                            <div className="flex items-baseline gap-2">
                              {bestRoom && bestRoom.originalPricePen > bestRoom.pricePen && (
                                <span className="font-mono-tabular text-xs line-through text-rose-500">
                                  {formatPen(bestRoom.originalPricePen * hotelNights * hotelRoomsCount)}
                                </span>
                              )}
                              <span className="font-mono-tabular text-xl font-black text-[#041E42] dark:text-[#F6C700]">
                                {formatPen(totalStay)}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              playArcadeMenuConfirm();
                              setHotelGalleryIdx(0);
                              setSelectedHotel(hotel);
                            }}
                            className="min-h-[42px] px-4 rounded-xl bg-[#041E42] hover:bg-[#0A2D5C] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap sf-arcade-btn"
                          >
                            <span>Ver disponibilidad</span>
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* DETALLE COMPLETO DE PROPIEDAD ESTILO BOOKING (GALERÍA + PUNTUACIONES + ALREDEDORES + HABITACIONES) */}
          {activeTab === 'ALOJAMIENTO' && selectedHotel && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedHotel(null)}
                  className="min-h-[40px] px-4 rounded-xl glass-card-interactive text-xs font-bold text-[#041E42] dark:text-white inline-flex items-center gap-1.5 sf-arcade-btn"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Volver a alojamientos</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSkyMap('hotel', hotelRoomTypeFilter === 'all' ? 'all' : hotelRoomTypeFilter)}
                  className="min-h-[40px] px-4 rounded-xl bg-[#1D56F0] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <MapPin className="w-4 h-4" />
                  <span>Mostrar en el mapa</span>
                </button>
              </div>

              <div className="rounded-3xl chuspa-paper-card p-4 sm:p-6 space-y-5">
                {/* Galería 1 / N con ampliación en popup superpuesto */}
                <div className="relative h-64 sm:h-80 rounded-2xl overflow-hidden border border-[#E2D9C6] dark:border-[#C8AE5E]/30 group">
                  <img
                    src={selectedHotel.photos[hotelGalleryIdx % selectedHotel.photos.length]}
                    alt={selectedHotel.name}
                    onClick={() =>
                      openPhotoPopup(
                        selectedHotel.photos,
                        hotelGalleryIdx % selectedHotel.photos.length,
                        selectedHotel.name
                      )
                    }
                    className="w-full h-full object-cover cursor-zoom-in"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      openPhotoPopup(
                        selectedHotel.photos,
                        hotelGalleryIdx % selectedHotel.photos.length,
                        selectedHotel.name
                      )
                    }
                    className="absolute bottom-3 right-3 px-3 py-1.5 rounded-full bg-[#041E42]/88 hover:bg-[#041E42] text-white font-mono-tabular text-xs font-bold inline-flex items-center gap-1.5 shadow"
                  >
                    <Maximize2 className="w-3.5 h-3.5 text-[#F6C700]" />
                    <span>
                      {(hotelGalleryIdx % selectedHotel.photos.length) + 1} / {selectedHotel.photos.length} · Ampliar
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setHotelGalleryIdx((i) =>
                        i === 0 ? selectedHotel.photos.length - 1 : i - 1
                      )
                    }
                    aria-label="Foto anterior"
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHotelGalleryIdx((i) => (i + 1) % selectedHotel.photos.length)}
                    aria-label="Siguiente foto"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>

                {/* Encabezado + Puntuaciones */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42] dark:text-[#F6C700]">
                          {selectedHotel.name}
                        </h3>
                        <p className="text-xs font-semibold text-[#4F5B69] dark:text-[#C8CFC4] mt-0.5">
                          {selectedHotel.address} · {selectedHotel.distanceCenterLabel}
                        </p>
                      </div>
                      <span className="px-3 py-2 rounded-xl rounded-bl-sm bg-[#041E42] text-[#F6C700] font-mono-tabular text-lg font-black shrink-0">
                        {selectedHotel.score.toFixed(1).replace('.', ',')}
                      </span>
                    </div>
                    <p className="text-sm text-[#334155] dark:text-[#E2E8F0] leading-relaxed">
                      {selectedHotel.description}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selectedHotel.amenities.map((am) => (
                        <span
                          key={am}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80]"
                        >
                          ✓ {am}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Subpuntuaciones + Alrededores del alojamiento */}
                  <div className="lg:col-span-5 space-y-4">
                    <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 p-4 space-y-2.5">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E]">
                        Valoración por categorías · {selectedHotel.reviewCount} reseñas
                      </p>
                      {[
                        { k: 'Ubicación', v: selectedHotel.subScores.ubicacion },
                        { k: 'Limpieza', v: selectedHotel.subScores.limpieza },
                        { k: 'Comodidad', v: selectedHotel.subScores.comodidad },
                        { k: 'Personal', v: selectedHotel.subScores.personal },
                        { k: 'Relación calidad-precio', v: selectedHotel.subScores.calidadPrecio },
                      ].map((bar) => (
                        <div key={bar.k} className="space-y-1">
                          <div className="flex justify-between text-xs font-semibold">
                            <span>{bar.k}</span>
                            <span className="font-mono-tabular font-bold">{bar.v.toFixed(1)}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#E2D9C6] dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#041E42] dark:bg-[#F6C700]"
                              style={{ width: `${bar.v * 10}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 p-4 space-y-2">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E]">
                        Alrededores del alojamiento
                      </p>
                      {selectedHotel.nearbyLandmarks.map((lm) => (
                        <div key={lm.name} className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#041E42] dark:text-[#F5F2E9]">{lm.name}</span>
                          <span className="font-mono-tabular text-[#4F5B69] dark:text-[#C8CFC4]">
                            {lm.distance} · {lm.mode}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Lista de Habitaciones estilo Booking */}
                <div className="space-y-3 pt-2 border-t border-[#E2D9C6] dark:border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F6C700]">
                      Elige tu habitación ({hotelNights} {hotelNights === 1 ? 'noche' : 'noches'})
                    </h4>
                    <span className="text-xs font-semibold text-[#15803D] dark:text-[#4ADE80]">
                      ✓ Reserva ahora y paga al llegar disponible
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {selectedHotel.rooms.map((room: BookingHotelRoomOption) => {
                      const stayTotal = room.pricePen * hotelNights * hotelRoomsCount;
                      return (
                        <div
                          key={room.id}
                          className="rounded-2xl border-2 border-[#E2D9C6] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#141E16] p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="flex gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                openPhotoPopup(
                                  [room.photo, ...selectedHotel.photos.filter((p) => p !== room.photo)],
                                  0,
                                  `${selectedHotel.name} · ${room.name}`
                                )
                              }
                              aria-label={`Ampliar fotos de ${room.name}`}
                              className="relative w-24 h-24 rounded-xl overflow-hidden shrink-0 border border-[#D5CBB8] group"
                            >
                              <img
                                src={room.photo}
                                alt={room.name}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] font-bold">
                                <Maximize2 className="w-2.5 h-2.5" />
                              </span>
                            </button>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-extrabold text-[#041E42] dark:text-white leading-snug">
                                  {room.name}
                                </p>
                                {room.unitsLeft <= 2 && (
                                  <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-extrabold shrink-0">
                                    ¡Nos quedan {room.unitsLeft}!
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                                {room.sizeM2} m² · {room.bedLabel} · Hasta {room.guests} huéspedes
                              </p>
                              <div className="flex flex-wrap gap-1 pt-1">
                                {room.breakfastIncluded && (
                                  <span className="text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80]">
                                    ✓ Desayuno incluido
                                  </span>
                                )}
                                {room.freeCancellation && (
                                  <span className="text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80]">
                                    · Cancelación gratis
                                  </span>
                                )}
                                {room.noPrepayment && (
                                  <span className="text-[11px] font-bold text-[#1D56F0] dark:text-[#93C5FD]">
                                    · Sin pago por adelantado
                                  </span>
                                )}
                                {room.noCardNeeded && (
                                  <span className="text-[11px] font-bold text-[#8C7330] dark:text-[#F6C700]">
                                    · No se necesita tarjeta
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-end justify-between gap-3 pt-2 border-t border-[#E2D9C6] dark:border-white/10">
                            <div>
                              <span className="text-[10px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4]">
                                Total estadía ({hotelRoomsCount} hab.)
                              </span>
                              <p className="font-mono-tabular text-xl font-black text-[#041E42] dark:text-[#F6C700]">
                                {formatPen(stayTotal)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                openCheckout({
                                  title: `${selectedHotel.name} · ${room.name}`,
                                  subtitle: `${hotelStartDay} dic – ${hotelEndDay} dic (${hotelNights} noches)`,
                                  rubro: 'HOTEL',
                                  fallbackNegocioId: selectedHotel.negocioId,
                                  amountPen: stayTotal,
                                  allowPayAtProperty: room.noPrepayment,
                                  metaNote: `Habitación ${room.roomType} · ${hotelAdults} adultos, ${hotelChildren} niños`,
                                  paxTitle: 'Huéspedes del Alojamiento',
                                  allowAddPax: true,
                                  paxLabels: [
                                    ...Array.from({ length: Math.max(1, hotelAdults) }, (_, i) =>
                                      i === 0 ? 'Huésped Titular' : `Adulto ${i + 1}`
                                    ),
                                    ...Array.from({ length: hotelChildren }, (_, i) => `Niño ${i + 1}`),
                                  ],
                                  summaryLines: [
                                    { label: 'Alojamiento', value: selectedHotel.name },
                                    { label: 'Habitación', value: `${room.name} (${room.sizeM2} m²)` },
                                    { label: 'Fechas', value: `${hotelStartDay} dic – ${hotelEndDay} dic (${hotelNights} noches)` },
                                    { label: 'Ocupación', value: `${hotelAdults} adultos · ${hotelChildren} niños` },
                                  ],
                                })
                              }
                              className="min-h-[42px] px-4 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-xs font-extrabold whitespace-nowrap sf-arcade-btn"
                            >
                              Reservar habitación
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Comentarios */}
                {selectedHotel.reviews.length > 0 && (
                  <div className="pt-2 space-y-2">
                    <h4 className="text-sm font-extrabold uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E]">
                      Comentarios de huéspedes reales
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {selectedHotel.reviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="rounded-2xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 p-3.5 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between font-bold">
                            <span>{rev.guestName} ({rev.country})</span>
                            <span className="px-2 py-0.5 rounded bg-[#041E42] text-[#F6C700] font-mono-tabular">
                              {rev.score.toFixed(1)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#8C7330] dark:text-[#C8AE5E]">{rev.stayType}</p>
                          <p className="text-[#334155] dark:text-[#E2E8F0]">{rev.comment}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 2: VUELOS (BUSCADOR + VUELOS POPULARES + CHECKOUT 4 PASOS)    */}
          {/* ================================================================= */}
          {activeTab === 'VUELOS' && !activeFlightCheckout && (
            <div className="space-y-6">
              <div className="rounded-3xl chuspa-paper-card border-2 border-[#F6C700] p-4 sm:p-5 space-y-4 shadow-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'ROUNDTRIP', label: 'Ida y vuelta' },
                        { id: 'ONEWAY', label: 'Solo ida' },
                        { id: 'MULTI', label: 'Múltiples destinos' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setFlightTripMode(m.id)}
                        className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold border ${
                          flightTripMode === m.id
                            ? 'bg-[#041E42] text-[#F6C700] border-[#041E42] dark:bg-[#A6904B] dark:text-white'
                            : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#D5CBB8] border-[#D5CBB8] dark:border-white/15'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={flightDirectOnly}
                      onChange={(e) => setFlightDirectOnly(e.target.checked)}
                      className="w-4 h-4 accent-[#041E42]"
                    />
                    <span>Solo vuelos directos</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  <div className="md:col-span-5 grid grid-cols-[1fr_auto_1fr] gap-1.5 items-center">
                    <div className="rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2">
                      <span className="block text-[10px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4]">
                        Origen
                      </span>
                      <select
                        value={flightOrigin}
                        onChange={(e) => setFlightOrigin(e.target.value)}
                        className="w-full bg-transparent text-xs sm:text-sm font-bold text-[#041E42] dark:text-white focus:outline-none"
                      >
                        {BOOKING_AIRPORTS.map((ap) => (
                          <option key={ap.code} value={ap.code}>
                            {ap.city} ({ap.code})
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      aria-label="Intercambiar origen y destino"
                      onClick={() => {
                        const prev = flightOrigin;
                        setFlightOrigin(flightDest);
                        setFlightDest(prev);
                      }}
                      className="w-9 h-9 rounded-full bg-[#041E42] text-[#F6C700] flex items-center justify-center shrink-0 sf-arcade-btn"
                    >
                      <ArrowLeftRight className="w-4 h-4" />
                    </button>
                    <div className="rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2">
                      <span className="block text-[10px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4]">
                        Destino
                      </span>
                      <select
                        value={flightDest}
                        onChange={(e) => setFlightDest(e.target.value)}
                        className="w-full bg-transparent text-xs sm:text-sm font-bold text-[#041E42] dark:text-white focus:outline-none"
                      >
                        {BOOKING_AIRPORTS.map((ap) => (
                          <option key={ap.code} value={ap.code}>
                            {ap.city} ({ap.code})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="md:col-span-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setBookingCalModal({
                          target: 'FLIGHT_DEPART',
                          title: 'Fecha de ida · Vuelo',
                          monthIdx: 0,
                        })
                      }
                      className="rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2 text-left hover:border-[#F6C700] transition-colors"
                    >
                      <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4]">
                        <Calendar className="w-3 h-3 text-[#8C7330] dark:text-[#F6C700]" />
                        Ida
                      </span>
                      <span className="block text-xs font-bold text-[#041E42] dark:text-white truncate mt-0.5">
                        {formatIsoToShortBookingDate(flightDepartDate)}
                      </span>
                    </button>
                    {flightTripMode !== 'ONEWAY' && (
                      <button
                        type="button"
                        onClick={() =>
                          setBookingCalModal({
                            target: 'FLIGHT_RETURN',
                            title: 'Fecha de retorno · Vuelo',
                            monthIdx: 0,
                          })
                        }
                        className="rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2 text-left hover:border-[#F6C700] transition-colors"
                      >
                        <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4]">
                          <Calendar className="w-3 h-3 text-[#8C7330] dark:text-[#F6C700]" />
                          Vuelta
                        </span>
                        <span className="block text-xs font-bold text-[#041E42] dark:text-white truncate mt-0.5">
                          {formatIsoToShortBookingDate(flightReturnDate)}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="md:col-span-3 grid grid-cols-2 gap-2">
                    <div className="rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2">
                      <span className="block text-[10px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4]">
                        Pasajeros
                      </span>
                      <select
                        value={flightPassengers}
                        onChange={(e) => setFlightPassengers(Number(e.target.value))}
                        className="w-full bg-transparent text-xs font-bold text-[#041E42] dark:text-white focus:outline-none"
                      >
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? 'adulto' : 'adultos'}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2">
                      <span className="block text-[10px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4]">
                        Cabina
                      </span>
                      <select
                        value={flightCabinFilter}
                        onChange={(e) => setFlightCabinFilter(e.target.value as any)}
                        className="w-full bg-transparent text-xs font-bold text-[#041E42] dark:text-white focus:outline-none"
                      >
                        <option value="all">Todas</option>
                        <option value="Turista">Turista</option>
                        <option value="Turista Premium">Premium</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Pestañas de ordenamiento de vuelos estilo Booking */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="grid grid-cols-3 gap-2 w-full sm:w-auto">
                  {(
                    [
                      { id: 'BEST', label: 'Lo mejor' },
                      { id: 'CHEAPEST', label: 'Lo más barato' },
                      { id: 'DIRECT_CHEAPEST', label: 'Directo más barato' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setFlightSortTab(st.id)}
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-extrabold border transition-all whitespace-nowrap ${
                        flightSortTab === st.id
                          ? 'bg-[#041E42] text-[#F6C700] border-[#041E42] dark:bg-[#A6904B] dark:text-white'
                          : 'bg-white dark:bg-[#141E16] text-[#4F5B69] dark:text-[#C8CFC4] border-[#D5CBB8] dark:border-white/15'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                  {filteredFlights.length} vuelos encontrados · Precios por pasajero en PEN
                </span>
              </div>

              {/* Lista de resultados de vuelos */}
              <div className="space-y-3">
                {filteredFlights.map((fl) => {
                  const unitPrice =
                    flightTripMode === 'ONEWAY' ? fl.pricePen : fl.roundTripPricePen;
                  const totalPrice = unitPrice * flightPassengers;
                  return (
                    <div
                      key={fl.id}
                      className="rounded-3xl chuspa-paper-card p-4 sm:p-5 border border-[#E2D9C6] dark:border-[#C8AE5E]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-lg bg-[#041E42] text-[#F6C700] font-mono-tabular text-[11px] font-black">
                            {fl.airlineCode}
                          </span>
                          <span className="text-sm font-extrabold text-[#041E42] dark:text-white">
                            {fl.airline}
                          </span>
                          {fl.tag && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-[#15803D] dark:text-[#4ADE80] text-[10px] font-extrabold">
                              {fl.tag}
                            </span>
                          )}
                          <span className="text-[11px] font-semibold text-[#4F5B69] dark:text-[#C8CFC4]">
                            · {fl.cabinClass}
                          </span>
                        </div>

                        <div className="flex items-center gap-4">
                          <div>
                            <p className="font-mono-tabular text-lg font-black text-[#041E42] dark:text-white">
                              {fl.departTime}
                            </p>
                            <p className="text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                              {fl.origin}
                            </p>
                          </div>
                          <div className="flex-1 flex flex-col items-center">
                            <span className="text-[10px] font-semibold text-[#4F5B69] dark:text-[#C8CFC4]">
                              {fl.durationLabel} · {fl.stopLabel}
                            </span>
                            <div className="w-full h-[2px] bg-[#D5CBB8] dark:bg-[#C8AE5E]/35 relative my-1">
                              <Plane className="w-3.5 h-3.5 text-[#041E42] dark:text-[#F6C700] absolute left-1/2 -translate-x-1/2 -top-1.5 bg-[#FAF7F0] dark:bg-[#141E16] px-0.5" />
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="font-mono-tabular text-lg font-black text-[#041E42] dark:text-white">
                              {fl.arriveTime}
                            </p>
                            <p className="text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                              {fl.destination}
                            </p>
                          </div>
                        </div>

                        <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4] flex items-center gap-1.5">
                          <Luggage className="w-3.5 h-3.5 text-[#8C7330] shrink-0" />
                          <span>Incluye: {fl.baggageIncluded} · Opción mejora a billete flexible</span>
                        </p>
                      </div>

                      <div className="sm:border-l border-[#E2D9C6] dark:border-white/10 sm:pl-5 flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                        <div className="text-left sm:text-right">
                          <span className="text-[10px] text-[#4F5B69] dark:text-[#C8CFC4] block">
                            {flightTripMode === 'ONEWAY' ? 'Solo ida' : 'Ida y vuelta'} · {flightPassengers} pax
                          </span>
                          <span className="font-mono-tabular text-2xl font-black text-[#041E42] dark:text-[#F6C700]">
                            {formatPen(totalPrice)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            playArcadeMenuConfirm();
                            setActiveFlightCheckout({
                              flight: fl,
                              step: 1,
                              addCheckedBag: false,
                              selectedSeats: [],
                              addXCover: false,
                              addFlexibleTicket: false,
                            });
                          }}
                          className="min-h-[42px] px-4 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-xs font-extrabold whitespace-nowrap sf-arcade-btn"
                        >
                          Elegir vuelo
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Vuelos Populares (Nacional / Internacional) + Explora cualquier lugar */}
              <div className="rounded-3xl chuspa-paper-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F6C700]">
                      Vuelos populares desde y hacia Cusco
                    </h3>
                    <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                      Toca una ruta popular para cargar automáticamente las tarifas disponibles
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl border border-[#D5CBB8] dark:border-white/15 overflow-hidden">
                    {(['NACIONAL', 'INTERNACIONAL'] as const).map((reg) => (
                      <button
                        key={reg}
                        type="button"
                        onClick={() => setFlightPopRegion(reg)}
                        className={`px-3 py-1.5 text-xs font-bold ${
                          flightPopRegion === reg
                            ? 'bg-[#041E42] text-[#F6C700]'
                            : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#C8CFC4]'
                        }`}
                      >
                        {reg === 'NACIONAL' ? 'Nacional' : 'Internacional'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(flightPopRegion === 'NACIONAL'
                    ? POPULAR_FLIGHTS_LIST.nacional
                    : POPULAR_FLIGHTS_LIST.internacional
                  ).map((item) => (
                    <button
                      key={item.route}
                      type="button"
                      onClick={() => {
                        setFlightOrigin(item.from);
                        setFlightDest(item.to);
                        setFlightDirectOnly(item.from !== 'SCL' && item.from !== 'MAD');
                      }}
                      className="rounded-2xl overflow-hidden border border-[#E2D9C6] dark:border-white/10 bg-[#FAF7F0] dark:bg-[#141E16] text-left hover:border-[#F6C700] transition-colors"
                    >
                      <img src={item.photo} alt={item.route} className="h-24 w-full object-cover" />
                      <div className="p-3">
                        <p className="text-sm font-extrabold text-[#041E42] dark:text-white">{item.route}</p>
                        <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4]">{item.dates}</p>
                        <p className="font-mono-tabular text-sm font-black text-[#15803D] dark:text-[#4ADE80] mt-1">
                          Desde {formatPen(item.pricePen)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* FLUJO DE CHECKOUT DE VUELOS EN 4 PASOS (PASOS 1-4 BOOKING) */}
          {activeTab === 'VUELOS' && activeFlightCheckout && (() => {
            const fl = activeFlightCheckout.flight;
            const baseUnit = flightTripMode === 'ONEWAY' ? fl.pricePen : fl.roundTripPricePen;
            const bagTotal = activeFlightCheckout.addCheckedBag ? fl.checkedBagPen * flightPassengers : 0;
            const flexTotal = activeFlightCheckout.addFlexibleTicket ? fl.flexibleUpgradePen * flightPassengers : 0;
            const xcoverTotal = activeFlightCheckout.addXCover ? 42 * flightPassengers : 0;
            const seatTotal = activeFlightCheckout.selectedSeats.length * 25;
            const grandTotal = baseUnit * flightPassengers + bagTotal + flexTotal + xcoverTotal + seatTotal;

            return (
              <div className="rounded-3xl chuspa-paper-card p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2D9C6] dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setActiveFlightCheckout(null)}
                    className="min-h-[38px] px-3 rounded-xl border border-[#D5CBB8] dark:border-white/15 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Cambiar vuelo</span>
                  </button>
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
                    {[
                      { s: 1, label: '1. ¿Quién vuela?' },
                      { s: 2, label: '2. Asientos' },
                      { s: 3, label: '3. Protección' },
                      { s: 4, label: '4. Resumen' },
                    ].map((st) => (
                      <button
                        key={st.s}
                        type="button"
                        onClick={() =>
                          setActiveFlightCheckout((prev) =>
                            prev ? { ...prev, step: st.s as 1 | 2 | 3 | 4 } : null
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg ${
                          activeFlightCheckout.step === st.s
                            ? 'bg-[#041E42] text-[#F6C700]'
                            : 'bg-[#FAF7F0] dark:bg-[#141E16] text-[#4F5B69] dark:text-[#C8CFC4]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {activeFlightCheckout.step === 1 && (
                  <div className="space-y-4">
                    <h3 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F6C700]">
                      Paso 1 · Datos del pasajero y equipaje ({fl.origin} → {fl.destination})
                    </h3>
                    <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 p-4 space-y-2 text-xs">
                      <p className="font-bold text-[#041E42] dark:text-white">
                        Titular: {clienteNombre || customerDoc?.nombre || 'Viajero Cusco'} ({docTipo} {docNumero || customerDoc?.numero || 'por validar'})
                      </p>
                      <p className="text-[#15803D] dark:text-[#4ADE80] font-semibold">
                        ✓ Equipaje incluido gratis: {fl.baggageIncluded}
                      </p>
                    </div>
                    <label className="flex items-center justify-between gap-3 rounded-2xl border border-[#D5CBB8] dark:border-white/15 p-4 cursor-pointer">
                      <div>
                        <p className="text-sm font-bold text-[#041E42] dark:text-white">
                          Añadir maleta facturada en bodega (23 kg)
                        </p>
                        <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                          Para equipaje grande o equipo de montaña
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono-tabular text-sm font-black text-[#041E42] dark:text-[#F6C700]">
                          {fl.checkedBagPen === 0 ? 'Incluido' : `+${formatPen(fl.checkedBagPen * flightPassengers)}`}
                        </span>
                        <input
                          type="checkbox"
                          checked={activeFlightCheckout.addCheckedBag}
                          onChange={(e) =>
                            setActiveFlightCheckout((p) =>
                              p ? { ...p, addCheckedBag: e.target.checked } : null
                            )
                          }
                          className="w-5 h-5 accent-[#041E42]"
                        />
                      </div>
                    </label>
                  </div>
                )}

                {activeFlightCheckout.step === 2 && (
                  <div className="space-y-4">
                    <h3 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F6C700]">
                      Paso 2 · Selección de asientos en cabina ({fl.airline})
                    </h3>
                    <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                      Elige hasta {flightPassengers} asiento(s) (S/ 25 por selección anticipada). Ocupados en gris.
                    </p>
                    <div className="max-w-md mx-auto rounded-3xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#D5CBB8] dark:border-white/15 p-4 space-y-2">
                      <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold text-[#8C7330]">
                        <span>A</span><span>B</span><span>C</span><span></span><span>D</span><span>E</span><span>F</span>
                      </div>
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((row) => (
                        <div key={row} className="grid grid-cols-7 gap-1.5 items-center">
                          {['A', 'B', 'C', 'AISLE', 'D', 'E', 'F'].map((col) => {
                            if (col === 'AISLE') {
                              return (
                                <span key={`aisle-${row}`} className="text-center font-mono-tabular text-[10px] text-[#7B8694]">
                                  {row}
                                </span>
                              );
                            }
                            const code = `${row}${col}`;
                            const isOcc = fl.seatMapOccupied.includes(code);
                            const isSel = activeFlightCheckout.selectedSeats.includes(code);
                            return (
                              <button
                                key={code}
                                type="button"
                                disabled={isOcc}
                                onClick={() =>
                                  setActiveFlightCheckout((prev) => {
                                    if (!prev) return null;
                                    const exists = prev.selectedSeats.includes(code);
                                    const nextSeats = exists
                                      ? prev.selectedSeats.filter((s) => s !== code)
                                      : [...prev.selectedSeats.slice(-(flightPassengers - 1)), code];
                                    return { ...prev, selectedSeats: nextSeats };
                                  })
                                }
                                className={`h-9 rounded-lg text-[11px] font-mono-tabular font-bold border transition-all ${
                                  isOcc
                                    ? 'bg-slate-200 dark:bg-white/10 text-slate-400 cursor-not-allowed line-through'
                                    : isSel
                                    ? 'bg-[#F6C700] border-[#D9B000] text-[#041E42] scale-105'
                                    : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-400/60 text-[#15803D] dark:text-[#4ADE80]'
                                }`}
                              >
                                {code}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeFlightCheckout.step === 3 && (
                  <div className="space-y-3">
                    <h3 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F6C700]">
                      Paso 3 · Asistencia en viaje XCover &amp; Billete Flexible
                    </h3>
                    <label className="flex items-center justify-between gap-3 rounded-2xl border border-[#D5CBB8] dark:border-white/15 p-4 cursor-pointer">
                      <div>
                        <p className="text-sm font-bold text-[#041E42] dark:text-white">
                          Billete flexible (cambia fecha o vuelo sin penalidad)
                        </p>
                        <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                          Ideal si ajustas tus conexiones en Cusco / Machu Picchu
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono-tabular text-sm font-black">
                          +{formatPen(fl.flexibleUpgradePen * flightPassengers)}
                        </span>
                        <input
                          type="checkbox"
                          checked={activeFlightCheckout.addFlexibleTicket}
                          onChange={(e) =>
                            setActiveFlightCheckout((p) =>
                              p ? { ...p, addFlexibleTicket: e.target.checked } : null
                            )
                          }
                          className="w-5 h-5 accent-[#041E42]"
                        />
                      </div>
                    </label>
                    <label className="flex items-center justify-between gap-3 rounded-2xl border border-[#D5CBB8] dark:border-white/15 p-4 cursor-pointer">
                      <div>
                        <p className="text-sm font-bold text-[#041E42] dark:text-white">
                          Asistencia médica &amp; protección de equipaje XCover
                        </p>
                        <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                          Cobertura por demoras, pérdida de maleta y atención médica
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono-tabular text-sm font-black">
                          +{formatPen(42 * flightPassengers)}
                        </span>
                        <input
                          type="checkbox"
                          checked={activeFlightCheckout.addXCover}
                          onChange={(e) =>
                            setActiveFlightCheckout((p) =>
                              p ? { ...p, addXCover: e.target.checked } : null
                            )
                          }
                          className="w-5 h-5 accent-[#041E42]"
                        />
                      </div>
                    </label>
                  </div>
                )}

                {activeFlightCheckout.step === 4 && (
                  <div className="space-y-3">
                    <h3 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F6C700]">
                      Paso 4 · Resumen del vuelo
                    </h3>
                    <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 p-4 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span>Vuelo {fl.airline} ({fl.origin} → {fl.destination}) × {flightPassengers}</span>
                        <span className="font-mono-tabular font-bold">{formatPen(baseUnit * flightPassengers)}</span>
                      </div>
                      {bagTotal > 0 && (
                        <div className="flex justify-between">
                          <span>Maleta bodega 23 kg</span>
                          <span className="font-mono-tabular font-bold">{formatPen(bagTotal)}</span>
                        </div>
                      )}
                      {seatTotal > 0 && (
                        <div className="flex justify-between">
                          <span>Asientos elegidos ({activeFlightCheckout.selectedSeats.join(', ')})</span>
                          <span className="font-mono-tabular font-bold">{formatPen(seatTotal)}</span>
                        </div>
                      )}
                      {flexTotal > 0 && (
                        <div className="flex justify-between">
                          <span>Billete flexible</span>
                          <span className="font-mono-tabular font-bold">{formatPen(flexTotal)}</span>
                        </div>
                      )}
                      {xcoverTotal > 0 && (
                        <div className="flex justify-between">
                          <span>Asistencia XCover</span>
                          <span className="font-mono-tabular font-bold">{formatPen(xcoverTotal)}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-2 border-t border-[#D5CBB8] dark:border-white/15 text-base font-black text-[#041E42] dark:text-[#F6C700]">
                        <span>Total a pagar</span>
                        <span className="font-mono-tabular">{formatPen(grandTotal)}</span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-2">
                  <span className="font-mono-tabular text-lg font-black text-[#041E42] dark:text-[#F6C700]">
                    Total: {formatPen(grandTotal)}
                  </span>
                  {activeFlightCheckout.step < 4 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveFlightCheckout((p) =>
                          p ? { ...p, step: (p.step + 1) as 1 | 2 | 3 | 4 } : null
                        )
                      }
                      className="min-h-[44px] px-6 rounded-xl bg-[#041E42] text-[#F6C700] text-xs font-extrabold sf-arcade-btn"
                    >
                      Siguiente paso →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        openCheckout({
                          title: `Vuelo ${fl.airline} (${fl.origin} → ${fl.destination})`,
                          subtitle: `${flightDepartDate} · ${fl.departTime} - ${fl.arriveTime}`,
                          rubro: 'TURISMO',
                          fallbackNegocioId: 2,
                          amountPen: grandTotal,
                          metaNote: `Asientos: ${activeFlightCheckout.selectedSeats.join(', ') || 'Estándar'} · ${
                            activeFlightCheckout.addFlexibleTicket ? 'Billete flexible' : 'Tarifa estándar'
                          }`,
                          paxTitle: 'Pasajeros del Vuelo (Check-in DNI / Pasaporte)',
                          paxLabels: Array.from(
                            { length: Math.max(1, flightPassengers) },
                            (_, i) =>
                              activeFlightCheckout.selectedSeats[i]
                                ? `Asiento ${activeFlightCheckout.selectedSeats[i]}`
                                : i === 0
                                ? 'Titular Vuelo'
                                : `Pasajero ${i + 1}`
                          ),
                          summaryLines: [
                            { label: 'Aerolínea', value: fl.airline },
                            { label: 'Ruta', value: `${fl.origin} → ${fl.destination} (${flightTripMode === 'ONEWAY' ? 'Solo ida' : 'Ida y vuelta'})` },
                            { label: 'Pasajeros', value: `${flightPassengers} adulto(s)` },
                            { label: 'Asientos', value: activeFlightCheckout.selectedSeats.join(', ') || 'Asignación automática' },
                          ],
                        })
                      }
                      className="min-h-[44px] px-6 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-xs font-extrabold sf-arcade-btn"
                    >
                      Confirmar y pagar vuelo
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ================================================================= */}
          {/* TAB 3: ALQUILER DE COCHES (RENT A CAR CUSCO & PERÚ)               */}
          {/* ================================================================= */}
          {activeTab === 'COCHES' && (
            <div className="space-y-6">
              <div className="rounded-3xl chuspa-paper-card border-2 border-[#F6C700] p-4 sm:p-5 space-y-3 shadow-md">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  <div className="md:col-span-5 rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3.5 py-2">
                    <span className="block text-[10px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4]">
                      Lugar de recogida
                    </span>
                    <select
                      value={carPickupLoc}
                      onChange={(e) => setCarPickupLoc(e.target.value)}
                      className="w-full bg-transparent text-xs sm:text-sm font-bold text-[#041E42] dark:text-white focus:outline-none"
                    >
                      <option value="Aeropuerto Cuzco (CUZ)">Aeropuerto Velasco Astete (CUZ)</option>
                      <option value="Centro Histórico Cusco">Centro Histórico Cusco · Av. El Sol</option>
                      <option value="Estación Ollantaytambo">Estación Ollantaytambo · Valle Sagrado</option>
                      <option value="Aeropuerto Jorge Chávez (LIM)">Lima · Aeropuerto Jorge Chávez</option>
                    </select>
                  </div>

                  <div className="md:col-span-3 rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2">
                    <span className="block text-[10px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4]">
                      Recogida ({carPickupTime})
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setBookingCalModal({
                            target: 'CAR_PICKUP',
                            title: 'Fecha de recogida · Rent a Car',
                            monthIdx: 0,
                          })
                        }
                        className="flex-1 text-left text-xs font-bold text-[#041E42] dark:text-white inline-flex items-center gap-1 hover:text-[#1D56F0] dark:hover:text-[#F6C700]"
                      >
                        <Calendar className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#F6C700] shrink-0" />
                        <span className="truncate">{formatIsoToShortBookingDate(carPickupDate)}</span>
                      </button>
                      <input
                        type="time"
                        value={carPickupTime}
                        onChange={(e) => setCarPickupTime(e.target.value)}
                        className="w-20 bg-transparent text-xs font-bold focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="md:col-span-4 rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2">
                    <span className="block text-[10px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4]">
                      Devolución ({carRentalDays} días)
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setBookingCalModal({
                            target: 'CAR_RETURN',
                            title: 'Fecha de devolución · Rent a Car',
                            monthIdx: 0,
                          })
                        }
                        className="flex-1 text-left text-xs font-bold text-[#041E42] dark:text-white inline-flex items-center gap-1 hover:text-[#1D56F0] dark:hover:text-[#F6C700]"
                      >
                        <Calendar className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#F6C700] shrink-0" />
                        <span className="truncate">{formatIsoToShortBookingDate(carReturnDate)}</span>
                      </button>
                      <input
                        type="time"
                        value={carReturnTime}
                        onChange={(e) => setCarReturnTime(e.target.value)}
                        className="w-20 bg-transparent text-xs font-bold focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {carReturnDifferent && (
                  <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#141E16] px-3.5 py-2 border border-[#D5CBB8] dark:border-white/15">
                    <span className="text-[10px] font-bold uppercase text-[#8C7330] block">
                      Oficina de devolución
                    </span>
                    <input
                      type="text"
                      value={carReturnLoc}
                      onChange={(e) => setCarReturnLoc(e.target.value)}
                      className="w-full bg-transparent text-xs font-bold focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={carReturnDifferent}
                        onChange={(e) => setCarReturnDifferent(e.target.checked)}
                        className="w-4 h-4 accent-[#041E42]"
                      />
                      <span>Devolver el coche en otra oficina</span>
                    </label>
                    <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={carDriver3065}
                        onChange={(e) => setCarDriver3065(e.target.checked)}
                        className="w-4 h-4 accent-[#041E42]"
                      />
                      <span>Conductor entre 30 y 65 años</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(['Todos', 'Económico', 'SUV 4x4', 'Van 9 pax'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCarCategoryFilter(cat)}
                        className={`px-3 py-1.5 rounded-xl font-bold border ${
                          carCategoryFilter === cat
                            ? 'bg-[#041E42] text-[#F6C700] border-[#041E42]'
                            : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#C8CFC4] border-[#D5CBB8] dark:border-white/15'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Proveedores Asociados + Referencias por ciudad */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase text-[#8C7330] dark:text-[#C8AE5E]">
                  Operadores conectados:
                </span>
                {CAR_RENTAL_SUPPLIERS.map((s) => (
                  <span
                    key={s}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 text-xs font-extrabold text-[#041E42] dark:text-[#F5F2E9]"
                  >
                    {s}
                  </span>
                ))}
              </div>

              {/* Flota de Vehículos */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredCars.map((car) => {
                  const totalPen = car.pricePerDayPen * carRentalDays;
                  return (
                    <div
                      key={car.id}
                      className="rounded-3xl chuspa-paper-card p-4 flex flex-col justify-between gap-3 border border-[#E2D9C6] dark:border-[#C8AE5E]/25"
                    >
                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            openPhotoPopup(
                              [
                                car.photo,
                                ...BOOKING_CAR_RENTALS.map((c) => c.photo).filter(
                                  (p) => p !== car.photo
                                ),
                              ],
                              0,
                              `${car.model} · ${car.supplier}`
                            )
                          }
                          aria-label={`Ampliar foto de ${car.model}`}
                          className="relative w-28 h-24 rounded-2xl overflow-hidden shrink-0 border border-[#D5CBB8] group"
                        >
                          <img
                            src={car.photo}
                            alt={car.model}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] font-bold">
                            <Maximize2 className="w-2.5 h-2.5" />
                          </span>
                        </button>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-[10px] font-extrabold uppercase text-[#8C7330] dark:text-[#C8AE5E]">
                                {car.category} · {car.supplier}
                              </span>
                              <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-white leading-snug">
                                {car.model}
                              </h4>
                            </div>
                            <span className="px-2 py-1 rounded-lg bg-[#041E42] text-[#F6C700] font-mono-tabular text-xs font-black">
                              {car.score.toFixed(1)}
                            </span>
                          </div>
                          <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                            {car.seats} plazas · {car.bags} maletas · {car.transmission}
                          </p>
                          <p className="text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80]">
                            ✓ {car.mileage} · {car.fuelPolicy}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {car.specs.map((sp) => (
                          <span
                            key={sp}
                            className="px-2 py-0.5 rounded-md bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 text-[10px] font-semibold"
                          >
                            {sp}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-end justify-between gap-2 pt-2 border-t border-[#E2D9C6] dark:border-white/10">
                        <div>
                          <span className="text-[10px] text-[#4F5B69] dark:text-[#C8CFC4] block">
                            Precio por {carRentalDays} días ({formatPen(car.pricePerDayPen)}/día)
                          </span>
                          <span className="font-mono-tabular text-xl font-black text-[#041E42] dark:text-[#F6C700]">
                            {formatPen(totalPen)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            openCheckout({
                              title: `Alquiler ${car.model} (${car.supplier})`,
                              subtitle: `${carRentalDays} días · ${carPickupLoc}`,
                              rubro: 'TRANSPORTE',
                              fallbackNegocioId: 3,
                              amountPen: totalPen,
                              metaNote: `Recogida: ${carPickupDate} ${carPickupTime} · Devolución: ${carReturnDate} ${carReturnTime}`,
                              paxTitle: 'Conductor Titular y Conductores / Ocupantes',
                              allowAddPax: true,
                              paxLabels: ['Conductor Titular'],
                              summaryLines: [
                                { label: 'Vehículo', value: `${car.model} (${car.supplier})` },
                                { label: 'Recogida', value: `${carPickupLoc} · ${carPickupDate} ${carPickupTime}` },
                                {
                                  label: 'Devolución',
                                  value: `${carReturnDifferent ? carReturnLoc : carPickupLoc} · ${carReturnDate}`,
                                },
                              ],
                            })
                          }
                          className="min-h-[42px] px-4 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-xs font-extrabold whitespace-nowrap sf-arcade-btn"
                        >
                          Reservar coche
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Benchmarks Perú + FAQs */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-6 rounded-3xl chuspa-paper-card p-5 space-y-3">
                  <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-[#F6C700]">
                    Precios promedio en destinos populares de Perú
                  </h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    {PERU_CAR_CITY_BENCHMARKS.map((b) => (
                      <div
                        key={b.city}
                        className="rounded-xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 p-3"
                      >
                        <p className="text-sm font-extrabold text-[#041E42] dark:text-white">{b.city}</p>
                        <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4] truncate">{b.pickups}</p>
                        <p className="font-mono-tabular text-sm font-black text-[#15803D] dark:text-[#4ADE80] mt-1">
                          {formatPen(b.avgPerDayPen)} / día
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-6 rounded-3xl chuspa-paper-card p-5 space-y-2.5">
                  <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-[#F6C700]">
                    Preguntas frecuentes de alquiler
                  </h4>
                  {CAR_RENTAL_FAQS.map((faq, idx) => (
                    <div
                      key={faq.q}
                      className="rounded-xl border border-[#E2D9C6] dark:border-white/10 bg-[#FAF7F0] dark:bg-[#141E16] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenCarFaqIdx(openCarFaqIdx === idx ? null : idx)}
                        className="w-full px-3.5 py-2.5 text-left text-xs font-bold flex items-center justify-between gap-2"
                      >
                        <span>{faq.q}</span>
                        {openCarFaqIdx === idx ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                      </button>
                      {openCarFaqIdx === idx && (
                        <p className="px-3.5 pb-3 text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                          {faq.a}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 4: ATRACCIONES & ARMA TU PAQUETE (NATIVO LA CHUSPA)           */}
          {/* ================================================================= */}
          {activeTab === 'ATRACCIONES' && (
            <div className="space-y-5">
              {/* Sub-switcher: Explorar Atracciones vs Armar Paquete a Medida */}
              <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-[#C8AE5E]/25 p-2 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAttrMode('ATTRACTIONS');
                      setSelectedAttraction(null);
                    }}
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 sf-arcade-btn ${
                      attrMode === 'ATTRACTIONS'
                        ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-white'
                        : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#C8CFC4] border border-[#D5CBB8] dark:border-white/15'
                    }`}
                  >
                    <Ticket className="w-4 h-4" />
                    <span>Catálogo de Tours &amp; Atracciones</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playArcadeMenuConfirm();
                      setAttrMode('CUSTOM_PACKAGE');
                      setSelectedAttraction(null);
                      if (!lockedAgencyKey) {
                        setPkgShuffleSeed(Date.now() + Math.floor(Math.random() * 5000));
                      }
                    }}
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 sf-arcade-btn transition-all ${
                      attrMode === 'CUSTOM_PACKAGE'
                        ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-white shadow-md'
                        : 'bg-gradient-to-r from-[#F6C700] via-[#FFD84D] to-[#E5B800] text-[#041E42] border border-[#C8AE5E] shadow-[0_0_20px_rgba(246,199,0,0.45)] animate-pulse'
                    }`}
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Armar mi propio paquete (Ruleta Ciega)</span>
                  </button>
                </div>
                <span className="text-[11px] font-bold text-[#8C7330] dark:text-[#C8AE5E] px-2">
                  Catálogo propio La Chuspa Cusco
                </span>
              </div>

              {/* MODO 4A: CATÁLOGO DE ATRACCIONES Y DETALLE */}
              {attrMode === 'ATTRACTIONS' && !selectedAttraction && (
                <div className="space-y-5">
                  <div className="rounded-3xl chuspa-paper-card border-2 border-[#F6C700] p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="flex-1 rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3.5 py-2.5 flex items-center gap-2">
                        <Search className="w-4 h-4 text-[#8C7330] dark:text-[#F6C700] shrink-0" />
                        <input
                          type="text"
                          value={attrSearchQuery}
                          onChange={(e) => setAttrSearchQuery(e.target.value)}
                          placeholder="¿Adónde vas? Ej: Machu Picchu, Montaña Arcoiris, Paquete 4 Días..."
                          className="w-full bg-transparent text-sm font-semibold text-[#041E42] dark:text-white placeholder:text-[#7B8694] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playArcadeMenuConfirm();
                          setAttrMode('CUSTOM_PACKAGE');
                          setSelectedAttraction(null);
                          if (!lockedAgencyKey) {
                            setPkgShuffleSeed(Date.now() + Math.floor(Math.random() * 5000));
                          }
                        }}
                        className="min-h-[46px] px-5 rounded-2xl bg-gradient-to-r from-[#041E42] to-[#0D2E5E] text-[#F6C700] border-2 border-[#F6C700] text-xs font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-[0_0_22px_rgba(246,199,0,0.32)] sf-arcade-btn"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>{t.bookingCustomPackageCta}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'Todos',
                        'Machu Picchu',
                        'Paquetes por Días',
                        'Montaña & Naturaleza',
                        'Valle Sagrado',
                        'Ciudad & Cultura',
                      ].map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setAttrCategoryFilter(cat)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                            attrCategoryFilter === cat
                              ? 'bg-[#041E42] text-[#F6C700] border-[#041E42]'
                              : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#C8CFC4] border-[#D5CBB8] dark:border-white/15'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Destinos cercanos */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    {BOOKING_ATTRACTIONS_NEARBY.map((nb) => (
                      <button
                        key={nb.city}
                        type="button"
                        onClick={() => setAttrSearchQuery(nb.city === 'Cuzco' ? '' : nb.city)}
                        className="rounded-2xl overflow-hidden border border-[#E2D9C6] dark:border-white/10 bg-white dark:bg-[#141E16] text-left flex items-center gap-3 p-2 hover:border-[#F6C700] transition-colors"
                      >
                        <img src={nb.photo} alt={nb.city} className="w-14 h-14 rounded-xl object-cover shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-[#041E42] dark:text-white truncate">{nb.city}</p>
                          <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4] truncate">{nb.countLabel}</p>
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Cards de Atracciones */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredAttractions.map((att) => (
                      <article
                        key={att.id}
                        className="rounded-3xl chuspa-paper-card overflow-hidden flex flex-col border border-[#E2D9C6] dark:border-[#C8AE5E]/25 hover:border-[#F6C700] transition-all"
                      >
                        <button
                          type="button"
                          onClick={() => openPhotoPopup(att.photos, 0, att.title)}
                          aria-label={`Ampliar fotos de ${att.title}`}
                          className="relative h-48 w-full overflow-hidden group text-left"
                        >
                          <img
                            src={att.photos[0]}
                            alt={att.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          {att.badge && (
                            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#041E42]/90 text-[#F6C700] text-[10px] font-extrabold border border-[#F6C700]/40">
                              {att.badge}
                            </span>
                          )}
                          <span className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-black/82 text-white text-[10px] font-bold inline-flex items-center gap-1 border border-white/25">
                            <Maximize2 className="w-3 h-3 text-[#F6C700]" /> {att.photos.length} fotos
                          </span>
                          <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-[#041E42] text-white font-mono-tabular text-xs font-black">
                            {att.score.toFixed(1).replace('.', ',')} {att.scoreLabel}
                          </span>
                        </button>
                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-[11px] font-extrabold uppercase text-[#8C7330] dark:text-[#C8AE5E]">
                              {att.category} · {att.durationLabel}
                            </p>
                            <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-white leading-snug">
                              {att.title}
                            </h4>
                            <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4] line-clamp-2">
                              {att.reasonsToGo[0]}
                            </p>
                          </div>
                          <div className="flex items-end justify-between gap-2 pt-2 border-t border-[#E2D9C6] dark:border-white/10">
                            <div>
                              <span className="text-[10px] text-[#4F5B69] dark:text-[#C8CFC4] block">
                                Desde por adulto · {att.itineraryDays.length} {att.itineraryDays.length === 1 ? 'día' : 'días'}
                              </span>
                              <span className="font-mono-tabular text-xl font-black text-[#041E42] dark:text-[#F6C700]">
                                {formatPen(att.priceAdultPen)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                playArcadeMenuConfirm();
                                setAttrPhotoIdx(0);
                                setActiveItineraryDay(1);
                                setAttrSelectedTime(att.timeSlots[0] || '08:00');
                                setSelectedAttraction(att);
                              }}
                              className="min-h-[42px] px-4 rounded-xl bg-[#041E42] hover:bg-[#0A2D5C] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-xs font-extrabold whitespace-nowrap sf-arcade-btn"
                            >
                              Ver itinerario y entradas
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {/* DETALLE COMPLETO DE ATRACCIÓN ESTILO BOOKING */}
              {attrMode === 'ATTRACTIONS' && selectedAttraction && (() => {
                const totalTicketsPen =
                  qtyAdult * selectedAttraction.priceAdultPen +
                  qtyYouth * selectedAttraction.priceYouthPen +
                  qtyJunior * selectedAttraction.priceJuniorPen +
                  qtyInfant * selectedAttraction.priceInfantPen;
                return (
                  <div className="rounded-3xl chuspa-paper-card p-4 sm:p-6 space-y-5">
                    <button
                      type="button"
                      onClick={() => setSelectedAttraction(null)}
                      className="min-h-[38px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-white/15 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Volver a atracciones</span>
                    </button>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                      <div className="lg:col-span-7 space-y-4">
                        <div className="relative h-64 sm:h-72 rounded-2xl overflow-hidden border border-[#E2D9C6] group">
                          <img
                            src={selectedAttraction.photos[attrPhotoIdx % selectedAttraction.photos.length]}
                            alt={selectedAttraction.title}
                            onClick={() =>
                              openPhotoPopup(
                                selectedAttraction.photos,
                                attrPhotoIdx % selectedAttraction.photos.length,
                                selectedAttraction.title
                              )
                            }
                            className="w-full h-full object-cover cursor-zoom-in"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setAttrPhotoIdx((i) =>
                                i === 0 ? selectedAttraction.photos.length - 1 : i - 1
                              )
                            }
                            aria-label="Foto anterior"
                            className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAttrPhotoIdx((i) => (i + 1) % selectedAttraction.photos.length)
                            }
                            aria-label="Siguiente foto"
                            className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openPhotoPopup(
                                selectedAttraction.photos,
                                attrPhotoIdx % selectedAttraction.photos.length,
                                selectedAttraction.title
                              )
                            }
                            className="absolute bottom-3 right-3 px-3 py-1.5 rounded-full bg-[#041E42]/88 hover:bg-[#041E42] text-white font-mono-tabular text-xs font-bold inline-flex items-center gap-1.5 shadow"
                          >
                            <Maximize2 className="w-3.5 h-3.5 text-[#F6C700]" />
                            <span>
                              {(attrPhotoIdx % selectedAttraction.photos.length) + 1} /{' '}
                              {selectedAttraction.photos.length} · Ampliar carrusel
                            </span>
                          </button>
                          <div className="absolute bottom-3 left-3 flex gap-1.5">
                            {selectedAttraction.photos.map((_, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setAttrPhotoIdx(idx)}
                                className={`h-2 rounded-full transition-all ${
                                  attrPhotoIdx === idx ? 'w-6 bg-[#F6C700]' : 'w-2 bg-white/60'
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-xs font-extrabold uppercase text-[#8C7330] dark:text-[#C8AE5E]">
                                {selectedAttraction.operatorName} · {selectedAttraction.durationLabel}
                              </p>
                              <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42] dark:text-[#F6C700]">
                                {selectedAttraction.title}
                              </h3>
                            </div>
                            <span className="px-3 py-2 rounded-xl bg-[#041E42] text-[#F6C700] font-mono-tabular text-base font-black shrink-0">
                              {selectedAttraction.score.toFixed(1).replace('.', ',')}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E]">
                            Razones para ir
                          </h4>
                          <ul className="space-y-1.5 text-xs text-[#334155] dark:text-[#E2E8F0]">
                            {selectedAttraction.reasonsToGo.map((r) => (
                              <li key={r} className="flex items-start gap-2">
                                <Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                                <span>{r}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="rounded-2xl bg-emerald-500/8 border border-emerald-500/25 p-3.5 space-y-1.5">
                            <p className="text-xs font-extrabold text-[#15803D] dark:text-[#4ADE80]">
                              ¿Qué incluye?
                            </p>
                            {selectedAttraction.included.map((item) => (
                              <p key={item} className="text-xs">✓ {item}</p>
                            ))}
                          </div>
                          <div className="rounded-2xl bg-rose-500/8 border border-rose-500/25 p-3.5 space-y-1.5">
                            <p className="text-xs font-extrabold text-rose-700 dark:text-rose-300">
                              Qué no incluye &amp; Accesibilidad
                            </p>
                            {selectedAttraction.notIncluded.map((item) => (
                              <p key={item} className="text-xs">✕ {item}</p>
                            ))}
                            {selectedAttraction.accessibility.map((ac) => (
                              <p key={ac} className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4] pt-1">
                                ⓘ {ac}
                              </p>
                            ))}
                          </div>
                        </div>

                        {/* Itinerario por Días Interactivo */}
                        {selectedAttraction.itineraryDays.length > 0 && (() => {
                          const currentDayObj =
                            selectedAttraction.itineraryDays.find(
                              (d) => d.day === activeItineraryDay
                            ) || selectedAttraction.itineraryDays[0];
                          return (
                            <div className="rounded-2xl border-2 border-[#C8AE5E]/45 bg-[#FAF7F0] dark:bg-[#141E16] p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#8C7330] dark:text-[#F6C700]">
                                    Itinerario Detallado por Días
                                  </span>
                                  <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-white">
                                    Programa de {selectedAttraction.itineraryDays.length}{' '}
                                    {selectedAttraction.itineraryDays.length === 1 ? 'día' : 'días'}
                                  </h4>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {selectedAttraction.itineraryDays.map((dayItem) => (
                                    <button
                                      key={dayItem.day}
                                      type="button"
                                      onClick={() => {
                                        playArcadeMenuConfirm();
                                        setActiveItineraryDay(dayItem.day);
                                      }}
                                      className={`min-h-[34px] px-3 rounded-xl text-xs font-extrabold border transition-all sf-arcade-btn ${
                                        currentDayObj.day === dayItem.day
                                          ? 'bg-[#041E42] text-[#F6C700] border-[#041E42] dark:bg-[#A6904B] dark:text-white'
                                          : 'bg-white dark:bg-[#1B271D] text-[#4F5B69] dark:text-[#C8CFC4] border-[#D5CBB8] dark:border-white/15'
                                      }`}
                                    >
                                      Día {dayItem.day}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="rounded-xl bg-white dark:bg-[#1B271D] border border-[#E2D9C6] dark:border-white/10 p-3.5 space-y-3">
                                <div className="space-y-1.5">
                                  <p className="text-sm font-extrabold text-[#041E42] dark:text-[#F6C700]">
                                    Día {currentDayObj.day}: {currentDayObj.title}
                                  </p>
                                  <div className="flex flex-wrap gap-2 text-[11px]">
                                    {currentDayObj.altitude && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/12 text-sky-800 dark:text-sky-300 font-bold">
                                        <Mountain className="w-3 h-3" /> {currentDayObj.altitude}
                                      </span>
                                    )}
                                    {currentDayObj.meals && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 font-bold">
                                        <Utensils className="w-3 h-3" /> {currentDayObj.meals}
                                      </span>
                                    )}
                                    {currentDayObj.transport && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/12 text-amber-800 dark:text-amber-300 font-bold">
                                        <TrainFront className="w-3 h-3" /> {currentDayObj.transport}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="space-y-2.5 border-l-2 border-[#F6C700] pl-3 ml-1">
                                  {currentDayObj.schedule.map((step, sIdx) => (
                                    <div key={`${currentDayObj.day}-${sIdx}`} className="relative space-y-0.5">
                                      <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] font-black text-[#1D56F0] dark:text-[#F6C700]">
                                        <Clock className="w-3 h-3" /> {step.time} · {step.activity}
                                      </span>
                                      <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4] leading-relaxed">
                                        {step.detail}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Valoraciones detalladas */}
                        <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                          {[
                            { l: 'Guía', v: selectedAttraction.scoreBreakdown.calidadGuia },
                            { l: 'Calidad/Precio', v: selectedAttraction.scoreBreakdown.relacionCalidadPrecio },
                            { l: 'Acceso', v: selectedAttraction.scoreBreakdown.facilidadAcceso },
                            { l: 'General', v: selectedAttraction.scoreBreakdown.valoracionGeneral },
                          ].map((sb) => (
                            <div key={sb.l}>
                              <p className="text-[#4F5B69] dark:text-[#C8CFC4]">{sb.l}</p>
                              <p className="font-mono-tabular text-base font-black text-[#041E42] dark:text-[#F6C700]">
                                {sb.v.toFixed(1)}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Columna derecha: Selector de fecha estilo Booking (Calendario), hora, idioma y edades */}
                      <div className="lg:col-span-5 space-y-4">
                        <div className="rounded-2xl border-2 border-[#C8AE5E]/50 bg-[#FAF7F0] dark:bg-[#141E16] p-4 space-y-4">
                          <h4 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F6C700]">
                            Elige fecha, hora y entradas
                          </h4>

                          <div>
                            <span className="text-[11px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4] block mb-1.5">
                              Fecha de salida ({selectedAttraction.durationLabel})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                playArcadeMenuConfirm();
                                setAttrDateModalOpen(true);
                              }}
                              className="w-full min-h-[48px] rounded-2xl border-2 border-[#D5CBB8] hover:border-[#1D56F0] dark:border-[#C8AE5E]/35 dark:hover:border-[#F6C700] bg-white dark:bg-[#1B271D] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Calendar className="w-4 h-4 text-[#1D56F0] dark:text-[#F6C700] shrink-0" />
                                <div className="min-w-0">
                                  <span className="block text-sm font-extrabold text-[#041E42] dark:text-white truncate">
                                    {attrSelectedDateLabel}
                                  </span>
                                  <span className="block text-[10px] font-semibold text-[#4F5B69] dark:text-[#C8CFC4]">
                                    Calendario completo estilo Booking · Toca para cambiar
                                  </span>
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-[#8C7330] shrink-0" />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <span className="text-[11px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4] block mb-1">
                                Hora
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {selectedAttraction.timeSlots.map((slot) => (
                                  <button
                                    key={slot}
                                    type="button"
                                    onClick={() => setAttrSelectedTime(slot)}
                                    className={`px-3 py-1.5 rounded-xl font-mono-tabular text-xs font-bold border ${
                                      attrSelectedTime === slot
                                        ? 'bg-[#041E42] text-[#F6C700] border-[#041E42]'
                                        : 'bg-white dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15'
                                    }`}
                                  >
                                    {slot}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div>
                              <span className="text-[11px] font-bold uppercase text-[#4F5B69] dark:text-[#C8CFC4] block mb-1">
                                Idioma del guía
                              </span>
                              <select
                                value={attrSelectedLang}
                                onChange={(e) => setAttrSelectedLang(e.target.value)}
                                className="w-full min-h-[36px] px-2.5 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-white dark:bg-[#1B271D] text-xs font-bold"
                              >
                                {selectedAttraction.languages.map((lang) => (
                                  <option key={lang} value={lang}>
                                    {lang}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {/* Contadores por rango de edad estilo Booking */}
                          <div className="space-y-2 pt-2 border-t border-[#E2D9C6] dark:border-white/10">
                            {[
                              {
                                label: 'Adulto (18-70 años)',
                                price: selectedAttraction.priceAdultPen,
                                val: qtyAdult,
                                set: setQtyAdult,
                                min: 1,
                              },
                              {
                                label: 'Joven (4-17 años)',
                                price: selectedAttraction.priceYouthPen,
                                val: qtyYouth,
                                set: setQtyYouth,
                                min: 0,
                              },
                              {
                                label: 'Júnior (2-3 años)',
                                price: selectedAttraction.priceJuniorPen,
                                val: qtyJunior,
                                set: setQtyJunior,
                                min: 0,
                              },
                              {
                                label: 'Infantil (0-1 años)',
                                price: selectedAttraction.priceInfantPen,
                                val: qtyInfant,
                                set: setQtyInfant,
                                min: 0,
                              },
                            ].map((tier) => (
                              <div
                                key={tier.label}
                                className="flex items-center justify-between gap-2 bg-white dark:bg-[#1B271D] px-3 py-2 rounded-xl border border-[#E2D9C6] dark:border-white/10"
                              >
                                <div>
                                  <p className="text-xs font-bold text-[#041E42] dark:text-white">
                                    {tier.label}
                                  </p>
                                  <p className="font-mono-tabular text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80]">
                                    {tier.price === 0 ? 'Gratis' : formatPen(tier.price)}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => tier.set((v) => Math.max(tier.min, v - 1))}
                                    className="w-8 h-8 rounded-lg border border-[#D5CBB8] dark:border-white/15 flex items-center justify-center"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="font-mono-tabular text-sm font-black w-5 text-center">
                                    {tier.val}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => tier.set((v) => Math.min(12, v + 1))}
                                    className="w-8 h-8 rounded-lg border border-[#D5CBB8] dark:border-white/15 flex items-center justify-center"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-[#E2D9C6] dark:border-white/10">
                            <div>
                              <span className="text-[10px] uppercase font-bold text-[#4F5B69] dark:text-[#C8CFC4] block">
                                Total entradas
                              </span>
                              <span className="font-mono-tabular text-2xl font-black text-[#041E42] dark:text-[#F6C700]">
                                {formatPen(totalTicketsPen)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                openCheckout({
                                  title: selectedAttraction.title,
                                  subtitle: `${attrSelectedDateLabel} · ${attrSelectedTime} · Guía ${attrSelectedLang}`,
                                  rubro: 'TURISMO',
                                  fallbackNegocioId: selectedAttraction.negocioId,
                                  amountPen: totalTicketsPen,
                                  metaNote: `${qtyAdult} Adultos, ${qtyYouth} Jóvenes, ${qtyJunior} Júnior, ${qtyInfant} Infantil`,
                                  paxTitle: 'Registro de Visitantes (Boleto / Seguro)',
                                  paxLabels: [
                                    ...Array.from({ length: Math.max(1, qtyAdult) }, (_, i) =>
                                      i === 0 ? 'Adulto 1 (Titular)' : `Adulto ${i + 1}`
                                    ),
                                    ...Array.from({ length: qtyYouth }, (_, i) => `Joven ${i + 1}`),
                                    ...Array.from({ length: qtyJunior }, (_, i) => `Júnior ${i + 1}`),
                                    ...Array.from({ length: qtyInfant }, (_, i) => `Infantil ${i + 1}`),
                                  ],
                                  summaryLines: [
                                    { label: 'Experiencia', value: selectedAttraction.title },
                                    { label: 'Fecha y Hora', value: `${attrSelectedDateLabel} · ${attrSelectedTime}` },
                                    { label: 'Idioma', value: attrSelectedLang },
                                    {
                                      label: 'Entradas',
                                      value: `${qtyAdult} Adultos · ${qtyYouth} Jóvenes · ${qtyJunior} Júnior`,
                                    },
                                  ],
                                })
                              }
                              className="min-h-[44px] px-5 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-xs font-extrabold whitespace-nowrap sf-arcade-btn"
                            >
                              Reservar entradas
                            </button>
                          </div>
                        </div>

                        {/* FAQs de Atracción */}
                        {selectedAttraction.faqs.length > 0 && (
                          <div className="space-y-2">
                            {selectedAttraction.faqs.map((faq, idx) => (
                              <div
                                key={faq.q}
                                className="rounded-xl border border-[#E2D9C6] dark:border-white/10 bg-[#FAF7F0] dark:bg-[#141E16]"
                              >
                                <button
                                  type="button"
                                  onClick={() => setOpenAttrFaqIdx(openAttrFaqIdx === idx ? null : idx)}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-bold flex items-center justify-between gap-2"
                                >
                                  <span>{faq.q}</span>
                                  {openAttrFaqIdx === idx ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                                </button>
                                {openAttrFaqIdx === idx && (
                                  <p className="px-3.5 pb-3 text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                                    {faq.a}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* MODO 4B: ARMA TU PAQUETE A MEDIDA (RULETA CIEGA + AGENCIA ÚNICA) */}
              {attrMode === 'CUSTOM_PACKAGE' && (
                <div className="space-y-5">
                  {/* Barra de Ruleta Ciega, Buscador por Nombre de Agencia (sin lista) y Bloqueo de Agencia */}
                  <div className="rounded-3xl bg-[#041E42] dark:bg-[#141E16] border-2 border-[#F6C700]/70 p-4 text-white space-y-3 shadow-lg">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="space-y-0.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#F6C700] flex items-center gap-1.5">
                          <Shuffle className="w-3.5 h-3.5" />
                          Armador Ruleta Ciega · Igualdad entre Agencias
                        </span>
                        <p className="text-xs text-white/85">
                          Cada giro mezcla tours y operadores al azar sin preferencias. Al elegir tu primer tour o módulo, tu paquete queda asignado a esa única agencia.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {lockedAgencyKey ? (
                          <button
                            type="button"
                            onClick={resetPackageAgencyLock}
                            className="min-h-[40px] px-3.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-[#F6C700] text-[#F6C700] text-xs font-extrabold inline-flex items-center gap-1.5 sf-arcade-btn"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Cambiar / Liberar agencia</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              playArcadeMenuConfirm();
                              setPkgShuffleSeed(Date.now() + Math.floor(Math.random() * 99999));
                            }}
                            className="min-h-[40px] px-3.5 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-xs font-extrabold inline-flex items-center gap-1.5 sf-arcade-btn"
                          >
                            <Shuffle className="w-3.5 h-3.5" />
                            <span>{t.bookingNewRouletteBtn}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                      <div className="md:col-span-7 rounded-2xl bg-white/10 border border-white/20 px-3.5 py-2 flex items-center gap-2">
                        <Search className="w-4 h-4 text-[#F6C700] shrink-0" />
                        <input
                          type="text"
                          value={pkgAgencySearch}
                          onChange={(e) => setPkgAgencySearch(e.target.value)}
                          placeholder="¿Conoces el nombre exacto de una agencia? Escríbelo aquí..."
                          className="w-full bg-transparent text-xs font-semibold text-white placeholder:text-white/60 focus:outline-none"
                        />
                        {pkgAgencySearch && (
                          <button
                            type="button"
                            onClick={() => setPkgAgencySearch('')}
                            className="text-white/70 hover:text-white"
                            aria-label="Limpiar búsqueda de agencia"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="md:col-span-5 rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2 flex items-center gap-2 text-xs">
                        {lockedAgencyKey ? (
                          <>
                            <Lock className="w-4 h-4 text-[#4ADE80] shrink-0" />
                            <span className="truncate font-bold text-[#4ADE80]">
                              {t.bookingAgencyLockedBadge}: {lockedAgencyName}
                            </span>
                          </>
                        ) : (
                          <>
                            <Compass className="w-4 h-4 text-[#F6C700] shrink-0" />
                            <span className="truncate text-white/80">
                              Sin agencia elegida aún (elige 1er tour/módulo)
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Paquetes recomendados en 1 toque */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {CUSTOM_PACKAGE_PRESETS.filter((p) => !lockedAgencyKey || p.agencyKey === lockedAgencyKey).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          playArcadeMenuConfirm();
                          setPkgHotelId(preset.hotelId);
                          setPkgTrainId(preset.trainId);
                          setPkgCircuitId(preset.circuitId);
                          setPkgTourIds(preset.tourIds);
                          setPkgIncludeFlight(preset.includeFlight);
                          setPkgIncludeTransfer(preset.includeTransfer);
                          setPkgNights(Math.max(2, preset.days - 1));
                          lockPackageAgency(preset.agencyKey, preset.agencyName);
                        }}
                        className="rounded-2xl overflow-hidden border border-[#C8AE5E]/40 bg-white dark:bg-[#141E16] text-left hover:border-[#F6C700] transition-all sf-arcade-btn"
                      >
                        <div className="h-28 relative">
                          <img src={preset.photo} alt={preset.title} className="w-full h-full object-cover" />
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#041E42]/90 text-[#F6C700] text-[10px] font-extrabold">
                            {preset.days} Días · {preset.agencyName}
                          </span>
                        </div>
                        <div className="p-3 space-y-1">
                          <p className="text-xs font-extrabold text-[#041E42] dark:text-white leading-snug">
                            {preset.title}
                          </p>
                          <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4] line-clamp-2">
                            {preset.subtitle}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* Configurador por módulos */}
                    <div className="lg:col-span-8 space-y-4">
                      {/* 1. Viajeros y Noches */}
                      <div className="rounded-2xl chuspa-paper-card p-4 space-y-3">
                        <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-[#F6C700]">
                          1. Fecha de viaje, noches y pasajeros
                        </h4>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setBookingCalModal({
                                target: 'PKG_START',
                                title: 'Fecha de inicio · Paquete Cusco',
                                monthIdx: 0,
                              })
                            }
                            className="rounded-xl bg-[#FAF7F0] dark:bg-[#141E16] p-2.5 border border-[#E2D9C6] dark:border-white/10 text-left hover:border-[#F6C700] transition-colors"
                          >
                            <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#4F5B69]">
                              <Calendar className="w-3 h-3 text-[#8C7330] dark:text-[#F6C700]" /> Inicio
                            </span>
                            <span className="block font-bold text-[#041E42] dark:text-white mt-0.5 truncate">
                              {formatIsoToShortBookingDate(pkgStartDate)}
                            </span>
                          </button>
                          <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#141E16] p-2.5 border border-[#E2D9C6] dark:border-white/10">
                            <span className="block text-[10px] font-bold uppercase text-[#4F5B69]">Noches</span>
                            <select
                              value={pkgNights}
                              onChange={(e) => setPkgNights(Number(e.target.value))}
                              className="w-full bg-transparent font-bold focus:outline-none"
                            >
                              {[2, 3, 4, 5, 6, 7].map((n) => (
                                <option key={n} value={n}>{n} noches</option>
                              ))}
                            </select>
                          </div>
                          <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#141E16] p-2.5 border border-[#E2D9C6] dark:border-white/10">
                            <span className="block text-[10px] font-bold uppercase text-[#4F5B69]">Adultos</span>
                            <select
                              value={pkgAdults}
                              onChange={(e) => setPkgAdults(Number(e.target.value))}
                              className="w-full bg-transparent font-bold focus:outline-none"
                            >
                              {[1, 2, 3, 4, 5, 6, 8].map((n) => (
                                <option key={n} value={n}>{n} adultos</option>
                              ))}
                            </select>
                          </div>
                          <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#141E16] p-2.5 border border-[#E2D9C6] dark:border-white/10">
                            <span className="block text-[10px] font-bold uppercase text-[#4F5B69]">Niños</span>
                            <select
                              value={pkgChildren}
                              onChange={(e) => setPkgChildren(Number(e.target.value))}
                              className="w-full bg-transparent font-bold focus:outline-none"
                            >
                              {[0, 1, 2, 3, 4].map((n) => (
                                <option key={n} value={n}>{n} niños</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* 2. Alojamiento */}
                      <div className="rounded-2xl chuspa-paper-card p-4 space-y-2.5">
                        <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-[#F6C700]">
                          2. Elige tu hotel base en Cusco o Valle Sagrado
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {BOOKING_HOTELS_CATALOG.map((h) => (
                            <button
                              key={h.id}
                              type="button"
                              onClick={() => setPkgHotelId(h.id)}
                              className={`rounded-xl p-3 text-left border flex items-center gap-3 ${
                                pkgHotelId === h.id
                                  ? 'border-[#041E42] bg-[#FFFDF2] dark:bg-[#1B271D] ring-2 ring-[#F6C700]/60'
                                  : 'border-[#E2D9C6] dark:border-white/10 bg-[#FAF7F0] dark:bg-[#141E16]'
                              }`}
                            >
                              <img src={h.photos[0]} alt={h.name} className="w-14 h-14 rounded-lg object-cover shrink-0" />
                              <div className="min-w-0">
                                <p className="text-xs font-extrabold text-[#041E42] dark:text-white truncate">{h.name}</p>
                                <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4]">{h.city} · {h.stars}★</p>
                                <p className="font-mono-tabular text-xs font-black text-[#15803D] dark:text-[#4ADE80]">
                                  {formatPen(h.rooms[0]?.pricePen || 200)} / noche
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 3. Tren Panorámico + Circuito Machu Picchu */}
                      <div className="rounded-2xl chuspa-paper-card p-4 space-y-3">
                        <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-[#F6C700]">
                          3. Tren panorámico &amp; Entrada oficial Machu Picchu
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {visiblePackageTrains.map((tr) => (
                            <button
                              key={tr.id}
                              type="button"
                              onClick={() => {
                                setPkgTrainId(tr.id);
                                if (!lockedAgencyKey) lockPackageAgency(tr.agencyKey, tr.agencyName);
                              }}
                              className={`rounded-xl p-3 text-left border space-y-1 ${
                                pkgTrainId === tr.id
                                  ? 'border-[#041E42] bg-[#FFFDF2] dark:bg-[#1B271D] ring-2 ring-[#F6C700]/60'
                                  : 'border-[#E2D9C6] dark:border-white/10 bg-[#FAF7F0] dark:bg-[#141E16]'
                              }`}
                            >
                              <span className="text-[10px] font-extrabold uppercase text-[#8C7330] dark:text-[#F6C700]">
                                {tr.badge}
                              </span>
                              <p className="text-xs font-extrabold text-[#041E42] dark:text-white">{tr.name}</p>
                              <p className="text-[10px] text-[#4F5B69] dark:text-[#C8CFC4] truncate">
                                Operador: {tr.agencyName}
                              </p>
                              <p className="font-mono-tabular text-xs font-black text-[#15803D] dark:text-[#4ADE80]">
                                {formatPen(tr.pricePerPersonPen)} / pax
                              </p>
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                          {visiblePackageCircuits.map((cir) => (
                            <button
                              key={cir.id}
                              type="button"
                              onClick={() => {
                                setPkgCircuitId(cir.id);
                                if (!lockedAgencyKey) lockPackageAgency(cir.agencyKey, cir.agencyName);
                              }}
                              className={`rounded-xl p-3 text-left border space-y-1 ${
                                pkgCircuitId === cir.id
                                  ? 'border-[#16A34A] bg-emerald-500/10'
                                  : 'border-[#E2D9C6] dark:border-white/10 bg-[#FAF7F0] dark:bg-[#141E16]'
                              }`}
                            >
                              <p className="text-xs font-extrabold text-[#041E42] dark:text-white">{cir.name}</p>
                              <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4]">{cir.desc}</p>
                              <p className="font-mono-tabular text-xs font-black text-[#15803D] dark:text-[#4ADE80]">
                                +{formatPen(cir.pricePerPersonPen)} / pax · {cir.agencyName}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 4. Tours Adicionales (Ruleta Ciega) + Vuelos + Traslados */}
                      <div className="rounded-2xl chuspa-paper-card p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-[#F6C700]">
                            4. Tours en Ruleta Ciega, Vuelo &amp; Traslados
                          </h4>
                          <span className="text-[11px] font-bold text-[#8C7330] dark:text-[#F6C700]">
                            {lockedAgencyKey
                              ? `Solo tours de ${lockedAgencyName}`
                              : 'Orden aleatorio sin preferencia'}
                          </span>
                        </div>
                        {visiblePackageTours.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[#C8AE5E]/50 p-4 text-center text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                            No hay coincidencias con «{pkgAgencySearch}». Borra el filtro o libera la agencia para ver toda la ruleta.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {visiblePackageTours.map((tour) => {
                              const selected = pkgTourIds.includes(tour.id);
                              return (
                                <button
                                  key={tour.id}
                                  type="button"
                                  onClick={() => {
                                    playArcadeMenuConfirm();
                                    const nextIds = pkgTourIds.includes(tour.id)
                                      ? pkgTourIds.filter((id) => id !== tour.id)
                                      : [...pkgTourIds, tour.id];
                                    setPkgTourIds(nextIds);
                                    if (!lockedAgencyKey && nextIds.includes(tour.id)) {
                                      lockPackageAgency(tour.agencyKey, tour.agencyName);
                                    }
                                  }}
                                  className={`rounded-xl p-2.5 text-left border flex items-center gap-3 ${
                                    selected
                                      ? 'border-[#16A34A] bg-emerald-500/10'
                                      : 'border-[#E2D9C6] dark:border-white/10 bg-[#FAF7F0] dark:bg-[#141E16]'
                                  }`}
                                >
                                  <img src={tour.photo} alt={tour.title} className="w-12 h-12 rounded-lg object-cover shrink-0" />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-[#041E42] dark:text-white">{tour.title}</p>
                                    <p className="text-[10px] font-semibold text-[#8C7330] dark:text-[#C8AE5E] truncate">
                                      {tour.agencyName}
                                    </p>
                                    <p className="font-mono-tabular text-[11px] font-black text-[#15803D] dark:text-[#4ADE80]">
                                      +{formatPen(tour.pricePerPersonPen)} / pax · {tour.duration}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-3 pt-1 text-xs">
                          <label className="flex items-center gap-2 font-bold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={pkgIncludeFlight}
                              onChange={(e) => setPkgIncludeFlight(e.target.checked)}
                              className="w-4 h-4 accent-[#041E42]"
                            />
                            <span>Incluir Vuelo LIM ↔ CUZ ida y vuelta (+S/ 318/pax)</span>
                          </label>
                          <label className="flex items-center gap-2 font-bold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={pkgIncludeTransfer}
                              onChange={(e) => setPkgIncludeTransfer(e.target.checked)}
                              className="w-4 h-4 accent-[#041E42]"
                            />
                            <span>Incluir Traslados Privados Aeropuerto + Ollantaytambo (+S/ 140)</span>
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* Resumen en vivo del Paquete a Medida */}
                    <div className="lg:col-span-4 rounded-3xl bg-[#041E42] text-white border-2 border-[#F6C700] p-5 space-y-4 lg:sticky lg:top-20 shadow-xl">
                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#F6C700]">
                          Operador Único: {packageQuote.effectiveAgencyName}
                        </span>
                        <h4 className="font-display text-2xl font-bold text-white">
                          Resumen Cusco &amp; Machu Picchu
                        </h4>
                        <p className="text-xs text-white/75">
                          Inicio: {formatIsoToShortBookingDate(pkgStartDate)} · {pkgNights} noches · {pkgAdults} adultos
                          {pkgChildren > 0 ? `, ${pkgChildren} niños` : ''}
                        </p>
                      </div>

                      <div className="space-y-2 text-xs border-y border-white/15 py-3">
                        <div className="flex justify-between gap-2">
                          <span className="text-white/80">Hotel: {packageQuote.hotel.name}</span>
                          <span className="font-mono-tabular font-bold shrink-0">{formatPen(packageQuote.hotelTotal)}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-white/80">{packageQuote.train.name}</span>
                          <span className="font-mono-tabular font-bold shrink-0">{formatPen(packageQuote.trainTotal)}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-white/80">{packageQuote.circuit.name}</span>
                          <span className="font-mono-tabular font-bold shrink-0">{formatPen(packageQuote.circuitTotal)}</span>
                        </div>
                        {packageQuote.toursTotal > 0 && (
                          <div className="flex justify-between gap-2">
                            <span className="text-white/80">Tours extra ({packageQuote.selectedTours.length})</span>
                            <span className="font-mono-tabular font-bold shrink-0">{formatPen(packageQuote.toursTotal)}</span>
                          </div>
                        )}
                        {packageQuote.flightTotal > 0 && (
                          <div className="flex justify-between gap-2">
                            <span className="text-white/80">Vuelo LIM ↔ CUZ</span>
                            <span className="font-mono-tabular font-bold shrink-0">{formatPen(packageQuote.flightTotal)}</span>
                          </div>
                        )}
                        {packageQuote.transferTotal > 0 && (
                          <div className="flex justify-between gap-2">
                            <span className="text-white/80">Traslados privados</span>
                            <span className="font-mono-tabular font-bold shrink-0">{formatPen(packageQuote.transferTotal)}</span>
                          </div>
                        )}
                        <div className="flex justify-between gap-2 text-[#4ADE80] font-bold">
                          <span>Descuento Paquete Combinado (-10%)</span>
                          <span className="font-mono-tabular">-{formatPen(packageQuote.discount)}</span>
                        </div>
                      </div>

                      <div className="flex items-end justify-between">
                        <div>
                          <span className="text-[11px] text-white/75 block">Total paquete completo</span>
                          <span className="font-mono-tabular text-3xl font-black text-[#F6C700]">
                            {formatPen(packageQuote.totalPen)}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-xs text-white/75">
                          ≈ USD ${(packageQuote.totalPen / 3.72).toFixed(0)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const targetAgencyBiz = directorio.find(
                            (b) => b.codigo === packageQuote.effectiveAgencyKey
                          );
                          openCheckout({
                            title: `Paquete a Medida Cusco (${pkgNights} Noches + Machu Picchu)`,
                            subtitle: `${packageQuote.effectiveAgencyName} · ${packageQuote.hotel.name}`,
                            rubro: 'TURISMO',
                            fallbackNegocioId: targetAgencyBiz?.id || 2,
                            amountPen: packageQuote.totalPen,
                            metaNote: `${pkgStartDate} · Agencia: ${packageQuote.effectiveAgencyName} · ${pkgAdults} adultos, ${pkgChildren} niños · ${packageQuote.circuit.name}`,
                            paxTitle: 'Viajeros del Paquete (Tren + Machu Picchu)',
                            paxLabels: [
                              ...Array.from({ length: Math.max(1, pkgAdults) }, (_, i) =>
                                i === 0 ? 'Adulto 1 (Titular)' : `Adulto ${i + 1}`
                              ),
                              ...Array.from({ length: pkgChildren }, (_, i) => `Niño ${i + 1}`),
                            ],
                            summaryLines: [
                              { label: 'Agencia Operadora', value: packageQuote.effectiveAgencyName },
                              { label: 'Hotel', value: `${packageQuote.hotel.name} (${pkgNights} noches)` },
                              { label: 'Tren', value: packageQuote.train.name },
                              { label: 'Machu Picchu', value: packageQuote.circuit.name },
                              {
                                label: 'Extras',
                                value: `${packageQuote.selectedTours.length} tours${
                                  pkgIncludeFlight ? ' + Vuelo LIM-CUZ' : ''
                                }${pkgIncludeTransfer ? ' + Traslados' : ''}`,
                              },
                            ],
                          });
                        }}
                        className="w-full min-h-[48px] rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-sm font-extrabold uppercase tracking-wider sf-arcade-btn"
                      >
                        Reservar Paquete Completo
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 5: TRASLADOS (AEROPUERTO / ESTACIÓN / PRIVADO)                */}
          {/* ================================================================= */}
          {activeTab === 'TRASLADOS' && (
            <div className="space-y-6">
              <div className="rounded-3xl chuspa-paper-card border-2 border-[#F6C700] p-4 sm:p-5 space-y-4 shadow-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex gap-2">
                    <button
                      type="button"
                      onClick={() => setTransferRoundTrip(false)}
                      className={`min-h-[36px] px-4 rounded-full text-xs font-bold border ${
                        !transferRoundTrip
                          ? 'bg-[#041E42] text-[#F6C700] border-[#041E42]'
                          : 'bg-white dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15'
                      }`}
                    >
                      Solo ida
                    </button>
                    <button
                      type="button"
                      onClick={() => setTransferRoundTrip(true)}
                      className={`min-h-[36px] px-4 rounded-full text-xs font-bold border ${
                        transferRoundTrip
                          ? 'bg-[#041E42] text-[#F6C700] border-[#041E42]'
                          : 'bg-white dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15'
                      }`}
                    >
                      Ida y vuelta (-8%)
                    </button>
                  </div>
                  <span className="text-xs font-bold text-[#15803D] dark:text-[#4ADE80]">
                    ✓ Seguimiento de vuelo incluido · Cancelación gratis 24h
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  <div className="md:col-span-4 rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2">
                    <span className="block text-[10px] font-bold uppercase text-[#4F5B69]">Lugar de recogida</span>
                    <select
                      value={transferOrigin}
                      onChange={(e) => setTransferOrigin(e.target.value)}
                      className="w-full bg-transparent text-xs font-bold focus:outline-none"
                    >
                      {TRANSFER_LOCATIONS_CUSCO.map((loc) => (
                        <option key={loc.id} value={loc.label}>{loc.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-4 rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2">
                    <span className="block text-[10px] font-bold uppercase text-[#4F5B69]">Destino en Cusco</span>
                    <select
                      value={transferDest}
                      onChange={(e) => setTransferDest(e.target.value)}
                      className="w-full bg-transparent text-xs font-bold focus:outline-none"
                    >
                      {TRANSFER_LOCATIONS_CUSCO.map((loc) => (
                        <option key={loc.id} value={loc.label}>{loc.label}</option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setBookingCalModal({
                        target: 'TRANSFER_OUT',
                        title: 'Fecha de traslado · Ida',
                        monthIdx: 0,
                      })
                    }
                    className="md:col-span-2 rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2 text-left hover:border-[#F6C700] transition-colors"
                  >
                    <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#4F5B69]">
                      <Calendar className="w-3 h-3 text-[#8C7330] dark:text-[#F6C700]" /> Fecha
                    </span>
                    <span className="block text-xs font-bold text-[#041E42] dark:text-white truncate mt-0.5">
                      {formatIsoToShortBookingDate(transferDate)}
                    </span>
                  </button>
                  <div className="md:col-span-2 rounded-2xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#141E16] px-3 py-2">
                    <span className="block text-[10px] font-bold uppercase text-[#4F5B69]">Pasajeros</span>
                    <select
                      value={transferPassengers}
                      onChange={(e) => setTransferPassengers(Number(e.target.value))}
                      className="w-full bg-transparent text-xs font-bold focus:outline-none"
                    >
                      {[1, 2, 3, 4, 5, 6, 8, 12, 15].map((n) => (
                        <option key={n} value={n}>{n} pasajeros</option>
                      ))}
                    </select>
                  </div>
                </div>

                {transferRoundTrip && (
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="font-bold text-[#8C7330]">Fecha de retorno:</span>
                    <button
                      type="button"
                      onClick={() =>
                        setBookingCalModal({
                          target: 'TRANSFER_RETURN',
                          title: 'Fecha de retorno · Traslado',
                          monthIdx: 0,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-white dark:bg-[#1B271D] font-bold inline-flex items-center gap-1.5 hover:border-[#F6C700]"
                    >
                      <Calendar className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#F6C700]" />
                      <span>{formatIsoToShortBookingDate(transferReturnDate)}</span>
                    </button>
                    <input
                      type="time"
                      value={transferTime}
                      onChange={(e) => setTransferTime(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-white dark:bg-[#1B271D] font-bold"
                    />
                  </div>
                )}
              </div>

              {/* 4 pasos ¿Cómo funciona? */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {TRANSFER_HOW_IT_WORKS.map((st) => (
                  <div
                    key={st.step}
                    className="rounded-2xl chuspa-paper-card p-3.5 border border-[#E2D9C6] dark:border-white/10 space-y-1"
                  >
                    <span className="w-7 h-7 rounded-full bg-[#041E42] text-[#F6C700] font-mono-tabular text-xs font-black flex items-center justify-center">
                      {st.step}
                    </span>
                    <p className="text-xs font-extrabold text-[#041E42] dark:text-white">{st.title}</p>
                    <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4]">{st.desc}</p>
                  </div>
                ))}
              </div>

              {/* Tiers de Traslado */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {BOOKING_TRANSFER_TIERS.map((tier) => {
                  const totalPen = computeTransferPrice(tier);
                  const capacityInsufficient = transferPassengers > tier.maxPassengers;
                  return (
                    <div
                      key={tier.id}
                      className={`rounded-3xl chuspa-paper-card p-4 flex flex-col justify-between gap-3 border ${
                        capacityInsufficient
                          ? 'opacity-60 border-rose-300'
                          : 'border-[#E2D9C6] dark:border-[#C8AE5E]/25'
                      }`}
                    >
                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            openPhotoPopup(
                              [
                                tier.photo,
                                ...BOOKING_TRANSFER_TIERS.map((t) => t.photo).filter(
                                  (p) => p !== tier.photo
                                ),
                              ],
                              0,
                              `Traslado ${tier.name}`
                            )
                          }
                          aria-label={`Ampliar foto de ${tier.name}`}
                          className="relative w-24 h-24 rounded-2xl overflow-hidden shrink-0 border border-[#D5CBB8] group"
                        >
                          <img
                            src={tier.photo}
                            alt={tier.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] font-bold">
                            <Maximize2 className="w-2.5 h-2.5" />
                          </span>
                        </button>
                        <div className="min-w-0 flex-1 space-y-1">
                          <h4 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F6C700]">
                            {tier.name}
                          </h4>
                          <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">{tier.subtitle}</p>
                          <p className="text-xs font-bold text-[#041E42] dark:text-white">
                            Hasta {tier.maxPassengers} pasajeros · {tier.maxLuggage} maletas
                          </p>
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {tier.highlights.map((h) => (
                              <span
                                key={h}
                                className="text-[10px] font-bold text-[#15803D] dark:text-[#4ADE80]"
                              >
                                ✓ {h}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-end justify-between gap-2 pt-2 border-t border-[#E2D9C6] dark:border-white/10">
                        <div>
                          <span className="text-[10px] text-[#4F5B69] dark:text-[#C8CFC4] block">
                            Tarifa fija ({transferRoundTrip ? 'Ida y vuelta' : 'Solo ida'} · ~{estimatedTransferKm} km)
                          </span>
                          <span className="font-mono-tabular text-2xl font-black text-[#041E42] dark:text-[#F6C700]">
                            {formatPen(totalPen)}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={capacityInsufficient}
                          onClick={() =>
                            openCheckout({
                              title: `Traslado ${tier.name}`,
                              subtitle: `${transferOrigin} → ${transferDest}`,
                              rubro: 'TRANSPORTE',
                              fallbackNegocioId: 1,
                              amountPen: totalPen,
                              metaNote: `${transferDate} ${transferTime} · ${transferPassengers} pax${
                                transferRoundTrip ? ` · Retorno ${transferReturnDate}` : ''
                              }`,
                              paxTitle: 'Pasajeros del Traslado Privado',
                              paxLabels: Array.from({ length: Math.max(1, transferPassengers) }, (_, i) =>
                                i === 0 ? 'Pasajero Titular' : `Pasajero ${i + 1}`
                              ),
                              summaryLines: [
                                { label: 'Categoría', value: tier.name },
                                { label: 'Recogida', value: transferOrigin },
                                { label: 'Destino', value: transferDest },
                                { label: 'Fecha', value: `${transferDate} · ${transferPassengers} pasajeros` },
                              ],
                            })
                          }
                          className="min-h-[42px] px-4 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-xs font-extrabold whitespace-nowrap disabled:opacity-40 sf-arcade-btn"
                        >
                          {capacityInsufficient ? `Máx ${tier.maxPassengers} pax` : 'Reservar traslado'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* FAQs Traslados */}
              <div className="rounded-3xl chuspa-paper-card p-5 space-y-2.5">
                <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-[#F6C700]">
                  Preguntas frecuentes sobre traslados en Cusco
                </h4>
                {TRANSFER_FAQS.map((faq, idx) => (
                  <div
                    key={faq.q}
                    className="rounded-xl border border-[#E2D9C6] dark:border-white/10 bg-[#FAF7F0] dark:bg-[#141E16]"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenTransferFaqIdx(openTransferFaqIdx === idx ? null : idx)}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-bold flex items-center justify-between gap-2"
                    >
                      <span>{faq.q}</span>
                      {openTransferFaqIdx === idx ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                    </button>
                    {openTransferFaqIdx === idx && (
                      <p className="px-3.5 pb-3 text-xs text-[#4F5B69] dark:text-[#C8CFC4]">{faq.a}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* ===================================================================== */}
      {/* MODAL CALENDARIO / FECHAS FLEXIBLES ESTILO BOOKING                    */}
      {/* ===================================================================== */}
      {hotelDateModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Seleccionar fechas de alojamiento"
          className="fixed inset-0 z-[1250] bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl chuspa-paper-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2D9C6] dark:border-white/10 pb-3">
              <div className="flex gap-4 text-sm font-extrabold">
                <button
                  type="button"
                  onClick={() => setHotelDateMode('CALENDAR')}
                  className={`pb-1.5 border-b-2 ${
                    hotelDateMode === 'CALENDAR'
                      ? 'border-[#1D56F0] text-[#1D56F0] dark:border-[#F6C700] dark:text-[#F6C700]'
                      : 'border-transparent text-[#4F5B69]'
                  }`}
                >
                  Calendario
                </button>
                <button
                  type="button"
                  onClick={() => setHotelDateMode('FLEXIBLE')}
                  className={`pb-1.5 border-b-2 ${
                    hotelDateMode === 'FLEXIBLE'
                      ? 'border-[#1D56F0] text-[#1D56F0] dark:border-[#F6C700] dark:text-[#F6C700]'
                      : 'border-transparent text-[#4F5B69]'
                  }`}
                >
                  Fechas flexibles
                </button>
              </div>
              <button
                type="button"
                onClick={() => setHotelDateModalOpen(false)}
                className="w-9 h-9 rounded-xl border border-[#D5CBB8] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {hotelDateMode === 'CALENDAR' ? (
              <div className="space-y-4">
                <p className="text-xs font-extrabold uppercase text-[#8C7330]">Diciembre de 2026</p>
                <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
                  {['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'].map((d) => (
                    <span key={d} className="text-[10px] font-bold text-[#7B8694]">
                      {d}
                    </span>
                  ))}
                  {Array.from({ length: 24 }, (_, i) => i + 6).map((day) => {
                    const isStart = day === hotelStartDay;
                    const isEnd = day === hotelEndDay;
                    const inRange = day > hotelStartDay && day < hotelEndDay;
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => {
                          if (day <= hotelStartDay || hotelEndDay > hotelStartDay + 1) {
                            setHotelStartDay(day);
                            setHotelEndDay(day + 1);
                          } else {
                            setHotelEndDay(day);
                          }
                        }}
                        className={`h-10 rounded-xl font-mono-tabular font-bold transition-colors ${
                          isStart || isEnd
                            ? 'bg-[#1D56F0] text-white'
                            : inRange
                            ? 'bg-[#1D56F0]/18 text-[#041E42] dark:text-white'
                            : 'hover:bg-[#FAF7F0] dark:hover:bg-white/10'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <p className="text-xs font-bold mb-2">Opciones de fechas flexibles</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'exact', label: 'Fechas exactas' },
                        { id: '1', label: '± 1 día' },
                        { id: '2', label: '± 2 días' },
                        { id: '3', label: '± 3 días' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setHotelFlexDelta(opt.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                          hotelFlexDelta === opt.id
                            ? 'border-[#1D56F0] bg-[#1D56F0]/10 text-[#1D56F0] dark:border-[#F6C700] dark:text-[#F6C700]'
                            : 'border-[#D5CBB8] dark:border-white/15'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="space-y-2">
                  <p className="font-extrabold text-sm">¿Cuánto tiempo quieres estar?</p>
                  {[
                    { id: 'weekend', label: 'Un fin de semana' },
                    { id: 'week', label: 'Una semana' },
                    { id: 'month', label: 'Un mes' },
                    { id: 'other', label: 'Otro' },
                  ].map((opt) => (
                    <label key={opt.id} className="flex items-center gap-2.5 cursor-pointer py-1">
                      <input
                        type="radio"
                        name="flexStay"
                        checked={hotelFlexStay === opt.id}
                        onChange={() => setHotelFlexStay(opt.id as any)}
                        className="w-4 h-4 accent-[#1D56F0]"
                      />
                      <span className="font-semibold">{opt.label}</span>
                    </label>
                  ))}
                </div>
                <div className="space-y-2">
                  <p className="font-extrabold text-sm">¿Cuándo quieres ir? (hasta 3 meses)</p>
                  <div className="grid grid-cols-3 gap-2">
                    {['Dic 2026', 'Ene 2027', 'Feb 2027'].map((m) => {
                      const active = hotelFlexMonths.includes(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            setHotelFlexMonths((prev) =>
                              prev.includes(m)
                                ? prev.length > 1
                                  ? prev.filter((x) => x !== m)
                                  : prev
                                : [...prev, m].slice(0, 3)
                            )
                          }
                          className={`p-3 rounded-xl border text-center font-bold ${
                            active
                              ? 'border-[#1D56F0] bg-[#1D56F0]/10 text-[#1D56F0]'
                              : 'border-[#D5CBB8] dark:border-white/15'
                          }`}
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setHotelDateModalOpen(false)}
              className="w-full min-h-[46px] rounded-xl bg-[#1D56F0] hover:bg-[#1647CC] text-white text-sm font-extrabold"
            >
              Hecho
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL CALENDARIO / FECHAS FLEXIBLES PARA ATRACCIONES & TOURS          */}
      {/* ===================================================================== */}
      {attrDateModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Seleccionar fecha del tour o paquete"
          className="fixed inset-0 z-[1260] bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl chuspa-paper-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2D9C6] dark:border-white/10 pb-3">
              <div className="flex gap-4 text-sm font-extrabold">
                <button
                  type="button"
                  onClick={() => setAttrDateMode('CALENDAR')}
                  className={`pb-1.5 border-b-2 ${
                    attrDateMode === 'CALENDAR'
                      ? 'border-[#1D56F0] text-[#1D56F0] dark:border-[#F6C700] dark:text-[#F6C700]'
                      : 'border-transparent text-[#4F5B69]'
                  }`}
                >
                  Calendario
                </button>
                <button
                  type="button"
                  onClick={() => setAttrDateMode('FLEXIBLE')}
                  className={`pb-1.5 border-b-2 ${
                    attrDateMode === 'FLEXIBLE'
                      ? 'border-[#1D56F0] text-[#1D56F0] dark:border-[#F6C700] dark:text-[#F6C700]'
                      : 'border-transparent text-[#4F5B69]'
                  }`}
                >
                  Fechas flexibles
                </button>
              </div>
              <button
                type="button"
                onClick={() => setAttrDateModalOpen(false)}
                className="w-9 h-9 rounded-xl border border-[#D5CBB8] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {attrDateMode === 'CALENDAR' ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold uppercase text-[#8C7330]">Diciembre de 2026</p>
                  <span className="text-[11px] font-bold text-[#1D56F0] dark:text-[#F6C700]">
                    {attrDurationDays > 1
                      ? `Duración automática: ${attrDurationDays} días`
                      : 'Tour de 1 día'}
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
                  {['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'].map((d) => (
                    <span key={d} className="text-[10px] font-bold text-[#7B8694]">
                      {d}
                    </span>
                  ))}
                  {Array.from({ length: 24 }, (_, i) => i + 6).map((day) => {
                    const isStart = day === attrStartDay;
                    const isEnd = attrDurationDays > 1 && day === attrEndDay;
                    const inSpan =
                      attrDurationDays > 1 && day > attrStartDay && day < attrEndDay;
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => setAttrStartDay(day)}
                        className={`h-10 rounded-xl font-mono-tabular font-bold transition-colors ${
                          isStart || isEnd
                            ? 'bg-[#1D56F0] text-white'
                            : inSpan
                            ? 'bg-[#1D56F0]/18 text-[#041E42] dark:text-white'
                            : 'hover:bg-[#FAF7F0] dark:hover:bg-white/10'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <p className="text-xs font-bold mb-2">Flexibilidad de salida</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'exact', label: 'Fecha exacta' },
                        { id: '1', label: '± 1 día' },
                        { id: '2', label: '± 2 días' },
                        { id: '3', label: '± 3 días' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAttrFlexDelta(opt.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                          attrFlexDelta === opt.id
                            ? 'border-[#1D56F0] bg-[#1D56F0]/10 text-[#1D56F0] dark:border-[#F6C700] dark:text-[#F6C700]'
                            : 'border-[#D5CBB8] dark:border-white/15'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <p className="font-extrabold text-sm">¿En qué mes prefieres viajar a Cusco?</p>
                <div className="grid grid-cols-3 gap-2">
                  {['Dic 2026', 'Ene 2027', 'Feb 2027'].map((m) => {
                    const active = attrFlexMonths.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setAttrFlexMonths((prev) =>
                            prev.includes(m)
                              ? prev.length > 1
                                ? prev.filter((x) => x !== m)
                                : prev
                              : [...prev, m].slice(0, 3)
                          )
                        }
                        className={`p-3 rounded-xl border text-center font-bold ${
                          active
                            ? 'border-[#1D56F0] bg-[#1D56F0]/10 text-[#1D56F0]'
                            : 'border-[#D5CBB8] dark:border-white/15'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setAttrDateModalOpen(false)}
              className="w-full min-h-[46px] rounded-xl bg-[#1D56F0] hover:bg-[#1647CC] text-white text-sm font-extrabold"
            >
              Hecho · Confirmar fecha
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL UNIFICADO DE RESERVA & PAGO LA CHUSPA                           */}
      {/* ===================================================================== */}
      {checkoutItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar reserva turística"
          className="fixed inset-0 z-[1380] bg-slate-950/78 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl chuspa-paper-card p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto sf-fly-left ${
              closingCheckoutAnim === 'out-left'
                ? 'sf-fly-out-left'
                : closingCheckoutAnim === 'out-right'
                ? 'sf-fly-out-right'
                : ''
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#8C7330] dark:text-[#F6C700]">
                  Confirmación de Reserva · La Chuspa
                </span>
                <h3 className="font-display text-2xl font-bold text-[#041E42] dark:text-white leading-snug">
                  {checkoutItem.title}
                </h3>
                <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">{checkoutItem.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  playArcadeMenuWhoosh();
                  setClosingCheckoutAnim('out-left');
                  window.setTimeout(() => {
                    setClosingCheckoutAnim('idle');
                    setCheckoutItem(null);
                  }, 220);
                }}
                className="w-10 h-10 rounded-xl border border-[#D5CBB8] dark:border-white/15 flex items-center justify-center shrink-0 sf-arcade-btn"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#141E16] border border-[#E2D9C6] dark:border-white/10 p-3.5 space-y-1.5 text-xs">
              {checkoutItem.summaryLines.map((line) => (
                <div key={line.label} className="flex justify-between gap-2">
                  <span className="text-[#4F5B69] dark:text-[#C8CFC4]">{line.label}</span>
                  <span className="font-bold text-[#041E42] dark:text-white text-right">{line.value}</span>
                </div>
              ))}
              <div className="flex justify-between pt-2 border-t border-[#D5CBB8] dark:border-white/10 text-base font-black text-[#041E42] dark:text-[#F6C700]">
                <span>Total</span>
                <span className="font-mono-tabular">{formatPen(checkoutItem.amountPen)}</span>
              </div>
            </div>

            {checkoutError && (
              <div className="rounded-xl border border-rose-400/50 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                {checkoutError}
              </div>
            )}

            <form onSubmit={handleConfirmBookingOrder} className="space-y-3.5">
              <PassengersManifestSection
                passengers={checkoutPassengers}
                onChange={setCheckoutPassengers}
                customerDoc={customerDoc}
                onRequestIdentityGate={onRequestIdentityGate}
                title={checkoutItem.paxTitle || 'Titular y Pasajeros (Pax 1 automático)'}
                itemNoun="Pax"
                allowAddRemove={checkoutItem.allowAddPax}
                maxExtra={12}
                minCount={1}
              />

              {checkoutItem.allowPayAtProperty && (
                <label className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs cursor-pointer">
                  <div>
                    <p className="font-extrabold text-[#15803D] dark:text-[#4ADE80]">
                      Reserva ahora, paga en el alojamiento
                    </p>
                    <p className="text-[#4F5B69] dark:text-[#C8CFC4]">
                      Sin pago por adelantado · Confirmación con PIN garantizado
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={payAtPropertyChoice}
                    onChange={(e) => setPayAtPropertyChoice(e.target.checked)}
                    className="w-5 h-5 accent-[#16A34A]"
                  />
                </label>
              )}

              {!payAtPropertyChoice && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                    {(['Yape', 'Plin', 'TAPP', 'Efectivo', 'Tarjeta'] as MetodoPago[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMetodoPago(m)}
                        className={`min-h-[40px] rounded-xl text-xs font-bold border ${
                          metodoPago === m
                            ? 'bg-[#041E42] text-[#F6C700] border-[#041E42]'
                            : 'border-[#D5CBB8] dark:border-white/15'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <YapePlinTransferCheckoutBox
                    metodoPago={metodoPago}
                    amountCentavos={Math.round(checkoutItem.amountPen * 100)}
                    negocioNombre="La Chuspa Travel Cusco"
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
              )}

              <button
                type="submit"
                disabled={submittingCheckout}
                className="w-full min-h-[48px] rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-sm font-extrabold uppercase tracking-wider disabled:opacity-45 sf-arcade-btn"
              >
                {submittingCheckout
                  ? 'Confirmando reserva...'
                  : payAtPropertyChoice
                  ? 'Confirmar Reserva (Pagar al llegar)'
                  : `Pagar ${formatPen(checkoutItem.amountPen)} y Confirmar`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* POPUP CARRUSEL CON FOTOS SUPERPUESTAS (AMPLIACIÓN FULLSCREEN)         */}
      {/* ===================================================================== */}
      <AnimatePresence>
        {photoPopup && (() => {
          const total = photoPopup.photos.length;
          const activeIdx = ((photoPopup.index % total) + total) % total;
          const prevIdx = (activeIdx - 1 + total) % total;
          const nextIdx = (activeIdx + 1) % total;
          return (
            <motion.div
              key="chuspa-photo-popup"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              role="dialog"
              aria-modal="true"
              aria-label={`Galería de ${photoPopup.title}`}
              onClick={() => setPhotoPopup(null)}
              className="fixed inset-0 z-[1350] bg-slate-950/95 flex flex-col justify-between p-4 sm:p-6 overflow-hidden"
            >
              {/* Barra superior */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="max-w-5xl w-full mx-auto flex items-center justify-between gap-3 text-white"
              >
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#F6C700]">
                    Galería La Chuspa · {activeIdx + 1} / {total}
                  </p>
                  <h3 className="font-display text-lg sm:text-2xl font-bold truncate">
                    {photoPopup.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPhotoPopup(null)}
                  aria-label="Cerrar galería"
                  className="w-11 h-11 rounded-full bg-white/12 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Escenario 3D de tarjetas/fotos superpuestas */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative flex-1 max-w-5xl w-full mx-auto flex items-center justify-center my-3 select-none"
              >
                {total > 1 && (
                  <motion.button
                    type="button"
                    key={`prev-${prevIdx}`}
                    onClick={() =>
                      setPhotoPopup((p) => (p ? { ...p, index: prevIdx } : null))
                    }
                    initial={{ opacity: 0, x: -40 }}
                    animate={{ opacity: 0.55, x: 0 }}
                    className="hidden sm:block absolute left-2 md:left-6 w-56 md:w-72 h-52 md:h-64 rounded-2xl overflow-hidden border border-white/25 shadow-xl -rotate-6 scale-90 z-10 cursor-pointer hover:opacity-80 transition-opacity"
                  >
                    <img
                      src={photoPopup.photos[prevIdx]}
                      alt={`${photoPopup.title} previa`}
                      className="w-full h-full object-cover"
                    />
                  </motion.button>
                )}

                {total > 1 && (
                  <motion.button
                    type="button"
                    key={`next-${nextIdx}`}
                    onClick={() =>
                      setPhotoPopup((p) => (p ? { ...p, index: nextIdx } : null))
                    }
                    initial={{ opacity: 0, x: 40 }}
                    animate={{ opacity: 0.55, x: 0 }}
                    className="hidden sm:block absolute right-2 md:right-6 w-56 md:w-72 h-52 md:h-64 rounded-2xl overflow-hidden border border-white/25 shadow-xl rotate-6 scale-90 z-10 cursor-pointer hover:opacity-80 transition-opacity"
                  >
                    <img
                      src={photoPopup.photos[nextIdx]}
                      alt={`${photoPopup.title} siguiente`}
                      className="w-full h-full object-cover"
                    />
                  </motion.button>
                )}

                <motion.div
                  key={`active-${activeIdx}`}
                  initial={{ opacity: 0, scale: 0.92, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                  className="relative z-20 w-full max-w-2xl h-[54vh] sm:h-[62vh] rounded-3xl overflow-hidden border-2 border-[#F6C700] shadow-[0_28px_70px_rgba(0,0,0,0.85)] bg-black"
                >
                  <img
                    src={photoPopup.photos[activeIdx]}
                    alt={`${photoPopup.title} ${activeIdx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  {total > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setPhotoPopup((p) => (p ? { ...p, index: prevIdx } : null))
                        }
                        aria-label="Foto anterior"
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/65 hover:bg-black/85 text-white border border-white/25 flex items-center justify-center"
                      >
                        <ChevronLeft className="w-6 h-6" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPhotoPopup((p) => (p ? { ...p, index: nextIdx } : null))
                        }
                        aria-label="Siguiente foto"
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/65 hover:bg-black/85 text-white border border-white/25 flex items-center justify-center"
                      >
                        <ChevronRight className="w-6 h-6" />
                      </button>
                    </>
                  )}
                </motion.div>
              </div>

              {/* Tira inferior de miniaturas */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="max-w-4xl w-full mx-auto flex items-center justify-center gap-2 overflow-x-auto pb-1 chuspa-edge-scroll"
              >
                {photoPopup.photos.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() =>
                      setPhotoPopup((p) => (p ? { ...p, index: idx } : null))
                    }
                    className={`w-16 h-12 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                      idx === activeIdx
                        ? 'border-[#F6C700] scale-105 shadow-md'
                        : 'border-white/25 opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* MODAL CALENDARIO BOOKING REUTILIZABLE (VUELOS / COCHES / PAQUETES / TRASLADOS) */}
      {bookingCalModal && (() => {
        const currentIso =
          bookingCalModal.target === 'FLIGHT_DEPART'
            ? flightDepartDate
            : bookingCalModal.target === 'FLIGHT_RETURN'
            ? flightReturnDate
            : bookingCalModal.target === 'CAR_PICKUP'
            ? carPickupDate
            : bookingCalModal.target === 'CAR_RETURN'
            ? carReturnDate
            : bookingCalModal.target === 'PKG_START'
            ? pkgStartDate
            : bookingCalModal.target === 'TRANSFER_OUT'
            ? transferDate
            : transferReturnDate;

        const yearMonth = bookingCalModal.monthIdx === 0 ? '2026-12' : '2027-01';
        const daysList =
          bookingCalModal.monthIdx === 0
            ? Array.from({ length: 26 }, (_, i) => i + 6)
            : Array.from({ length: 28 }, (_, i) => i + 1);

        const applyPickedIso = (iso: string) => {
          playArcadeMenuConfirm();
          switch (bookingCalModal.target) {
            case 'FLIGHT_DEPART':
              setFlightDepartDate(iso);
              break;
            case 'FLIGHT_RETURN':
              setFlightReturnDate(iso);
              break;
            case 'CAR_PICKUP':
              setCarPickupDate(iso);
              break;
            case 'CAR_RETURN':
              setCarReturnDate(iso);
              break;
            case 'PKG_START':
              setPkgStartDate(iso);
              break;
            case 'TRANSFER_OUT':
              setTransferDate(iso);
              break;
            case 'TRANSFER_RETURN':
              setTransferReturnDate(iso);
              break;
          }
          setBookingCalModal(null);
        };

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={bookingCalModal.title}
            className="fixed inset-0 z-[1390] bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setBookingCalModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl chuspa-paper-card p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#E2D9C6] dark:border-white/10 pb-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8C7330] dark:text-[#F6C700]">
                    Calendario Booking La Chuspa
                  </span>
                  <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-white">
                    {bookingCalModal.title}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setBookingCalModal(null)}
                  className="w-9 h-9 rounded-xl border border-[#D5CBB8] dark:border-white/15 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(['Diciembre 2026', 'Enero 2027'] as const).map((mLabel, mIdx) => (
                  <button
                    key={mLabel}
                    type="button"
                    onClick={() =>
                      setBookingCalModal((prev) =>
                        prev ? { ...prev, monthIdx: mIdx as 0 | 1 } : null
                      )
                    }
                    className={`min-h-[38px] rounded-xl text-xs font-extrabold border ${
                      bookingCalModal.monthIdx === mIdx
                        ? 'bg-[#041E42] text-[#F6C700] border-[#041E42]'
                        : 'border-[#D5CBB8] dark:border-white/15'
                    }`}
                  >
                    {mLabel}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
                {['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'].map((d) => (
                  <span key={d} className="text-[10px] font-bold text-[#7B8694]">
                    {d}
                  </span>
                ))}
                {daysList.map((day) => {
                  const iso = `${yearMonth}-${String(day).padStart(2, '0')}`;
                  const isSel = currentIso === iso;
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => applyPickedIso(iso)}
                      className={`h-10 rounded-xl font-mono-tabular font-bold transition-colors ${
                        isSel
                          ? 'bg-[#1D56F0] text-white'
                          : 'hover:bg-[#FAF7F0] dark:hover:bg-white/10'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
