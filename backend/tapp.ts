import crypto from 'node:crypto';
import type { Express, RequestHandler } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { dispatchOrderPaidFcmPush } from './fcm.ts';
import { logWhatsAppNotification } from './finance.ts';
import { syncTappOrderAndWebhookToRtdb } from './rtdbSync.ts';
import { requireAdminAuth, timingSafeEqualString } from './security.ts';
import {
  HttpError,
  type NegocioRow,
  type PedidoRow,
  type TappIntegrationPreset,
  type TappProveedorAcceso,
} from './types.ts';
import { dispatchWhatsAppText } from './userAuth.ts';

export function maskPacSecret(raw: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (clean.length <= 10) return '••••••••';
  return `${clean.slice(0, 6)}••••••${clean.slice(-4)}`;
}

function isPrivateOrLoopbackIp(host: string): boolean {
  const clean = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    clean === 'localhost' ||
    clean === '0.0.0.0' ||
    clean === '::1' ||
    clean === '::' ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean.endsWith('.localhost')
  ) {
    return true;
  }
  if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(clean);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function isSafeExternalPacUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (!parsed.hostname || isPrivateOrLoopbackIp(parsed.hostname)) return false;
  return true;
}

export function normalizeTappAlias(rawName: string, fallback = 'negocio.cusco@bcp'): string {
  const clean = (rawName || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 32);
  return clean ? `${clean}@bcp` : fallback;
}

export function buildTappRubroPreset(input: {
  nombre?: string | null;
  rubro?: string | null;
  tipo_negocio?: string | null;
  oficio_especifico?: string | null;
  tapp_id?: string | null;
}): TappIntegrationPreset {
  const nombre = (input.nombre || 'Comercio La Chuspa').trim() || 'Comercio La Chuspa';
  const rubro = (input.rubro || 'RESTAURANTE').trim().toUpperCase();
  const oficioRaw = (input.oficio_especifico || input.tipo_negocio || '').trim();
  const oficio = oficioRaw || rubro;
  const oficioLower = oficioRaw.toLowerCase();
  const normText = `${rubro} ${oficio}`.toLowerCase();
  const tappId = (input.tapp_id || '').trim() || normalizeTappAlias(nombre);

  const isHotelOrTour =
    rubro === 'HOTEL' ||
    rubro === 'TURISMO' ||
    /hotel|hosped|hostal|tour|agencia|alojam|glamping|lodge/.test(normText);

  const isImmediateSale =
    !isHotelOrTour &&
    (rubro === 'FARMACIA' ||
      /restaur|poller|pizzer|cafe|cafet|bodega|minimarket|market|farmac|botica|pinater|licorer|panader|tienda|comida|gastronom/.test(
        oficioLower
      ) ||
      (!oficioLower && rubro === 'RESTAURANTE'));

  if (isHotelOrTour) {
    return {
      negocio: {
        nombre,
        rubro_detectado: `${rubro} (${oficio})`,
        tapp_id_configurado: tappId,
      },
      tapp_integration: {
        metodo_principal: 'cobro_recurrente',
        tiempo_expiracion_solicitud: '24 horas',
        limite_monto_sugerido: 5000,
        mensajes_cliente: {
          solicitud_enviada: `Reserva en ${nombre}: confirma tu cobro seguro TAPP (BCRP) desde tu app BCP hasta S/ 5,000 sin comisiones.`,
          pago_confirmado: `¡Reserva pagada vía TAPP! ${nombre} ya confirmó tu estadía o experiencia en Cusco.`,
        },
      },
    };
  }

  if (isImmediateSale) {
    return {
      negocio: {
        nombre,
        rubro_detectado: `${rubro} (${oficio})`,
        tapp_id_configurado: tappId,
      },
      tapp_integration: {
        metodo_principal: 'request_to_pay',
        tiempo_expiracion_solicitud: '10 minutos',
        limite_monto_sugerido: 5000,
        mensajes_cliente: {
          solicitud_enviada: `Tienes una solicitud de cobro TAPP de ${nombre}. Confirma con 1 clic en tu app BCP antes de 10 minutos.`,
          pago_confirmado: `¡Pago TAPP recibido en ${nombre}! Tu pedido entra a preparación inmediata.`,
        },
      },
    };
  }

  return {
    negocio: {
      nombre,
      rubro_detectado: `${rubro} · ${oficio}`,
      tapp_id_configurado: tappId,
    },
    tapp_integration: {
      metodo_principal: 'request_to_pay',
      tiempo_expiracion_solicitud: '48 horas',
      limite_monto_sugerido: 5000,
      mensajes_cliente: {
        solicitud_enviada: `Tienes una solicitud de cobro TAPP de ${nombre} (${oficio}). Aprueba tu pago seguro BCRP desde tu app bancaria.`,
        pago_confirmado: `¡Pago TAPP acreditado para ${nombre}! Tu servicio u orden queda confirmado.`,
      },
    },
  };
}

interface PacConfigRow {
  id: number;
  proveedor: TappProveedorAcceso;
  tapp_alias_plataforma: string;
  api_base_url: string;
  api_key: string;
  webhook_secret: string;
  baas_activo: number;
  updated_at: string;
}

export function getPlatformPacConfig(db: DatabaseSync) {
  const row = db
    .prepare('SELECT * FROM pac_config WHERE id = 1')
    .get() as unknown as PacConfigRow | undefined;
  const envUrl = (process.env.TAPP_PAC_API_URL || '').trim();
  const envKey = (process.env.TAPP_PAC_API_KEY || '').trim();
  const envWebhookSecret = (process.env.TAPP_WEBHOOK_SECRET || '').trim();

  const proveedor: TappProveedorAcceso =
    row?.proveedor === 'niubiz_tapp' || row?.proveedor === 'kasnet' ? row.proveedor : 'gmoney';
  const tappAliasPlataforma = (row?.tapp_alias_plataforma || 'lachuspa.cusco@bcp').trim();
  const apiBaseUrl = (row?.api_base_url || envUrl || '').trim();
  const apiKey = (row?.api_key || envKey || '').trim();
  const webhookSecret = (row?.webhook_secret || envWebhookSecret || '').trim();

  return {
    proveedor,
    tapp_alias_plataforma: tappAliasPlataforma,
    api_base_url: apiBaseUrl,
    api_key: apiKey,
    webhook_secret: webhookSecret,
    baas_activo: row ? row.baas_activo === 1 : false,
    updated_at: row?.updated_at || new Date().toISOString(),
  };
}

function sanitizePacConfigForAdmin(db: DatabaseSync) {
  const cfg = getPlatformPacConfig(db);
  return {
    proveedor: cfg.proveedor,
    tapp_alias_plataforma: cfg.tapp_alias_plataforma,
    api_base_url: cfg.api_base_url,
    has_api_key: Boolean(cfg.api_key),
    api_key_masked: maskPacSecret(cfg.api_key),
    has_webhook_secret: Boolean(cfg.webhook_secret),
    webhook_secret_masked: maskPacSecret(cfg.webhook_secret),
    baas_activo: cfg.baas_activo,
    webhook_endpoint: '/api/tapp/webhook',
    updated_at: cfg.updated_at,
  };
}

function computePresetExpirationMinutes(preset: TappIntegrationPreset): number {
  const label = preset.tapp_integration.tiempo_expiracion_solicitud.toLowerCase();
  if (label.includes('48')) return 2880;
  if (label.includes('24')) return 1440;
  return 10;
}

function verifyWebhookAuth(
  headers: Record<string, string | string[] | undefined>,
  rawBodyObj: unknown,
  expectedSecret: string
): boolean {
  if (!expectedSecret) return true;
  const directHeader = String(
    headers['x-webhook-secret'] || headers['x-tapp-signature'] || ''
  ).trim();
  if (!directHeader) return false;
  if (timingSafeEqualString(directHeader, expectedSecret)) {
    return true;
  }
  const hmacHex = crypto
    .createHmac('sha256', expectedSecret)
    .update(JSON.stringify(rawBodyObj ?? {}))
    .digest('hex');
  if (
    timingSafeEqualString(directHeader, hmacHex) ||
    timingSafeEqualString(directHeader, `sha256=${hmacHex}`)
  ) {
    return true;
  }
  return false;
}

export function registerTappRoutes(
  app: Express,
  { db, publicLimiter }: { db: DatabaseSync; publicLimiter: RequestHandler }
): void {
  app.get('/api/public/tapp/rubro-preset', publicLimiter, (req, res, next) => {
    try {
      const businessIdRaw = String(req.query.businessId || '').trim();
      if (businessIdRaw) {
        const numId = /^\d+$/.test(businessIdRaw) ? Number(businessIdRaw) : -1;
        const biz = db
          .prepare(
            'SELECT nombre, rubro, tipo_negocio, oficio_especifico, tapp_id FROM negocios WHERE (id = ? OR codigo = ?) AND activo = 1'
          )
          .get(numId, businessIdRaw.toUpperCase()) as
          | Pick<NegocioRow, 'nombre' | 'rubro' | 'tipo_negocio' | 'oficio_especifico' | 'tapp_id'>
          | undefined;
        if (!biz) {
          throw new HttpError(404, 'Negocio no encontrado');
        }
        res.json({ preset: buildTappRubroPreset(biz) });
        return;
      }

      const preset = buildTappRubroPreset({
        nombre: typeof req.query.nombre === 'string' ? req.query.nombre : undefined,
        rubro: typeof req.query.rubro === 'string' ? req.query.rubro : undefined,
        tipo_negocio: typeof req.query.tipo_negocio === 'string' ? req.query.tipo_negocio : undefined,
        oficio_especifico:
          typeof req.query.oficio_especifico === 'string'
            ? req.query.oficio_especifico
            : typeof req.query.oficio === 'string'
              ? req.query.oficio
              : undefined,
        tapp_id: typeof req.query.tapp_id === 'string' ? req.query.tapp_id : undefined,
      });
      res.json({ preset });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/tapp/request-to-pay', publicLimiter, async (req, res, next) => {
    try {
      const { businessId, orderId, customerTappId, expirationMinutes } = req.body || {};
      const rawBiz = String(businessId || '').trim();
      const rawOrder = String(orderId || '').trim();
      const cleanCustomerTapp = String(customerTappId || '').trim().slice(0, 80);

      if (!rawBiz || !rawOrder) {
        throw new HttpError(400, 'businessId y orderId son obligatorios para TAPP.');
      }
      if (
        rawBiz.toUpperCase().includes('EMERGENCIA') ||
        rawOrder.toUpperCase().startsWith('EMG-') ||
        rawOrder.toUpperCase().startsWith('SOS-')
      ) {
        throw new HttpError(400, 'La pasarela TAPP no aplica para emergencias SOS.');
      }
      if (cleanCustomerTapp.length < 3) {
        throw new HttpError(400, 'Ingresa tu Alias TAPP (@bcp), DNI, RUC o celular vinculado.');
      }

      const bizNumId = /^\d+$/.test(rawBiz) ? Number(rawBiz) : -1;
      const negocio = db
        .prepare('SELECT * FROM negocios WHERE (id = ? OR codigo = ?) AND activo = 1')
        .get(bizNumId, rawBiz.toUpperCase()) as unknown as NegocioRow | undefined;

      if (!negocio) {
        throw new HttpError(404, 'Negocio no encontrado o inactivo.');
      }

      const ordNumId = /^\d+$/.test(rawOrder) ? Number(rawOrder) : -1;
      const order = db
        .prepare('SELECT * FROM pedidos_ordenes WHERE (id = ? OR codigo = ?) AND negocio_id = ?')
        .get(ordNumId, rawOrder.toUpperCase(), negocio.id) as unknown as PedidoRow | undefined;

      if (!order) {
        throw new HttpError(404, 'Orden no encontrada para el comercio indicado.');
      }

      const amountCentavos = Number(order.monto_centavos || 0);
      if (!Number.isInteger(amountCentavos) || amountCentavos <= 0) {
        throw new HttpError(400, 'El monto de la orden en servidor no es válido.');
      }
      if (amountCentavos > 500000) {
        throw new HttpError(
          400,
          'El monto supera el límite BCRP de Request to Pay TAPP (S/ 5,000.00).'
        );
      }

      const pacConfig = getPlatformPacConfig(db);
      const merchantTappId = (negocio.tapp_id || '').trim() || normalizeTappAlias(negocio.nombre);
      const proveedor: TappProveedorAcceso =
        negocio.tapp_proveedor_acceso === 'niubiz_tapp' ||
        negocio.tapp_proveedor_acceso === 'kasnet' ||
        negocio.tapp_proveedor_acceso === 'otro'
          ? negocio.tapp_proveedor_acceso
          : pacConfig.proveedor;
      const preset = buildTappRubroPreset(negocio);
      const defaultExpMin = computePresetExpirationMinutes(preset);
      const reqExpNum = Number(expirationMinutes);
      const expMin =
        Number.isFinite(reqExpNum) && reqExpNum >= 5 && reqExpNum <= 4320
          ? Math.round(reqExpNum)
          : defaultExpMin;
      const expiresAtIso = new Date(Date.now() + expMin * 60 * 1000).toISOString();
      const idempotencyKey = crypto.randomUUID();
      let transactionId = `TAPP-${Date.now()}-${crypto.randomInt(1000, 9999)}`;
      let gatewayMode: 'LIVE_PAC' | 'SANDBOX_TAPP' = 'SANDBOX_TAPP';

      const secretApiKey = (negocio.tapp_proveedor_api_key || pacConfig.api_key || '').trim();
      const amountDecimal = Number((amountCentavos / 100).toFixed(2));

      if (
        process.env.NODE_ENV !== 'test' &&
        secretApiKey &&
        pacConfig.api_base_url &&
        isSafeExternalPacUrl(pacConfig.api_base_url)
      ) {
        try {
          const endpoint = `${pacConfig.api_base_url.replace(/\/$/, '')}/request-to-pay`;
          const pacRes = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${secretApiKey}`,
              'X-Idempotency-Key': idempotencyKey,
            },
            body: JSON.stringify({
              merchantId: merchantTappId,
              payerId: cleanCustomerTapp,
              currency: 'PEN',
              amount: amountDecimal,
              orderReference: order.codigo,
              description: `Compra en ${negocio.nombre} - La Chuspa`.slice(0, 140),
              expirationTime: expiresAtIso,
              callbackUrl: `${(process.env.APP_URL || 'https://lachuspa.app').replace(/\/$/, '')}/api/tapp/webhook`,
            }),
            signal: AbortSignal.timeout(10000),
          });
          if (pacRes.ok) {
            const pacData = (await pacRes.json().catch(() => ({}))) as Record<string, any>;
            if (typeof pacData.transactionId === 'string' && pacData.transactionId.trim()) {
              transactionId = pacData.transactionId.trim().slice(0, 80);
            }
            gatewayMode = 'LIVE_PAC';
          }
        } catch {
          // Mantiene respaldo sandbox verificable si el endpoint PAC externo no responde
        }
      }

      db.prepare(`
        INSERT INTO tapp_transacciones (
          transaction_id, order_reference, pedido_id, negocio_id,
          merchant_tapp_id, payer_tapp_id, amount_centavos,
          metodo_tapp, proveedor, idempotency_key, status, expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', ?)
      `).run(
        transactionId,
        order.codigo,
        order.id,
        negocio.id,
        merchantTappId,
        cleanCustomerTapp,
        amountCentavos,
        preset.tapp_integration.metodo_principal,
        proveedor,
        idempotencyKey,
        expiresAtIso
      );

      db.prepare(`
        UPDATE pedidos_ordenes
        SET pago_gateway = 'TAPP_BCRP',
            pago_referencia = ?,
            pago_estado = 'PENDIENTE_AUTORIZACION',
            updated_at = datetime('now')
        WHERE id = ?
      `).run(transactionId, order.id);

      void syncTappOrderAndWebhookToRtdb({
        businessKey: negocio.codigo,
        orderCode: order.codigo,
        orderPayload: {
          orderId: order.codigo,
          businessId: negocio.codigo,
          negocio_nombre: negocio.nombre,
          amount: amountDecimal,
          currency: 'PEN',
          payment_gateway: 'TAPP_BCRP',
          payment_status: 'PENDING_APPROVAL',
          transaction_id: transactionId,
          merchant_tapp_id: merchantTappId,
          updated_at: new Date().toISOString(),
        },
        txId: transactionId,
        webhookPayload: {
          event: 'REQUEST_TO_PAY_CREATED',
          transaction_id: transactionId,
          order_reference: order.codigo,
          status: 'PENDING_APPROVAL',
          amount: amountDecimal,
          proveedor,
          mode: gatewayMode,
          timestamp: new Date().toISOString(),
        },
      });

      res.status(200).json({
        success: true,
        mode: gatewayMode,
        message: preset.tapp_integration.mensajes_cliente.solicitud_enviada,
        transaction_id: transactionId,
        order_reference: order.codigo,
        merchant_tapp_id: merchantTappId,
        payer_tapp_id: cleanCustomerTapp,
        amount: amountDecimal,
        amount_centavos: amountCentavos,
        status: 'PENDING_APPROVAL',
        pago_estado: 'PENDIENTE_AUTORIZACION',
        expires_at: expiresAtIso,
        proveedor,
        idempotency_key: idempotencyKey,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/tapp/webhook', publicLimiter, async (req, res, next) => {
    try {
      const pacConfig = getPlatformPacConfig(db);
      if (pacConfig.webhook_secret) {
        const verified = verifyWebhookAuth(req.headers, req.body, pacConfig.webhook_secret);
        if (!verified) {
          throw new HttpError(401, 'Firma o secreto de Webhook TAPP inválido.');
        }
      }

      const {
        transactionId,
        transaction_id,
        orderReference,
        order_reference,
        status,
        paidAt,
      } = req.body || {};

      const rawTxId = String(transactionId || transaction_id || '').trim();
      const rawOrderRef = String(orderReference || order_reference || '').trim().toUpperCase();
      const rawStatus = String(status || 'SETTLED').trim().toUpperCase();

      if (!rawTxId && !rawOrderRef) {
        throw new HttpError(400, 'transactionId u orderReference es obligatorio.');
      }

      let txRow = rawTxId
        ? (db
            .prepare('SELECT * FROM tapp_transacciones WHERE transaction_id = ?')
            .get(rawTxId) as Record<string, any> | undefined)
        : undefined;

      if (!txRow && rawOrderRef) {
        txRow = db
          .prepare('SELECT * FROM tapp_transacciones WHERE order_reference = ? ORDER BY id DESC LIMIT 1')
          .get(rawOrderRef) as Record<string, any> | undefined;
      }

      const orderCodeLookup = rawOrderRef || String(txRow?.order_reference || '').toUpperCase();
      const order = orderCodeLookup
        ? (db
            .prepare('SELECT * FROM pedidos_ordenes WHERE codigo = ?')
            .get(orderCodeLookup) as unknown as PedidoRow | undefined)
        : undefined;

      if (!txRow && !order) {
        throw new HttpError(404, 'Transacción u orden TAPP no encontrada.');
      }

      const normalizedStatus =
        rawStatus === 'SETTLED' || rawStatus === 'APPROVED' || rawStatus === 'PAID'
          ? 'SETTLED'
          : rawStatus === 'EXPIRED'
            ? 'EXPIRED'
            : 'REJECTED';

      const nextPagoEstado =
        normalizedStatus === 'SETTLED'
          ? 'PAGADO'
          : normalizedStatus === 'EXPIRED'
            ? 'EXPIRADO'
            : 'RECHAZADO';

      const effectiveTxId = String(txRow?.transaction_id || rawTxId || `TAPP-WBH-${Date.now()}`);
      const effectivePaidAt =
        normalizedStatus === 'SETTLED'
          ? typeof paidAt === 'string' && paidAt.trim()
            ? paidAt.trim()
            : new Date().toISOString()
          : null;

      if (txRow) {
        db.prepare(`
          UPDATE tapp_transacciones
          SET status = ?, paid_at = COALESCE(?, paid_at), webhook_payload_json = ?
          WHERE id = ?
        `).run(normalizedStatus, effectivePaidAt, JSON.stringify(req.body || {}), txRow.id);
      }

      let negocio: NegocioRow | undefined;
      if (order) {
        db.prepare(`
          UPDATE pedidos_ordenes
          SET pago_gateway = 'TAPP_BCRP',
              pago_referencia = ?,
              pago_estado = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(effectiveTxId, nextPagoEstado, order.id);

        negocio = db
          .prepare('SELECT * FROM negocios WHERE id = ?')
          .get(order.negocio_id) as unknown as NegocioRow | undefined;

        if (normalizedStatus === 'SETTLED') {
          const amountPen = (Number(order.monto_centavos || 0) / 100).toFixed(2);
          logWhatsAppNotification(
            db,
            order.cliente_telefono,
            'pago_tapp_aprobado',
            order.codigo,
            `¡Pago TAPP (BCRP) aprobado por S/ ${amountPen}! Operación ${effectiveTxId} confirmada en ${negocio?.nombre || 'La Chuspa'}.`
          );

          if (negocio?.telefono) {
            void dispatchWhatsAppText(
              db,
              negocio.telefono,
              'pago_tapp_negocio',
              `La Chuspa · Pago TAPP confirmado por S/ ${amountPen} para orden ${order.codigo} (Ref: ${effectiveTxId}).`
            );
          }

          void dispatchOrderPaidFcmPush(db, order, {
            negocioNombre: negocio?.nombre,
            paymentGateway: 'TAPP_BCRP',
            paymentRef: effectiveTxId,
            statusLabel: 'PAGADO',
          });
        }
      }

      void syncTappOrderAndWebhookToRtdb({
        businessKey: negocio?.codigo || `NEG-${txRow?.negocio_id || 'CUSCO'}`,
        orderCode: order?.codigo || orderCodeLookup || effectiveTxId,
        orderPayload: {
          orderId: order?.codigo || orderCodeLookup,
          businessId: negocio?.codigo || String(txRow?.negocio_id || ''),
          negocio_nombre: negocio?.nombre || '',
          amount: Number(((order?.monto_centavos ?? txRow?.amount_centavos ?? 0) / 100).toFixed(2)),
          currency: 'PEN',
          payment_gateway: 'TAPP_BCRP',
          payment_status: normalizedStatus === 'SETTLED' ? 'APPROVED' : normalizedStatus,
          pago_estado: nextPagoEstado,
          transaction_id: effectiveTxId,
          paid_at: effectivePaidAt,
          updated_at: new Date().toISOString(),
        },
        txId: effectiveTxId,
        webhookPayload: {
          event: `TAPP_WEBHOOK_${normalizedStatus}`,
          transaction_id: effectiveTxId,
          order_reference: order?.codigo || orderCodeLookup,
          status: normalizedStatus,
          pago_estado: nextPagoEstado,
          paid_at: effectivePaidAt,
          timestamp: new Date().toISOString(),
        },
      });

      res.status(200).json({
        received: true,
        transaction_id: effectiveTxId,
        order_reference: order?.codigo || orderCodeLookup,
        status: normalizedStatus,
        pago_estado: nextPagoEstado,
        paid_at: effectivePaidAt,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/public/tapp/status/:orderRef', publicLimiter, (req, res, next) => {
    try {
      const ref = String(req.params.orderRef || '').trim().toUpperCase();
      if (!ref) {
        throw new HttpError(400, 'Código de orden requerido.');
      }

      const order = db
        .prepare(
          'SELECT id, codigo, negocio_id, monto_centavos, metodo_pago, pago_gateway, pago_referencia, pago_estado, updated_at FROM pedidos_ordenes WHERE codigo = ?'
        )
        .get(ref) as Record<string, any> | undefined;

      const tx = db
        .prepare(
          `SELECT transaction_id, order_reference, merchant_tapp_id, payer_tapp_id,
                  amount_centavos, metodo_tapp, proveedor, status, expires_at, paid_at, created_at
           FROM tapp_transacciones
           WHERE order_reference = ? OR transaction_id = ?
           ORDER BY id DESC LIMIT 1`
        )
        .get(ref, ref) as Record<string, any> | undefined;

      if (!order && !tx) {
        throw new HttpError(404, 'Orden o transacción TAPP no encontrada.');
      }

      res.json({
        order_reference: order?.codigo || tx?.order_reference || ref,
        pago_gateway: order?.pago_gateway || 'TAPP_BCRP',
        pago_estado:
          order?.pago_estado ||
          (tx?.status === 'SETTLED'
            ? 'PAGADO'
            : tx?.status === 'EXPIRED'
              ? 'EXPIRADO'
              : tx?.status === 'REJECTED'
                ? 'RECHAZADO'
                : 'PENDIENTE_AUTORIZACION'),
        pago_referencia: order?.pago_referencia || tx?.transaction_id || null,
        amount_centavos: order?.monto_centavos ?? tx?.amount_centavos ?? 0,
        transaction: tx || null,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/pac-config', requireAdminAuth, (_req, res) => {
    res.json({ config: sanitizePacConfigForAdmin(db) });
  });

  app.put('/api/admin/pac-config', requireAdminAuth, (req, res, next) => {
    try {
      const current = getPlatformPacConfig(db);
      const {
        proveedor,
        tapp_alias_plataforma,
        api_base_url,
        api_key,
        webhook_secret,
        baas_activo,
        clear_api_key,
        clear_webhook_secret,
      } = req.body || {};

      const nextProveedor: TappProveedorAcceso =
        proveedor === 'niubiz_tapp' || proveedor === 'kasnet' || proveedor === 'gmoney'
          ? proveedor
          : current.proveedor;

      const nextAlias =
        typeof tapp_alias_plataforma === 'string' && tapp_alias_plataforma.trim()
          ? tapp_alias_plataforma.trim().slice(0, 80)
          : current.tapp_alias_plataforma;

      let nextBaseUrl = current.api_base_url;
      if (api_base_url !== undefined) {
        const cleanUrl = String(api_base_url || '').trim();
        if (!cleanUrl) {
          nextBaseUrl = '';
        } else {
          if (!isSafeExternalPacUrl(cleanUrl)) {
            throw new HttpError(
              400,
              'La URL del PAC debe usar HTTPS público válido y no apuntar a redes internas o locales.'
            );
          }
          nextBaseUrl = cleanUrl.slice(0, 260);
        }
      }

      const nextApiKey = clear_api_key
        ? ''
        : typeof api_key === 'string' && api_key.trim()
          ? api_key.trim().slice(0, 260)
          : current.api_key;

      const nextWebhookSecret = clear_webhook_secret
        ? ''
        : typeof webhook_secret === 'string' && webhook_secret.trim()
          ? webhook_secret.trim().slice(0, 260)
          : current.webhook_secret;

      const nextBaas =
        typeof baas_activo === 'boolean' ? (baas_activo ? 1 : 0) : current.baas_activo ? 1 : 0;

      db.prepare(`
        INSERT INTO pac_config (
          id, proveedor, tapp_alias_plataforma, api_base_url, api_key, webhook_secret, baas_activo, updated_at
        )
        VALUES (1, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(id) DO UPDATE SET
          proveedor = excluded.proveedor,
          tapp_alias_plataforma = excluded.tapp_alias_plataforma,
          api_base_url = excluded.api_base_url,
          api_key = excluded.api_key,
          webhook_secret = excluded.webhook_secret,
          baas_activo = excluded.baas_activo,
          updated_at = datetime('now')
      `).run(
        nextProveedor,
        nextAlias,
        nextBaseUrl,
        nextApiKey,
        nextWebhookSecret,
        nextBaas
      );

      res.json({
        ok: true,
        config: sanitizePacConfigForAdmin(db),
      });
    } catch (err) {
      next(err);
    }
  });
}
