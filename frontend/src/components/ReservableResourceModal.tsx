import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  BadgeCheck,
  BedDouble,
  Bus,
  Calendar,
  Camera,
  CarFront,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Eye,
  Hotel,
  Lock,
  MapPin,
  Maximize2,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  Users,
  Utensils,
  Wifi,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { resolveHotelRoomPhotos } from '../lib/hotelCatalogMedia.ts';
import { isValidApprovalCode, isValidPeruYapePhone } from '../lib/mercadopago.ts';
import { emitCenterNotification } from '../lib/notifications.ts';
import {
  playArcadeMenuConfirm,
  playArcadeMenuWhoosh,
} from '../lib/notificationSounds.ts';
import {
  generateRoomsForHotel,
  generateSeatsForVehicle,
  generateSlotsForService,
  ROOM_TYPE_FILTER_LABELS,
  type RoomTypeFilter,
} from '../lib/reservableUnits.ts';
import {
  formatSoles,
  type DirectorioNegocio,
  type MetodoPago,
  type PedidoPublico,
  type ReservableUnit,
  type RoomItem,
  type SeatItem,
  type ServiceSlotItem,
  type SharedCustomerDoc,
} from '../types.ts';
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

export interface ReservableResourceModalProps {
  unit: ReservableUnit | null;
  initialRoomFilter?: RoomTypeFilter;
  preselectedRoomId?: string | null;
  dateLabel: string;
  shiftLabel: string;
  customerDoc: SharedCustomerDoc | null;
  defaultName: string;
  defaultPhone: string;
  directorio: DirectorioNegocio[];
  speakReplies?: boolean;
  onClose: () => void;
  onRequestIdentityGate?: () => void;
  onUnitUpdated: (updated: ReservableUnit) => void;
  onOrderCreated: (pedido: PedidoPublico, pin: string) => void;
}

const METODOS: MetodoPago[] = ['Yape', 'Plin', 'TAPP', 'Tarjeta', 'Efectivo'];

export const ReservableResourceModal: React.FC<ReservableResourceModalProps> = ({
  unit,
  initialRoomFilter = 'all',
  preselectedRoomId = null,
  dateLabel,
  shiftLabel,
  customerDoc,
  defaultName,
  defaultPhone,
  directorio,
  speakReplies = false,
  onClose,
  onRequestIdentityGate,
  onUnitUpdated,
  onOrderCreated,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [fullVehicleMode, setFullVehicleMode] = useState(false);
  const [nights, setNights] = useState(2);
  const [checkInDay, setCheckInDay] = useState(7);
  const [checkOutDay, setCheckOutDay] = useState(9);
  const [hotelCalOpen, setHotelCalOpen] = useState(false);
  const [guests, setGuests] = useState(1);

  // Booking.com hotel catalog state
  const [roomFilter, setRoomFilter] = useState<RoomTypeFilter>(initialRoomFilter);
  const [inspectedRoomId, setInspectedRoomId] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);

  const [passengers, setPassengers] = useState<PassengerEntry[]>(() =>
    syncPassengersWithLabels(
      [],
      ['Titular Principal'],
      customerDoc,
      defaultName,
      defaultPhone
    )
  );
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('Yape');
  const [pagoPhone, setPagoPhone] = useState('');
  const [pagoCode, setPagoCode] = useState('');
  const [payerTappId, setPayerTappId] = useState('');
  const [transferConfirmed, setTransferConfirmed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [closingAnim, setClosingAnim] = useState<'idle' | 'out-left' | 'out-right'>('idle');
  const [confirmedReceipt, setConfirmedReceipt] = useState<{
    codigo: string;
    pin: string;
    labels: string[];
    totalSoles: number;
    pedido: PedidoPublico;
    pasajeros: PassengerEntry[];
  } | null>(null);

  const triggerFlyOutClose = (dir: 'out-left' | 'out-right', afterCb: () => void) => {
    playArcadeMenuWhoosh();
    setClosingAnim(dir);
    window.setTimeout(() => {
      setClosingAnim('idle');
      afterCb();
    }, 230);
  };

  useEffect(() => {
    setRoomFilter(initialRoomFilter);
    setFullVehicleMode(false);
    setCheckInDay(7);
    setCheckOutDay(9);
    setNights(2);
    setHotelCalOpen(false);
    setGuests(1);
    setErrorMsg(null);
    setConfirmedReceipt(null);
    setClosingAnim('idle');
    setPhotoIndex(0);

    if (unit?.type === 'hotel' && unit.rooms && unit.rooms.length > 0) {
      const targetRooms =
        initialRoomFilter !== 'all'
          ? unit.rooms.filter((r) => r.roomType === initialRoomFilter)
          : unit.rooms;
      const firstAvail =
        (preselectedRoomId && unit.rooms.find((r) => r.id === preselectedRoomId && r.status === 'available')) ||
        targetRooms.find((r) => r.status === 'available') ||
        targetRooms[0] ||
        unit.rooms[0];
      setInspectedRoomId(firstAvail?.id || null);
      if (preselectedRoomId && firstAvail && firstAvail.id === preselectedRoomId && firstAvail.status === 'available') {
        setSelectedIds([firstAvail.id]);
      } else {
        setSelectedIds([]);
      }
    } else {
      setInspectedRoomId(null);
      setSelectedIds([]);
    }
  }, [unit?.id, initialRoomFilter, preselectedRoomId]);

  const paxLabels = useMemo(() => {
    if (!unit) return ['Titular Principal'];
    const veh = unit.type === 'sprinter' || unit.type === 'van' || unit.type === 'bus';
    if (veh) {
      if (fullVehicleMode) {
        return ['Titular (Vehículo Completo)'];
      }
      if (selectedIds.length > 0) {
        const seatList = unit.seats || [];
        return selectedIds.map((id) => {
          const found = seatList.find((s) => s.id === id);
          const num = found?.seatNumber || id.replace('seat-', '');
          return `Asiento #${num}`;
        });
      }
      return ['Titular Principal'];
    }
    if (unit.type === 'hotel') {
      const count = Math.max(1, guests, selectedIds.length);
      return Array.from({ length: count }, (_, i) =>
        i === 0 ? 'Huésped Titular' : `Huésped ${i + 1}`
      );
    }
    return Array.from({ length: Math.max(1, guests) }, (_, i) =>
      i === 0 ? 'Participante Titular' : `Participante ${i + 1}`
    );
  }, [unit?.id, unit?.type, unit?.seats, fullVehicleMode, selectedIds, guests]);

  const paxLabelsKey = paxLabels.join('|');
  useEffect(() => {
    setPassengers((prev) => {
      if (fullVehicleMode && prev.length > 1) {
        return syncPassengersWithLabels(
          prev,
          prev.map((_, idx) => (idx === 0 ? 'Titular (Vehículo Completo)' : `Pasajero ${idx + 1}`)),
          customerDoc,
          defaultName,
          defaultPhone
        );
      }
      return syncPassengersWithLabels(prev, paxLabels, customerDoc, defaultName, defaultPhone);
    });
  }, [
    unit?.id,
    paxLabelsKey,
    fullVehicleMode,
    customerDoc?.nombre,
    customerDoc?.numero,
    customerDoc?.tipo,
    customerDoc?.whatsapp,
    customerDoc?.verificado,
    defaultName,
    defaultPhone,
  ]);

  useEffect(() => {
    const rawPhone = customerDoc?.whatsapp || passengers[0]?.telefono || defaultPhone || '';
    if (rawPhone) {
      const digits = rawPhone.replace(/\D/g, '');
      const localNine = digits.length >= 9 ? digits.slice(-9) : '';
      if (/^9\d{8}$/.test(localNine)) {
        setPagoPhone((prev) => prev || localNine);
        setPayerTappId((prev) => prev || localNine);
      }
    }
  }, [customerDoc?.whatsapp, defaultPhone, passengers]);

  const negocioPagoConfig = useMemo<NegocioPagoInfo | null>(() => {
    if (!unit) return null;
    const biz = directorio.find((b) => String(b.id) === String(unit.businessId));
    if (!biz) return null;
    return {
      mp_public_key: biz.mp_public_key,
      mp_yape_configurado: biz.mp_yape_configurado,
      yape_numero: biz.yape_numero || '984000100',
      plin_numero: biz.plin_numero || '984000100',
      banco_nombre: biz.banco_nombre,
      banco_titular: biz.banco_titular,
      banco_cuenta: biz.banco_cuenta,
      banco_cci: biz.banco_cci,
      tapp_id: biz.tapp_id,
      tapp_tipo_id: biz.tapp_tipo_id,
      tapp_verificado_bcrp: biz.tapp_verificado_bcrp,
      tapp_proveedor_acceso: biz.tapp_proveedor_acceso,
      tapp_configurado: biz.tapp_configurado,
    };
  }, [unit, directorio]);

  if (!unit) return null;

  const isVehicle = unit.type === 'sprinter' || unit.type === 'van' || unit.type === 'bus';
  const seats =
    unit.seats && unit.seats.length > 0
      ? unit.seats
      : isVehicle
      ? generateSeatsForVehicle(
          unit.type as 'sprinter' | 'van' | 'bus',
          unit.capacity || (unit.type === 'bus' ? 24 : unit.type === 'sprinter' ? 15 : 9),
          unit.priceFrom > 0 ? unit.priceFrom : 35,
          unit.isAvailable ? [1] : [1, 2, 3]
        )
      : [];
  const rooms =
    unit.rooms && unit.rooms.length > 0
      ? unit.rooms
      : unit.type === 'hotel'
      ? generateRoomsForHotel(unit.priceFrom > 0 ? unit.priceFrom : 220)
      : [];
  const slots =
    unit.serviceSlots && unit.serviceSlots.length > 0
      ? unit.serviceSlots
      : !isVehicle && unit.type !== 'hotel'
      ? generateSlotsForService(unit.priceFrom > 0 ? unit.priceFrom : 65)
      : [];
  const anySeatOccupied = seats.some((s) => s.status === 'occupied');

  const visibleRooms =
    roomFilter === 'all' ? rooms : rooms.filter((r) => r.roomType === roomFilter);

  const inspectedRoom =
    rooms.find((r) => r.id === inspectedRoomId) || visibleRooms[0] || rooms[0] || null;
  const inspectedPhotos = inspectedRoom
    ? resolveHotelRoomPhotos(inspectedRoom, unit.zone)
    : [];
  const activePhoto =
    inspectedPhotos[photoIndex % Math.max(1, inspectedPhotos.length)] || inspectedPhotos[0];

  const toggleItemId = (id: string, multi: boolean) => {
    playArcadeMenuConfirm();
    setFullVehicleMode(false);
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      return multi ? [...prev, id] : [id];
    });
  };

  const selectInspectedRoomForGallery = (room: RoomItem) => {
    playArcadeMenuConfirm();
    setInspectedRoomId(room.id);
    setPhotoIndex(0);
  };

  const subtotalSoles = (() => {
    if (isVehicle) {
      if (fullVehicleMode) {
        return (
          unit.fullVehiclePrice ||
          Number(seats.reduce((acc, s) => acc + s.price, 0).toFixed(2))
        );
      }
      return seats
        .filter((s) => selectedIds.includes(s.id))
        .reduce((acc, s) => acc + s.price, 0);
    }
    if (unit.type === 'hotel') {
      return (
        rooms
          .filter((r) => selectedIds.includes(r.id))
          .reduce((acc, r) => acc + r.price, 0) * nights
      );
    }
    return (
      slots
        .filter((sl) => selectedIds.includes(sl.id))
        .reduce((acc, sl) => acc + sl.price, 0) * guests
    );
  })();

  const hasSelection = fullVehicleMode || selectedIds.length > 0;
  const isDocValid = Boolean(customerDoc?.verificado);

  async function handleConfirmReservation(e: React.FormEvent) {
    e.preventDefault();
    if (!unit) return;
    setErrorMsg(null);

    const pax1 = passengers[0];
    const clienteNombre = (pax1?.nombre || customerDoc?.nombre || defaultName || '').trim();
    const clienteTelefono = (pax1?.telefono || customerDoc?.whatsapp || defaultPhone || '').trim();

    if (!isDocValid || !customerDoc) {
      setErrorMsg('Valida tu DNI, RUC o Pasaporte antes de confirmar la reserva.');
      onRequestIdentityGate?.();
      return;
    }
    if (!hasSelection) {
      setErrorMsg(
        isVehicle
          ? 'Selecciona al menos un asiento libre o activa Vehículo Completo.'
          : unit.type === 'hotel'
          ? 'Selecciona una habitación disponible.'
          : 'Selecciona un turno disponible.'
      );
      return;
    }
    const manifestError = validatePassengersManifest(passengers, { requireExtraDocs: true });
    if (manifestError) {
      setErrorMsg(manifestError);
      return;
    }
    if (clienteNombre.length < 2) {
      setErrorMsg('Ingresa el nombre del titular de la reserva (Pax 1).');
      return;
    }
    if (clienteTelefono.length < 6) {
      setErrorMsg('Ingresa un número WhatsApp válido en Pax 1.');
      return;
    }
    if (metodoPago === 'Yape' || metodoPago === 'Plin') {
      if (pagoPhone.trim() && !isValidPeruYapePhone(pagoPhone)) {
        setErrorMsg('El celular Yape/Plin debe tener 9 dígitos iniciando en 9.');
        return;
      }
      if (pagoCode.trim() && !isValidApprovalCode(pagoCode)) {
        setErrorMsg('El código de aprobación debe tener 6 dígitos.');
        return;
      }
    }
    if (metodoPago === 'Tarjeta' && !transferConfirmed) {
      setErrorMsg('Marca la confirmación de transferencia o tarjeta antes de continuar.');
      return;
    }

    setSubmitting(true);
    try {
      const bookingMode = isVehicle
        ? fullVehicleMode
          ? 'full_vehicle'
          : 'seats'
        : unit.type === 'hotel'
        ? 'rooms'
        : 'slots';

      const effectiveDateLabel =
        unit.type === 'hotel'
          ? `${checkInDay} dic – ${checkOutDay} dic 2026 (${nights} noches)`
          : dateLabel;

      const res = await apiFetch<{
        pedido: PedidoPublico;
        cliente_pin: string;
        unit: ReservableUnit;
        reserved_labels: string[];
      }>('/api/public/reservables/reservar', {
        method: 'POST',
        body: {
          unit_id: unit.id,
          business_id: Number(unit.businessId) || undefined,
          unit_type: unit.type,
          source_route_id: unit.sourceRouteId || undefined,
          source_service_id: unit.sourceServiceId || undefined,
          unit_snapshot: {
            id: unit.id,
            businessId: unit.businessId,
            businessName: unit.businessName,
            name: unit.name,
            type: unit.type,
            model: unit.model,
            plate: unit.plate,
            zone: unit.zone,
            lat: unit.lat,
            lng: unit.lng,
            capacity: unit.capacity,
            priceFrom: unit.priceFrom,
            fullVehiclePrice: unit.fullVehiclePrice,
            shift: unit.shift,
            shiftLabel: unit.shiftLabel,
            rubro: unit.rubro,
            sourceRouteId: unit.sourceRouteId,
            sourceServiceId: unit.sourceServiceId,
          },
          booking_mode: bookingMode,
          selected_item_ids: selectedIds,
          nights,
          guests,
          date_label: effectiveDateLabel,
          shift_label: shiftLabel,
          metodo_pago: metodoPago,
          pago_telefono: pagoPhone.trim() || undefined,
          pago_codigo_aprobacion: pagoCode.trim() || undefined,
          cliente_nombre: clienteNombre,
          cliente_telefono: clienteTelefono,
          cliente_documento_tipo: pax1?.docTipo || customerDoc.tipo,
          cliente_documento_numero: pax1?.docNumero || customerDoc.numero,
          cliente_documento_verificado: true,
          cliente_direccion_fiscal: customerDoc.direccionFiscal || undefined,
          pasajeros: toApiPassengersPayload(passengers),
        },
      });

      onUnitUpdated(res.unit);
      setConfirmedReceipt({
        codigo: res.pedido.codigo,
        pin: res.cliente_pin,
        labels: res.reserved_labels || [],
        totalSoles: (res.pedido.monto_centavos || 0) / 100,
        pedido: res.pedido,
        pasajeros: [...passengers],
      });

      emitCenterNotification({
        id: `reservable-ok-${res.pedido.codigo}`,
        sender: unit.businessName || unit.name,
        title: `Reserva Confirmada · ${res.pedido.codigo}`,
        subtitle: `${unit.name} · PIN ${res.cliente_pin}`,
        detail: `${(res.reserved_labels || []).join(', ')} (${dateLabel}) · ${passengers.length} pax · ${formatSoles(
          res.pedido.monto_centavos
        )}`,
        tone: 'success',
        placement: 'top',
        sound: metodoPago === 'Efectivo' ? 'whatsapp' : 'payment',
        speakText: speakReplies
          ? `Reserva confirmada en ${unit.name}. Tu código es ${res.pedido.codigo} y tu PIN ${res.cliente_pin
              .split('')
              .join(' ')}.`
          : undefined,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const isTimeout = /timed out|signal timed out|timeout|aborted/i.test(rawMsg);
      setErrorMsg(
        isTimeout
          ? 'Tiempo de espera agotado al conectar con el servidor. Toca confirmar nuevamente.'
          : rawMsg || 'No se pudo completar la reserva'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const renderSeatButton = (seat: SeatItem) => {
    const isOcc = seat.status === 'occupied';
    const isSel = !fullVehicleMode && selectedIds.includes(seat.id);
    return (
      <button
        key={seat.id}
        type="button"
        disabled={isOcc}
        onClick={() => toggleItemId(seat.id, true)}
        title={`${seat.label} · S/ ${seat.price}`}
        className={`min-h-[48px] px-1.5 py-1.5 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-0.5 sf-arcade-btn ${
          isOcc
            ? 'bg-[#ECE6DA] dark:bg-[#1E2820] border-[#D5CBB8] dark:border-white/10 text-[#7B8694] cursor-not-allowed'
            : fullVehicleMode || isSel
            ? 'bg-[#F6C700] border-[#041E42] text-[#041E42] scale-[1.03] shadow-md font-black'
            : 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 dark:border-emerald-500/45 text-[#15803D] dark:text-[#4ADE80] hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
        }`}
      >
        <span className="font-mono-tabular text-xs font-extrabold leading-none flex items-center gap-0.5">
          {isOcc ? <Lock className="w-3 h-3" /> : isSel || fullVehicleMode ? <Check className="w-3 h-3" /> : null}
          #{seat.seatNumber || seat.id.replace('seat-', '')}
        </span>
        <span className="text-[9px] font-bold leading-none opacity-85 font-mono-tabular">
          {isOcc ? 'Ocup.' : `S/ ${seat.price}`}
        </span>
      </button>
    );
  };

  const renderVehicleCroquis = () => {
    const seat1 = seats[0];
    const bodySeats = seats.slice(1);
    const isBus = unit.type === 'bus';

    const hasRearBench = !isBus && seats.length >= 11;
    const middleSeats = hasRearBench ? bodySeats.slice(0, bodySeats.length - 4) : bodySeats;
    const rearBenchSeats = hasRearBench ? bodySeats.slice(bodySeats.length - 4) : [];

    const rowSize = isBus ? 4 : 3;
    const rows: SeatItem[][] = [];
    for (let i = 0; i < middleSeats.length; i += rowSize) {
      rows.push(middleSeats.slice(i, i + rowSize));
    }

    return (
      <div className="rounded-3xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#8C7330] dark:text-[#C8AE5E]">
              Croquis de Cabina · {unit.capacity} asientos
            </span>
            <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
              {unit.model || unit.name} {unit.plate ? `· Placa ${unit.plate}` : ''}
            </p>
          </div>
          <button
            type="button"
            disabled={anySeatOccupied}
            onClick={() => {
              playArcadeMenuConfirm();
              setSelectedIds([]);
              setFullVehicleMode((v) => !v);
            }}
            className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-extrabold transition-all sf-arcade-btn ${
              anySeatOccupied
                ? 'opacity-50 cursor-not-allowed bg-white/50 dark:bg-white/5 border-[#D5CBB8] dark:border-white/10 text-[#7B8694]'
                : fullVehicleMode
                ? 'bg-[#041E42] border-[#F6C700] text-[#F6C700] shadow-md'
                : 'bg-white dark:bg-[#1B271D] border-[#C8AE5E] text-[#041E42] dark:text-[#F5F2E9] hover:border-[#041E42]'
            }`}
          >
            {anySeatOccupied
              ? 'Privado no disp. (hay ocupados)'
              : fullVehicleMode
              ? '✓ Vehículo Completo Seleccionado'
              : `Reservar Vehículo Completo (S/ ${(unit.fullVehiclePrice || unit.priceFrom * unit.capacity).toFixed(0)})`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
          <span className="flex items-center gap-1.5 text-[#15803D] dark:text-[#4ADE80]">
            <span className="w-3 h-3 rounded-sm bg-emerald-100 border border-emerald-500" /> Libre
          </span>
          <span className="flex items-center gap-1.5 text-[#8C7330] dark:text-[#F6C700]">
            <span className="w-3 h-3 rounded-sm bg-[#F6C700] border border-[#041E42]" /> Seleccionado
          </span>
          <span className="flex items-center gap-1.5 text-[#7B8694]">
            <span className="w-3 h-3 rounded-sm bg-[#ECE6DA] dark:bg-[#1E2820] border border-[#D5CBB8]" /> Ocupado
          </span>
        </div>

        <div className="max-w-sm mx-auto rounded-3xl border-2 border-[#D5CBB8] dark:border-[#C8AE5E]/35 bg-white dark:bg-[#141E16] p-4 space-y-2.5 shadow-inner">
          <div className="grid grid-cols-4 gap-2 pb-2.5 border-b border-dashed border-[#D5CBB8] dark:border-white/15">
            <div className="col-span-2 min-h-[48px] rounded-xl bg-[#EFE9DA] dark:bg-[#1F2D21] border border-[#D5CBB8] dark:border-white/15 flex items-center justify-center text-[11px] font-extrabold text-[#4F5B69] dark:text-[#C8CFC4]">
              Chofer / Guía
            </div>
            <div className="flex items-center justify-center text-[10px] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
              Puerta
            </div>
            {seat1 && renderSeatButton(seat1)}
          </div>

          {rows.map((row, rIdx) =>
            isBus ? (
              <div key={rIdx} className="grid grid-cols-5 gap-1.5 items-center">
                {row.slice(0, 2).map((s) => renderSeatButton(s))}
                <div className="text-center text-[8px] font-extrabold tracking-widest text-[#8C7330]/70 dark:text-[#C8AE5E]/60">
                  PAS.
                </div>
                {row.slice(2, 4).map((s) => renderSeatButton(s))}
              </div>
            ) : (
              <div key={rIdx} className="grid grid-cols-4 gap-2 items-center">
                {row[0] ? renderSeatButton(row[0]) : <div />}
                <div className="text-center text-[9px] font-extrabold tracking-widest text-[#8C7330]/70 dark:text-[#C8AE5E]/60">
                  PASILLO
                </div>
                {row[1] ? renderSeatButton(row[1]) : <div />}
                {row[2] ? renderSeatButton(row[2]) : <div />}
              </div>
            )
          )}

          {rearBenchSeats.length > 0 && (
            <div className="grid grid-cols-4 gap-2 pt-2.5 border-t border-dashed border-[#D5CBB8] dark:border-white/15">
              {rearBenchSeats.map((s) => renderSeatButton(s))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderBookingHotelCatalog = () => {
    const score = ((unit.rating || 4.9) * 2).toFixed(1);
    const inspectedOcc = inspectedRoom?.status === 'occupied';
    const inspectedSelected = inspectedRoom ? selectedIds.includes(inspectedRoom.id) : false;

    return (
      <div className="space-y-4">
        {/* Franja estilo Booking.com: Puntaje + Destacados del Hotel + Noches */}
        <div className="rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="px-2.5 py-1.5 rounded-xl rounded-bl-sm bg-[#003580] text-white font-mono-tabular text-sm font-black shrink-0 shadow-xs">
                {score}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1">
                  <span>Fantástico ·</span>
                  <span className="text-[#8C7330] dark:text-[#F6C700] inline-flex items-center gap-0.5">
                    <Star className="w-3.5 h-3.5 fill-current" />
                    {(unit.rating || 4.9).toFixed(1)}
                  </span>
                </p>
                <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4] truncate flex items-center gap-1">
                  <MapPin className="w-3 h-3 shrink-0" />
                  {unit.zone || 'Cusco Centro'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setHotelCalOpen(true)}
                className="flex items-center gap-1.5 bg-[#FFFDF2] dark:bg-[#141E16] border-2 border-[#1D56F0] dark:border-[#F6C700] rounded-xl px-3 py-1.5 text-xs font-extrabold text-[#041E42] dark:text-[#F6C700] sf-arcade-btn"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>{checkInDay} dic – {checkOutDay} dic ({nights}n)</span>
              </button>
              <div className="flex items-center gap-1.5 bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-white/15 rounded-xl px-2.5 py-1">
                <span className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">Noches:</span>
                <button
                  type="button"
                  onClick={() => {
                    const nextN = Math.max(1, nights - 1);
                    setNights(nextN);
                    setCheckOutDay(checkInDay + nextN);
                  }}
                  className="w-8 h-8 rounded-lg bg-[#FAF7F0] dark:bg-[#1F2D21] flex items-center justify-center"
                  aria-label="Menos noches"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-tabular text-sm font-black w-5 text-center">{nights}</span>
                <button
                  type="button"
                  onClick={() => {
                    const nextN = Math.min(14, nights + 1);
                    setNights(nextN);
                    setCheckOutDay(Math.min(31, checkInDay + nextN));
                  }}
                  className="w-8 h-8 rounded-lg bg-[#FAF7F0] dark:bg-[#1F2D21] flex items-center justify-center"
                  aria-label="Más noches"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1.5 bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-white/15 rounded-xl px-2.5 py-1">
                <span className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">Huésp.:</span>
                <button
                  type="button"
                  onClick={() => setGuests((g) => Math.max(1, g - 1))}
                  className="w-8 h-8 rounded-lg bg-[#FAF7F0] dark:bg-[#1F2D21] flex items-center justify-center"
                  aria-label="Menos huéspedes"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-tabular text-sm font-black w-5 text-center">{guests}</span>
                <button
                  type="button"
                  onClick={() => setGuests((g) => Math.min(10, g + 1))}
                  className="w-8 h-8 rounded-lg bg-[#FAF7F0] dark:bg-[#1F2D21] flex items-center justify-center"
                  aria-label="Más huéspedes"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Filtros de Tipo de Habitación (Simple, Estándar, Doble, Matrimonial, Triple, Cuádruple, Múltiple, Suite) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1">
            {(Object.keys(ROOM_TYPE_FILTER_LABELS) as RoomTypeFilter[]).map((key) => {
              const active = roomFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    playArcadeMenuConfirm();
                    setRoomFilter(key);
                    const nextList =
                      key === 'all' ? rooms : rooms.filter((r) => r.roomType === key);
                    if (nextList.length > 0 && !nextList.some((r) => r.id === inspectedRoomId)) {
                      setInspectedRoomId(nextList[0].id);
                      setPhotoIndex(0);
                    }
                  }}
                  className={`min-h-[36px] px-3 rounded-xl border text-[11px] font-extrabold transition-all whitespace-nowrap shrink-0 sf-arcade-btn ${
                    active
                      ? 'bg-[#003580] border-[#003580] text-white dark:bg-[#A6904B] dark:border-[#C8AE5E]'
                      : 'bg-white dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15 text-[#041E42] dark:text-[#F5F2E9]'
                  }`}
                >
                  {ROOM_TYPE_FILTER_LABELS[key]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Showcase Catálogo Visual de la Habitación Activa (Estilo Booking.com con Fotos + Servicios) */}
        {inspectedRoom && (
          <div className="rounded-3xl border border-[#C8AE5E]/45 bg-white dark:bg-[#101812] overflow-hidden shadow-md">
            {/* Galería Multi-Foto */}
            <div className="relative aspect-[16/9] sm:aspect-[16/8] bg-[#0E150F] overflow-hidden">
              {activePhoto && (
                <img
                  src={activePhoto.url}
                  alt={`${inspectedRoom.label} - ${activePhoto.caption}`}
                  className="w-full h-full object-cover"
                />
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

              <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
                <span className="px-2.5 py-1 rounded-lg bg-[#003580]/92 text-white text-[10px] font-extrabold uppercase tracking-wider shadow">
                  Catálogo · {inspectedRoom.roomType || 'Habitación'}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-black/82 border border-white/20 text-white text-[10px] font-bold flex items-center gap-1">
                  <Camera className="w-3 h-3 text-[#F6C700]" />
                  {photoIndex + 1}/{inspectedPhotos.length}
                </span>
              </div>

              {inspectedPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Foto anterior de la habitación"
                    onClick={() =>
                      setPhotoIndex(
                        (i) => (i - 1 + inspectedPhotos.length) % inspectedPhotos.length
                      )
                    }
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center border border-white/25"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Siguiente foto de la habitación"
                    onClick={() =>
                      setPhotoIndex((i) => (i + 1) % inspectedPhotos.length)
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center border border-white/25"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2 text-white">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold truncate">
                    {inspectedRoom.label}
                  </p>
                  <p className="text-[11px] text-white/85 truncate">
                    {activePhoto?.caption}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-[#F6C700] text-[#041E42] font-mono-tabular text-xs font-black shrink-0">
                  S/ {inspectedRoom.price.toFixed(0)}/noche
                </span>
              </div>
            </div>

            {/* Tira de Miniaturas */}
            {inspectedPhotos.length > 1 && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 bg-[#FAF7F0] dark:bg-[#141E16] border-b border-[#E2D9C6] dark:border-white/10 overflow-x-auto">
                {inspectedPhotos.map((ph, idx) => (
                  <button
                    key={`${inspectedRoom.id}-thumb-${idx}`}
                    type="button"
                    onClick={() => setPhotoIndex(idx)}
                    className={`relative w-16 h-11 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                      photoIndex === idx
                        ? 'border-[#003580] dark:border-[#F6C700] scale-105 shadow'
                        : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={ph.url} alt={ph.caption} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            {/* Especificaciones & Servicios Estilo Booking.com */}
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] px-2.5 py-2 flex items-center gap-1.5 font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  <Maximize2 className="w-3.5 h-3.5 text-[#003580] dark:text-[#C8AE5E] shrink-0" />
                  <span className="font-mono-tabular">{inspectedRoom.sizeM2 || 28} m²</span>
                </div>
                <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] px-2.5 py-2 flex items-center gap-1.5 font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  <BedDouble className="w-3.5 h-3.5 text-[#003580] dark:text-[#C8AE5E] shrink-0" />
                  <span className="truncate">{inspectedRoom.bedSummary || 'Camas confort'}</span>
                </div>
                <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] px-2.5 py-2 flex items-center gap-1.5 font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  <Eye className="w-3.5 h-3.5 text-[#003580] dark:text-[#C8AE5E] shrink-0" />
                  <span className="truncate">{inspectedRoom.viewLabel || 'Vista Cusco'}</span>
                </div>
                <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] px-2.5 py-2 flex items-center gap-1.5 font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  <Users className="w-3.5 h-3.5 text-[#003580] dark:text-[#C8AE5E] shrink-0" />
                  <span>Máx. {inspectedRoom.capacityGuests || 2} huésp.</span>
                </div>
              </div>

              {inspectedRoom.description && (
                <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4] leading-relaxed">
                  {inspectedRoom.description}
                </p>
              )}

              {/* Beneficios Verdes Verificados Booking */}
              <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                {inspectedRoom.breakfastIncluded !== false && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300/70 dark:border-emerald-500/35 text-[#15803D] dark:text-[#4ADE80]">
                    <Utensils className="w-3 h-3" /> Desayuno andino incluido
                  </span>
                )}
                {inspectedRoom.freeCancellation !== false && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300/70 dark:border-emerald-500/35 text-[#15803D] dark:text-[#4ADE80]">
                    <CheckCircle2 className="w-3 h-3" /> Cancelación gratis
                  </span>
                )}
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-300/70 dark:border-sky-500/35 text-[#0369A1] dark:text-[#38BDF8]">
                  <Wifi className="w-3 h-3" /> Wi-Fi Fibra Gratis
                </span>
              </div>

              {/* Servicios Completos de la Habitación */}
              <div className="flex flex-wrap gap-1.5">
                {(inspectedRoom.amenities || []).map((am) => (
                  <span
                    key={am}
                    className="px-2.5 py-1 rounded-lg bg-[#FAF7F0] dark:bg-[#1B271D] border border-[#E2D9C6] dark:border-white/10 text-[11px] font-semibold text-[#041E42] dark:text-[#F5F2E9]"
                  >
                    ✓ {am}
                  </span>
                ))}
              </div>

              <div className="pt-2 border-t border-[#E2D9C6] dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] text-[#4F5B69] dark:text-[#B9C4BA]">
                    Total por {nights} {nights === 1 ? 'noche' : 'noches'} (impuestos incl.)
                  </p>
                  <p className="font-mono-tabular text-base font-black text-[#041E42] dark:text-[#F6C700]">
                    S/ {(inspectedRoom.price * nights).toFixed(2)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={inspectedOcc}
                  onClick={() => toggleItemId(inspectedRoom.id, true)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-extrabold flex items-center gap-1.5 sf-arcade-btn ${
                    inspectedOcc
                      ? 'bg-[#ECE6DA] text-[#7B8694] cursor-not-allowed'
                      : inspectedSelected
                      ? 'bg-[#16A34A] text-white shadow'
                      : 'bg-[#003580] hover:bg-[#00224F] text-white dark:bg-[#F6C700] dark:text-[#041E42]'
                  }`}
                >
                  {inspectedOcc ? (
                    <>
                      <Lock className="w-3.5 h-3.5" /> Habitación ocupada
                    </>
                  ) : inspectedSelected ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Habitación elegida
                    </>
                  ) : (
                    <>Elegir esta habitación</>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Lista Comparativa de Opciones de Habitación del Hotel */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#8C7330] dark:text-[#C8AE5E]">
              {roomFilter === 'all'
                ? `Todas las habitaciones (${visibleRooms.length})`
                : `Habitaciones ${roomFilter} en este hotel (${visibleRooms.length})`}
            </span>
            {roomFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setRoomFilter('all')}
                className="text-[11px] font-bold text-[#003580] dark:text-[#F6C700] underline"
              >
                Ver todas
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {visibleRooms.map((room: RoomItem) => {
              const isOcc = room.status === 'occupied';
              const isSel = selectedIds.includes(room.id);
              const isInspect = inspectedRoom?.id === room.id;
              const thumb = resolveHotelRoomPhotos(room, unit.zone)[0]?.url;

              return (
                <div
                  key={room.id}
                  onClick={() => selectInspectedRoomForGallery(room)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectInspectedRoomForGallery(room);
                    }
                  }}
                  className={`rounded-2xl border p-2.5 text-left transition-all cursor-pointer flex gap-2.5 ${
                    isOcc
                      ? 'bg-[#ECE6DA]/65 dark:bg-[#1E2820]/65 border-[#D5CBB8] dark:border-white/10 opacity-70'
                      : isSel
                      ? 'bg-[#FFFDF2] dark:bg-[#1F2D21] border-[#16A34A] ring-2 ring-[#16A34A]/45'
                      : isInspect
                      ? 'bg-white dark:bg-[#18241A] border-[#003580] dark:border-[#F6C700]'
                      : 'bg-white dark:bg-[#141E16] border-[#E2D9C6] dark:border-[#C8AE5E]/25 hover:border-[#003580]'
                  }`}
                >
                  {thumb && (
                    <img
                      src={thumb}
                      alt={room.label}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 border border-[#E2D9C6]"
                    />
                  )}
                  <div className="min-w-0 flex-1 flex flex-col justify-between gap-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <p className="text-xs font-extrabold text-[#041E42] dark:text-[#F5F2E9] line-clamp-2 leading-tight">
                        {room.label}
                      </p>
                      <span className="font-mono-tabular text-xs font-black text-[#003580] dark:text-[#F6C700] shrink-0">
                        S/ {room.price}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#4F5B69] dark:text-[#B9C4BA] truncate">
                      {room.sizeM2 || 28} m² · {room.bedSummary || `${room.capacityGuests || 2} huésp.`}
                    </p>
                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      <span className="text-[10px] font-bold text-[#003580] dark:text-[#C8AE5E]">
                        {isInspect ? '● Viendo fotos' : 'Ver fotos y serv.'}
                      </span>
                      <button
                        type="button"
                        disabled={isOcc}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectInspectedRoomForGallery(room);
                          toggleItemId(room.id, true);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold ${
                          isOcc
                            ? 'bg-rose-100 text-[#E11D48] cursor-not-allowed'
                            : isSel
                            ? 'bg-[#16A34A] text-white'
                            : 'bg-[#F6C700] text-[#041E42]'
                        }`}
                      >
                        {isOcc ? 'Ocupada' : isSel ? '✓ Elegida' : 'Reservar'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderServiceSlots = () => (
    <div className="rounded-3xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#8C7330] dark:text-[#C8AE5E]">
            Selector Visual de Turnos &amp; Cupos
          </span>
          <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
            Elige horario disponible y cantidad de participantes.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-white/15 rounded-xl px-3 py-1.5">
          <Users className="w-3.5 h-3.5 text-[#8C7330]" />
          <span className="text-xs font-bold">Personas:</span>
          <button
            type="button"
            onClick={() => setGuests((g) => Math.max(1, g - 1))}
            className="w-8 h-8 rounded-lg bg-[#FAF7F0] dark:bg-[#1F2D21] flex items-center justify-center"
            aria-label="Menos personas"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono-tabular text-sm font-black w-5 text-center">{guests}</span>
          <button
            type="button"
            onClick={() => setGuests((g) => Math.min(12, g + 1))}
            className="w-8 h-8 rounded-lg bg-[#FAF7F0] dark:bg-[#1F2D21] flex items-center justify-center"
            aria-label="Más personas"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {slots.map((slot: ServiceSlotItem) => {
          const notEnough = slot.spotsRemaining !== undefined && slot.spotsRemaining < guests;
          const isOcc = slot.status === 'occupied' || notEnough;
          const isSel = selectedIds.includes(slot.id);
          return (
            <button
              key={slot.id}
              type="button"
              disabled={isOcc}
              onClick={() => toggleItemId(slot.id, false)}
              className={`min-h-[82px] p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between gap-1.5 sf-arcade-btn ${
                isOcc
                  ? 'bg-[#ECE6DA] dark:bg-[#1E2820] border-[#D5CBB8] dark:border-white/10 opacity-60 cursor-not-allowed'
                  : isSel
                  ? 'bg-[#FFFDF2] dark:bg-[#1F2D21] border-[#041E42] dark:border-[#F6C700] ring-2 ring-[#F6C700]/70'
                  : 'bg-white dark:bg-[#141E16] border-[#E2D9C6] dark:border-[#C8AE5E]/25 hover:border-[#C8AE5E]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] font-extrabold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {slot.timeWindow || 'Horario'}
                  </span>
                  <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] mt-0.5">
                    {slot.label}
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-black text-[#041E42] dark:text-[#F6C700] shrink-0">
                  S/ {slot.price}/p
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#4F5B69] dark:text-[#B9C4BA] font-mono-tabular">
                  {slot.spotsRemaining ?? 6} cupos disponibles
                </span>
                <span
                  className={`font-extrabold ${
                    isOcc
                      ? 'text-[#E11D48]'
                      : isSel
                      ? 'text-[#041E42] dark:text-[#F6C700]'
                      : 'text-[#15803D] dark:text-[#4ADE80]'
                  }`}
                >
                  {isOcc ? 'Sin cupo' : isSel ? '✓ Seleccionado' : 'Disponible'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Reserva visual ${unit.name}`}
      className="fixed inset-0 z-[1380] bg-[#041E42]/84 dark:bg-black/88 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
    >
      <motion.div
        initial={{ opacity: 0, y: 28, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        className={`game3d-card w-full sm:max-w-5xl max-h-[95dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#141E16] p-4 sm:p-6 space-y-5 ${
          closingAnim === 'out-left'
            ? 'sf-fly-out-left'
            : closingAnim === 'out-right'
            ? 'sf-fly-out-right'
            : ''
        }`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2D9C6] dark:border-[#C8AE5E]/20">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white flex items-center justify-center shrink-0">
              {unit.type === 'bus' ? (
                <Bus className="w-5 h-5" />
              ) : unit.type === 'sprinter' ? (
                <Truck className="w-5 h-5" />
              ) : unit.type === 'van' ? (
                <CarFront className="w-5 h-5" />
              ) : unit.type === 'hotel' ? (
                <Hotel className="w-5 h-5" />
              ) : (
                <Compass className="w-5 h-5" />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                <span className="uppercase tracking-wider">{unit.businessName || 'La Chuspa Cusco'}</span>
                <span>·</span>
                <span className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />{' '}
                  {unit.type === 'hotel'
                    ? `${checkInDay} dic – ${checkOutDay} dic (${nights} noches)`
                    : dateLabel}
                </span>
              </div>
              <h3 className="font-display text-lg sm:text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                {unit.name}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={() => triggerFlyOutClose('out-left', onClose)}
            aria-label="Cerrar catálogo interactivo"
            className="min-h-[42px] min-w-[42px] rounded-xl border border-[#E2D9C6] dark:border-white/15 flex items-center justify-center text-[#4F5B69] dark:text-[#C8CFC4] hover:bg-[#FAF7F0] dark:hover:bg-[#1B271D] sf-arcade-btn"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {confirmedReceipt ? (
          <div className="rounded-3xl border-2 border-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/35 p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#16A34A] text-white mx-auto flex items-center justify-center shadow-lg">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#15803D] dark:text-[#4ADE80]">
                Reserva Sincronizada con Firebase &amp; Operador
              </p>
              <h4 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9] mt-1">
                Código {confirmedReceipt.codigo}
              </h4>
              <p className="text-xs sm:text-sm text-[#4F5B69] dark:text-[#C8CFC4] mt-1">
                {confirmedReceipt.labels.join(' · ')}
              </p>
            </div>
            <div className="inline-flex items-center gap-3 px-5 py-3 rounded-2xl bg-white dark:bg-[#141E16] border border-emerald-300 dark:border-emerald-500/40 shadow-sm">
              <span className="text-xs font-bold text-[#4F5B69] dark:text-[#C8CFC4]">
                PIN Abordaje / Check-in:
              </span>
              <span className="font-mono-tabular text-2xl font-black text-[#041E42] dark:text-[#F6C700]">
                {confirmedReceipt.pin}
              </span>
            </div>
            <p className="font-mono-tabular text-sm font-black text-[#041E42] dark:text-[#F5F2E9]">
              Total registrado: S/ {confirmedReceipt.totalSoles.toFixed(2)} ({metodoPago})
            </p>
            {confirmedReceipt.pasajeros.length > 0 && (
              <div className="max-w-md mx-auto rounded-2xl border border-emerald-300/70 bg-white/85 dark:bg-[#141E16] p-3 text-left space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#15803D] dark:text-[#4ADE80]">
                  Manifiesto Registrado ({confirmedReceipt.pasajeros.length} pax)
                </p>
                {confirmedReceipt.pasajeros.map((p) => (
                  <p key={`rcp-pax-${p.index}`} className="text-xs text-[#041E42] dark:text-[#F5F2E9]">
                    <span className="font-bold">Pax {p.index}</span>
                    {p.seatOrSlotLabel ? ` (${p.seatOrSlotLabel})` : ''}: {p.nombre} ·{' '}
                    <span className="font-mono-tabular">{p.docTipo} {p.docNumero}</span>
                  </p>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const { pedido, pin } = confirmedReceipt;
                  playArcadeMenuConfirm();
                  triggerFlyOutClose('out-right', () => {
                    onClose();
                    onOrderCreated(pedido, pin);
                  });
                }}
                className="min-h-[46px] px-5 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] text-xs font-extrabold uppercase tracking-wider chuspa-tactile-btn sf-arcade-btn"
              >
                Ver Seguimiento y Boleta SUNAT
              </button>
              <button
                type="button"
                onClick={() => triggerFlyOutClose('out-left', onClose)}
                className="min-h-[46px] px-5 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-xs font-extrabold uppercase tracking-wider chuspa-tactile-btn sf-arcade-btn"
              >
                Volver al Mapa Aéreo
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Selector Visual (Cabina / Catálogo Booking Hotel / Turnos) */}
            <div className="lg:col-span-7">
              {isVehicle
                ? renderVehicleCroquis()
                : unit.type === 'hotel'
                ? renderBookingHotelCatalog()
                : renderServiceSlots()}
            </div>

            {/* Formulario de Confirmación & Checkout */}
            <form onSubmit={handleConfirmReservation} className="lg:col-span-5 space-y-4">
              <div className="rounded-2xl chuspa-ticket-card p-4 space-y-1.5">
                <span className="text-[11px] uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E] font-bold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> Resumen de Reserva
                </span>
                <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  {fullVehicleMode
                    ? `Vehículo completo privado (${unit.capacity} asientos)`
                    : selectedIds.length > 0
                    ? unit.type === 'hotel'
                      ? `${selectedIds.length} habitación(es) · ${nights} ${nights === 1 ? 'noche' : 'noches'}`
                      : `${selectedIds.length} selección(es) listas`
                    : unit.type === 'hotel'
                    ? 'Elige una habitación en el catálogo'
                    : 'Elige en el selector visual de la izquierda'}
                </p>
                <div className="flex items-baseline justify-between pt-1">
                  <span className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">Subtotal:</span>
                  <span className="font-mono-tabular text-2xl font-black text-[#041E42] dark:text-[#F6C700]">
                    S/ {subtotalSoles.toFixed(2)}
                  </span>
                </div>
              </div>

              <PassengersManifestSection
                passengers={passengers}
                onChange={setPassengers}
                customerDoc={customerDoc}
                onRequestIdentityGate={onRequestIdentityGate}
                title={
                  isVehicle
                    ? 'Pasajeros por Asiento'
                    : unit.type === 'hotel'
                    ? 'Registro de Huéspedes'
                    : 'Participantes del Servicio'
                }
                itemNoun={isVehicle ? 'Pasajero' : unit.type === 'hotel' ? 'Huésped' : 'Participante'}
                allowAddRemove={fullVehicleMode}
                maxExtra={unit.capacity || 15}
                compact
              />

              <div className="space-y-2">
                <span className="text-[11px] uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                  Método de Pago
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {METODOS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMetodoPago(m)}
                      className={`min-h-[38px] px-3 rounded-xl border text-xs font-extrabold transition-colors ${
                        metodoPago === m
                          ? 'bg-[#041E42] border-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:border-[#C8AE5E] dark:text-white'
                          : 'bg-[#FAF7F0] dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15 text-[#4F5B69] dark:text-[#C8CFC4]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {metodoPago !== 'Efectivo' && (
                <YapePlinTransferCheckoutBox
                  compact
                  metodoPago={metodoPago}
                  amountCentavos={Math.round(subtotalSoles * 100)}
                  negocioNombre={unit.businessName || unit.name}
                  negocioPagoConfig={negocioPagoConfig}
                  phone={pagoPhone}
                  onPhoneChange={setPagoPhone}
                  approvalCode={pagoCode}
                  onApprovalCodeChange={setPagoCode}
                  payerTappId={payerTappId}
                  onPayerTappIdChange={setPayerTappId}
                  transferConfirmed={transferConfirmed}
                  onTransferConfirmedChange={setTransferConfirmed}
                />
              )}

              {errorMsg && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-[#E11D48] dark:text-[#FB7185]">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !hasSelection}
                className="w-full min-h-[50px] rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 chuspa-tactile-btn disabled:opacity-45 disabled:cursor-not-allowed sf-arcade-btn"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Sincronizando Reserva...'
                    : hasSelection
                    ? `Confirmar Reserva · S/ ${subtotalSoles.toFixed(2)}`
                    : unit.type === 'hotel'
                    ? 'Selecciona una habitación para reservar'
                    : 'Selecciona en el croquis para reservar'}
                </span>
              </button>
            </form>
          </div>
        )}

        {hotelCalOpen && unit.type === 'hotel' && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Calendario Check-in y Check-out"
            className="fixed inset-0 z-[1420] bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setHotelCalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#141E16] border border-[#C8AE5E]/40 p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#E2D9C6] dark:border-white/10 pb-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8C7330] dark:text-[#F6C700]">
                    Calendario Booking · Diciembre 2026
                  </span>
                  <h4 className="font-display text-lg font-bold text-[#041E42] dark:text-white">
                    {checkInDay} dic – {checkOutDay} dic ({nights} {nights === 1 ? 'noche' : 'noches'})
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setHotelCalOpen(false)}
                  className="w-9 h-9 rounded-xl border border-[#D5CBB8] dark:border-white/15 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
                {['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'].map((d) => (
                  <span key={d} className="text-[10px] font-bold text-[#7B8694]">
                    {d}
                  </span>
                ))}
                {Array.from({ length: 24 }, (_, i) => i + 6).map((day) => {
                  const isStart = day === checkInDay;
                  const isEnd = day === checkOutDay;
                  const inRange = day > checkInDay && day < checkOutDay;
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => {
                        playArcadeMenuConfirm();
                        if (day <= checkInDay || checkOutDay > checkInDay + 1) {
                          setCheckInDay(day);
                          const nextOut = Math.min(31, day + 1);
                          setCheckOutDay(nextOut);
                          setNights(Math.max(1, nextOut - day));
                        } else {
                          setCheckOutDay(day);
                          setNights(Math.max(1, day - checkInDay));
                        }
                      }}
                      className={`h-10 rounded-xl font-mono-tabular font-bold transition-colors ${
                        isStart || isEnd
                          ? 'bg-[#1D56F0] text-white'
                          : inRange
                          ? 'bg-[#1D56F0]/18 text-[#041E42] dark:text-white'
                          : 'text-[#041E42] dark:text-white hover:bg-[#FAF7F0] dark:hover:bg-white/10'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setHotelCalOpen(false)}
                className="w-full min-h-[46px] rounded-xl bg-[#1D56F0] hover:bg-[#1647CC] text-white text-sm font-extrabold"
              >
                Confirmar fechas ({nights} {nights === 1 ? 'noche' : 'noches'})
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
