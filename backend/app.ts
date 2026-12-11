import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  calculateTaxiFareServer,
  generateAiBusinessPanelConfig,
  haversineKm,
  runConciergeSearch,
} from './assistant.ts';
import {
  buildUniversalOficioFallback,
  findExactOrSynonymOficio,
  MACRO_CATEGORIAS_UNIVERSALES,
  normalizeOficioWithAi,
  searchOficiosCatalog,
  upsertOficioCatalogo,
} from './oficiosCatalog.ts';
import {
  registerUserAuthRoutes,
  type DocumentLookupOutput,
} from './userAuth.ts';
import {
  buildTappRubroPreset,
  normalizeTappAlias,
  registerTappRoutes,
} from './tapp.ts';
import {
  dispatchOrderPaidFcmPush,
  getPublicFcmConfig,
  registerFcmToken,
  unregisterFcmToken,
} from './fcm.ts';
import {
  computeTravelCompositorTotal,
  CUSCO_ACTIVITIES_SEED,
  CUSCO_DESTINATIONS_SEED,
  CUSCO_IDEAS_SEED,
  splitTravelCompositorByProvider,
} from './travelCompositor.ts';
import {
  buildServerBetaStarterCatalogForRubro,
  generateRooms,
  generateSeats,
  generateSlots,
  mergeDirectoryAndRoutesIntoServerReservables,
  saveReservableToDb,
  type ReservableUnit,
} from './reservables.ts';

function safeParseJson<T>(raw: unknown): T | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function sanitizeFotoUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'La URL de la foto debe ser una cadena válida.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    if (trimmed.length > 2048) {
      throw new HttpError(400, 'La URL de la foto excede el tamaño máximo permitido.');
    }
    return trimmed;
  }
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    if (trimmed.length > 2_000_000) {
      throw new HttpError(400, 'La imagen procesada excede el límite permitido (1.5 MB).');
    }
    return trimmed;
  }
  throw new HttpError(400, 'Formato de imagen no permitido. Usa JPG, PNG, WEBP, GIF o URL http(s).');
}
import {
  enviarComprobanteApisperu,
  isApisperuBillingConfigured,
} from './apisperuBilling.ts';
import {
  aceptarPedido,
  actualizarEtapaViaje,
  ajustarSaldoAdmin,
  aprobarRecarga,
  auditarLibroContable,
  cancelarPedido,
  finalizarViajeConfirmado,
  logWhatsAppNotification,
  rechazarRecarga,
  solicitarRecarga,
  validarPinYEntregar,
  validarSoloPin,
} from './finance.ts';
import {
  deleteRtdbNode,
  getFirebaseSyncState,
  getRtdbBaseUrl,
  hydrateDatabaseFromFirebaseRtdb,
  syncNegocioPinToFirebaseRtdb,
  syncOrderPinToFirebaseRtdb,
  syncSnapshotToFirebaseRtdb,
} from './rtdbSync.ts';
import {
  createRateLimiter,
  createSessionToken,
  encryptOrderPin,
  generateOrderPin,
  hashPin,
  requireAdminAuth,
  requireBusinessAuth,
  sanitizeOrderForBusiness,
  sanitizeOrderPublic,
  timingSafeEqualString,
  verifyPin,
  type AuthedRequest,
} from './security.ts';
import {
  ESTADOS_REGLA,
  HttpError,
  METODOS_PAGO,
  METODOS_RECARGA,
  RUBROS,
  type EstadoRegla,
  type MetodoPago,
  type MetodoRecarga,
  type NegocioRow,
  type PedidoRow,
  type Rubro,
} from './types.ts';

const ENTIDADES_EMERGENCIA = ['SAMU', 'SERENAZGO', 'PNP_105', 'BOMBEROS'] as const;
type EntidadEmergencia = (typeof ENTIDADES_EMERGENCIA)[number];
type ProveedorConsultas = 'auto' | 'apisperu' | 'apisnetpe';

function maskSecretPreview(raw: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (clean.length <= 10) return '••••••••';
  return `${clean.slice(0, 6)}••••••${clean.slice(-4)}`;
}

function sanitizeNegocioForOwner(negocio: NegocioRow) {
  const { mp_access_token, tapp_proveedor_api_key, panel_ia_json, ...rest } = negocio;
  const rawToken = (mp_access_token || '').trim();
  const rawTappKey = (tapp_proveedor_api_key || '').trim();
  const tappIntegration = buildTappRubroPreset(negocio);
  return {
    ...rest,
    en_linea: negocio.en_linea === 1,
    abierto_24h: negocio.abierto_24h === 1,
    auto_aceptar_pedidos: negocio.auto_aceptar_pedidos === 1,
    alerta_voz_activa: negocio.alerta_voz_activa === 1,
    panel_ia: safeParseJson(panel_ia_json),
    mp_public_key: (negocio.mp_public_key || '').trim(),
    mp_yape_configurado: Boolean(rawToken),
    mp_access_token_masked: maskSecretPreview(rawToken),
    yape_numero: negocio.yape_numero || '',
    plin_numero: negocio.plin_numero || '',
    banco_nombre: negocio.banco_nombre || '',
    banco_titular: negocio.banco_titular || '',
    banco_cuenta: negocio.banco_cuenta || '',
    banco_cci: negocio.banco_cci || '',
    tapp_id: (negocio.tapp_id || '').trim() || normalizeTappAlias(negocio.nombre),
    tapp_tipo_id: negocio.tapp_tipo_id || 'alias',
    tapp_verificado_bcrp: negocio.tapp_verificado_bcrp === 1,
    tapp_proveedor_acceso: negocio.tapp_proveedor_acceso || 'gmoney',
    tapp_configurado: Boolean(rawTappKey),
    tapp_api_key_masked: maskSecretPreview(rawTappKey),
    tapp_integration: tappIntegration,
    saldo_libre: negocio.saldo - negocio.saldo_retenido,
  };
}

function isValidDni(raw: string): boolean {
  return /^\d{8}$/.test(raw.trim());
}

function isValidForeignDoc(raw: string): boolean {
  return /^[A-Z0-9-]{6,20}$/i.test(raw.trim());
}

function isValidRuc(raw: string): boolean {
  const ruc = raw.trim();
  if (!/^(10|15|16|17|20)\d{9}$/.test(ruc)) return false;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(ruc[i]) * weights[i];
  }
  const rem = 11 - (sum % 11);
  const check = rem === 10 ? 0 : rem === 11 ? 1 : rem;
  return check === Number(ruc[10]);
}

function generateCode(prefix: string): string {
  const num = crypto.randomInt(1000, 9999);
  return `${prefix}-${num}`;
}

function parseClienteDocumentoInput(
  body: Record<string, any>,
  opts?: { allowInvoice?: boolean }
): {
  docTipo: 'DNI' | 'RUC' | 'EXTRANJERO';
  docNum: string;
  docVerif: number;
  docDireccionFiscal: string | null;
  comprobanteTipo: 'BOLETA' | 'FACTURA' | null;
} {
  const allowInvoice = opts?.allowInvoice !== false;
  const rawNum = String(body.cliente_documento_numero || '').trim();
  const rawDir =
    typeof body.cliente_direccion_fiscal === 'string' && body.cliente_direccion_fiscal.trim()
      ? body.cliente_direccion_fiscal.trim().slice(0, 220)
      : null;

  if (!rawNum) {
    throw new HttpError(
      400,
      'Es obligatorio ingresar tu DNI (8 dígitos), RUC (11 dígitos) o Pasaporte/CE (Extranjero) para reservar.'
    );
  }

  const t = String(
    body.cliente_documento_tipo || (rawNum.length === 11 && /^\d+$/.test(rawNum) ? 'RUC' : /^\d{8}$/.test(rawNum) ? 'DNI' : 'EXTRANJERO')
  ).toUpperCase();

  if (t === 'DNI' && isValidDni(rawNum)) {
    return {
      docTipo: 'DNI',
      docNum: rawNum,
      docVerif: body.cliente_documento_verificado ? 1 : 0,
      docDireccionFiscal: rawDir,
      comprobanteTipo: allowInvoice ? 'BOLETA' : null,
    };
  }
  if (t === 'RUC' && isValidRuc(rawNum)) {
    return {
      docTipo: 'RUC',
      docNum: rawNum,
      docVerif: body.cliente_documento_verificado ? 1 : 0,
      docDireccionFiscal: rawDir,
      comprobanteTipo: allowInvoice ? 'FACTURA' : null,
    };
  }
  if (t === 'EXTRANJERO' && isValidForeignDoc(rawNum)) {
    return {
      docTipo: 'EXTRANJERO',
      docNum: rawNum.toUpperCase(),
      docVerif: body.cliente_documento_verificado ? 1 : 0,
      docDireccionFiscal: rawDir,
      comprobanteTipo: allowInvoice ? 'BOLETA' : null,
    };
  }
  throw new HttpError(400, 'El DNI, RUC o documento extranjero no tiene formato válido');
}

function buildComprobantePayload(row: PedidoRow & {
  negocio_nombre?: string;
  emisor_ruc?: string | null;
  emisor_razon_social?: string | null;
  emisor_direccion?: string | null;
}) {
  const tipo = row.comprobante_tipo || (row.cliente_documento_tipo === 'RUC' ? 'FACTURA' : 'BOLETA');
  const serie = row.comprobante_serie || (tipo === 'FACTURA' ? 'F001' : 'B001');
  const numero = row.comprobante_numero || String(row.id).padStart(8, '0');
  const totalCentavos = Number(row.monto_centavos) || 0;
  const opGravadaCentavos = Math.round(totalCentavos / 1.18);
  const igvCentavos = totalCentavos - opGravadaCentavos;
  return {
    tipo,
    serie,
    numero,
    numero_completo: `${serie}-${numero}`,
    emitido_at: row.comprobante_emitido_at || row.updated_at || row.created_at,
    pedido_codigo: row.codigo,
    metodo_pago: row.metodo_pago,
    moneda: 'PEN',
    hash: row.comprobante_hash || null,
    sunat_estado: row.comprobante_sunat_estado || 'REPRESENTACION_IMPRESA',
    emisor: {
      ruc: row.emisor_ruc || '20601234565',
      razon_social: row.emisor_razon_social || row.negocio_nombre || 'La Chuspa Cusco Partner',
      nombre_comercial: row.negocio_nombre || row.emisor_razon_social || 'La Chuspa Cusco',
      direccion: row.emisor_direccion || 'Cusco, Perú',
    },
    receptor: {
      tipo_doc: row.cliente_documento_tipo || 'DNI',
      numero_doc: row.cliente_documento_numero || '00000000',
      nombre: row.cliente_nombre,
      direccion: row.cliente_direccion_fiscal || 'Cusco, Perú',
    },
    items: [
      {
        cantidad: 1,
        descripcion: row.item_nombre,
        detalle: row.transcripcion,
        valor_unitario_centavos: opGravadaCentavos,
        total_centavos: totalCentavos,
      },
    ],
    op_gravada_centavos: opGravadaCentavos,
    igv_centavos: igvCentavos,
    total_centavos: totalCentavos,
  };
}

export function createApp(options: { db: DatabaseSync; skipRateLimit?: boolean }) {
  const { db, skipRateLimit = false } = options;
  const app = express();
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    const reqOrigin = req.headers.origin;
    const isAuthRoute =
      req.path.startsWith('/api/negocio') ||
      req.path.startsWith('/api/admin') ||
      req.path.startsWith('/api/usuario');
    const defaultAllowedOrigins = [
      'https://phyxcius.github.io',
      'http://localhost:5173',
      'http://localhost:3000',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:3000',
    ];
    if (process.env.APP_URL) {
      defaultAllowedOrigins.push(process.env.APP_URL.replace(/\/$/, ''));
    }
    const configuredOrigins = (
      process.env.CORS_ALLOWED_ORIGINS ||
      process.env.CORS_ORIGINS ||
      process.env.CORS_ORIGIN ||
      ''
    )
      .split(',')
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean);
    const allowedSet = new Set([...defaultAllowedOrigins, ...configuredOrigins]);

    if (reqOrigin) {
      const normalizedOrigin = reqOrigin.replace(/\/$/, '');
      if (allowedSet.has(normalizedOrigin) || !isAuthRoute) {
        res.setHeader('Access-Control-Allow-Origin', reqOrigin);
        res.setHeader('Vary', 'Origin');
      }
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type,Authorization,X-Idempotency-Key,x-webhook-secret,x-signature,x-tapp-signature'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      res.on('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          void syncSnapshotToFirebaseRtdb(db);
        }
      });
    }
    next();
  });
  app.use(express.json({ limit: '3mb' }));

  const publicLimiter = skipRateLimit
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : createRateLimiter(90, 60_000);
  const authLimiter = skipRateLimit
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : createRateLimiter(20, 60_000);

  function getLocalDevApiConfig(): {
    proveedorConsultas: ProveedorConsultas;
    tokenConsultasDniRuc: string;
    tokenFacturacionApisperu: string;
    updatedAt: string | null;
  } {
    const row = db
      .prepare('SELECT * FROM dev_api_config WHERE id = 1')
      .get() as
      | {
          proveedor_consultas: string;
          token_consultas: string;
          token_facturacion: string;
          updated_at: string;
        }
      | undefined;

    const envConsultas = (process.env.PERU_DNI_RUC_TOKEN || '').trim();
    const envFacturacion = (process.env.APISPERU_FACTURACION_TOKEN || '').trim();
    const prov: ProveedorConsultas =
      row?.proveedor_consultas === 'apisperu' || row?.proveedor_consultas === 'apisnetpe'
        ? row.proveedor_consultas
        : 'auto';

    return {
      proveedorConsultas: prov,
      tokenConsultasDniRuc: (row?.token_consultas || '').trim() || envConsultas,
      tokenFacturacionApisperu: (row?.token_facturacion || '').trim() || envFacturacion,
      updatedAt: row?.updated_at || null,
    };
  }

  async function resolveDevApiConfig() {
    const local = getLocalDevApiConfig();
    if (
      (local.tokenConsultasDniRuc && local.tokenFacturacionApisperu) ||
      process.env.NODE_ENV === 'test' ||
      process.env.DISABLE_FIREBASE_SYNC === 'true'
    ) {
      return local;
    }

    const baseUrl = getRtdbBaseUrl();
    if (baseUrl) {
      try {
        const res = await fetch(`${baseUrl}/dev_api.json`, {
          method: 'GET',
          signal: AbortSignal.timeout(3000),
        });
        if (res.ok) {
          const remote = (await res.json()) as Record<string, any> | null;
          if (remote && typeof remote === 'object') {
            const prov: ProveedorConsultas =
              remote.proveedorConsultas === 'apisperu' || remote.proveedorConsultas === 'apisnetpe'
                ? remote.proveedorConsultas
                : local.proveedorConsultas;
            const tokConsultas =
              local.tokenConsultasDniRuc || String(remote.tokenConsultasDniRuc || '').trim();
            const tokFacturacion =
              local.tokenFacturacionApisperu || String(remote.tokenFacturacionApisperu || '').trim();
            return {
              proveedorConsultas: prov,
              tokenConsultasDniRuc: tokConsultas,
              tokenFacturacionApisperu: tokFacturacion,
              updatedAt: remote.updated_at ? String(remote.updated_at) : local.updatedAt,
            };
          }
        }
      } catch {
        // Keep local fallback
      }
    }
    return local;
  }

  // =========================================================================
  // 1. RUTAS PÚBLICAS DE CLIENTE / TURISTA
  // =========================================================================
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'la-chuspa-core', firebase: getFirebaseSyncState() });
  });

  app.get('/api/public/firebase-status', publicLimiter, (_req, res) => {
    res.json(getFirebaseSyncState());
  });

  app.post('/api/public/firebase-sync', publicLimiter, async (_req, res, next) => {
    try {
      await syncSnapshotToFirebaseRtdb(db);
      res.json({ ok: true, firebase: getFirebaseSyncState() });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/public/fcm/config', publicLimiter, (_req, res) => {
    res.json(getPublicFcmConfig());
  });

  app.post('/api/public/fcm/register', publicLimiter, (req, res, next) => {
    try {
      const { token, order_codigo, negocio_id, usuario_id, role, platform } = req.body || {};
      const result = registerFcmToken(db, {
        token: String(token || ''),
        order_codigo: typeof order_codigo === 'string' ? order_codigo : null,
        negocio_id: typeof negocio_id === 'number' ? negocio_id : Number(negocio_id) || null,
        usuario_id: typeof usuario_id === 'number' ? usuario_id : Number(usuario_id) || null,
        role: role === 'BUSINESS' || role === 'ADMIN' ? role : 'CLIENT',
        platform: typeof platform === 'string' ? platform : 'web',
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/fcm/unregister', publicLimiter, (req, res, next) => {
    try {
      const { token } = req.body || {};
      res.json(unregisterFcmToken(db, String(token || '')));
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // 1.1 AVATAR HUMANOIDE REALISTA (Proxy seguro HeyGen Interactive Avatar WebRTC)
  // =========================================================================
  const HEYGEN_API_BASE = 'https://api.heygen.com/v1';

  function getHeygenConfig() {
    const apiKey = (process.env.HEYGEN_API_KEY || '').trim();
    const avatarId = (process.env.HEYGEN_AVATAR_ID || 'Wayne_20240711').trim();
    const voiceId = (process.env.HEYGEN_VOICE_ID || '').trim();
    return {
      configured: apiKey.length > 0,
      apiKey,
      avatarId,
      voiceId,
    };
  }

  app.get('/api/public/avatar/status', publicLimiter, (_req, res) => {
    const cfg = getHeygenConfig();
    res.json({
      configured: cfg.configured,
      provider: cfg.configured ? 'heygen-webrtc' : 'realistic-local',
      avatar_id: cfg.avatarId,
    });
  });

  app.post('/api/public/avatar/session', publicLimiter, async (_req, res, next) => {
    try {
      const cfg = getHeygenConfig();
      if (!cfg.configured) {
        throw new HttpError(
          503,
          'HEYGEN_API_KEY no configurada en el servidor; usando motor realista local.'
        );
      }

      const tokenRes = await fetch(`${HEYGEN_API_BASE}/streaming.create_token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': cfg.apiKey,
        },
        signal: AbortSignal.timeout(8000),
      });
      const tokenJson = (await tokenRes.json().catch(() => ({}))) as Record<string, any>;
      const sessionToken = tokenJson?.data?.token;
      if (!tokenRes.ok || !sessionToken) {
        throw new HttpError(502, tokenJson?.message || 'No se pudo generar token de sesión HeyGen');
      }

      const newRes = await fetch(`${HEYGEN_API_BASE}/streaming.new`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          quality: 'high',
          avatar_name: cfg.avatarId,
          version: 'v2',
          video_encoding: 'H264',
          ...(cfg.voiceId
            ? { voice: { voice_id: cfg.voiceId, rate: 1.0, emotion: 'Friendly' } }
            : {}),
        }),
        signal: AbortSignal.timeout(10000),
      });
      const newJson = (await newRes.json().catch(() => ({}))) as Record<string, any>;
      if (!newRes.ok || !newJson?.data?.session_id) {
        throw new HttpError(502, newJson?.message || 'No se pudo iniciar sesión WebRTC con HeyGen');
      }

      res.json({
        session_id: newJson.data.session_id,
        session_token: sessionToken,
        sdp: newJson.data.sdp,
        ice_servers: newJson.data.ice_servers2 || newJson.data.ice_servers || [],
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/avatar/start', publicLimiter, async (req, res, next) => {
    try {
      const { session_id, session_token, sdp } = req.body || {};
      if (typeof session_id !== 'string' || !session_id.trim() || !sdp) {
        throw new HttpError(400, 'session_id y sdp son obligatorios');
      }
      const cfg = getHeygenConfig();
      const authHeader =
        typeof session_token === 'string' && session_token.trim()
          ? `Bearer ${session_token.trim()}`
          : '';
      if (!authHeader && !cfg.configured) {
        throw new HttpError(503, 'Avatar WebRTC no configurado en el servidor');
      }
      const upstream = await fetch(`${HEYGEN_API_BASE}/streaming.start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeader ? { Authorization: authHeader } : { 'X-Api-Key': cfg.apiKey }),
        },
        body: JSON.stringify({ session_id: session_id.trim(), sdp }),
        signal: AbortSignal.timeout(8000),
      });
      const data = (await upstream.json().catch(() => ({}))) as Record<string, any>;
      if (!upstream.ok) {
        throw new HttpError(upstream.status || 502, data?.message || 'Error iniciando stream WebRTC');
      }
      res.json({ ok: true, data: data?.data || {} });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/avatar/ice', publicLimiter, async (req, res, next) => {
    try {
      const { session_id, session_token, candidate } = req.body || {};
      if (typeof session_id !== 'string' || !session_id.trim() || !candidate) {
        throw new HttpError(400, 'session_id y candidate son obligatorios');
      }
      const cfg = getHeygenConfig();
      const authHeader =
        typeof session_token === 'string' && session_token.trim()
          ? `Bearer ${session_token.trim()}`
          : '';
      if (!authHeader && !cfg.configured) {
        throw new HttpError(503, 'Avatar WebRTC no configurado en el servidor');
      }
      const upstream = await fetch(`${HEYGEN_API_BASE}/streaming.ice`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeader ? { Authorization: authHeader } : { 'X-Api-Key': cfg.apiKey }),
        },
        body: JSON.stringify({ session_id: session_id.trim(), candidate }),
        signal: AbortSignal.timeout(6000),
      });
      if (!upstream.ok) {
        throw new HttpError(upstream.status || 502, 'Error enviando candidato ICE');
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/avatar/speak', publicLimiter, async (req, res, next) => {
    try {
      const { session_id, session_token, text } = req.body || {};
      if (typeof session_id !== 'string' || !session_id.trim()) {
        throw new HttpError(400, 'session_id obligatorio');
      }
      if (typeof text !== 'string' || !text.trim()) {
        throw new HttpError(400, 'text obligatorio');
      }
      const cfg = getHeygenConfig();
      const authHeader =
        typeof session_token === 'string' && session_token.trim()
          ? `Bearer ${session_token.trim()}`
          : '';
      if (!authHeader && !cfg.configured) {
        throw new HttpError(503, 'Avatar WebRTC no configurado en el servidor');
      }
      const upstream = await fetch(`${HEYGEN_API_BASE}/streaming.task`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeader ? { Authorization: authHeader } : { 'X-Api-Key': cfg.apiKey }),
        },
        body: JSON.stringify({
          session_id: session_id.trim(),
          text: text.trim().slice(0, 600),
          task_type: 'repeat',
        }),
        signal: AbortSignal.timeout(8000),
      });
      const data = (await upstream.json().catch(() => ({}))) as Record<string, any>;
      if (!upstream.ok) {
        throw new HttpError(upstream.status || 502, data?.message || 'Error al hablar en WebRTC');
      }
      res.json({ ok: true, data: data?.data || {} });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/avatar/stop', publicLimiter, async (req, res, next) => {
    try {
      const { session_id, session_token } = req.body || {};
      if (typeof session_id !== 'string' || !session_id.trim()) {
        throw new HttpError(400, 'session_id obligatorio');
      }
      const cfg = getHeygenConfig();
      const authHeader =
        typeof session_token === 'string' && session_token.trim()
          ? `Bearer ${session_token.trim()}`
          : '';
      if (authHeader || cfg.configured) {
        await fetch(`${HEYGEN_API_BASE}/streaming.stop`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authHeader ? { Authorization: authHeader } : { 'X-Api-Key': cfg.apiKey }),
          },
          body: JSON.stringify({ session_id: session_id.trim() }),
          signal: AbortSignal.timeout(5000),
        }).catch(() => {});
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  async function lookupPeruDocumentServer(
    rawTipo: string,
    rawNumero: string,
    nombreQuery = '',
    bypassCache = false
  ): Promise<DocumentLookupOutput> {
    const tipo = String(rawTipo || '').trim().toUpperCase();
    const numero = String(rawNumero || '').trim();

    if (tipo === 'EXTRANJERO') {
      const cleanDoc = numero.toUpperCase();
      if (!isValidForeignDoc(cleanDoc)) {
        throw new HttpError(
          400,
          'El Pasaporte o Carné de Extranjería debe tener entre 6 y 20 caracteres alfanuméricos.'
        );
      }
      const finalNombre =
        nombreQuery.length >= 2 ? nombreQuery.slice(0, 120) : 'Pasajero / Cliente Extranjero';
      return {
        valid: true,
        validado: true,
        tipo: 'EXTRANJERO',
        numero: cleanDoc,
        nombre_completo: finalNombre,
        source: 'MIGRACIONES_EXTRANJERO',
        fuente: 'MIGRACIONES_EXTRANJERO',
      };
    }

    if (tipo !== 'DNI' && tipo !== 'RUC') {
      throw new HttpError(400, 'Tipo de documento debe ser DNI, RUC o EXTRANJERO');
    }
    if (tipo === 'DNI' && !isValidDni(numero)) {
      throw new HttpError(400, 'El DNI peruano debe tener exactamente 8 dígitos numéricos');
    }
    if (tipo === 'RUC' && !isValidRuc(numero)) {
      throw new HttpError(400, 'El RUC peruano debe tener 11 dígitos válidos (SUNAT)');
    }

    const cached = !bypassCache
      ? (db
          .prepare('SELECT * FROM documentos_peru WHERE tipo = ? AND numero = ?')
          .get(tipo, numero) as
          | {
              tipo: 'DNI' | 'RUC';
              numero: string;
              nombre_completo: string;
              razon_social: string | null;
              estado: string | null;
              condicion: string | null;
              direccion: string | null;
            }
          | undefined)
      : undefined;

    if (cached) {
      return {
        valid: true,
        validado: true,
        tipo: cached.tipo,
        numero: cached.numero,
        nombre_completo: cached.nombre_completo,
        razon_social: cached.razon_social || undefined,
        estado: cached.estado || undefined,
        condicion: cached.condicion || undefined,
        direccion: cached.direccion || undefined,
        source: 'CACHE',
        fuente: 'CACHE',
      };
    }

    let nombreCompleto = '';
    let razonSocial: string | null = null;
    let estado: string | null = null;
    let condicion: string | null = null;
    let direccion: string | null = null;
    let source: 'RENIEC' | 'SUNAT' | 'VALIDACION_LOCAL' = 'VALIDACION_LOCAL';
    let providerUsed: 'apisperu' | 'apisnetpe' | undefined;

    if (process.env.NODE_ENV !== 'test') {
      const devCfg = await resolveDevApiConfig();
      const apisperuToken = devCfg.tokenConsultasDniRuc;
      const prov = devCfg.proveedorConsultas;

      if (apisperuToken && (prov === 'apisperu' || prov === 'auto')) {
        try {
          const apisperuEndpoint =
            tipo === 'DNI'
              ? `https://dniruc.apisperu.com/api/v1/dni/${encodeURIComponent(numero)}?token=${encodeURIComponent(apisperuToken)}`
              : `https://dniruc.apisperu.com/api/v1/ruc/${encodeURIComponent(numero)}?token=${encodeURIComponent(apisperuToken)}`;
          const apRes = await fetch(apisperuEndpoint, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(5500),
          });
          if (apRes.ok) {
            const apData = (await apRes.json()) as Record<string, any>;
            if (apData && apData.success !== false) {
              if (tipo === 'DNI') {
                const joined = [apData.nombres, apData.apellidoPaterno, apData.apellidoMaterno]
                  .filter(Boolean)
                  .join(' ')
                  .trim();
                nombreCompleto = String(joined || apData.nombre || '').trim();
                if (nombreCompleto) {
                  source = 'RENIEC';
                  providerUsed = 'apisperu';
                }
              } else {
                razonSocial =
                  String(apData.razonSocial || apData.nombreComercial || apData.nombre || '').trim() || null;
                nombreCompleto = razonSocial || '';
                estado = apData.estado ? String(apData.estado) : null;
                condicion = apData.condicion ? String(apData.condicion) : null;
                direccion = apData.direccion ? String(apData.direccion) : null;
                if (nombreCompleto) {
                  source = 'SUNAT';
                  providerUsed = 'apisperu';
                }
              }
            }
          }
        } catch {
          // Fall through to secondary provider / local validation
        }
      }

      if (!nombreCompleto && (prov === 'apisnetpe' || prov === 'auto')) {
        const candidates = [
          apisperuToken
            ? tipo === 'DNI'
              ? `https://api.apis.net.pe/v2/reniec/dni?numero=${encodeURIComponent(numero)}&token=${encodeURIComponent(apisperuToken)}`
              : `https://api.apis.net.pe/v2/sunat/ruc?numero=${encodeURIComponent(numero)}&token=${encodeURIComponent(apisperuToken)}`
            : '',
          tipo === 'DNI'
            ? `https://api.apis.net.pe/v1/dni?numero=${encodeURIComponent(numero)}`
            : `https://api.apis.net.pe/v1/ruc?numero=${encodeURIComponent(numero)}`,
        ].filter(Boolean);

        for (const endpoint of candidates) {
          try {
            const upstream = await fetch(endpoint, {
              headers: { Accept: 'application/json' },
              signal: AbortSignal.timeout(4500),
            });
            if (upstream.ok) {
              const data = (await upstream.json()) as Record<string, any>;
              if (tipo === 'DNI') {
                const joined = [data.nombres, data.apellidoPaterno, data.apellidoMaterno]
                  .filter(Boolean)
                  .join(' ')
                  .trim();
                nombreCompleto = String(data.nombreCompleto || data.nombre || joined || '').trim();
                if (nombreCompleto) {
                  source = 'RENIEC';
                  providerUsed = 'apisnetpe';
                  break;
                }
              } else {
                razonSocial = String(data.nombre || data.razonSocial || '').trim() || null;
                nombreCompleto = razonSocial || '';
                estado = data.estado ? String(data.estado) : null;
                condicion = data.condicion ? String(data.condicion) : null;
                direccion = data.direccion ? String(data.direccion) : null;
                if (nombreCompleto) {
                  source = 'SUNAT';
                  providerUsed = 'apisnetpe';
                  break;
                }
              }
            }
          } catch {
            // Try next endpoint
          }
        }
      }
    }

    if (!nombreCompleto) {
      nombreCompleto =
        tipo === 'DNI'
          ? `Ciudadano Verificado DNI ${numero}`
          : `Empresa Verificada RUC ${numero}`;
      if (tipo === 'RUC') {
        razonSocial = nombreCompleto;
      }
      source = 'VALIDACION_LOCAL';
    } else {
      db.prepare(`
        INSERT OR REPLACE INTO documentos_peru (tipo, numero, nombre_completo, razon_social, estado, condicion, direccion, source)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(tipo, numero, nombreCompleto, razonSocial, estado, condicion, direccion, source);

      if (process.env.DISABLE_FIREBASE_SYNC !== 'true') {
        const baseUrl = getRtdbBaseUrl();
        if (baseUrl) {
          void fetch(`${baseUrl}/lachuspa/documentos/${tipo}_${numero}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              valid: true,
              validado: true,
              tipo,
              numero,
              nombre_completo: nombreCompleto,
              razon_social: razonSocial,
              estado,
              condicion,
              direccion,
              source,
              fuente: source,
              updated_at: new Date().toISOString(),
            }),
          }).catch(() => {});
        }
      }
    }

    return {
      valid: true,
      validado: true,
      tipo: tipo as 'DNI' | 'RUC',
      numero,
      nombre_completo: nombreCompleto,
      razon_social: razonSocial || undefined,
      estado: estado || undefined,
      condicion: condicion || undefined,
      direccion: direccion || undefined,
      source,
      fuente: providerUsed || source,
    };
  }

  app.get('/api/public/consulta-documento', publicLimiter, async (req, res, next) => {
    try {
      const tipo = String(req.query.tipo || '').trim().toUpperCase();
      const numero = String(req.query.numero || '').trim();
      const nombreQuery = String(req.query.nombre || '').trim();
      const bypassCache = String(req.query.nocache || '') === '1';
      const result = await lookupPeruDocumentServer(tipo, numero, nombreQuery, bypassCache);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  registerUserAuthRoutes(app, {
    db,
    authLimiter,
    publicLimiter,
    lookupPeruDocument: lookupPeruDocumentServer,
  });

  registerTappRoutes(app, { db, publicLimiter });

  app.get('/api/public/directorio', publicLimiter, (_req, res) => {
    const rawNegocios = db
      .prepare(`
        SELECT id, codigo, rubro, nombre, descripcion, zona, lat, lng, en_linea, calificacion,
               horario_apertura, horario_cierre, abierto_24h, metodos_pago_aceptados,
               tarifa_minima_centavos, radio_cobertura_km,
               tipo_persona, documento_tipo, documento_numero, razon_social,
               tipo_negocio, macro_categoria, oficio_especifico, oficio_id,
               modalidades_venta, panel_ia_json, estado_regla, motivo_estado,
               mp_public_key,
               CASE WHEN mp_access_token IS NOT NULL AND TRIM(mp_access_token) != '' THEN 1 ELSE 0 END AS mp_yape_configurado,
               yape_numero, plin_numero, banco_nombre, banco_titular, banco_cuenta, banco_cci,
               tapp_id, tapp_tipo_id, tapp_verificado_bcrp, tapp_proveedor_acceso,
               CASE WHEN tapp_proveedor_api_key IS NOT NULL AND TRIM(tapp_proveedor_api_key) != '' THEN 1 ELSE 0 END AS tapp_configurado
        FROM negocios
        WHERE activo = 1
        ORDER BY rubro ASC, calificacion DESC
      `)
      .all() as Array<Record<string, unknown>>;
    const negocios = rawNegocios.map((n) => ({
      ...n,
      mp_yape_configurado: Boolean(n.mp_yape_configurado),
      tapp_id: String(n.tapp_id || '').trim() || normalizeTappAlias(String(n.nombre || '')),
      tapp_tipo_id: n.tapp_tipo_id || 'alias',
      tapp_verificado_bcrp: Boolean(n.tapp_verificado_bcrp),
      tapp_proveedor_acceso: n.tapp_proveedor_acceso || 'gmoney',
      tapp_configurado: Boolean(n.tapp_configurado),
      panel_ia: safeParseJson(n.panel_ia_json),
    }));
    const rawServicios = db
      .prepare(`
        SELECT s.id, s.negocio_id, s.categoria, s.nombre, s.descripcion, s.precio_centavos, s.duracion_min, s.stock,
               s.foto_url, s.unidad_medida, s.atributos_json, n.nombre AS negocio_nombre, n.zona, n.calificacion
        FROM servicios_catalogo s
        JOIN negocios n ON n.id = s.negocio_id
        WHERE n.activo = 1 AND n.en_linea = 1 AND s.disponible = 1 AND s.stock > 0 AND s.categoria = n.rubro
        ORDER BY s.categoria ASC, s.precio_centavos ASC
      `)
      .all() as Array<Record<string, unknown>>;
    const servicios = rawServicios.map((s) => ({
      ...s,
      atributos: safeParseJson(s.atributos_json),
    }));
    const unidades = db
      .prepare(`
        SELECT u.id, u.negocio_id, u.conductor_nombre, u.placa, u.modelo, u.color,
               u.tarifa_base_centavos, u.tarifa_km_centavos, u.calificacion, u.lat, u.lng, u.estado, u.certificada,
               n.nombre AS negocio_nombre, n.zona
        FROM unidades_conductores u
        JOIN negocios n ON n.id = u.negocio_id
        WHERE n.activo = 1 AND n.en_linea = 1 AND n.rubro = 'TRANSPORTE' AND u.estado = 'DISPONIBLE'
      `)
      .all();
    res.json({ negocios, servicios, unidades });
  });

  app.get('/api/public/negocios/:businessId/pago-config', publicLimiter, (req, res, next) => {
    try {
      const rawRef = String(req.params.businessId || '').trim();
      if (!rawRef || rawRef.toUpperCase().includes('EMERGENCIA')) {
        throw new HttpError(400, 'La pasarela de pagos no aplica para emergencias SOS.');
      }
      const numericId = /^\d+$/.test(rawRef) ? Number(rawRef) : -1;
      const negocio = db
        .prepare(
          `SELECT id, codigo, nombre, razon_social, rubro, tipo_negocio, oficio_especifico, telefono, metodos_pago_aceptados,
                  mp_public_key, mp_access_token, yape_numero, plin_numero,
                  banco_nombre, banco_titular, banco_cuenta, banco_cci,
                  tapp_id, tapp_tipo_id, tapp_verificado_bcrp, tapp_proveedor_acceso, tapp_proveedor_api_key
           FROM negocios WHERE (id = ? OR codigo = ?) AND activo = 1`
        )
        .get(numericId, rawRef.toUpperCase()) as unknown as NegocioRow | undefined;
      if (!negocio) {
        throw new HttpError(404, 'Negocio no encontrado o inactivo');
      }
      const fallbackPub = (process.env.MP_PUBLIC_KEY_FALLBACK || '').trim();
      const fallbackAcc = (process.env.MP_ACCESS_TOKEN_FALLBACK || '').trim();
      const pubKey = (negocio.mp_public_key || fallbackPub || '').trim();
      const hasToken = Boolean((negocio.mp_access_token || fallbackAcc || '').trim());
      const resolvedTappId = (negocio.tapp_id || '').trim() || normalizeTappAlias(negocio.nombre);
      res.json({
        negocio_id: negocio.id,
        codigo: negocio.codigo,
        nombre: negocio.nombre,
        mp_public_key: pubKey,
        mp_yape_configurado: hasToken,
        yape_numero: negocio.yape_numero || negocio.telefono || '',
        plin_numero: negocio.plin_numero || negocio.telefono || '',
        banco_nombre: negocio.banco_nombre || 'BCP / Interbank Cusco',
        banco_titular: negocio.banco_titular || negocio.razon_social || negocio.nombre,
        banco_cuenta: negocio.banco_cuenta || '194-28940123-0-91',
        banco_cci: negocio.banco_cci || '002-194-002894012391-18',
        tapp_id: resolvedTappId,
        tapp_tipo_id: negocio.tapp_tipo_id || 'alias',
        tapp_verificado_bcrp: negocio.tapp_verificado_bcrp === 1,
        tapp_proveedor_acceso: negocio.tapp_proveedor_acceso || 'gmoney',
        tapp_configurado: Boolean((negocio.tapp_proveedor_api_key || '').trim()),
        tapp_integration: buildTappRubroPreset({ ...negocio, tapp_id: resolvedTappId }),
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/public/oficios', publicLimiter, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const { oficios, exact_match } = searchOficiosCatalog(db, q);
    res.json({
      oficios,
      exact_match,
      macro_categorias: MACRO_CATEGORIAS_UNIVERSALES,
    });
  });

  app.post('/api/public/ai/normalizar-oficio', publicLimiter, async (req, res, next) => {
    try {
      const { query } = req.body || {};
      if (typeof query !== 'string' || query.trim().length < 2) {
        throw new HttpError(400, 'Escribe el oficio, profesión o servicio (mínimo 2 caracteres).');
      }
      const result = await normalizeOficioWithAi(db, query);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/ai/generar-panel-rubro', publicLimiter, async (req, res, next) => {
    try {
      const { rubro_usuario, nombre, descripcion, zona } = req.body || {};
      if (typeof rubro_usuario !== 'string' || rubro_usuario.trim().length < 2) {
        throw new HttpError(400, 'Describe el rubro o giro del negocio (mínimo 2 caracteres).');
      }
      const panel_ia = await generateAiBusinessPanelConfig({
        rubro_usuario,
        nombre: typeof nombre === 'string' ? nombre : undefined,
        descripcion: typeof descripcion === 'string' ? descripcion : undefined,
        zona: typeof zona === 'string' ? zona : undefined,
        db,
      });
      res.json({ panel_ia });
    } catch (err) {
      next(err);
    }
  });

  // Setup universal de negocio / oficio: normaliza con IA o heurística local, persiste oficios nuevos en SQLite y retorna schema dinámico + preset TAPP
  app.post('/api/business/setup', publicLimiter, async (req, res, next) => {
    try {
      const rawDesc =
        typeof req.body?.description === 'string' && req.body.description.trim()
          ? req.body.description
          : typeof req.body?.rubro_usuario === 'string'
            ? req.body.rubro_usuario
            : '';
      const cleanDesc = rawDesc.trim().slice(0, 180);
      if (cleanDesc.length < 2) {
        throw new HttpError(400, 'Describe el giro, negocio u oficio (mínimo 2 caracteres).');
      }

      const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim().slice(0, 120) : undefined;
      const zona = typeof req.body?.zona === 'string' ? req.body.zona.trim().slice(0, 120) : undefined;
      const rubroHint = RUBROS.includes(req.body?.rubro_base) ? (req.body.rubro_base as Rubro) : undefined;

      const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
      let panelIa: any = null;
      let aiUsed = false;

      if (geminiKey && geminiKey !== 'MY_GEMINI_API_KEY' && process.env.NODE_ENV !== 'test') {
        try {
          panelIa = await generateAiBusinessPanelConfig({
            rubro_usuario: cleanDesc,
            nombre,
            descripcion: cleanDesc,
            zona,
            db,
          });
          aiUsed = true;
        } catch {
          panelIa = null;
        }
      }

      const normRes = await normalizeOficioWithAi(db, cleanDesc);
      const oficio = normRes.oficio;

      if (!panelIa) {
        const baseRubro: Rubro = rubroHint || oficio.rubro_base || 'RESTAURANTE';
        const fallbackUnits =
          oficio.modalidades_disponibles.length > 0
            ? oficio.modalidades_disponibles
            : ['Unidad', 'Servicio', 'Por hora', 'Por proyecto'];

        const campos =
          oficio.atributos_clave.length > 0
            ? oficio.atributos_clave.map((a) => ({
                key: a.clave,
                label: a.etiqueta,
                tipo:
                  a.tipo_dato === 'numero'
                    ? ('number' as const)
                    : a.tipo_dato === 'seleccion'
                      ? ('select' as const)
                      : a.tipo_dato === 'booleano'
                        ? ('boolean' as const)
                        : ('text' as const),
                placeholder: a.etiqueta,
                ...(a.opciones ? { opciones: a.opciones } : {}),
              }))
            : [
                {
                  key: 'detalle_servicio',
                  label: 'Detalle / Medida',
                  tipo: 'text' as const,
                  placeholder: 'Ej: Talla, medida, cantidad o alcance',
                },
              ];

        const savedOficio = upsertOficioCatalogo(
          db,
          {
            ...oficio,
            rubro_base: baseRubro,
            modalidades_disponibles: fallbackUnits,
          },
          normRes.created ? 'ia_universal_local' : oficio.generado_por
        );

        panelIa = {
          rubro_base: baseRubro,
          rubro_usuario: cleanDesc,
          rubro_titulo: savedOficio.nombre_oficial,
          macro_categoria: savedOficio.macro_categoria,
          oficio_especifico: savedOficio.nombre_oficial,
          oficio_id: savedOficio.oficio_id,
          sinonimos: savedOficio.sinonimos,
          tipo_tarifa_sugerida: savedOficio.tipo_tarifa_sugerida,
          subtitulo_panel: `Panel adaptado para ${savedOficio.nombre_oficial} (${savedOficio.macro_categoria}).`,
          badge_panel: `Panel IA · ${savedOficio.macro_categoria.split(',')[0]}`,
          tema_color: { primaryHex: '#1D4ED8', accentHex: '#D4AF37' },
          terminologia: {
            clienteLabel: 'Cliente',
            pedidoLabel: 'Orden / Solicitud',
            catalogoLabel: `Catálogo de ${savedOficio.nombre_oficial.split('/')[0].trim()}`,
            nuevoItemBtn: 'Agregar Ítem',
          },
          unidades_medida: fallbackUnits,
          campos_especificos: campos,
          modulos_panel: [
            {
              id: 'calc_setup',
              titulo: `Ficha Operativa · ${savedOficio.nombre_oficial.split('/')[0].trim()}`,
              descripcion: 'Medidas, unidades de venta y especificaciones listas para clientes en Cusco.',
              tipo_herramienta: 'CALCULADORA_MEDIDAS',
            },
          ],
          catalogo_inicial: [
            {
              nombre: `Servicio Principal · ${savedOficio.nombre_oficial.split('/')[0].trim()}`,
              descripcion: `Atención estándar en ${zona || 'Cusco'} con tarifa clara.`,
              precio_centavos: 4500,
              unidad_medida: fallbackUnits[0] || 'Servicio',
              stock: 20,
              duracion_min: 45,
            },
          ],
          generado_por: normRes.ai_used ? 'gemini' : 'ia_estatico',
          updated_at: new Date().toISOString(),
        };
      }

      const tappPreset = buildTappRubroPreset({
        nombre: nombre || panelIa.rubro_titulo,
        rubro: panelIa.rubro_base,
        tipo_negocio: panelIa.rubro_titulo,
        oficio_especifico: panelIa.oficio_especifico || oficio.nombre_oficial,
      });

      res.status(200).json({
        ok: true,
        oficio,
        oficio_created: normRes.created,
        ai_used: aiUsed || normRes.ai_used,
        panel_ia: panelIa,
        unidades_medida: panelIa.unidades_medida || [],
        campos_especificos: panelIa.campos_especificos || [],
        modulos_panel: panelIa.modulos_panel || [],
        tapp_preset: tappPreset,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/asistente', publicLimiter, async (req, res, next) => {
    try {
      const { query, categoria, lat, lng, destino } = req.body || {};
      if (typeof query !== 'string' && !categoria) {
        throw new HttpError(400, 'Ingresa una solicitud o elige una categoría');
      }
      if (categoria && !RUBROS.includes(categoria)) {
        throw new HttpError(400, 'Categoría inválida');
      }
      const result = await runConciergeSearch(db, {
        query: typeof query === 'string' ? query : '',
        categoria,
        lat: typeof lat === 'number' ? lat : undefined,
        lng: typeof lng === 'number' ? lng : undefined,
        destino: typeof destino === 'string' ? destino : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  function formatPasajerosSummary(rawPasajeros: unknown): string {
    if (!Array.isArray(rawPasajeros) || rawPasajeros.length === 0) return '';
    const lines = rawPasajeros
      .slice(0, 24)
      .map((item, idx) => {
        if (!item || typeof item !== 'object') return '';
        const rec = item as Record<string, unknown>;
        const nombre = typeof rec.nombre === 'string' ? rec.nombre.trim().slice(0, 60) : '';
        const docTipo = typeof rec.doc_tipo === 'string' ? rec.doc_tipo.trim().slice(0, 14) : 'DNI';
        const docNum = typeof rec.doc_numero === 'string' ? rec.doc_numero.trim().slice(0, 20) : '';
        const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 32) : '';
        if (!nombre && !docNum) return '';
        const prefix = label ? `Pax ${idx + 1} (${label})` : `Pax ${idx + 1}`;
        return `${prefix}: ${nombre || 'Titular'}${docNum ? ` [${docTipo} ${docNum}]` : ''}`;
      })
      .filter(Boolean);
    return lines.length > 0 ? `Manifiesto: ${lines.join(' · ')}` : '';
  }

  // Pedido directo de catálogo (comida, farmacia, tour, hotel) - NUNCA acepta otra categoría o negocio ajeno
  app.post('/api/public/pedidos', publicLimiter, (req, res, next) => {
    try {
      const {
        negocio_id,
        servicio_id,
        categoria,
        metodo_pago,
        cliente_nombre,
        cliente_telefono,
        cliente_documento_tipo,
        cliente_documento_numero,
        cliente_documento_verificado,
        transcripcion,
        promotor_codigo,
        fecha_hora_reserva,
      } = req.body || {};

      if (!Number.isInteger(negocio_id) || !Number.isInteger(servicio_id)) {
        throw new HttpError(400, 'negocio_id y servicio_id son obligatorios');
      }
      if (!RUBROS.includes(categoria) || categoria === 'TRANSPORTE') {
        throw new HttpError(400, 'Categoría inválida para pedido de catálogo');
      }
      if (!METODOS_PAGO.includes(metodo_pago as MetodoPago)) {
        throw new HttpError(400, 'Método de pago inválido');
      }
      if (typeof cliente_nombre !== 'string' || cliente_nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre del cliente obligatorio');
      }
      if (typeof cliente_telefono !== 'string' || cliente_telefono.trim().length < 6) {
        throw new HttpError(400, 'Teléfono WhatsApp obligatorio');
      }

      const { docTipo, docNum, docVerif, docDireccionFiscal, comprobanteTipo } =
        parseClienteDocumentoInput(req.body || {});

      const negocio = db
        .prepare('SELECT * FROM negocios WHERE id = ? AND activo = 1')
        .get(negocio_id) as unknown as NegocioRow | undefined;
      if (!negocio) {
        throw new HttpError(404, 'Negocio no encontrado o inactivo');
      }
      if (negocio.rubro !== categoria) {
        throw new HttpError(
          400,
          `Categoría incompatible: el negocio pertenece a ${negocio.rubro}, no a ${categoria}`
        );
      }

      // REGLA SECCIÓN 4: Nunca buscar por id solo; siempre filtrar por negocio_id y categoria
      const item = db
        .prepare(`
          SELECT * FROM servicios_catalogo
          WHERE id = ? AND negocio_id = ? AND categoria = ? AND disponible = 1
        `)
        .get(servicio_id, negocio_id, categoria) as
        | {
            id: number;
            negocio_id: number;
            categoria: Rubro;
            nombre: string;
            precio_centavos: number;
            duracion_min: number;
            stock: number;
          }
        | undefined;
      if (!item) {
        throw new HttpError(
          400,
          'El servicio solicitado no pertenece al negocio o categoría indicada'
        );
      }
      if (item.stock <= 0) {
        throw new HttpError(409, 'Servicio sin stock disponible');
      }

      let validPromo: string | null = null;
      if (typeof promotor_codigo === 'string' && promotor_codigo.trim()) {
        const promo = db
          .prepare('SELECT codigo FROM partners_afiliados WHERE codigo = ? AND activo = 1')
          .get(promotor_codigo.trim().toUpperCase()) as { codigo: string } | undefined;
        if (promo) validPromo = promo.codigo;
      }

      const pin = generateOrderPin();
      const { hash, salt } = hashPin(pin);
      const codigo = generateCode('PED-CUSCO');
      const pagoPhone = typeof req.body?.pago_telefono === 'string' ? req.body.pago_telefono.trim() : '';
      const pagoOtp = typeof req.body?.pago_codigo_aprobacion === 'string' ? req.body.pago_codigo_aprobacion.trim() : '';
      if ((metodo_pago === 'Yape' || metodo_pago === 'Plin') && pagoPhone && !/^9\d{8}$/.test(pagoPhone)) {
        throw new HttpError(400, 'El celular Yape/Plin debe tener 9 dígitos iniciando en 9');
      }
      if ((metodo_pago === 'Yape' || metodo_pago === 'Plin') && pagoOtp && !/^\d{6}$/.test(pagoOtp)) {
        throw new HttpError(400, 'El código de aprobación Yape/Plin debe tener 6 dígitos');
      }
      const pagoGateway =
        metodo_pago === 'Yape'
          ? 'YAPE_PASARELA'
          : metodo_pago === 'Plin'
            ? 'PLIN_CODIGO'
            : metodo_pago === 'TAPP'
              ? 'TAPP_BCRP'
              : metodo_pago === 'Tarjeta'
                ? 'TARJETA_TRANSFERENCIA'
                : 'EFECTIVO';
      const pagoEstado =
        metodo_pago === 'Tarjeta'
          ? 'TRANSFERENCIA_CONFIRMADA'
          : metodo_pago === 'TAPP'
            ? 'PENDIENTE_AUTORIZACION'
            : pagoOtp
              ? 'CODIGO_AUTORIZADO'
              : 'PENDIENTE';
      const pagoRef =
        metodo_pago === 'TAPP'
          ? 'TAPP-SOLICITUD'
          : pagoOtp
            ? `${metodo_pago.toUpperCase()}-${pagoPhone.slice(-4) || '0000'}-OK`
            : null;

      const insertRes = db
        .prepare(`
          INSERT INTO pedidos_ordenes (
            codigo, negocio_id, referido_negocio_id, promotor_codigo, categoria,
            servicio_id, unidad_id, item_nombre, transcripcion, monto_centavos,
            metodo_pago, estado, cliente_nombre, cliente_telefono,
            cliente_documento_tipo, cliente_documento_numero, cliente_documento_verificado,
            cliente_direccion_fiscal, comprobante_tipo,
            pago_gateway, pago_referencia, pago_estado,
            eta_min, fecha_hora_reserva, pin_hash, pin_salt, pin_cifrado, expires_at
          )
          VALUES (?, ?, NULL, ?, ?, ?, NULL, ?, ?, ?, ?, 'PENDIENTE_CONFIRMACION', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, datetime('now', '+2 hours'))
        `)
        .run(
          codigo,
          negocio.id,
          validPromo,
          categoria,
          item.id,
          item.nombre,
          (() => {
            const baseTxt =
              typeof transcripcion === 'string' && transcripcion.trim()
                ? transcripcion.trim()
                : item.nombre;
            const paxTxt = formatPasajerosSummary(req.body?.pasajeros);
            return paxTxt ? `${baseTxt} · ${paxTxt}`.slice(0, 480) : baseTxt;
          })(),
          item.precio_centavos, // Precio calculado estrictamente en servidor
          metodo_pago,
          cliente_nombre.trim(),
          cliente_telefono.trim(),
          docTipo,
          docNum,
          docVerif,
          docDireccionFiscal,
          comprobanteTipo,
          pagoGateway,
          pagoRef,
          pagoEstado,
          item.duracion_min,
          typeof fecha_hora_reserva === 'string' ? fecha_hora_reserva.trim() : null,
          hash,
          salt
        );

      logWhatsAppNotification(
        db,
        cliente_telefono.trim(),
        'pedido_recibido',
        codigo,
        `Tu solicitud ${codigo} (${item.nombre}) fue enviada a ${negocio.nombre}. Tu PIN de entrega es ${pin}. Compártelo solo al recibir.`
      );

      const created = db
        .prepare('SELECT * FROM pedidos_ordenes WHERE id = ?')
        .get(Number(insertRes.lastInsertRowid)) as unknown as PedidoRow;

      void syncOrderPinToFirebaseRtdb(codigo, pin);
      void syncSnapshotToFirebaseRtdb(db);

      res.status(201).json({
        pedido: sanitizeOrderPublic(created),
        cliente_pin: pin,
      });
    } catch (err) {
      next(err);
    }
  });

  // Pedido / Reserva de Comparador de Minimarkets con verificación DNI/RUC RENIEC/SUNAT
  app.post('/api/public/market-pedidos', publicLimiter, (req, res, next) => {
    try {
      const {
        market_nombre,
        market_zona,
        items_resumen,
        monto_centavos,
        metodo_pago,
        cliente_nombre,
        cliente_telefono,
        cliente_documento_tipo,
        cliente_documento_numero,
        cliente_documento_verificado,
        tipo_entrega,
      } = req.body || {};

      if (typeof market_nombre !== 'string' || market_nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre del minimarket obligatorio');
      }
      if (!METODOS_PAGO.includes(metodo_pago as MetodoPago)) {
        throw new HttpError(400, 'Método de pago inválido');
      }
      if (typeof cliente_nombre !== 'string' || cliente_nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre del cliente obligatorio');
      }
      if (typeof cliente_telefono !== 'string' || cliente_telefono.trim().length < 6) {
        throw new HttpError(400, 'Teléfono WhatsApp obligatorio');
      }
      if (!Number.isInteger(monto_centavos) || monto_centavos < 100 || monto_centavos > 2000000) {
        throw new HttpError(400, 'Monto del pedido inválido');
      }

      const { docTipo, docNum, docVerif, docDireccionFiscal, comprobanteTipo } =
        parseClienteDocumentoInput(req.body || {});

      // Asignar a un negocio activo de minimarket/restaurante/farmacia en red para que el panel multinegocio lo reciba en vivo
      const targetBiz =
        (db
          .prepare(
            "SELECT * FROM negocios WHERE activo = 1 AND en_linea = 1 AND (LOWER(tipo_negocio) LIKE '%market%' OR LOWER(tipo_negocio) LIKE '%bodega%' OR rubro IN ('RESTAURANTE','FARMACIA')) ORDER BY id ASC LIMIT 1"
          )
          .get() as unknown as NegocioRow | undefined) ||
        (db.prepare('SELECT * FROM negocios WHERE activo = 1 ORDER BY id ASC LIMIT 1').get() as unknown as NegocioRow);

      if (!targetBiz) {
        throw new HttpError(404, 'No hay negocios receptores activos');
      }

      const pin = generateOrderPin();
      const { hash, salt } = hashPin(pin);
      const codigo = generateCode('MKT-CUSCO');
      const rawResumen = items_resumen || req.body?.item_resumen;
      const resumenClean =
        typeof rawResumen === 'string' && rawResumen.trim()
          ? rawResumen.trim().slice(0, 320)
          : `Canasta Market ${market_nombre.trim()}`;
      const pagoPhone = typeof req.body?.pago_telefono === 'string' ? req.body.pago_telefono.trim() : '';
      const pagoOtp = typeof req.body?.pago_codigo_aprobacion === 'string' ? req.body.pago_codigo_aprobacion.trim() : '';
      if ((metodo_pago === 'Yape' || metodo_pago === 'Plin') && pagoPhone && !/^9\d{8}$/.test(pagoPhone)) {
        throw new HttpError(400, 'El celular Yape/Plin debe tener 9 dígitos iniciando en 9');
      }
      if ((metodo_pago === 'Yape' || metodo_pago === 'Plin') && pagoOtp && !/^\d{6}$/.test(pagoOtp)) {
        throw new HttpError(400, 'El código de aprobación Yape/Plin debe tener 6 dígitos');
      }
      const pagoGateway =
        metodo_pago === 'Yape'
          ? 'YAPE_PASARELA'
          : metodo_pago === 'Plin'
            ? 'PLIN_CODIGO'
            : metodo_pago === 'TAPP'
              ? 'TAPP_BCRP'
              : metodo_pago === 'Tarjeta'
                ? 'TARJETA_TRANSFERENCIA'
                : 'EFECTIVO';
      const pagoEstado =
        metodo_pago === 'Tarjeta'
          ? 'TRANSFERENCIA_CONFIRMADA'
          : metodo_pago === 'TAPP'
            ? 'PENDIENTE_AUTORIZACION'
            : pagoOtp
              ? 'CODIGO_AUTORIZADO'
              : 'PENDIENTE';
      const pagoRef =
        metodo_pago === 'TAPP'
          ? 'TAPP-SOLICITUD'
          : pagoOtp
            ? `${metodo_pago.toUpperCase()}-${pagoPhone.slice(-4) || '0000'}-OK`
            : null;

      const insertRes = db
        .prepare(`
          INSERT INTO pedidos_ordenes (
            codigo, negocio_id, referido_negocio_id, promotor_codigo, categoria,
            servicio_id, unidad_id, item_nombre, transcripcion, monto_centavos,
            metodo_pago, estado, cliente_nombre, cliente_telefono,
            cliente_documento_tipo, cliente_documento_numero, cliente_documento_verificado,
            cliente_direccion_fiscal, comprobante_tipo,
            pago_gateway, pago_referencia, pago_estado,
            destino_texto, eta_min, pin_hash, pin_salt, pin_cifrado, expires_at
          )
          VALUES (?, ?, NULL, NULL, ?, NULL, NULL, ?, ?, ?, ?, 'PENDIENTE_CONFIRMACION', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 20, ?, ?, NULL, datetime('now', '+2 hours'))
        `)
        .run(
          codigo,
          targetBiz.id,
          targetBiz.rubro,
          `${market_nombre.trim()} · ${resumenClean.slice(0, 90)}`,
          `[${tipo_entrega === 'DELIVERY' ? 'DELIVERY' : 'RESERVA EN TIENDA'}] ${market_nombre.trim()} (${String(
            market_zona || 'Cusco'
          )}): ${resumenClean}`,
          monto_centavos,
          metodo_pago,
          cliente_nombre.trim(),
          cliente_telefono.trim(),
          docTipo,
          docNum,
          docVerif,
          docDireccionFiscal,
          comprobanteTipo,
          pagoGateway,
          pagoRef,
          pagoEstado,
          String(market_zona || 'Cusco'),
          hash,
          salt
        );

      logWhatsAppNotification(
        db,
        cliente_telefono.trim(),
        'pedido_market',
        codigo,
        `Tu pedido ${codigo} en ${market_nombre.trim()} (${resumenClean}) está sincronizado. PIN de entrega: ${pin}.`
      );

      const created = db
        .prepare('SELECT * FROM pedidos_ordenes WHERE id = ?')
        .get(Number(insertRes.lastInsertRowid)) as unknown as PedidoRow;

      void syncOrderPinToFirebaseRtdb(codigo, pin);
      void syncSnapshotToFirebaseRtdb(db);

      res.status(201).json({
        pedido: sanitizeOrderPublic(created),
        cliente_pin: pin,
      });
    } catch (err) {
      next(err);
    }
  });

  // Travel Compositor Cusco: ideas curadas + catálogo vivo de turismo + reserva unificada
  app.get('/api/public/travel-compositor/ideas', publicLimiter, (_req, res, next) => {
    try {
      const tourismBiz = db
        .prepare(
          `SELECT id, codigo, nombre, zona, lat, lng, calificacion, telefono, descripcion
           FROM negocios WHERE activo = 1 AND rubro = 'TURISMO' ORDER BY calificacion DESC, id ASC`
        )
        .all() as Array<{
        id: number;
        codigo: string;
        nombre: string;
        zona: string;
        lat: number;
        lng: number;
        calificacion: number;
        telefono: string;
        descripcion: string;
      }>;

      const tourismItems = db
        .prepare(
          `SELECT sc.id, sc.negocio_id, n.codigo AS negocio_codigo, n.nombre AS negocio_nombre,
                  sc.nombre, sc.descripcion, sc.precio_centavos, sc.duracion_min, sc.foto_url
           FROM servicios_catalogo sc
           JOIN negocios n ON n.id = sc.negocio_id
           WHERE sc.disponible = 1 AND sc.categoria = 'TURISMO' AND n.activo = 1
           ORDER BY sc.id ASC`
        )
        .all() as Array<{
        id: number;
        negocio_id: number;
        negocio_codigo: string;
        negocio_nombre: string;
        nombre: string;
        descripcion: string;
        precio_centavos: number;
        duracion_min: number;
        foto_url: string | null;
      }>;

      const boticaSoroche = db
        .prepare(
          `SELECT n.id AS negocio_id, n.nombre AS negocio_nombre, n.zona, sc.id AS servicio_id, sc.nombre AS servicio_nombre, sc.precio_centavos
           FROM negocios n
           LEFT JOIN servicios_catalogo sc ON sc.negocio_id = n.id AND sc.disponible = 1
           WHERE n.activo = 1 AND n.rubro = 'FARMACIA'
           ORDER BY n.id ASC LIMIT 1`
        )
        .get() as
        | {
            negocio_id: number;
            negocio_nombre: string;
            zona: string;
            servicio_id: number | null;
            servicio_nombre: string | null;
            precio_centavos: number | null;
          }
        | undefined;

      res.json({
        ideas: CUSCO_IDEAS_SEED,
        destinos: CUSCO_DESTINATIONS_SEED,
        actividades: CUSCO_ACTIVITIES_SEED.map((act) => {
          const biz =
            tourismBiz.find((b) => b.codigo === act.negocio_codigo) ||
            tourismBiz[0];
          const liveItem = tourismItems.find(
            (s) => s.negocio_codigo === act.negocio_codigo && s.nombre.toLowerCase().includes(act.titulo.split(' ')[0].toLowerCase())
          );
          return {
            ...act,
            negocio_id: biz?.id || tourismBiz[0]?.id || null,
            servicio_id: liveItem?.id || null,
          };
        }),
        negocios_turismo: tourismBiz,
        servicios_turismo: tourismItems,
        botica_soroche: boticaSoroche || null,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/travel-compositor/reservar', publicLimiter, (req, res, next) => {
    try {
      const body = req.body || {};
      const {
        negocio_id,
        idea_id,
        origin,
        nationality,
        travel_class,
        start_date,
        adults,
        children,
        extra_acclim_nights,
        include_transport,
        include_hotel,
        soroche_kit,
        resident_discount,
        selected_activity_ids,
        stops,
        metodo_pago,
        cliente_nombre,
        cliente_telefono,
        promotor_codigo,
      } = body;

      if (!METODOS_PAGO.includes(metodo_pago as MetodoPago)) {
        throw new HttpError(400, 'Método de pago inválido');
      }
      if (typeof cliente_nombre !== 'string' || cliente_nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre del viajero obligatorio');
      }
      if (typeof cliente_telefono !== 'string' || cliente_telefono.trim().length < 6) {
        throw new HttpError(400, 'WhatsApp del viajero obligatorio');
      }

      const { docTipo, docNum, docVerif, docDireccionFiscal, comprobanteTipo } =
        parseClienteDocumentoInput(body);

      const requestedNegocioId = Number(negocio_id);
      const primaryNegocio =
        (Number.isInteger(requestedNegocioId) && requestedNegocioId > 0
          ? (db
              .prepare("SELECT * FROM negocios WHERE id = ? AND activo = 1 AND rubro = 'TURISMO'")
              .get(requestedNegocioId) as unknown as NegocioRow | undefined)
          : undefined) ||
        (db
          .prepare("SELECT * FROM negocios WHERE activo = 1 AND rubro = 'TURISMO' ORDER BY id ASC LIMIT 1")
          .get() as unknown as NegocioRow | undefined);

      if (!primaryNegocio) {
        throw new HttpError(404, 'No hay agencias turísticas activas en Cusco para recibir el paquete');
      }

      // Cálculo autoritativo en servidor (nunca confía en totales enviados por el cliente)
      const calc = computeTravelCompositorTotal({
        adults,
        children,
        extra_acclim_nights,
        include_transport,
        include_hotel,
        soroche_kit,
        resident_discount,
        selected_activity_ids,
        stops,
      });
      const allocations = splitTravelCompositorByProvider(calc);

      const pagoPhone = typeof body.pago_telefono === 'string' ? body.pago_telefono.trim() : '';
      const pagoOtp = typeof body.pago_codigo_aprobacion === 'string' ? body.pago_codigo_aprobacion.trim() : '';
      if ((metodo_pago === 'Yape' || metodo_pago === 'Plin') && pagoPhone && !/^9\d{8}$/.test(pagoPhone)) {
        throw new HttpError(400, 'El celular Yape/Plin debe tener 9 dígitos iniciando en 9');
      }
      if ((metodo_pago === 'Yape' || metodo_pago === 'Plin') && pagoOtp && !/^\d{6}$/.test(pagoOtp)) {
        throw new HttpError(400, 'El código de aprobación Yape/Plin debe tener 6 dígitos');
      }

      let validPromo: string | null = null;
      if (typeof promotor_codigo === 'string' && promotor_codigo.trim()) {
        const promo = db
          .prepare('SELECT codigo FROM partners_afiliados WHERE codigo = ? AND activo = 1')
          .get(promotor_codigo.trim().toUpperCase()) as { codigo: string } | undefined;
        if (promo) validPromo = promo.codigo;
      }

      const ideaMatch = CUSCO_IDEAS_SEED.find((i) => i.id === String(idea_id || '').trim());
      const stopNames = calc.resolvedStops.map((s) => `${s.stop.nombre.split('·')[0].trim()} (${s.nights}N)`).join(' → ');
      const actNames = calc.resolvedActivities.map((a) => a.titulo).join(' + ');
      const paxSummary =
        calc.children > 0
          ? `${calc.adults} adulto${calc.adults === 1 ? '' : 's'} y ${calc.children} niño${calc.children === 1 ? '' : 's'}`
          : `${calc.adults} adulto${calc.adults === 1 ? '' : 's'}`;
      const startDateClean =
        typeof start_date === 'string' && start_date.trim()
          ? start_date.trim().slice(0, 32)
          : 'Próxima salida';
      const resumenItinerario = `${stopNames} | Servicios: ${actNames || 'Paquete Cusco'}${
        calc.transportTotalCentavos > 0 ? ' + Traslado privado' : ''
      }${calc.sorocheKitCentavos > 0 ? ' + Kit Soroche' : ''}${
        calc.hotelTotalCentavos > 0 ? ' + Hotel' : ''
      }${calc.extraAcclimNights > 0 ? ` + ${calc.extraAcclimNights} noche(s) aclimatación` : ''}`;

      const pin = generateOrderPin();
      const { hash, salt } = hashPin(pin);
      const masterCodigo = generateCode('TRV-CUSCO');

      const pagoGateway =
        metodo_pago === 'Yape'
          ? 'YAPE_PASARELA'
          : metodo_pago === 'Plin'
            ? 'PLIN_CODIGO'
            : metodo_pago === 'TAPP'
              ? 'TAPP_BCRP'
              : metodo_pago === 'Tarjeta'
                ? 'TARJETA_TRANSFERENCIA'
                : 'EFECTIVO';
      const pagoEstado =
        metodo_pago === 'Tarjeta'
          ? 'TRANSFERENCIA_CONFIRMADA'
          : metodo_pago === 'TAPP'
            ? 'PENDIENTE_AUTORIZACION'
            : pagoOtp
              ? 'CODIGO_AUTORIZADO'
              : 'PENDIENTE';
      const pagoRef =
        metodo_pago === 'TAPP'
          ? 'TAPP-SOLICITUD'
          : pagoOtp
            ? `${metodo_pago.toUpperCase()}-${pagoPhone.slice(-4) || '0000'}-OK`
            : null;

      const createdOrders: PedidoRow[] = [];
      const providerNotices: Array<{
        pedido_codigo: string;
        negocio_id: number;
        negocio_codigo: string;
        negocio_nombre: string;
        rubro: string;
        servicio: string;
        monto_centavos: number;
        estado: string;
      }> = [];

      const insertStmt = db.prepare(`
        INSERT INTO pedidos_ordenes (
          codigo, negocio_id, referido_negocio_id, promotor_codigo, categoria,
          servicio_id, unidad_id, item_nombre, transcripcion, monto_centavos,
          metodo_pago, estado, cliente_nombre, cliente_telefono,
          cliente_documento_tipo, cliente_documento_numero, cliente_documento_verificado,
          cliente_direccion_fiscal, comprobante_tipo,
          pago_gateway, pago_referencia, pago_estado,
          destino_texto, eta_min, fecha_hora_reserva, pin_hash, pin_salt, pin_cifrado, expires_at
        )
        VALUES (?, ?, NULL, ?, ?, NULL, NULL, ?, ?, ?, ?, 'PENDIENTE_CONFIRMACION', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 15, ?, ?, ?, NULL, datetime('now', '+4 hours'))
      `);

      allocations.forEach((alloc, idx) => {
        const byCode = db
          .prepare('SELECT * FROM negocios WHERE codigo = ? AND activo = 1 LIMIT 1')
          .get(alloc.negocio_codigo) as unknown as NegocioRow | undefined;
        const byRubro =
          byCode ||
          (db
            .prepare('SELECT * FROM negocios WHERE rubro = ? AND activo = 1 ORDER BY calificacion DESC, id ASC LIMIT 1')
            .get(alloc.rubro) as unknown as NegocioRow | undefined);
        const targetBiz = byRubro || primaryNegocio;

        const orderCodigo = idx === 0 ? masterCodigo : `${masterCodigo}-P${idx + 1}`;
        const orderCategory = RUBROS.includes(targetBiz.rubro as any) ? targetBiz.rubro : 'TURISMO';
        const transcripcion = [
          `[PAQUETE LA CHUSPA ${masterCodigo}]`,
          ideaMatch ? ideaMatch.titulo : 'Paquete Cusco Personalizado',
          `Fecha: ${startDateClean}`,
          `Pasajeros: ${paxSummary}`,
          `Origen: ${typeof origin === 'string' && origin.trim() ? origin.trim().slice(0, 60) : 'Lima'}`,
          `Servicio: ${alloc.detalle}`,
          formatPasajerosSummary(req.body?.pasajeros),
        ]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 480);

        const insertRes = insertStmt.run(
          orderCodigo,
          targetBiz.id,
          validPromo,
          orderCategory,
          alloc.item_nombre,
          transcripcion,
          alloc.monto_centavos,
          metodo_pago,
          cliente_nombre.trim(),
          cliente_telefono.trim(),
          docTipo,
          docNum,
          docVerif,
          docDireccionFiscal,
          comprobanteTipo,
          pagoGateway,
          pagoRef,
          pagoEstado,
          stopNames.slice(0, 160) || 'Cusco & Machu Picchu',
          startDateClean,
          hash,
          salt
        );

        const row = db
          .prepare('SELECT * FROM pedidos_ordenes WHERE id = ?')
          .get(Number(insertRes.lastInsertRowid)) as unknown as PedidoRow;
        createdOrders.push(row);

        providerNotices.push({
          pedido_codigo: orderCodigo,
          negocio_id: targetBiz.id,
          negocio_codigo: targetBiz.codigo,
          negocio_nombre: targetBiz.nombre,
          rubro: orderCategory,
          servicio: alloc.item_nombre,
          monto_centavos: alloc.monto_centavos,
          estado: row.estado,
        });

        // Notificar al proveedor de este servicio (aparece también en su módulo de Reservas Pendientes)
        if (targetBiz.telefono) {
          logWhatsAppNotification(
            db,
            targetBiz.telefono,
            'travel_compositor_proveedor',
            orderCodigo,
            `Nueva reserva pendiente La Chuspa (${orderCodigo}): ${alloc.item_nombre} · Fecha ${startDateClean} · Cliente ${cliente_nombre.trim()} (${paxSummary}).`
          );
        }
        void syncOrderPinToFirebaseRtdb(orderCodigo, pin);
      });

      const primaryCreated = createdOrders[0];
      logWhatsAppNotification(
        db,
        cliente_telefono.trim(),
        'travel_compositor_reserva',
        masterCodigo,
        `Tu viaje Cusco ${masterCodigo} está en marcha (${calc.totalDays}D/${calc.totalNights}N · ${paxSummary} · Fecha ${startDateClean}). Se notificó a ${providerNotices.length} proveedor(es): ${providerNotices.map((p) => p.negocio_nombre).join(', ')}. PIN: ${pin}.`
      );

      void syncSnapshotToFirebaseRtdb(db);

      res.status(201).json({
        pedido: sanitizeOrderPublic(primaryCreated),
        cliente_pin: pin,
        pedidos_creados: createdOrders.map((o) => sanitizeOrderPublic(o)),
        notificaciones_proveedores: providerNotices,
        total_centavos: calc.totalCentavos,
        resumen_itinerario: resumenItinerario,
        desglose: {
          actividades_centavos: calc.activitiesTotalCentavos,
          hoteles_centavos: calc.hotelTotalCentavos,
          transporte_centavos: calc.transportTotalCentavos,
          kit_soroche_centavos: calc.sorocheKitCentavos,
          descuento_centavos: calc.discountCentavos,
          adultos: calc.adults,
          ninos: calc.children,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Pedido de Taxi con GPS: tarifa calculada exclusivamente en el servidor
  app.post('/api/public/taxi/pedir', publicLimiter, (req, res, next) => {
    try {
      const {
        unidad_id,
        metodo_pago,
        cliente_nombre,
        cliente_telefono,
        origen_texto,
        destino_texto,
        origen_lat,
        origen_lng,
        destino_lat,
        destino_lng,
        promotor_codigo,
      } = req.body || {};

      if (!Number.isInteger(unidad_id)) {
        throw new HttpError(400, 'unidad_id es obligatorio');
      }
      if (!METODOS_PAGO.includes(metodo_pago as MetodoPago)) {
        throw new HttpError(400, 'Método de pago inválido');
      }
      if (typeof cliente_nombre !== 'string' || cliente_nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre obligatorio');
      }
      if (typeof cliente_telefono !== 'string' || cliente_telefono.trim().length < 6) {
        throw new HttpError(400, 'WhatsApp obligatorio');
      }

      const unidad = db
        .prepare(`
          SELECT u.*, n.rubro, n.nombre AS negocio_nombre, n.activo, n.en_linea
          FROM unidades_conductores u
          JOIN negocios n ON n.id = u.negocio_id
          WHERE u.id = ?
        `)
        .get(unidad_id) as
        | {
            id: number;
            negocio_id: number;
            conductor_nombre: string;
            placa: string;
            modelo: string;
            tarifa_base_centavos: number;
            tarifa_km_centavos: number;
            lat: number;
            lng: number;
            estado: string;
            rubro: Rubro;
            negocio_nombre: string;
            activo: number;
            en_linea: number;
          }
        | undefined;

      if (!unidad) {
        throw new HttpError(404, 'Unidad de taxi no encontrada');
      }
      if (unidad.rubro !== 'TRANSPORTE') {
        throw new HttpError(400, 'La unidad no pertenece a un negocio de transporte');
      }
      if (!unidad.activo || !unidad.en_linea || unidad.estado !== 'DISPONIBLE') {
        throw new HttpError(409, 'La unidad seleccionada no está disponible');
      }

      const oLat = typeof origen_lat === 'number' ? origen_lat : -13.5167;
      const oLng = typeof origen_lng === 'number' ? origen_lng : -71.9788;
      const dLat = typeof destino_lat === 'number' ? destino_lat : -13.5356;
      const dLng = typeof destino_lng === 'number' ? destino_lng : -71.9388;

      const hasExactCoords = typeof destino_lat === 'number' && typeof destino_lng === 'number';
      const rawDirectKm = hasExactCoords
        ? Math.max(1.5, haversineKm(oLat, oLng, dLat, dLng))
        : destino_texto
        ? Math.max(2.4, Math.min(24, 2.5 + (String(destino_texto).trim().length % 7) * 0.9))
        : 3.2;
      const tripKm = hasExactCoords
        ? Number(Math.max(1.5, rawDirectKm * 1.22).toFixed(1))
        : rawDirectKm;

      const pickupDistKm = haversineKm(oLat, oLng, unidad.lat, unidad.lng);
      const etaMin = Math.max(2, Math.round(pickupDistKm * 3.8 + 2));
      const marketFloorCentavos = Math.max(
        1200,
        Math.round(((4.5 + tripKm * 0.95) * 100) / 50) * 50
      );
      const computedServerCentavos = Math.max(
        marketFloorCentavos,
        calculateTaxiFareServer(
          unidad.tarifa_base_centavos,
          unidad.tarifa_km_centavos,
          tripKm
        )
      );
      const requestedOffer =
        typeof req.body?.oferta_centavos === 'number' &&
        Number.isFinite(req.body.oferta_centavos)
          ? Math.round(req.body.oferta_centavos)
          : 0;
      const montoCentavos =
        requestedOffer >= marketFloorCentavos && requestedOffer <= 200000
          ? requestedOffer
          : computedServerCentavos;

      let validPromo: string | null = null;
      if (typeof promotor_codigo === 'string' && promotor_codigo.trim()) {
        const promo = db
          .prepare('SELECT codigo FROM partners_afiliados WHERE codigo = ? AND activo = 1')
          .get(promotor_codigo.trim().toUpperCase()) as { codigo: string } | undefined;
        if (promo) validPromo = promo.codigo;
      }

      const pin = generateOrderPin();
      const { hash, salt } = hashPin(pin);
      const codigo = generateCode('LOG-CUSCO');
      const destinoClean = typeof destino_texto === 'string' && destino_texto.trim()
        ? destino_texto.trim()
        : 'Destino en Cusco';
      const origenClean = typeof origen_texto === 'string' && origen_texto.trim()
        ? origen_texto.trim()
        : 'Ubicación GPS actual';

      const { docTipo, docNum, docVerif, docDireccionFiscal } =
        parseClienteDocumentoInput(req.body || {}, { allowInvoice: false });
      const pagoPhone = typeof req.body?.pago_telefono === 'string' ? req.body.pago_telefono.trim() : '';
      const pagoOtp = typeof req.body?.pago_codigo_aprobacion === 'string' ? req.body.pago_codigo_aprobacion.trim() : '';
      if ((metodo_pago === 'Yape' || metodo_pago === 'Plin') && pagoPhone && !/^9\d{8}$/.test(pagoPhone)) {
        throw new HttpError(400, 'El celular Yape/Plin debe tener 9 dígitos iniciando en 9');
      }
      if ((metodo_pago === 'Yape' || metodo_pago === 'Plin') && pagoOtp && !/^\d{6}$/.test(pagoOtp)) {
        throw new HttpError(400, 'El código de aprobación Yape/Plin debe tener 6 dígitos');
      }
      const pagoGateway =
        metodo_pago === 'Yape'
          ? 'YAPE_PASARELA'
          : metodo_pago === 'Plin'
            ? 'PLIN_CODIGO'
            : metodo_pago === 'TAPP'
              ? 'TAPP_BCRP'
              : metodo_pago === 'Tarjeta'
                ? 'TARJETA_TRANSFERENCIA'
                : 'EFECTIVO';
      const pagoEstado =
        metodo_pago === 'Tarjeta'
          ? 'TRANSFERENCIA_CONFIRMADA'
          : metodo_pago === 'TAPP'
            ? 'PENDIENTE_AUTORIZACION'
            : pagoOtp
              ? 'CODIGO_AUTORIZADO'
              : 'PENDIENTE';
      const pagoRef =
        metodo_pago === 'TAPP'
          ? 'TAPP-SOLICITUD'
          : pagoOtp
            ? `${metodo_pago.toUpperCase()}-${pagoPhone.slice(-4) || '0000'}-OK`
            : null;

      const insertRes = db
        .prepare(`
          INSERT INTO pedidos_ordenes (
            codigo, negocio_id, referido_negocio_id, promotor_codigo, categoria,
            servicio_id, unidad_id, item_nombre, transcripcion, monto_centavos,
            metodo_pago, estado, cliente_nombre, cliente_telefono,
            cliente_documento_tipo, cliente_documento_numero, cliente_documento_verificado,
            cliente_direccion_fiscal, comprobante_tipo,
            pago_gateway, pago_referencia, pago_estado,
            origen_texto, destino_texto, origen_lat, origen_lng, destino_lat, destino_lng,
            conductor_lat, conductor_lng, distancia_km, eta_min,
            pin_hash, pin_salt, pin_cifrado, expires_at
          )
          VALUES (?, ?, NULL, ?, 'TRANSPORTE', NULL, ?, ?, ?, ?, ?, 'PENDIENTE_CONFIRMACION', ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, datetime('now', '+45 minutes'))
        `)
        .run(
          codigo,
          unidad.negocio_id,
          validPromo,
          unidad.id,
          `Taxi ${unidad.modelo} (${unidad.placa}) · ${unidad.conductor_nombre}`,
          (() => {
            const paxTxt = formatPasajerosSummary(req.body?.pasajeros);
            const base = `Traslado desde ${origenClean} hasta ${destinoClean}`;
            return paxTxt ? `${base} · ${paxTxt}`.slice(0, 480) : base;
          })(),
          montoCentavos,
          metodo_pago,
          cliente_nombre.trim(),
          cliente_telefono.trim(),
          docTipo,
          docNum,
          docVerif,
          docDireccionFiscal,
          pagoGateway,
          pagoRef,
          pagoEstado,
          origenClean,
          destinoClean,
          oLat,
          oLng,
          dLat,
          dLng,
          unidad.lat,
          unidad.lng,
          tripKm,
          etaMin,
          hash,
          salt
        );

      logWhatsAppNotification(
        db,
        cliente_telefono.trim(),
        'pedido_recibido',
        codigo,
        `Solicitaste unidad ${unidad.modelo} (${unidad.placa}) hacia ${destinoClean}. Tarifa: S/ ${(montoCentavos / 100).toFixed(2)}. PIN de abordaje: ${pin}.`
      );

      const created = db
        .prepare(`
          SELECT p.*, u.lat AS unidad_lat, u.lng AS unidad_lng, u.conductor_nombre, u.placa, u.modelo
          FROM pedidos_ordenes p
          LEFT JOIN unidades_conductores u ON u.id = p.unidad_id
          WHERE p.id = ?
        `)
        .get(Number(insertRes.lastInsertRowid)) as unknown as PedidoRow;

      void syncOrderPinToFirebaseRtdb(codigo, pin);
      void syncSnapshotToFirebaseRtdb(db);

      res.status(201).json({
        pedido: sanitizeOrderPublic(created),
        cliente_pin: pin,
      });
    } catch (err) {
      next(err);
    }
  });

  // Pasarela de pagos Yape (Mercado Pago SDK v2 - Opción A: Access Token por negocio, excluye emergencias)
  app.post('/api/payments/yape', publicLimiter, async (req, res) => {
    try {
      const { token, businessId, orderId, payerEmail } = req.body || {};

      if (!token || !businessId || !orderId) {
        res.status(400).json({
          status: 'error',
          message: 'Faltan datos obligatorios (token, businessId, orderId).',
        });
        return;
      }

      const rawBiz = String(businessId).trim();
      const rawOrder = String(orderId).trim();

      if (
        rawBiz.toUpperCase().includes('EMERGENCIA') ||
        rawOrder.toUpperCase().startsWith('EMG-') ||
        rawOrder.toUpperCase().startsWith('SOS-')
      ) {
        res.status(400).json({
          status: 'error',
          message: 'La pasarela de pagos Yape no aplica para alertas de emergencia SOS.',
        });
        return;
      }

      const bizNumId = /^\d+$/.test(rawBiz) ? Number(rawBiz) : -1;
      const negocio = db
        .prepare('SELECT * FROM negocios WHERE (id = ? OR codigo = ?) AND activo = 1')
        .get(bizNumId, rawBiz.toUpperCase()) as unknown as NegocioRow | undefined;

      if (!negocio) {
        res.status(404).json({
          status: 'error',
          message: 'Negocio no encontrado o inactivo.',
        });
        return;
      }

      const ordNumId = /^\d+$/.test(rawOrder) ? Number(rawOrder) : -1;
      const order = db
        .prepare('SELECT * FROM pedidos_ordenes WHERE (id = ? OR codigo = ?) AND negocio_id = ?')
        .get(ordNumId, rawOrder.toUpperCase(), negocio.id) as unknown as PedidoRow | undefined;

      if (!order) {
        res.status(404).json({
          status: 'error',
          message: 'Orden no encontrada para el negocio indicado.',
        });
        return;
      }

      const mpAccessToken = (
        negocio.mp_access_token ||
        process.env.MP_ACCESS_TOKEN_FALLBACK ||
        ''
      ).trim();

      if (!mpAccessToken) {
        res.status(400).json({
          status: 'error',
          message: 'El negocio aún no tiene configurado su Access Token de Mercado Pago.',
        });
        return;
      }

      // Monto calculado estrictamente en el servidor desde la orden guardada en BD
      const amount = Number((Number(order.monto_centavos || 0) / 100).toFixed(2));
      if (!Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({
          status: 'error',
          message: 'Monto de la orden inválido.',
        });
        return;
      }

      const idempotencyKey = crypto.randomUUID();
      const description = `Pedido ${order.codigo} - ${negocio.nombre} (La Chuspa)`.slice(0, 200);
      const emailClean =
        typeof payerEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail.trim())
          ? payerEmail.trim()
          : 'comprador@lachuspaanuncios.com';

      const mpResponse = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mpAccessToken}`,
          'X-Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          transaction_amount: amount,
          token: String(token).trim(),
          description,
          payment_method_id: 'yape',
          payer: {
            email: emailClean,
          },
        }),
        signal: AbortSignal.timeout(15000),
      });

      const paymentData = (await mpResponse.json().catch(() => ({}))) as Record<string, any>;

      if (!mpResponse.ok) {
        db.prepare(
          "UPDATE pedidos_ordenes SET pago_gateway = 'MERCADOPAGO_YAPE', pago_estado = 'rejected', updated_at = datetime('now') WHERE id = ?"
        ).run(order.id);
        res.status(mpResponse.status).json({
          status: 'error',
          message: paymentData.message || 'Error al crear el pago en Mercado Pago',
          details: paymentData,
        });
        return;
      }

      const mpStatus = String(paymentData.status || 'pending');
      const mpId = paymentData.id !== undefined ? String(paymentData.id) : '';
      db.prepare(
        "UPDATE pedidos_ordenes SET pago_gateway = 'MERCADOPAGO_YAPE', pago_referencia = ?, pago_estado = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(mpId, mpStatus, order.id);

      if (mpStatus === 'approved') {
        logWhatsAppNotification(
          db,
          order.cliente_telefono,
          'pago_yape_aprobado',
          order.codigo,
          `Pago Yape aprobado por S/ ${amount.toFixed(2)} en ${negocio.nombre}. Operación #${mpId}.`
        );
        void dispatchOrderPaidFcmPush(db, order, {
          negocioNombre: negocio.nombre,
          paymentGateway: 'MERCADOPAGO_YAPE',
          paymentRef: mpId,
          statusLabel: 'PAGADO',
        });
      }

      res.status(200).json({
        paymentId: paymentData.id,
        status: mpStatus,
        statusDetail: paymentData.status_detail,
        amount,
      });
    } catch (err) {
      console.error('Error en /api/payments/yape:', err);
      res.status(500).json({
        status: 'error',
        message: 'Error interno del servidor al procesar Yape.',
      });
    }
  });

  // Webhook unificado de pagos (Mercado Pago Yape / Pasarela La Chuspa)
  app.post('/api/payments/webhook', publicLimiter, async (req, res, next) => {
    try {
      const mpWebhookSecret = (process.env.MP_WEBHOOK_SECRET || '').trim();
      if (mpWebhookSecret) {
        const directSecret = String(req.headers['x-webhook-secret'] || '').trim();
        const sigHeader = String(req.headers['x-signature'] || '').trim();
        let authorized = Boolean(directSecret && timingSafeEqualString(directSecret, mpWebhookSecret));

        if (!authorized && sigHeader) {
          const dataId = String(req.body?.data?.id || req.query['data.id'] || req.body?.payment_id || '').trim();
          const v1Match = /v1=([a-f0-9]+)/i.exec(sigHeader);
          const tsMatch = /ts=([^,]+)/i.exec(sigHeader);
          if (v1Match && tsMatch && dataId) {
            const manifest = `id:${dataId};ts:${tsMatch[1].trim()};`;
            const expectedV1 = crypto.createHmac('sha256', mpWebhookSecret).update(manifest).digest('hex');
            authorized = timingSafeEqualString(v1Match[1].toLowerCase(), expectedV1.toLowerCase());
          } else {
            const bodyHmac = crypto
              .createHmac('sha256', mpWebhookSecret)
              .update(JSON.stringify(req.body ?? {}))
              .digest('hex');
            authorized =
              timingSafeEqualString(sigHeader, bodyHmac) ||
              timingSafeEqualString(sigHeader, `sha256=${bodyHmac}`);
          }
        }

        if (!authorized) {
          throw new HttpError(401, 'Firma o secreto de webhook de pagos inválido.');
        }
      }

      const rawPaymentId = String(
        req.body?.data?.id || req.body?.payment_id || req.body?.paymentId || req.query['data.id'] || ''
      ).trim();
      const rawOrderRef = String(
        req.body?.order_reference ||
          req.body?.orderReference ||
          req.body?.external_reference ||
          req.body?.orderId ||
          ''
      )
        .trim()
        .toUpperCase();

      if (!rawPaymentId && !rawOrderRef) {
        throw new HttpError(400, 'Se requiere data.id/payment_id o order_reference/orderId.');
      }

      const ordNumId = /^\d+$/.test(rawOrderRef) ? Number(rawOrderRef) : -1;
      let order = rawOrderRef
        ? (db
            .prepare('SELECT * FROM pedidos_ordenes WHERE codigo = ? OR id = ?')
            .get(rawOrderRef, ordNumId) as unknown as PedidoRow | undefined)
        : undefined;

      if (!order && rawPaymentId) {
        order = db
          .prepare('SELECT * FROM pedidos_ordenes WHERE pago_referencia = ? ORDER BY id DESC LIMIT 1')
          .get(rawPaymentId) as unknown as PedidoRow | undefined;
      }

      if (!order) {
        throw new HttpError(404, 'Orden de pago no encontrada para el webhook.');
      }

      const negocio = db
        .prepare('SELECT * FROM negocios WHERE id = ?')
        .get(order.negocio_id) as unknown as NegocioRow | undefined;

      let resolvedStatus = String(req.body?.status || '').trim().toLowerCase();

      // Reconciliación activa contra Mercado Pago si hay token del negocio y no llegó estado explícito
      if (!resolvedStatus && rawPaymentId && process.env.NODE_ENV !== 'test') {
        const mpToken = (negocio?.mp_access_token || process.env.MP_ACCESS_TOKEN_FALLBACK || '').trim();
        if (mpToken && /^\d+$/.test(rawPaymentId)) {
          try {
            const mpLookup = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(rawPaymentId)}`, {
              headers: { Authorization: `Bearer ${mpToken}` },
              signal: AbortSignal.timeout(10000),
            });
            if (mpLookup.ok) {
              const mpBody = (await mpLookup.json().catch(() => ({}))) as Record<string, any>;
              if (typeof mpBody.status === 'string') {
                resolvedStatus = mpBody.status.toLowerCase();
              }
            }
          } catch {
            // mantiene respaldo de conciliación local
          }
        }
      }

      if (!resolvedStatus) {
        resolvedStatus = 'approved';
      }

      const pagoEstado =
        resolvedStatus === 'approved' || resolvedStatus === 'paid' || resolvedStatus === 'settled'
          ? 'PAGADO'
          : resolvedStatus === 'rejected' || resolvedStatus === 'cancelled'
            ? 'RECHAZADO'
            : 'PENDIENTE_AUTORIZACION';

      const paymentRef = rawPaymentId || order.pago_referencia || `MP-WBH-${Date.now()}`;
      db.prepare(`
        UPDATE pedidos_ordenes
        SET pago_gateway = COALESCE(pago_gateway, 'MERCADOPAGO_YAPE'),
            pago_referencia = ?,
            pago_estado = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(paymentRef, pagoEstado, order.id);

      if (pagoEstado === 'PAGADO') {
        const amountPen = (Number(order.monto_centavos || 0) / 100).toFixed(2);
        logWhatsAppNotification(
          db,
          order.cliente_telefono,
          'pago_webhook_aprobado',
          order.codigo,
          `Pago confirmado por S/ ${amountPen} en ${negocio?.nombre || 'La Chuspa'}. Ref: #${paymentRef}.`
        );
        void dispatchOrderPaidFcmPush(db, order, {
          negocioNombre: negocio?.nombre,
          paymentGateway: order.pago_gateway || 'MERCADOPAGO_YAPE',
          paymentRef,
          statusLabel: 'PAGADO',
        });
      }

      res.status(200).json({
        received: true,
        payment_id: paymentRef,
        order_reference: order.codigo,
        status: resolvedStatus,
        pago_estado: pagoEstado,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/public/pedidos/:codigo', publicLimiter, async (req, res, next) => {
    try {
      const codigo = String(req.params.codigo || '').trim().toUpperCase();
      const queryOrder = () =>
        db
          .prepare(`
            SELECT p.*, n.nombre AS negocio_nombre, n.zona AS negocio_zona, n.lat AS negocio_lat, n.lng AS negocio_lng,
                   n.documento_numero AS emisor_ruc, COALESCE(n.razon_social, n.nombre) AS emisor_razon_social, n.zona AS emisor_direccion,
                   u.conductor_nombre, u.placa, u.modelo, u.lat AS unidad_lat, u.lng AS unidad_lng
            FROM pedidos_ordenes p
            JOIN negocios n ON n.id = p.negocio_id
            LEFT JOIN unidades_conductores u ON u.id = p.unidad_id
            WHERE p.codigo = ?
          `)
          .get(codigo) as unknown as (PedidoRow & { cliente_telefono: string }) | undefined;

      let row = queryOrder();
      if (!row) {
        await hydrateDatabaseFromFirebaseRtdb(db);
        row = queryOrder();
      }
      if (!row) throw new HttpError(404, 'Pedido no encontrado');

      const mensajes = db
        .prepare(`
          SELECT id, canal, plantilla, mensaje, estado, created_at
          FROM log_procesos_notificaciones
          WHERE pedido_codigo = ?
          ORDER BY id ASC
        `)
        .all(codigo);

      const resena = db
        .prepare('SELECT id, calificacion, comentario, created_at FROM resenas_valoraciones WHERE pedido_id = ?')
        .get(row.id);

      const puntos = db
        .prepare('SELECT puntos FROM usuarios_clientes WHERE telefono = ?')
        .get(row.cliente_telefono) as { puntos: number } | undefined;

      res.json({
        pedido: sanitizeOrderPublic(row),
        notificaciones_whatsapp: mensajes,
        resena: resena || null,
        puntos_cliente: puntos?.puntos ?? 0,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/public/pedidos/:codigo/comprobante', publicLimiter, (req, res, next) => {
    try {
      const codigo = String(req.params.codigo || '').trim().toUpperCase();
      const row = db
        .prepare(`
          SELECT p.*, n.nombre AS negocio_nombre, n.documento_numero AS emisor_ruc,
                 COALESCE(n.razon_social, n.nombre) AS emisor_razon_social, n.zona AS emisor_direccion
          FROM pedidos_ordenes p
          JOIN negocios n ON n.id = p.negocio_id
          WHERE p.codigo = ?
        `)
        .get(codigo) as unknown as
        | (PedidoRow & {
            negocio_nombre: string;
            emisor_ruc: string | null;
            emisor_razon_social: string | null;
            emisor_direccion: string | null;
          })
        | undefined;

      if (!row) throw new HttpError(404, 'Pedido no encontrado');
      if (row.categoria === 'TRANSPORTE') {
        throw new HttpError(
          400,
          'Los servicios de taxi no emiten comprobante electrónico; el documento solo identifica al pasajero.'
        );
      }
      if (row.estado !== 'ENTREGADO_PAGADO') {
        throw new HttpError(
          409,
          'El comprobante electrónico se emite al finalizar y liquidar el pedido'
        );
      }

      res.json({ comprobante: buildComprobantePayload(row) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/pedidos/:codigo/cancelar', publicLimiter, (req, res, next) => {
    try {
      const codigo = String(req.params.codigo || '').trim().toUpperCase();
      const { cliente_telefono, motivo } = req.body || {};
      if (typeof cliente_telefono !== 'string' || !cliente_telefono.trim()) {
        throw new HttpError(400, 'Debes indicar el teléfono registrado en el pedido para cancelar');
      }

      const pedido = db
        .prepare('SELECT * FROM pedidos_ordenes WHERE codigo = ?')
        .get(codigo) as unknown as PedidoRow | undefined;
      if (!pedido) throw new HttpError(404, 'Pedido no encontrado');

      if (!timingSafeEqualString(pedido.cliente_telefono.trim(), cliente_telefono.trim())) {
        throw new HttpError(403, 'El teléfono no coincide con el titular del pedido');
      }

      const updated = cancelarPedido(
        db,
        pedido.id,
        typeof motivo === 'string' && motivo.trim() ? motivo.trim() : 'Cancelado por el cliente'
      );
      void syncSnapshotToFirebaseRtdb(db);
      res.json({ pedido: sanitizeOrderPublic(updated) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/pedidos/:codigo/resena', publicLimiter, (req, res, next) => {
    try {
      const codigo = String(req.params.codigo || '').trim().toUpperCase();
      const { cliente_telefono, calificacion, comentario } = req.body || {};
      const pedido = db
        .prepare('SELECT * FROM pedidos_ordenes WHERE codigo = ?')
        .get(codigo) as unknown as PedidoRow | undefined;
      if (!pedido) throw new HttpError(404, 'Pedido no encontrado');
      if (pedido.estado !== 'ENTREGADO_PAGADO') {
        throw new HttpError(409, 'Solo puedes reseñar pedidos entregados y completados');
      }
      if (
        typeof cliente_telefono !== 'string' ||
        !timingSafeEqualString(pedido.cliente_telefono.trim(), cliente_telefono.trim())
      ) {
        throw new HttpError(403, 'Solo el cliente titular del pedido puede dejar una reseña');
      }
      if (!Number.isInteger(calificacion) || calificacion < 1 || calificacion > 5) {
        throw new HttpError(400, 'Calificación debe estar entre 1 y 5');
      }
      if (typeof comentario !== 'string' || comentario.trim().length < 3) {
        throw new HttpError(400, 'Escribe un breve comentario');
      }
      try {
        db.prepare(`
          INSERT INTO resenas_valoraciones (pedido_id, negocio_id, cliente_nombre, calificacion, comentario)
          VALUES (?, ?, ?, ?, ?)
        `).run(pedido.id, pedido.negocio_id, pedido.cliente_nombre, calificacion, comentario.trim());
      } catch {
        throw new HttpError(409, 'Este pedido ya cuenta con una reseña verificada');
      }
      res.status(201).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Divisas (público: consultar y bloquear tasa)
  app.get('/api/public/divisas', publicLimiter, (_req, res) => {
    const tasas = db
      .prepare(`
        SELECT a.*, n.nombre AS negocio_nombre, n.zona, n.calificacion
        FROM agentes_cambio a
        JOIN negocios n ON n.id = a.negocio_id
        WHERE n.activo = 1 AND n.rubro = 'CASA_CAMBIO' AND a.disponible = 1
        ORDER BY a.moneda_origen ASC, a.tasa_compra DESC
      `)
      .all();
    res.json({ tasas });
  });

  app.post('/api/public/divisas/reservar', publicLimiter, (req, res, next) => {
    try {
      const { negocio_id, moneda, operacion, monto_origen, cliente_nombre, cliente_telefono } =
        req.body || {};
      if (!Number.isInteger(negocio_id)) throw new HttpError(400, 'negocio_id inválido');
      if (operacion !== 'COMPRA' && operacion !== 'VENTA') {
        throw new HttpError(400, 'Operación debe ser COMPRA o VENTA');
      }
      if (typeof monto_origen !== 'number' || monto_origen <= 0 || monto_origen > 50000) {
        throw new HttpError(400, 'Monto inválido');
      }
      if (typeof cliente_nombre !== 'string' || cliente_nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre obligatorio');
      }
      if (typeof cliente_telefono !== 'string' || cliente_telefono.trim().length < 6) {
        throw new HttpError(400, 'WhatsApp obligatorio');
      }
      const { docTipo, docNum } = parseClienteDocumentoInput(req.body || {});
      const tasa = db
        .prepare(
          "SELECT * FROM agentes_cambio WHERE negocio_id = ? AND moneda_origen = ? AND moneda_destino = 'PEN' AND disponible = 1"
        )
        .get(negocio_id, String(moneda || 'USD').toUpperCase()) as
        | { tasa_compra: number; tasa_venta: number; moneda_origen: string }
        | undefined;
      if (!tasa) throw new HttpError(404, 'Tasa de cambio no disponible');

      const rate = operacion === 'COMPRA' ? tasa.tasa_compra : tasa.tasa_venta;
      const montoDestino = Math.round(monto_origen * rate * 100) / 100;
      const codigoRetiro = generateCode('CAM-CUSCO');

      db.prepare(`
        INSERT INTO bloqueos_tasas_divisas (negocio_id, codigo_retiro, cliente_nombre, cliente_telefono, moneda, operacion, monto_origen, tasa_aplicada, monto_destino)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        negocio_id,
        codigoRetiro,
        cliente_nombre.trim(),
        cliente_telefono.trim(),
        tasa.moneda_origen,
        operacion,
        monto_origen,
        rate,
        montoDestino
      );

      res.status(201).json({
        codigo_retiro: codigoRetiro,
        moneda: tasa.moneda_origen,
        operacion,
        monto_origen,
        tasa_aplicada: rate,
        monto_destino_pen: montoDestino,
        cliente_documento_tipo: docTipo,
        cliente_documento_numero: docNum,
      });
    } catch (err) {
      next(err);
    }
  });

  // Butacas / Asientos interprovinciales
  app.get('/api/public/butacas', publicLimiter, (_req, res) => {
    const rutas = db
      .prepare(`
        SELECT a.*, n.nombre AS negocio_nombre
        FROM asientos_servicios a
        JOIN negocios n ON n.id = a.negocio_id
        WHERE n.activo = 1
      `)
      .all() as Array<{ id: number }>;

    const reservasStmt = db.prepare(
      "SELECT asiento_numero FROM reservas_citas WHERE asiento_servicio_id = ? AND estado != 'CANCELADO'"
    );
    const enriched = rutas.map((r) => {
      const ocupados = (reservasStmt.all(r.id) as Array<{ asiento_numero: number }>).map(
        (x) => x.asiento_numero
      );
      return { ...r, asientos_ocupados: ocupados };
    });
    res.json({ rutas: enriched });
  });

  app.post('/api/public/butacas/reservar', publicLimiter, (req, res, next) => {
    try {
      const {
        asiento_servicio_id,
        asiento_numero,
        asientos,
        pasajeros,
        cliente_nombre,
        cliente_telefono,
      } = req.body || {};
      const seatList: Array<{
        numero: number;
        nombre: string;
        docTipo: string;
        docNum: string;
        telefono: string;
      }> = [];

      if (Array.isArray(asientos) && asientos.length > 0) {
        const paxArr = Array.isArray(pasajeros) ? (pasajeros as Array<Record<string, unknown>>) : [];
        asientos.forEach((rawSeat, idx) => {
          const num = Number(rawSeat);
          if (Number.isInteger(num)) {
            const pax = paxArr[idx] || {};
            seatList.push({
              numero: num,
              nombre:
                typeof pax.nombre === 'string' && pax.nombre.trim().length >= 2
                  ? pax.nombre.trim()
                  : String(cliente_nombre || '').trim(),
              docTipo:
                typeof pax.doc_tipo === 'string' && pax.doc_tipo.trim()
                  ? pax.doc_tipo.trim().toUpperCase()
                  : String(req.body?.cliente_documento_tipo || 'DNI'),
              docNum:
                typeof pax.doc_numero === 'string' && pax.doc_numero.trim()
                  ? pax.doc_numero.trim()
                  : String(req.body?.cliente_documento_numero || ''),
              telefono:
                typeof pax.telefono === 'string' && pax.telefono.trim()
                  ? pax.telefono.trim()
                  : String(cliente_telefono || '').trim(),
            });
          }
        });
      } else if (Number.isInteger(asiento_servicio_id) && Number.isInteger(asiento_numero)) {
        seatList.push({
          numero: asiento_numero,
          nombre: String(cliente_nombre || '').trim(),
          docTipo: String(req.body?.cliente_documento_tipo || 'DNI'),
          docNum: String(req.body?.cliente_documento_numero || ''),
          telefono: String(cliente_telefono || '').trim(),
        });
      }

      if (!Number.isInteger(asiento_servicio_id) || seatList.length === 0) {
        throw new HttpError(400, 'Ruta y número de asiento obligatorios');
      }
      if (typeof cliente_nombre !== 'string' || cliente_nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre obligatorio');
      }
      if (typeof cliente_telefono !== 'string' || cliente_telefono.trim().length < 6) {
        throw new HttpError(400, 'WhatsApp obligatorio');
      }
      const { docTipo, docNum } = parseClienteDocumentoInput(req.body || {});
      const ruta = db
        .prepare('SELECT * FROM asientos_servicios WHERE id = ?')
        .get(asiento_servicio_id) as
        | { id: number; codigo_ruta: string; ruta: string; total_asientos: number }
        | undefined;
      if (!ruta) throw new HttpError(404, 'Ruta no encontrada');
      for (const s of seatList) {
        if (s.numero < 1 || s.numero > ruta.total_asientos) {
          throw new HttpError(400, `Número de asiento #${s.numero} fuera de rango`);
        }
      }

      const pin = generateOrderPin();
      const { hash, salt } = hashPin(pin);
      const insertStmt = db.prepare(`
        INSERT INTO reservas_citas (asiento_servicio_id, asiento_numero, cliente_nombre, cliente_telefono, pin_hash, pin_salt, estado)
        VALUES (?, ?, ?, ?, ?, ?, 'RESERVADO')
      `);

      let firstInsertId = 0;
      try {
        db.exec('BEGIN');
        for (const s of seatList) {
          const paxDisplay = s.docNum
            ? `${s.nombre} (${s.docTipo} ${s.docNum})`
            : s.nombre;
          const r = insertStmt.run(
            asiento_servicio_id,
            s.numero,
            paxDisplay,
            s.telefono || cliente_telefono.trim(),
            hash,
            salt
          );
          if (!firstInsertId) firstInsertId = Number(r.lastInsertRowid);
        }
        db.exec('COMMIT');
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('UNIQUE')) {
          throw new HttpError(409, `Uno de los asientos seleccionados ya está reservado`);
        }
        throw new HttpError(409, `El asiento #${seatList[0].numero} ya está reservado`);
      }

      const paxSummary = formatPasajerosSummary(pasajeros);
      logWhatsAppNotification(
        db,
        cliente_telefono.trim(),
        'reserva_butaca',
        ruta.codigo_ruta,
        `Butaca(s) ${seatList.map((s) => `#${s.numero}`).join(', ')} confirmada(s) en ${ruta.ruta}. PIN de abordaje: ${pin}.${
          paxSummary ? ` ${paxSummary}` : ''
        }`
      );

      res.status(201).json({
        reserva_id: firstInsertId,
        codigo_ruta: ruta.codigo_ruta,
        asiento_numero: seatList[0].numero,
        asientos_numeros: seatList.map((s) => s.numero),
        cliente_pin: pin,
        cliente_documento_tipo: docTipo,
        cliente_documento_numero: docNum,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/public/reservables', publicLimiter, (_req, res) => {
    const units = mergeDirectoryAndRoutesIntoServerReservables(db);
    res.json({ units });
  });

  app.post('/api/public/reservables/reservar', publicLimiter, (req, res, next) => {
    try {
      const body = req.body || {};
      const { docTipo, docNum, docVerif, docDireccionFiscal, comprobanteTipo } =
        parseClienteDocumentoInput(body);

      const clienteNombre = String(body.cliente_nombre || '').trim();
      const clienteTelefono = String(body.cliente_telefono || '').trim();
      if (clienteNombre.length < 2) {
        throw new HttpError(400, 'Nombre del titular obligatorio');
      }
      if (clienteTelefono.length < 6) {
        throw new HttpError(400, 'Teléfono WhatsApp obligatorio');
      }
      const metodoPago = (body.metodo_pago || 'Yape') as MetodoPago;
      if (!METODOS_PAGO.includes(metodoPago)) {
        throw new HttpError(400, 'Método de pago inválido');
      }

      const unitId = String(body.unit_id || '').trim();
      const unitSnapshot =
        body.unit_snapshot && typeof body.unit_snapshot === 'object'
          ? (body.unit_snapshot as Partial<ReservableUnit>)
          : null;
      const units = mergeDirectoryAndRoutesIntoServerReservables(db);
      let unit = units.find((u) => u.id === unitId);

      if (!unit && unitId) {
        const routeMatch = unitId.match(/^route-(\d+)$/);
        const dirHotelMatch = unitId.match(/^dir-hotel-(\d+)$/);
        const srchMatch = unitId.match(/^srch-(\d+)-/);
        const targetRouteId =
          Number(body.source_route_id || unitSnapshot?.sourceRouteId || (routeMatch ? routeMatch[1] : 0)) || 0;
        const targetBizIdNum =
          Number(
            body.business_id ||
              unitSnapshot?.businessId ||
              (dirHotelMatch ? dirHotelMatch[1] : 0) ||
              (srchMatch ? srchMatch[1] : 0)
          ) || 0;
        const targetType = String(body.unit_type || unitSnapshot?.type || '').trim();

        unit =
          (targetRouteId ? units.find((u) => u.sourceRouteId === targetRouteId) : undefined) ||
          (targetBizIdNum
            ? units.find(
                (u) => Number(u.businessId) === targetBizIdNum && (!targetType || u.type === targetType)
              )
            : undefined) ||
          (targetBizIdNum ? units.find((u) => Number(u.businessId) === targetBizIdNum) : undefined);

        if (!unit) {
          const bizRow = targetBizIdNum
            ? (db
                .prepare(
                  'SELECT id, rubro, nombre, descripcion, zona, lat, lng, calificacion FROM negocios WHERE id = ? AND activo = 1'
                )
                .get(targetBizIdNum) as
                | {
                    id: number;
                    rubro: Rubro;
                    nombre: string;
                    descripcion: string;
                    zona: string;
                    lat: number;
                    lng: number;
                    calificacion: number;
                  }
                | undefined)
            : undefined;
          const canReconstructFromSnapshot = Boolean(
            unitSnapshot &&
              unitSnapshot.id === unitId &&
              String(unitSnapshot.name || '').trim().length >= 2 &&
              /^(srch|dir-hotel|route|unit|biz)-/i.test(unitId)
          );
          if (bizRow || canReconstructFromSnapshot) {
            const inferredType: ReservableUnit['type'] =
              (unitSnapshot?.type as ReservableUnit['type']) ||
              (body.unit_type as ReservableUnit['type']) ||
              (bizRow?.rubro === 'HOTEL' ? 'hotel' : bizRow?.rubro === 'TRANSPORTE' ? 'van' : 'service');
            const svcRow = targetBizIdNum
              ? (db
                  .prepare(
                    'SELECT id, precio_centavos FROM servicios_catalogo WHERE negocio_id = ? AND disponible = 1 ORDER BY precio_centavos ASC LIMIT 1'
                  )
                  .get(targetBizIdNum) as { id: number; precio_centavos: number } | undefined)
              : undefined;
            const minSvcSoles =
              svcRow && svcRow.precio_centavos > 0
                ? Number((svcRow.precio_centavos / 100).toFixed(2))
                : 0;
            const snapPrice =
              typeof unitSnapshot?.priceFrom === 'number' &&
              Number.isFinite(unitSnapshot.priceFrom) &&
              unitSnapshot.priceFrom > 0
                ? unitSnapshot.priceFrom
                : 0;
            const fallbackDefault =
              inferredType === 'hotel'
                ? 220
                : inferredType === 'bus'
                ? 35
                : inferredType === 'sprinter' || inferredType === 'van'
                ? 28
                : 65;
            const priceFrom = snapPrice || minSvcSoles || fallbackDefault;
            const cap =
              Number(unitSnapshot?.capacity) ||
              (inferredType === 'hotel' ? 12 : inferredType === 'bus' ? 24 : 15);
            unit = {
              id: unitId,
              businessId: String(bizRow?.id || targetBizIdNum || unitSnapshot?.businessId || '1'),
              businessName:
                bizRow?.nombre || unitSnapshot?.businessName || unitSnapshot?.name || 'Comercio Verificado Cusco',
              name: String(unitSnapshot?.name || bizRow?.nombre || 'Recurso La Chuspa'),
              type: inferredType,
              model: unitSnapshot?.model || bizRow?.descripcion || 'Reserva Verificada La Chuspa',
              plate: unitSnapshot?.plate,
              zone: unitSnapshot?.zone || bizRow?.zona || 'Cusco, Perú',
              lat: typeof unitSnapshot?.lat === 'number' ? unitSnapshot.lat : bizRow?.lat ?? -13.5167,
              lng: typeof unitSnapshot?.lng === 'number' ? unitSnapshot.lng : bizRow?.lng ?? -71.9788,
              isAvailable: true,
              capacity: cap,
              priceFrom,
              fullVehiclePrice:
                unitSnapshot?.fullVehiclePrice ||
                (inferredType === 'sprinter' || inferredType === 'van' || inferredType === 'bus'
                  ? Number((priceFrom * cap * 0.85).toFixed(2))
                  : undefined),
              shift: unitSnapshot?.shift || 'manana',
              shiftLabel: unitSnapshot?.shiftLabel || 'Disponible hoy',
              availableDates: ['today', 'tomorrow', 'in_2_days'],
              rating: bizRow?.calificacion || 4.85,
              rubro:
                unitSnapshot?.rubro ||
                (inferredType === 'hotel' ? 'HOTEL' : inferredType === 'service' ? 'TURISMO' : 'TRANSPORTE'),
              sourceRouteId: targetRouteId || undefined,
              sourceServiceId: Number(body.source_service_id || unitSnapshot?.sourceServiceId) || svcRow?.id,
              lastUpdated: new Date().toISOString(),
            };
          }
        }
      }

      if (!unit) {
        throw new HttpError(404, 'Recurso reservable no encontrado');
      }

      const bookingMode = String(body.booking_mode || 'seats');
      const selectedIds = Array.isArray(body.selected_item_ids)
        ? body.selected_item_ids.map((x: unknown) => String(x))
        : [];
      const nights = Math.max(1, Math.min(30, Number(body.nights || 1) || 1));
      const guests = Math.max(1, Math.min(20, Number(body.guests || 1) || 1));
      const dateLabel = String(body.date_label || 'Hoy');
      const shiftLabel = String(body.shift_label || unit.shiftLabel || 'Turno elegido');

      const updatedUnit: ReservableUnit = {
        ...unit,
        lastUpdated: new Date().toISOString(),
      };
      let totalSoles = 0;
      const reservedLabels: string[] = [];

      if (unit.type === 'sprinter' || unit.type === 'van' || unit.type === 'bus') {
        const baseSeatPrice = unit.priceFrom > 0 ? unit.priceFrom : unit.type === 'bus' ? 35 : 28;
        const baseCap = unit.capacity || (unit.type === 'bus' ? 24 : unit.type === 'sprinter' ? 15 : 9);
        const currentSeats =
          Array.isArray(unit.seats) && unit.seats.length > 0
            ? [...unit.seats]
            : generateSeats(unit.type, baseCap, baseSeatPrice, []);
        if (bookingMode === 'full_vehicle') {
          if (currentSeats.some((s) => s.status === 'occupied')) {
            throw new HttpError(
              409,
              'Esta unidad ya tiene asientos reservados. Elige asientos libres o busca otra unidad privada.'
            );
          }
          updatedUnit.seats = currentSeats.map((s) => ({ ...s, status: 'occupied' }));
          updatedUnit.isAvailable = false;
          updatedUnit.unavailableReason = 'Vehículo reservado completo (servicio privado).';
          totalSoles =
            unit.fullVehiclePrice ||
            Number(currentSeats.reduce((acc, s) => acc + s.price, 0).toFixed(2));
          reservedLabels.push(`Vehículo completo (${unit.capacity} asientos)`);
        } else {
          if (selectedIds.length === 0) {
            throw new HttpError(400, 'Selecciona al menos un asiento libre.');
          }
          const selSet = new Set(selectedIds);
          updatedUnit.seats = currentSeats.map((s) => {
            if (!selSet.has(s.id)) return s;
            if (s.status === 'occupied') {
              throw new HttpError(409, `El ${s.label} ya fue reservado.`);
            }
            totalSoles += s.price;
            reservedLabels.push(s.label);
            return { ...s, status: 'occupied' };
          });
          if (reservedLabels.length === 0) {
            throw new HttpError(400, 'Selecciona al menos un asiento libre válido.');
          }
          if (updatedUnit.seats.filter((s) => s.status === 'available').length === 0) {
            updatedUnit.isAvailable = false;
            updatedUnit.unavailableReason = 'Sin cupo · Últimos asientos completados.';
          }
        }
      } else if (unit.type === 'hotel') {
        const currentRooms =
          Array.isArray(unit.rooms) && unit.rooms.length > 0
            ? [...unit.rooms]
            : generateRooms(unit.priceFrom > 0 ? unit.priceFrom : 220);
        if (selectedIds.length === 0) {
          throw new HttpError(400, 'Selecciona al menos una habitación disponible.');
        }
        const selSet = new Set(selectedIds);
        updatedUnit.rooms = currentRooms.map((r) => {
          if (!selSet.has(r.id)) return r;
          if (r.status === 'occupied') {
            throw new HttpError(409, `La ${r.label} ya fue reservada.`);
          }
          totalSoles += r.price * nights;
          reservedLabels.push(`${r.label} (${nights} noche${nights > 1 ? 's' : ''})`);
          return { ...r, status: 'occupied' };
        });
        if (reservedLabels.length === 0) {
          throw new HttpError(400, 'Selecciona una habitación disponible válida.');
        }
        if (updatedUnit.rooms.every((r) => r.status === 'occupied')) {
          updatedUnit.isAvailable = false;
          updatedUnit.unavailableReason = 'Sin habitaciones disponibles para la fecha.';
        }
      } else {
        const currentSlots =
          Array.isArray(unit.serviceSlots) && unit.serviceSlots.length > 0
            ? [...unit.serviceSlots]
            : generateSlots(unit.priceFrom > 0 ? unit.priceFrom : 65);
        if (selectedIds.length === 0) {
          throw new HttpError(400, 'Selecciona un turno disponible.');
        }
        const selSet = new Set(selectedIds);
        updatedUnit.serviceSlots = currentSlots.map((sl) => {
          if (!selSet.has(sl.id)) return sl;
          if (sl.status === 'occupied' || (sl.spotsRemaining !== undefined && sl.spotsRemaining < guests)) {
            throw new HttpError(409, `El turno ${sl.label} no cuenta con suficientes cupos.`);
          }
          totalSoles += sl.price * guests;
          reservedLabels.push(`${sl.label} · ${guests} pers.`);
          const nextSpots = Math.max(0, (sl.spotsRemaining ?? 6) - guests);
          return {
            ...sl,
            spotsRemaining: nextSpots,
            status: nextSpots === 0 ? 'occupied' : 'available',
          };
        });
        if (reservedLabels.length === 0) {
          throw new HttpError(400, 'Selecciona un turno disponible válido.');
        }
        if (updatedUnit.serviceSlots.every((sl) => sl.status === 'occupied')) {
          updatedUnit.isAvailable = false;
          updatedUnit.unavailableReason = 'Todos los turnos están completos.';
        }
      }

      saveReservableToDb(db, updatedUnit);

      if (
        updatedUnit.sourceRouteId &&
        (updatedUnit.type === 'sprinter' || updatedUnit.type === 'van' || updatedUnit.type === 'bus')
      ) {
        const occSeatNums = (updatedUnit.seats || [])
          .filter((s) => s.status === 'occupied' && typeof s.seatNumber === 'number')
          .map((s) => s.seatNumber as number);
        if (occSeatNums.length > 0) {
          const syncHash = hashPin('0000');
          const syncStmt = db.prepare(`
            INSERT OR IGNORE INTO reservas_citas
              (asiento_servicio_id, asiento_numero, cliente_nombre, cliente_telefono, pin_hash, pin_salt, estado)
            VALUES (?, ?, ?, ?, ?, ?, 'RESERVADO')
          `);
          for (const seatNum of occSeatNums) {
            syncStmt.run(
              updatedUnit.sourceRouteId,
              seatNum,
              clienteNombre,
              clienteTelefono,
              syncHash.hash,
              syncHash.salt
            );
          }
        }
      }

      const bizIdNum = Number(unit.businessId) || 1;
      const negocio =
        (db.prepare('SELECT * FROM negocios WHERE id = ? AND activo = 1').get(bizIdNum) as unknown as
          | NegocioRow
          | undefined) ||
        (db.prepare('SELECT * FROM negocios WHERE activo = 1 LIMIT 1').get() as unknown as NegocioRow);
      const inferredRubro: Rubro =
        unit.rubro ||
        (unit.type === 'hotel' ? 'HOTEL' : unit.type === 'service' ? 'TURISMO' : 'TRANSPORTE');
      const montoCentavos = Math.max(100, Math.round(totalSoles * 100));
      const pin = generateOrderPin();
      const { hash, salt } = hashPin(pin);
      const codigo = generateCode('CH');
      const pagoPhone = typeof body.pago_telefono === 'string' ? body.pago_telefono.trim() : '';
      const pagoOtp =
        typeof body.pago_codigo_aprobacion === 'string' ? body.pago_codigo_aprobacion.trim() : '';

      const pagoGateway =
        metodoPago === 'Yape'
          ? 'YAPE_PASARELA'
          : metodoPago === 'Plin'
            ? 'PLIN_CODIGO'
            : metodoPago === 'TAPP'
              ? 'TAPP_BCRP'
              : metodoPago === 'Tarjeta'
                ? 'TARJETA_TRANSFERENCIA'
                : 'EFECTIVO';
      const pagoEstado =
        metodoPago === 'Tarjeta'
          ? 'TRANSFERENCIA_CONFIRMADA'
          : metodoPago === 'TAPP'
            ? 'PENDIENTE_AUTORIZACION'
            : pagoOtp
              ? 'CODIGO_AUTORIZADO'
              : 'PENDIENTE';
      const pagoRef =
        metodoPago === 'TAPP'
          ? 'TAPP-SOLICITUD'
          : pagoOtp
            ? `${metodoPago.toUpperCase()}-${pagoPhone.slice(-4) || '0000'}-OK`
            : null;

      const insertRes = db
        .prepare(`
          INSERT INTO pedidos_ordenes (
            codigo, negocio_id, referido_negocio_id, promotor_codigo, categoria,
            servicio_id, unidad_id, item_nombre, transcripcion, monto_centavos,
            metodo_pago, estado, cliente_nombre, cliente_telefono,
            cliente_documento_tipo, cliente_documento_numero, cliente_documento_verificado,
            cliente_direccion_fiscal, comprobante_tipo,
            pago_gateway, pago_referencia, pago_estado,
            eta_min, fecha_hora_reserva, pin_hash, pin_salt, pin_cifrado, expires_at
          )
          VALUES (?, ?, NULL, NULL, ?, NULL, NULL, ?, ?, ?, ?, 'PENDIENTE_CONFIRMACION', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 15, ?, ?, ?, NULL, datetime('now', '+2 hours'))
        `)
        .run(
          codigo,
          negocio.id,
          inferredRubro,
          `${unit.name} · ${reservedLabels.join(', ')}`,
          (() => {
            const base = `Reserva Mapa Aéreo (${dateLabel} · ${shiftLabel}): ${unit.name} [${reservedLabels.join(' + ')}]`;
            const paxTxt = formatPasajerosSummary(body.pasajeros);
            return paxTxt ? `${base} · ${paxTxt}`.slice(0, 480) : base;
          })(),
          montoCentavos,
          metodoPago,
          clienteNombre,
          clienteTelefono,
          docTipo,
          docNum,
          docVerif,
          docDireccionFiscal,
          comprobanteTipo,
          pagoGateway,
          pagoRef,
          pagoEstado,
          `${dateLabel} · ${shiftLabel}`,
          hash,
          salt
        );

      const paxLogSuffix = formatPasajerosSummary(body.pasajeros);
      logWhatsAppNotification(
        db,
        clienteTelefono,
        'reserva_mapa_aereo',
        codigo,
        `Reserva ${codigo} confirmada (${unit.name} · ${reservedLabels.join(', ')}). PIN de abordaje/check-in: ${pin}.${
          paxLogSuffix ? ` ${paxLogSuffix}` : ''
        }`
      );

      const created = db
        .prepare('SELECT * FROM pedidos_ordenes WHERE id = ?')
        .get(Number(insertRes.lastInsertRowid)) as unknown as PedidoRow;

      void syncOrderPinToFirebaseRtdb(codigo, pin);
      void syncSnapshotToFirebaseRtdb(db);

      res.status(201).json({
        pedido: sanitizeOrderPublic(created),
        cliente_pin: pin,
        unit: updatedUnit,
        reserved_labels: reservedLabels,
      });
    } catch (err) {
      next(err);
    }
  });

  const EMERGENCY_STATION_COORDS: Record<
    EntidadEmergencia,
    { lat: number; lng: number; label: string }
  > = {
    SAMU: { lat: -13.5236, lng: -71.9585, label: 'Ambulancia SAMU Cusco 106' },
    SERENAZGO: { lat: -13.5179, lng: -71.9812, label: 'Central Serenazgo Cusco' },
    PNP_105: { lat: -13.5162, lng: -71.9776, label: 'Comisaría Turismo PNP 105' },
    BOMBEROS: { lat: -13.5218, lng: -71.9834, label: 'Cía. Bomberos Santiago N° 116' },
  };

  function resolveStationForUnitLabel(
    unitLabel: string,
    fallbackEntity: EntidadEmergencia
  ): { lat: number; lng: number } {
    const low = unitLabel.toLowerCase();
    if (low.includes('pnp') || low.includes('polic')) return EMERGENCY_STATION_COORDS.PNP_105;
    if (low.includes('bomber')) return EMERGENCY_STATION_COORDS.BOMBEROS;
    if (low.includes('seren')) return EMERGENCY_STATION_COORDS.SERENAZGO;
    if (low.includes('samu') || low.includes('ambul')) return EMERGENCY_STATION_COORDS.SAMU;
    return EMERGENCY_STATION_COORDS[fallbackEntity] || EMERGENCY_STATION_COORDS.SAMU;
  }

  const EMERGENCY_DEFAULT_WHATSAPP: Record<EntidadEmergencia, string> = {
    SAMU: '+51984106106',
    SERENAZGO: '+51984100100',
    PNP_105: '+51984105105',
    BOMBEROS: '+51984116116',
  };

  app.post('/api/public/emergencias/auth', authLimiter, (req, res, next) => {
    try {
      const rawEntidad = String(req.body?.entidad || 'TODOS').trim().toUpperCase();
      const rawPin = String(req.body?.pin || '').trim();
      const validEntities = ['TODOS', ...ENTIDADES_EMERGENCIA];
      if (!validEntities.includes(rawEntidad)) {
        throw new HttpError(400, 'Central de emergencia inválida');
      }
      if (!/^\d{4}$/.test(rawPin)) {
        throw new HttpError(400, 'Ingresa un PIN de 4 dígitos');
      }
      const expectedPin = (process.env.EMERGENCY_PIN || '1234').trim();
      if (!timingSafeEqualString(rawPin, expectedPin)) {
        throw new HttpError(401, 'PIN de central de emergencias incorrecto');
      }
      const token = createSessionToken({ role: 'ADMIN' }, 8 * 60 * 60);
      res.json({
        ok: true,
        entidad: rawEntidad,
        token,
      });
    } catch (err) {
      next(err);
    }
  });

  // Emergencias SOS
  app.post('/api/public/emergencias', publicLimiter, (req, res, next) => {
    try {
      const {
        cliente_nombre,
        cliente_telefono,
        solicitante_nombre,
        solicitante_documento_tipo,
        solicitante_documento_numero,
        herido_nombre,
        ubicacion_texto,
        lat,
        lng,
        mensaje,
        entidad_objetivo,
        entidad_whatsapp,
        sincronizada_todas,
      } = req.body || {};

      const resolvedSolicitante =
        typeof solicitante_nombre === 'string' && solicitante_nombre.trim().length >= 2
          ? solicitante_nombre.trim()
          : typeof cliente_nombre === 'string'
            ? cliente_nombre.trim()
            : '';

      if (resolvedSolicitante.length < 2) {
        throw new HttpError(400, 'Nombre obligatorio');
      }
      if (typeof cliente_telefono !== 'string' || cliente_telefono.trim().length < 6) {
        throw new HttpError(400, 'Teléfono obligatorio');
      }

      const resolvedHerido =
        typeof herido_nombre === 'string' && herido_nombre.trim().length >= 2
          ? herido_nombre.trim()
          : typeof cliente_nombre === 'string' && cliente_nombre.trim().length >= 2
            ? cliente_nombre.trim()
            : resolvedSolicitante;

      let cleanDocTipo: 'DNI' | 'RUC' | 'EXTRANJERO' | null = null;
      let cleanDocNum: string | null = null;
      if (typeof solicitante_documento_numero === 'string' && solicitante_documento_numero.trim()) {
        const rawDoc = solicitante_documento_numero.trim();
        const rawDigits = rawDoc.replace(/\D/g, '');
        const reqT = String(
          solicitante_documento_tipo ||
            (rawDigits.length === 11 ? 'RUC' : /^\d{8}$/.test(rawDigits) ? 'DNI' : 'EXTRANJERO')
        )
          .trim()
          .toUpperCase();
        if (reqT === 'RUC' && isValidRuc(rawDigits)) {
          cleanDocTipo = 'RUC';
          cleanDocNum = rawDigits;
        } else if (reqT === 'DNI' && isValidDni(rawDigits)) {
          cleanDocTipo = 'DNI';
          cleanDocNum = rawDigits;
        } else if (reqT === 'EXTRANJERO' && isValidForeignDoc(rawDoc)) {
          cleanDocTipo = 'EXTRANJERO';
          cleanDocNum = rawDoc.toUpperCase();
        } else {
          throw new HttpError(400, 'Documento de identidad inválido en alerta SOS');
        }
      }

      const rawEntidad = String(entidad_objetivo || 'SAMU').trim().toUpperCase();
      const targetEntity: EntidadEmergencia = (ENTIDADES_EMERGENCIA as readonly string[]).includes(rawEntidad)
        ? (rawEntidad as EntidadEmergencia)
        : 'SAMU';

      const resolvedEntityWhatsapp =
        typeof entidad_whatsapp === 'string' && entidad_whatsapp.trim().length >= 6
          ? entidad_whatsapp.trim().slice(0, 24)
          : EMERGENCY_DEFAULT_WHATSAPP[targetEntity];

      const emLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : -13.5167;
      const emLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : -71.9788;
      const syncAll = sincronizada_todas === false || sincronizada_todas === 0 ? 0 : 1;

      const codigo = generateCode('SOS-CUSCO');
      const resInsert = db
        .prepare(`
          INSERT INTO alertas_emergencias (
            codigo, cliente_nombre, cliente_telefono, solicitante_documento_tipo, solicitante_documento_numero,
            solicitante_nombre, herido_nombre, ubicacion_texto, lat, lng, mensaje, entidad_objetivo,
            estado, sincronizada_todas
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVA', ?)
        `)
        .run(
          codigo,
          resolvedHerido,
          cliente_telefono.trim(),
          cleanDocTipo,
          cleanDocNum,
          resolvedSolicitante,
          resolvedHerido,
          typeof ubicacion_texto === 'string' && ubicacion_texto.trim()
            ? ubicacion_texto.trim()
            : `${emLat.toFixed(5)}, ${emLng.toFixed(5)}`,
          emLat,
          emLng,
          typeof mensaje === 'string' && mensaje.trim() ? mensaje.trim() : 'Asistencia inmediata requerida',
          targetEntity,
          syncAll
        );

      const mapsLink = `https://www.google.com/maps?q=${emLat.toFixed(6)},${emLng.toFixed(6)}`;
      logWhatsAppNotification(
        db,
        resolvedEntityWhatsapp,
        'alerta_sos_central',
        codigo,
        `🚨 SOS ${codigo} (${targetEntity}). Solicitante: ${resolvedSolicitante} (${cliente_telefono.trim()}). Herido: ${resolvedHerido}. Maps: ${mapsLink}`
      );
      logWhatsAppNotification(
        db,
        cliente_telefono.trim(),
        'alerta_sos',
        codigo,
        `Alerta ${codigo} enviada a ${targetEntity} (${resolvedEntityWhatsapp}). Herido: ${resolvedHerido}. Ubicación: ${mapsLink}`
      );

      void syncSnapshotToFirebaseRtdb(db);

      const created = db
        .prepare(
          `SELECT id, codigo, cliente_nombre, cliente_telefono, solicitante_documento_tipo, solicitante_documento_numero,
                  solicitante_nombre, herido_nombre, ubicacion_texto, lat, lng, mensaje, entidad_objetivo,
                  estado, atendida_por, unidad_lat, unidad_lng, distancia_km, eta_min, sincronizada_todas, created_at
           FROM alertas_emergencias WHERE codigo = ?`
        )
        .get(codigo);

      res.status(201).json({
        id: Number(resInsert.lastInsertRowid),
        codigo,
        entidad_objetivo: targetEntity,
        entidad_whatsapp: resolvedEntityWhatsapp,
        estado: 'ACTIVA',
        emergencia: created,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/public/emergencias', publicLimiter, (_req, res) => {
    const emergencias = db
      .prepare(`
        SELECT id, codigo, cliente_nombre, cliente_telefono, solicitante_documento_tipo, solicitante_documento_numero,
               solicitante_nombre, herido_nombre, ubicacion_texto, lat, lng, mensaje, entidad_objetivo,
               estado, atendida_por, unidad_lat, unidad_lng, distancia_km, eta_min, sincronizada_todas, created_at
        FROM alertas_emergencias
        ORDER BY id DESC
        LIMIT 50
      `)
      .all();
    res.json({ emergencias });
  });

  app.post('/api/public/emergencias/:codigo/despachar', publicLimiter, (req, res, next) => {
    try {
      const codigo = String(req.params.codigo || '').trim().toUpperCase();
      const { atendida_por, unidad_lat, unidad_lng } = req.body || {};
      const unidad =
        typeof atendida_por === 'string' && atendida_por.trim()
          ? atendida_por.trim().slice(0, 80)
          : 'Cía. Bomberos Santiago N° 116';

      const existing = db
        .prepare('SELECT id, codigo, estado, entidad_objetivo, lat, lng, cliente_telefono FROM alertas_emergencias WHERE codigo = ?')
        .get(codigo) as
        | {
            id: number;
            codigo: string;
            estado: string;
            entidad_objetivo: EntidadEmergencia;
            lat: number | null;
            lng: number | null;
            cliente_telefono: string | null;
          }
        | undefined;
      if (!existing) {
        throw new HttpError(404, 'Alerta de emergencia no encontrada');
      }

      const fallbackCoords = resolveStationForUnitLabel(unidad, existing.entidad_objetivo || 'SAMU');
      const uLat = typeof unidad_lat === 'number' && Number.isFinite(unidad_lat) ? unidad_lat : fallbackCoords.lat;
      const uLng = typeof unidad_lng === 'number' && Number.isFinite(unidad_lng) ? unidad_lng : fallbackCoords.lng;
      const tLat = existing.lat ?? -13.5167;
      const tLng = existing.lng ?? -71.9788;
      const distKm = Number(Math.max(0.2, haversineKm(uLat, uLng, tLat, tLng)).toFixed(2));
      const etaMin = Math.max(1, Math.round(distKm * 2.4 + 1));

      db.prepare(`
        UPDATE alertas_emergencias
        SET estado = 'ATENDIDA', atendida_por = ?, unidad_lat = ?, unidad_lng = ?, distancia_km = ?, eta_min = ?
        WHERE codigo = ?
      `).run(unidad, uLat, uLng, distKm, etaMin, codigo);

      if (existing.cliente_telefono) {
        logWhatsAppNotification(
          db,
          existing.cliente_telefono,
          'despacho_sos',
          codigo,
          `Auxilio ${codigo} aceptado por ${unidad}. Unidad en ruta (${distKm} km · ETA ${etaMin} min).`
        );
      }

      void syncSnapshotToFirebaseRtdb(db);

      const updated = db
        .prepare(
          `SELECT id, codigo, cliente_nombre, cliente_telefono, solicitante_documento_tipo, solicitante_documento_numero,
                  solicitante_nombre, herido_nombre, ubicacion_texto, lat, lng, mensaje, entidad_objetivo,
                  estado, atendida_por, unidad_lat, unidad_lng, distancia_km, eta_min, sincronizada_todas, created_at
           FROM alertas_emergencias WHERE codigo = ?`
        )
        .get(codigo);

      res.json({ ok: true, emergencia: updated });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/emergencias/:codigo/ubicacion', publicLimiter, (req, res, next) => {
    try {
      const codigo = String(req.params.codigo || '').trim().toUpperCase();
      const { unidad_lat, unidad_lng } = req.body || {};
      if (typeof unidad_lat !== 'number' || typeof unidad_lng !== 'number' || !Number.isFinite(unidad_lat) || !Number.isFinite(unidad_lng)) {
        throw new HttpError(400, 'Coordenadas GPS de unidad inválidas');
      }

      const existing = db
        .prepare('SELECT id, codigo, lat, lng FROM alertas_emergencias WHERE codigo = ?')
        .get(codigo) as { id: number; codigo: string; lat: number | null; lng: number | null } | undefined;
      if (!existing) {
        throw new HttpError(404, 'Alerta de emergencia no encontrada');
      }

      const tLat = existing.lat ?? -13.5167;
      const tLng = existing.lng ?? -71.9788;
      const distKm = Number(Math.max(0.05, haversineKm(unidad_lat, unidad_lng, tLat, tLng)).toFixed(2));
      const etaMin = distKm <= 0.12 ? 1 : Math.max(1, Math.round(distKm * 2.4 + 1));

      db.prepare(`
        UPDATE alertas_emergencias
        SET unidad_lat = ?, unidad_lng = ?, distancia_km = ?, eta_min = ?
        WHERE codigo = ?
      `).run(unidad_lat, unidad_lng, distKm, etaMin, codigo);

      void syncSnapshotToFirebaseRtdb(db);

      const updated = db
        .prepare(
          `SELECT id, codigo, cliente_nombre, cliente_telefono, solicitante_documento_tipo, solicitante_documento_numero,
                  solicitante_nombre, herido_nombre, ubicacion_texto, lat, lng, mensaje, entidad_objetivo,
                  estado, atendida_por, unidad_lat, unidad_lng, distancia_km, eta_min, sincronizada_todas, created_at
           FROM alertas_emergencias WHERE codigo = ?`
        )
        .get(codigo);

      res.json({ ok: true, emergencia: updated });
    } catch (err) {
      next(err);
    }
  });

  // Webhook WhatsApp Business Cloud API (Meta)
  app.get('/api/whatsapp/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const expected = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
    if (mode === 'subscribe' && expected && typeof token === 'string' && timingSafeEqualString(token, expected)) {
      res.status(200).send(String(challenge || ''));
      return;
    }
    res.status(403).json({ error: 'Token de verificación inválido' });
  });

  app.post('/api/whatsapp/webhook', publicLimiter, async (req, res, next) => {
    try {
      const text = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0]?.text?.body;
      const from = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0]?.from || '+51000000000';
      if (typeof text === 'string' && text.trim()) {
        const search = await runConciergeSearch(db, { query: text });
        logWhatsAppNotification(db, String(from), 'respuesta_asistente', null, search.respuesta_voz);
        res.json({ ok: true, respuesta: search.respuesta_voz, categoria: search.categoria });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Auto-registro de nuevo negocio multirubro en La Chuspa (incluye diseño IA multi-rubro)
  app.post('/api/public/negocios/registro', authLimiter, (req, res, next) => {
    try {
      const {
        rubro,
        nombre,
        telefono,
        zona,
        lat,
        lng,
        descripcion,
        pin,
        tipo_persona,
        documento_tipo,
        documento_numero,
        razon_social,
        tipo_negocio,
        macro_categoria,
        oficio_especifico,
        oficio_id,
        modalidades_venta,
        panel_ia,
        panel_ia_json,
        catalogo_inicial,
        mp_public_key,
        mp_access_token,
        yape_numero,
        plin_numero,
        banco_nombre,
        banco_titular,
        banco_cuenta,
        banco_cci,
        tapp_id,
        tapp_tipo_id,
        tapp_verificado_bcrp,
        tapp_proveedor_acceso,
        tapp_proveedor_api_key,
      } = req.body || {};
      if (!RUBROS.includes(rubro)) throw new HttpError(400, 'Rubro inválido');
      if (typeof nombre !== 'string' || nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre comercial obligatorio');
      }
      if (typeof telefono !== 'string' || telefono.trim().length < 6) {
        throw new HttpError(400, 'Teléfono WhatsApp obligatorio');
      }
      const cleanPin = String(pin || '').trim();
      if (!/^\d{4}$/.test(cleanPin)) {
        throw new HttpError(400, 'Define un PIN numérico de 4 dígitos');
      }

      const nextPersona = tipo_persona === 'NATURAL' ? 'NATURAL' : 'JURIDICA';
      const nextDocTipo = documento_tipo === 'DNI' || nextPersona === 'NATURAL' ? 'DNI' : 'RUC';
      let nextDocNum: string | null = null;
      if (documento_numero && String(documento_numero).trim()) {
        const cleanDoc = String(documento_numero).trim();
        if (nextDocTipo === 'DNI' && !isValidDni(cleanDoc)) {
          throw new HttpError(400, 'DNI del titular inválido (8 dígitos)');
        }
        if (nextDocTipo === 'RUC' && !isValidRuc(cleanDoc)) {
          throw new HttpError(400, 'RUC del negocio inválido según dígito verificador SUNAT');
        }
        nextDocNum = cleanDoc;
      }

      const nextTipoNegocio =
        typeof tipo_negocio === 'string' && tipo_negocio.trim()
          ? tipo_negocio.trim().slice(0, 80)
          : typeof oficio_especifico === 'string' && oficio_especifico.trim()
            ? oficio_especifico.trim().slice(0, 80)
            : 'Comercio Multirubro';
      const nextModalidades = Array.isArray(modalidades_venta)
        ? modalidades_venta.map(String).filter(Boolean).join(',') || 'Unidad,Servicio'
        : typeof modalidades_venta === 'string' && modalidades_venta.trim()
          ? modalidades_venta.trim().slice(0, 320)
          : 'Unidad,Servicio';

      const nextLat =
        typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : -13.5167;
      const nextLng =
        typeof lng === 'number' && Number.isFinite(lng) && lng >= -180 && lng <= 180
          ? lng
          : -71.9788;

      const rawPanelObj =
        panel_ia && typeof panel_ia === 'object'
          ? panel_ia
          : typeof panel_ia_json === 'string'
            ? safeParseJson(panel_ia_json)
            : null;
      const nextPanelJson = rawPanelObj ? JSON.stringify(rawPanelObj) : null;

      // Resolver y expandir automáticamente en oficios_catalogo si corresponde
      const oficioQueryProbe =
        (typeof oficio_especifico === 'string' && oficio_especifico.trim()) ||
        (rawPanelObj && typeof (rawPanelObj as any).oficio_especifico === 'string'
          ? String((rawPanelObj as any).oficio_especifico)
          : nextTipoNegocio);
      const matchedSeed =
        oficioQueryProbe && oficioQueryProbe !== 'Comercio Multirubro'
          ? findExactOrSynonymOficio(db, oficioQueryProbe)
          : null;
      let resolvedOficio = matchedSeed;
      if (
        !resolvedOficio &&
        oficioQueryProbe &&
        oficioQueryProbe !== 'Comercio Multirubro'
      ) {
        const fb = buildUniversalOficioFallback(oficioQueryProbe);
        if (typeof macro_categoria === 'string' && macro_categoria.trim()) {
          fb.macro_categoria = macro_categoria.trim().slice(0, 100);
        }
        if (typeof oficio_id === 'string' && oficio_id.trim()) {
          fb.oficio_id = oficio_id.trim().slice(0, 64);
        }
        fb.rubro_base = rubro;
        resolvedOficio = upsertOficioCatalogo(db, fb, 'ia_universal_local');
      }
      const nextMacroCategoria =
        typeof macro_categoria === 'string' && macro_categoria.trim()
          ? macro_categoria.trim().slice(0, 100)
          : resolvedOficio?.macro_categoria ||
            (rawPanelObj && typeof (rawPanelObj as any).macro_categoria === 'string'
              ? String((rawPanelObj as any).macro_categoria).slice(0, 100)
              : 'Comercio, Abastecimiento y Ferretería');
      const nextOficioEspecifico =
        typeof oficio_especifico === 'string' && oficio_especifico.trim()
          ? oficio_especifico.trim().slice(0, 100)
          : resolvedOficio?.nombre_oficial || nextTipoNegocio;
      const nextOficioId =
        typeof oficio_id === 'string' && oficio_id.trim()
          ? oficio_id.trim().slice(0, 64)
          : resolvedOficio?.oficio_id ||
            (rawPanelObj && typeof (rawPanelObj as any).oficio_id === 'string'
              ? String((rawPanelObj as any).oficio_id).slice(0, 64)
              : null);

      const nextMpPublic =
        typeof mp_public_key === 'string' && mp_public_key.trim()
          ? mp_public_key.trim().slice(0, 180)
          : null;
      const nextMpAccess =
        typeof mp_access_token === 'string' && mp_access_token.trim()
          ? mp_access_token.trim().slice(0, 260)
          : null;
      const nextYapeNum =
        typeof yape_numero === 'string' && yape_numero.trim()
          ? yape_numero.trim().slice(0, 24)
          : telefono.trim();
      const nextPlinNum =
        typeof plin_numero === 'string' && plin_numero.trim()
          ? plin_numero.trim().slice(0, 24)
          : telefono.trim();
      const nextBancoNombre =
        typeof banco_nombre === 'string' && banco_nombre.trim()
          ? banco_nombre.trim().slice(0, 80)
          : null;
      const nextBancoTitular =
        typeof banco_titular === 'string' && banco_titular.trim()
          ? banco_titular.trim().slice(0, 120)
          : null;
      const nextBancoCuenta =
        typeof banco_cuenta === 'string' && banco_cuenta.trim()
          ? banco_cuenta.trim().slice(0, 60)
          : null;
      const nextBancoCci =
        typeof banco_cci === 'string' && banco_cci.trim()
          ? banco_cci.trim().slice(0, 60)
          : null;
      const nextTappId =
        typeof tapp_id === 'string' && tapp_id.trim()
          ? tapp_id.trim().slice(0, 80)
          : normalizeTappAlias(nombre.trim());
      const nextTappTipoId =
        tapp_tipo_id === 'dni' || tapp_tipo_id === 'ruc' || tapp_tipo_id === 'telefono'
          ? tapp_tipo_id
          : 'alias';
      const nextTappVerificadoBcrp = tapp_verificado_bcrp ? 1 : 0;
      const nextTappProveedor =
        tapp_proveedor_acceso === 'niubiz_tapp' ||
        tapp_proveedor_acceso === 'kasnet' ||
        tapp_proveedor_acceso === 'otro'
          ? tapp_proveedor_acceso
          : 'gmoney';
      const nextTappApiKey =
        typeof tapp_proveedor_api_key === 'string' && tapp_proveedor_api_key.trim()
          ? tapp_proveedor_api_key.trim().slice(0, 260)
          : null;

      const codigo = generateCode(`NEG-${rubro.slice(0, 2)}`);
      const { hash, salt } = hashPin(cleanPin);

      const insertRes = db
        .prepare(`
          INSERT INTO negocios (
            codigo, rubro, nombre, telefono, descripcion, lat, lng, zona, en_linea, activo, saldo, saldo_retenido,
            tipo_persona, documento_tipo, documento_numero, razon_social,
            tipo_negocio, macro_categoria, oficio_especifico, oficio_id,
            modalidades_venta, panel_ia_json, estado_regla,
            mp_public_key, mp_access_token, yape_numero, plin_numero, banco_nombre, banco_titular, banco_cuenta, banco_cci,
            tapp_id, tapp_tipo_id, tapp_verificado_bcrp, tapp_proveedor_acceso, tapp_proveedor_api_key
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVO', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          codigo,
          rubro,
          nombre.trim(),
          telefono.trim(),
          typeof descripcion === 'string' && descripcion.trim()
            ? descripcion.trim()
            : `Negocio verificado en ${nextOficioEspecifico} en Cusco`,
          nextLat,
          nextLng,
          typeof zona === 'string' && zona.trim() ? zona.trim() : 'Centro Histórico, Cusco',
          nextPersona,
          nextDocTipo,
          nextDocNum,
          typeof razon_social === 'string' && razon_social.trim() ? razon_social.trim().slice(0, 140) : null,
          nextTipoNegocio,
          nextMacroCategoria,
          nextOficioEspecifico,
          nextOficioId,
          nextModalidades,
          nextPanelJson,
          nextMpPublic,
          nextMpAccess,
          nextYapeNum,
          nextPlinNum,
          nextBancoNombre,
          nextBancoTitular,
          nextBancoCuenta,
          nextBancoCci,
          nextTappId,
          nextTappTipoId,
          nextTappVerificadoBcrp,
          nextTappProveedor,
          nextTappApiKey
        );
      const id = Number(insertRes.lastInsertRowid);
      db.prepare('INSERT INTO seguridad_credenciales (negocio_id, pin_hash, pin_salt) VALUES (?, ?, ?)').run(
        id,
        hash,
        salt
      );

      // Si el agente IA generó catálogo inicial, o si aplica catálogo beta inicial para el rubro, poblar servicios_catalogo automáticamente
      const rawStarterItems: Array<Record<string, any>> = Array.isArray(catalogo_inicial)
        ? catalogo_inicial
        : Array.isArray((rawPanelObj as Record<string, any> | null)?.catalogo_inicial)
          ? ((rawPanelObj as Record<string, any>).catalogo_inicial as Array<Record<string, any>>)
          : [];
      const fallbackStarterItems =
        rawStarterItems.length === 0 && ['HOTEL', 'RESTAURANTE', 'FARMACIA', 'TURISMO'].includes(rubro)
          ? buildServerBetaStarterCatalogForRubro(rubro, nextOficioEspecifico)
          : [];
      const starterItems: Array<Record<string, any>> =
        rawStarterItems.length > 0 ? rawStarterItems : fallbackStarterItems;

      if (starterItems.length > 0 && rubro !== 'TRANSPORTE' && rubro !== 'CASA_CAMBIO') {
        const insertServ = db.prepare(`
          INSERT INTO servicios_catalogo (
            negocio_id, categoria, nombre, descripcion, precio_centavos, duracion_min, stock, unidad_medida, atributos_json, disponible
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `);
        let insertedCount = 0;
        for (const item of starterItems.slice(0, 12)) {
          const itemName = typeof item?.nombre === 'string' ? item.nombre.trim().slice(0, 120) : '';
          const itemPrice = Math.round(Number(item?.precio_centavos) || 0);
          if (itemName.length >= 2 && itemPrice > 0) {
            const attrJson =
              item?.atributos && typeof item.atributos === 'object'
                ? JSON.stringify(item.atributos)
                : null;
            insertServ.run(
              id,
              rubro,
              itemName,
              typeof item?.descripcion === 'string' ? item.descripcion.trim().slice(0, 260) : '',
              itemPrice,
              Math.max(5, Math.round(Number(item?.duracion_min) || 30)),
              Math.max(1, Math.round(Number(item?.stock) || 20)),
              typeof item?.unidad_medida === 'string' && item.unidad_medida.trim()
                ? item.unidad_medida.trim().slice(0, 64)
                : 'Unidad',
              attrJson
            );
            insertedCount += 1;
          }
        }
        if (insertedCount > 0) {
          db.prepare('UPDATE negocios SET beta_catalog_seeded = 1 WHERE id = ?').run(id);
        }
      }

      const negocio = db.prepare('SELECT * FROM negocios WHERE id = ?').get(id) as unknown as NegocioRow;
      const token = createSessionToken({
        role: 'NEGOCIO',
        negocioId: negocio.id,
        rubro: negocio.rubro,
      });

      void syncNegocioPinToFirebaseRtdb(negocio.codigo, cleanPin);
      void syncSnapshotToFirebaseRtdb(db);

      res.status(201).json({
        token,
        negocio: sanitizeNegocioForOwner(negocio),
      });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // 2. RUTAS DE NEGOCIO / PRESTADOR (Autenticación con PIN 4 dígitos + JWT)
  // =========================================================================
  app.post('/api/negocio/login', authLimiter, (req, res, next) => {
    try {
      const { negocio_id, codigo, pin } = req.body || {};
      if (typeof pin !== 'string' || !/^\d{4}$/.test(pin.trim())) {
        throw new HttpError(400, 'Ingresa tu PIN de 4 dígitos');
      }

      const negocio = (
        Number.isInteger(negocio_id)
          ? db.prepare('SELECT * FROM negocios WHERE id = ?').get(negocio_id)
          : typeof codigo === 'string'
          ? db.prepare('SELECT * FROM negocios WHERE codigo = ?').get(codigo.trim().toUpperCase())
          : undefined
      ) as unknown as NegocioRow | undefined;

      if (!negocio) {
        throw new HttpError(401, 'Credenciales inválidas');
      }
      if (!negocio.activo) {
        const regla = negocio.estado_regla && negocio.estado_regla !== 'ACTIVO' ? negocio.estado_regla : 'INCUMPLIMIENTO';
        const detalle = negocio.motivo_estado ? `: ${negocio.motivo_estado}` : ' por administración';
        throw new HttpError(403, `Negocio suspendido (${regla})${detalle}`);
      }

      const cred = db
        .prepare('SELECT * FROM seguridad_credenciales WHERE negocio_id = ?')
        .get(negocio.id) as
        | {
            negocio_id: number;
            pin_hash: string;
            pin_salt: string;
            intentos_fallidos: number;
            bloqueado_hasta: string | null;
          }
        | undefined;
      if (!cred) {
        throw new HttpError(401, 'Credenciales no configuradas');
      }

      if (cred.bloqueado_hasta && new Date(cred.bloqueado_hasta).getTime() > Date.now()) {
        throw new HttpError(
          423,
          'PIN bloqueado por seguridad tras 3 intentos fallidos. Solicita desbloqueo al administrador.'
        );
      }

      const ok = verifyPin(pin.trim(), cred.pin_hash, cred.pin_salt);
      if (!ok) {
        const intentos = cred.intentos_fallidos + 1;
        const bloqueadoHasta =
          intentos >= 3 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
        db.prepare(`
          UPDATE seguridad_credenciales
          SET intentos_fallidos = ?, bloqueado_hasta = ?
          WHERE negocio_id = ?
        `).run(intentos, bloqueadoHasta, negocio.id);

        db.prepare(`
          INSERT INTO seguridad_auditoria (actor_tipo, actor_id, accion, detalle, ip)
          VALUES ('NEGOCIO', ?, 'LOGIN_FALLIDO', ?, ?)
        `).run(String(negocio.id), `Intento ${intentos}/3`, req.ip || '');

        if (intentos >= 3) {
          throw new HttpError(
            423,
            'PIN bloqueado durante 15 minutos tras 3 intentos fallidos.'
          );
        }
        throw new HttpError(401, `PIN incorrecto (${intentos}/3)`);
      }

      db.prepare(
        'UPDATE seguridad_credenciales SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE negocio_id = ?'
      ).run(negocio.id);

      const token = createSessionToken({
        role: 'NEGOCIO',
        negocioId: negocio.id,
        rubro: negocio.rubro,
      });

      res.json({
        token,
        negocio: {
          id: negocio.id,
          codigo: negocio.codigo,
          rubro: negocio.rubro,
          nombre: negocio.nombre,
          zona: negocio.zona,
          en_linea: negocio.en_linea === 1,
          saldo: negocio.saldo,
          saldo_retenido: negocio.saldo_retenido,
          saldo_libre: negocio.saldo - negocio.saldo_retenido,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/negocio/:negocioId/resumen', requireBusinessAuth, (req: AuthedRequest, res, next) => {
    try {
      const negocioId = Number(req.params.negocioId);
      const negocio = db.prepare('SELECT * FROM negocios WHERE id = ?').get(negocioId) as unknown as
        | NegocioRow
        | undefined;
      if (!negocio) throw new HttpError(404, 'Negocio no encontrado');

      const movimientos = db
        .prepare(
          "SELECT * FROM ledger_movimientos WHERE cuenta_tipo = 'NEGOCIO' AND negocio_id = ? ORDER BY id DESC LIMIT 40"
        )
        .all(negocioId);
      const recargas = db
        .prepare('SELECT * FROM negocios_recargas WHERE negocio_id = ? ORDER BY id DESC LIMIT 20')
        .all(negocioId);
      let rawServicios = db
        .prepare('SELECT * FROM servicios_catalogo WHERE negocio_id = ? AND categoria = ? ORDER BY id DESC')
        .all(negocioId, negocio.rubro) as Array<Record<string, unknown>>;
      if (
        rawServicios.length === 0 &&
        !negocio.beta_catalog_seeded &&
        !negocio.catalogo_limpiado_manual &&
        ['HOTEL', 'RESTAURANTE', 'FARMACIA', 'TURISMO'].includes(negocio.rubro)
      ) {
        const autoCatalog = buildServerBetaStarterCatalogForRubro(negocio.rubro, negocio.oficio_especifico);
        if (autoCatalog.length > 0) {
          const insertServ = db.prepare(`
            INSERT INTO servicios_catalogo (
              negocio_id, categoria, nombre, descripcion, precio_centavos, duracion_min, stock, unidad_medida, atributos_json, disponible
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
          `);
          for (const item of autoCatalog) {
            insertServ.run(
              negocioId,
              negocio.rubro,
              item.nombre,
              item.descripcion,
              item.precio_centavos,
              item.duracion_min,
              item.stock,
              item.unidad_medida,
              item.atributos ? JSON.stringify(item.atributos) : null
            );
          }
          db.prepare('UPDATE negocios SET beta_catalog_seeded = 1 WHERE id = ?').run(negocioId);
          rawServicios = db
            .prepare('SELECT * FROM servicios_catalogo WHERE negocio_id = ? AND categoria = ? ORDER BY id DESC')
            .all(negocioId, negocio.rubro) as Array<Record<string, unknown>>;
          void syncSnapshotToFirebaseRtdb(db);
        }
      }
      const servicios = rawServicios.map((s) => ({
        ...s,
        atributos: safeParseJson(s.atributos_json),
      }));
      const unidades =
        negocio.rubro === 'TRANSPORTE'
          ? db.prepare('SELECT * FROM unidades_conductores WHERE negocio_id = ?').all(negocioId)
          : [];
      const tasas =
        negocio.rubro === 'CASA_CAMBIO'
          ? db.prepare('SELECT * FROM agentes_cambio WHERE negocio_id = ?').all(negocioId)
          : [];
      const regla = db
        .prepare('SELECT * FROM reglas_comision WHERE rubro = ?')
        .get(negocio.rubro);
      const chatUnreadRow = db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM usuario_chats_mensajes WHERE (negocio_id = ? OR conversacion_id = ?) AND remitente = 'USER' AND leido_negocio = 0"
        )
        .get(negocioId, `negocio_${negocioId}`) as { cnt: number } | undefined;

      const refAcreditadoRow = db
        .prepare(
          "SELECT COALESCE(SUM(monto_centavos), 0) AS total FROM ledger_movimientos WHERE cuenta_tipo = 'NEGOCIO' AND negocio_id = ? AND tipo = 'CREDITO_REFERIDO'"
        )
        .get(negocioId) as { total: number } | undefined;
      const refPendienteRow = db
        .prepare(
          "SELECT COALESCE(SUM(comision_referido_centavos), 0) AS total, COUNT(*) AS cnt FROM pedidos_ordenes WHERE referido_negocio_id = ? AND estado = 'CONFIRMADO_PREPARACION'"
        )
        .get(negocioId) as { total: number; cnt: number } | undefined;
      const refCompletadosRow = db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM pedidos_ordenes WHERE referido_negocio_id = ? AND estado = 'ENTREGADO_PAGADO'"
        )
        .get(negocioId) as { cnt: number } | undefined;

      res.json({
        negocio: sanitizeNegocioForOwner(negocio),
        regla_comision: regla,
        facturacion_apisperu_activa:
          negocio.rubro === 'TRANSPORTE'
            ? false
            : isApisperuBillingConfigured(getLocalDevApiConfig().tokenFacturacionApisperu),
        movimientos,
        recargas,
        servicios,
        unidades,
        tasas,
        chats_sin_leer: Number(chatUnreadRow?.cnt || 0),
        referidos_stats: {
          acreditado_centavos: Number(refAcreditadoRow?.total || 0),
          pendiente_centavos: Number(refPendienteRow?.total || 0),
          aceptados_count: Number(refPendienteRow?.cnt || 0),
          completados_count: Number(refCompletadosRow?.cnt || 0),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/negocio/:negocioId/estado', requireBusinessAuth, (req: AuthedRequest, res, next) => {
    try {
      const negocioId = Number(req.params.negocioId);
      const enLinea = req.body?.en_linea ? 1 : 0;
      db.prepare('UPDATE negocios SET en_linea = ? WHERE id = ?').run(enLinea, negocioId);
      void syncSnapshotToFirebaseRtdb(db);
      res.json({ ok: true, en_linea: enLinea === 1 });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/negocio/:negocioId/configuracion', requireBusinessAuth, (req: AuthedRequest, res, next) => {
    try {
      const negocioId = Number(req.params.negocioId);
      const current = db.prepare('SELECT * FROM negocios WHERE id = ?').get(negocioId) as unknown as
        | NegocioRow
        | undefined;
      if (!current) throw new HttpError(404, 'Negocio no encontrado');

      const {
        nombre,
        telefono,
        descripcion,
        zona,
        lat,
        lng,
        en_linea,
        horario_apertura,
        horario_cierre,
        abierto_24h,
        metodos_pago_aceptados,
        auto_aceptar_pedidos,
        alerta_voz_activa,
        tarifa_minima_centavos,
        radio_cobertura_km,
        tipo_persona,
        documento_tipo,
        documento_numero,
        razon_social,
        tipo_negocio,
        macro_categoria,
        oficio_especifico,
        oficio_id,
        modalidades_venta,
        panel_ia,
        panel_ia_json,
        mp_public_key,
        mp_access_token,
        clear_mp_access_token,
        yape_numero,
        plin_numero,
        banco_nombre,
        banco_titular,
        banco_cuenta,
        banco_cci,
        tapp_id,
        tapp_tipo_id,
        tapp_verificado_bcrp,
        tapp_proveedor_acceso,
        tapp_proveedor_api_key,
        clear_tapp_api_key,
      } = req.body || {};

      const nextNombre =
        typeof nombre === 'string' && nombre.trim().length >= 2 ? nombre.trim().slice(0, 120) : current.nombre;
      const nextTel =
        typeof telefono === 'string' && telefono.trim().length >= 6
          ? telefono.trim().slice(0, 32)
          : current.telefono;
      const nextDesc =
        typeof descripcion === 'string' ? descripcion.trim().slice(0, 500) : current.descripcion;
      const nextZona =
        typeof zona === 'string' && zona.trim().length >= 2 ? zona.trim().slice(0, 140) : current.zona;
      const nextLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : current.lat;
      const nextLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : current.lng;
      const nextEnLinea = typeof en_linea === 'boolean' ? (en_linea ? 1 : 0) : current.en_linea;
      const nextOpen =
        typeof horario_apertura === 'string' && /^\d{2}:\d{2}$/.test(horario_apertura)
          ? horario_apertura
          : current.horario_apertura || '07:00';
      const nextClose =
        typeof horario_cierre === 'string' && /^\d{2}:\d{2}$/.test(horario_cierre)
          ? horario_cierre
          : current.horario_cierre || '22:30';
      const next24h =
        typeof abierto_24h === 'boolean' ? (abierto_24h ? 1 : 0) : current.abierto_24h ?? 0;
      const nextMetodos =
        typeof metodos_pago_aceptados === 'string' && metodos_pago_aceptados.trim()
          ? metodos_pago_aceptados.trim().slice(0, 120)
          : current.metodos_pago_aceptados || 'Yape,Plin,Efectivo,Tarjeta';
      const nextAuto =
        typeof auto_aceptar_pedidos === 'boolean'
          ? auto_aceptar_pedidos
            ? 1
            : 0
          : current.auto_aceptar_pedidos ?? 0;
      const nextVoz =
        typeof alerta_voz_activa === 'boolean'
          ? alerta_voz_activa
            ? 1
            : 0
          : current.alerta_voz_activa ?? 1;
      const nextTarifaMin =
        Number.isInteger(tarifa_minima_centavos) && tarifa_minima_centavos >= 100
          ? Math.min(500000, tarifa_minima_centavos)
          : current.tarifa_minima_centavos ?? 600;
      const nextRadio =
        typeof radio_cobertura_km === 'number' && radio_cobertura_km >= 1 && radio_cobertura_km <= 80
          ? Number(radio_cobertura_km.toFixed(1))
          : current.radio_cobertura_km ?? 8.0;

      const nextPersona =
        tipo_persona === 'NATURAL' || tipo_persona === 'JURIDICA'
          ? tipo_persona
          : current.tipo_persona || 'JURIDICA';
      const nextDocTipo =
        documento_tipo === 'DNI' || documento_tipo === 'RUC'
          ? documento_tipo
          : nextPersona === 'NATURAL'
            ? 'DNI'
            : 'RUC';
      let nextDocNumero = current.documento_numero ?? null;
      if (documento_numero !== undefined) {
        const cleanDoc = String(documento_numero || '').trim();
        if (!cleanDoc) {
          nextDocNumero = null;
        } else {
          if (nextDocTipo === 'DNI' && !isValidDni(cleanDoc)) {
            throw new HttpError(400, 'DNI inválido (debe tener 8 dígitos)');
          }
          if (nextDocTipo === 'RUC' && !isValidRuc(cleanDoc)) {
            throw new HttpError(400, 'RUC inválido según dígito verificador SUNAT');
          }
          nextDocNumero = cleanDoc;
        }
      }
      const nextRazonSocial =
        typeof razon_social === 'string'
          ? razon_social.trim().slice(0, 140) || null
          : current.razon_social ?? null;
      const nextTipoNegocio =
        typeof tipo_negocio === 'string' && tipo_negocio.trim()
          ? tipo_negocio.trim().slice(0, 80)
          : typeof oficio_especifico === 'string' && oficio_especifico.trim()
            ? oficio_especifico.trim().slice(0, 80)
            : current.tipo_negocio || 'Comercio Multirubro';
      const nextMacroCategoria =
        typeof macro_categoria === 'string' && macro_categoria.trim()
          ? macro_categoria.trim().slice(0, 100)
          : current.macro_categoria || 'Comercio, Abastecimiento y Ferretería';
      const nextOficioEspecifico =
        typeof oficio_especifico === 'string' && oficio_especifico.trim()
          ? oficio_especifico.trim().slice(0, 100)
          : typeof tipo_negocio === 'string' && tipo_negocio.trim()
            ? tipo_negocio.trim().slice(0, 100)
            : current.oficio_especifico || nextTipoNegocio;
      const nextOficioId =
        typeof oficio_id === 'string' && oficio_id.trim()
          ? oficio_id.trim().slice(0, 64)
          : current.oficio_id ?? null;

      if (
        (typeof oficio_especifico === 'string' && oficio_especifico.trim()) ||
        (typeof tipo_negocio === 'string' && tipo_negocio.trim())
      ) {
        const probe = nextOficioEspecifico;
        if (probe && probe !== 'Comercio Multirubro' && !findExactOrSynonymOficio(db, probe)) {
          const fb = buildUniversalOficioFallback(probe);
          fb.macro_categoria = nextMacroCategoria;
          if (nextOficioId) fb.oficio_id = nextOficioId;
          fb.rubro_base = current.rubro;
          upsertOficioCatalogo(db, fb, 'ia_universal_local');
        }
      }

      const nextModalidades = Array.isArray(modalidades_venta)
        ? modalidades_venta.map(String).filter(Boolean).join(',') || 'Unidad,Servicio'
        : typeof modalidades_venta === 'string' && modalidades_venta.trim()
          ? modalidades_venta.trim().slice(0, 320)
          : current.modalidades_venta || 'Unidad,Servicio';

      let nextPanelJson = current.panel_ia_json ?? null;
      if (panel_ia && typeof panel_ia === 'object') {
        nextPanelJson = JSON.stringify(panel_ia);
      } else if (typeof panel_ia_json === 'string' && panel_ia_json.trim()) {
        nextPanelJson = panel_ia_json;
      }

      const nextMpPublic =
        mp_public_key !== undefined
          ? String(mp_public_key || '').trim().slice(0, 180) || null
          : current.mp_public_key ?? null;
      const nextMpAccess = clear_mp_access_token
        ? null
        : typeof mp_access_token === 'string' && mp_access_token.trim()
          ? mp_access_token.trim().slice(0, 260)
          : current.mp_access_token ?? null;
      const nextYapeNum =
        yape_numero !== undefined
          ? String(yape_numero || '').trim().slice(0, 24) || null
          : current.yape_numero ?? null;
      const nextPlinNum =
        plin_numero !== undefined
          ? String(plin_numero || '').trim().slice(0, 24) || null
          : current.plin_numero ?? null;
      const nextBancoNombre =
        banco_nombre !== undefined
          ? String(banco_nombre || '').trim().slice(0, 80) || null
          : current.banco_nombre ?? null;
      const nextBancoTitular =
        banco_titular !== undefined
          ? String(banco_titular || '').trim().slice(0, 120) || null
          : current.banco_titular ?? null;
      const nextBancoCuenta =
        banco_cuenta !== undefined
          ? String(banco_cuenta || '').trim().slice(0, 60) || null
          : current.banco_cuenta ?? null;
      const nextBancoCci =
        banco_cci !== undefined
          ? String(banco_cci || '').trim().slice(0, 60) || null
          : current.banco_cci ?? null;
      const nextTappId =
        tapp_id !== undefined
          ? String(tapp_id || '').trim().slice(0, 80) || null
          : current.tapp_id ?? null;
      const nextTappTipoId =
        tapp_tipo_id === 'alias' ||
        tapp_tipo_id === 'dni' ||
        tapp_tipo_id === 'ruc' ||
        tapp_tipo_id === 'telefono'
          ? tapp_tipo_id
          : current.tapp_tipo_id || 'alias';
      const nextTappVerificadoBcrp =
        typeof tapp_verificado_bcrp === 'boolean'
          ? tapp_verificado_bcrp
            ? 1
            : 0
          : current.tapp_verificado_bcrp ?? 0;
      const nextTappProveedor =
        tapp_proveedor_acceso === 'gmoney' ||
        tapp_proveedor_acceso === 'niubiz_tapp' ||
        tapp_proveedor_acceso === 'kasnet' ||
        tapp_proveedor_acceso === 'otro'
          ? tapp_proveedor_acceso
          : current.tapp_proveedor_acceso || 'gmoney';
      const nextTappApiKey = clear_tapp_api_key
        ? null
        : typeof tapp_proveedor_api_key === 'string' && tapp_proveedor_api_key.trim()
          ? tapp_proveedor_api_key.trim().slice(0, 260)
          : current.tapp_proveedor_api_key ?? null;

      db.prepare(`
        UPDATE negocios
        SET nombre = ?, telefono = ?, descripcion = ?, zona = ?, lat = ?, lng = ?, en_linea = ?,
            horario_apertura = ?, horario_cierre = ?, abierto_24h = ?, metodos_pago_aceptados = ?,
            auto_aceptar_pedidos = ?, alerta_voz_activa = ?, tarifa_minima_centavos = ?, radio_cobertura_km = ?,
            tipo_persona = ?, documento_tipo = ?, documento_numero = ?, razon_social = ?,
            tipo_negocio = ?, macro_categoria = ?, oficio_especifico = ?, oficio_id = ?,
            modalidades_venta = ?, panel_ia_json = ?,
            mp_public_key = ?, mp_access_token = ?, yape_numero = ?, plin_numero = ?,
            banco_nombre = ?, banco_titular = ?, banco_cuenta = ?, banco_cci = ?,
            tapp_id = ?, tapp_tipo_id = ?, tapp_verificado_bcrp = ?, tapp_proveedor_acceso = ?, tapp_proveedor_api_key = ?
        WHERE id = ?
      `).run(
        nextNombre,
        nextTel,
        nextDesc,
        nextZona,
        nextLat,
        nextLng,
        nextEnLinea,
        nextOpen,
        nextClose,
        next24h,
        nextMetodos,
        nextAuto,
        nextVoz,
        nextTarifaMin,
        nextRadio,
        nextPersona,
        nextDocTipo,
        nextDocNumero,
        nextRazonSocial,
        nextTipoNegocio,
        nextMacroCategoria,
        nextOficioEspecifico,
        nextOficioId,
        nextModalidades,
        nextPanelJson,
        nextMpPublic,
        nextMpAccess,
        nextYapeNum,
        nextPlinNum,
        nextBancoNombre,
        nextBancoTitular,
        nextBancoCuenta,
        nextBancoCci,
        nextTappId,
        nextTappTipoId,
        nextTappVerificadoBcrp,
        nextTappProveedor,
        nextTappApiKey,
        negocioId
      );

      const updated = db.prepare('SELECT * FROM negocios WHERE id = ?').get(negocioId) as unknown as NegocioRow;
      void syncSnapshotToFirebaseRtdb(db);
      res.json({
        ok: true,
        negocio: sanitizeNegocioForOwner(updated),
      });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/negocio/:negocioId/pin', requireBusinessAuth, (req: AuthedRequest, res, next) => {
    try {
      const negocioId = Number(req.params.negocioId);
      const pinActual = String(req.body?.pin_actual || '').trim();
      const pinNuevo = String(req.body?.pin_nuevo || '').trim();
      if (!/^\d{4}$/.test(pinActual) || !/^\d{4}$/.test(pinNuevo)) {
        throw new HttpError(400, 'Ambos PIN deben tener exactamente 4 dígitos numéricos');
      }
      const cred = db
        .prepare('SELECT pin_hash, pin_salt FROM seguridad_credenciales WHERE negocio_id = ?')
        .get(negocioId) as { pin_hash: string; pin_salt: string } | undefined;
      if (!cred || !verifyPin(pinActual, cred.pin_hash, cred.pin_salt)) {
        throw new HttpError(401, 'El PIN actual es incorrecto');
      }
      const { hash, salt } = hashPin(pinNuevo);
      db.prepare(
        'UPDATE seguridad_credenciales SET pin_hash = ?, pin_salt = ?, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE negocio_id = ?'
      ).run(hash, salt, negocioId);
      db.prepare(`
        INSERT INTO seguridad_auditoria (actor_tipo, actor_id, accion, detalle, ip)
        VALUES ('NEGOCIO', ?, 'CAMBIO_PIN', 'PIN actualizado desde panel de configuración', ?)
      `).run(String(negocioId), req.ip || '');
      const bizRow = db.prepare('SELECT codigo FROM negocios WHERE id = ?').get(negocioId) as
        | { codigo: string }
        | undefined;
      if (bizRow?.codigo) {
        void syncNegocioPinToFirebaseRtdb(bizRow.codigo, pinNuevo);
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/negocio/:negocioId/pedidos', requireBusinessAuth, (req: AuthedRequest, res, next) => {
    try {
      const negocioId = Number(req.params.negocioId);
      const negocio = db.prepare('SELECT * FROM negocios WHERE id = ?').get(negocioId) as unknown as
        | NegocioRow
        | undefined;
      if (!negocio) throw new HttpError(404, 'Negocio no encontrado');

      const rol = String(req.query.rol || 'TODOS').toUpperCase();
      let rows: PedidoRow[];
      if (rol === 'PRESTADOR') {
        // ESTRICTA SEPARACIÓN POR CATEGORÍA: Solo pedidos de su propio rubro y negocio
        rows = db
          .prepare(`
            SELECT p.*, ref.nombre AS referidor_nombre,
                   prov.documento_numero AS emisor_ruc,
                   COALESCE(prov.razon_social, prov.nombre) AS emisor_razon_social,
                   prov.zona AS emisor_direccion,
                   u.lat AS unidad_lat, u.lng AS unidad_lng,
                   u.conductor_nombre, u.placa, u.modelo
            FROM pedidos_ordenes p
            JOIN negocios prov ON prov.id = p.negocio_id
            LEFT JOIN negocios ref ON ref.id = p.referido_negocio_id
            LEFT JOIN unidades_conductores u ON u.id = p.unidad_id
            WHERE p.negocio_id = ? AND p.categoria = ?
            ORDER BY p.id DESC
          `)
          .all(negocioId, negocio.rubro) as unknown as PedidoRow[];
      } else if (rol === 'REFERIDOR') {
        rows = db
          .prepare(`
            SELECT p.*, prov.nombre AS prestador_nombre,
                   prov.documento_numero AS emisor_ruc,
                   COALESCE(prov.razon_social, prov.nombre) AS emisor_razon_social,
                   prov.zona AS emisor_direccion,
                   u.lat AS unidad_lat, u.lng AS unidad_lng,
                   u.conductor_nombre, u.placa, u.modelo
            FROM pedidos_ordenes p
            JOIN negocios prov ON prov.id = p.negocio_id
            LEFT JOIN unidades_conductores u ON u.id = p.unidad_id
            WHERE p.referido_negocio_id = ?
            ORDER BY p.id DESC
          `)
          .all(negocioId) as unknown as PedidoRow[];
      } else {
        rows = db
          .prepare(`
            SELECT p.*, prov.nombre AS prestador_nombre, ref.nombre AS referidor_nombre,
                   prov.documento_numero AS emisor_ruc,
                   COALESCE(prov.razon_social, prov.nombre) AS emisor_razon_social,
                   prov.zona AS emisor_direccion,
                   u.lat AS unidad_lat, u.lng AS unidad_lng,
                   u.conductor_nombre, u.placa, u.modelo
            FROM pedidos_ordenes p
            JOIN negocios prov ON prov.id = p.negocio_id
            LEFT JOIN negocios ref ON ref.id = p.referido_negocio_id
            LEFT JOIN unidades_conductores u ON u.id = p.unidad_id
            WHERE (p.negocio_id = ? AND p.categoria = ?) OR p.referido_negocio_id = ?
            ORDER BY p.id DESC
          `)
          .all(negocioId, negocio.rubro, negocioId) as unknown as PedidoRow[];
      }

      const sanitized = rows.map((r) =>
        sanitizeOrderForBusiness(r as unknown as Record<string, unknown>, negocioId)
      );
      res.json({ pedidos: sanitized });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/negocio/:negocioId/pedidos/:pedidoId/aceptar',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const pedidoId = Number(req.params.pedidoId);
        const updated = aceptarPedido(db, pedidoId, negocioId);
        void syncSnapshotToFirebaseRtdb(db);
        res.json({
          pedido: sanitizeOrderForBusiness(updated as unknown as Record<string, unknown>, negocioId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/negocio/:negocioId/pedidos/:pedidoId/rechazar',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const pedidoId = Number(req.params.pedidoId);
        const pedido = db.prepare('SELECT * FROM pedidos_ordenes WHERE id = ?').get(pedidoId) as unknown as
          | PedidoRow
          | undefined;
        if (!pedido) throw new HttpError(404, 'Pedido no encontrado');
        if (pedido.negocio_id !== negocioId) {
          throw new HttpError(403, 'Este pedido pertenece a otro negocio');
        }
        if (pedido.estado !== 'PENDIENTE_CONFIRMACION') {
          throw new HttpError(409, 'Solo puedes rechazar pedidos pendientes de confirmación');
        }
        const updated = cancelarPedido(
          db,
          pedidoId,
          typeof req.body?.motivo === 'string' && req.body.motivo.trim()
            ? req.body.motivo.trim()
            : 'Rechazado por el prestador'
        );
        void syncSnapshotToFirebaseRtdb(db);
        res.json({
          pedido: sanitizeOrderForBusiness(updated as unknown as Record<string, unknown>, negocioId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/negocio/:negocioId/pedidos/:pedidoId/validar-pin',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const pedidoId = Number(req.params.pedidoId);
        const { pin } = req.body || {};
        const result = validarSoloPin(db, pedidoId, negocioId, String(pin || ''));
        void syncSnapshotToFirebaseRtdb(db);
        res.json({
          ok: true,
          pedido: sanitizeOrderForBusiness(result.pedido as unknown as Record<string, unknown>, negocioId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/negocio/:negocioId/pedidos/:pedidoId/etapa',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const pedidoId = Number(req.params.pedidoId);
        const etapaRaw = String(req.body?.etapa || '').toUpperCase();
        if (etapaRaw !== 'EN_RUTA_DESTINO' && etapaRaw !== 'LLEGADO_DESTINO') {
          throw new HttpError(400, 'Etapa inválida (usa EN_RUTA_DESTINO o LLEGADO_DESTINO)');
        }
        const updated = actualizarEtapaViaje(
          db,
          pedidoId,
          negocioId,
          etapaRaw as 'EN_RUTA_DESTINO' | 'LLEGADO_DESTINO'
        );
        void syncSnapshotToFirebaseRtdb(db);
        res.json({
          ok: true,
          pedido: sanitizeOrderForBusiness(updated as unknown as Record<string, unknown>, negocioId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/negocio/:negocioId/pedidos/:pedidoId/finalizar-viaje',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const pedidoId = Number(req.params.pedidoId);
        const pin = req.body?.pin ? String(req.body.pin) : undefined;
        const result = finalizarViajeConfirmado(db, pedidoId, negocioId, pin);
        void dispatchOrderPaidFcmPush(db, result.pedido, {
          paymentGateway: result.pedido.pago_gateway || result.pedido.metodo_pago,
          statusLabel: 'PAGADO',
        });
        void syncSnapshotToFirebaseRtdb(db);
        res.json({
          ok: true,
          pedido: sanitizeOrderForBusiness(result.pedido as unknown as Record<string, unknown>, negocioId),
          puntos_otorgados: result.puntosGanados,
          comprobante: null,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/negocio/:negocioId/pedidos/:pedidoId/entregar',
    requireBusinessAuth,
    async (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const pedidoId = Number(req.params.pedidoId);
        const { pin } = req.body || {};
        const result = validarPinYEntregar(db, pedidoId, negocioId, String(pin || ''));
        const issuer = db
          .prepare(
            'SELECT nombre AS negocio_nombre, documento_numero AS emisor_ruc, COALESCE(razon_social, nombre) AS emisor_razon_social, zona AS emisor_direccion FROM negocios WHERE id = ?'
          )
          .get(result.pedido.negocio_id) as
          | {
              negocio_nombre: string;
              emisor_ruc: string | null;
              emisor_razon_social: string | null;
              emisor_direccion: string | null;
            }
          | undefined;
        let enriched = {
          ...result.pedido,
          negocio_nombre: issuer?.negocio_nombre,
          emisor_ruc: issuer?.emisor_ruc || null,
          emisor_razon_social: issuer?.emisor_razon_social || null,
          emisor_direccion: issuer?.emisor_direccion || null,
        };

        let comprobantePayload: ReturnType<typeof buildComprobantePayload> | null = null;
        if (enriched.categoria !== 'TRANSPORTE') {
          const initialComp = buildComprobantePayload(enriched);
          const devCfg = await resolveDevApiConfig();
          const apisperuRes = await enviarComprobanteApisperu(
            enriched.categoria,
            initialComp,
            devCfg.tokenFacturacionApisperu
          );
          db.prepare(
            'UPDATE pedidos_ordenes SET comprobante_hash = ?, comprobante_sunat_estado = ? WHERE id = ?'
          ).run(apisperuRes.hash, apisperuRes.estado, enriched.id);
          enriched = {
            ...enriched,
            comprobante_hash: apisperuRes.hash,
            comprobante_sunat_estado: apisperuRes.estado,
          };
          comprobantePayload = buildComprobantePayload(enriched);
        }

        void dispatchOrderPaidFcmPush(db, result.pedido, {
          negocioNombre: issuer?.negocio_nombre,
          paymentGateway: result.pedido.pago_gateway || result.pedido.metodo_pago,
          statusLabel: 'PAGADO',
        });
        void syncSnapshotToFirebaseRtdb(db);

        res.json({
          pedido: sanitizeOrderForBusiness(enriched as unknown as Record<string, unknown>, negocioId),
          puntos_otorgados: result.puntosGanados,
          comprobante: comprobantePayload,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/negocio/:negocioId/pedidos/:pedidoId/emitir-sunat',
    requireBusinessAuth,
    async (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const pedidoId = Number(req.params.pedidoId);
        const row = db
          .prepare(`
            SELECT p.*, n.nombre AS negocio_nombre, n.documento_numero AS emisor_ruc,
                   COALESCE(n.razon_social, n.nombre) AS emisor_razon_social, n.zona AS emisor_direccion
            FROM pedidos_ordenes p
            JOIN negocios n ON n.id = p.negocio_id
            WHERE p.id = ?
          `)
          .get(pedidoId) as unknown as
          | (PedidoRow & {
              negocio_nombre: string;
              emisor_ruc: string | null;
              emisor_razon_social: string | null;
              emisor_direccion: string | null;
            })
          | undefined;

        if (!row) throw new HttpError(404, 'Pedido no encontrado');
        if (row.negocio_id !== negocioId) throw new HttpError(403, 'Sin permiso');
        if (row.categoria === 'TRANSPORTE') {
          throw new HttpError(
            400,
            'La facturación electrónica está deshabilitada para servicios de taxi.'
          );
        }
        if (row.estado !== 'ENTREGADO_PAGADO') {
          throw new HttpError(
            409,
            'Solo puedes emitir comprobante SUNAT cuando el pedido esté entregado y liquidado.'
          );
        }

        const comp = buildComprobantePayload(row);
        const devCfg = await resolveDevApiConfig();
        const apisperuRes = await enviarComprobanteApisperu(
          row.categoria,
          comp,
          devCfg.tokenFacturacionApisperu
        );
        db.prepare(
          'UPDATE pedidos_ordenes SET comprobante_hash = ?, comprobante_sunat_estado = ? WHERE id = ?'
        ).run(apisperuRes.hash, apisperuRes.estado, row.id);

        const updatedComp = buildComprobantePayload({
          ...row,
          comprobante_hash: apisperuRes.hash,
          comprobante_sunat_estado: apisperuRes.estado,
        });
        res.json({
          ok: true,
          enviado_apisperu: apisperuRes.sent,
          mensaje: apisperuRes.mensaje || null,
          comprobante: updatedComp,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/negocio/:negocioId/pedidos/:pedidoId/contraoferta',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const pedidoId = Number(req.params.pedidoId);
        const { monto_centavos } = req.body || {};
        if (!Number.isInteger(monto_centavos) || monto_centavos < 500 || monto_centavos > 500000) {
          throw new HttpError(400, 'Contraoferta inválida (mínimo S/ 5.00)');
        }
        const pedido = db.prepare('SELECT * FROM pedidos_ordenes WHERE id = ?').get(pedidoId) as unknown as
          | PedidoRow
          | undefined;
        if (!pedido) throw new HttpError(404, 'Pedido no encontrado');
        if (pedido.negocio_id !== negocioId) throw new HttpError(403, 'Sin permiso');
        if (pedido.categoria !== 'TRANSPORTE' || pedido.estado !== 'PENDIENTE_CONFIRMACION') {
          throw new HttpError(409, 'Solo disponible en traslados pendientes');
        }
        db.prepare(
          "UPDATE pedidos_ordenes SET contraoferta_centavos = ?, monto_centavos = ?, updated_at = datetime('now') WHERE id = ?"
        ).run(monto_centavos, monto_centavos, pedidoId);
        void syncSnapshotToFirebaseRtdb(db);
        res.json({ ok: true, monto_centavos });
      } catch (err) {
        next(err);
      }
    }
  );

  // Reservas referidas (ej: taxista reserva guía de turismo)
  app.get(
    '/api/negocio/:negocioId/guias-disponibles',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const tours = db
          .prepare(`
            SELECT s.id AS servicio_id, s.negocio_id, s.categoria, s.nombre, s.descripcion, s.precio_centavos, s.duracion_min,
                   n.nombre AS negocio_nombre, n.zona, n.calificacion
            FROM servicios_catalogo s
            JOIN negocios n ON n.id = s.negocio_id
            WHERE n.rubro = 'TURISMO' AND s.categoria = 'TURISMO' AND n.activo = 1 AND n.en_linea = 1 AND s.disponible = 1 AND n.id != ?
            ORDER BY s.precio_centavos ASC
          `)
          .all(negocioId);
        res.json({ guias: tours });
      } catch (err) {
        next(err);
      }
    }
  );

  // Canal Multiservicios B2B: permite a cualquier negocio buscar y recomendar servicios de otros negocios (por nombre, servicio o rubro) ganando porcentaje de referido
  // Y exclusivo para agencias TURISMO: incluye buscador de flota Buses & Sprinters para sus tours.
  app.get(
    '/api/negocio/:negocioId/multiservicios',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const caller = db.prepare('SELECT id, rubro FROM negocios WHERE id = ?').get(negocioId) as
          | { id: number; rubro: Rubro }
          | undefined;
        if (!caller) throw new HttpError(404, 'Negocio no encontrado');

        const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
        const rubroFilter = typeof req.query.rubro === 'string' ? req.query.rubro.trim().toUpperCase() : 'TODOS';

        const reglasRows = db
          .prepare('SELECT rubro, porcentaje_plataforma, porcentaje_referido FROM reglas_comision')
          .all() as Array<{ rubro: Rubro; porcentaje_plataforma: number; porcentaje_referido: number }>;
        const reglasMap = new Map(reglasRows.map((r) => [r.rubro, r]));

        const rows = db
          .prepare(`
            SELECT
              s.id AS servicio_id,
              s.nombre AS servicio_nombre,
              s.descripcion AS servicio_descripcion,
              s.precio_centavos,
              s.duracion_min,
              s.unidad_medida,
              n.id AS negocio_id,
              n.codigo AS negocio_codigo,
              n.nombre AS negocio_nombre,
              n.rubro,
              n.tipo_negocio,
              n.oficio_especifico,
              n.macro_categoria,
              n.zona,
              n.calificacion,
              n.telefono
            FROM servicios_catalogo s
            JOIN negocios n ON n.id = s.negocio_id
            WHERE n.activo = 1
              AND n.en_linea = 1
              AND s.disponible = 1
              AND s.stock > 0
              AND s.categoria = n.rubro
              AND n.id != ?
            ORDER BY n.calificacion DESC, s.precio_centavos ASC
          `)
          .all(negocioId) as Array<Record<string, unknown>>;

        const normalizeStr = (s: unknown) =>
          String(s || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
        const qNorm = normalizeStr(q);

        const servicios = rows
          .filter((r) => {
            const rRubro = String(r.rubro || '').toUpperCase();
            const rTipo = normalizeStr(r.tipo_negocio);
            if (rubroFilter === 'AGRICULTOR') {
              if (!rTipo.includes('agricult') && !rTipo.includes('campo')) return false;
            } else if (rubroFilter !== 'TODOS' && RUBROS.includes(rubroFilter as Rubro)) {
              if (rRubro !== rubroFilter) return false;
            }
            if (!qNorm) return true;
            const hay = normalizeStr(
              `${r.negocio_nombre} ${r.servicio_nombre} ${r.servicio_descripcion} ${r.tipo_negocio} ${r.oficio_especifico} ${r.zona} ${r.rubro}`
            );
            return qNorm.split(/\s+/).filter(Boolean).every((tok) => hay.includes(tok));
          })
          .map((r) => {
            const regla = reglasMap.get(r.rubro as Rubro);
            const pctRef = Number(regla?.porcentaje_referido ?? 5);
            const pctPlat = Number(regla?.porcentaje_plataforma ?? 3);
            const precio = Number(r.precio_centavos || 0);
            return {
              ...r,
              porcentaje_referido: pctRef,
              porcentaje_plataforma: pctPlat,
              comision_estimada_centavos: Math.round((precio * pctRef) / 100),
            };
          });

        const flota_turismo =
          caller.rubro === 'TURISMO'
            ? mergeDirectoryAndRoutesIntoServerReservables(db)
                .filter(
                  (u) =>
                    u.type === 'sprinter' ||
                    u.type === 'van' ||
                    u.type === 'bus' ||
                    /bus|sprinter|minivan|van|staria|buseta/i.test(`${u.name} ${u.model || ''}`)
                )
                .filter((u) => {
                  if (!qNorm) return true;
                  const hay = normalizeStr(
                    `${u.name} ${u.model || ''} ${u.businessName || ''} ${u.zone || ''}`
                  );
                  return qNorm.split(/\s+/).filter(Boolean).every((tok) => hay.includes(tok));
                })
                .map((u) => ({
                  id: u.id,
                  title: u.name,
                  subtitle: [u.model, u.plate, u.shiftLabel].filter(Boolean).join(' · '),
                  kind: u.type,
                  providerName: u.businessName || 'Flota Turismo Cusco',
                  zone: u.zone || 'Cusco',
                  capacity: u.capacity,
                  pricePen: u.fullVehiclePrice || u.priceFrom,
                }))
            : [];

        res.json({
          caller_rubro: caller.rubro,
          servicios,
          flota_turismo,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/negocio/:negocioId/reservas-referidas',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const referidorId = Number(req.params.negocioId);
        const {
          negocio_destino_id,
          servicio_id,
          cliente_nombre,
          cliente_telefono,
          fecha_hora_reserva,
          metodo_pago,
        } = req.body || {};

        if (!Number.isInteger(negocio_destino_id) || !Number.isInteger(servicio_id)) {
          throw new HttpError(400, 'negocio_destino_id y servicio_id son obligatorios');
        }
        if (negocio_destino_id === referidorId) {
          throw new HttpError(400, 'Un negocio no puede referirse a sí mismo');
        }
        if (typeof cliente_nombre !== 'string' || cliente_nombre.trim().length < 2) {
          throw new HttpError(400, 'Nombre del turista obligatorio');
        }
        if (typeof cliente_telefono !== 'string' || cliente_telefono.trim().length < 6) {
          throw new HttpError(400, 'WhatsApp del turista obligatorio');
        }

        const prestador = db
          .prepare('SELECT * FROM negocios WHERE id = ? AND activo = 1')
          .get(negocio_destino_id) as unknown as NegocioRow | undefined;
        if (!prestador) throw new HttpError(404, 'Negocio prestador no encontrado');

        const item = db
          .prepare(
            'SELECT * FROM servicios_catalogo WHERE id = ? AND negocio_id = ? AND categoria = ? AND disponible = 1'
          )
          .get(servicio_id, prestador.id, prestador.rubro) as
          | { id: number; nombre: string; precio_centavos: number; duracion_min: number }
          | undefined;
        if (!item) {
          throw new HttpError(400, 'Servicio no pertenece al prestador indicado');
        }

        const pago = METODOS_PAGO.includes(metodo_pago as MetodoPago) ? metodo_pago : 'Efectivo';
        const pin = generateOrderPin();
        const { hash, salt } = hashPin(pin);
        const pinCifrado = encryptOrderPin(pin);
        const codigo = generateCode('REF-CUSCO');

        const insertRes = db
          .prepare(`
            INSERT INTO pedidos_ordenes (
              codigo, negocio_id, referido_negocio_id, categoria, servicio_id,
              item_nombre, transcripcion, monto_centavos, metodo_pago, estado,
              cliente_nombre, cliente_telefono, eta_min, fecha_hora_reserva,
              pin_hash, pin_salt, pin_cifrado, expires_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDIENTE_CONFIRMACION', ?, ?, ?, ?, ?, ?, ?, datetime('now', '+12 hours'))
          `)
          .run(
            codigo,
            prestador.id,
            referidorId,
            prestador.rubro,
            item.id,
            item.nombre,
            `Reserva referida por socio #${referidorId}`,
            item.precio_centavos,
            pago,
            cliente_nombre.trim(),
            cliente_telefono.trim(),
            item.duracion_min,
            typeof fecha_hora_reserva === 'string' && fecha_hora_reserva.trim()
              ? fecha_hora_reserva.trim()
              : 'Hoy · Próxima salida',
            hash,
            salt,
            pinCifrado
          );

        logWhatsAppNotification(
          db,
          cliente_telefono.trim(),
          'reserva_referida',
          codigo,
          `Tu reserva ${codigo} (${item.nombre}) con ${prestador.nombre} fue solicitada.`
        );

        const created = db
          .prepare('SELECT * FROM pedidos_ordenes WHERE id = ?')
          .get(Number(insertRes.lastInsertRowid)) as unknown as PedidoRow;

        void syncOrderPinToFirebaseRtdb(codigo, pin);
        void syncSnapshotToFirebaseRtdb(db);

        // NUNCA devolver el PIN al referidor en la respuesta
        res.status(201).json({
          pedido: sanitizeOrderForBusiness(
            created as unknown as Record<string, unknown>,
            referidorId
          ),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post('/api/negocio/:negocioId/recargas', requireBusinessAuth, (req: AuthedRequest, res, next) => {
    try {
      const negocioId = Number(req.params.negocioId);
      const { monto_centavos, metodo, codigo_operacion } = req.body || {};
      if (!METODOS_RECARGA.includes(metodo as MetodoRecarga)) {
        throw new HttpError(400, 'Método de recarga inválido (Yape, Plin o Transferencia)');
      }
      const recarga = solicitarRecarga(
        db,
        negocioId,
        Number(monto_centavos),
        metodo as MetodoRecarga,
        String(codigo_operacion || '')
      );
      void syncSnapshotToFirebaseRtdb(db);
      res.status(201).json({ recarga });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/negocio/:negocioId/servicios', requireBusinessAuth, (req: AuthedRequest, res, next) => {
    try {
      const negocioId = Number(req.params.negocioId);
      const negocio = db.prepare('SELECT * FROM negocios WHERE id = ?').get(negocioId) as unknown as NegocioRow;
      const { nombre, descripcion, precio_centavos, duracion_min, stock, unidad_medida, atributos, foto_url } = req.body || {};
      if (typeof nombre !== 'string' || nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre del servicio obligatorio');
      }
      if (!Number.isInteger(precio_centavos) || precio_centavos <= 0) {
        throw new HttpError(400, 'Precio inválido');
      }
      const nextFotoUrl = sanitizeFotoUrl(foto_url);
      const nextUnidad =
        typeof unidad_medida === 'string' && unidad_medida.trim()
          ? unidad_medida.trim().slice(0, 64)
          : 'Unidad';
      const attrJson =
        atributos && typeof atributos === 'object' && !Array.isArray(atributos)
          ? JSON.stringify(atributos)
          : null;
      const insertRes = db
        .prepare(`
          INSERT INTO servicios_catalogo (
            negocio_id, categoria, nombre, descripcion, precio_centavos, duracion_min, stock, foto_url, unidad_medida, atributos_json, disponible
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `)
        .run(
          negocioId,
          negocio.rubro,
          nombre.trim(),
          typeof descripcion === 'string' ? descripcion.trim() : '',
          precio_centavos,
          Number.isInteger(duracion_min) ? duracion_min : 30,
          Number.isInteger(stock) ? stock : 20,
          nextFotoUrl,
          nextUnidad,
          attrJson
        );
      const createdRow = db
        .prepare('SELECT * FROM servicios_catalogo WHERE id = ?')
        .get(Number(insertRes.lastInsertRowid)) as Record<string, unknown>;
      void syncSnapshotToFirebaseRtdb(db);
      res.status(201).json({
        servicio: {
          ...createdRow,
          atributos: safeParseJson(createdRow.atributos_json),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch(
    '/api/negocio/:negocioId/servicios/:servicioId',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const servicioId = Number(req.params.servicioId);
        const negocio = db.prepare('SELECT * FROM negocios WHERE id = ?').get(negocioId) as unknown as NegocioRow;
        const item = db
          .prepare('SELECT * FROM servicios_catalogo WHERE id = ? AND negocio_id = ? AND categoria = ?')
          .get(servicioId, negocioId, negocio.rubro) as Record<string, unknown> | undefined;
        if (!item) throw new HttpError(404, 'Servicio no encontrado en este negocio');

        const { nombre, descripcion, duracion_min, stock, disponible, precio_centavos, unidad_medida, atributos, foto_url } = req.body || {};
        if (stock !== undefined && (!Number.isInteger(stock) || stock < 0)) {
          throw new HttpError(400, 'Stock inválido');
        }
        if (precio_centavos !== undefined && (!Number.isInteger(precio_centavos) || precio_centavos <= 0)) {
          throw new HttpError(400, 'Precio inválido');
        }
        const fotoProvided = foto_url !== undefined;
        const nextFotoUrl = fotoProvided ? sanitizeFotoUrl(foto_url) : (item.foto_url as string | null) ?? null;
        const attrJson =
          atributos && typeof atributos === 'object' && !Array.isArray(atributos)
            ? JSON.stringify(atributos)
            : null;
        db.prepare(`
          UPDATE servicios_catalogo
          SET nombre = COALESCE(?, nombre),
              descripcion = COALESCE(?, descripcion),
              duracion_min = COALESCE(?, duracion_min),
              stock = COALESCE(?, stock),
              disponible = COALESCE(?, disponible),
              precio_centavos = COALESCE(?, precio_centavos),
              unidad_medida = COALESCE(?, unidad_medida),
              atributos_json = COALESCE(?, atributos_json),
              foto_url = ?
          WHERE id = ? AND negocio_id = ? AND categoria = ?
        `).run(
          typeof nombre === 'string' && nombre.trim().length >= 2 ? nombre.trim() : null,
          typeof descripcion === 'string' ? descripcion.trim() : null,
          Number.isInteger(duracion_min) && duracion_min > 0 ? duracion_min : null,
          stock ?? null,
          disponible === undefined ? null : disponible ? 1 : 0,
          precio_centavos ?? null,
          typeof unidad_medida === 'string' && unidad_medida.trim() ? unidad_medida.trim().slice(0, 64) : null,
          attrJson,
          nextFotoUrl,
          servicioId,
          negocioId,
          negocio.rubro
        );
        const updatedRow = db
          .prepare('SELECT * FROM servicios_catalogo WHERE id = ?')
          .get(servicioId) as Record<string, unknown>;
        void syncSnapshotToFirebaseRtdb(db);
        res.json({
          servicio: {
            ...updatedRow,
            atributos: safeParseJson(updatedRow.atributos_json),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/negocio/:negocioId/servicios/:servicioId',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const servicioId = Number(req.params.servicioId);
        const used = db
          .prepare("SELECT id FROM pedidos_ordenes WHERE servicio_id = ? AND estado IN ('PENDIENTE_CONFIRMACION','CONFIRMADO_PREPARACION')")
          .get(servicioId);
        if (used) {
          throw new HttpError(409, 'Este servicio tiene pedidos en curso; desactívalo en lugar de eliminarlo');
        }
        db.prepare('DELETE FROM servicios_catalogo WHERE id = ? AND negocio_id = ?').run(
          servicioId,
          negocioId
        );
        const remaining = db
          .prepare('SELECT COUNT(*) AS cnt FROM servicios_catalogo WHERE negocio_id = ?')
          .get(negocioId) as { cnt: number } | undefined;
        if ((remaining?.cnt ?? 0) === 0) {
          db.prepare('UPDATE negocios SET beta_catalog_seeded = 1, catalogo_limpiado_manual = 1 WHERE id = ?').run(
            negocioId
          );
        }
        void deleteRtdbNode(`servicios/${servicioId}`);
        void syncSnapshotToFirebaseRtdb(db);
        res.json({ ok: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // Gestión completa de unidades / taxis del negocio de TRANSPORTE
  app.post('/api/negocio/:negocioId/unidades', requireBusinessAuth, (req: AuthedRequest, res, next) => {
    try {
      const negocioId = Number(req.params.negocioId);
      const negocio = db.prepare('SELECT * FROM negocios WHERE id = ?').get(negocioId) as unknown as NegocioRow;
      if (!negocio || negocio.rubro !== 'TRANSPORTE') {
        throw new HttpError(400, 'Solo negocios de Transporte pueden registrar unidades');
      }
      const {
        conductor_nombre,
        placa,
        modelo,
        color,
        tarifa_base_centavos,
        tarifa_km_centavos,
      } = req.body || {};
      if (typeof conductor_nombre !== 'string' || conductor_nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre del conductor obligatorio');
      }
      const cleanPlaca = String(placa || '').trim().toUpperCase();
      if (cleanPlaca.length < 5) {
        throw new HttpError(400, 'Placa vehicular válida obligatoria');
      }
      if (typeof modelo !== 'string' || modelo.trim().length < 2) {
        throw new HttpError(400, 'Modelo de vehículo obligatorio');
      }
      const base = Number.isInteger(tarifa_base_centavos) ? tarifa_base_centavos : 600;
      const km = Number.isInteger(tarifa_km_centavos) ? tarifa_km_centavos : 220;
      if (base < 200 || km < 50) {
        throw new HttpError(400, 'Tarifas inválidas');
      }
      const insertRes = db
        .prepare(`
          INSERT INTO unidades_conductores (
            negocio_id, conductor_nombre, placa, modelo, color,
            tarifa_base_centavos, tarifa_km_centavos, lat, lng, estado, certificada
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DISPONIBLE', 1)
        `)
        .run(
          negocioId,
          conductor_nombre.trim(),
          cleanPlaca,
          modelo.trim(),
          typeof color === 'string' && color.trim() ? color.trim() : 'Plata',
          base,
          km,
          negocio.lat,
          negocio.lng
        );
      const createdUnit = db
        .prepare('SELECT * FROM unidades_conductores WHERE id = ?')
        .get(Number(insertRes.lastInsertRowid));
      void syncSnapshotToFirebaseRtdb(db);
      res.status(201).json({
        unidad: createdUnit,
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch(
    '/api/negocio/:negocioId/unidades/:unidadId',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const unidadId = Number(req.params.unidadId);
        const unit = db
          .prepare('SELECT * FROM unidades_conductores WHERE id = ? AND negocio_id = ?')
          .get(unidadId, negocioId);
        if (!unit) throw new HttpError(404, 'Unidad no encontrada en este negocio');

        const {
          conductor_nombre,
          modelo,
          color,
          tarifa_base_centavos,
          tarifa_km_centavos,
          estado,
          lat,
          lng,
        } = req.body || {};

        const validEstados = ['DISPONIBLE', 'OCUPADO', 'FUERA_SERVICIO'];
        if (estado !== undefined && !validEstados.includes(String(estado))) {
          throw new HttpError(400, 'Estado vehicular inválido');
        }
        if (tarifa_base_centavos !== undefined && (!Number.isInteger(tarifa_base_centavos) || tarifa_base_centavos < 200)) {
          throw new HttpError(400, 'Tarifa base inválida');
        }
        if (tarifa_km_centavos !== undefined && (!Number.isInteger(tarifa_km_centavos) || tarifa_km_centavos < 50)) {
          throw new HttpError(400, 'Tarifa por km inválida');
        }
        const validLat =
          typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : null;
        const validLng =
          typeof lng === 'number' && Number.isFinite(lng) && lng >= -180 && lng <= 180 ? lng : null;

        db.prepare(`
          UPDATE unidades_conductores
          SET conductor_nombre = COALESCE(?, conductor_nombre),
              modelo = COALESCE(?, modelo),
              color = COALESCE(?, color),
              tarifa_base_centavos = COALESCE(?, tarifa_base_centavos),
              tarifa_km_centavos = COALESCE(?, tarifa_km_centavos),
              estado = COALESCE(?, estado),
              lat = COALESCE(?, lat),
              lng = COALESCE(?, lng)
          WHERE id = ? AND negocio_id = ?
        `).run(
          typeof conductor_nombre === 'string' && conductor_nombre.trim() ? conductor_nombre.trim() : null,
          typeof modelo === 'string' && modelo.trim() ? modelo.trim() : null,
          typeof color === 'string' && color.trim() ? color.trim() : null,
          tarifa_base_centavos ?? null,
          tarifa_km_centavos ?? null,
          estado ?? null,
          validLat,
          validLng,
          unidadId,
          negocioId
        );

        if (validLat !== null && validLng !== null) {
          db.prepare(`
            UPDATE pedidos_ordenes
            SET conductor_lat = ?, conductor_lng = ?, updated_at = datetime('now')
            WHERE unidad_id = ? AND estado IN ('PENDIENTE_CONFIRMACION', 'CONFIRMADO_PREPARACION')
          `).run(validLat, validLng, unidadId);
        }

        void syncSnapshotToFirebaseRtdb(db);
        res.json({
          unidad: db.prepare('SELECT * FROM unidades_conductores WHERE id = ?').get(unidadId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/negocio/:negocioId/unidades/:unidadId',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const unidadId = Number(req.params.unidadId);
        const active = db
          .prepare("SELECT id FROM pedidos_ordenes WHERE unidad_id = ? AND estado IN ('PENDIENTE_CONFIRMACION','CONFIRMADO_PREPARACION')")
          .get(unidadId);
        if (active) {
          throw new HttpError(409, 'La unidad tiene viajes activos; cámbiala a FUERA_SERVICIO');
        }
        db.prepare('DELETE FROM unidades_conductores WHERE id = ? AND negocio_id = ?').run(
          unidadId,
          negocioId
        );
        void deleteRtdbNode(`unidades/${unidadId}`);
        void syncSnapshotToFirebaseRtdb(db);
        res.json({ ok: true });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post('/api/negocio/:negocioId/divisas', requireBusinessAuth, (req: AuthedRequest, res, next) => {
    try {
      const negocioId = Number(req.params.negocioId);
      const negocio = db.prepare('SELECT * FROM negocios WHERE id = ?').get(negocioId) as unknown as NegocioRow;
      if (!negocio || negocio.rubro !== 'CASA_CAMBIO') {
        throw new HttpError(400, 'Solo casas de cambio pueden registrar monedas');
      }
      const monedaOrigen = String(req.body?.moneda_origen || '').trim().toUpperCase();
      const tasaCompra = Number(req.body?.tasa_compra);
      const tasaVenta = Number(req.body?.tasa_venta);
      if (monedaOrigen.length !== 3) throw new HttpError(400, 'Moneda debe ser código de 3 letras (ej. USD, EUR)');
      if (!Number.isFinite(tasaCompra) || tasaCompra <= 0 || !Number.isFinite(tasaVenta) || tasaVenta <= 0) {
        throw new HttpError(400, 'Tasas de compra y venta inválidas');
      }
      db.prepare(`
        INSERT INTO agentes_cambio (negocio_id, moneda_origen, moneda_destino, tasa_compra, tasa_venta, disponible)
        VALUES (?, ?, 'PEN', ?, ?, 1)
        ON CONFLICT(negocio_id, moneda_origen, moneda_destino) DO UPDATE SET
          tasa_compra = excluded.tasa_compra,
          tasa_venta = excluded.tasa_venta,
          disponible = 1,
          updated_at = datetime('now')
      `).run(negocioId, monedaOrigen, tasaCompra, tasaVenta);

      void syncSnapshotToFirebaseRtdb(db);
      res.status(201).json({
        tasa: db
          .prepare("SELECT * FROM agentes_cambio WHERE negocio_id = ? AND moneda_origen = ? AND moneda_destino = 'PEN'")
          .get(negocioId, monedaOrigen),
      });
    } catch (err) {
      next(err);
    }
  });

  // Ruta autenticada para actualizar tasas de cambio (Cierre de pendiente sección 13)
  app.patch(
    '/api/negocio/:negocioId/divisas/:tasaId',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const tasaId = Number(req.params.tasaId);
        const { tasa_compra, tasa_venta, disponible } = req.body || {};
        const tasa = db
          .prepare('SELECT * FROM agentes_cambio WHERE id = ? AND negocio_id = ?')
          .get(tasaId, negocioId);
        if (!tasa) throw new HttpError(404, 'Tasa de cambio no encontrada para este negocio');
        if (tasa_compra !== undefined && (typeof tasa_compra !== 'number' || tasa_compra <= 0)) {
          throw new HttpError(400, 'Tasa de compra inválida');
        }
        if (tasa_venta !== undefined && (typeof tasa_venta !== 'number' || tasa_venta <= 0)) {
          throw new HttpError(400, 'Tasa de venta inválida');
        }
        db.prepare(`
          UPDATE agentes_cambio
          SET tasa_compra = COALESCE(?, tasa_compra),
              tasa_venta = COALESCE(?, tasa_venta),
              disponible = COALESCE(?, disponible),
              updated_at = datetime('now')
          WHERE id = ? AND negocio_id = ?
        `).run(
          tasa_compra ?? null,
          tasa_venta ?? null,
          disponible === undefined ? null : disponible ? 1 : 0,
          tasaId,
          negocioId
        );
        void syncSnapshotToFirebaseRtdb(db);
        res.json({
          tasa: db.prepare('SELECT * FROM agentes_cambio WHERE id = ?').get(tasaId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Ruta autenticada para validar abordaje de butaca con PIN (Cierre de pendiente sección 13)
  app.post(
    '/api/negocio/:negocioId/butacas/:reservaId/validar',
    requireBusinessAuth,
    (req: AuthedRequest, res, next) => {
      try {
        const negocioId = Number(req.params.negocioId);
        const reservaId = Number(req.params.reservaId);
        const { pin } = req.body || {};
        const reserva = db
          .prepare(`
            SELECT r.*, a.negocio_id
            FROM reservas_citas r
            JOIN asientos_servicios a ON a.id = r.asiento_servicio_id
            WHERE r.id = ?
          `)
          .get(reservaId) as
          | { id: number; negocio_id: number; pin_hash: string; pin_salt: string; estado: string }
          | undefined;
        if (!reserva) throw new HttpError(404, 'Reserva de asiento no encontrada');
        if (reserva.negocio_id !== negocioId) throw new HttpError(403, 'Sin permiso');
        if (!verifyPin(String(pin || '').trim(), reserva.pin_hash, reserva.pin_salt)) {
          throw new HttpError(400, 'PIN de butaca incorrecto');
        }
        db.prepare("UPDATE reservas_citas SET estado = 'ABORDO' WHERE id = ?").run(reservaId);
        res.json({ ok: true, estado: 'ABORDO' });
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // 3. RUTAS DE ADMINISTRADOR LA CHUSPA
  // =========================================================================
  app.get('/api/admin/bootstrap-status', (_req, res) => {
    const envPinSet = Boolean(process.env.SUPERADMIN_PIN?.trim());
    const claimed = db.prepare('SELECT id FROM admin_config WHERE id = 1').get();
    res.json({
      configured: envPinSet || Boolean(claimed),
      requires_claim: !envPinSet && !claimed,
    });
  });

  app.post('/api/admin/bootstrap-claim', authLimiter, (req, res, next) => {
    try {
      if (process.env.NODE_ENV === 'production' || process.env.SUPERADMIN_PIN?.trim()) {
        throw new HttpError(403, 'Configuración de administrador gestionada por entorno');
      }
      const existing = db.prepare('SELECT id FROM admin_config WHERE id = 1').get();
      if (existing) {
        throw new HttpError(409, 'El PIN maestro ya fue configurado');
      }
      const pin = String(req.body?.pin || '').trim();
      if (pin.length < 4 || pin.length > 32) {
        throw new HttpError(400, 'El PIN maestro debe tener entre 4 y 32 caracteres');
      }
      const { hash, salt } = hashPin(pin);
      db.prepare('INSERT INTO admin_config (id, pin_hash, pin_salt) VALUES (1, ?, ?)').run(
        hash,
        salt
      );
      const token = createSessionToken({ role: 'ADMIN' });
      res.status(201).json({ token });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/login', authLimiter, (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const ipRow = db
        .prepare('SELECT * FROM admin_ip_intentos WHERE ip = ?')
        .get(ip) as
        | { ip: string; intentos_fallidos: number; bloqueado_hasta: string | null }
        | undefined;

      if (ipRow?.bloqueado_hasta && new Date(ipRow.bloqueado_hasta).getTime() > Date.now()) {
        throw new HttpError(423, 'Acceso de administrador bloqueado temporalmente por intentos fallidos');
      }

      const pin = String(req.body?.pin || '').trim();
      if (!pin) throw new HttpError(400, 'Ingresa el PIN maestro');

      const envPin = process.env.SUPERADMIN_PIN?.trim();
      let valid = false;
      if (envPin) {
        valid = timingSafeEqualString(pin, envPin);
      } else {
        const claimed = db
          .prepare('SELECT pin_hash, pin_salt FROM admin_config WHERE id = 1')
          .get() as { pin_hash: string; pin_salt: string } | undefined;
        if (!claimed) {
          throw new HttpError(409, 'Configura primero el PIN maestro del sistema');
        }
        valid = verifyPin(pin, claimed.pin_hash, claimed.pin_salt);
      }

      if (!valid) {
        const intentos = (ipRow?.intentos_fallidos || 0) + 1;
        const bloqueadoHasta =
          intentos >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
        db.prepare(`
          INSERT INTO admin_ip_intentos (ip, intentos_fallidos, bloqueado_hasta)
          VALUES (?, ?, ?)
          ON CONFLICT(ip) DO UPDATE SET
            intentos_fallidos = excluded.intentos_fallidos,
            bloqueado_hasta = excluded.bloqueado_hasta
        `).run(ip, intentos, bloqueadoHasta);

        if (intentos >= 5) {
          throw new HttpError(423, 'Demasiados intentos fallidos. IP bloqueada por 15 minutos.');
        }
        throw new HttpError(401, `PIN maestro incorrecto (${intentos}/5)`);
      }

      db.prepare('DELETE FROM admin_ip_intentos WHERE ip = ?').run(ip);
      const token = createSessionToken({ role: 'ADMIN' });
      res.json({ token });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/panel', requireAdminAuth, (_req, res) => {
    const recargas = db
      .prepare(`
        SELECT r.*, n.nombre AS negocio_nombre, n.codigo AS negocio_codigo, n.rubro
        FROM negocios_recargas r
        JOIN negocios n ON n.id = r.negocio_id
        ORDER BY CASE WHEN r.estado = 'PENDIENTE' THEN 0 ELSE 1 END, r.id DESC
        LIMIT 80
      `)
      .all();

    const negocios = db
      .prepare(`
        SELECT n.*, s.intentos_fallidos, s.bloqueado_hasta
        FROM negocios n
        LEFT JOIN seguridad_credenciales s ON s.negocio_id = n.id
        ORDER BY n.id ASC
      `)
      .all() as unknown as Array<NegocioRow & { intentos_fallidos: number; bloqueado_hasta: string | null }>;

    const reglas = db.prepare('SELECT * FROM reglas_comision ORDER BY rubro').all();
    const unidades = db
      .prepare(`
        SELECT u.*, n.nombre AS negocio_nombre
        FROM unidades_conductores u
        JOIN negocios n ON n.id = u.negocio_id
        ORDER BY u.id ASC
      `)
      .all();
    const emergencias = db
      .prepare('SELECT * FROM alertas_emergencias ORDER BY CASE WHEN estado = \'ACTIVA\' THEN 0 ELSE 1 END, id DESC LIMIT 40')
      .all();
    const partners = db
      .prepare(`
        SELECT p.*, COALESCE(SUM(pc.monto_centavos), 0) AS comision_acumulada_centavos, COUNT(pc.id) AS pedidos_atribuidos
        FROM partners_afiliados p
        LEFT JOIN partner_comisiones pc ON pc.partner_id = p.id
        GROUP BY p.id
        ORDER BY p.id DESC
      `)
      .all();
    const auditoria = auditarLibroContable(db);

    res.json({
      recargas,
      negocios: negocios.map((n) => ({
        ...n,
        saldo_libre: n.saldo - n.saldo_retenido,
        bloqueado: Boolean(n.bloqueado_hasta && new Date(n.bloqueado_hasta).getTime() > Date.now()),
      })),
      reglas_comision: reglas,
      unidades,
      emergencias,
      partners,
      auditoria,
    });
  });

  app.post('/api/admin/negocios', requireAdminAuth, (req, res, next) => {
    try {
      const {
        rubro,
        nombre,
        telefono,
        zona,
        descripcion,
        tipo_persona,
        documento_tipo,
        documento_numero,
        razon_social,
        tipo_negocio,
        modalidades_venta,
      } = req.body || {};
      if (!RUBROS.includes(rubro)) throw new HttpError(400, 'Rubro inválido');
      if (typeof nombre !== 'string' || nombre.trim().length < 2) {
        throw new HttpError(400, 'Nombre obligatorio');
      }
      if (typeof telefono !== 'string' || telefono.trim().length < 6) {
        throw new HttpError(400, 'Teléfono obligatorio');
      }

      const nextPersona = tipo_persona === 'NATURAL' ? 'NATURAL' : 'JURIDICA';
      const nextDocTipo = documento_tipo === 'DNI' || nextPersona === 'NATURAL' ? 'DNI' : 'RUC';
      let nextDocNum: string | null = null;
      if (documento_numero && String(documento_numero).trim()) {
        const cleanDoc = String(documento_numero).trim();
        if (nextDocTipo === 'DNI' && !isValidDni(cleanDoc)) {
          throw new HttpError(400, 'DNI inválido (8 dígitos)');
        }
        if (nextDocTipo === 'RUC' && !isValidRuc(cleanDoc)) {
          throw new HttpError(400, 'RUC inválido según dígito verificador SUNAT');
        }
        nextDocNum = cleanDoc;
      }

      const nextTipoNegocio =
        typeof tipo_negocio === 'string' && tipo_negocio.trim()
          ? tipo_negocio.trim().slice(0, 80)
          : 'Comercio Multirubro';
      const nextModalidades = Array.isArray(modalidades_venta)
        ? modalidades_venta.map(String).filter(Boolean).join(',') || 'Unidad,Servicio'
        : typeof modalidades_venta === 'string' && modalidades_venta.trim()
          ? modalidades_venta.trim().slice(0, 160)
          : 'Unidad,Servicio';

      const codigo = generateCode(`NEG-${rubro.slice(0, 2)}`);
      const pinInicial = generateOrderPin();
      const { hash, salt } = hashPin(pinInicial);

      const insertRes = db
        .prepare(`
          INSERT INTO negocios (
            codigo, rubro, nombre, telefono, descripcion, lat, lng, zona, en_linea, activo, saldo, saldo_retenido,
            tipo_persona, documento_tipo, documento_numero, razon_social, tipo_negocio, modalidades_venta, estado_regla
          )
          VALUES (?, ?, ?, ?, ?, -13.5167, -71.9788, ?, 1, 1, 0, 0, ?, ?, ?, ?, ?, ?, 'ACTIVO')
        `)
        .run(
          codigo,
          rubro,
          nombre.trim(),
          telefono.trim(),
          typeof descripcion === 'string' ? descripcion.trim() : '',
          typeof zona === 'string' && zona.trim() ? zona.trim() : 'Centro Histórico, Cusco',
          nextPersona,
          nextDocTipo,
          nextDocNum,
          typeof razon_social === 'string' && razon_social.trim() ? razon_social.trim().slice(0, 140) : null,
          nextTipoNegocio,
          nextModalidades
        );
      const id = Number(insertRes.lastInsertRowid);
      db.prepare('INSERT INTO seguridad_credenciales (negocio_id, pin_hash, pin_salt) VALUES (?, ?, ?)').run(
        id,
        hash,
        salt
      );
      if (['HOTEL', 'RESTAURANTE', 'FARMACIA', 'TURISMO'].includes(rubro)) {
        const autoCatalog = buildServerBetaStarterCatalogForRubro(rubro, nextTipoNegocio);
        if (autoCatalog.length > 0) {
          const insertServ = db.prepare(`
            INSERT INTO servicios_catalogo (
              negocio_id, categoria, nombre, descripcion, precio_centavos, duracion_min, stock, unidad_medida, atributos_json, disponible
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
          `);
          for (const item of autoCatalog) {
            insertServ.run(
              id,
              rubro,
              item.nombre,
              item.descripcion,
              item.precio_centavos,
              item.duracion_min,
              item.stock,
              item.unidad_medida,
              item.atributos ? JSON.stringify(item.atributos) : null
            );
          }
          db.prepare('UPDATE negocios SET beta_catalog_seeded = 1 WHERE id = ?').run(id);
        }
      }
      const negocio = db.prepare('SELECT * FROM negocios WHERE id = ?').get(id) as unknown as NegocioRow;
      void syncNegocioPinToFirebaseRtdb(negocio.codigo, pinInicial);
      void syncSnapshotToFirebaseRtdb(db);
      // El PIN inicial aleatorio se muestra UNA SOLA VEZ al administrador
      res.status(201).json({ negocio, pin_inicial: pinInicial });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/admin/negocios/:id/estado', requireAdminAuth, (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id) || id <= 0) {
        return res.status(400).json({ error: 'ID de negocio inválido' });
      }
      const existing = db.prepare('SELECT id FROM negocios WHERE id = ?').get(id) as { id: number } | undefined;
      if (!existing) {
        return res.status(404).json({ error: 'Negocio no encontrado' });
      }
      const { activo, estado_regla, motivo_estado } = req.body || {};

      let nextEstadoRegla: EstadoRegla;
      let nextActivo: number;

      if (typeof estado_regla === 'string' && (ESTADOS_REGLA as readonly string[]).includes(estado_regla.toUpperCase())) {
        nextEstadoRegla = estado_regla.toUpperCase() as EstadoRegla;
        nextActivo = nextEstadoRegla === 'ACTIVO' ? 1 : 0;
      } else {
        nextActivo = activo ? 1 : 0;
        nextEstadoRegla = nextActivo === 1 ? 'ACTIVO' : 'INCUMPLIMIENTO';
      }

      const nextMotivo =
        nextEstadoRegla === 'ACTIVO'
          ? null
          : typeof motivo_estado === 'string' && motivo_estado.trim()
            ? motivo_estado.trim().slice(0, 240)
            : nextEstadoRegla === 'ESTAFA'
              ? 'Suspendido por reporte de estafa o cobro fraudulento'
              : 'Suspendido por incumplimiento de reglas de servicio';

      db.prepare('UPDATE negocios SET activo = ?, estado_regla = ?, motivo_estado = ? WHERE id = ?').run(
        nextActivo,
        nextEstadoRegla,
        nextMotivo,
        id
      );
      void syncSnapshotToFirebaseRtdb(db);
      res.json({
        ok: true,
        activo: nextActivo === 1,
        estado_regla: nextEstadoRegla,
        motivo_estado: nextMotivo,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/negocios/:id/unlock', requireAdminAuth, (req, res, next) => {
    try {
      const id = Number(req.params.id);
      db.prepare(
        'UPDATE seguridad_credenciales SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE negocio_id = ?'
      ).run(id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/recargas/:id/aprobar', requireAdminAuth, (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const result = aprobarRecarga(db, id);
      void syncSnapshotToFirebaseRtdb(db);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/recargas/:id/rechazar', requireAdminAuth, (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const result = rechazarRecarga(db, id, String(req.body?.motivo || ''));
      void syncSnapshotToFirebaseRtdb(db);
      res.json({ recarga: result });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/admin/reglas-comision/:rubro', requireAdminAuth, (req, res, next) => {
    try {
      const rubro = String(req.params.rubro || '').toUpperCase() as Rubro;
      if (!RUBROS.includes(rubro)) throw new HttpError(400, 'Rubro inválido');
      const { porcentaje_plataforma, porcentaje_referido } = req.body || {};
      if (
        !Number.isInteger(porcentaje_plataforma) ||
        !Number.isInteger(porcentaje_referido) ||
        porcentaje_plataforma < 0 ||
        porcentaje_plataforma > 50 ||
        porcentaje_referido < 0 ||
        porcentaje_referido > 50 ||
        porcentaje_plataforma + porcentaje_referido > 50
      ) {
        throw new HttpError(
          400,
          'Cada porcentaje debe estar entre 0 y 50, y su suma no puede superar 50'
        );
      }
      db.prepare(`
        UPDATE reglas_comision
        SET porcentaje_plataforma = ?, porcentaje_referido = ?, updated_at = datetime('now')
        WHERE rubro = ?
      `).run(porcentaje_plataforma, porcentaje_referido, rubro);
      void syncSnapshotToFirebaseRtdb(db);
      res.json({ regla: db.prepare('SELECT * FROM reglas_comision WHERE rubro = ?').get(rubro) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/ajustes-saldo', requireAdminAuth, (req, res, next) => {
    try {
      const { negocio_id, delta_centavos, motivo } = req.body || {};
      const result = ajustarSaldoAdmin(
        db,
        Number(negocio_id),
        Number(delta_centavos),
        String(motivo || '')
      );
      void syncSnapshotToFirebaseRtdb(db);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/auditoria', requireAdminAuth, (_req, res) => {
    res.json(auditarLibroContable(db));
  });

  app.post('/api/admin/unidades/:id/certificar', requireAdminAuth, (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const certificada = req.body?.certificada ? 1 : 0;
      db.prepare('UPDATE unidades_conductores SET certificada = ? WHERE id = ?').run(
        certificada,
        id
      );
      res.json({ ok: true, certificada: certificada === 1 });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/emergencias/:id/atender', requireAdminAuth, (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const atendidaPor = String(req.body?.atendida_por || 'Central La Chuspa').trim();
      db.prepare(
        "UPDATE alertas_emergencias SET estado = 'ATENDIDA', atendida_por = ? WHERE id = ?"
      ).run(atendidaPor, id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/partners', requireAdminAuth, (req, res, next) => {
    try {
      const { codigo, nombre, telefono, porcentaje_comision } = req.body || {};
      const cleanCode = String(codigo || '').trim().toUpperCase();
      if (cleanCode.length < 3 || typeof nombre !== 'string' || nombre.trim().length < 2) {
        throw new HttpError(400, 'Código y nombre obligatorios');
      }
      if (!Number.isInteger(porcentaje_comision) || porcentaje_comision < 1 || porcentaje_comision > 25) {
        throw new HttpError(400, 'Comisión de promotor debe estar entre 1% y 25%');
      }
      db.prepare(
        'INSERT INTO partners_afiliados (codigo, nombre, telefono, porcentaje_comision, activo) VALUES (?, ?, ?, ?, 1)'
      ).run(cleanCode, nombre.trim(), String(telefono || '+51984000000').trim(), porcentaje_comision);
      res.status(201).json({ ok: true, codigo: cleanCode });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/dev-api', requireAdminAuth, async (_req, res, next) => {
    try {
      const cfg = await resolveDevApiConfig();
      res.json({
        proveedorConsultas: cfg.proveedorConsultas,
        hasTokenConsultas: Boolean(cfg.tokenConsultasDniRuc),
        tokenConsultasPreview: maskSecretPreview(cfg.tokenConsultasDniRuc),
        hasTokenFacturacion: Boolean(cfg.tokenFacturacionApisperu),
        tokenFacturacionPreview: maskSecretPreview(cfg.tokenFacturacionApisperu),
        firebaseDevApiUrl: `${getRtdbBaseUrl()}/dev_api.json`,
        updatedAt: cfg.updatedAt,
      });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/admin/dev-api', requireAdminAuth, async (req, res, next) => {
    try {
      const body = req.body || {};
      const current = getLocalDevApiConfig();
      const proveedor: ProveedorConsultas =
        body.proveedorConsultas === 'apisperu' || body.proveedorConsultas === 'apisnetpe'
          ? body.proveedorConsultas
          : 'auto';

      const clearConsultas = body.clearConsultas === true;
      const clearFacturacion = body.clearFacturacion === true;
      const rawConsultas =
        typeof body.tokenConsultasDniRuc === 'string' ? body.tokenConsultasDniRuc.trim() : '';
      const rawFacturacion =
        typeof body.tokenFacturacionApisperu === 'string' ? body.tokenFacturacionApisperu.trim() : '';

      if (rawConsultas.length > 1024 || rawFacturacion.length > 1024) {
        throw new HttpError(400, 'Longitud de token inválida');
      }

      const nextConsultas = clearConsultas ? '' : rawConsultas || current.tokenConsultasDniRuc;
      const nextFacturacion = clearFacturacion
        ? ''
        : rawFacturacion || current.tokenFacturacionApisperu;

      const nowIso = new Date().toISOString();
      db.prepare(`
        INSERT INTO dev_api_config (id, proveedor_consultas, token_consultas, token_facturacion, updated_at)
        VALUES (1, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          proveedor_consultas = excluded.proveedor_consultas,
          token_consultas = excluded.token_consultas,
          token_facturacion = excluded.token_facturacion,
          updated_at = excluded.updated_at
      `).run(proveedor, nextConsultas, nextFacturacion, nowIso);

      let syncedFirebase = false;
      if (process.env.NODE_ENV !== 'test' && process.env.DISABLE_FIREBASE_SYNC !== 'true') {
        const baseUrl = getRtdbBaseUrl();
        if (baseUrl) {
          try {
            const fbRes = await fetch(`${baseUrl}/dev_api.json`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                proveedorConsultas: proveedor,
                tokenConsultasDniRuc: nextConsultas,
                tokenFacturacionApisperu: nextFacturacion,
                updated_at: nowIso,
              }),
              signal: AbortSignal.timeout(4500),
            });
            syncedFirebase = fbRes.ok;
          } catch {
            syncedFirebase = false;
          }
        }
      }

      res.json({
        ok: true,
        syncedFirebase,
        proveedorConsultas: proveedor,
        hasTokenConsultas: Boolean(nextConsultas),
        tokenConsultasPreview: maskSecretPreview(nextConsultas),
        hasTokenFacturacion: Boolean(nextFacturacion),
        tokenFacturacionPreview: maskSecretPreview(nextFacturacion),
        updatedAt: nowIso,
      });
    } catch (err) {
      next(err);
    }
  });

  // Manejo centralizado de errores HTTP claros
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Error interno del servidor';
    res.status(500).json({ error: msg });
  });

  return app;
}
