import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  BadgeCheck,
  BedDouble,
  Briefcase,
  CarFront,
  Compass,
  Grid,
  Home,
  MapPin,
  MapPinned,
  MessageCircle,
  Moon,
  Plane,
  PlaneLanding,
  Shield,
  Siren,
  Store,
  Sun,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel.tsx';
import { BusinessPanel } from './components/BusinessPanel.tsx';
import { ClientPortal } from './components/ClientPortal.tsx';
import { CuscoGameWorld3D } from './components/CuscoGameWorld3D.tsx';
import type {
  Cusco3DLandmarkAction,
  Cusco3DScenarioId,
} from './components/cusco3d/cusco3dModels.ts';
import { EmergencyDispatchCenter } from './components/DispatchAndRouteModules.tsx';
import { GlowingNotificationCardHost } from './components/GlowingNotificationCard.tsx';
import { OrderTracking } from './components/OrderTracking.tsx';
import {
  PlanetsLocationSideWidget,
  type ActiveSearchZoneState,
} from './components/PlanetsLocationSideWidget.tsx';
import { WeChatAuthFlow } from './components/WeChatAuthFlow.tsx';
import { WeChatWorkspace, type ChatTargetSignal } from './components/WeChatWorkspace.tsx';
import { apiFetch } from './lib/api.ts';
import { findClosestSearchZone, PERU_SEARCH_ZONES } from './lib/cuscoMarkets.ts';
import {
  bindFcmOrderSubscription,
  notifyOrderPaidViaServiceWorker,
  registerFcmServiceWorker,
  subscribeOpenPaidOrderEvents,
} from './lib/fcmPush.ts';
import {
  isFirebaseRtdbMode,
  subscribeFirebaseRtdbMode,
  subscribeFirebaseRtdbPath,
} from './lib/firebaseRtdb.ts';
import { LanguageProvider, useI18n } from './lib/i18n.tsx';
import {
  isNotificationSoundEnabled,
  playArcadeMenuConfirm,
  playArcadeMenuWhoosh,
  setNotificationSoundEnabled,
  subscribeNotificationSoundToggle,
  unlockNotificationAudio,
} from './lib/notificationSounds.ts';
import { emitCenterNotification } from './lib/notifications.ts';
import {
  readDualJson,
  removeDualStorage,
  writeDualJson,
} from './lib/dualStorage.ts';
import {
  ESTADO_LABELS,
  formatSoles,
  type ActiveOrderLockInfo,
  type MainWeChatTab,
  type PedidoPublico,
  type Rubro,
  type SharedCustomerDoc,
  type UserAccount,
} from './types.ts';

type ViewMode = 'CONCIERGE' | 'SEGUIMIENTO' | 'NEGOCIO' | 'CENTRAL_SOS' | 'ADMIN';

const APP_NAV_KEY = 'lachuspa_app_nav_state_v1';
const APP_SESSION_KEY = 'lachuspa_tab_user_session_v1';
const APP_SEARCH_ZONE_KEY = 'lachuspa_search_zone_v1';

function navToHash(view: ViewMode, wechatTab: MainWeChatTab): string {
  if (view === 'SEGUIMIENTO') return '#/seguimiento';
  if (view === 'NEGOCIO') return '#/negocio';
  if (view === 'CENTRAL_SOS') return '#/sos';
  if (view === 'ADMIN') return '#/admin';
  if (wechatTab === 'CHATS') return '#/chats';
  if (wechatTab === 'CONTACTOS') return '#/contactos';
  if (wechatTab === 'DESCUBRIR') return '#/descubrir';
  if (wechatTab === 'YO') return '#/yo';
  return '#/centro';
}

function hashToNav(rawHash: string): { view: ViewMode; wechatTab: MainWeChatTab } | null {
  const clean = rawHash.replace(/^#\/?/, '').trim().toLowerCase();
  if (!clean) return null;
  if (clean === 'seguimiento') return { view: 'SEGUIMIENTO', wechatTab: 'CENTER_HUB' };
  if (clean === 'negocio') return { view: 'NEGOCIO', wechatTab: 'CENTER_HUB' };
  if (clean === 'sos') return { view: 'CENTRAL_SOS', wechatTab: 'CENTER_HUB' };
  if (clean === 'admin') return { view: 'ADMIN', wechatTab: 'CENTER_HUB' };
  if (clean === 'chats') return { view: 'CONCIERGE', wechatTab: 'CHATS' };
  if (clean === 'contactos') return { view: 'CONCIERGE', wechatTab: 'CONTACTOS' };
  if (clean === 'descubrir') return { view: 'CONCIERGE', wechatTab: 'DESCUBRIR' };
  if (clean === 'yo') return { view: 'CONCIERGE', wechatTab: 'YO' };
  if (clean === 'centro' || clean === 'inicio') return { view: 'CONCIERGE', wechatTab: 'CENTER_HUB' };
  return null;
}

function readPersistedNav(): {
  view?: ViewMode;
  wechatTab?: MainWeChatTab;
  authLanguage?: string;
} {
  try {
    if (typeof window === 'undefined') return {};
    const fromHash = hashToNav(window.location.hash);
    const raw =
      window.sessionStorage.getItem(APP_NAV_KEY) || window.localStorage.getItem(APP_NAV_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const base = parsed && typeof parsed === 'object' ? parsed : {};
    if (fromHash) {
      return { ...base, view: fromHash.view, wechatTab: fromHash.wechatTab };
    }
    return base;
  } catch {
    return {};
  }
}

function readPersistedTabSession(): {
  token: string;
  usuario: UserAccount;
  lastOrderCodigo?: string | null;
  lastOrderPin?: string | null;
} | null {
  try {
    if (typeof window === 'undefined') return null;
    const parsed = readDualJson<{
      token?: string;
      usuario?: UserAccount;
      lastOrderCodigo?: string | null;
      lastOrderPin?: string | null;
    }>(APP_SESSION_KEY);
    if (parsed && typeof parsed.token === 'string' && parsed.usuario?.id) {
      return {
        token: parsed.token,
        usuario: parsed.usuario,
        lastOrderCodigo: parsed.lastOrderCodigo ?? null,
        lastOrderPin: parsed.lastOrderPin ?? null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const initialNav = React.useMemo(() => readPersistedNav(), []);
  const initialTabSession = React.useMemo(() => readPersistedTabSession(), []);
  const [authLanguage, setAuthLanguage] = useState(
    () => initialTabSession?.usuario?.idioma || initialNav.authLanguage || 'Español (Perú)'
  );

  return (
    <LanguageProvider language={authLanguage}>
      <AppContent
        initialNav={initialNav}
        initialTabSession={initialTabSession}
        authLanguage={authLanguage}
        setAuthLanguage={setAuthLanguage}
      />
    </LanguageProvider>
  );
}

function AppContent({
  initialNav,
  initialTabSession,
  authLanguage,
  setAuthLanguage,
}: {
  initialNav: { view?: ViewMode; wechatTab?: MainWeChatTab; authLanguage?: string };
  initialTabSession: {
    token: string;
    usuario: UserAccount;
    lastOrderCodigo?: string | null;
    lastOrderPin?: string | null;
  } | null;
  authLanguage: string;
  setAuthLanguage: React.Dispatch<React.SetStateAction<string>>;
}) {
  const { t } = useI18n();
  const [view, setView] = useState<ViewMode>(() => {
    const v = initialNav.view;
    return v === 'SEGUIMIENTO' || v === 'NEGOCIO' || v === 'CENTRAL_SOS' || v === 'ADMIN' || v === 'CONCIERGE'
      ? v
      : 'CONCIERGE';
  });
  const [wechatTab, setWechatTab] = useState<MainWeChatTab>(() => {
    const tab = initialNav.wechatTab;
    return tab === 'CHATS' || tab === 'CONTACTOS' || tab === 'DESCUBRIR' || tab === 'YO' || tab === 'CENTER_HUB'
      ? tab
      : 'CENTER_HUB';
  });
  const [centerMenuOpen, setCenterMenuOpen] = useState(false);

  // Sesión de usuario vinculada únicamente a la pestaña (sessionStorage) para conservar la pantalla al refrescar
  const [userSession, setUserSession] = useState<{
    token: string;
    usuario: UserAccount;
  } | null>(() =>
    initialTabSession
      ? { token: initialTabSession.token, usuario: initialTabSession.usuario }
      : null
  );

  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [customerDoc, setCustomerDoc] = useState<SharedCustomerDoc | null>(() => {
    if (!initialTabSession?.usuario) return null;
    const u = initialTabSession.usuario;
    return {
      tipo: u.documento_tipo,
      numero: u.documento_numero,
      nombre: u.nombre,
      direccionFiscal: u.direccion_fiscal || '',
      whatsapp: u.whatsapp,
      paisCodigo: u.pais_codigo,
      paisNombre: u.pais_nombre,
      verificado: true,
      fuente:
        u.documento_tipo === 'RUC'
          ? 'SUNAT'
          : u.documento_tipo === 'EXTRANJERO'
          ? 'MIGRACIONES_EXTRANJERO'
          : 'RENIEC',
    };
  });
  const [lastOrderCodigo, setLastOrderCodigo] = useState<string | null>(
    () => initialTabSession?.lastOrderCodigo || null
  );
  const [lastOrderPin, setLastOrderPin] = useState<string | null>(
    () => initialTabSession?.lastOrderPin || null
  );
  const [activeOrderLock, setActiveOrderLock] = useState<ActiveOrderLockInfo | null>(null);
  const [assistantSignal, setAssistantSignal] = useState(0);
  const [sosSignal, setSosSignal] = useState(0);
  const [externalPromptSignal, setExternalPromptSignal] = useState<{
    seq: number;
    query: string;
    categoria?: Rubro;
  } | null>(null);
  const [chatTargetSignal, setChatTargetSignal] = useState<ChatTargetSignal | null>(null);
  const [businessCatalogSignal, setBusinessCatalogSignal] = useState<{
    seq: number;
    negocioId: number;
  } | null>(null);
  const [earthPlanetSignal, setEarthPlanetSignal] = useState<{
    seq: number;
    planet: Cusco3DLandmarkAction;
  } | null>(null);
  const [wechatUnreadCount, setWechatUnreadCount] = useState(0);
  const [isStaticHome, setIsStaticHome] = useState(true);
  const [portal3DScenario, setPortal3DScenario] = useState<Cusco3DScenarioId>('HOME');
  const [explore3DMode, setExplore3DMode] = useState(false);
  const [selectedSearchZone, setSelectedSearchZone] = useState<ActiveSearchZoneState>(() => {
    const saved = readDualJson<Partial<ActiveSearchZoneState>>(APP_SEARCH_ZONE_KEY);
    if (
      saved &&
      typeof saved.lat === 'number' &&
      typeof saved.lng === 'number' &&
      typeof saved.city === 'string' &&
      saved.city.trim().length > 0
    ) {
      return {
        id: saved.id || 'saved-zone',
        label: saved.label || saved.city,
        city: saved.city,
        bookingCity: saved.bookingCity || findClosestSearchZone(saved.lat, saved.lng).bookingCity,
        regionLabel: saved.regionLabel || 'Perú',
        lat: saved.lat,
        lng: saved.lng,
        defaultRadiusKm: saved.defaultRadiusKm || 10,
        gpsVerificado: Boolean(saved.gpsVerificado),
        seq: 0,
      };
    }
    const base = PERU_SEARCH_ZONES[0];
    return {
      id: base.id,
      label: base.label,
      city: base.city,
      bookingCity: base.bookingCity,
      regionLabel: base.regionLabel,
      lat: base.lat,
      lng: base.lng,
      defaultRadiusKm: base.defaultRadiusKm,
      gpsVerificado: false,
      seq: 0,
    };
  });

  function handleSelectSearchZone(next: Omit<ActiveSearchZoneState, 'seq'>) {
    setSelectedSearchZone((prev) => {
      const updated: ActiveSearchZoneState = {
        ...next,
        seq: (prev?.seq || 0) + 1,
      };
      writeDualJson(APP_SEARCH_ZONE_KEY, updated);
      return updated;
    });
    setCustomerDoc((prev) =>
      prev
        ? {
            ...prev,
            lat: next.lat,
            lng: next.lng,
            gpsVerificado: next.gpsVerificado,
          }
        : prev
    );
  }

  const [rtdbMode, setRtdbMode] = useState(() => isFirebaseRtdbMode());
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('lachuspa_theme_mode_v1') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => subscribeFirebaseRtdbMode(setRtdbMode), []);
  useEffect(() => subscribeNotificationSoundToggle(setSoundEnabled), []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem('lachuspa_theme_mode_v1', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      const payload = JSON.stringify({ view, wechatTab, authLanguage });
      window.sessionStorage.setItem(APP_NAV_KEY, payload);
      window.localStorage.setItem(APP_NAV_KEY, payload);
    } catch {
      // ignore storage errors
    }
  }, [view, wechatTab, authLanguage]);

  const isClientGateActive =
    !userSession && (view === 'CONCIERGE' || view === 'SEGUIMIENTO');

  useEffect(() => {
    if (typeof window === 'undefined' || isClientGateActive) return;
    const targetHash = navToHash(view, wechatTab);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }, [view, wechatTab, isClientGateActive]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHashChange = () => {
      const next = hashToNav(window.location.hash);
      if (next) {
        setView(next.view);
        setWechatTab(next.wechatTab);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    try {
      if (userSession) {
        writeDualJson(APP_SESSION_KEY, {
          token: userSession.token,
          usuario: userSession.usuario,
          lastOrderCodigo,
          lastOrderPin,
        });
      } else {
        removeDualStorage(APP_SESSION_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [userSession, lastOrderCodigo, lastOrderPin]);

  useEffect(() => {
    const onUnlock = () => unlockNotificationAudio();
    window.addEventListener('pointerdown', onUnlock, { once: true });
    window.addEventListener('keydown', onUnlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onUnlock);
      window.removeEventListener('keydown', onUnlock);
    };
  }, []);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    void registerFcmServiceWorker();
    const unsubOpen = subscribeOpenPaidOrderEvents((orderCode) => {
      setLastOrderCodigo(orderCode);
      setWechatTab('CENTER_HUB');
      setView('SEGUIMIENTO');
      setCenterMenuOpen(false);
    });
    return () => unsubOpen();
  }, []);

  const lastKnownOrderEstadoRef = useRef<Record<string, string>>({});

  useEffect(() => {
    const code = (lastOrderCodigo || '').trim().toUpperCase();
    if (!code) return;
    void bindFcmOrderSubscription(code);
    if (view === 'SEGUIMIENTO') return;

    let cancelled = false;
    let alreadyPaid = false;

    const checkOrderStatus = async (isInitialSeed = false) => {
      const t0 = performance.now();
      try {
        const res = await apiFetch<{ pedido?: PedidoPublico }>(
          `/api/public/pedidos/${encodeURIComponent(code)}`
        );
        if (cancelled || !res?.pedido) return;
        const p = res.pedido;
        syncActiveOrderLockFromPedido(p);
        const prevEstado = lastKnownOrderEstadoRef.current[code];
        lastKnownOrderEstadoRef.current[code] = p.estado;

        if (!isInitialSeed && prevEstado && prevEstado !== p.estado) {
          const isAccepted = p.estado === 'CONFIRMADO_PREPARACION';
          const isDelivered = p.estado === 'ENTREGADO_PAGADO';
          const isCanceled = p.estado === 'CANCELADO';
          if (isAccepted || isDelivered || isCanceled) {
            const ms = Math.max(12, Math.round(performance.now() - t0));
            emitCenterNotification({
              id: `order-status-${p.codigo}-${p.estado}`,
              badge: isAccepted
                ? 'Pedido Aceptado · Tiempo Real'
                : isDelivered
                ? 'Pedido Entregado · Completado'
                : 'Actualización de Pedido',
              sender: p.negocio_nombre || 'La Chuspa',
              title: isAccepted
                ? `¡Pedido aceptado por ${p.negocio_nombre}!`
                : isDelivered
                ? `¡Pedido completado · ${p.codigo}!`
                : `Pedido actualizado · ${p.codigo}`,
              subtitle: `${p.item_nombre} · ${formatSoles(p.monto_centavos)} (${ESTADO_LABELS[p.estado]})`,
              detail:
                p.eta_min && isAccepted
                  ? `El negocio confirmó tu solicitud. Tiempo estimado: ${p.eta_min} minutos.`
                  : `Tu solicitud ${p.codigo} cambió a ${ESTADO_LABELS[p.estado]}.`,
              tone: isCanceled ? 'warning' : 'success',
              placement: 'center',
              sound: isAccepted ? 'accepted' : isDelivered ? 'payment' : 'whatsapp',
              meta: `${p.codigo} · ${p.metodo_pago}`,
              responseMs: ms,
              speakText: isAccepted
                ? `Tu pedido ${p.codigo} fue aceptado por ${p.negocio_nombre}.`
                : `Tu pedido ${p.codigo} pasó a ${ESTADO_LABELS[p.estado]}.`,
            });
          }
        }

        const isPaid =
          p.pago_estado === 'PAGADO' ||
          p.pago_estado === 'approved' ||
          p.estado === 'ENTREGADO_PAGADO';
        if (isPaid && !alreadyPaid) {
          alreadyPaid = true;
          void notifyOrderPaidViaServiceWorker({
            orderCode: p.codigo,
            amountCentavos: p.monto_centavos,
            businessName: p.negocio_nombre,
            paymentGateway: p.pago_gateway || p.metodo_pago,
            paymentRef: p.pago_referencia || undefined,
            source: 'RTDB',
          });
        }
      } catch {
        // silent background check
      }
    };

    void checkOrderStatus(true);
    const pollId = window.setInterval(() => {
      void checkOrderStatus(false);
    }, 3500);
    const unsubPedido = subscribeFirebaseRtdbPath(`pedidos/${code}`, () => {
      void checkOrderStatus(false);
    });
    const unsubFcmEv = subscribeFirebaseRtdbPath(`fcm_events/${code}`, () => {
      void checkOrderStatus(false);
    });
    return () => {
      cancelled = true;
      window.clearInterval(pollId);
      unsubPedido();
      unsubFcmEv();
    };
  }, [lastOrderCodigo, view]);

  function syncCustomerDocFromUser(u: UserAccount) {
    setCustomerDoc((prev) => ({
      tipo: u.documento_tipo,
      numero: u.documento_numero,
      nombre: u.nombre,
      direccionFiscal: u.direccion_fiscal || prev?.direccionFiscal || '',
      whatsapp: u.whatsapp,
      paisCodigo: u.pais_codigo,
      paisNombre: u.pais_nombre,
      lat: prev?.lat,
      lng: prev?.lng,
      gpsVerificado: prev?.gpsVerificado,
      verificado: true,
      fuente:
        u.documento_tipo === 'RUC'
          ? 'SUNAT'
          : u.documento_tipo === 'EXTRANJERO'
          ? 'MIGRACIONES_EXTRANJERO'
          : 'RENIEC',
    }));
  }

  function syncActiveOrderLockFromPedido(p: PedidoPublico | null) {
    if (!p) {
      setActiveOrderLock(null);
      return;
    }
    if (p.estado === 'PENDIENTE_CONFIRMACION' || p.estado === 'CONFIRMADO_PREPARACION') {
      setActiveOrderLock({
        codigo: p.codigo,
        estado: p.estado,
        categoria: p.categoria,
        itemNombre: p.item_nombre,
        negocioNombre: p.negocio_nombre || 'La Chuspa Cusco',
      });
    } else {
      setActiveOrderLock(null);
    }
  }

  function handleUserAuthenticated(payload: { token: string; usuario: UserAccount }) {
    try {
      removeDualStorage('lachuspa_client_subtab_v1');
      removeDualStorage('lachuspa_client_workflow_v1');
      window.history.replaceState(null, '', '#/centro');
    } catch {
      // ignore history errors
    }
    setUserSession(payload);
    if (payload.usuario?.idioma) {
      setAuthLanguage(payload.usuario.idioma);
    }
    syncCustomerDocFromUser(payload.usuario);
    setView('CONCIERGE');
    setWechatTab('CENTER_HUB');
    setCenterMenuOpen(false);
  }

  function handleUsuarioUpdated(updated: UserAccount) {
    setUserSession((prev) => (prev ? { ...prev, usuario: updated } : prev));
    if (updated?.idioma) {
      setAuthLanguage(updated.idioma);
    }
    syncCustomerDocFromUser(updated);
  }

  function handleLogout() {
    try {
      removeDualStorage(APP_SESSION_KEY);
      removeDualStorage('lachuspa_client_subtab_v1');
      removeDualStorage('lachuspa_client_workflow_v1');
      removeDualStorage('lachuspa_tracking_codigo_v1');
      const rawDraft =
        window.sessionStorage.getItem('lachuspa_auth_flow_state_v1') ||
        window.localStorage.getItem('lachuspa_auth_flow_state_v1');
      const parsedDraft = rawDraft ? JSON.parse(rawDraft) : {};
      const nextDraft = JSON.stringify({ ...parsedDraft, screen: 'LOGIN' });
      window.sessionStorage.setItem('lachuspa_auth_flow_state_v1', nextDraft);
      window.localStorage.setItem('lachuspa_auth_flow_state_v1', nextDraft);
      window.history.replaceState(null, '', '#/login');
    } catch {
      // ignore storage errors
    }
    setUserSession(null);
    setCustomerDoc(null);
    setLastOrderCodigo(null);
    setLastOrderPin(null);
    setActiveOrderLock(null);
    setWechatTab('CENTER_HUB');
    setView('CONCIERGE');
    setCenterMenuOpen(false);
  }

  function handleCustomerDocVerified(doc: SharedCustomerDoc) {
    setCustomerDoc((prev) => ({
      ...prev,
      ...doc,
      whatsapp: doc.whatsapp || prev?.whatsapp,
      paisCodigo: doc.paisCodigo || prev?.paisCodigo,
      paisNombre: doc.paisNombre || prev?.paisNombre,
      lat: typeof doc.lat === 'number' ? doc.lat : prev?.lat,
      lng: typeof doc.lng === 'number' ? doc.lng : prev?.lng,
      gpsVerificado: doc.gpsVerificado ?? prev?.gpsVerificado,
    }));
  }

  function handleOrderCreated(pedido: PedidoPublico, pin: string) {
    setLastOrderCodigo(pedido.codigo);
    setLastOrderPin(pin);
    syncActiveOrderLockFromPedido(pedido);
    setWechatTab('CENTER_HUB');
    setView('SEGUIMIENTO');
  }

  function redirectLockedOrder(label: string): boolean {
    if (!activeOrderLock) return false;
    emitCenterNotification({
      id: `active-order-lock-${activeOrderLock.codigo}`,
      badge: 'Servicio en curso',
      title: `Pedido ${activeOrderLock.codigo} activo (${ESTADO_LABELS[activeOrderLock.estado]})`,
      subtitle: `${activeOrderLock.itemNombre} · ${activeOrderLock.negocioNombre}`,
      detail: `Finaliza o cancela tu servicio actual antes de abrir "${label}". Te llevamos al seguimiento en vivo.`,
      tone: 'warning',
      placement: 'top',
    });
    setExplore3DMode(false);
    setCenterMenuOpen(false);
    setWechatTab('CENTER_HUB');
    setView('SEGUIMIENTO');
    return true;
  }

  function triggerAssistantSphere() {
    setWechatTab('CENTER_HUB');
    setView('CONCIERGE');
    setCenterMenuOpen(false);
    setAssistantSignal((n) => n + 1);
  }

  function triggerSosModal() {
    setWechatTab('CENTER_HUB');
    setView('CONCIERGE');
    setCenterMenuOpen(false);
    setSosSignal((n) => n + 1);
  }

  function handleOpenConciergeQuery(query: string, categoria?: Rubro) {
    if (redirectLockedOrder(query || 'otro servicio')) return;
    setExplore3DMode(false);
    setWechatTab('CENTER_HUB');
    setView('CONCIERGE');
    setCenterMenuOpen(false);
    setExternalPromptSignal((prev) => ({
      seq: (prev?.seq || 0) + 1,
      query,
      categoria,
    }));
  }

  function handleOpenBusinessChat(
    negocioId: number,
    negocioName: string,
    product?: { titulo: string; precioCentavos: number; fotoUrl?: string | null }
  ) {
    setExplore3DMode(false);
    setCenterMenuOpen(false);
    setView('CONCIERGE');
    setWechatTab('CHATS');
    setChatTargetSignal((prev) => ({
      seq: (prev?.seq || 0) + 1,
      conversacionId: `negocio_${negocioId}`,
      prefillText: product
        ? `Hola ${negocioName}, quiero consultar por "${product.titulo}" (${formatSoles(product.precioCentavos)}).`
        : `Hola ${negocioName}, deseo consultar sobre sus productos y precios.`,
      productMeta: product
        ? {
            producto_titulo: product.titulo,
            producto_precio_centavos: product.precioCentavos,
            producto_foto_url: product.fotoUrl || null,
          }
        : undefined,
    }));
  }

  function handleOpenBusinessCatalog(negocioId: number) {
    if (redirectLockedOrder('otro negocio')) return;
    setExplore3DMode(false);
    setCenterMenuOpen(false);
    setView('CONCIERGE');
    setWechatTab('CENTER_HUB');
    setBusinessCatalogSignal((prev) => ({
      seq: (prev?.seq || 0) + 1,
      negocioId,
    }));
  }

  function handleSelect3DLandmark(action: Cusco3DLandmarkAction) {
    playArcadeMenuConfirm();
    setExplore3DMode(false);
    if (isClientGateActive) {
      if (action === 'TAXI' || action === 'COMERCIOS') {
        setView('NEGOCIO');
        return;
      }
      return;
    }
    if (action === 'CHASQUI') {
      triggerAssistantSphere();
      return;
    }
    if (redirectLockedOrder(action)) return;
    setCenterMenuOpen(false);
    setView('CONCIERGE');
    setWechatTab('CENTER_HUB');
    setEarthPlanetSignal((prev) => ({
      seq: (prev?.seq || 0) + 1,
      planet: action,
    }));
  }

  const effective3DScenario: Cusco3DScenarioId =
    view === 'NEGOCIO'
      ? 'NEGOCIO'
      : view === 'CENTRAL_SOS'
      ? 'SOS'
      : view === 'SEGUIMIENTO'
      ? 'SEGUIMIENTO'
      : view === 'ADMIN'
      ? 'ADMIN'
      : portal3DScenario;

  const isStaticUniverseHome = Boolean(
    !isClientGateActive &&
      userSession &&
      view === 'CONCIERGE' &&
      wechatTab === 'CENTER_HUB' &&
      isStaticHome
  );

  const world3DCanvasNode = (
    <CuscoGameWorld3D
      scenario={effective3DScenario}
      darkMode={darkMode}
      exploreMode={explore3DMode}
      showPlanetLabels={
        !isClientGateActive &&
        ((view === 'CONCIERGE' && wechatTab === 'CENTER_HUB' && isStaticHome) || explore3DMode)
      }
      onToggleExploreMode={() => {
        playArcadeMenuWhoosh();
        setExplore3DMode((v) => !v);
      }}
      onSelectLandmark={handleSelect3DLandmark}
      showHud={effective3DScenario !== 'MAPA_SKY' && !isStaticUniverseHome}
    />
  );

  if (isClientGateActive) {
    return (
      <div className="relative min-h-[100dvh] w-full bg-[#07111F]">
        <div className="relative z-10 min-h-[100dvh]">
          <GlowingNotificationCardHost />
          <WeChatAuthFlow
            initialLanguage={authLanguage}
            onLanguageChange={setAuthLanguage}
            onAuthenticated={handleUserAuthenticated}
            onSwitchOperationalView={(opView) => {
              setView(opView);
            }}
          />
        </div>
      </div>
    );
  }

  const isOperationalPanelView =
    view === 'NEGOCIO' || view === 'CENTRAL_SOS' || view === 'ADMIN';

  if (!userSession && isOperationalPanelView) {
    const opHeaderTitle =
      view === 'NEGOCIO'
        ? 'Portal Multinegocio'
        : view === 'CENTRAL_SOS'
        ? 'Central de Emergencias'
        : 'Administración HQ';
    return (
      <div className="min-h-[100dvh] w-full max-w-full bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] flex flex-col overflow-x-hidden">
        <GlowingNotificationCardHost />
        <header className="h-14 w-full bg-[#041E42] text-white border-b border-[#C8AE5E]/25 px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-30 shrink-0">
          <button
            type="button"
            onClick={() => {
              playArcadeMenuWhoosh();
              setView('CONCIERGE');
            }}
            aria-label={t.backToLogin}
            className="min-h-[40px] min-w-[40px] -ml-1 px-2 flex items-center gap-1.5 text-white rounded-xl hover:bg-white/10 shrink-0 sf-arcade-btn"
          >
            <ArrowLeft className="w-5 h-5 shrink-0" />
            <span className="hidden sm:inline text-xs font-semibold">Inicio</span>
          </button>
          <span className="text-sm font-bold text-[#F6C700] truncate text-center px-1">
            {opHeaderTitle}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/18 border border-white/18 flex items-center justify-center text-[#F6C700] dark:text-[#C8AE5E] shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={triggerSosModal}
              aria-label={t.btnSos}
              className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white text-xs font-extrabold tracking-wide whitespace-nowrap shrink-0 flex items-center gap-1 shadow-sm"
            >
              <Siren className="w-3.5 h-3.5 shrink-0" />
              <span>{t.btnSos}</span>
            </button>
          </div>
        </header>
        <main className="flex-1 w-full flex flex-col">
          {view === 'NEGOCIO' ? (
            <BusinessPanel />
          ) : view === 'CENTRAL_SOS' ? (
            <EmergencyDispatchCenter />
          ) : (
            <AdminPanel />
          )}
        </main>
      </div>
    );
  }

  const centerHubModules: Array<{
    id: ViewMode | 'CHAT_AGENTE';
    label: string;
    desc: string;
    icon: React.ReactNode;
    accent: string;
    onClick: () => void;
  }> = [
    {
      id: 'CONCIERGE',
      label: t.navHome,
      desc: t.clientHeroHeading,
      icon: <Compass className="w-5 h-5 text-[#041E42]" />,
      accent: 'bg-[#F6C700]',
      onClick: triggerAssistantSphere,
    },
    {
      id: 'CHAT_AGENTE',
      label: t.navChats,
      desc: 'Conversación directa por voz, GPS o texto con La Chuspa',
      icon: <MessageCircle className="w-5 h-5 text-white" />,
      accent: 'bg-[#16A34A]',
      onClick: () => {
        setCenterMenuOpen(false);
        setView('CONCIERGE');
        setWechatTab('CHATS');
      },
    },
    {
      id: 'CONCIERGE',
      label: 'Alojamiento · Hoteles Cusco',
      desc: 'Buscador estilo Booking, fechas flexibles y pago al llegar',
      icon: <BedDouble className="w-5 h-5 text-[#041E42]" />,
      accent: 'bg-[#F6C700]',
      onClick: () => handleOpenConciergeQuery('booking:alojamiento'),
    },
    {
      id: 'CONCIERGE',
      label: 'Vuelos · LIM ↔ CUZ',
      desc: 'Sky, LATAM, selección de asientos y cobertura XCover',
      icon: <Plane className="w-5 h-5 text-white" />,
      accent: 'bg-[#1D56F0]',
      onClick: () => handleOpenConciergeQuery('booking:vuelos'),
    },
    {
      id: 'CONCIERGE',
      label: 'Alquiler de coches · 4x4',
      desc: 'Alamo, Sixt, Avis y vans en Aeropuerto CUZ',
      icon: <CarFront className="w-5 h-5 text-white" />,
      accent: 'bg-[#041E42]',
      onClick: () => handleOpenConciergeQuery('booking:coches'),
    },
    {
      id: 'CONCIERGE',
      label: 'Atracciones & Machu Picchu',
      desc: 'Tours Cusco y Armador de Paquetes a Medida',
      icon: <Compass className="w-5 h-5 text-white" />,
      accent: 'bg-[#16A34A]',
      onClick: () => handleOpenConciergeQuery('booking:atracciones'),
    },
    {
      id: 'CONCIERGE',
      label: 'Traslados Aeropuerto VIP',
      desc: 'CUZ, Plaza de Armas y Estación Ollantaytambo',
      icon: <PlaneLanding className="w-5 h-5 text-white" />,
      accent: 'bg-[#A6904B]',
      onClick: () => handleOpenConciergeQuery('booking:traslados'),
    },
    {
      id: 'CONCIERGE',
      label: 'Pedir Taxi · Mapa Sky View',
      desc: 'Unidades verificadas en mapa aéreo en vivo',
      icon: <CarFront className="w-5 h-5 text-[#041E42]" />,
      accent: 'bg-[#F6C700]',
      onClick: () => handleOpenConciergeQuery('quiero un taxi'),
    },
    {
      id: 'CONCIERGE',
      label: 'Comercios · Dynamic Flipcard',
      desc: 'Restaurantes, boticas, hoteles y rubros variados',
      icon: <Store className="w-5 h-5 text-white" />,
      accent: 'bg-[#16A34A]',
      onClick: () => handleOpenConciergeQuery('comercios:flipcard'),
    },
    {
      id: 'CONCIERGE',
      label: 'Mapa Aéreo · Reservas',
      desc: 'Sprinter, H1, Staria, Bus, Hoteles y Tours en mapa Sky View',
      icon: <MapPin className="w-5 h-5 text-[#041E42]" />,
      accent: 'bg-[#F6C700]',
      onClick: () => handleOpenConciergeQuery('mapa aereo reservas'),
    },
    {
      id: 'SEGUIMIENTO',
      label: t.navTracking,
      desc: 'Rutas en vivo, códigos PIN y comprobantes SUNAT',
      icon: <MapPinned className="w-5 h-5 text-white" />,
      accent: 'bg-[#1D56F0]',
      onClick: () => {
        setCenterMenuOpen(false);
        setWechatTab('CENTER_HUB');
        setView('SEGUIMIENTO');
      },
    },
    {
      id: 'NEGOCIO',
      label: t.navBusiness,
      desc: 'Gestión de pedidos, catálogo IA, Yape, TAPP y conductores',
      icon: <Briefcase className="w-5 h-5 text-[#F6C700]" />,
      accent: 'bg-[#041E42]',
      onClick: () => {
        setCenterMenuOpen(false);
        setWechatTab('CENTER_HUB');
        setView('NEGOCIO');
      },
    },
    {
      id: 'CENTRAL_SOS',
      label: t.navEmergencies,
      desc: 'Despacho SAMU, Serenazgo, PNP 105 y Bomberos',
      icon: <Siren className="w-5 h-5 text-white" />,
      accent: 'bg-[#E11D48]',
      onClick: () => {
        setCenterMenuOpen(false);
        setWechatTab('CENTER_HUB');
        setView('CENTRAL_SOS');
      },
    },
    {
      id: 'ADMIN',
      label: t.navAdmin,
      desc: 'Control de comercios, reglas y auditoría Cusco',
      icon: <Shield className="w-5 h-5 text-white" />,
      accent: 'bg-[#A6904B]',
      onClick: () => {
        setCenterMenuOpen(false);
        setWechatTab('CENTER_HUB');
        setView('ADMIN');
      },
    },
  ];

  const showWeChatSubtab =
    Boolean(userSession) &&
    view === 'CONCIERGE' &&
    (wechatTab === 'CHATS' ||
      wechatTab === 'CONTACTOS' ||
      wechatTab === 'DESCUBRIR' ||
      wechatTab === 'YO');

  const sidebarNavItems: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    active: boolean;
    badge?: number;
    onClick: () => void;
  }> = [
    {
      id: 'sb-home',
      label: t.navHome,
      icon: <Compass className="w-4 h-4 shrink-0" />,
      active: view === 'CONCIERGE' && wechatTab === 'CENTER_HUB',
      onClick: () => {
        setView('CONCIERGE');
        setWechatTab('CENTER_HUB');
      },
    },
    ...(userSession
      ? [
          {
            id: 'sb-chats',
            label: t.navChats,
            icon: <MessageCircle className="w-4 h-4 shrink-0" />,
            active: view === 'CONCIERGE' && wechatTab === 'CHATS',
            badge: wechatUnreadCount > 0 ? wechatUnreadCount : undefined,
            onClick: () => {
              setView('CONCIERGE');
              setWechatTab('CHATS');
            },
          },
          {
            id: 'sb-contacts',
            label: t.navContacts,
            icon: <Users className="w-4 h-4 shrink-0" />,
            active: view === 'CONCIERGE' && wechatTab === 'CONTACTOS',
            onClick: () => {
              setView('CONCIERGE');
              setWechatTab('CONTACTOS');
            },
          },
          {
            id: 'sb-discover',
            label: t.navDiscover,
            icon: <Compass className="w-4 h-4 shrink-0" />,
            active: view === 'CONCIERGE' && wechatTab === 'DESCUBRIR',
            onClick: () => {
              setView('CONCIERGE');
              setWechatTab('DESCUBRIR');
            },
          },
        ]
      : []),
    {
      id: 'sb-alojamiento',
      label: 'Alojamiento Cusco',
      icon: <BedDouble className="w-4 h-4 shrink-0" />,
      active: false,
      onClick: () => handleOpenConciergeQuery('booking:alojamiento'),
    },
    {
      id: 'sb-vuelos',
      label: 'Vuelos LIM ↔ CUZ',
      icon: <Plane className="w-4 h-4 shrink-0" />,
      active: false,
      onClick: () => handleOpenConciergeQuery('booking:vuelos'),
    },
    {
      id: 'sb-coches',
      label: 'Alquiler de coches',
      icon: <CarFront className="w-4 h-4 shrink-0" />,
      active: false,
      onClick: () => handleOpenConciergeQuery('booking:coches'),
    },
    {
      id: 'sb-atracciones',
      label: 'Atracciones & Paquetes',
      icon: <Compass className="w-4 h-4 shrink-0" />,
      active: false,
      onClick: () => handleOpenConciergeQuery('booking:atracciones'),
    },
    {
      id: 'sb-traslados',
      label: 'Traslados Aeropuerto',
      icon: <PlaneLanding className="w-4 h-4 shrink-0" />,
      active: false,
      onClick: () => handleOpenConciergeQuery('booking:traslados'),
    },
    {
      id: 'sb-taxi',
      label: 'Pedir Taxi · Mapa Sky',
      icon: <CarFront className="w-4 h-4 shrink-0" />,
      active: false,
      onClick: () => handleOpenConciergeQuery('quiero un taxi'),
    },
    {
      id: 'sb-comercios',
      label: 'Comercios · Flipcard',
      icon: <Store className="w-4 h-4 shrink-0" />,
      active: false,
      onClick: () => handleOpenConciergeQuery('comercios:flipcard'),
    },
    {
      id: 'sb-aerial-map',
      label: 'Mapa Aéreo · Reservas',
      icon: <MapPin className="w-4 h-4 shrink-0" />,
      active: false,
      onClick: () => handleOpenConciergeQuery('mapa aereo reservas'),
    },
    {
      id: 'sb-tracking',
      label: t.navTracking,
      icon: <MapPinned className="w-4 h-4 shrink-0" />,
      active: view === 'SEGUIMIENTO',
      onClick: () => {
        setWechatTab('CENTER_HUB');
        setView('SEGUIMIENTO');
      },
    },
    {
      id: 'sb-business',
      label: t.navBusiness,
      icon: <Briefcase className="w-4 h-4 shrink-0" />,
      active: view === 'NEGOCIO',
      onClick: () => {
        setWechatTab('CENTER_HUB');
        setView('NEGOCIO');
      },
    },
    {
      id: 'sb-sos',
      label: t.navEmergencies,
      icon: <Siren className="w-4 h-4 shrink-0" />,
      active: view === 'CENTRAL_SOS',
      onClick: () => {
        setWechatTab('CENTER_HUB');
        setView('CENTRAL_SOS');
      },
    },
    {
      id: 'sb-admin',
      label: t.navAdmin,
      icon: <Shield className="w-4 h-4 shrink-0" />,
      active: view === 'ADMIN',
      onClick: () => {
        setWechatTab('CENTER_HUB');
        setView('ADMIN');
      },
    },
    ...(userSession
      ? [
          {
            id: 'sb-me',
            label: t.navMe,
            icon: <User className="w-4 h-4 shrink-0" />,
            active: view === 'CONCIERGE' && wechatTab === 'YO',
            onClick: () => {
              setView('CONCIERGE');
              setWechatTab('YO');
            },
          },
        ]
      : []),
  ];

  return (
    <div
      className={`relative min-h-screen flex flex-col ${
        isOperationalPanelView
          ? 'bg-[#FAF7F0] dark:bg-[#0E150F]'
          : 'glass-app-canvas'
      } text-[#041E42] dark:text-[#F5F2E9]`}
    >
      {!isOperationalPanelView && world3DCanvasNode}

      {isStaticUniverseHome && !centerMenuOpen && !explore3DMode && (
        <PlanetsLocationSideWidget
          selectedZone={selectedSearchZone}
          onSelectZone={handleSelectSearchZone}
        />
      )}

      {explore3DMode && (
        <div className="fixed top-4 left-4 right-4 z-[900] flex items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto game3d-card px-4 py-2 rounded-2xl bg-[#041E42]/94 border-2 border-[#F6C700] text-white">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#F6C700]">
              Modo Exploración 3D Cusco
            </p>
            <p className="text-xs text-[#E6E0D0]">
              Arrastra para girar, pellizca/rueda para zoom y toca cualquier edificio o al Chasqui
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              playArcadeMenuWhoosh();
              setExplore3DMode(false);
            }}
            className="pointer-events-auto game3d-tile min-h-[42px] px-4 rounded-2xl bg-[#F6C700] hover:bg-[#E4B800] border-2 border-[#D9B000] text-[#041E42] text-xs font-extrabold whitespace-nowrap sf-arcade-btn"
          >
            Volver a Menús
          </button>
        </div>
      )}

      <div
        className={`relative z-10 min-h-screen flex flex-col transition-opacity duration-200 ${
          explore3DMode ? 'opacity-0 pointer-events-none' : 'pointer-events-none'
        }`}
      >
      {gmpQuotaExceeded && (
        <div className="pointer-events-auto bg-amber-50/96 dark:bg-amber-950/96 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-[850]">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Top Navbar Luxury Andino (Azul Imperial PeruRail en claro · Obsidiana Oro Antiguo en oscuro) */}
      <header className="pointer-events-auto sticky top-0 z-[800] border-b glass-navbar text-white">
        <div className="max-w-[1440px] mx-auto h-16 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-8">
          <button
            type="button"
            onClick={() => {
              setWechatTab('CENTER_HUB');
              setView('CONCIERGE');
            }}
            className="font-display text-xl sm:text-3xl font-bold tracking-tight whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <span className="text-[#F6C700] dark:text-[#C8AE5E]">La</span>
            <span className="text-white">Chuspa</span>
          </button>

          {/* Zona 2 (Desktop): enlaces principales arriba */}
          {userSession ? (
            <nav className="hidden lg:flex items-center gap-5 text-sm font-medium">
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('CENTER_HUB');
                }}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  view === 'CONCIERGE' && wechatTab === 'CENTER_HUB'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/80 hover:text-white'
                }`}
              >
                {t.navHome}
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('CHATS');
                }}
                className={`py-1.5 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  view === 'CONCIERGE' && wechatTab === 'CHATS'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/80 hover:text-white'
                }`}
              >
                <span>{t.navChats}</span>
                {wechatUnreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#16A34A] text-white text-[10px] font-mono-tabular font-bold">
                    {wechatUnreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('CONTACTOS');
                }}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  view === 'CONCIERGE' && wechatTab === 'CONTACTOS'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/80 hover:text-white'
                }`}
              >
                {t.navContacts}
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('DESCUBRIR');
                }}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  view === 'CONCIERGE' && wechatTab === 'DESCUBRIR'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/80 hover:text-white'
                }`}
              >
                {t.navDiscover}
              </button>
              <button
                type="button"
                onClick={() => {
                  setWechatTab('CENTER_HUB');
                  setView('SEGUIMIENTO');
                }}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  view === 'SEGUIMIENTO'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/80 hover:text-white'
                }`}
              >
                {t.navTracking}
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('YO');
                }}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  view === 'CONCIERGE' && wechatTab === 'YO'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/80 hover:text-white'
                }`}
              >
                {t.navMe}
              </button>
            </nav>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setView('CONCIERGE')}
                className="min-h-[42px] px-4 rounded-xl bg-[#A6904B] hover:bg-[#917C3D] text-white text-xs font-bold whitespace-nowrap shrink-0 chuspa-tactile-btn"
              >
                {t.backToLogin}
              </button>
            </div>
          )}

          {/* Zona 3: Tema Luxury + SOS + Menú Central */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              title={darkMode ? 'Modo Claro Travertino' : 'Modo Oscuro Machu Picchu'}
              className="min-h-[40px] min-w-[40px] sm:min-h-[42px] sm:min-w-[42px] rounded-xl bg-white/10 hover:bg-white/18 border border-white/18 flex items-center justify-center text-[#F6C700] dark:text-[#C8AE5E] shrink-0 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={triggerSosModal}
              aria-label={t.btnSos}
              className="min-h-[40px] sm:min-h-[42px] px-3 sm:px-3.5 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white text-xs font-extrabold tracking-wide whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-sm chuspa-tactile-btn"
            >
              <Siren className="w-4 h-4" />
              <span>{t.btnSos}</span>
            </button>
            {userSession && (
              <button
                type="button"
                onClick={() => {
                  playArcadeMenuWhoosh();
                  setCenterMenuOpen((v) => !v);
                }}
                className="min-h-[40px] sm:min-h-[42px] px-3 sm:px-3.5 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] dark:border-[#C8AE5E] dark:text-white text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-xs chuspa-tactile-btn sf-arcade-btn"
              >
                <Grid className="w-4 h-4" />
                <span>{t.btnCenter}</span>
              </button>
            )}
          </div>
        </div>

        {/* Menú superior móvil/tablet (trasladado de la parte inferior arriba) */}
        {userSession && (
          <nav
            aria-label="Menú superior La Chuspa"
            className="lg:hidden border-t border-white/12"
          >
            <div className="max-w-[1440px] mx-auto grid grid-cols-5 h-12 px-1">
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('CENTER_HUB');
                  setCenterMenuOpen(false);
                }}
                className={`h-full border-b-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  view === 'CONCIERGE' && wechatTab === 'CENTER_HUB'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/75 hover:text-white'
                }`}
              >
                <Home className="w-4 h-4" />
                <span>{t.navHome}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('CHATS');
                  setCenterMenuOpen(false);
                }}
                className={`h-full relative border-b-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  view === 'CONCIERGE' && wechatTab === 'CHATS'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/75 hover:text-white'
                }`}
              >
                <div className="relative">
                  <MessageCircle className="w-4 h-4" />
                  {wechatUnreadCount > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-[#E11D48] text-white text-[9px] font-bold flex items-center justify-center">
                      {wechatUnreadCount}
                    </span>
                  )}
                </div>
                <span>{t.navChats}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('CONTACTOS');
                  setCenterMenuOpen(false);
                }}
                className={`h-full border-b-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  view === 'CONCIERGE' && wechatTab === 'CONTACTOS'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/75 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>{t.navContacts}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('DESCUBRIR');
                  setCenterMenuOpen(false);
                }}
                className={`h-full border-b-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  view === 'CONCIERGE' && wechatTab === 'DESCUBRIR'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/75 hover:text-white'
                }`}
              >
                <Compass className="w-4 h-4" />
                <span>{t.navDiscover}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('YO');
                  setCenterMenuOpen(false);
                }}
                className={`h-full border-b-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  view === 'CONCIERGE' && wechatTab === 'YO'
                    ? 'border-[#F6C700] dark:border-[#C8AE5E] text-[#F6C700] dark:text-[#C8AE5E] font-bold'
                    : 'border-transparent text-white/75 hover:text-white'
                }`}
              >
                <User className="w-4 h-4" />
                <span>{t.navMe}</span>
              </button>
            </div>
          </nav>
        )}
      </header>

      {/* Sub-barra Titular + Sonido (oculta en Universo 3D Home para vista limpia de planetas) */}
      {userSession && !isStaticUniverseHome && (
        <div className="pointer-events-auto max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-[#C8CFC4]">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setView('CONCIERGE');
                setWechatTab('YO');
              }}
              className="min-h-[38px] px-3.5 rounded-xl glass-card-interactive text-[#041E42] dark:text-[#F5F2E9] font-semibold flex items-center gap-2 max-w-full"
            >
              <BadgeCheck className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
              <span className="truncate max-w-[260px] sm:max-w-md">
                {userSession.usuario.nombre} · {userSession.usuario.documento_tipo}{' '}
                {userSession.usuario.documento_numero} · {userSession.usuario.whatsapp}
              </span>
              {customerDoc?.gpsVerificado && (
                <MapPin className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
              )}
            </button>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setNotificationSoundEnabled(!soundEnabled)}
              title={soundEnabled ? 'Silenciar sonidos' : 'Activar sonidos'}
              className="min-h-[38px] px-3 rounded-xl glass-card-interactive text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80]" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-400" />
              )}
              <span className="hidden sm:inline font-medium whitespace-nowrap">
                {soundEnabled ? t.soundOn : t.soundOff}
              </span>
            </button>
          </div>
        </div>
      )}

      {rtdbMode && !isStaticUniverseHome && (
        <div className="pointer-events-auto max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-2">
          <div className="glass-badge-info rounded-xl px-3.5 py-2 text-xs font-medium w-full justify-start">
            {t.liveSyncActive}
          </div>
        </div>
      )}

      <div className="pointer-events-auto">
        <GlowingNotificationCardHost />
      </div>

      {/* Layout Principal: Sidebar Glassmorphism (Desktop) + Contenido Principal */}
      <div
        className={`flex-1 max-w-[1440px] w-full mx-auto flex items-start gap-6 ${
          isOperationalPanelView ? 'px-0 sm:px-6 pt-0 sm:pt-4' : 'px-3 sm:px-6'
        } ${
          isOperationalPanelView
            ? ''
            : view === 'CONCIERGE' && wechatTab === 'CENTER_HUB' && isStaticHome
            ? 'pt-2'
            : 'pt-4'
        } ${
          userSession
            ? view === 'CONCIERGE' && wechatTab === 'CENTER_HUB' && isStaticHome
              ? 'pb-4'
              : 'pb-28'
            : 'pb-10'
        }`}
      >
        {/* Sidebar Lateral Luxury Andino (Desktop lg+) */}
        <aside
          aria-label="Navegación lateral La Chuspa"
          className="pointer-events-auto hidden lg:flex w-64 shrink-0 flex-col sticky top-20 self-start max-h-[calc(100dvh-6.25rem)] overflow-y-auto glass-sidebar p-3.5 space-y-4 chuspa-edge-scroll"
        >
          <div className="px-2 pt-1 pb-2 border-b border-[#041E42]/10 dark:border-[#C8AE5E]/20">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8C7330] dark:text-[#C8AE5E]">
              Ecosistema Cusco
            </p>
            <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate mt-0.5">
              {userSession ? userSession.usuario.nombre : 'Operación Multinegocio'}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-[#C8CFC4] truncate">
              {userSession
                ? `${userSession.usuario.documento_tipo} ${userSession.usuario.documento_numero}`
                : 'Acceso a paneles operativos'}
            </p>
          </div>

          <nav className="flex flex-col gap-1 sf-fly-left">
            {sidebarNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  playArcadeMenuConfirm();
                  item.onClick();
                }}
                className={`min-h-[42px] w-full px-3 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-all whitespace-nowrap sf-arcade-btn ${
                  item.active
                    ? 'bg-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:text-white shadow-xs'
                    : 'text-[#041E42]/80 dark:text-[#F5F2E9]/85 hover:bg-[#041E42]/6 dark:hover:bg-white/10'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="glass-badge-success px-1.5 py-0.5 text-[10px] font-mono-tabular">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </nav>

          <div className="pt-3 border-t border-[#041E42]/10 dark:border-[#C8AE5E]/20 space-y-2">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              className="min-h-[40px] w-full px-3 rounded-xl bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-[#041E42]/12 dark:border-[#C8AE5E]/25 text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-between gap-2 transition-colors whitespace-nowrap"
            >
              <span className="flex items-center gap-2">
                {darkMode ? (
                  <Sun className="w-4 h-4 text-[#C8AE5E]" />
                ) : (
                  <Moon className="w-4 h-4 text-[#041E42]" />
                )}
                <span>{darkMode ? 'Modo Claro' : 'Modo Oscuro'}</span>
              </span>
              <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-[#C8AE5E]">
                {darkMode ? 'Obsidiana' : 'Imperial'}
              </span>
            </button>
          </div>
        </aside>

        {/* Contenido Principal */}
        <main
          className={`flex-1 min-w-0 w-full ${
            view === 'CONCIERGE' && wechatTab === 'CENTER_HUB' && isStaticHome
              ? 'pointer-events-none'
              : 'pointer-events-auto'
          }`}
        >
          {showWeChatSubtab && userSession ? (
            <WeChatWorkspace
              activeTab={wechatTab as 'CHATS' | 'CONTACTOS' | 'DESCUBRIR' | 'YO'}
              userToken={userSession.token}
              usuario={userSession.usuario}
              onUsuarioUpdated={handleUsuarioUpdated}
              onLanguageChange={setAuthLanguage}
              onLogout={handleLogout}
              onSwitchAccount={handleLogout}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((v) => !v)}
              soundEnabled={soundEnabled}
              onToggleSound={() => setNotificationSoundEnabled(!soundEnabled)}
              onOpenConciergeQuery={handleOpenConciergeQuery}
              onNavigateOperationalView={(nextView) => {
                setWechatTab('CENTER_HUB');
                setView(nextView);
              }}
              chatTargetSignal={chatTargetSignal}
              onUnreadCountChange={setWechatUnreadCount}
              onRequestChatsTab={() => {
                setView('CONCIERGE');
                setWechatTab('CHATS');
              }}
              onOpenBusinessCatalog={handleOpenBusinessCatalog}
            />
          ) : view === 'CONCIERGE' ? (
            <ClientPortal
              customerDoc={customerDoc}
              onCustomerDocVerified={handleCustomerDocVerified}
              onRequestIdentityGate={() => setWechatTab('YO')}
              onOrderCreated={handleOrderCreated}
              activeOrderLock={activeOrderLock}
              onOpenActiveTracking={() => {
                setWechatTab('CENTER_HUB');
                setView('SEGUIMIENTO');
              }}
              openAssistantSignal={assistantSignal}
              openSosSignal={sosSignal}
              externalPromptSignal={externalPromptSignal}
              openBusinessCatalogSignal={businessCatalogSignal}
              earthPlanetSignal={earthPlanetSignal}
              onOpenBusinessChat={handleOpenBusinessChat}
              onStaticHomeChange={setIsStaticHome}
              on3DScenarioChange={setPortal3DScenario}
              initialCoords={{
                lat: selectedSearchZone.lat,
                lng: selectedSearchZone.lng,
                gpsVerificado: selectedSearchZone.gpsVerificado,
                city: selectedSearchZone.city,
                label: selectedSearchZone.label,
                bookingCity: selectedSearchZone.bookingCity,
                defaultRadiusKm: selectedSearchZone.defaultRadiusKm,
                seq: selectedSearchZone.seq,
              }}
            />
          ) : view === 'SEGUIMIENTO' ? (
            <OrderTracking
              initialCodigo={lastOrderCodigo}
              clientPin={lastOrderPin}
              onPedidoSynced={(p) => syncActiveOrderLockFromPedido(p)}
            />
          ) : view === 'NEGOCIO' ? (
            <BusinessPanel />
          ) : view === 'CENTRAL_SOS' ? (
            <EmergencyDispatchCenter />
          ) : (
            <AdminPanel />
          )}
        </main>
      </div>

      {/* Popover / Sheet del Menú Center Button (Street Fighter Fly-In Tarjeta 3D) */}
      <AnimatePresence>
        {centerMenuOpen && userSession && (
          <motion.div
            key="center-hub-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            role="dialog"
            aria-modal="true"
            aria-label="Menú Central La Chuspa"
            className="pointer-events-auto fixed inset-0 z-[1200] bg-slate-950/65 flex items-end sm:items-center justify-center p-3 sm:p-6"
          >
            <motion.div
              key="center-hub-panel"
              initial={{ opacity: 0, x: 56, y: 24, skewX: -3, scale: 0.94 }}
              animate={{ opacity: 1, x: 0, y: 0, skewX: 0, scale: 1 }}
              exit={{ opacity: 0, x: -56, y: 24, skewX: 3, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 310, damping: 26 }}
              className="w-full max-w-lg rounded-3xl glass-spotlight text-[#041E42] dark:text-[#F5F2E9] overflow-hidden"
            >
              <div className="px-5 py-4 flex items-center justify-between border-b border-[#041E42]/10 dark:border-[#C8AE5E]/20">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#041E42] dark:text-[#C8AE5E]">
                    {t.centerHubTitle}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-[#C8CFC4]">
                    {t.centerHubSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playArcadeMenuWhoosh();
                    setCenterMenuOpen(false);
                  }}
                  aria-label="Cerrar menú central"
                  className="min-h-[44px] min-w-[44px] rounded-xl glass-card-interactive flex items-center justify-center text-slate-900 dark:text-slate-100 sf-arcade-btn"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[70vh] overflow-y-auto chuspa-edge-scroll">
                {centerHubModules.map((mod, idx) => (
                  <motion.button
                    key={`${mod.id}-${mod.label}`}
                    type="button"
                    initial={{ opacity: 0, x: idx % 2 === 0 ? -24 : 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 24, delay: idx * 0.03 }}
                    onClick={() => {
                      playArcadeMenuConfirm();
                      mod.onClick();
                    }}
                    className="p-3.5 rounded-2xl glass-card-interactive text-left flex items-start gap-3 sf-arcade-btn"
                  >
                    <span
                      className={`w-10 h-10 rounded-xl ${mod.accent} flex items-center justify-center shrink-0 shadow-xs`}
                    >
                      {mod.icon}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {mod.label}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                        {mod.desc}
                      </p>
                    </div>
                  </motion.button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
}
