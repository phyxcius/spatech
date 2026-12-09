import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Bell,
  BellRing,
  CarFront,
  CheckCircle2,
  ExternalLink,
  Flag,
  KeyRound,
  MapPin,
  MessageSquare,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { haversineKm } from '../lib/cuscoMarkets.ts';
import {
  bindFcmOrderSubscription,
  enableFcmPushNotifications,
  getFcmStatus,
  notifyOrderPaidViaServiceWorker,
  subscribeFcmStatus,
  subscribeOrderPaidEvents,
  type FcmPushState,
} from '../lib/fcmPush.ts';
import { subscribeFirebaseRootPath, subscribeFirebaseRtdbPath } from '../lib/firebaseRtdb.ts';
import { emitCenterNotification } from '../lib/notifications.ts';
import {
  ESTADO_LABELS,
  formatSoles,
  RUBRO_LABELS,
  type ComprobanteElectronico,
  type PedidoPublico,
  type WhatsAppLog,
} from '../types.ts';
import { CuscoGeoMap } from './CuscoGeoMap.tsx';
import { PinKeypadCard } from './DispatchAndRouteModules.tsx';
import { PerforatedTicketSummary } from './DynamicRubroFields.tsx';
import {
  buildComprobanteFromOrder,
  ElectronicInvoiceModal,
} from './ElectronicInvoiceModal.tsx';

import { readDualString, writeDualString } from '../lib/dualStorage.ts';
import { useI18n } from '../lib/i18n.tsx';

interface OrderTrackingProps {
  initialCodigo: string | null;
  clientPin: string | null;
  onPedidoSynced?: (pedido: PedidoPublico | null) => void;
}

const TRACKING_CODIGO_STORAGE_KEY = 'lachuspa_tracking_codigo_v1';

export const OrderTracking: React.FC<OrderTrackingProps> = ({
  initialCodigo,
  clientPin,
  onPedidoSynced,
}) => {
  const { t } = useI18n();
  const [codigoInput, setCodigoInput] = useState(() => {
    if (initialCodigo) return initialCodigo;
    return readDualString(TRACKING_CODIGO_STORAGE_KEY) || '';
  });
  const [pedido, setPedido] = useState<PedidoPublico | null>(null);
  const [logs, setLogs] = useState<WhatsAppLog[]>([]);
  const [puntos, setPuntos] = useState(0);
  const [hasReview, setHasReview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [cancelPhone, setCancelPhone] = useState('');
  const [showCancelBox, setShowCancelBox] = useState(false);
  const [reviewScore, setReviewScore] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewPhone, setReviewPhone] = useState('');
  const [showRiderPreview, setShowRiderPreview] = useState(false);
  const [riderPinInput, setRiderPinInput] = useState('');
  const [riderFeedback, setRiderFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [invoiceData, setInvoiceData] = useState<ComprobanteElectronico | null>(null);
  const [loadingInvoice, setLoadingInvoice] = useState(false);
  const [tappWebhookLoading, setTappWebhookLoading] = useState(false);
  const [tappStatusInfo, setTappStatusInfo] = useState<{
    status?: string;
    gateway?: string;
    transaction_id?: string | null;
    merchant_tapp_id?: string | null;
    expires_at?: string | null;
  } | null>(null);

  const [fcmState, setFcmState] = useState<FcmPushState>(() => getFcmStatus().state);
  const [fcmActivating, setFcmActivating] = useState(false);
  const [fcmNotice, setFcmNotice] = useState<string | null>(null);

  const prevEstadoRef = useRef<string | null>(null);
  const prevPagoEstadoRef = useRef<string | null>(null);

  useEffect(() => {
    return subscribeFcmStatus((nextState) => {
      setFcmState(nextState);
    });
  }, []);

  useEffect(() => {
    const targetCodigo =
      initialCodigo || readDualString(TRACKING_CODIGO_STORAGE_KEY) || '';
    if (targetCodigo) {
      setCodigoInput(targetCodigo);
      prevEstadoRef.current = null;
      prevPagoEstadoRef.current = null;
      void fetchOrder(targetCodigo);
    }
  }, [initialCodigo]);

  useEffect(() => {
    if (!pedido?.codigo) return;
    void bindFcmOrderSubscription(pedido.codigo);
    const unsubOrderPaidEv = subscribeOrderPaidEvents((ev) => {
      if (ev.orderCode === pedido.codigo && ev.source !== 'RTDB_BRIDGE') {
        void fetchOrder(pedido.codigo, true);
      }
    });
    return () => unsubOrderPaidEv();
  }, [pedido?.codigo]);

  useEffect(() => {
    if (!pedido || pedido.estado === 'ENTREGADO_PAGADO' || pedido.estado === 'CANCELADO') {
      return;
    }
    const id = setInterval(() => void fetchOrder(pedido.codigo, true), 2500);
    const unsubPedido = subscribeFirebaseRtdbPath(`pedidos/${pedido.codigo}`, () => {
      void fetchOrder(pedido.codigo, true);
    });
    const unsubFcmEv = subscribeFirebaseRtdbPath(`fcm_events/${pedido.codigo}`, () => {
      void fetchOrder(pedido.codigo, true);
    });
    const isTapp = pedido.metodo_pago === 'TAPP' || pedido.pago_gateway === 'TAPP_BCRP';
    const unsubTappRoot = isTapp
      ? subscribeFirebaseRootPath(`orders/biz_${pedido.negocio_id}/${pedido.codigo}`, () => {
          void fetchOrder(pedido.codigo, true);
        })
      : () => {};
    return () => {
      clearInterval(id);
      unsubPedido();
      unsubFcmEv();
      unsubTappRoot();
    };
  }, [pedido?.codigo, pedido?.estado, pedido?.negocio_id, pedido?.metodo_pago, pedido?.pago_gateway]);

  async function handleEnableFcmPush() {
    setFcmActivating(true);
    setFcmNotice(null);
    const res = await enableFcmPushNotifications({
      orderCodigo: pedido?.codigo || codigoInput.trim().toUpperCase() || undefined,
      negocioId: pedido?.negocio_id,
      role: 'CLIENT',
    });
    setFcmActivating(false);
    if (res.ok) {
      setFcmNotice('Service Worker y alertas push FCM activados para el estado PAGADO.');
    } else if (res.message) {
      setFcmNotice(res.message);
    }
  }

  async function fetchOrder(code: string, silent = false) {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    if (!silent) setLoading(true);
    setErrorMsg(null);
    const t0 = performance.now();
    try {
      const res = await apiFetch<{
        pedido: PedidoPublico;
        notificaciones_whatsapp: WhatsAppLog[];
        resena: unknown;
        puntos_cliente: number;
      }>(`/api/public/pedidos/${encodeURIComponent(clean)}`);

      const nextPagoUpper = String(res.pedido.pago_estado || '').trim().toUpperCase();
      const prevPagoUpper = String(prevPagoEstadoRef.current || '').trim().toUpperCase();
      const becamePaidByGateway =
        (nextPagoUpper === 'PAGADO' || nextPagoUpper === 'APPROVED') &&
        prevPagoEstadoRef.current !== null &&
        prevPagoUpper !== 'PAGADO' &&
        prevPagoUpper !== 'APPROVED';
      const becamePaidByDelivery =
        res.pedido.estado === 'ENTREGADO_PAGADO' &&
        prevEstadoRef.current !== null &&
        prevEstadoRef.current !== 'ENTREGADO_PAGADO';

      if (becamePaidByGateway || becamePaidByDelivery) {
        void notifyOrderPaidViaServiceWorker({
          orderCode: res.pedido.codigo,
          amountCentavos: res.pedido.monto_centavos,
          businessName: res.pedido.negocio_nombre,
          paymentGateway: res.pedido.pago_gateway || res.pedido.metodo_pago,
          paymentRef: res.pedido.pago_referencia || undefined,
          source: 'RTDB',
        });
      }

      if (prevEstadoRef.current && prevEstadoRef.current !== res.pedido.estado) {
        const ms = Math.max(1, Math.round(performance.now() - t0));
        const nextEstado = res.pedido.estado;
        const isAccepted = nextEstado === 'CONFIRMADO_PREPARACION';
        const isDelivered = nextEstado === 'ENTREGADO_PAGADO';
        const isCanceled = nextEstado === 'CANCELADO';
        const isCenterAlert = isAccepted || isDelivered || isCanceled;
        emitCenterNotification({
          id: `order-status-${res.pedido.codigo}-${nextEstado}`,
          badge: isAccepted
            ? 'Pedido Aceptado · Tiempo Real'
            : isDelivered
            ? 'Pedido Entregado · Completado'
            : isCanceled
            ? 'Actualización de Pedido'
            : 'La Chuspa WhatsApp',
          sender: res.pedido.negocio_nombre || 'La Chuspa WhatsApp',
          title: isAccepted
            ? `¡Pedido aceptado por ${res.pedido.negocio_nombre}!`
            : isDelivered
            ? `¡Pedido completado · ${res.pedido.codigo}!`
            : `Actualización · ${res.pedido.codigo}`,
          subtitle: `${res.pedido.item_nombre} · ${formatSoles(res.pedido.monto_centavos)} (${ESTADO_LABELS[nextEstado]})`,
          detail:
            res.pedido.eta_min && isAccepted
              ? `El negocio confirmó tu solicitud. Tiempo estimado de llegada: ${res.pedido.eta_min} minutos.`
              : `Tu solicitud ${res.pedido.codigo} cambió a ${ESTADO_LABELS[nextEstado]}.`,
          tone: isCanceled ? 'warning' : isAccepted || isDelivered ? 'success' : 'info',
          placement: isCenterAlert ? 'center' : 'top',
          sound: isAccepted ? 'accepted' : isDelivered ? 'payment' : 'whatsapp',
          meta: `${res.pedido.codigo} · PIN ${res.pedido.metodo_pago}`,
          responseMs: ms,
          speakText: isAccepted
            ? `Tu pedido ${res.pedido.codigo} fue aceptado por ${res.pedido.negocio_nombre}.`
            : `Tu pedido ${res.pedido.codigo} pasó a ${ESTADO_LABELS[nextEstado]}.`,
        });
      }
      prevEstadoRef.current = res.pedido.estado;
      prevPagoEstadoRef.current = res.pedido.pago_estado || null;
      setPedido(res.pedido);
      onPedidoSynced?.(res.pedido);
      writeDualString(TRACKING_CODIGO_STORAGE_KEY, res.pedido.codigo);
      setLogs(res.notificaciones_whatsapp);
      setHasReview(Boolean(res.resena));
      setPuntos(res.puntos_cliente);

      if (res.pedido.metodo_pago === 'TAPP' || res.pedido.pago_gateway === 'TAPP_BCRP') {
        apiFetch<{
          pago_estado?: string;
          pago_gateway?: string;
          pago_referencia?: string | null;
          transaction?: {
            transaction_id?: string | null;
            merchant_tapp_id?: string | null;
            expires_at?: string | null;
          } | null;
        }>(`/api/public/tapp/status/${encodeURIComponent(res.pedido.codigo)}`)
          .then((tRes) =>
            setTappStatusInfo({
              status: tRes.pago_estado,
              gateway: tRes.pago_gateway,
              transaction_id: tRes.pago_referencia || tRes.transaction?.transaction_id || null,
              merchant_tapp_id: tRes.transaction?.merchant_tapp_id || null,
              expires_at: tRes.transaction?.expires_at || null,
            })
          )
          .catch(() => {});
      } else {
        setTappStatusInfo(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No encontramos ese código de pedido');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  async function handleSimulateTappSettlement() {
    if (!pedido) return;
    setTappWebhookLoading(true);
    setErrorMsg(null);
    try {
      await apiFetch('/api/tapp/webhook', {
        method: 'POST',
        body: {
          orderReference: pedido.codigo,
          transactionId: pedido.pago_referencia || tappStatusInfo?.transaction_id || undefined,
          status: 'SETTLED',
        },
      });
      emitCenterNotification({
        id: `tapp-settled-${pedido.codigo}`,
        sender: 'TAPP BCRP · La Chuspa',
        title: `Pago TAPP Confirmado · ${pedido.codigo}`,
        subtitle: `${formatSoles(pedido.monto_centavos)} acreditado`,
        detail: 'Confirmación instantánea BCRP recibida vía webhook.',
        tone: 'success',
        placement: 'top',
        sound: 'payment',
      });
      await fetchOrder(pedido.codigo, true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo confirmar el pago TAPP');
    } finally {
      setTappWebhookLoading(false);
    }
  }

  async function handleCancelOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!pedido) return;
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ pedido: PedidoPublico }>(
        `/api/public/pedidos/${encodeURIComponent(pedido.codigo)}/cancelar`,
        {
          method: 'POST',
          body: { cliente_telefono: cancelPhone },
        }
      );
      setPedido(res.pedido);
      onPedidoSynced?.(res.pedido);
      setShowCancelBox(false);
      fetchOrder(pedido.codigo, true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cancelar el pedido');
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!pedido) return;
    setErrorMsg(null);
    try {
      await apiFetch(`/api/public/pedidos/${encodeURIComponent(pedido.codigo)}/resena`, {
        method: 'POST',
        body: {
          cliente_telefono: reviewPhone,
          calificacion: reviewScore,
          comentario: reviewText,
        },
      });
      setHasReview(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo enviar la reseña');
    }
  }

  const stepIndex =
    pedido?.estado === 'PENDIENTE_CONFIRMACION'
      ? 1
      : pedido?.estado === 'CONFIRMADO_PREPARACION'
      ? 2
      : pedido?.estado === 'ENTREGADO_PAGADO'
      ? 3
      : 0;

  return (
    <div className="space-y-8 pb-24 md:pb-12 min-w-0 w-full overflow-x-hidden">
      <section className="rounded-3xl chuspa-paper-card p-4 sm:p-8 space-y-6 min-w-0 w-full overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 min-w-0">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.16em] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
              {t.trackingSubtitle}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#041E42] dark:text-[#F5F2E9] mt-1">
              Consulta tu solicitud
            </h1>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchOrder(codigoInput);
            }}
            className="flex gap-2 w-full sm:w-auto min-w-0"
          >
            <div className="relative flex-1 min-w-0 sm:w-64">
              <Search className="w-4 h-4 text-[#4F5B69] dark:text-[#C8AE5E] absolute left-3.5 top-3.5" />
              <input
                type="text"
                value={codigoInput}
                onChange={(e) => setCodigoInput(e.target.value)}
                placeholder="PED-CUSCO-1234"
                className="w-full min-w-0 min-h-[46px] pl-10 pr-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#141E16] text-sm font-mono-tabular uppercase text-[#041E42] dark:text-[#F5F2E9]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[46px] px-4 sm:px-5 rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 chuspa-tactile-btn"
            >
              {loading ? 'Buscando...' : 'Buscar'}
            </button>
          </form>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-[#C81E5B]/35 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-xs font-medium text-[#C81E5B] dark:text-rose-300 break-words">
            {errorMsg}
          </div>
        )}

        {/* Barra Push Firebase FCM + Service Worker complementario a Realtime Database */}
        {fcmState !== 'unsupported' && (
          <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#18241A] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2.5 text-xs text-[#041E42] dark:text-[#F5F2E9]">
              {fcmState === 'fcm-ready' || fcmState === 'sw-ready' ? (
                <BellRing className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80] shrink-0 mt-0.5 sm:mt-0" />
              ) : (
                <Bell className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E] shrink-0 mt-0.5 sm:mt-0" />
              )}
              <div>
                <p className="font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  {fcmState === 'fcm-ready'
                    ? 'Push Firebase FCM + Service Worker activos'
                    : fcmState === 'sw-ready'
                    ? 'Service Worker Push activo (junto a Realtime Database)'
                    : fcmState === 'denied'
                    ? 'Notificaciones push bloqueadas en el navegador'
                    : 'Notificaciones Push de Pago (FCM + Service Worker)'}
                </p>
                <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8]">
                  {fcmNotice ||
                    'Recibe aviso inmediato en segundo plano cuando tu orden cambie a PAGADO.'}
                </p>
              </div>
            </div>
            {fcmState !== 'fcm-ready' && fcmState !== 'sw-ready' && fcmState !== 'denied' && (
              <button
                type="button"
                disabled={fcmActivating}
                onClick={() => void handleEnableFcmPush()}
                className="min-h-[40px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold whitespace-nowrap shrink-0 chuspa-tactile-btn disabled:opacity-60"
              >
                {fcmActivating ? 'Activando...' : 'Activar alertas push'}
              </button>
            )}
          </div>
        )}

        {!pedido ? (
          <div className="py-12 text-center text-sm text-[#4F5B69] dark:text-[#D5CBB8]">
            Ingresa tu código de pedido o realiza una solicitud desde Inicio para ver el seguimiento en vivo y tus notificaciones WhatsApp.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2 min-w-0">
            <div className="lg:col-span-7 space-y-6 min-w-0">
              {/* Mapa en Vivo A -> B EN LA PARTE SUPERIOR cuando es Taxi (Modo Cliente) */}
              {pedido.categoria === 'TRANSPORTE' && (() => {
                const oLat = pedido.origen_lat ?? -13.5167;
                const oLng = pedido.origen_lng ?? -71.9788;
                const dLat = pedido.destino_lat ?? -13.5357;
                const dLng = pedido.destino_lng ?? -71.9388;
                const cLat = pedido.conductor_lat ?? pedido.unidad_lat ?? undefined;
                const cLng = pedido.conductor_lng ?? pedido.unidad_lng ?? undefined;
                const isOnBoard =
                  pedido.pin_validado === 1 ||
                  pedido.viaje_etapa === 'EN_RUTA_DESTINO' ||
                  pedido.viaje_etapa === 'LLEGADO_DESTINO';
                const hasArrived = pedido.viaje_etapa === 'LLEGADO_DESTINO';
                const activeStartLat = isOnBoard && typeof cLat === 'number' ? cLat : oLat;
                const activeStartLng = isOnBoard && typeof cLng === 'number' ? cLng : oLng;
                const directTripKm = Math.max(0.4, haversineKm(activeStartLat, activeStartLng, dLat, dLng));
                const tripKm = Number(Math.max(0.6, directTripKm * 1.22).toFixed(1));
                const tripEta = isOnBoard
                  ? Math.max(1, Math.round(tripKm * 2.5 + 1))
                  : pedido.eta_min || Math.max(5, Math.round(tripKm * 2.5 + 3));
                const drvDistKm =
                  typeof cLat === 'number' && typeof cLng === 'number'
                    ? Number(Math.max(0.3, haversineKm(cLat, cLng, oLat, oLng) * 1.15).toFixed(1))
                    : null;
                const drvEta = drvDistKm !== null ? Math.max(1, Math.round(drvDistKm * 3.0 + 1)) : null;
                const externalGoogleUrl = `https://www.google.com/maps/dir/?api=1&origin=${activeStartLat},${activeStartLng}&destination=${dLat},${dLng}&travelmode=driving`;

                return (
                  <div className="space-y-3">
                    {/* Mapa grande en tiempo real estilo inDrive sin badges ni botones encimados */}
                    <div className="relative rounded-3xl overflow-hidden border border-[#E2D9C6] dark:border-[#C8AE5E]/25 shadow-2xl bg-white dark:bg-[#141E16]">
                      <CuscoGeoMap
                        mode="TAXI"
                        userLat={oLat}
                        userLng={oLng}
                        originLabel={pedido.origen_texto || 'Punto de recojo A'}
                        destLat={dLat}
                        destLng={dLng}
                        destLabel={pedido.destino_texto || 'Destino B'}
                        driverLat={cLat}
                        driverLng={cLng}
                        driverLabel={
                          pedido.conductor_nombre
                            ? `${pedido.conductor_nombre.split(' ')[0]} · ${pedido.placa || 'Taxi'}`
                            : 'Conductor'
                        }
                        inDrivePickupStyle
                        compactHud
                        showExpandToggle
                        followDriver={isOnBoard && pedido.estado === 'CONFIRMADO_PREPARACION'}
                        activeLeg={isOnBoard ? 'TO_DESTINATION' : 'BOTH'}
                        pins={[]}
                        heightClass="h-[58vh] sm:h-[64vh] lg:h-[680px] min-h-[440px]"
                      />

                      {/* Tarjeta superior flotante A -> B estilo inDrive */}
                      <div className="absolute top-3 left-3 right-3 z-[420] rounded-2xl bg-white/97 dark:bg-[#141E16]/97 border border-[#E2D9C6] dark:border-[#C8AE5E]/35 shadow-xl px-3.5 py-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-[#111827] text-white flex items-center justify-center shrink-0">
                              <MapPin className="w-3.5 h-3.5" />
                            </span>
                            <span className="text-xs sm:text-sm font-semibold text-[#041E42] dark:text-[#F5F2E9] truncate">
                              {pedido.origen_texto || 'Mi ubicación GPS Cusco'}
                            </span>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                              hasArrived
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : isOnBoard
                                  ? 'bg-[#1D56F0]/15 text-[#1D56F0] dark:text-[#93C5FD]'
                                  : 'bg-[#F3F1EA] text-[#041E42] dark:bg-[#1E2C20] dark:text-[#C8AE5E]'
                            }`}
                          >
                            {hasArrived
                              ? 'En destino'
                              : isOnBoard
                                ? `~${tripEta} min`
                                : drvEta !== null
                                  ? `Llega ${drvEta} min`
                                  : 'En camino'}
                          </span>
                        </div>

                        <div className="h-px bg-[#EFEAE0] dark:bg-[#243227]" />

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                              <Flag className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                                {pedido.destino_texto || 'Destino Cusco'}
                              </p>
                              <p className="text-[11px] font-mono-tabular text-[#4F5B69] dark:text-[#B8B2A4]">
                                ~{tripEta} min · {tripKm.toFixed(1)} km
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Acceso discreto a Google Maps externo en la esquina inferior derecha */}
                      <a
                        href={externalGoogleUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir ruta en Google Maps"
                        aria-label="Abrir ruta en Google Maps"
                        className="absolute bottom-3 right-3 z-[420] w-11 h-11 rounded-full bg-white/95 dark:bg-[#141E16]/95 border border-[#E2D9C6] dark:border-[#C8AE5E]/40 text-[#1D56F0] dark:text-[#C8AE5E] shadow-xl flex items-center justify-center hover:bg-[#FAF7F0] dark:hover:bg-[#1B2A1E] active:scale-95 transition-transform"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </div>

                    {/* Barra inferior limpia de estado del conductor */}
                    <div
                      className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                        hasArrived
                          ? 'border-emerald-300 dark:border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/35'
                          : isOnBoard
                            ? 'border-[#1D56F0]/40 dark:border-[#C8AE5E]/40 bg-[#1D56F0]/5 dark:bg-[#18241A]'
                            : 'border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16]'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-bold text-[#041E42] dark:text-[#F5F2E9]">
                        <CarFront className="w-4 h-4 shrink-0 text-[#1D56F0] dark:text-[#C8AE5E]" />
                        <span>
                          {hasArrived
                            ? `¡Llegaste a tu destino! · ${pedido.conductor_nombre || 'Taxi Cusco'}`
                            : isOnBoard
                              ? `Pasajero a bordo · Rumbo a ${pedido.destino_texto || 'Destino B'}`
                              : pedido.conductor_nombre
                                ? `${pedido.conductor_nombre} (${pedido.placa || 'Taxi Cusco'})`
                                : 'Buscando ubicación del conductor'}
                        </span>
                      </div>
                      <span className="font-mono-tabular font-bold text-[#041E42] dark:text-[#C8AE5E]">
                        {hasArrived
                          ? 'En Destino B · Listo para finalizar'
                          : isOnBoard
                            ? `Restante: ${tripEta} min · ${tripKm.toFixed(1)} km`
                            : drvDistKm !== null && drvEta !== null
                              ? `Acercándose: ${drvEta} min · ${drvDistKm.toFixed(1)} km`
                              : `Ruta A → B: ${tripKm.toFixed(1)} km`}
                      </span>
                    </div>

                    {/* Resumen Inferior Ruta Punto A -> Punto B */}
                    <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#141E16] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div className="flex items-center gap-2.5 rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] px-3 py-2 border border-[#E2D9C6]/80 dark:border-[#243227]">
                        <span className="w-6 h-6 rounded-lg bg-[#1D56F0] text-white font-black flex items-center justify-center shrink-0">
                          A
                        </span>
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E]">
                            {t.trackingPointALabel}
                          </p>
                          <p className="font-semibold text-[#041E42] dark:text-[#F5F2E9] truncate">
                            {pedido.origen_texto || 'Mi ubicación GPS Cusco'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] px-3 py-2 border border-[#E2D9C6]/80 dark:border-[#243227]">
                        <span className="w-6 h-6 rounded-lg bg-[#16A34A] text-white font-black flex items-center justify-center shrink-0">
                          B
                        </span>
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#15803D] dark:text-[#4ADE80]">
                            {t.trackingPointBLabel}
                          </p>
                          <p className="font-semibold text-[#041E42] dark:text-[#F5F2E9] truncate">
                            {pedido.destino_texto || 'Destino Cusco'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Ticket principal perforado del pedido */}
              <div className="rounded-3xl chuspa-cream-card p-4 sm:p-6 space-y-4 min-w-0 overflow-hidden">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] uppercase tracking-[0.14em] font-bold text-[#8C7330] dark:text-[#C8AE5E] truncate">
                    Comprobante de pedido
                  </span>
                  <button
                    type="button"
                    onClick={() => fetchOrder(pedido.codigo)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#141E16] text-[#041E42] dark:text-[#F5F2E9] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 chuspa-tactile-btn"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Actualizar</span>
                  </button>
                </div>

                <div className="w-full min-w-0">
                  <PerforatedTicketSummary
                    title={pedido.item_nombre}
                    businessName={pedido.negocio_nombre || 'Comercio La Chuspa'}
                    categoryLabel={RUBRO_LABELS[pedido.categoria]}
                    code={pedido.codigo}
                    totalCentavos={pedido.monto_centavos}
                    lines={[
                      { label: 'Método de pago', value: pedido.metodo_pago },
                      ...(pedido.pago_estado
                        ? [
                            {
                              label: 'Estado del pago',
                              value: `${pedido.pago_estado}${
                                pedido.pago_referencia ? ` · #${pedido.pago_referencia}` : ''
                              }`,
                            },
                          ]
                        : []),
                      ...(pedido.cliente_documento_numero
                        ? [
                            {
                              label: `${pedido.cliente_documento_tipo || 'DNI'} Titular`,
                              value: `${pedido.cliente_nombre} · ${pedido.cliente_documento_numero}`,
                            },
                          ]
                        : []),
                    ]}
                    footerNote={
                      pedido.cliente_documento_numero
                        ? pedido.categoria === 'TRANSPORTE'
                          ? 'Pasajero verificado · Servicio de taxi sin facturación electrónica.'
                          : pedido.cliente_documento_tipo === 'RUC'
                            ? 'Comprobante tributario asignado: Factura Electrónica SUNAT.'
                            : 'Comprobante tributario asignado: Boleta de Venta Electrónica.'
                        : undefined
                    }
                  />
                </div>

                {(pedido.metodo_pago === 'TAPP' || pedido.pago_gateway === 'TAPP_BCRP') && (
                  <div
                    className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0 overflow-hidden ${
                      pedido.pago_estado === 'PAGADO'
                        ? 'border-emerald-300 dark:border-emerald-600/40 bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'border-[#F59E0B] dark:border-[#C8AE5E]/50 bg-[#FAF7F0] dark:bg-[#18241A]'
                    }`}
                  >
                    <div className="space-y-1 text-xs min-w-0 flex-1">
                      <p className="font-bold flex items-start gap-1.5 text-[#041E42] dark:text-[#F5F2E9] break-words">
                        <Zap className="w-4 h-4 text-[#C2410C] dark:text-[#F6C700] shrink-0 mt-0.5" />
                        <span className="min-w-0 break-words">
                          Estado TAPP (BCRP):{' '}
                          {pedido.pago_estado === 'PAGADO'
                            ? 'PAGADO / SETTLED'
                            : pedido.pago_estado || tappStatusInfo?.status || 'PENDIENTE_AUTORIZACION'}
                        </span>
                      </p>
                      <p className="text-xs font-mono-tabular text-[#4F5B69] dark:text-[#D5CBB8] break-all sm:break-words">
                        Ref: {pedido.pago_referencia || tappStatusInfo?.transaction_id || 'Generando...'}
                        {tappStatusInfo?.merchant_tapp_id
                          ? ` · Comercio: ${tappStatusInfo.merchant_tapp_id}`
                          : ''}
                      </p>
                    </div>
                    {pedido.pago_estado !== 'PAGADO' && (
                      <button
                        type="button"
                        disabled={tappWebhookLoading}
                        onClick={handleSimulateTappSettlement}
                        className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold text-center leading-snug chuspa-tactile-btn disabled:opacity-60"
                      >
                        {tappWebhookLoading
                          ? 'Confirmando...'
                          : 'Confirmar Pago TAPP (Webhook Sandbox)'}
                      </button>
                    )}
                  </div>
                )}

                {/* PIN secreto 4 cajas en tarjeta de pergamino cálido + vista Rider */}
                {clientPin && initialCodigo === pedido.codigo && pedido.estado !== 'CANCELADO' && (
                  <div className="rounded-2xl border-2 border-[#D9B000] dark:border-[#C8AE5E]/55 bg-[#FAF7F0] dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] p-5 space-y-4 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-[#F6C700]/25 dark:bg-[#A6904B]/20 border border-[#D9B000] dark:border-[#C8AE5E]/50 flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-5 h-5 text-[#8C7330] dark:text-[#C8AE5E]" />
                        </div>
                        <div>
                          <p className="text-[11px] uppercase tracking-widest font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                            Código de Entrega (4 Dígitos)
                          </p>
                          <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
                            {pedido.conductor_nombre
                              ? `Unidad asignada: ${pedido.conductor_nombre} (${pedido.placa || 'Cusco'})`
                              : `Repartidor verificado · ${pedido.negocio_nombre}`}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2">
                        {clientPin.split('').slice(0, 4).map((digit, i) => (
                          <div
                            key={i}
                            className="w-11 h-12 rounded-xl bg-white dark:bg-[#141E16] border-2 border-[#D9B000] dark:border-[#C8AE5E]/60 flex items-center justify-center font-mono-tabular text-2xl font-black text-[#041E42] dark:text-[#F6C700] shadow-xs"
                          >
                            {digit}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-white dark:bg-[#141E16] border border-[#E2D9C6] dark:border-[#C8AE5E]/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
                      <span className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-[#B45309] dark:text-[#F6C700] shrink-0" />
                        <span>No entregues este código antes de revisar tu pedido o completar el viaje.</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowRiderPreview((v) => !v);
                          setRiderFeedback(null);
                        }}
                        className="text-xs font-bold text-[#041E42] dark:text-[#C8AE5E] hover:underline shrink-0 flex items-center gap-1"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>{showRiderPreview ? 'Ocultar Rider' : 'Vista Rider'}</span>
                      </button>
                    </div>

                    {showRiderPreview && (
                      <div className="space-y-2.5 pt-1">
                        <PinKeypadCard
                          value={riderPinInput}
                          onChange={setRiderPinInput}
                          submitLabel="Simular Validación del Rider"
                          attemptsInfo="Modo Demostración Cliente ↔ Rider"
                          onSubmit={() => {
                            if (riderPinInput === clientPin) {
                              setRiderFeedback({
                                ok: true,
                                msg: 'PIN correcto. El socio puede liquidar y liberar el fondo en garantía.',
                              });
                            } else {
                              setRiderFeedback({
                                ok: false,
                                msg: 'PIN incorrecto. Verifica los 4 dígitos con el cliente.',
                              });
                            }
                          }}
                        />
                        {riderFeedback && (
                          <div
                            className={`rounded-xl px-3.5 py-2 text-xs font-semibold border ${
                              riderFeedback.ok
                                ? 'border-emerald-300 bg-emerald-50 text-[#15803D]'
                                : 'border-rose-300 bg-rose-50 text-[#C81E5B]'
                            }`}
                          >
                            {riderFeedback.msg}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Línea de estados */}
                <div className="space-y-2.5 bg-white dark:bg-[#141E16] rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 p-4">
                  <div className="flex items-center justify-between text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">
                    <span>Estado actual: {ESTADO_LABELS[pedido.estado]}</span>
                    {pedido.eta_min && pedido.estado === 'CONFIRMADO_PREPARACION' && (
                      <span className="font-mono-tabular text-[#8C7330] dark:text-[#C8AE5E]">
                        Llegada estimada: {pedido.eta_min} min
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {['Recibido', 'Confirmado', 'Completado'].map((lbl, idx) => {
                      const active = stepIndex >= idx + 1;
                      return (
                        <div key={lbl} className="space-y-1.5">
                          <div
                            className={`h-2 rounded-full ${
                              pedido.estado === 'CANCELADO'
                                ? 'bg-rose-200 dark:bg-rose-900/50'
                                : active
                                ? 'bg-[#F6C700] dark:bg-[#C8AE5E]'
                                : 'bg-[#ECE4D4] dark:bg-white/10'
                            }`}
                          />
                          <p className="text-xs font-medium text-[#4F5B69] dark:text-[#D5CBB8]">{lbl}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Cancelación del cliente con teléfono */}
                {(pedido.estado === 'PENDIENTE_CONFIRMACION' ||
                  pedido.estado === 'CONFIRMADO_PREPARACION') && (
                  <div className="pt-2 chuspa-ticket-divider">
                    {!showCancelBox ? (
                      <button
                        type="button"
                        onClick={() => setShowCancelBox(true)}
                        className="min-h-[44px] text-xs font-bold text-[#C81E5B] hover:underline"
                      >
                        Cancelar este pedido
                      </button>
                    ) : (
                      <form onSubmit={handleCancelOrder} className="flex flex-col sm:flex-row gap-2 pt-2">
                        <input
                          type="tel"
                          required
                          value={cancelPhone}
                          onChange={(e) => setCancelPhone(e.target.value)}
                          placeholder="Confirma tu WhatsApp del pedido"
                          className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#141E16] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                        />
                        <button
                          type="submit"
                          className="min-h-[44px] px-4 rounded-xl bg-[#C81E5B] text-white text-xs font-bold chuspa-tactile-btn"
                        >
                          Confirmar cancelación
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowCancelBox(false)}
                          className="min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#141E16] text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9]"
                        >
                          Volver
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* Reseña verificada y Comprobante Electrónico al completar */}
                {pedido.estado === 'ENTREGADO_PAGADO' && (
                  <div className="pt-4 chuspa-ticket-divider space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-1.5 text-[#16A34A] dark:text-[#4ADE80] font-bold">
                        <CheckCircle2 className="w-4 h-4" />
                        Servicio concretado
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono-tabular font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                          Puntos acumulados: {puntos} pts
                        </span>
                        {pedido.categoria !== 'TRANSPORTE' ? (
                          <button
                            type="button"
                            disabled={loadingInvoice}
                            onClick={async () => {
                              setLoadingInvoice(true);
                              try {
                                const r = await apiFetch<{ comprobante: ComprobanteElectronico }>(
                                  `/api/public/pedidos/${encodeURIComponent(pedido.codigo)}/comprobante`
                                );
                                setInvoiceData(r.comprobante);
                              } catch {
                                setInvoiceData(buildComprobanteFromOrder(pedido));
                              } finally {
                                setLoadingInvoice(false);
                              }
                            }}
                            className="min-h-[42px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1.5 chuspa-tactile-btn"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>
                              {loadingInvoice
                                ? 'Generando...'
                                : pedido.cliente_documento_tipo === 'RUC'
                                ? 'Ver / Imprimir Factura'
                                : 'Ver / Imprimir Boleta'}
                            </span>
                          </button>
                        ) : (
                          <span className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
                            Viaje en taxi · Sin facturación electrónica
                          </span>
                        )}
                      </div>
                    </div>
                    {hasReview ? (
                      <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
                        Gracias por registrar tu reseña verificada.
                      </p>
                    ) : (
                      <form onSubmit={handleSubmitReview} className="space-y-2.5 bg-white dark:bg-[#141E16] rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 p-4">
                        <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">Califica tu experiencia</p>
                        <div className="flex items-center gap-1.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setReviewScore(n)}
                              className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#18241A] flex items-center justify-center"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  n <= reviewScore ? 'fill-[#F6C700] text-[#D9B000] dark:fill-[#C8AE5E] dark:text-[#C8AE5E]' : 'text-[#8A949E]'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                        <input
                          type="tel"
                          required
                          value={reviewPhone}
                          onChange={(e) => setReviewPhone(e.target.value)}
                          placeholder="Confirma tu WhatsApp"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#0E150F] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                        />
                        <input
                          type="text"
                          required
                          value={reviewText}
                          onChange={(e) => setReviewText(e.target.value)}
                          placeholder="Comentario breve sobre el servicio"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#0E150F] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                        />
                        <button
                          type="submit"
                          className="min-h-[44px] px-5 rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white text-xs font-bold chuspa-tactile-btn"
                        >
                          Publicar Reseña Verificada
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Vista previa de mensajes WhatsApp */}
            <div className="lg:col-span-5 rounded-3xl chuspa-notebook-pad p-4 sm:p-6 space-y-4 min-w-0 overflow-hidden">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                  <h3 className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">Notificaciones WhatsApp</h3>
                </div>
                <span className="text-xs font-mono-tabular font-semibold text-[#16A34A] dark:text-[#4ADE80] shrink-0">
                  Cloud API Ready
                </span>
              </div>
              <div className="space-y-3 min-w-0">
                {logs.length === 0 ? (
                  <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">Sin mensajes registrados aún.</p>
                ) : (
                  logs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-3.5 space-y-1 shadow-xs min-w-0 overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-[#4F5B69] dark:text-[#D5CBB8] min-w-0">
                        <span className="font-mono-tabular font-semibold text-[#16A34A] dark:text-[#4ADE80] truncate min-w-0">
                          {log.plantilla}
                        </span>
                        <span className="shrink-0">{log.estado}</span>
                      </div>
                      <p className="text-xs leading-relaxed text-[#041E42] dark:text-[#F5F2E9] break-words">{log.mensaje}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {invoiceData && (
        <ElectronicInvoiceModal
          comprobante={invoiceData}
          onClose={() => setInvoiceData(null)}
        />
      )}
    </div>
  );
};
