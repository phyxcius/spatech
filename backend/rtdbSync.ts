import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

const DEFAULT_RTDB_URL = 'https://spatech-b3edf-default-rtdb.firebaseio.com';

export function getRtdbBaseUrl(): string {
  const candidate = (process.env.FIREBASE_RTDB_URL || '').trim().replace(/\/$/, '');
  if (/^https?:\/\/[a-z0-9.-]+/i.test(candidate)) {
    return candidate;
  }
  return DEFAULT_RTDB_URL;
}

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function maskPhone(phone: string): string {
  const clean = (phone || '').trim();
  if (clean.length <= 4) return clean;
  return `***${clean.slice(-4)}`;
}

export interface FirebaseSyncState {
  url: string;
  enabled: boolean;
  connected: boolean;
  lastSyncAt: string | null;
  lastHydratedAt: string | null;
  lastError: string | null;
}

const syncState: FirebaseSyncState = {
  url: DEFAULT_RTDB_URL,
  enabled: true,
  connected: false,
  lastSyncAt: null,
  lastHydratedAt: null,
  lastError: null,
};

export function getFirebaseSyncState(): FirebaseSyncState {
  const enabled = process.env.NODE_ENV !== 'test' && process.env.DISABLE_FIREBASE_SYNC !== 'true';
  return {
    ...syncState,
    url: getRtdbBaseUrl(),
    enabled,
  };
}

let syncInFlight: Promise<void> | null = null;
let syncQueued = false;
const orderPinCache = new Map<string, { pin_salt: string; pin_hash: string }>();

export async function syncOrderPinToFirebaseRtdb(codigo: string, plainPin: string): Promise<void> {
  const salt = `ord-${codigo}`;
  const pinHash = sha256Hex(`${salt}:${plainPin}`);
  orderPinCache.set(codigo, { pin_salt: salt, pin_hash: pinHash });
  if (process.env.NODE_ENV === 'test' || process.env.DISABLE_FIREBASE_SYNC === 'true') {
    return;
  }
  const baseUrl = getRtdbBaseUrl();
  if (!baseUrl) return;
  try {
    await fetch(`${baseUrl}/lachuspa/pedidos/${encodeURIComponent(codigo)}.json`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin_salt: salt, pin_hash: pinHash }),
    });
  } catch {
    // Non-blocking
  }
}

export async function syncNegocioPinToFirebaseRtdb(codigo: string, plainPin: string): Promise<void> {
  if (process.env.NODE_ENV === 'test' || process.env.DISABLE_FIREBASE_SYNC === 'true') {
    return;
  }
  const baseUrl = getRtdbBaseUrl();
  if (!baseUrl) return;
  try {
    const salt = `seed-${codigo}`;
    const pinHash = sha256Hex(`${salt}:${plainPin}`);
    await fetch(`${baseUrl}/lachuspa/negocios/${encodeURIComponent(codigo)}.json`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin_salt: salt, pin_hash: pinHash }),
    });
  } catch {
    // Non-blocking
  }
}

export async function hydrateDatabaseFromFirebaseRtdb(db: DatabaseSync): Promise<void> {
  if (process.env.NODE_ENV === 'test' || process.env.DISABLE_FIREBASE_SYNC === 'true') {
    return;
  }
  const baseUrl = getRtdbBaseUrl();
  if (!baseUrl) return;

  try {
    const res = await fetch(`${baseUrl}/lachuspa.json`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      syncState.lastError = `HTTP ${res.status} al leer Firebase RTDB`;
      return;
    }
    const snap = (await res.json()) as Record<string, any> | null;
    if (!snap || typeof snap !== 'object') return;

    const negociosList = Object.values(snap.negocios || {}) as Array<Record<string, any>>;
    for (const n of negociosList) {
      if (!n || typeof n.codigo !== 'string' || typeof n.nombre !== 'string') continue;
      const existing = db
        .prepare('SELECT id FROM negocios WHERE codigo = ?')
        .get(n.codigo) as { id: number } | undefined;

      if (!existing) {
        const insertBiz = db
          .prepare(`
            INSERT INTO negocios (
              codigo, rubro, nombre, telefono, descripcion, lat, lng, zona, en_linea, activo,
              saldo, saldo_retenido, calificacion, horario_apertura, horario_cierre, abierto_24h,
              metodos_pago_aceptados, auto_aceptar_pedidos, alerta_voz_activa,
              tarifa_minima_centavos, radio_cobertura_km,
              tipo_persona, documento_tipo, documento_numero, razon_social, tipo_negocio,
              modalidades_venta, estado_regla, motivo_estado
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            n.codigo,
            n.rubro || 'RESTAURANTE',
            n.nombre,
            n.telefono || '+51984000000',
            n.descripcion || '',
            typeof n.lat === 'number' ? n.lat : -13.5167,
            typeof n.lng === 'number' ? n.lng : -71.9788,
            n.zona || 'Centro Histórico, Cusco',
            n.en_linea === 0 ? 0 : 1,
            n.activo === 0 ? 0 : 1,
            Math.max(0, Number(n.saldo) || 0),
            Math.max(0, Number(n.saldo_retenido) || 0),
            typeof n.calificacion === 'number' ? n.calificacion : 4.9,
            n.horario_apertura || '07:00',
            n.horario_cierre || '22:30',
            n.abierto_24h ? 1 : 0,
            n.metodos_pago_aceptados || 'Yape,Plin,Efectivo,Tarjeta',
            n.auto_aceptar_pedidos ? 1 : 0,
            n.alerta_voz_activa === 0 ? 0 : 1,
            Number(n.tarifa_minima_centavos) || 600,
            Number(n.radio_cobertura_km) || 8.0,
            n.tipo_persona === 'NATURAL' ? 'NATURAL' : 'JURIDICA',
            n.documento_tipo === 'DNI' ? 'DNI' : 'RUC',
            n.documento_numero || null,
            n.razon_social || null,
            n.tipo_negocio || 'Comercio Multirubro',
            n.modalidades_venta || 'UNIDAD,SERVICIO',
            n.estado_regla || 'ACTIVO',
            n.motivo_estado || null
          );
        const newBizId = Number(insertBiz.lastInsertRowid);
        // Set temporary PIN credential in SQLite if business was created from Firebase RTDB directly
        const fallbackSalt = crypto.randomBytes(8).toString('hex');
        const fallbackHash = crypto
          .createHash('sha256')
          .update(`${fallbackSalt}:0000`)
          .digest('hex');
        db.prepare('INSERT OR IGNORE INTO seguridad_credenciales (negocio_id, pin_hash, pin_salt) VALUES (?, ?, ?)').run(
          newBizId,
          fallbackHash,
          fallbackSalt
        );
      }
    }

    const emergenciasList = Object.values(snap.emergencias || {}) as Array<Record<string, any>>;
    for (const e of emergenciasList) {
      if (!e || typeof e.codigo !== 'string') continue;
      db.prepare(`
        INSERT OR IGNORE INTO alertas_emergencias (
          codigo, cliente_nombre, cliente_telefono, solicitante_documento_tipo, solicitante_documento_numero,
          solicitante_nombre, herido_nombre, ubicacion_texto, lat, lng, mensaje, entidad_objetivo,
          estado, atendida_por, unidad_lat, unidad_lng, distancia_km, eta_min, sincronizada_todas
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        e.codigo,
        e.cliente_nombre || 'Huésped La Chuspa',
        e.cliente_telefono || '+51984000000',
        e.solicitante_documento_tipo || null,
        e.solicitante_documento_numero || null,
        e.solicitante_nombre || e.cliente_nombre || 'Huésped La Chuspa',
        e.herido_nombre || e.cliente_nombre || 'Huésped La Chuspa',
        e.ubicacion_texto || 'Cusco, Perú',
        typeof e.lat === 'number' ? e.lat : -13.5167,
        typeof e.lng === 'number' ? e.lng : -71.9788,
        e.mensaje || 'Asistencia prioritaria',
        e.entidad_objetivo || 'SAMU',
        e.estado === 'ATENDIDA' ? 'ATENDIDA' : 'ACTIVA',
        e.atendida_por || null,
        typeof e.unidad_lat === 'number' ? e.unidad_lat : null,
        typeof e.unidad_lng === 'number' ? e.unidad_lng : null,
        typeof e.distancia_km === 'number' ? e.distancia_km : null,
        typeof e.eta_min === 'number' ? e.eta_min : null,
        e.sincronizada_todas === 0 ? 0 : 1
      );
    }

    syncState.connected = true;
    syncState.lastHydratedAt = new Date().toISOString();
    syncState.lastError = null;
  } catch (err) {
    syncState.lastError = err instanceof Error ? err.message : 'Error hidratando Firebase RTDB';
  }
}

export async function syncTappOrderAndWebhookToRtdb(opts: {
  businessKey: string;
  orderCode: string;
  orderPayload: Record<string, unknown>;
  txId: string;
  webhookPayload: Record<string, unknown>;
}): Promise<void> {
  if (process.env.NODE_ENV === 'test' || process.env.DISABLE_FIREBASE_SYNC === 'true') {
    return;
  }
  const baseUrl = getRtdbBaseUrl();
  if (!baseUrl) return;
  try {
    const safeBiz = encodeURIComponent(opts.businessKey);
    const safeOrder = encodeURIComponent(opts.orderCode);
    const safeTx = encodeURIComponent(opts.txId);
    await Promise.all([
      fetch(`${baseUrl}/orders/${safeBiz}/${safeOrder}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts.orderPayload),
        signal: AbortSignal.timeout(5000),
      }),
      fetch(`${baseUrl}/webhooks_log/${safeTx}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts.webhookPayload),
        signal: AbortSignal.timeout(5000),
      }),
      fetch(`${baseUrl}/lachuspa/pedidos/${safeOrder}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pago_gateway: opts.orderPayload.payment_gateway || 'TAPP_BCRP',
          pago_referencia: opts.orderPayload.transaction_id || opts.txId,
          pago_estado:
            opts.orderPayload.pago_estado ||
            (opts.orderPayload.payment_status === 'APPROVED' ? 'PAGADO' : 'PENDIENTE_AUTORIZACION'),
        }),
        signal: AbortSignal.timeout(5000),
      }),
    ]);
  } catch {
    // Non-blocking
  }
}

export async function syncSnapshotToFirebaseRtdb(db: DatabaseSync): Promise<void> {
  if (process.env.NODE_ENV === 'test' || process.env.DISABLE_FIREBASE_SYNC === 'true') {
    return;
  }
  const baseUrl = getRtdbBaseUrl();
  if (!baseUrl) return;

  if (syncInFlight) {
    syncQueued = true;
    return syncInFlight;
  }

  syncInFlight = (async () => {
    try {
      const negocios = db
        .prepare(
          `SELECT id, codigo, rubro, nombre, telefono, descripcion, lat, lng, zona, en_linea, activo,
                  saldo, saldo_retenido, calificacion, horario_apertura, horario_cierre, abierto_24h,
                  metodos_pago_aceptados, auto_aceptar_pedidos, alerta_voz_activa, tarifa_minima_centavos, radio_cobertura_km,
                  tipo_persona, documento_tipo, documento_numero, razon_social, tipo_negocio, modalidades_venta, estado_regla, motivo_estado,
                  mp_public_key, mp_access_token, yape_numero, plin_numero, banco_nombre, banco_titular, banco_cuenta, banco_cci,
                  tapp_id, tapp_tipo_id, tapp_verificado_bcrp, tapp_proveedor_acceso,
                  CASE WHEN tapp_proveedor_api_key IS NOT NULL AND TRIM(tapp_proveedor_api_key) != '' THEN 1 ELSE 0 END AS tapp_configurado
           FROM negocios`
        )
        .all() as Array<Record<string, any>>;

      const unidades = db
        .prepare(
          `SELECT u.id, u.negocio_id, n.nombre AS negocio_nombre, u.conductor_nombre, u.placa, u.modelo, u.color,
                  u.tarifa_base_centavos, u.tarifa_km_centavos, u.calificacion, u.lat, u.lng, u.estado, u.certificada
           FROM unidades_conductores u
           JOIN negocios n ON n.id = u.negocio_id`
        )
        .all() as Array<Record<string, any>>;

      const servicios = db
        .prepare(
          `SELECT s.id, s.negocio_id, n.nombre AS negocio_nombre, n.zona, n.calificacion, s.categoria,
                  s.nombre, s.descripcion, s.precio_centavos, s.duracion_min, s.stock, s.foto_url, s.disponible, s.unidad_medida
           FROM servicios_catalogo s
           JOIN negocios n ON n.id = s.negocio_id`
        )
        .all() as Array<Record<string, any>>;

      const divisas = db
        .prepare(
          `SELECT a.id, a.negocio_id, n.nombre AS negocio_nombre, n.zona, a.moneda_origen, a.moneda_destino, a.tasa_compra, a.tasa_venta
           FROM agentes_cambio a
           JOIN negocios n ON n.id = a.negocio_id`
        )
        .all() as Array<Record<string, any>>;

      const seatRoutes = db
        .prepare(
          `SELECT s.id, s.negocio_id, n.nombre AS negocio_nombre, s.codigo_ruta, s.ruta, s.unidad, s.salida_at, s.precio_centavos, s.total_asientos
           FROM asientos_servicios s
           JOIN negocios n ON n.id = s.negocio_id`
        )
        .all() as Array<Record<string, any>>;

      const seatBookedStmt = db.prepare(
        "SELECT asiento_numero FROM reservas_citas WHERE asiento_servicio_id = ? AND estado != 'CANCELADO'"
      );

      const reglas = db
        .prepare('SELECT rubro, porcentaje_plataforma, porcentaje_referido FROM reglas_comision')
        .all() as Array<Record<string, any>>;

      const pedidos = db
        .prepare(
          `SELECT p.id, p.codigo, p.negocio_id, p.referido_negocio_id, p.categoria, p.unidad_id, p.item_nombre, p.transcripcion,
                  p.monto_centavos, p.contraoferta_centavos, p.metodo_pago, p.pago_gateway, p.pago_referencia, p.pago_estado,
                  p.estado, p.cliente_nombre, p.cliente_telefono,
                  p.cliente_documento_tipo, p.cliente_documento_numero, p.cliente_documento_verificado,
                  p.cliente_direccion_fiscal, p.comprobante_tipo,
                  p.origen_texto, p.destino_texto, p.origen_lat, p.origen_lng, p.destino_lat, p.destino_lng,
                  p.conductor_lat, p.conductor_lng, p.distancia_km, p.eta_min,
                  p.pin_validado, p.pin_validado_at, p.viaje_etapa,
                  p.intentos_pin, p.pin_bloqueado, p.comision_plataforma_centavos,
                  p.comision_referido_centavos, p.comision_retenida_centavos, p.created_at,
                  n.nombre AS negocio_nombre, n.zona AS negocio_zona,
                  n.documento_numero AS emisor_ruc, COALESCE(n.razon_social, n.nombre) AS emisor_razon_social,
                  n.zona AS emisor_direccion,
                  u.lat AS unidad_lat, u.lng AS unidad_lng, u.conductor_nombre, u.placa, u.modelo
           FROM pedidos_ordenes p
           JOIN negocios n ON n.id = p.negocio_id
           LEFT JOIN unidades_conductores u ON u.id = p.unidad_id
           ORDER BY p.id DESC LIMIT 100`
        )
        .all() as Array<Record<string, any>>;

      const recargas = db
        .prepare(
          `SELECT id, negocio_id, monto_centavos, metodo, codigo_operacion, estado, motivo_rechazo, created_at
           FROM negocios_recargas
           ORDER BY id DESC LIMIT 100`
        )
        .all() as Array<Record<string, any>>;

      const emergencias = db
        .prepare(
          `SELECT id, codigo, cliente_nombre, cliente_telefono, solicitante_documento_tipo, solicitante_documento_numero,
                  solicitante_nombre, herido_nombre, ubicacion_texto, lat, lng, mensaje, entidad_objetivo,
                  estado, atendida_por, unidad_lat, unidad_lng, distancia_km, eta_min, sincronizada_todas, created_at
           FROM alertas_emergencias
           ORDER BY id DESC LIMIT 50`
        )
        .all() as Array<Record<string, any>>;

      // Preserve existing RTDB business pin_hash and RTDB order pin_hash/client-created orders
      let existingNegocios: Record<string, any> = {};
      let existingPedidos: Record<string, any> = {};
      try {
        const [curNegRes, curPedRes] = await Promise.all([
          fetch(`${baseUrl}/lachuspa/negocios.json`, { signal: AbortSignal.timeout(6000) }),
          fetch(`${baseUrl}/lachuspa/pedidos.json`, { signal: AbortSignal.timeout(6000) }),
        ]);
        if (curNegRes.ok) {
          existingNegocios = (await curNegRes.json()) || {};
        }
        if (curPedRes.ok) {
          existingPedidos = (await curPedRes.json()) || {};
        }
      } catch {
        existingNegocios = {};
        existingPedidos = {};
      }

      const defaultDemoPins: Record<string, string> = {
        'NEG-TX-01': '2468',
        'NEG-TX-02': '1357',
        'NEG-TU-01': '3691',
        'NEG-TU-02': '4826',
        'NEG-RE-01': '5792',
        'NEG-RE-02': '6428',
        'NEG-FA-01': '7531',
        'NEG-FA-02': '8642',
        'NEG-HO-01': '9513',
        'NEG-CC-01': '7419',
      };

      const negociosMap: Record<string, any> = {};
      for (const n of negocios) {
        const prev = existingNegocios[n.codigo];
        const salt = prev?.pin_salt || `seed-${n.codigo}`;
        const pinHash =
          prev?.pin_hash ||
          sha256Hex(`${salt}:${defaultDemoPins[n.codigo] || crypto.randomInt(1000, 9999)}`);
        const { mp_access_token, ...safeNegocio } = n;
        negociosMap[n.codigo] = {
          ...safeNegocio,
          mp_yape_configurado: Boolean(mp_access_token && String(mp_access_token).trim()),
          tapp_verificado_bcrp: Boolean(n.tapp_verificado_bcrp),
          tapp_configurado: Boolean(n.tapp_configurado),
          pin_salt: salt,
          pin_hash: pinHash,
        };
      }

      const unidadesMap: Record<string, any> = {};
      for (const u of unidades) unidadesMap[String(u.id)] = u;

      const serviciosMap: Record<string, any> = {};
      for (const s of servicios) serviciosMap[String(s.id)] = s;

      const divisasMap: Record<string, any> = {};
      for (const d of divisas) divisasMap[String(d.id)] = d;

      const butacasMap: Record<string, any> = {};
      for (const r of seatRoutes) {
        const booked = (seatBookedStmt.all(r.id) as Array<{ asiento_numero: number }>).map(
          (b) => b.asiento_numero
        );
        butacasMap[String(r.id)] = { ...r, asientos_ocupados: booked };
      }

      const reglasMap: Record<string, any> = {};
      for (const reg of reglas) reglasMap[String(reg.rubro)] = reg;

      const pedidosMap: Record<string, any> = { ...existingPedidos };
      for (const p of pedidos) {
        const { cliente_telefono, ...rest } = p;
        const codeKey = String(p.codigo);
        const prevOrder = existingPedidos[codeKey];
        const cachedPin = orderPinCache.get(codeKey);
        const pinSalt = cachedPin?.pin_salt || prevOrder?.pin_salt || null;
        const pinHash = cachedPin?.pin_hash || prevOrder?.pin_hash || null;
        pedidosMap[codeKey] = {
          ...rest,
          cliente_telefono_masked: maskPhone(String(cliente_telefono || '')),
          ...(pinSalt && pinHash ? { pin_salt: pinSalt, pin_hash: pinHash } : {}),
        };
      }

      const recargasMap: Record<string, any> = {};
      for (const r of recargas) {
        recargasMap[String(r.codigo_operacion)] = r;
      }

      const emergenciasMap: Record<string, any> = {};
      for (const e of emergencias) {
        emergenciasMap[String(e.codigo)] = e;
      }

      const nowIso = new Date().toISOString();
      const payload = {
        meta: {
          seeded: true,
          source: 'server-sqlite',
          updated_at: nowIso,
        },
        negocios: negociosMap,
        unidades: unidadesMap,
        servicios: serviciosMap,
        divisas: divisasMap,
        butacas: butacasMap,
        reglas: reglasMap,
        pedidos: pedidosMap,
        recargas: recargasMap,
        emergencias: emergenciasMap,
      };

      const writeRes = await fetch(`${baseUrl}/lachuspa.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(6000),
      });

      if (!writeRes.ok) {
        syncState.connected = false;
        syncState.lastError = `HTTP ${writeRes.status} sincronizando Firebase RTDB`;
        return;
      }

      syncState.connected = true;
      syncState.lastSyncAt = nowIso;
      syncState.lastError = null;
    } catch (err) {
      syncState.lastError = err instanceof Error ? err.message : 'Error de red Firebase RTDB';
    } finally {
      syncInFlight = null;
      if (syncQueued) {
        syncQueued = false;
        void syncSnapshotToFirebaseRtdb(db);
      }
    }
  })();

  return syncInFlight;
}
