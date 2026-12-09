import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getMessaging,
  getToken,
  isSupported as isFcmMessagingSupported,
  onMessage,
  type MessagePayload,
} from 'firebase/messaging';
import { apiFetch } from './api.ts';
import { emitCenterNotification } from './notifications.ts';

export type FcmPushState =
  | 'unsupported'
  | 'idle'
  | 'denied'
  | 'sw-ready'
  | 'fcm-ready';

export interface FcmPublicWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  vapidKey: string;
  rtdbUrl?: string;
  fcmWebConfigured?: boolean;
}

export interface OrderPaidNotificationInput {
  orderCode: string;
  amountCentavos?: number;
  businessName?: string;
  paymentGateway?: string;
  paymentRef?: string;
  source?: 'RTDB' | 'FCM' | 'WEBHOOK';
}

export interface OrderPaidEventPayload {
  orderCode: string;
  status: string;
  amountPen?: string;
  businessName?: string;
  paymentGateway?: string;
  paymentRef?: string;
  source: 'FCM_FOREGROUND' | 'FCM_SW' | 'RTDB_BRIDGE';
}

const FCM_TOKEN_STORAGE_KEY = 'lachuspa_fcm_push_token_v1';
const TRACKING_CODIGO_STORAGE_KEY = 'lachuspa_tracking_codigo_v1';

let swRegistration: ServiceWorkerRegistration | null = null;
let swRegisterPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let fcmForegroundUnsub: (() => void) | null = null;
let swMessageListenerBound = false;
let currentState: FcmPushState = 'idle';
let currentToken: string | null = readStoredToken();

const stateListeners = new Set<(state: FcmPushState, token: string | null) => void>();
const orderPaidListeners = new Set<(ev: OrderPaidEventPayload) => void>();
const openOrderListeners = new Set<(orderCode: string) => void>();
const notifiedPaidOrders = new Map<string, number>();

function readStoredToken(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(FCM_TOKEN_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

function writeStoredToken(tok: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (tok) {
      window.localStorage.setItem(FCM_TOKEN_STORAGE_KEY, tok);
    } else {
      window.localStorage.removeItem(FCM_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function setFcmState(next: FcmPushState, tok: string | null = currentToken): void {
  currentState = next;
  currentToken = tok;
  stateListeners.forEach((cb) => cb(currentState, currentToken));
}

function readEnvFcmConfig(): FcmPublicWebConfig {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env || {};
  return {
    apiKey: (env.VITE_FIREBASE_API_KEY || '').trim(),
    authDomain: (env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
    projectId: (env.VITE_FIREBASE_PROJECT_ID || '').trim(),
    storageBucket: (env.VITE_FIREBASE_STORAGE_BUCKET || '').trim(),
    messagingSenderId: (env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
    appId: (env.VITE_FIREBASE_APP_ID || '').trim(),
    vapidKey: (env.VITE_FIREBASE_VAPID_KEY || '').trim(),
    rtdbUrl: (env.VITE_FIREBASE_RTDB_URL || '').trim(),
  };
}

async function resolvePublicFcmConfig(): Promise<FcmPublicWebConfig> {
  const fromEnv = readEnvFcmConfig();
  if (
    fromEnv.apiKey &&
    fromEnv.projectId &&
    fromEnv.messagingSenderId &&
    fromEnv.appId
  ) {
    return fromEnv;
  }
  try {
    const remote = await apiFetch<FcmPublicWebConfig>('/api/public/fcm/config');
    return {
      apiKey: remote.apiKey || fromEnv.apiKey,
      authDomain: remote.authDomain || fromEnv.authDomain,
      projectId: remote.projectId || fromEnv.projectId,
      storageBucket: remote.storageBucket || fromEnv.storageBucket,
      messagingSenderId: remote.messagingSenderId || fromEnv.messagingSenderId,
      appId: remote.appId || fromEnv.appId,
      vapidKey: remote.vapidKey || fromEnv.vapidKey,
      rtdbUrl: remote.rtdbUrl || fromEnv.rtdbUrl,
    };
  } catch {
    return fromEnv;
  }
}

function hasCompleteFcmWebConfig(cfg: FcmPublicWebConfig): boolean {
  return Boolean(
    cfg.apiKey &&
      cfg.projectId &&
      cfg.messagingSenderId &&
      cfg.appId &&
      cfg.vapidKey
  );
}

function getBaseUrlPrefix(): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env || {};
  const raw = env.BASE_URL || '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function markOrderNotified(orderCode: string): boolean {
  const clean = (orderCode || '').trim().toUpperCase();
  if (!clean) return true;
  const now = Date.now();
  const prev = notifiedPaidOrders.get(clean);
  if (typeof prev === 'number' && now - prev < 120_000) {
    return false;
  }
  notifiedPaidOrders.set(clean, now);
  return true;
}

function emitPaidEvent(payload: OrderPaidEventPayload): void {
  orderPaidListeners.forEach((cb) => cb(payload));
}

function handleIncomingFcmPayload(
  payload: Pick<MessagePayload, 'data' | 'notification'>,
  source: 'FCM_FOREGROUND' | 'FCM_SW'
): void {
  const data = (payload.data || {}) as Record<string, string>;
  const notif = payload.notification || {};
  const status = String(data.pago_estado || data.status || '').trim().toUpperCase();
  const eventType = String(data.event_type || '').trim().toUpperCase();
  const orderCode = String(data.order_codigo || data.orderCode || '').trim().toUpperCase();

  const isPaid =
    status === 'PAGADO' ||
    status === 'ENTREGADO_PAGADO' ||
    eventType === 'ORDER_PAID' ||
    String(notif.title || '').toUpperCase().includes('PAGADO');

  if (!isPaid && !notif.title) return;

  if (orderCode && !markOrderNotified(orderCode)) {
    emitPaidEvent({
      orderCode,
      status: status || 'PAGADO',
      amountPen: data.amount_pen,
      businessName: data.negocio_nombre,
      paymentGateway: data.payment_gateway,
      paymentRef: data.payment_ref,
      source,
    });
    return;
  }

  const title = notif.title || (orderCode ? `Pago confirmado · ${orderCode}` : 'Orden PAGADA');
  const body =
    notif.body ||
    `La orden ${orderCode} cambió a estado PAGADO${
      data.amount_pen ? ` (S/ ${data.amount_pen})` : ''
    }.`;

  emitCenterNotification({
    id: `fcm-paid-${orderCode || Date.now()}`,
    sender: data.negocio_nombre || 'Firebase FCM · La Chuspa',
    title,
    subtitle: data.payment_gateway ? `${data.payment_gateway} · PAGADO` : 'Estado: PAGADO',
    detail: body,
    tone: 'success',
    placement: 'top',
    sound: 'payment',
    speakText: `Pago confirmado para la orden ${orderCode}.`,
  });

  emitPaidEvent({
    orderCode,
    status: status || 'PAGADO',
    amountPen: data.amount_pen,
    businessName: data.negocio_nombre,
    paymentGateway: data.payment_gateway,
    paymentRef: data.payment_ref,
    source,
  });
}

function bindServiceWorkerMessages(): void {
  if (swMessageListenerBound || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  swMessageListenerBound = true;
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'FCM_ORDER_PAGADO' && msg.payload) {
      const p = msg.payload as Record<string, string>;
      handleIncomingFcmPayload(
        {
          data: {
            event_type: 'ORDER_PAID',
            order_codigo: p.orderCode || '',
            status: 'PAGADO',
            pago_estado: 'PAGADO',
            amount_pen: p.amount_pen || '',
            negocio_nombre: p.negocio_nombre || '',
            payment_gateway: p.payment_gateway || '',
            payment_ref: p.payment_ref || '',
          },
          notification: {
            title: p.title || '',
            body: p.body || '',
          },
        },
        'FCM_SW'
      );
      return;
    }

    if (msg.type === 'OPEN_PAID_ORDER') {
      const orderCode = String(msg.orderCode || '').trim().toUpperCase();
      if (orderCode) {
        try {
          window.sessionStorage.setItem(TRACKING_CODIGO_STORAGE_KEY, orderCode);
          window.localStorage.setItem(TRACKING_CODIGO_STORAGE_KEY, orderCode);
        } catch {
          // ignore
        }
        openOrderListeners.forEach((cb) => cb(orderCode));
      }
    }
  });
}

export function getFcmStatus(): { state: FcmPushState; token: string | null } {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('Notification' in window)) {
    return { state: 'unsupported', token: null };
  }
  if (Notification.permission === 'denied') {
    return { state: 'denied', token: null };
  }
  return { state: currentState, token: currentToken };
}

export function subscribeFcmStatus(
  cb: (state: FcmPushState, token: string | null) => void
): () => void {
  stateListeners.add(cb);
  cb(currentState, currentToken);
  return () => stateListeners.delete(cb);
}

export function subscribeOrderPaidEvents(cb: (ev: OrderPaidEventPayload) => void): () => void {
  orderPaidListeners.add(cb);
  return () => orderPaidListeners.delete(cb);
}

export function subscribeOpenPaidOrderEvents(cb: (orderCode: string) => void): () => void {
  openOrderListeners.add(cb);
  return () => openOrderListeners.delete(cb);
}

async function attachForegroundFcmListener(cfg: FcmPublicWebConfig): Promise<string | null> {
  if (!hasCompleteFcmWebConfig(cfg) || !swRegistration) {
    return null;
  }
  try {
    const supported = await isFcmMessagingSupported();
    if (!supported) return null;

    const appName = 'lachuspa-fcm';
    const existingApp: FirebaseApp | undefined = getApps().find((a) => a.name === appName);
    const app =
      existingApp ||
      initializeApp(
        {
          apiKey: cfg.apiKey,
          authDomain: cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
          projectId: cfg.projectId,
          storageBucket: cfg.storageBucket || `${cfg.projectId}.appspot.com`,
          messagingSenderId: cfg.messagingSenderId,
          appId: cfg.appId,
        },
        appName
      );

    const messaging = getMessaging(app);
    if (!fcmForegroundUnsub) {
      fcmForegroundUnsub = onMessage(messaging, (payload) => {
        handleIncomingFcmPayload(payload, 'FCM_FOREGROUND');
      });
    }

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const fcmToken = await getToken(messaging, {
        vapidKey: cfg.vapidKey,
        serviceWorkerRegistration: swRegistration,
      });
      if (fcmToken) {
        return fcmToken;
      }
    }
  } catch {
    // Graceful fallback when VAPID / Firebase App ID isn't configured yet
  }
  return null;
}

export async function registerFcmServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    setFcmState('unsupported', null);
    return null;
  }

  bindServiceWorkerMessages();

  if (swRegistration) return swRegistration;
  if (swRegisterPromise) return swRegisterPromise;

  swRegisterPromise = (async () => {
    try {
      const cfg = await resolvePublicFcmConfig();
      const base = getBaseUrlPrefix();
      let swPath = `${base}firebase-messaging-sw.js`;
      if (hasCompleteFcmWebConfig(cfg)) {
        const publicSubset = {
          apiKey: cfg.apiKey,
          authDomain: cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
          projectId: cfg.projectId,
          storageBucket: cfg.storageBucket || `${cfg.projectId}.appspot.com`,
          messagingSenderId: cfg.messagingSenderId,
          appId: cfg.appId,
        };
        swPath = `${swPath}?config=${encodeURIComponent(JSON.stringify(publicSubset))}`;
      }

      const reg = await navigator.serviceWorker.register(swPath, { scope: base });
      swRegistration = reg;

      const activeWorker = reg.active || reg.waiting || reg.installing;
      if (activeWorker && hasCompleteFcmWebConfig(cfg)) {
        activeWorker.postMessage({
          type: 'INIT_FCM',
          config: {
            apiKey: cfg.apiKey,
            authDomain: cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
            projectId: cfg.projectId,
            storageBucket: cfg.storageBucket || `${cfg.projectId}.appspot.com`,
            messagingSenderId: cfg.messagingSenderId,
            appId: cfg.appId,
          },
        });
      }

      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
        setFcmState('denied', null);
      } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const realTok = await attachForegroundFcmListener(cfg);
        if (realTok) {
          currentToken = realTok;
          writeStoredToken(realTok);
          setFcmState('fcm-ready', realTok);
        } else {
          setFcmState('sw-ready', currentToken);
        }
      } else {
        setFcmState('idle', currentToken);
      }

      return reg;
    } catch {
      return null;
    } finally {
      swRegisterPromise = null;
    }
  })();

  return swRegisterPromise;
}

function getOrCreateSwChannelToken(): string {
  const existing = readStoredToken();
  if (existing && existing.length >= 12) return existing;
  const randomSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
  const generated = `sw-channel-${randomSuffix}`;
  writeStoredToken(generated);
  return generated;
}

export async function enableFcmPushNotifications(opts?: {
  orderCodigo?: string;
  negocioId?: number;
  role?: 'CLIENT' | 'BUSINESS';
  usuarioId?: number;
}): Promise<{ ok: boolean; state: FcmPushState; token: string | null; message?: string }> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('Notification' in window)) {
    setFcmState('unsupported', null);
    return {
      ok: false,
      state: 'unsupported',
      token: null,
      message: 'Tu navegador no soporta Service Worker o notificaciones push.',
    };
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    const nextState: FcmPushState = permission === 'denied' ? 'denied' : 'idle';
    setFcmState(nextState, null);
    return {
      ok: false,
      state: nextState,
      token: null,
      message:
        permission === 'denied'
          ? 'Permiso bloqueado en el navegador. Habilita notificaciones en la configuración del sitio.'
          : 'Permiso de notificaciones cancelado.',
    };
  }

  const reg = await registerFcmServiceWorker();
  const cfg = await resolvePublicFcmConfig();
  const realFcmToken = await attachForegroundFcmListener(cfg);
  const finalToken = realFcmToken || getOrCreateSwChannelToken();
  writeStoredToken(finalToken);

  const nextState: FcmPushState = realFcmToken ? 'fcm-ready' : reg ? 'sw-ready' : 'idle';
  setFcmState(nextState, finalToken);

  try {
    await apiFetch('/api/public/fcm/register', {
      method: 'POST',
      body: {
        token: finalToken,
        order_codigo: opts?.orderCodigo || undefined,
        negocio_id: opts?.negocioId || undefined,
        usuario_id: opts?.usuarioId || undefined,
        role: opts?.role || 'CLIENT',
        platform: 'web',
      },
    });
  } catch {
    // Non-blocking: local SW bridge remains active
  }

  return {
    ok: true,
    state: nextState,
    token: finalToken,
  };
}

export async function bindFcmOrderSubscription(orderCodigo: string): Promise<void> {
  const clean = (orderCodigo || '').trim().toUpperCase();
  if (!clean || typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const tok = currentToken || getOrCreateSwChannelToken();
  try {
    await apiFetch('/api/public/fcm/register', {
      method: 'POST',
      body: {
        token: tok,
        order_codigo: clean,
        role: 'CLIENT',
        platform: 'web',
      },
    });
  } catch {
    // non-blocking
  }
}

export async function notifyOrderPaidViaServiceWorker(
  input: OrderPaidNotificationInput
): Promise<void> {
  const orderCode = (input.orderCode || '').trim().toUpperCase();
  if (!orderCode) return;

  const isFirst = markOrderNotified(orderCode);
  if (!isFirst) return;

  const amountPen =
    typeof input.amountCentavos === 'number' && input.amountCentavos > 0
      ? (input.amountCentavos / 100).toFixed(2)
      : undefined;
  const businessName = input.businessName || 'La Chuspa Cusco';
  const gateway = input.paymentGateway || 'Pago verificado';
  const title = `Pago confirmado · ${orderCode}`;
  const body = `Tu orden ${orderCode} cambió a estado PAGADO${
    amountPen ? ` (S/ ${amountPen})` : ''
  } · ${businessName}.`;

  emitCenterNotification({
    id: `sw-paid-${orderCode}`,
    sender: `${businessName} · Push`,
    title,
    subtitle: `${gateway} · PAGADO`,
    detail: body,
    tone: 'success',
    placement: 'top',
    sound: 'payment',
    speakText: `Pago confirmado. Tu orden ${orderCode} está pagada.`,
  });

  emitPaidEvent({
    orderCode,
    status: 'PAGADO',
    amountPen,
    businessName,
    paymentGateway: gateway,
    paymentRef: input.paymentRef,
    source: 'RTDB_BRIDGE',
  });

  if (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    try {
      const reg = swRegistration || (await navigator.serviceWorker.ready);
      const worker = reg?.active;
      if (worker) {
        worker.postMessage({
          type: 'ORDER_STATUS_PAGADO',
          payload: {
            orderCode,
            amountPen,
            businessName,
            paymentGateway: gateway,
            paymentRef: input.paymentRef,
            title,
            body,
          },
        });
      }
    } catch {
      // ignore if SW cannot postMessage
    }
  }
}
