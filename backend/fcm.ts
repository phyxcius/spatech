import type { DatabaseSync } from 'node:sqlite';
import { getRtdbBaseUrl } from './rtdbSync.ts';
import { HttpError, type PedidoRow } from './types.ts';

export interface RegisterFcmTokenInput {
  token: string;
  order_codigo?: string | null;
  negocio_id?: number | null;
  usuario_id?: number | null;
  role?: 'CLIENT' | 'BUSINESS' | 'ADMIN';
  platform?: string;
}

export function getPublicFcmConfig() {
  const apiKey = (process.env.VITE_FIREBASE_API_KEY || '').trim();
  const authDomain = (process.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim();
  const projectId = (process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  const storageBucket = (process.env.VITE_FIREBASE_STORAGE_BUCKET || '').trim();
  const messagingSenderId = (process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim();
  const appId = (process.env.VITE_FIREBASE_APP_ID || '').trim();
  const vapidKey = (process.env.VITE_FIREBASE_VAPID_KEY || '').trim();
  const rtdbUrl = getRtdbBaseUrl();

  const fcmWebConfigured = Boolean(apiKey && projectId && messagingSenderId && appId && vapidKey);
  const fcmServerConfigured = Boolean(
    (process.env.FCM_SERVER_KEY || process.env.FIREBASE_FCM_SERVER_KEY || '').trim()
  );

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    vapidKey,
    rtdbUrl,
    fcmWebConfigured,
    fcmServerConfigured,
  };
}

export function registerFcmToken(db: DatabaseSync, input: RegisterFcmTokenInput) {
  const token = typeof input.token === 'string' ? input.token.trim() : '';
  if (!token || token.length < 12 || token.length > 512 || !/^[A-Za-z0-9_.:-]+$/.test(token)) {
    throw new HttpError(400, 'Token FCM inválido.');
  }

  const orderCodigo =
    typeof input.order_codigo === 'string' && input.order_codigo.trim()
      ? input.order_codigo.trim().toUpperCase().slice(0, 40)
      : null;

  const negocioId =
    typeof input.negocio_id === 'number' && Number.isInteger(input.negocio_id) && input.negocio_id > 0
      ? input.negocio_id
      : null;

  const usuarioId =
    typeof input.usuario_id === 'number' && Number.isInteger(input.usuario_id) && input.usuario_id > 0
      ? input.usuario_id
      : null;

  const role: 'CLIENT' | 'BUSINESS' | 'ADMIN' =
    input.role === 'BUSINESS' || input.role === 'ADMIN' ? input.role : 'CLIENT';

  const platform =
    typeof input.platform === 'string' && input.platform.trim()
      ? input.platform.trim().slice(0, 32)
      : 'web';

  db.prepare(`
    INSERT INTO fcm_tokens (token, order_codigo, negocio_id, usuario_id, role, platform, activo, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))
    ON CONFLICT(token) DO UPDATE SET
      order_codigo = COALESCE(excluded.order_codigo, fcm_tokens.order_codigo),
      negocio_id = COALESCE(excluded.negocio_id, fcm_tokens.negocio_id),
      usuario_id = COALESCE(excluded.usuario_id, fcm_tokens.usuario_id),
      role = excluded.role,
      platform = excluded.platform,
      activo = 1,
      updated_at = datetime('now')
  `).run(token, orderCodigo, negocioId, usuarioId, role, platform);

  return {
    ok: true,
    order_codigo: orderCodigo,
    negocio_id: negocioId,
    role,
  };
}

export function unregisterFcmToken(db: DatabaseSync, rawToken: string) {
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!token) return { ok: true };
  db.prepare("UPDATE fcm_tokens SET activo = 0, updated_at = datetime('now') WHERE token = ?").run(token);
  return { ok: true };
}

export async function dispatchOrderPaidFcmPush(
  db: DatabaseSync,
  order: Pick<PedidoRow, 'id' | 'codigo' | 'negocio_id' | 'monto_centavos' | 'cliente_telefono' | 'pago_gateway' | 'pago_referencia'>,
  opts?: {
    negocioNombre?: string;
    paymentGateway?: string;
    paymentRef?: string;
    statusLabel?: string;
  }
): Promise<{ logged: boolean; targetTokens: number; sent: number }> {
  if (!order?.codigo) {
    return { logged: false, targetTokens: 0, sent: 0 };
  }

  const amountPen = (Number(order.monto_centavos || 0) / 100).toFixed(2);
  const negocioNombre = (opts?.negocioNombre || 'La Chuspa Cusco').trim();
  const gateway = (opts?.paymentGateway || order.pago_gateway || 'LA_CHUSPA').trim();
  const paymentRef = (opts?.paymentRef || order.pago_referencia || order.codigo).trim();
  const statusLabel = (opts?.statusLabel || 'PAGADO').trim().toUpperCase();

  const title = `Pago confirmado · ${order.codigo}`;
  const body = `Tu orden ${order.codigo} cambió a ${statusLabel} (S/ ${amountPen} · ${negocioNombre}).`;

  const rows = db
    .prepare(`
      SELECT token, role
      FROM fcm_tokens
      WHERE activo = 1
        AND (order_codigo = ? OR negocio_id = ?)
    `)
    .all(order.codigo, order.negocio_id) as Array<{ token: string; role: string }>;

  db.prepare(`
    INSERT INTO log_procesos_notificaciones (canal, destinatario, plantilla, pedido_codigo, mensaje, estado)
    VALUES ('fcm_push', ?, 'orden_pagada_fcm', ?, ?, 'ENVIADO')
  `).run(
    rows.length > 0 ? `tokens:${rows.length}` : order.cliente_telefono || order.codigo,
    order.codigo,
    JSON.stringify({
      event_type: 'ORDER_PAID',
      order_codigo: order.codigo,
      status: statusLabel,
      pago_estado: 'PAGADO',
      amount_pen: amountPen,
      negocio_nombre: negocioNombre,
      payment_gateway: gateway,
      payment_ref: paymentRef,
      title,
      body,
    })
  );

  // Espejo del evento FCM en Firebase RTDB para complementar los listeners SSE activos
  if (process.env.NODE_ENV !== 'test' && process.env.DISABLE_FIREBASE_SYNC !== 'true') {
    const baseUrl = getRtdbBaseUrl();
    if (baseUrl) {
      fetch(`${baseUrl}/lachuspa/fcm_events/${encodeURIComponent(order.codigo)}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_type: 'ORDER_PAID',
          order_codigo: order.codigo,
          negocio_id: order.negocio_id,
          negocio_nombre: negocioNombre,
          status: statusLabel,
          pago_estado: 'PAGADO',
          amount_pen: amountPen,
          payment_gateway: gateway,
          payment_ref: paymentRef,
          triggered_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => {});
    }
  }

  const serverKey = (process.env.FCM_SERVER_KEY || process.env.FIREBASE_FCM_SERVER_KEY || '').trim();
  let sent = 0;

  if (serverKey && process.env.NODE_ENV !== 'test') {
    const fcmTokens = rows
      .map((r) => r.token)
      .filter((tok) => tok && !tok.startsWith('sw-channel-'));

    await Promise.all(
      fcmTokens.map(async (targetToken) => {
        try {
          const resp = await fetch('https://fcm.googleapis.com/fcm/send', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `key=${serverKey}`,
            },
            body: JSON.stringify({
              to: targetToken,
              priority: 'high',
              notification: {
                title,
                body,
                icon: '/assets/concierge_human_avatar.jpg',
                tag: `order-paid-${order.codigo}`,
              },
              data: {
                event_type: 'ORDER_PAID',
                order_codigo: order.codigo,
                orderCode: order.codigo,
                status: statusLabel,
                pago_estado: 'PAGADO',
                amount_pen: amountPen,
                negocio_nombre: negocioNombre,
                payment_gateway: gateway,
                payment_ref: paymentRef,
                url: `/#/seguimiento?codigo=${encodeURIComponent(order.codigo)}`,
              },
            }),
            signal: AbortSignal.timeout(5000),
          });
          if (resp.ok) sent += 1;
        } catch {
          // non-blocking push failure
        }
      })
    );
  }

  return {
    logged: true,
    targetTokens: rows.length,
    sent,
  };
}
