import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Briefcase,
  Compass,
  Grid,
  MapPin,
  MapPinned,
  MessageCircle,
  Mic,
  Shield,
  Siren,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel.tsx';
import { BusinessPanel } from './components/BusinessPanel.tsx';
import { ClientPortal } from './components/ClientPortal.tsx';
import { EmergencyDispatchCenter } from './components/DispatchAndRouteModules.tsx';
import { GlowingNotificationCardHost } from './components/GlowingNotificationCard.tsx';
import { OrderTracking } from './components/OrderTracking.tsx';
import { WeChatAuthFlow } from './components/WeChatAuthFlow.tsx';
import { WeChatWorkspace, type ChatTargetSignal } from './components/WeChatWorkspace.tsx';
import { apiFetch } from './lib/api.ts';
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
  setNotificationSoundEnabled,
  subscribeNotificationSoundToggle,
  unlockNotificationAudio,
} from './lib/notificationSounds.ts';
import {
  formatSoles,
  type MainWeChatTab,
  type PedidoPublico,
  type Rubro,
  type SharedCustomerDoc,
  type UserAccount,
} from './types.ts';

type ViewMode = 'CONCIERGE' | 'SEGUIMIENTO' | 'NEGOCIO' | 'CENTRAL_SOS' | 'ADMIN';

const APP_NAV_KEY = 'lachuspa_app_nav_state_v1';
const APP_SESSION_KEY = 'lachuspa_tab_user_session_v1';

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
    const raw = window.sessionStorage.getItem(APP_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.token === 'string' && parsed.usuario?.id) {
      return parsed;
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
  const [assistantSignal, setAssistantSignal] = useState(0);
  const [sosSignal, setSosSignal] = useState(0);
  const [voiceTriggerSignal, setVoiceTriggerSignal] = useState(0);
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
  const [wechatUnreadCount, setWechatUnreadCount] = useState(0);

  const [rtdbMode, setRtdbMode] = useState(() => isFirebaseRtdbMode());
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());

  useEffect(() => subscribeFirebaseRtdbMode(setRtdbMode), []);
  useEffect(() => subscribeNotificationSoundToggle(setSoundEnabled), []);

  useEffect(() => {
    document.documentElement.classList.remove('dark');
  }, []);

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
        window.sessionStorage.setItem(
          APP_SESSION_KEY,
          JSON.stringify({
            token: userSession.token,
            usuario: userSession.usuario,
            lastOrderCodigo,
            lastOrderPin,
          })
        );
      } else {
        window.sessionStorage.removeItem(APP_SESSION_KEY);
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

  useEffect(() => {
    const code = (lastOrderCodigo || '').trim().toUpperCase();
    if (!code) return;
    void bindFcmOrderSubscription(code);
    if (view === 'SEGUIMIENTO') return;

    let cancelled = false;
    let alreadyPaid = false;

    const checkOrderPaid = async () => {
      try {
        const res = await apiFetch<{ pedido?: PedidoPublico }>(
          `/api/public/pedidos/${encodeURIComponent(code)}`
        );
        if (cancelled || !res?.pedido) return;
        const p = res.pedido;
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

    const unsubPedido = subscribeFirebaseRtdbPath(`pedidos/${code}`, () => {
      void checkOrderPaid();
    });
    const unsubFcmEv = subscribeFirebaseRtdbPath(`fcm_events/${code}`, () => {
      void checkOrderPaid();
    });
    return () => {
      cancelled = true;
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

  function handleUserAuthenticated(payload: { token: string; usuario: UserAccount }) {
    try {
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
      window.sessionStorage.removeItem(APP_SESSION_KEY);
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
    setWechatTab('CENTER_HUB');
    setView('SEGUIMIENTO');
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
    setCenterMenuOpen(false);
    setView('CONCIERGE');
    setWechatTab('CENTER_HUB');
    setBusinessCatalogSignal((prev) => ({
      seq: (prev?.seq || 0) + 1,
      negocioId,
    }));
  }

  function handleCenterButtonClick() {
    if (view === 'CONCIERGE' && wechatTab === 'CENTER_HUB') {
      setCenterMenuOpen((v) => !v);
    } else {
      setWechatTab('CENTER_HUB');
      setView('CONCIERGE');
      setCenterMenuOpen(false);
    }
  }

  if (isClientGateActive) {
    return (
      <>
        <GlowingNotificationCardHost />
        <WeChatAuthFlow
          initialLanguage={authLanguage}
          onLanguageChange={setAuthLanguage}
          onAuthenticated={handleUserAuthenticated}
          onSwitchOperationalView={(opView) => {
            setView(opView);
          }}
        />
      </>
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
      icon: <Compass className="w-5 h-5 text-[#04334B]" />,
      accent: 'bg-[#F5C400]',
      onClick: triggerAssistantSphere,
    },
    {
      id: 'CHAT_AGENTE',
      label: t.navChats,
      desc: 'Conversación directa por voz, GPS o texto con La Chuspa',
      icon: <MessageCircle className="w-5 h-5 text-white" />,
      accent: 'bg-[#07C160]',
      onClick: () => {
        setCenterMenuOpen(false);
        setView('CONCIERGE');
        setWechatTab('CHATS');
      },
    },
    {
      id: 'SEGUIMIENTO',
      label: t.navTracking,
      desc: 'Rutas en vivo, códigos PIN y comprobantes SUNAT',
      icon: <MapPinned className="w-5 h-5 text-white" />,
      accent: 'bg-[#1565F5]',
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
      icon: <Briefcase className="w-5 h-5 text-white" />,
      accent: 'bg-[#04334B]',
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
      accent: 'bg-[#334155]',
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

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#1C252C]">
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-[850] shadow-xs">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Header Superior Cálido y Limpio */}
      <header className="sticky top-0 z-[800] h-16 border-b border-[#E6DFD3] bg-[#FDFBF7]/95 backdrop-blur-md text-[#1C252C] shadow-[0_2px_8px_rgba(28,37,44,0.04)]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setWechatTab('CENTER_HUB');
              setView('CONCIERGE');
            }}
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <span className="text-[#8A6820]">La</span>
            <span className="text-[#04334B]">Chuspa</span>
          </button>

          {/* Enlaces rápidos Desktop */}
          {userSession ? (
            <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
              <button
                type="button"
                onClick={() => {
                  setView('CONCIERGE');
                  setWechatTab('CENTER_HUB');
                }}
                className={`py-1.5 border-b-2 transition-colors ${
                  view === 'CONCIERGE' && wechatTab === 'CENTER_HUB'
                    ? 'border-[#D9AA00] text-[#04334B] font-bold'
                    : 'border-transparent text-[#5A6570] hover:text-[#1C252C]'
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
                className={`py-1.5 border-b-2 transition-colors flex items-center gap-1.5 ${
                  view === 'CONCIERGE' && wechatTab === 'CHATS'
                    ? 'border-[#07C160] text-[#04334B] font-bold'
                    : 'border-transparent text-[#5A6570] hover:text-[#1C252C]'
                }`}
              >
                <span>{t.navChats}</span>
                {wechatUnreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-[#07C160] text-white text-[10px] font-bold font-mono-tabular">
                    {wechatUnreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setWechatTab('CENTER_HUB');
                  setView('SEGUIMIENTO');
                }}
                className={`py-1.5 border-b-2 transition-colors ${
                  view === 'SEGUIMIENTO'
                    ? 'border-[#D9AA00] text-[#04334B] font-bold'
                    : 'border-transparent text-[#5A6570] hover:text-[#1C252C]'
                }`}
              >
                {t.navTracking}
              </button>
              <button
                type="button"
                onClick={() => {
                  setWechatTab('CENTER_HUB');
                  setView('NEGOCIO');
                }}
                className={`py-1.5 border-b-2 transition-colors ${
                  view === 'NEGOCIO'
                    ? 'border-[#D9AA00] text-[#04334B] font-bold'
                    : 'border-transparent text-[#5A6570] hover:text-[#1C252C]'
                }`}
              >
                {t.navBusiness}
              </button>
              <button
                type="button"
                onClick={() => {
                  setWechatTab('CENTER_HUB');
                  setView('CENTRAL_SOS');
                }}
                className={`py-1.5 border-b-2 transition-colors ${
                  view === 'CENTRAL_SOS'
                    ? 'border-[#E11D48] text-[#E11D48] font-bold'
                    : 'border-transparent text-[#5A6570] hover:text-[#1C252C]'
                }`}
              >
                {t.navEmergencies}
              </button>
              <button
                type="button"
                onClick={() => {
                  setWechatTab('CENTER_HUB');
                  setView('ADMIN');
                }}
                className={`py-1.5 border-b-2 transition-colors ${
                  view === 'ADMIN'
                    ? 'border-[#D9AA00] text-[#04334B] font-bold'
                    : 'border-transparent text-[#5A6570] hover:text-[#1C252C]'
                }`}
              >
                {t.navAdmin}
              </button>
            </nav>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setView('CONCIERGE')}
                className="min-h-[42px] px-4 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-xs font-bold chuspa-tactile-btn"
              >
                {t.backToLogin}
              </button>
            </div>
          )}

          {/* Acciones rápidas SOS + Menú Central */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={triggerSosModal}
              aria-label={t.btnSos}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white text-xs font-extrabold tracking-wide whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-sm chuspa-tactile-btn"
            >
              <Siren className="w-4 h-4" />
              <span>{t.btnSos}</span>
            </button>
            {userSession && (
              <button
                type="button"
                onClick={() => setCenterMenuOpen((v) => !v)}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#F5C400] hover:bg-[#E2B400] border border-[#D9AA00] text-[#04334B] text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-xs chuspa-tactile-btn"
              >
                <Grid className="w-4 h-4" />
                <span>{t.btnCenter}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Sub-barra Titular + Sonido */}
      {userSession && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6570]">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setView('CONCIERGE');
                setWechatTab('YO');
              }}
              className="min-h-[38px] px-3.5 rounded-xl border border-[#E6DFD3] bg-white text-[#1C252C] font-semibold flex items-center gap-2 max-w-full shadow-[0_1px_2px_rgba(28,37,44,0.04)] hover:border-[#C5B9A3]"
            >
              <BadgeCheck className="w-4 h-4 text-[#07C160] shrink-0" />
              <span className="truncate max-w-[260px] sm:max-w-md">
                {userSession.usuario.nombre} · {userSession.usuario.documento_tipo}{' '}
                {userSession.usuario.documento_numero} · {userSession.usuario.whatsapp}
              </span>
              {customerDoc?.gpsVerificado && (
                <MapPin className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
              )}
            </button>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setNotificationSoundEnabled(!soundEnabled)}
              title={soundEnabled ? 'Silenciar sonidos' : 'Activar sonidos'}
              className="min-h-[38px] px-3 rounded-xl border border-[#E6DFD3] bg-white text-[#1C252C] flex items-center gap-1.5 hover:border-[#C5B9A3] transition-colors shadow-[0_1px_2px_rgba(28,37,44,0.04)]"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#15803D]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#8A949E]" />
              )}
              <span className="hidden sm:inline font-medium">
                {soundEnabled ? t.soundOn : t.soundOff}
              </span>
            </button>
          </div>
        </div>
      )}

      {rtdbMode && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-2">
          <div className="rounded-xl border border-[#D5CBB8] bg-white px-3.5 py-2 text-xs text-[#04334B] font-medium">
            {t.liveSyncActive}
          </div>
        </div>
      )}

      <GlowingNotificationCardHost />

      {/* Contenido Principal */}
      <main className={`flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 ${userSession ? 'pb-24' : 'pb-10'}`}>
        {showWeChatSubtab && userSession ? (
          <WeChatWorkspace
            activeTab={wechatTab as 'CHATS' | 'CONTACTOS' | 'DESCUBRIR' | 'YO'}
            userToken={userSession.token}
            usuario={userSession.usuario}
            onUsuarioUpdated={handleUsuarioUpdated}
            onLanguageChange={setAuthLanguage}
            onLogout={handleLogout}
            onSwitchAccount={handleLogout}
            darkMode={false}
            onToggleDarkMode={() => {}}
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
            openAssistantSignal={assistantSignal}
            openSosSignal={sosSignal}
            openVoiceSignal={voiceTriggerSignal}
            externalPromptSignal={externalPromptSignal}
            openBusinessCatalogSignal={businessCatalogSignal}
            onOpenBusinessChat={handleOpenBusinessChat}
            initialCoords={
              typeof customerDoc?.lat === 'number' && typeof customerDoc?.lng === 'number'
                ? {
                    lat: customerDoc.lat,
                    lng: customerDoc.lng,
                    gpsVerificado: Boolean(customerDoc.gpsVerificado),
                  }
                : null
            }
          />
        ) : view === 'SEGUIMIENTO' ? (
          <OrderTracking initialCodigo={lastOrderCodigo} clientPin={lastOrderPin} />
        ) : view === 'NEGOCIO' ? (
          <BusinessPanel />
        ) : view === 'CENTRAL_SOS' ? (
          <div className="pb-24 space-y-4">
            <EmergencyDispatchCenter />
          </div>
        ) : (
          <AdminPanel />
        )}
      </main>

      {/* Popover / Sheet del Menú Center Button (Disco Solar Inca) */}
      {centerMenuOpen && userSession && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menú Central La Chuspa"
          className="fixed inset-0 z-[1200] bg-[#1C252C]/35 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-6"
        >
          <div className="w-full max-w-lg rounded-3xl chuspa-paper-card text-[#1C252C] overflow-hidden">
            <div className="px-5 py-4 bg-[#FDFBF7] flex items-center justify-between border-b border-[#E6DFD3]">
              <div>
                <h2 className="font-display text-xl font-bold text-[#04334B]">
                  {t.centerHubTitle}
                </h2>
                <p className="text-xs text-[#5A6570]">
                  {t.centerHubSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCenterMenuOpen(false)}
                aria-label="Cerrar menú central"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[#E6DFD3] bg-white flex items-center justify-center text-[#1C252C] hover:bg-[#FAF8F5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF8F5]">
              {centerHubModules.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={mod.onClick}
                  className="p-3.5 rounded-2xl border border-[#E6DFD3] hover:border-[#04334B] bg-white text-left flex items-start gap-3 transition-colors chuspa-tactile-btn"
                >
                  <span
                    className={`w-10 h-10 rounded-xl ${mod.accent} flex items-center justify-center shrink-0 shadow-xs`}
                  >
                    {mod.icon}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#1C252C] truncate">{mod.label}</p>
                    <p className="text-xs text-[#5A6570] leading-snug mt-0.5">{mod.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Menú Inferior Estático WeChat + Voz en pulgar + Center Button (Disco Solar Inca) */}
      {userSession && (
        <nav
          aria-label="Menú inferior estático La Chuspa"
          className="fixed bottom-0 left-0 right-0 z-[900] h-16 bg-[#FDFBF7]/95 backdrop-blur-md border-t border-[#E6DFD3] shadow-[0_-4px_18px_rgba(28,37,44,0.08)]"
        >
          <div className="max-w-3xl mx-auto h-full grid grid-cols-6 items-center px-1">
            {/* 1. Chats */}
            <button
              type="button"
              onClick={() => {
                setView('CONCIERGE');
                setWechatTab('CHATS');
                setCenterMenuOpen(false);
              }}
              className={`h-full min-h-[44px] relative flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap ${
                view === 'CONCIERGE' && wechatTab === 'CHATS'
                  ? 'text-[#07C160] font-bold'
                  : 'text-[#5A6570]'
              }`}
            >
              <div className="relative">
                <MessageCircle className="w-5 h-5" />
                {wechatUnreadCount > 0 && (
                  <span className="absolute -top-1 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#E11D48] text-white text-[9px] font-bold flex items-center justify-center">
                    {wechatUnreadCount}
                  </span>
                )}
              </div>
              <span className="truncate max-w-full">{t.navChats}</span>
            </button>

            {/* 2. Contactos */}
            <button
              type="button"
              onClick={() => {
                setView('CONCIERGE');
                setWechatTab('CONTACTOS');
                setCenterMenuOpen(false);
              }}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap ${
                view === 'CONCIERGE' && wechatTab === 'CONTACTOS'
                  ? 'text-[#07C160] font-bold'
                  : 'text-[#5A6570]'
              }`}
            >
              <Users className="w-5 h-5" />
              <span className="truncate max-w-full">{t.navContacts}</span>
            </button>

            {/* 3. CENTER BUTTON: Disco Solar Inca / Menú Central La Chuspa */}
            <div className="h-full flex flex-col items-center justify-center relative">
              <button
                type="button"
                onClick={handleCenterButtonClick}
                aria-label={t.centerHubTitle}
                title={t.centerHubTitle}
                className="w-12 h-12 -mt-3.5 rounded-full bg-gradient-to-br from-[#F5C400] via-[#FFD83B] to-[#D9A700] border-4 border-[#FDFBF7] shadow-lg flex items-center justify-center text-[#04334B] hover:brightness-105 active:scale-95 transition-all"
              >
                <svg viewBox="0 0 32 32" className="w-6 h-6" aria-hidden="true">
                  <circle cx="16" cy="16" r="8" fill="none" stroke="#04334B" strokeWidth="2" />
                  <circle cx="16" cy="16" r="4" fill="#04334B" />
                  <path
                    d="M16 2v4M16 26v4M2 16h4M27 16h3M6.1 6.1l2.8 2.8M23.1 23.1l2.8 2.8M25.9 6.1l-2.8 2.8M8.9 23.1l-2.8 2.8"
                    stroke="#04334B"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              <span
                className={`text-[10px] font-bold leading-none mt-0.5 whitespace-nowrap ${
                  wechatTab === 'CENTER_HUB' ? 'text-[#04334B]' : 'text-[#5A6570]'
                }`}
              >
                {t.btnCenter}
              </span>
            </div>

            {/* 4. VOZ EN PULGAR (Barra inferior fija con micrófono directo al Agente IA) */}
            <button
              type="button"
              onClick={() => {
                setView('CONCIERGE');
                setWechatTab('CENTER_HUB');
                setCenterMenuOpen(false);
                setVoiceTriggerSignal((s) => s + 1);
              }}
              aria-label={t.navVoice}
              title={t.meTapAndTalk}
              className="h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-bold text-[#04334B] hover:text-[#07C160] transition-colors whitespace-nowrap"
            >
              <span className="w-8 h-8 rounded-full bg-[#04334B] text-[#F5C400] flex items-center justify-center shadow-xs">
                <Mic className="w-4 h-4" />
              </span>
              <span className="leading-none">{t.navVoice}</span>
            </button>

            {/* 5. Descubrir */}
            <button
              type="button"
              onClick={() => {
                setView('CONCIERGE');
                setWechatTab('DESCUBRIR');
                setCenterMenuOpen(false);
              }}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap ${
                view === 'CONCIERGE' && wechatTab === 'DESCUBRIR'
                  ? 'text-[#07C160] font-bold'
                  : 'text-[#5A6570]'
              }`}
            >
              <Compass className="w-5 h-5" />
              <span className="truncate max-w-full">{t.navDiscover}</span>
            </button>

            {/* 6. Yo */}
            <button
              type="button"
              onClick={() => {
                setView('CONCIERGE');
                setWechatTab('YO');
                setCenterMenuOpen(false);
              }}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap ${
                view === 'CONCIERGE' && wechatTab === 'YO'
                  ? 'text-[#07C160] font-bold'
                  : 'text-[#5A6570]'
              }`}
            >
              <User className="w-5 h-5" />
              <span className="truncate max-w-full">{t.navMe}</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
