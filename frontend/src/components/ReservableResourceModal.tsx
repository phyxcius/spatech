import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  BedDouble,
  Bus,
  Calendar,
  CarFront,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Hotel,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { isValidApprovalCode, isValidPeruYapePhone } from '../lib/mercadopago.ts';
import { emitCenterNotification } from '../lib/notifications.ts';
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

export interface ReservableResourceModalProps {
  unit: ReservableUnit | null;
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
  const [nights, setNights] = useState(1);
  const [guests, setGuests] = useState(2);

  const [clienteNombre, setClienteNombre] = useState(customerDoc?.nombre || defaultName || '');
  const [clienteTelefono, setClienteTelefono] = useState(
    customerDoc?.whatsapp || defaultPhone || ''
  );
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('Yape');
  const [pagoPhone, setPagoPhone] = useState('');
  const [pagoCode, setPagoCode] = useState('');
  const [payerTappId, setPayerTappId] = useState('');
  const [transferConfirmed, setTransferConfirmed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedReceipt, setConfirmedReceipt] = useState<{
    codigo: string;
    pin: string;
    labels: string[];
    totalSoles: number;
    pedido: PedidoPublico;
  } | null>(null);

  useEffect(() => {
    setSelectedIds([]);
    setFullVehicleMode(false);
    setNights(1);
    setGuests(2);
    setErrorMsg(null);
    setConfirmedReceipt(null);
  }, [unit?.id]);

  useEffect(() => {
    if (customerDoc?.nombre) setClienteNombre(customerDoc.nombre);
    const rawPhone = customerDoc?.whatsapp || defaultPhone || '';
    if (rawPhone) {
      setClienteTelefono(rawPhone);
      const digits = rawPhone.replace(/\D/g, '');
      const localNine = digits.length >= 9 ? digits.slice(-9) : '';
      if (/^9\d{8}$/.test(localNine)) {
        setPagoPhone(localNine);
        setPayerTappId((prev) => prev || localNine);
      }
    }
  }, [customerDoc?.nombre, customerDoc?.whatsapp, defaultPhone]);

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
  const seats = unit.seats || [];
  const rooms = unit.rooms || [];
  const slots = unit.serviceSlots || [];
  const anySeatOccupied = seats.some((s) => s.status === 'occupied');

  const toggleItemId = (id: string, multi: boolean) => {
    setFullVehicleMode(false);
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      return multi ? [...prev, id] : [id];
    });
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
    if (clienteNombre.trim().length < 2) {
      setErrorMsg('Ingresa el nombre del titular de la reserva.');
      return;
    }
    if (clienteTelefono.trim().length < 6) {
      setErrorMsg('Ingresa un número WhatsApp válido.');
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

      const res = await apiFetch<{
        pedido: PedidoPublico;
        cliente_pin: string;
        unit: ReservableUnit;
        reserved_labels: string[];
      }>('/api/public/reservables/reservar', {
        method: 'POST',
        body: {
          unit_id: unit.id,
          booking_mode: bookingMode,
          selected_item_ids: selectedIds,
          nights,
          guests,
          date_label: dateLabel,
          shift_label: shiftLabel,
          metodo_pago: metodoPago,
          pago_telefono: pagoPhone.trim() || undefined,
          pago_codigo_aprobacion: pagoCode.trim() || undefined,
          cliente_nombre: clienteNombre.trim(),
          cliente_telefono: clienteTelefono.trim(),
          cliente_documento_tipo: customerDoc.tipo,
          cliente_documento_numero: customerDoc.numero,
          cliente_documento_verificado: true,
          cliente_direccion_fiscal: customerDoc.direccionFiscal || undefined,
        },
      });

      onUnitUpdated(res.unit);
      setConfirmedReceipt({
        codigo: res.pedido.codigo,
        pin: res.cliente_pin,
        labels: res.reserved_labels || [],
        totalSoles: (res.pedido.monto_centavos || 0) / 100,
        pedido: res.pedido,
      });

      emitCenterNotification({
        id: `reservable-ok-${res.pedido.codigo}`,
        sender: unit.businessName || unit.name,
        title: `Reserva Confirmada · ${res.pedido.codigo}`,
        subtitle: `${unit.name} · PIN ${res.cliente_pin}`,
        detail: `${(res.reserved_labels || []).join(', ')} (${dateLabel}) · ${formatSoles(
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
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo completar la reserva');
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
        className={`min-h-[48px] px-1.5 py-1.5 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-0.5 ${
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

    // Para Sprinter/Van >= 11 asientos, reservamos los últimos 4 para la fila trasera corrida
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
              setSelectedIds([]);
              setFullVehicleMode((v) => !v);
            }}
            className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-extrabold transition-all ${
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

        {/* Leyenda de estados */}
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

        {/* Diagrama de cabina */}
        <div className="max-w-sm mx-auto rounded-3xl border-2 border-[#D5CBB8] dark:border-[#C8AE5E]/35 bg-white dark:bg-[#141E16] p-4 space-y-2.5 shadow-inner">
          {/* Fila Frontal: Chofer + Copiloto */}
          <div className="grid grid-cols-4 gap-2 pb-2.5 border-b border-dashed border-[#D5CBB8] dark:border-white/15">
            <div className="col-span-2 min-h-[48px] rounded-xl bg-[#EFE9DA] dark:bg-[#1F2D21] border border-[#D5CBB8] dark:border-white/15 flex items-center justify-center text-[11px] font-extrabold text-[#4F5B69] dark:text-[#C8CFC4]">
              Chofer / Guía
            </div>
            <div className="flex items-center justify-center text-[10px] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
              Puerta
            </div>
            {seat1 && renderSeatButton(seat1)}
          </div>

          {/* Filas centrales */}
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

          {/* Fila trasera */}
          {rearBenchSeats.length > 0 && (
            <div className="grid grid-cols-4 gap-2 pt-2.5 border-t border-dashed border-[#D5CBB8] dark:border-white/15">
              {rearBenchSeats.map((s) => renderSeatButton(s))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderHotelRooms = () => (
    <div className="rounded-3xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#8C7330] dark:text-[#C8AE5E]">
            Selector Visual de Habitaciones
          </span>
          <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
            Elige una o más habitaciones disponibles para tu estadía.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-white/15 rounded-xl px-3 py-1.5">
          <span className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">Noches:</span>
          <button
            type="button"
            onClick={() => setNights((n) => Math.max(1, n - 1))}
            className="w-8 h-8 rounded-lg bg-[#FAF7F0] dark:bg-[#1F2D21] flex items-center justify-center"
            aria-label="Menos noches"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono-tabular text-sm font-black w-5 text-center">{nights}</span>
          <button
            type="button"
            onClick={() => setNights((n) => Math.min(14, n + 1))}
            className="w-8 h-8 rounded-lg bg-[#FAF7F0] dark:bg-[#1F2D21] flex items-center justify-center"
            aria-label="Más noches"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {rooms.map((room: RoomItem) => {
          const isOcc = room.status === 'occupied';
          const isSel = selectedIds.includes(room.id);
          return (
            <button
              key={room.id}
              type="button"
              disabled={isOcc}
              onClick={() => toggleItemId(room.id, true)}
              className={`min-h-[96px] p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 ${
                isOcc
                  ? 'bg-[#ECE6DA] dark:bg-[#1E2820] border-[#D5CBB8] dark:border-white/10 opacity-60 cursor-not-allowed'
                  : isSel
                  ? 'bg-[#FFFDF2] dark:bg-[#1F2D21] border-[#041E42] dark:border-[#F6C700] ring-2 ring-[#F6C700]/70'
                  : 'bg-white dark:bg-[#141E16] border-[#E2D9C6] dark:border-[#C8AE5E]/25 hover:border-[#C8AE5E]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <BedDouble className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E] shrink-0" />
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E]">
                      {room.roomType || 'Suite'} · {room.floorLabel || 'Cusco'}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] mt-1">
                    {room.label}
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-black text-[#041E42] dark:text-[#F6C700] shrink-0">
                  S/ {room.price}/n
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#4F5B69] dark:text-[#B9C4BA] truncate">
                  Hasta {room.capacityGuests || 2} huésp. · {(room.amenities || []).slice(0, 2).join(', ')}
                </span>
                <span
                  className={`font-extrabold shrink-0 ${
                    isOcc
                      ? 'text-[#E11D48]'
                      : isSel
                      ? 'text-[#041E42] dark:text-[#F6C700]'
                      : 'text-[#15803D] dark:text-[#4ADE80]'
                  }`}
                >
                  {isOcc ? 'Ocupada' : isSel ? '✓ Elegida' : 'Libre'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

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
              className={`min-h-[82px] p-3.5 rounded-2xl border text-left transition-all flex flex-col justify-between gap-1.5 ${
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Reserva visual ${unit.name}`}
      className="fixed inset-0 z-[1200] bg-[#041E42]/65 dark:bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
    >
      <div className="w-full sm:max-w-4xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#141E16] border border-[#C8AE5E]/45 shadow-2xl p-5 sm:p-7 space-y-5">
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
                  <Calendar className="w-3 h-3" /> {dateLabel}
                </span>
              </div>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                {unit.name}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar catálogo interactivo"
            className="min-h-[42px] min-w-[42px] rounded-xl border border-[#E2D9C6] dark:border-white/15 flex items-center justify-center text-[#4F5B69] dark:text-[#C8CFC4] hover:bg-[#FAF7F0] dark:hover:bg-[#1B271D]"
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
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const { pedido, pin } = confirmedReceipt;
                  onClose();
                  onOrderCreated(pedido, pin);
                }}
                className="min-h-[46px] px-5 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] text-xs font-extrabold uppercase tracking-wider chuspa-tactile-btn"
              >
                Ver Seguimiento y Boleta SUNAT
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] px-5 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-xs font-extrabold uppercase tracking-wider chuspa-tactile-btn"
              >
                Volver al Mapa Aéreo
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Selector Visual (Cabina / Habitaciones / Turnos) */}
            <div className="lg:col-span-7">
              {isVehicle
                ? renderVehicleCroquis()
                : unit.type === 'hotel'
                ? renderHotelRooms()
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
                    ? `${selectedIds.length} selección(es) listas`
                    : 'Elige en el selector visual de la izquierda'}
                </p>
                <div className="flex items-baseline justify-between pt-1">
                  <span className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">Subtotal:</span>
                  <span className="font-mono-tabular text-2xl font-black text-[#041E42] dark:text-[#F6C700]">
                    S/ {subtotalSoles.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Estado DNI / RUC */}
              <div
                className={`rounded-2xl border p-3 text-xs flex items-center justify-between gap-2 ${
                  isDocValid && customerDoc
                    ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/35 text-[#15803D] dark:text-[#4ADE80]'
                    : 'border-[#C8AE5E] bg-[#FFFDF2] dark:bg-[#1F2D21] text-[#8C7330] dark:text-[#F6C700]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <BadgeCheck className="w-4 h-4 shrink-0" />
                  <span className="font-semibold truncate">
                    {isDocValid && customerDoc
                      ? `${customerDoc.nombre} · ${customerDoc.tipo} ${customerDoc.numero}`
                      : 'Obligatorio: valida DNI, RUC o Pasaporte'}
                  </span>
                </div>
                {!isDocValid && (
                  <button
                    type="button"
                    onClick={() => onRequestIdentityGate?.()}
                    className="min-h-[34px] px-3 rounded-lg bg-[#F6C700] text-[#041E42] font-extrabold shrink-0"
                  >
                    Validar
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={clienteNombre}
                  onChange={(e) => setClienteNombre(e.target.value)}
                  placeholder="Nombre del titular"
                  className="glass-input min-h-[44px] px-3.5 rounded-xl text-xs"
                />
                <input
                  type="tel"
                  required
                  value={clienteTelefono}
                  onChange={(e) => setClienteTelefono(e.target.value)}
                  placeholder="WhatsApp (+51...)"
                  className="glass-input min-h-[44px] px-3.5 rounded-xl text-xs"
                />
              </div>

              {/* Métodos de Pago */}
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
                className="w-full min-h-[50px] rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 chuspa-tactile-btn disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Sincronizando Reserva...'
                    : hasSelection
                    ? `Confirmar Reserva · S/ ${subtotalSoles.toFixed(2)}`
                    : 'Selecciona en el croquis para reservar'}
                </span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
