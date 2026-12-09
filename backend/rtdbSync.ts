import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  listReservablesFromDb,
  saveReservableToDb,
  type ReservableUnit,
} from './reservables.ts';

const DEFAULT_RTDB_URL = 'https://spatech-b3edf-default-rtdb.firebaseio.com';
const VALID_RUBROS = new Set([
  'TRANSPORTE',
  'TURISMO',
  'HOTEL',
  'RESTAURANTE',
  'FARMACIA',
  'CASA_CAMBIO',
]);
const VALID_METODOS_PAGO = new Set(['Yape', 'Plin', 'TAPP', 'Efectivo', 'Tarjeta']);
const VALID_ESTADOS_PEDIDO = new Set([
  'PENDIENTE_CONFIRMACION',
  'CONFIRMADO_PREPARACION',
  'ENTREGADO_PAGADO',
  'CANCELADO',
]);
const ESTADO_RANK: Record<string, number> = {
  PENDIENTE_CONFIRMACION: 1,
  CONFIRMADO_PREPARACION: 2,
  ENTREGADO_PAGADO: 3,
  CANCELADO: 3,
};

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

function toList<T = Record<string, any>>(val: unknown): T[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean) as T[];
  if (typeof val === 'object') return Object.values(val).filter(Boolean) as T[];
  return [];
}

function safeJsonParse(raw: unknown): Record<string, any> | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, any>) : null;
  } catch {
    return null;
  }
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
const deletedRtdbPaths = new Set<string>();

export async function deleteRtdbNode(nodePath: string): Promise<void> {
  const clean = nodePath.replace(/^\/+/, '');
  deletedRtdbPaths.add(clean);
  if (process.env.NODE_ENV === 'test' || process.env.DISABLE_FIREBASE_SYNC === 'true') {
    return;
  }
  const baseUrl = getRtdbBaseUrl();
  if (!baseUrl) return;
  try {
    await fetch(`${baseUrl}/lachuspa/${clean}.json`, {
      method: 'DELETE',
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Non-blocking
  }
}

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

/**
 * Aplica un snapshot de Firebase RTDB en SQLite de manera idempotente:
 * preserva IDs originales, sincroniza negocios, servicios, unidades, divisas, pedidos y emergencias.
 */
export function applyRtdbSnapshotToSqlite(
  db: DatabaseSync,
  snap: Record<string, any>,
  options: { skipDeleted?: boolean } = {}
): void {
  const rtdbBizIdToSqliteId = new Map<number, number>();

  const resolveNegocioId = (
    rawId: unknown,
    fallbackNombre?: unknown,
    fallbackRuc?: unknown
  ): number | null => {
    const numId = Number(rawId);
    if (Number.isSafeInteger(numId) && numId > 0) {
      const mapped = rtdbBizIdToSqliteId.get(numId);
      if (mapped) return mapped;
      const rowById = db.prepare('SELECT id FROM negocios WHERE id = ?').get(numId) as
        | { id: number }
        | undefined;
      if (rowById) return rowById.id;
    }
    if (typeof fallbackRuc === 'string' && fallbackRuc.trim()) {
      const rowByRuc = db
        .prepare('SELECT id FROM negocios WHERE documento_numero = ? ORDER BY id ASC LIMIT 1')
        .get(fallbackRuc.trim()) as { id: number } | undefined;
      if (rowByRuc) return rowByRuc.id;
    }
    if (typeof fallbackNombre === 'string' && fallbackNombre.trim()) {
      const rowByName = db
        .prepare('SELECT id FROM negocios WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(?)) ORDER BY id ASC LIMIT 1')
        .get(fallbackNombre.trim()) as { id: number } | undefined;
      if (rowByName) return rowByName.id;
    }
    return null;
  };

  // 1. Negocios
  const negociosList = toList<Record<string, any>>(snap.negocios);
  for (const n of negociosList) {
    if (!n || typeof n.codigo !== 'string' || typeof n.nombre !== 'string') continue;
    const existing = db
      .prepare('SELECT id, saldo, saldo_retenido FROM negocios WHERE codigo = ?')
      .get(n.codigo) as { id: number; saldo: number; saldo_retenido: number } | undefined;

    if (existing) {
      if (Number.isSafeInteger(Number(n.id)) && Number(n.id) > 0) {
        rtdbBizIdToSqliteId.set(Number(n.id), existing.id);
      }
      // Si RTDB trae credenciales PIN y SQLite aún no tiene o tiene placeholder
      if (typeof n.pin_hash === 'string' && typeof n.pin_salt === 'string' && n.pin_hash.length >= 64) {
        const hasCred = db
          .prepare('SELECT negocio_id FROM seguridad_credenciales WHERE negocio_id = ?')
          .get(existing.id);
        if (!hasCred) {
          db.prepare(
            'INSERT OR IGNORE INTO seguridad_credenciales (negocio_id, pin_hash, pin_salt) VALUES (?, ?, ?)'
          ).run(existing.id, n.pin_hash, n.pin_salt);
        }
      }
      continue;
    }

    const safeRubro = VALID_RUBROS.has(String(n.rubro || '').toUpperCase())
      ? String(n.rubro).toUpperCase()
      : 'RESTAURANTE';
    const saldoSafe = Math.max(0, Math.round(Number(n.saldo) || 0));
    const retenidoSafe = Math.max(0, Math.min(saldoSafe, Math.round(Number(n.saldo_retenido) || 0)));
    const rawId = Number(n.id);
    const idAvailable =
      Number.isSafeInteger(rawId) &&
      rawId > 0 &&
      !db.prepare('SELECT id FROM negocios WHERE id = ?').get(rawId);

    const panelIaJsonStr =
      n.panel_ia && typeof n.panel_ia === 'object'
        ? JSON.stringify(n.panel_ia)
        : typeof n.panel_ia_json === 'string'
          ? n.panel_ia_json
          : null;

    const params = [
      n.codigo,
      safeRubro,
      n.nombre,
      n.telefono || '+51984000000',
      n.descripcion || '',
      typeof n.lat === 'number' && Number.isFinite(n.lat) ? n.lat : -13.5167,
      typeof n.lng === 'number' && Number.isFinite(n.lng) ? n.lng : -71.9788,
      n.zona || 'Centro Histórico, Cusco',
      n.en_linea === 0 || n.en_linea === false ? 0 : 1,
      n.activo === 0 || n.activo === false ? 0 : 1,
      saldoSafe,
      retenidoSafe,
      typeof n.calificacion === 'number' && Number.isFinite(n.calificacion) ? n.calificacion : 4.9,
      n.horario_apertura || '07:00',
      n.horario_cierre || '22:30',
      n.abierto_24h ? 1 : 0,
      n.metodos_pago_aceptados || 'Yape,Plin,Efectivo,Tarjeta',
      n.auto_aceptar_pedidos ? 1 : 0,
      n.alerta_voz_activa === 0 || n.alerta_voz_activa === false ? 0 : 1,
      Math.max(100, Math.round(Number(n.tarifa_minima_centavos) || 600)),
      Number(n.radio_cobertura_km) || 8.0,
      n.tipo_persona === 'NATURAL' ? 'NATURAL' : 'JURIDICA',
      n.documento_tipo === 'DNI' ? 'DNI' : 'RUC',
      n.documento_numero || null,
      n.razon_social || null,
      n.tipo_negocio || n.oficio_especifico || 'Comercio Multirubro',
      n.macro_categoria || 'Comercio, Abastecimiento y Ferretería',
      n.oficio_especifico || n.tipo_negocio || 'Comercio Multirubro',
      n.oficio_id || null,
      n.modalidades_venta || 'UNIDAD,SERVICIO',
      panelIaJsonStr,
      n.estado_regla || 'ACTIVO',
      n.motivo_estado || null,
      n.mp_public_key || null,
      n.yape_numero || null,
      n.plin_numero || null,
      n.banco_nombre || null,
      n.banco_titular || null,
      n.banco_cuenta || null,
      n.banco_cci || null,
      n.tapp_id || null,
      n.tapp_tipo_id || 'alias',
      n.tapp_verificado_bcrp ? 1 : 0,
      n.tapp_proveedor_acceso || 'gmoney',
    ];

    let newBizId: number;
    if (idAvailable) {
      db.prepare(`
        INSERT INTO negocios (
          id, codigo, rubro, nombre, telefono, descripcion, lat, lng, zona, en_linea, activo,
          saldo, saldo_retenido, calificacion, horario_apertura, horario_cierre, abierto_24h,
          metodos_pago_aceptados, auto_aceptar_pedidos, alerta_voz_activa,
          tarifa_minima_centavos, radio_cobertura_km,
          tipo_persona, documento_tipo, documento_numero, razon_social, tipo_negocio,
          macro_categoria, oficio_especifico, oficio_id, modalidades_venta, panel_ia_json,
          estado_regla, motivo_estado, mp_public_key, yape_numero, plin_numero,
          banco_nombre, banco_titular, banco_cuenta, banco_cci,
          tapp_id, tapp_tipo_id, tapp_verificado_bcrp, tapp_proveedor_acceso
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(rawId, ...params);
      newBizId = rawId;
    } else {
      const insertBiz = db
        .prepare(`
          INSERT INTO negocios (
            codigo, rubro, nombre, telefono, descripcion, lat, lng, zona, en_linea, activo,
            saldo, saldo_retenido, calificacion, horario_apertura, horario_cierre, abierto_24h,
            metodos_pago_aceptados, auto_aceptar_pedidos, alerta_voz_activa,
            tarifa_minima_centavos, radio_cobertura_km,
            tipo_persona, documento_tipo, documento_numero, razon_social, tipo_negocio,
            macro_categoria, oficio_especifico, oficio_id, modalidades_venta, panel_ia_json,
            estado_regla, motivo_estado, mp_public_key, yape_numero, plin_numero,
            banco_nombre, banco_titular, banco_cuenta, banco_cci,
            tapp_id, tapp_tipo_id, tapp_verificado_bcrp, tapp_proveedor_acceso
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(...params);
      newBizId = Number(insertBiz.lastInsertRowid);
    }

    if (Number.isSafeInteger(rawId) && rawId > 0) {
      rtdbBizIdToSqliteId.set(rawId, newBizId);
    }

    const pinHash =
      typeof n.pin_hash === 'string' && n.pin_hash.length >= 64
        ? n.pin_hash
        : sha256Hex(`seed-${n.codigo}:0000`);
    const pinSalt =
      typeof n.pin_salt === 'string' && n.pin_salt ? n.pin_salt : `seed-${n.codigo}`;
    db.prepare(
      'INSERT OR IGNORE INTO seguridad_credenciales (negocio_id, pin_hash, pin_salt) VALUES (?, ?, ?)'
    ).run(newBizId, pinHash, pinSalt);

    if (saldoSafe !== 0 || retenidoSafe !== 0) {
      db.prepare(`
        INSERT INTO ledger_movimientos
        (cuenta_tipo, negocio_id, tipo, monto_centavos, retenido_delta_centavos, saldo_posterior_centavos, retenido_posterior_centavos, referencia, motivo)
        VALUES ('NEGOCIO', ?, 'AJUSTE', ?, ?, ?, ?, ?, 'Sincronización inicial desde Firebase RTDB')
      `).run(newBizId, saldoSafe, retenidoSafe, saldoSafe, retenidoSafe, `RTDB-INIT-${n.codigo}`);
    }
  }

  // 2. Servicios de catálogo (preserva productos/servicios creados desde Firebase RTDB / móvil)
  const serviciosList = toList<Record<string, any>>(snap.servicios);
  for (const s of serviciosList) {
    if (!s || typeof s.nombre !== 'string') continue;
    if (options.skipDeleted && s.id !== undefined && deletedRtdbPaths.has(`servicios/${s.id}`)) {
      continue;
    }
    const negId = resolveNegocioId(s.negocio_id, s.negocio_nombre);
    if (!negId) continue;

    const rawSrvId = Number(s.id);
    const existsById =
      Number.isSafeInteger(rawSrvId) && rawSrvId > 0
        ? db.prepare('SELECT id FROM servicios_catalogo WHERE id = ?').get(rawSrvId)
        : undefined;
    const existsByName = db
      .prepare('SELECT id FROM servicios_catalogo WHERE negocio_id = ? AND nombre = ?')
      .get(negId, s.nombre.trim());
    if (existsById || existsByName) continue;

    const safeCat = VALID_RUBROS.has(String(s.categoria || '').toUpperCase())
      ? String(s.categoria).toUpperCase()
      : 'RESTAURANTE';
    const price = Math.max(100, Math.round(Number(s.precio_centavos) || 1000));
    const duracion = Math.max(1, Math.round(Number(s.duracion_min) || 30));
    const stock = Math.max(0, Math.round(Number(s.stock ?? 20)));
    const attrJson =
      s.atributos && typeof s.atributos === 'object'
        ? JSON.stringify(s.atributos)
        : typeof s.atributos_json === 'string'
          ? s.atributos_json
          : null;

    if (Number.isSafeInteger(rawSrvId) && rawSrvId > 0) {
      db.prepare(`
        INSERT OR IGNORE INTO servicios_catalogo (
          id, negocio_id, categoria, nombre, descripcion, precio_centavos, duracion_min, stock,
          foto_url, disponible, unidad_medida, atributos_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        rawSrvId,
        negId,
        safeCat,
        s.nombre.trim(),
        typeof s.descripcion === 'string' ? s.descripcion : '',
        price,
        duracion,
        stock,
        typeof s.foto_url === 'string' ? s.foto_url : null,
        s.disponible === 0 ? 0 : 1,
        typeof s.unidad_medida === 'string' && s.unidad_medida.trim() ? s.unidad_medida.trim() : 'Unidad',
        attrJson
      );
    } else {
      db.prepare(`
        INSERT INTO servicios_catalogo (
          negocio_id, categoria, nombre, descripcion, precio_centavos, duracion_min, stock,
          foto_url, disponible, unidad_medida, atributos_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        negId,
        safeCat,
        s.nombre.trim(),
        typeof s.descripcion === 'string' ? s.descripcion : '',
        price,
        duracion,
        stock,
        typeof s.foto_url === 'string' ? s.foto_url : null,
        s.disponible === 0 ? 0 : 1,
        typeof s.unidad_medida === 'string' && s.unidad_medida.trim() ? s.unidad_medida.trim() : 'Unidad',
        attrJson
      );
    }
  }

  // 3. Unidades de transporte
  const unidadesList = toList<Record<string, any>>(snap.unidades);
  for (const u of unidadesList) {
    if (!u || typeof u.placa !== 'string' || typeof u.conductor_nombre !== 'string') continue;
    if (options.skipDeleted && u.id !== undefined && deletedRtdbPaths.has(`unidades/${u.id}`)) {
      continue;
    }
    const negId = resolveNegocioId(u.negocio_id, u.negocio_nombre);
    if (!negId) continue;
    const rawUId = Number(u.id);
    const existsByPlaca = db
      .prepare('SELECT id FROM unidades_conductores WHERE placa = ?')
      .get(u.placa.trim().toUpperCase());
    const existsById =
      Number.isSafeInteger(rawUId) && rawUId > 0
        ? db.prepare('SELECT id FROM unidades_conductores WHERE id = ?').get(rawUId)
        : undefined;
    if (existsByPlaca || existsById) continue;

    const base = Math.max(100, Math.round(Number(u.tarifa_base_centavos) || 600));
    const km = Math.max(50, Math.round(Number(u.tarifa_km_centavos) || 220));
    const estado =
      u.estado === 'OCUPADO' || u.estado === 'FUERA_SERVICIO' ? u.estado : 'DISPONIBLE';
    if (Number.isSafeInteger(rawUId) && rawUId > 0) {
      db.prepare(`
        INSERT OR IGNORE INTO unidades_conductores (
          id, negocio_id, conductor_nombre, placa, modelo, color,
          tarifa_base_centavos, tarifa_km_centavos, calificacion, lat, lng, estado, certificada
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        rawUId,
        negId,
        u.conductor_nombre,
        u.placa.trim().toUpperCase(),
        u.modelo || 'Toyota Yaris',
        u.color || 'Plata',
        base,
        km,
        typeof u.calificacion === 'number' ? u.calificacion : 4.9,
        typeof u.lat === 'number' ? u.lat : -13.5167,
        typeof u.lng === 'number' ? u.lng : -71.9788,
        estado,
        u.certificada === 0 ? 0 : 1
      );
    }
  }

  // 4. Divisas
  const divisasList = toList<Record<string, any>>(snap.divisas);
  for (const d of divisasList) {
    if (!d || typeof d.moneda_origen !== 'string') continue;
    const negId = resolveNegocioId(d.negocio_id, d.negocio_nombre);
    if (!negId) continue;
    const tc = Number(d.tasa_compra);
    const tv = Number(d.tasa_venta);
    if (!Number.isFinite(tc) || tc <= 0 || !Number.isFinite(tv) || tv <= 0) continue;
    db.prepare(`
      INSERT OR IGNORE INTO agentes_cambio (
        negocio_id, moneda_origen, moneda_destino, tasa_compra, tasa_venta, disponible
      )
      VALUES (?, ?, ?, ?, ?, 1)
    `).run(negId, d.moneda_origen.trim().toUpperCase(), d.moneda_destino || 'PEN', tc, tv);
  }

  // 5. Pedidos (creados en móvil / Firebase RTDB -> SQLite y reconciliación de estado)
  const pedidosList = toList<Record<string, any>>(snap.pedidos);
  for (const p of pedidosList) {
    if (!p || typeof p.codigo !== 'string') continue;
    const codigoClean = p.codigo.trim().toUpperCase();
    if (!codigoClean) continue;
    const negId = resolveNegocioId(p.negocio_id, p.negocio_nombre, p.emisor_ruc);
    if (!negId) continue;
    const refId = p.referido_negocio_id ? resolveNegocioId(p.referido_negocio_id) : null;

    const existingOrder = db
      .prepare('SELECT id, estado, pin_validado, viaje_etapa, negocio_id FROM pedidos_ordenes WHERE codigo = ?')
      .get(codigoClean) as
      | {
          id: number;
          estado: string;
          pin_validado: number;
          viaje_etapa: string | null;
          negocio_id: number;
        }
      | undefined;

    const safeCat = VALID_RUBROS.has(String(p.categoria || '').toUpperCase())
      ? String(p.categoria).toUpperCase()
      : 'RESTAURANTE';
    const safeMetodo = VALID_METODOS_PAGO.has(String(p.metodo_pago || ''))
      ? String(p.metodo_pago)
      : 'Efectivo';
    const safeEstado = VALID_ESTADOS_PEDIDO.has(String(p.estado || ''))
      ? String(p.estado)
      : 'PENDIENTE_CONFIRMACION';

    if (existingOrder) {
      const incomingRank = ESTADO_RANK[safeEstado] ?? 0;
      const currentRank = ESTADO_RANK[existingOrder.estado] ?? 0;
      const pinUpgraded = Boolean(p.pin_validado === 1 && existingOrder.pin_validado !== 1);
      const etapaChanged =
        typeof p.viaje_etapa === 'string' &&
        p.viaje_etapa !== existingOrder.viaje_etapa &&
        safeEstado === existingOrder.estado;

      if (incomingRank > currentRank || pinUpgraded || etapaChanged) {
        db.prepare(`
          UPDATE pedidos_ordenes
          SET estado = ?,
              pin_validado = COALESCE(?, pin_validado),
              pin_validado_at = COALESCE(?, pin_validado_at),
              viaje_etapa = COALESCE(?, viaje_etapa),
              comision_retenida_centavos = COALESCE(?, comision_retenida_centavos),
              pago_estado = COALESCE(?, pago_estado),
              pago_referencia = COALESCE(?, pago_referencia),
              updated_at = datetime('now')
          WHERE id = ?
        `).run(
          incomingRank >= currentRank ? safeEstado : existingOrder.estado,
          p.pin_validado === 1 ? 1 : null,
          typeof p.pin_validado_at === 'string' ? p.pin_validado_at : null,
          typeof p.viaje_etapa === 'string' ? p.viaje_etapa : null,
          Number.isFinite(Number(p.comision_retenida_centavos))
            ? Number(p.comision_retenida_centavos)
            : null,
          typeof p.pago_estado === 'string' ? p.pago_estado : null,
          typeof p.pago_referencia === 'string' ? p.pago_referencia : null,
          existingOrder.id
        );
      }
      continue;
    }

    const rawPedId = Number(p.id);
    const idAvailable =
      Number.isSafeInteger(rawPedId) &&
      rawPedId > 0 &&
      !db.prepare('SELECT id FROM pedidos_ordenes WHERE id = ?').get(rawPedId);

    const srvIdValid =
      Number.isSafeInteger(Number(p.servicio_id)) &&
      db.prepare('SELECT id FROM servicios_catalogo WHERE id = ?').get(Number(p.servicio_id))
        ? Number(p.servicio_id)
        : null;
    const unitIdValid =
      Number.isSafeInteger(Number(p.unidad_id)) &&
      db.prepare('SELECT id FROM unidades_conductores WHERE id = ?').get(Number(p.unidad_id))
        ? Number(p.unidad_id)
        : null;

    const pinSalt =
      typeof p.pin_salt === 'string' && p.pin_salt ? p.pin_salt : `ord-${codigoClean}`;
    const pinHash =
      typeof p.pin_hash === 'string' && p.pin_hash
        ? p.pin_hash
        : sha256Hex(`${pinSalt}:0000`);
    const montoCentavos = Math.max(100, Math.round(Number(p.monto_centavos) || 1000));

    const orderParams = [
      codigoClean,
      negId,
      refId,
      p.promotor_codigo || null,
      safeCat,
      srvIdValid,
      unitIdValid,
      String(p.item_nombre || 'Pedido La Chuspa'),
      String(p.transcripcion || p.item_nombre || ''),
      montoCentavos,
      safeMetodo,
      safeEstado,
      String(p.cliente_nombre || 'Cliente La Chuspa'),
      String(p.cliente_telefono || p.cliente_telefono_masked || '+51984000000'),
      p.cliente_documento_tipo || null,
      p.cliente_documento_numero || null,
      p.cliente_documento_verificado ? 1 : 0,
      p.cliente_direccion_fiscal || null,
      p.comprobante_tipo || null,
      p.pago_gateway || null,
      p.pago_referencia || null,
      p.pago_estado || null,
      p.origen_texto || null,
      p.destino_texto || null,
      typeof p.origen_lat === 'number' ? p.origen_lat : null,
      typeof p.origen_lng === 'number' ? p.origen_lng : null,
      typeof p.destino_lat === 'number' ? p.destino_lat : null,
      typeof p.destino_lng === 'number' ? p.destino_lng : null,
      typeof p.conductor_lat === 'number' ? p.conductor_lat : null,
      typeof p.conductor_lng === 'number' ? p.conductor_lng : null,
      typeof p.distancia_km === 'number' ? p.distancia_km : null,
      Number.isFinite(Number(p.eta_min)) ? Math.round(Number(p.eta_min)) : null,
      p.fecha_hora_reserva || null,
      pinHash,
      pinSalt,
      Number(p.intentos_pin) || 0,
      p.pin_bloqueado ? 1 : 0,
      p.pin_validado ? 1 : 0,
      p.pin_validado_at || null,
      p.viaje_etapa || null,
      Number(p.comision_plataforma_centavos) || 0,
      Number(p.comision_referido_centavos) || 0,
      Number(p.comision_retenida_centavos) || 0,
      Number.isFinite(Number(p.contraoferta_centavos)) ? Number(p.contraoferta_centavos) : null,
    ];

    if (idAvailable) {
      db.prepare(`
        INSERT INTO pedidos_ordenes (
          id, codigo, negocio_id, referido_negocio_id, promotor_codigo, categoria,
          servicio_id, unidad_id, item_nombre, transcripcion, monto_centavos,
          metodo_pago, estado, cliente_nombre, cliente_telefono,
          cliente_documento_tipo, cliente_documento_numero, cliente_documento_verificado,
          cliente_direccion_fiscal, comprobante_tipo, pago_gateway, pago_referencia, pago_estado,
          origen_texto, destino_texto, origen_lat, origen_lng, destino_lat, destino_lng,
          conductor_lat, conductor_lng, distancia_km, eta_min, fecha_hora_reserva,
          pin_hash, pin_salt, pin_cifrado, intentos_pin, pin_bloqueado,
          pin_validado, pin_validado_at, viaje_etapa,
          comision_plataforma_centavos, comision_referido_centavos, comision_retenida_centavos,
          contraoferta_centavos, expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+4 hours'))
      `).run(rawPedId, ...orderParams);
    } else {
      db.prepare(`
        INSERT INTO pedidos_ordenes (
          codigo, negocio_id, referido_negocio_id, promotor_codigo, categoria,
          servicio_id, unidad_id, item_nombre, transcripcion, monto_centavos,
          metodo_pago, estado, cliente_nombre, cliente_telefono,
          cliente_documento_tipo, cliente_documento_numero, cliente_documento_verificado,
          cliente_direccion_fiscal, comprobante_tipo, pago_gateway, pago_referencia, pago_estado,
          origen_texto, destino_texto, origen_lat, origen_lng, destino_lat, destino_lng,
          conductor_lat, conductor_lng, distancia_km, eta_min, fecha_hora_reserva,
          pin_hash, pin_salt, pin_cifrado, intentos_pin, pin_bloqueado,
          pin_validado, pin_validado_at, viaje_etapa,
          comision_plataforma_centavos, comision_referido_centavos, comision_retenida_centavos,
          contraoferta_centavos, expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+4 hours'))
      `).run(...orderParams);
    }
  }

  // 6. Emergencias
  const emergenciasList = toList<Record<string, any>>(snap.emergencias);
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

  // 7. Unidades Reservables (Sprinter / Van / Bus / Hoteles / Servicios)
  const rtdbReservables = toList<ReservableUnit>(snap.reservables);
  if (rtdbReservables.length > 0) {
    const existingReservables = new Map(
      listReservablesFromDb(db).map((u) => [u.id, u])
    );
    for (const remoteUnit of rtdbReservables) {
      if (!remoteUnit || typeof remoteUnit.id !== 'string' || typeof remoteUnit.name !== 'string') {
        continue;
      }
      const localUnit = existingReservables.get(remoteUnit.id);
      const remoteTs = Date.parse(remoteUnit.lastUpdated || '') || 0;
      const localTs = Date.parse(localUnit?.lastUpdated || '') || 0;
      if (!localUnit || remoteTs > localTs) {
        saveReservableToDb(db, {
          ...remoteUnit,
          lastUpdated: remoteUnit.lastUpdated || new Date().toISOString(),
        });
      }
    }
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
      headers: { 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      syncState.lastError = `HTTP ${res.status} al leer Firebase RTDB`;
      return;
    }
    const snap = (await res.json()) as Record<string, any> | null;
    if (!snap || typeof snap !== 'object') return;

    applyRtdbSnapshotToSqlite(db, snap);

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
          updated_at: new Date().toISOString(),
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
      // Primero incorporar cualquier negocio/producto/pedido nuevo creado en Firebase RTDB (móvil) antes de emitir
      let existingSnap: Record<string, any> = {};
      try {
        const snapRes = await fetch(`${baseUrl}/lachuspa.json`, {
          headers: { 'Cache-Control': 'no-cache' },
          signal: AbortSignal.timeout(6000),
        });
        if (snapRes.ok) {
          existingSnap = (await snapRes.json()) || {};
          if (existingSnap && typeof existingSnap === 'object') {
            applyRtdbSnapshotToSqlite(db, existingSnap, { skipDeleted: true });
          }
        }
      } catch {
        existingSnap = {};
      }

      const existingNegocios = (existingSnap.negocios || {}) as Record<string, any>;
      const existingPedidos = (existingSnap.pedidos || {}) as Record<string, any>;

      const negocios = db
        .prepare(
          `SELECT id, codigo, rubro, nombre, telefono, descripcion, lat, lng, zona, en_linea, activo,
                  saldo, saldo_retenido, calificacion, horario_apertura, horario_cierre, abierto_24h,
                  metodos_pago_aceptados, auto_aceptar_pedidos, alerta_voz_activa, tarifa_minima_centavos, radio_cobertura_km,
                  tipo_persona, documento_tipo, documento_numero, razon_social, tipo_negocio,
                  macro_categoria, oficio_especifico, oficio_id, modalidades_venta, panel_ia_json,
                  estado_regla, motivo_estado,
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
                  s.nombre, s.descripcion, s.precio_centavos, s.duracion_min, s.stock, s.foto_url, s.disponible,
                  s.unidad_medida, s.atributos_json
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
          `SELECT p.id, p.codigo, p.negocio_id, p.referido_negocio_id, p.categoria, p.servicio_id, p.unidad_id, p.item_nombre, p.transcripcion,
                  p.monto_centavos, p.contraoferta_centavos, p.metodo_pago, p.pago_gateway, p.pago_referencia, p.pago_estado,
                  p.estado, p.cliente_nombre, p.cliente_telefono,
                  p.cliente_documento_tipo, p.cliente_documento_numero, p.cliente_documento_verificado,
                  p.cliente_direccion_fiscal, p.comprobante_tipo, p.comprobante_serie, p.comprobante_numero,
                  p.comprobante_emitido_at, p.comprobante_hash, p.comprobante_sunat_estado,
                  p.origen_texto, p.destino_texto, p.origen_lat, p.origen_lng, p.destino_lat, p.destino_lng,
                  p.conductor_lat, p.conductor_lng, p.distancia_km, p.eta_min, p.fecha_hora_reserva,
                  p.pin_hash, p.pin_salt, p.pin_validado, p.pin_validado_at, p.viaje_etapa,
                  p.intentos_pin, p.pin_bloqueado, p.comision_plataforma_centavos,
                  p.comision_referido_centavos, p.comision_retenida_centavos, p.created_at, p.updated_at,
                  n.nombre AS negocio_nombre, n.zona AS negocio_zona,
                  n.documento_numero AS emisor_ruc, COALESCE(n.razon_social, n.nombre) AS emisor_razon_social,
                  n.zona AS emisor_direccion,
                  u.lat AS unidad_lat, u.lng AS unidad_lng, u.conductor_nombre, u.placa, u.modelo
           FROM pedidos_ordenes p
           JOIN negocios n ON n.id = p.negocio_id
           LEFT JOIN unidades_conductores u ON u.id = p.unidad_id
           ORDER BY p.id DESC LIMIT 120`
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
        const { mp_access_token, panel_ia_json, ...safeNegocio } = n;
        const parsedPanel = safeJsonParse(panel_ia_json);
        negociosMap[n.codigo] = {
          ...safeNegocio,
          ...(parsedPanel ? { panel_ia: parsedPanel } : prev?.panel_ia ? { panel_ia: prev.panel_ia } : {}),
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
      for (const s of servicios) {
        const { atributos_json, ...restSrv } = s;
        const parsedAttrs = safeJsonParse(atributos_json);
        serviciosMap[String(s.id)] = {
          ...restSrv,
          ...(parsedAttrs ? { atributos: parsedAttrs } : {}),
        };
      }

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
        const { cliente_telefono, pin_hash: sqlPinHash, pin_salt: sqlPinSalt, ...rest } = p;
        const codeKey = String(p.codigo);
        const prevOrder = existingPedidos[codeKey];
        const cachedPin = orderPinCache.get(codeKey);
        const pinSalt = cachedPin?.pin_salt || prevOrder?.pin_salt || (typeof sqlPinSalt === 'string' && sqlPinSalt ? sqlPinSalt : null);
        const pinHash =
          cachedPin?.pin_hash ||
          prevOrder?.pin_hash ||
          (typeof sqlPinHash === 'string' && /^[a-f0-9]{64}$/i.test(sqlPinHash) ? sqlPinHash : null);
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

      const reservablesMap: Record<string, any> = {};
      const existingReservables = (existingSnap.reservables || {}) as Record<string, any>;
      for (const [k, v] of Object.entries(existingReservables)) {
        if (v && typeof v === 'object') {
          reservablesMap[k.replace(/[.#$\[\]/]/g, '_')] = v;
        }
      }
      for (const u of listReservablesFromDb(db)) {
        const key = String(u.id).replace(/[.#$\[\]/]/g, '_');
        const prev = reservablesMap[key];
        const prevTs = Date.parse(prev?.lastUpdated || '') || 0;
        const localTs = Date.parse(u.lastUpdated || '') || 0;
        if (!prev || localTs >= prevTs) {
          reservablesMap[key] = u;
        }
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
        reservables: reservablesMap,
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
