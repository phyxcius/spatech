/* eslint-disable no-restricted-globals */
/**
 * Service Worker Firebase Cloud Messaging (FCM) + Puente Tiempo Real La Chuspa
 * Recibe notificaciones push en segundo plano cuando el estado de una orden cambia a 'PAGADO',
 * complementando los listeners SSE de Firebase Realtime Database.
 */

const RECENT_PAID_CACHE_MS = 120000;
const recentPaidNotifications = new Map();
let fcmInitialized = false;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function sanitizeOrderCode(raw) {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().toUpperCase();
  return /^[A-Z0-9-]{3,36}$/.test(clean) ? clean : '';
}

function isOrderPaidPayload(data, notification) {
  const status = String(
    (data && (data.pago_estado || data.status || data.estado)) || ''
  )
    .trim()
    .toUpperCase();
  const eventType = String((data && data.event_type) || '')
    .trim()
    .toUpperCase();

  if (status === 'PAGADO' || status === 'ENTREGADO_PAGADO' || eventType === 'ORDER_PAID') {
    return true;
  }
  const titleText = String((notification && notification.title) || '').toUpperCase();
  const bodyText = String((notification && notification.body) || '').toUpperCase();
  return titleText.includes('PAGADO') || bodyText.includes('PAGADO');
}

function shouldSkipDuplicate(orderCode) {
  if (!orderCode) return false;
  const now = Date.now();
  const prev = recentPaidNotifications.get(orderCode);
  if (typeof prev === 'number' && now - prev < RECENT_PAID_CACHE_MS) {
    return true;
  }
  recentPaidNotifications.set(orderCode, now);
  if (recentPaidNotifications.size > 100) {
    for (const [k, ts] of recentPaidNotifications.entries()) {
      if (now - ts > RECENT_PAID_CACHE_MS) {
        recentPaidNotifications.delete(k);
      }
    }
  }
  return false;
}

async function broadcastToClients(message) {
  const windowClients = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });
  for (const client of windowClients) {
    try {
      client.postMessage(message);
    } catch {
      // ignore detached client
    }
  }
}

async function showOrderPaidNotification(rawPayload) {
  const data = (rawPayload && rawPayload.data) || rawPayload || {};
  const notif = (rawPayload && rawPayload.notification) || {};

  const orderCode = sanitizeOrderCode(
    data.order_codigo || data.orderCode || data.codigo || ''
  );
  if (orderCode && shouldSkipDuplicate(orderCode)) {
    return;
  }

  const amountPen = data.amount_pen ? `S/ ${data.amount_pen}` : '';
  const businessName = data.negocio_nombre || data.businessName || 'La Chuspa Cusco';
  const gateway = data.payment_gateway || data.paymentGateway || '';

  const title =
    notif.title ||
    (orderCode ? `Pago confirmado · ${orderCode}` : 'Orden PAGADA · La Chuspa');

  const body =
    notif.body ||
    `La orden ${orderCode || ''} cambió a estado PAGADO${
      amountPen ? ` (${amountPen})` : ''
    } en ${businessName}${gateway ? ` · ${gateway}` : ''}.`.replace(/\s+/g, ' ').trim();

  const targetUrl = orderCode
    ? `./#/seguimiento`
    : './#/seguimiento';

  await Promise.all([
    self.registration.showNotification(title, {
      body,
      icon: notif.icon || './assets/concierge_human_avatar.jpg',
      badge: './assets/concierge_human_avatar.jpg',
      tag: orderCode ? `lachuspa-order-pagado-${orderCode}` : 'lachuspa-order-pagado',
      renotify: true,
      requireInteraction: false,
      vibrate: [180, 70, 180],
      data: {
        orderCode,
        status: 'PAGADO',
        pago_estado: 'PAGADO',
        amountPen: data.amount_pen || '',
        businessName,
        paymentGateway: gateway,
        paymentRef: data.payment_ref || data.paymentRef || '',
        url: targetUrl,
      },
    }),
    broadcastToClients({
      type: 'FCM_ORDER_PAGADO',
      payload: {
        orderCode,
        status: 'PAGADO',
        pago_estado: 'PAGADO',
        amount_pen: data.amount_pen || '',
        negocio_nombre: businessName,
        payment_gateway: gateway,
        payment_ref: data.payment_ref || data.paymentRef || '',
        title,
        body,
      },
    }),
  ]);
}

function initFirebaseMessagingIfConfigured(config) {
  if (fcmInitialized) return;
  if (
    !config ||
    !config.apiKey ||
    !config.projectId ||
    !config.messagingSenderId ||
    !config.appId
  ) {
    return;
  }

  try {
    if (typeof firebase === 'undefined') {
      importScripts(
        'https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js',
        'https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js'
      );
    }
    if (typeof firebase !== 'undefined' && typeof firebase.messaging === 'function') {
      if (!firebase.apps || firebase.apps.length === 0) {
        firebase.initializeApp(config);
      }
      const messaging = firebase.messaging();
      messaging.onBackgroundMessage((payload) => {
        const data = (payload && payload.data) || {};
        const notification = (payload && payload.notification) || {};
        if (isOrderPaidPayload(data, notification) || notification.title) {
          return showOrderPaidNotification(payload);
        }
        return Promise.resolve();
      });
      fcmInitialized = true;
    }
  } catch {
    // Mantiene soporte nativo de Web Push ('push') + puente Realtime Database sin bloquear el SW
  }
}

// Intentar inicializar si la config pública vino en el query param del registro
try {
  const swUrl = new URL(self.location.href);
  const encodedCfg = swUrl.searchParams.get('config');
  if (encodedCfg) {
    const parsedCfg = JSON.parse(decodeURIComponent(encodedCfg));
    initFirebaseMessagingIfConfigured(parsedCfg);
  }
} catch {
  // ignore malformed config query
}

// Listener nativo Web Push / FCM HTTP para payloads directos en segundo plano
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = null;
  try {
    payload = event.data.json();
  } catch {
    const rawText = event.data.text();
    payload = { notification: { title: 'La Chuspa Cusco', body: rawText }, data: {} };
  }

  const data = (payload && payload.data) || {};
  const notification = (payload && payload.notification) || {};
  if (isOrderPaidPayload(data, notification) || notification.title) {
    event.waitUntil(showOrderPaidNotification(payload));
  }
});

// Puente desde listeners de Realtime Database / cliente para mostrar notificación del Service Worker
self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'INIT_FCM' && msg.config) {
    initFirebaseMessagingIfConfigured(msg.config);
    return;
  }

  if (msg.type === 'ORDER_STATUS_PAGADO' && msg.payload) {
    event.waitUntil(
      showOrderPaidNotification({
        data: {
          event_type: 'ORDER_PAID',
          order_codigo: msg.payload.orderCode,
          status: 'PAGADO',
          pago_estado: 'PAGADO',
          amount_pen: msg.payload.amountPen,
          negocio_nombre: msg.payload.businessName,
          payment_gateway: msg.payload.paymentGateway,
          payment_ref: msg.payload.paymentRef,
        },
        notification: {
          title: msg.payload.title,
          body: msg.payload.body,
        },
      })
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = (event.notification && event.notification.data) || {};
  const orderCode = sanitizeOrderCode(notifData.orderCode || '');

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({
            type: 'OPEN_PAID_ORDER',
            orderCode,
          });
          return;
        }
      }

      if (self.clients.openWindow) {
        const target = notifData.url || './#/seguimiento';
        const opened = await self.clients.openWindow(target);
        if (opened && orderCode) {
          setTimeout(() => {
            try {
              opened.postMessage({ type: 'OPEN_PAID_ORDER', orderCode });
            } catch {
              // ignore
            }
          }, 800);
        }
      }
    })()
  );
});
