import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../backend/app.ts';
import { initDatabase, seedDatabase } from '../backend/db.ts';
import { auditarLibroContable, expireStaleOrders } from '../backend/finance.ts';
import { applyRtdbSnapshotToSqlite } from '../backend/rtdbSync.ts';
import { hashPin, validateProductionEnv } from '../backend/security.ts';

async function startTestServer() {
  process.env.DISABLE_FIREBASE_SYNC = 'true';
  process.env.JWT_SECRET = 'la_chuspa_test_secret_key_with_more_than_32_characters_ok';
  process.env.SUPERADMIN_PIN = '998877';
  process.env.WHATSAPP_VERIFY_TOKEN = 'cusco_wa_verify_token';

  const db = initDatabase(':memory:');
  seedDatabase(db);
  const app = createApp({ db, skipRateLimit: true });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  async function req(
    method: string,
    path: string,
    body?: unknown,
    token?: string
  ): Promise<{ status: number; data: any }> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let data: any = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    return { status: res.status, data };
  }

  return { db, server, req };
}

test('1. Autenticación RBAC: 401 sin sesión, 403 con otro negocio o rol cruzado', async () => {
  const { server, req } = await startTestServer();
  try {
    const noAuth = await req('GET', '/api/negocio/1/resumen');
    assert.equal(noAuth.status, 401);

    const noAdmin = await req('GET', '/api/admin/panel');
    assert.equal(noAdmin.status, 401);

    // Login taxi #1 (NEG-TX-01, PIN 2468)
    const loginTx1 = await req('POST', '/api/negocio/login', { codigo: 'NEG-TX-01', pin: '2468' });
    assert.equal(loginTx1.status, 200);
    const tx1Token = loginTx1.data.token;

    // Negocio 1 intenta leer Negocio 3 -> 403
    const crossBiz = await req('GET', '/api/negocio/3/resumen', undefined, tx1Token);
    assert.equal(crossBiz.status, 403);

    // Negocio 1 intenta ruta de admin -> 403
    const bizToAdmin = await req('GET', '/api/admin/panel', undefined, tx1Token);
    assert.equal(bizToAdmin.status, 403);

    // Login admin
    const loginAdmin = await req('POST', '/api/admin/login', { pin: '998877' });
    assert.equal(loginAdmin.status, 200);
    const adminToken = loginAdmin.data.token;

    // Admin intenta ruta de negocio -> 403
    const adminToBiz = await req('GET', '/api/negocio/1/resumen', undefined, adminToken);
    assert.equal(adminToBiz.status, 403);
  } finally {
    server.close();
  }
});

test('2. Recargas: queda pendiente, no altera saldo, código único, solo admin aprueba una vez', async () => {
  const { db, server, req } = await startTestServer();
  try {
    const loginTx2 = await req('POST', '/api/negocio/login', { codigo: 'NEG-TX-02', pin: '1357' });
    assert.equal(loginTx2.status, 200);
    const tx2Id = loginTx2.data.negocio.id;
    const tx2Token = loginTx2.data.token;
    assert.equal(loginTx2.data.negocio.saldo, 0);

    // Solicitar recarga de S/ 50.00
    const rec = await req(
      'POST',
      `/api/negocio/${tx2Id}/recargas`,
      { monto_centavos: 5000, metodo: 'Yape', codigo_operacion: 'YAPE-991122' },
      tx2Token
    );
    assert.equal(rec.status, 201);
    assert.equal(rec.data.recarga.estado, 'PENDIENTE');

    // Saldo sigue en 0 mientras está pendiente
    const resumenPend = await req('GET', `/api/negocio/${tx2Id}/resumen`, undefined, tx2Token);
    assert.equal(resumenPend.data.negocio.saldo, 0);

    // Mismo código de operación no se registra dos veces
    const dup = await req(
      'POST',
      `/api/negocio/${tx2Id}/recargas`,
      { monto_centavos: 5000, metodo: 'Yape', codigo_operacion: 'YAPE-991122' },
      tx2Token
    );
    assert.equal(dup.status, 409);

    // Login admin y aprobar recarga
    const loginAdmin = await req('POST', '/api/admin/login', { pin: '998877' });
    const adminToken = loginAdmin.data.token;
    const recId = rec.data.recarga.id;

    const aprobar1 = await req('POST', `/api/admin/recargas/${recId}/aprobar`, {}, adminToken);
    assert.equal(aprobar1.status, 200);
    assert.equal(aprobar1.data.saldo, 5000);

    // No se puede aprobar de nuevo
    const aprobar2 = await req('POST', `/api/admin/recargas/${recId}/aprobar`, {}, adminToken);
    assert.equal(aprobar2.status, 409);

    const audit = auditarLibroContable(db);
    assert.equal(audit.cuadra, true);
  } finally {
    server.close();
  }
});

test('3. Saldo insuficiente (402), retención al aceptar, cobro al validar PIN y liberación al cancelar', async () => {
  const { db, server, req } = await startTestServer();
  try {
    // Unidad #3 pertenece a NEG-TX-02 (saldo = 0)
    const dir = await req('GET', '/api/public/directorio');
    const unitTx2 = dir.data.unidades.find((u: any) => u.placa === 'X2C-778');
    assert.ok(unitTx2);

    // Crear pedido de taxi (precio calculado en servidor, ignorando cualquier precio enviado)
    const taxiOrder = await req('POST', '/api/public/taxi/pedir', {
      unidad_id: unitTx2.id,
      metodo_pago: 'Efectivo',
      cliente_nombre: 'Sofía Vargas',
      cliente_telefono: '+51984998877',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
      destino_texto: 'Aeropuerto Velasco Astete',
      precio_centavos: 1, // Intento de manipulación ignorado por servidor
    });
    assert.equal(taxiOrder.status, 201);
    assert.ok(taxiOrder.data.pedido.monto_centavos >= 1200);
    const pinCliente = taxiOrder.data.cliente_pin;
    assert.match(pinCliente, /^\d{4}$/);

    const loginTx2 = await req('POST', '/api/negocio/login', { codigo: 'NEG-TX-02', pin: '1357' });
    const tx2Id = loginTx2.data.negocio.id;
    const tx2Token = loginTx2.data.token;

    // Sin saldo -> 402 y pedido sigue pendiente
    const acceptFail = await req(
      'POST',
      `/api/negocio/${tx2Id}/pedidos/${taxiOrder.data.pedido.id}/aceptar`,
      {},
      tx2Token
    );
    assert.equal(acceptFail.status, 402);

    const checkPend = await req('GET', `/api/public/pedidos/${taxiOrder.data.pedido.codigo}`);
    assert.equal(checkPend.data.pedido.estado, 'PENDIENTE_CONFIRMACION');
    assert.equal(checkPend.data.pedido.pin_hash, undefined);
    assert.equal(checkPend.data.pedido.cliente_pin, undefined);

    // El negocio recarga saldo via admin
    const loginAdmin = await req('POST', '/api/admin/login', { pin: '998877' });
    const adminToken = loginAdmin.data.token;
    await req(
      'POST',
      '/api/admin/ajustes-saldo',
      { negocio_id: tx2Id, delta_centavos: 10000, motivo: 'Crédito de prueba' },
      adminToken
    );

    // Ahora acepta -> retiene comisión (3%)
    const acceptOk = await req(
      'POST',
      `/api/negocio/${tx2Id}/pedidos/${taxiOrder.data.pedido.id}/aceptar`,
      {},
      tx2Token
    );
    assert.equal(acceptOk.status, 200);
    assert.equal(acceptOk.data.pedido.estado, 'CONFIRMADO_PREPARACION');
    const retencion = acceptOk.data.pedido.comision_retenida_centavos;
    assert.ok(retencion > 0);

    // Aceptar dos veces -> 409, no retiene dos veces
    const acceptDup = await req(
      'POST',
      `/api/negocio/${tx2Id}/pedidos/${taxiOrder.data.pedido.id}/aceptar`,
      {},
      tx2Token
    );
    assert.equal(acceptDup.status, 409);

    // Cancelar pedido aceptado -> libera retención
    const cancel1 = await req(
      'POST',
      `/api/public/pedidos/${taxiOrder.data.pedido.codigo}/cancelar`,
      { cliente_telefono: '+51984998877' }
    );
    assert.equal(cancel1.status, 200);
    assert.equal(cancel1.data.pedido.estado, 'CANCELADO');

    // Cancelar dos veces -> 409
    const cancel2 = await req(
      'POST',
      `/api/public/pedidos/${taxiOrder.data.pedido.codigo}/cancelar`,
      { cliente_telefono: '+51984998877' }
    );
    assert.equal(cancel2.status, 409);

    const resumenAfterCancel = await req('GET', `/api/negocio/${tx2Id}/resumen`, undefined, tx2Token);
    assert.equal(resumenAfterCancel.data.negocio.saldo, 10000);
    assert.equal(resumenAfterCancel.data.negocio.saldo_retenido, 0);

    assert.equal(auditarLibroContable(db).cuadra, true);
  } finally {
    server.close();
  }
});

test('4. Bloqueo tras 5 PIN incorrectos (423) y flujo completo de reserva referida 10%+10%', async () => {
  const { db, server, req } = await startTestServer();
  try {
    // Configurar regla TURISMO: 10% plataforma + 10% referido
    const loginAdmin = await req('POST', '/api/admin/login', { pin: '998877' });
    const adminToken = loginAdmin.data.token;
    const ruleUpd = await req(
      'PUT',
      '/api/admin/reglas-comision/TURISMO',
      { porcentaje_plataforma: 10, porcentaje_referido: 10 },
      adminToken
    );
    assert.equal(ruleUpd.status, 200);

    // Parte A: 5 PIN incorrectos bloquean pedido aunque luego se envíe el PIN correcto
    const dir = await req('GET', '/api/public/directorio');
    const farmacia = dir.data.negocios.find((n: any) => n.codigo === 'NEG-FA-01');
    const med = dir.data.servicios.find((s: any) => s.negocio_id === farmacia.id);

    const pedFarm = await req('POST', '/api/public/pedidos', {
      negocio_id: farmacia.id,
      servicio_id: med.id,
      categoria: 'FARMACIA',
      metodo_pago: 'Yape',
      cliente_nombre: 'Lucas Mendoza',
      cliente_telefono: '+51984555111',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
    });
    assert.equal(pedFarm.status, 201);
    const rightPin = pedFarm.data.cliente_pin;

    const loginFarm = await req('POST', '/api/negocio/login', { codigo: 'NEG-FA-01', pin: '7531' });
    const farmToken = loginFarm.data.token;

    // PIN no debe aparecer en bandeja del negocio
    const bandejaFarm = await req('GET', `/api/negocio/${farmacia.id}/pedidos`, undefined, farmToken);
    const ordenEnBandeja = bandejaFarm.data.pedidos.find((p: any) => p.id === pedFarm.data.pedido.id);
    assert.equal(ordenEnBandeja.pin_hash, undefined);
    assert.equal(ordenEnBandeja.pin_salt, undefined);
    assert.equal(ordenEnBandeja.pin_prestador, undefined);

    await req(
      'POST',
      `/api/negocio/${farmacia.id}/pedidos/${pedFarm.data.pedido.id}/aceptar`,
      {},
      farmToken
    );

    const wrongPin = rightPin === '9182' ? '8273' : '9182';
    for (let i = 1; i <= 4; i++) {
      const r = await req(
        'POST',
        `/api/negocio/${farmacia.id}/pedidos/${pedFarm.data.pedido.id}/entregar`,
        { pin: wrongPin },
        farmToken
      );
      assert.equal(r.status, 400);
    }
    // 5to intento -> 423
    const fifth = await req(
      'POST',
      `/api/negocio/${farmacia.id}/pedidos/${pedFarm.data.pedido.id}/entregar`,
      { pin: wrongPin },
      farmToken
    );
    assert.equal(fifth.status, 423);

    // Ahora intenta con el PIN CORRECTO -> sigue bloqueado (423)!
    const afterLock = await req(
      'POST',
      `/api/negocio/${farmacia.id}/pedidos/${pedFarm.data.pedido.id}/entregar`,
      { pin: rightPin },
      farmToken
    );
    assert.equal(afterLock.status, 423);

    // Parte B: Reserva referida (Taxista NEG-TX-01 reserva guía S/ 100.00 -> 10% + 10%)
    const loginGuia = await req('POST', '/api/negocio/login', { codigo: 'NEG-TU-01', pin: '3691' });
    const guiaId = loginGuia.data.negocio.id;
    const guiaToken = loginGuia.data.token;
    const saldoInicialGuia = loginGuia.data.negocio.saldo;

    // Creamos un servicio exacto de S/ 100.00 (10000 centavos) para verificar el cálculo exacto del PDF
    const newTour = await req(
      'POST',
      `/api/negocio/${guiaId}/servicios`,
      { nombre: 'Tour Privado S/ 100', precio_centavos: 10000, duracion_min: 180, stock: 5 },
      guiaToken
    );
    assert.equal(newTour.status, 201);

    const loginTx1 = await req('POST', '/api/negocio/login', { codigo: 'NEG-TX-01', pin: '2468' });
    const tx1Id = loginTx1.data.negocio.id;
    const tx1Token = loginTx1.data.token;
    const saldoInicialTx1 = loginTx1.data.negocio.saldo;

    const reserva = await req(
      'POST',
      `/api/negocio/${tx1Id}/reservas-referidas`,
      {
        negocio_destino_id: guiaId,
        servicio_id: newTour.data.servicio.id,
        cliente_nombre: 'Emma Watson',
        cliente_telefono: '+51999111222',
      },
      tx1Token
    );
    assert.equal(reserva.status, 201);
    // El taxista referidor NUNCA ve el PIN en la respuesta ni en su lista
    assert.equal(reserva.data.pedido.pin_prestador, undefined);
    assert.equal(reserva.data.pedido.pin_cifrado, undefined);

    // El guía acepta (retiene 2000 = 20 soles)
    const guiaAccept = await req(
      'POST',
      `/api/negocio/${guiaId}/pedidos/${reserva.data.pedido.id}/aceptar`,
      {},
      guiaToken
    );
    assert.equal(guiaAccept.status, 200);
    assert.equal(guiaAccept.data.pedido.comision_retenida_centavos, 2000);

    // El guía ve su PIN en su bandeja de PRESTADOR
    const guiaBandeja = await req(
      'GET',
      `/api/negocio/${guiaId}/pedidos?rol=PRESTADOR`,
      undefined,
      guiaToken
    );
    const refEnGuia = guiaBandeja.data.pedidos.find((p: any) => p.id === reserva.data.pedido.id);
    assert.match(refEnGuia.pin_prestador, /^\d{4}$/);

    // El guía NO puede validarse a sí mismo -> 403
    const selfValidate = await req(
      'POST',
      `/api/negocio/${guiaId}/pedidos/${reserva.data.pedido.id}/entregar`,
      { pin: refEnGuia.pin_prestador },
      guiaToken
    );
    assert.equal(selfValidate.status, 403);

    // El taxista referidor sí valida -> Guía -20, Taxista +10, Plataforma +10
    const refValidate = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${reserva.data.pedido.id}/entregar`,
      { pin: refEnGuia.pin_prestador },
      tx1Token
    );
    assert.equal(refValidate.status, 200);
    assert.equal(refValidate.data.pedido.estado, 'ENTREGADO_PAGADO');

    const resGuia = await req('GET', `/api/negocio/${guiaId}/resumen`, undefined, guiaToken);
    const resTx1 = await req('GET', `/api/negocio/${tx1Id}/resumen`, undefined, tx1Token);
    assert.equal(resGuia.data.negocio.saldo, saldoInicialGuia - 2000);
    assert.equal(resTx1.data.negocio.saldo, saldoInicialTx1 + 1000);

    const audit = auditarLibroContable(db);
    assert.equal(audit.cuadra, true);
    assert.equal(audit.ingresos_plataforma_centavos, 1000);
  } finally {
    server.close();
  }
});

test('5. Separación estricta por categorías e inmutabilidad del libro contable', async () => {
  const { db, server, req } = await startTestServer();
  try {
    const dir = await req('GET', '/api/public/directorio');
    const taxiBiz = dir.data.negocios.find((n: any) => n.rubro === 'TRANSPORTE');
    const tourBiz1 = dir.data.negocios.find((n: any) => n.codigo === 'NEG-TU-01');
    const tourItem = dir.data.servicios.find(
      (s: any) => s.categoria === 'TURISMO' && s.negocio_id === tourBiz1.id
    );

    // Intento de enviar un tour al negocio de taxi -> rechazado 400
    const mismatch1 = await req('POST', '/api/public/pedidos', {
      negocio_id: taxiBiz.id,
      servicio_id: tourItem.id,
      categoria: 'TURISMO',
      metodo_pago: 'Efectivo',
      cliente_nombre: 'Test Mismatch',
      cliente_telefono: '+51984000111',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
    });
    assert.equal(mismatch1.status, 400);

    // Intento de enviar servicio_id de otro negocio aunque coincida categoría -> rechazado 400
    const tourBiz2 = dir.data.negocios.find((n: any) => n.codigo === 'NEG-TU-02');
    const mismatch2 = await req('POST', '/api/public/pedidos', {
      negocio_id: tourBiz2.id,
      servicio_id: tourItem.id, // pertenece a NEG-TU-01
      categoria: 'TURISMO',
      metodo_pago: 'Efectivo',
      cliente_nombre: 'Test Cross Item',
      cliente_telefono: '+51984000112',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
    });
    assert.equal(mismatch2.status, 400);

    // Inmutabilidad SQLite de ledger_movimientos
    assert.throws(() => {
      db.prepare('UPDATE ledger_movimientos SET monto_centavos = 999999 WHERE id = 1').run();
    }, /inmutable/);
    assert.throws(() => {
      db.prepare('DELETE FROM ledger_movimientos WHERE id = 1').run();
    }, /inmutable/);
  } finally {
    server.close();
  }
});

test('6. Producción sin secretos falla al arrancar, expiración automática libera retención, butacas sin choques', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevJwt = process.env.JWT_SECRET;
  try {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'corto';
    assert.throws(() => validateProductionEnv(), /JWT_SECRET/);
  } finally {
    process.env.NODE_ENV = prevEnv;
    process.env.JWT_SECRET = prevJwt;
  }

  const { db, server, req } = await startTestServer();
  try {
    // Probar choque de butacas: asiento 2 ya reservado en seed
    const butacas = await req('GET', '/api/public/butacas');
    const ruta1 = butacas.data.rutas[0];
    const choque = await req('POST', '/api/public/butacas/reservar', {
      asiento_servicio_id: ruta1.id,
      asiento_numero: 2,
      cliente_nombre: 'Otro Pasajero',
      cliente_telefono: '+51999888777',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
    });
    assert.equal(choque.status, 409);

    // Probar expiración automática de pedido aceptado liberando retención
    const dir = await req('GET', '/api/public/directorio');
    const rest = dir.data.negocios.find((n: any) => n.codigo === 'NEG-RE-01');
    const plato = dir.data.servicios.find((s: any) => s.negocio_id === rest.id);
    const ped = await req('POST', '/api/public/pedidos', {
      negocio_id: rest.id,
      servicio_id: plato.id,
      categoria: 'RESTAURANTE',
      metodo_pago: 'Tarjeta',
      cliente_nombre: 'Ana Prado',
      cliente_telefono: '+51984321654',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
    });
    const loginRest = await req('POST', '/api/negocio/login', { codigo: 'NEG-RE-01', pin: '5792' });
    await req(
      'POST',
      `/api/negocio/${rest.id}/pedidos/${ped.data.pedido.id}/aceptar`,
      {},
      loginRest.data.token
    );
    // Simular vencimiento
    db.prepare("UPDATE pedidos_ordenes SET expires_at = datetime('now', '-5 minutes') WHERE id = ?").run(
      ped.data.pedido.id
    );
    const expiredCount = expireStaleOrders(db);
    assert.equal(expiredCount, 1);

    const resumenRest = await req('GET', `/api/negocio/${rest.id}/resumen`, undefined, loginRest.data.token);
    assert.equal(resumenRest.data.negocio.saldo_retenido, 0);
    assert.equal(auditarLibroContable(db).cuadra, true);
  } finally {
    server.close();
  }
});

test('7. Panel Multinegocio: auto-registro, configuración de horario/pagos/voz, flota de taxis, cambio de PIN y RBAC', async () => {
  const { server, req } = await startTestServer();
  try {
    // Auto-registro de un nuevo negocio de transporte
    const reg = await req('POST', '/api/public/negocios/registro', {
      rubro: 'TRANSPORTE',
      nombre: 'Taxis Imperiales Cusco',
      telefono: '+51984777888',
      zona: 'San Sebastián, Cusco',
      pin: '4321',
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.negocio.rubro, 'TRANSPORTE');
    const bizId = reg.data.negocio.id;
    const bizToken = reg.data.token;
    const bizCodigo = reg.data.negocio.codigo;

    // Otro negocio NO puede configurar este panel -> 403
    const loginOther = await req('POST', '/api/negocio/login', { codigo: 'NEG-TX-01', pin: '2468' });
    const crossCfg = await req(
      'PUT',
      `/api/negocio/${bizId}/configuracion`,
      { nombre: 'Hackeado' },
      loginOther.data.token
    );
    assert.equal(crossCfg.status, 403);

    // El negocio dueño configura horario 24h, pagos, tarifa mínima, radio y alerta de voz
    const cfg = await req(
      'PUT',
      `/api/negocio/${bizId}/configuracion`,
      {
        nombre: 'Taxis Imperiales VIP',
        zona: 'Av. De La Cultura 800, Cusco',
        abierto_24h: true,
        horario_apertura: '05:00',
        horario_cierre: '23:30',
        metodos_pago_aceptados: 'Yape,Plin,Efectivo',
        auto_aceptar_pedidos: true,
        alerta_voz_activa: true,
        tarifa_minima_centavos: 800,
        radio_cobertura_km: 15,
      },
      bizToken
    );
    assert.equal(cfg.status, 200);
    assert.equal(cfg.data.negocio.nombre, 'Taxis Imperiales VIP');
    assert.equal(cfg.data.negocio.abierto_24h, true);
    assert.equal(cfg.data.negocio.metodos_pago_aceptados, 'Yape,Plin,Efectivo');
    assert.equal(cfg.data.negocio.tarifa_minima_centavos, 800);
    assert.equal(cfg.data.negocio.radio_cobertura_km, 15);

    // Registra una unidad de taxi y actualiza su estado
    const unitRes = await req(
      'POST',
      `/api/negocio/${bizId}/unidades`,
      {
        conductor_nombre: 'Mateo Quispe',
        placa: 'X9Z-404',
        modelo: 'Toyota Corolla Hybrid',
        color: 'Negro',
        tarifa_base_centavos: 800,
        tarifa_km_centavos: 240,
      },
      bizToken
    );
    assert.equal(unitRes.status, 201);
    const unitId = unitRes.data.unidad.id;

    const unitPatch = await req(
      'PATCH',
      `/api/negocio/${bizId}/unidades/${unitId}`,
      { estado: 'OCUPADO' },
      bizToken
    );
    assert.equal(unitPatch.status, 200);
    assert.equal(unitPatch.data.unidad.estado, 'OCUPADO');

    // Rotación de PIN del panel
    const pinFail = await req(
      'PUT',
      `/api/negocio/${bizId}/pin`,
      { pin_actual: '0000', pin_nuevo: '8765' },
      bizToken
    );
    assert.equal(pinFail.status, 401);

    const pinOk = await req(
      'PUT',
      `/api/negocio/${bizId}/pin`,
      { pin_actual: '4321', pin_nuevo: '8765' },
      bizToken
    );
    assert.equal(pinOk.status, 200);

    // Verifica que inicia sesión con el nuevo PIN
    const relogin = await req('POST', '/api/negocio/login', { codigo: bizCodigo, pin: '8765' });
    assert.equal(relogin.status, 200);
  } finally {
    server.close();
  }
});

test('8. RENIEC/SUNAT, categorías/modalidades, DNI en market, reglas de negocio y entidades SOS', async () => {
  const { db, server, req } = await startTestServer();
  try {
    // 1. Consulta RENIEC / SUNAT con validación estricta
    const badDni = await req('GET', '/api/public/consulta-documento?tipo=DNI&numero=123');
    assert.equal(badDni.status, 400);

    const okDni = await req('GET', '/api/public/consulta-documento?tipo=DNI&numero=44556677');
    assert.equal(okDni.status, 200);
    assert.equal(okDni.data.valid, true);
    assert.equal(okDni.data.tipo, 'DNI');
    assert.equal(okDni.data.numero, '44556677');
    assert.ok(String(okDni.data.nombre_completo || '').length >= 4);

    // 20601234565 posee dígito verificador SUNAT válido
    const okRuc = await req('GET', '/api/public/consulta-documento?tipo=RUC&numero=20601234565');
    assert.equal(okRuc.status, 200);
    assert.equal(okRuc.data.valid, true);
    assert.equal(okRuc.data.tipo, 'RUC');
    assert.equal(okRuc.data.numero, '20601234565');

    // 2. Registro de negocio con RUC, categoría y modalidades + servicio por Arroba
    const regBiz = await req('POST', '/api/public/negocios/registro', {
      rubro: 'RESTAURANTE',
      nombre: 'Market Andino San Blas',
      telefono: '984665544',
      zona: 'San Blas, Cusco',
      pin: '6543',
      tipo_persona: 'JURIDICA',
      documento_tipo: 'RUC',
      documento_numero: '20601234565',
      razon_social: 'MARKET ANDINO SAN BLAS S.A.C.',
      tipo_negocio: 'Minimarket / Bodega',
      modalidades_venta: 'Kilo,Arroba,Unidad',
    });
    assert.equal(regBiz.status, 201);
    const bizId = regBiz.data.negocio.id;
    const bizCodigo = regBiz.data.negocio.codigo;
    const bizToken = regBiz.data.token;
    assert.equal(regBiz.data.negocio.documento_tipo, 'RUC');
    assert.equal(regBiz.data.negocio.documento_numero, '20601234565');
    assert.equal(regBiz.data.negocio.tipo_negocio, 'Minimarket / Bodega');
    assert.equal(regBiz.data.negocio.modalidades_venta, 'Kilo,Arroba,Unidad');

    const svcRes = await req(
      'POST',
      `/api/negocio/${bizId}/servicios`,
      {
        nombre: 'Papa Huayro Seleccionada',
        descripcion: 'Cosecha directa del Valle Sagrado',
        precio_centavos: 2800,
        duracion_min: 15,
        stock: 30,
        unidad_medida: 'Arroba',
      },
      bizToken
    );
    assert.equal(svcRes.status, 201);
    assert.equal(svcRes.data.servicio.unidad_medida, 'Arroba');

    const dirRes = await req('GET', '/api/public/directorio');
    assert.equal(dirRes.status, 200);
    const listedBiz = dirRes.data.negocios.find((n: any) => n.id === bizId);
    assert.ok(listedBiz);
    assert.equal(listedBiz.tipo_negocio, 'Minimarket / Bodega');
    assert.equal(listedBiz.modalidades_venta, 'Kilo,Arroba,Unidad');
    const listedSvc = dirRes.data.servicios.find((s: any) => s.id === svcRes.data.servicio.id);
    assert.ok(listedSvc);
    assert.equal(listedSvc.unidad_medida, 'Arroba');

    // 3. Pedido desde comparador de markets con DNI verificado RENIEC
    const marketOrder = await req('POST', '/api/public/market-pedidos', {
      market_nombre: 'Market Andino San Blas',
      market_zona: 'San Blas, Cusco',
      items_resumen: '1x Arroba Papa Huayro + 2x Leche Gloria',
      monto_centavos: 4180,
      metodo_pago: 'Yape',
      cliente_nombre: 'Lucia Mamani Quispe',
      cliente_telefono: '984123456',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
      tipo_entrega: 'DELIVERY',
    });
    assert.equal(marketOrder.status, 201);
    assert.equal(marketOrder.data.pedido.cliente_documento_tipo, 'DNI');
    assert.equal(marketOrder.data.pedido.cliente_documento_numero, '44556677');
    assert.equal(marketOrder.data.pedido.cliente_documento_verificado, 1);

    // Verificar persistencia para el panel receptor del negocio
    const receptorRow = db
      .prepare('SELECT id, codigo FROM negocios WHERE id = ?')
      .get(marketOrder.data.pedido.negocio_id) as { id: number; codigo: string } | undefined;
    assert.ok(receptorRow);
    const storedOrder = db
      .prepare(
        'SELECT cliente_documento_tipo, cliente_documento_numero, cliente_documento_verificado FROM pedidos_ordenes WHERE id = ?'
      )
      .get(marketOrder.data.pedido.id) as any;
    assert.equal(storedOrder.cliente_documento_tipo, 'DNI');
    assert.equal(storedOrder.cliente_documento_numero, '44556677');
    assert.equal(storedOrder.cliente_documento_verificado, 1);

    // 4. Reglas de activación/suspensión por admin (ESTAFA -> bloquea login 403 -> ACTIVO restaura 200)
    const loginAdmin = await req('POST', '/api/admin/login', { pin: '998877' });
    assert.equal(loginAdmin.status, 200);
    const adminToken = loginAdmin.data.token;

    const suspendEstafa = await req(
      'PATCH',
      `/api/admin/negocios/${bizId}/estado`,
      {
        estado_regla: 'ESTAFA',
        activo: false,
        motivo_estado: 'Cobro indebido reportado por cliente',
      },
      adminToken
    );
    assert.equal(suspendEstafa.status, 200);
    assert.equal(suspendEstafa.data.activo, false);
    assert.equal(suspendEstafa.data.estado_regla, 'ESTAFA');

    const blockedLogin = await req('POST', '/api/negocio/login', { codigo: bizCodigo, pin: '6543' });
    assert.equal(blockedLogin.status, 403);
    assert.match(String(blockedLogin.data.error || ''), /ESTAFA/i);

    const reactivate = await req(
      'PATCH',
      `/api/admin/negocios/${bizId}/estado`,
      { estado_regla: 'ACTIVO', activo: true },
      adminToken
    );
    assert.equal(reactivate.status, 200);
    assert.equal(reactivate.data.activo, true);
    assert.equal(reactivate.data.estado_regla, 'ACTIVO');

    const restoredLogin = await req('POST', '/api/negocio/login', { codigo: bizCodigo, pin: '6543' });
    assert.equal(restoredLogin.status, 200);

    // 5. Alerta SOS dirigida a entidad específica (SERENAZGO)
    const sosRes = await req('POST', '/api/public/emergencias', {
      cliente_nombre: 'Carlos Huaman',
      cliente_telefono: '984776655',
      ubicacion_texto: 'Plaza San Blas, Cusco',
      lat: -13.5149,
      lng: -71.9742,
      mensaje: 'Auxilio inmediato en San Blas',
      entidad_objetivo: 'SERENAZGO',
    });
    assert.equal(sosRes.status, 201);
    assert.equal(sosRes.data.entidad_objetivo, 'SERENAZGO');

    const sosList = await req('GET', '/api/public/emergencias');
    assert.equal(sosList.status, 200);
    const createdSos = sosList.data.emergencias.find((e: any) => e.codigo === sosRes.data.codigo);
    assert.ok(createdSos);
    assert.equal(createdSos.entidad_objetivo, 'SERENAZGO');
  } finally {
    server.close();
  }
});

test('9. Proxy HeyGen Interactive Avatar WebRTC: estado público seguro y validación de sesión/habla', async () => {
  const prevKey = process.env.HEYGEN_API_KEY;
  delete process.env.HEYGEN_API_KEY;
  const { server, req } = await startTestServer();
  try {
    const statusRes = await req('GET', '/api/public/avatar/status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.configured, false);
    assert.equal(statusRes.data.provider, 'realistic-local');
    assert.equal('apiKey' in statusRes.data, false);

    // Sin HEYGEN_API_KEY en el servidor, crear sesión WebRTC responde 503 para degradar al motor local
    const sessionRes = await req('POST', '/api/public/avatar/session', {});
    assert.equal(sessionRes.status, 503);

    // Validación de campos obligatorios en /start, /ice y /speak
    const badStart = await req('POST', '/api/public/avatar/start', { session_id: '' });
    assert.equal(badStart.status, 400);

    const badSpeak = await req('POST', '/api/public/avatar/speak', {
      session_id: 'demo-session',
      text: '',
    });
    assert.equal(badSpeak.status, 400);

    const badStop = await req('POST', '/api/public/avatar/stop', { session_id: '' });
    assert.equal(badStop.status, 400);
  } finally {
    if (prevKey !== undefined) process.env.HEYGEN_API_KEY = prevKey;
    server.close();
  }
});

test('10. DNI/RUC en taxi (solo identidad, sin factura) y emisión de Factura/Boleta SUNAT con IGV en negocios no-taxi', async () => {
  const { db, server, req } = await startTestServer();
  try {
    const loginAdmin = await req('POST', '/api/admin/login', { pin: '998877' });
    assert.equal(loginAdmin.status, 200);
    const adminToken = loginAdmin.data.token;

    const loginTx1 = await req('POST', '/api/negocio/login', { codigo: 'NEG-TX-01', pin: '2468' });
    assert.equal(loginTx1.status, 200);
    const tx1Id = loginTx1.data.negocio.id;
    const tx1Token = loginTx1.data.token;

    await req(
      'POST',
      '/api/admin/ajustes-saldo',
      { negocio_id: tx1Id, delta_centavos: 10000, motivo: 'Saldo para test facturación' },
      adminToken
    );

    const dir = await req('GET', '/api/public/directorio');
    const unitTx1 = dir.data.unidades.find((u: any) => u.negocio_id === tx1Id);
    assert.ok(unitTx1);

    // 1) Pedido de taxi: valida RUC/DNI del pasajero, pero NO emite comprobante electrónico
    const rucLookup = await req('GET', '/api/public/consulta-documento?tipo=RUC&numero=20601234565');
    assert.equal(rucLookup.status, 200);
    assert.equal(rucLookup.data.valid, true);

    const taxiRuc = await req('POST', '/api/public/taxi/pedir', {
      unidad_id: unitTx1.id,
      metodo_pago: 'Tarjeta',
      cliente_nombre: 'INVERSIONES CUSCO SAC',
      cliente_telefono: '+51984112233',
      cliente_documento_tipo: 'RUC',
      cliente_documento_numero: '20601234565',
      cliente_documento_verificado: true,
      cliente_direccion_fiscal: 'AV. EL SOL 450, CUSCO',
      destino_texto: 'Aeropuerto Velasco Astete',
    });
    assert.equal(taxiRuc.status, 201);
    const rucPedido = taxiRuc.data.pedido;
    const rucPin = taxiRuc.data.cliente_pin;
    assert.equal(rucPedido.cliente_documento_tipo, 'RUC');
    assert.equal(rucPedido.cliente_documento_numero, '20601234565');
    assert.equal(rucPedido.comprobante_tipo, null);

    const acceptRuc = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${rucPedido.id}/aceptar`,
      {},
      tx1Token
    );
    assert.equal(acceptRuc.status, 200);

    // Entregar taxi con PIN -> comprobante es null y /comprobante responde 400
    const deliverTaxi = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${rucPedido.id}/entregar`,
      { pin: rucPin },
      tx1Token
    );
    assert.equal(deliverTaxi.status, 200);
    assert.equal(deliverTaxi.data.comprobante, null);

    const taxiCompRes = await req('GET', `/api/public/pedidos/${rucPedido.codigo}/comprobante`);
    assert.equal(taxiCompRes.status, 400);

    // 2) Pedido en Restaurante como EMPRESA con RUC (sí emite FACTURA F001-... con IGV 18%)
    const restBiz = dir.data.negocios.find((n: any) => n.codigo === 'NEG-RE-01');
    const restDish = dir.data.servicios.find((s: any) => s.negocio_id === restBiz.id);
    assert.ok(restBiz && restDish);

    const loginRest = await req('POST', '/api/negocio/login', { codigo: 'NEG-RE-01', pin: '5792' });
    assert.equal(loginRest.status, 200);
    const restToken = loginRest.data.token;

    await req(
      'POST',
      '/api/admin/ajustes-saldo',
      { negocio_id: restBiz.id, delta_centavos: 10000, motivo: 'Saldo restaurante factura test' },
      adminToken
    );

    const restRucRes = await req('POST', '/api/public/pedidos', {
      negocio_id: restBiz.id,
      servicio_id: restDish.id,
      categoria: 'RESTAURANTE',
      metodo_pago: 'Tarjeta',
      cliente_nombre: 'INVERSIONES CUSCO SAC',
      cliente_telefono: '+51984112233',
      cliente_documento_tipo: 'RUC',
      cliente_documento_numero: '20601234565',
      cliente_documento_verificado: true,
      cliente_direccion_fiscal: 'AV. EL SOL 450, CUSCO',
    });
    assert.equal(restRucRes.status, 201);
    const restPedido = restRucRes.data.pedido;
    const restPin = restRucRes.data.cliente_pin;
    assert.equal(restPedido.comprobante_tipo, 'FACTURA');

    const accRest = await req(
      'POST',
      `/api/negocio/${restBiz.id}/pedidos/${restPedido.id}/aceptar`,
      {},
      restToken
    );
    assert.equal(accRest.status, 200);

    const preComp = await req('GET', `/api/public/pedidos/${restPedido.codigo}/comprobante`);
    assert.equal(preComp.status, 409);

    const deliverRest = await req(
      'POST',
      `/api/negocio/${restBiz.id}/pedidos/${restPedido.id}/entregar`,
      { pin: restPin },
      restToken
    );
    assert.equal(deliverRest.status, 200);
    assert.ok(deliverRest.data.comprobante);
    assert.equal(deliverRest.data.comprobante.tipo, 'FACTURA');
    assert.equal(deliverRest.data.comprobante.serie, 'F001');
    assert.match(deliverRest.data.comprobante.numero_completo, /^F001-\d{8}$/);
    assert.equal(deliverRest.data.comprobante.receptor.tipo_doc, 'RUC');
    assert.equal(deliverRest.data.comprobante.receptor.numero_doc, '20601234565');
    assert.equal(deliverRest.data.comprobante.receptor.direccion, 'AV. EL SOL 450, CUSCO');
    assert.equal(
      deliverRest.data.comprobante.op_gravada_centavos + deliverRest.data.comprobante.igv_centavos,
      deliverRest.data.comprobante.total_centavos
    );

    const postComp = await req('GET', `/api/public/pedidos/${restPedido.codigo}/comprobante`);
    assert.equal(postComp.status, 200);
    assert.equal(
      postComp.data.comprobante.numero_completo,
      deliverRest.data.comprobante.numero_completo
    );

    const emitSunatRest = await req(
      'POST',
      `/api/negocio/${restBiz.id}/pedidos/${restPedido.id}/emitir-sunat`,
      {},
      restToken
    );
    assert.equal(emitSunatRest.status, 200);
    assert.equal(emitSunatRest.data.ok, true);
    assert.equal(emitSunatRest.data.comprobante.numero_completo, deliverRest.data.comprobante.numero_completo);

    // 3) Pedido de Market como PERSONA NATURAL con DNI (debe emitir BOLETA B001-... al entregar)
    const mktRes = await req('POST', '/api/public/market-pedidos', {
      market_nombre: 'Supermercados Orión Cusco',
      market_zona: 'Cusco Centro',
      tipo_entrega: 'DELIVERY',
      items_resumen: '1x Leche Evaporada Gloria, 1x Atún',
      monto_centavos: 1180,
      metodo_pago: 'Yape',
      cliente_nombre: 'LUCÍA QUISPE CCORI',
      cliente_telefono: '+51984334455',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
    });
    assert.equal(mktRes.status, 201);
    const mktPedido = mktRes.data.pedido;
    assert.equal(mktPedido.cliente_documento_tipo, 'DNI');
    assert.equal(mktPedido.cliente_documento_numero, '44556677');
    assert.equal(mktPedido.comprobante_tipo, 'BOLETA');

    const mktNegId = mktPedido.negocio_id;
    await req(
      'POST',
      '/api/admin/ajustes-saldo',
      { negocio_id: mktNegId, delta_centavos: 5000, motivo: 'Saldo market boleta test' },
      adminToken
    );

    const negRow = db
      .prepare('SELECT codigo FROM negocios WHERE id = ?')
      .get(mktNegId) as { codigo: string } | undefined;
    assert.ok(negRow);
    const { hash, salt } = hashPin('4455');
    db.prepare('UPDATE seguridad_credenciales SET pin_hash = ?, pin_salt = ? WHERE negocio_id = ?').run(
      hash,
      salt,
      mktNegId
    );
    const loginMkt = await req('POST', '/api/negocio/login', {
      codigo: negRow.codigo,
      pin: '4455',
    });
    assert.equal(loginMkt.status, 200);
    const mktToken = loginMkt.data.token;

    const accMkt = await req(
      'POST',
      `/api/negocio/${mktNegId}/pedidos/${mktPedido.id}/aceptar`,
      {},
      mktToken
    );
    assert.equal(accMkt.status, 200);

    const delMkt = await req(
      'POST',
      `/api/negocio/${mktNegId}/pedidos/${mktPedido.id}/entregar`,
      { pin: mktRes.data.cliente_pin },
      mktToken
    );
    assert.equal(delMkt.status, 200);
    assert.equal(delMkt.data.comprobante.tipo, 'BOLETA');
    assert.equal(delMkt.data.comprobante.serie, 'B001');
    assert.match(delMkt.data.comprobante.numero_completo, /^B001-\d{8}$/);
    assert.equal(delMkt.data.comprobante.total_centavos, 1180);
    assert.equal(delMkt.data.comprobante.op_gravada_centavos, 1000);
    assert.equal(delMkt.data.comprobante.igv_centavos, 180);

    assert.equal(auditarLibroContable(db).cuadra, true);
  } finally {
    server.close();
  }
});

test('11. Regla estricta: sin DNI o RUC del titular NO se permite reservar taxi, negocio, market, divisas ni butacas (HTTP 400)', async () => {
  const { server, req } = await startTestServer();
  try {
    const dir = await req('GET', '/api/public/directorio');
    const unitTx1 = dir.data.unidades[0];
    const rest = dir.data.negocios.find((n: any) => n.codigo === 'NEG-RE-01');
    const plato = dir.data.servicios.find((s: any) => s.negocio_id === rest.id);
    const divisasRes = await req('GET', '/api/public/divisas');
    const divisaBiz = divisasRes.data.tasas[0];
    const butacasRes = await req('GET', '/api/public/butacas');
    const ruta = butacasRes.data.rutas[0];

    const noDniTaxi = await req('POST', '/api/public/taxi/pedir', {
      unidad_id: unitTx1.id,
      metodo_pago: 'Efectivo',
      cliente_nombre: 'Cliente Sin DNI',
      cliente_telefono: '+51984000999',
      destino_texto: 'Aeropuerto Cusco',
    });
    assert.equal(noDniTaxi.status, 400);
    assert.match(String(noDniTaxi.data.error || ''), /obligatorio/i);

    const noDniPedido = await req('POST', '/api/public/pedidos', {
      negocio_id: rest.id,
      servicio_id: plato.id,
      categoria: 'RESTAURANTE',
      metodo_pago: 'Yape',
      cliente_nombre: 'Cliente Sin DNI',
      cliente_telefono: '+51984000999',
    });
    assert.equal(noDniPedido.status, 400);
    assert.match(String(noDniPedido.data.error || ''), /obligatorio/i);

    const noDniMarket = await req('POST', '/api/public/market-pedidos', {
      market_nombre: 'Supermercados Orión Cusco',
      market_zona: 'Cusco Centro',
      items_resumen: '1x Leche',
      monto_centavos: 1000,
      metodo_pago: 'Yape',
      cliente_nombre: 'Cliente Sin DNI',
      cliente_telefono: '+51984000999',
      tipo_entrega: 'DELIVERY',
    });
    assert.equal(noDniMarket.status, 400);
    assert.match(String(noDniMarket.data.error || ''), /obligatorio/i);

    const noDniDivisa = await req('POST', '/api/public/divisas/reservar', {
      negocio_id: divisaBiz.negocio_id,
      moneda: divisaBiz.moneda_origen,
      operacion: 'COMPRA',
      monto_origen: 100,
      cliente_nombre: 'Cliente Sin DNI',
      cliente_telefono: '+51984000999',
    });
    assert.equal(noDniDivisa.status, 400);
    assert.match(String(noDniDivisa.data.error || ''), /obligatorio/i);

    const noDniButaca = await req('POST', '/api/public/butacas/reservar', {
      asiento_servicio_id: ruta.id,
      asiento_numero: 8,
      cliente_nombre: 'Cliente Sin DNI',
      cliente_telefono: '+51984000999',
    });
    assert.equal(noDniButaca.status, 400);
    assert.match(String(noDniButaca.data.error || ''), /obligatorio/i);

    // Con DNI válido las reservas de divisas y butacas sí proceden (201)
    const okDivisa = await req('POST', '/api/public/divisas/reservar', {
      negocio_id: divisaBiz.negocio_id,
      moneda: divisaBiz.moneda_origen,
      operacion: 'COMPRA',
      monto_origen: 100,
      cliente_nombre: 'Cliente Con DNI',
      cliente_telefono: '+51984000999',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
    });
    assert.equal(okDivisa.status, 201);
    assert.equal(okDivisa.data.cliente_documento_numero, '44556677');

    const okButaca = await req('POST', '/api/public/butacas/reservar', {
      asiento_servicio_id: ruta.id,
      asiento_numero: 8,
      cliente_nombre: 'Cliente Con DNI',
      cliente_telefono: '+51984000999',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
    });
    assert.equal(okButaca.status, 201);
    assert.equal(okButaca.data.cliente_documento_numero, '44556677');
  } finally {
    server.close();
  }
});

test('12. Extranjero (Pasaporte/CE), mapa geolocalización A->B + GPS conductor en vivo, contraoferta conductor y rechazo SUNAT en taxi', async () => {
  const { server, req } = await startTestServer();
  try {
    const extRes = await req(
      'GET',
      '/api/public/consulta-documento?tipo=EXTRANJERO&numero=PA998877&nombre=John+Doe'
    );
    assert.equal(extRes.status, 200);
    assert.equal(extRes.data.valid, true);
    assert.equal(extRes.data.tipo, 'EXTRANJERO');
    assert.equal(extRes.data.numero, 'PA998877');
    assert.equal(extRes.data.nombre_completo, 'John Doe');

    const loginAdmin = await req('POST', '/api/admin/login', { pin: '998877' });
    assert.equal(loginAdmin.status, 200);
    const adminToken = loginAdmin.data.token;

    const loginTx1 = await req('POST', '/api/negocio/login', { codigo: 'NEG-TX-01', pin: '2468' });
    assert.equal(loginTx1.status, 200);
    const tx1Id = loginTx1.data.negocio.id;
    const tx1Token = loginTx1.data.token;

    await req(
      'POST',
      '/api/admin/ajustes-saldo',
      { negocio_id: tx1Id, delta_centavos: 10000, motivo: 'Saldo para test GPS conductor' },
      adminToken
    );

    const dir = await req('GET', '/api/public/directorio');
    const unitTx1 = dir.data.unidades.find((u: any) => u.negocio_id === tx1Id);
    assert.ok(unitTx1);

    // Pasajero extranjero pide taxi con coordenadas Origen A -> Destino B
    const taxiExt = await req('POST', '/api/public/taxi/pedir', {
      unidad_id: unitTx1.id,
      metodo_pago: 'Yape',
      cliente_nombre: 'John Doe',
      cliente_telefono: '+51984778899',
      cliente_documento_tipo: 'EXTRANJERO',
      cliente_documento_numero: 'PA998877',
      cliente_documento_verificado: true,
      origen_texto: 'Plaza de Armas, Cusco',
      destino_texto: 'Aeropuerto Velasco Astete',
      origen_lat: -13.5167,
      origen_lng: -71.9788,
      destino_lat: -13.5356,
      destino_lng: -71.9388,
    });
    assert.equal(taxiExt.status, 201);
    const extPedido = taxiExt.data.pedido;
    assert.equal(extPedido.cliente_documento_tipo, 'EXTRANJERO');
    assert.equal(extPedido.cliente_documento_numero, 'PA998877');
    assert.equal(extPedido.comprobante_tipo, null);
    assert.equal(extPedido.origen_lat, -13.5167);
    assert.equal(extPedido.destino_lat, -13.5356);

    // Conductor actualiza su GPS en vivo -> se propaga al pedido activo
    const gpsPatch = await req(
      'PATCH',
      `/api/negocio/${tx1Id}/unidades/${unitTx1.id}`,
      { lat: -13.5212, lng: -71.9711, estado: 'DISPONIBLE' },
      tx1Token
    );
    assert.equal(gpsPatch.status, 200);
    assert.equal(gpsPatch.data.unidad.lat, -13.5212);
    assert.equal(gpsPatch.data.unidad.lng, -71.9711);

    // Conductor envía contraoferta inDrive
    const counterRes = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${extPedido.id}/contraoferta`,
      { monto_centavos: 880 },
      tx1Token
    );
    assert.equal(counterRes.status, 200);
    assert.equal(counterRes.data.monto_centavos, 880);

    const trackRes = await req('GET', `/api/public/pedidos/${extPedido.codigo}`);
    assert.equal(trackRes.status, 200);
    assert.equal(trackRes.data.pedido.conductor_lat, -13.5212);
    assert.equal(trackRes.data.pedido.conductor_lng, -71.9711);
    assert.equal(trackRes.data.pedido.contraoferta_centavos, 880);
    assert.equal(trackRes.data.pedido.monto_centavos, 880);

    // Aceptar y finalizar taxi -> emitir-sunat debe rechazar TRANSPORTE con 400
    const accTaxi = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${extPedido.id}/aceptar`,
      {},
      tx1Token
    );
    assert.equal(accTaxi.status, 200);

    const delTaxi = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${extPedido.id}/entregar`,
      { pin: taxiExt.data.cliente_pin },
      tx1Token
    );
    assert.equal(delTaxi.status, 200);
    assert.equal(delTaxi.data.comprobante, null);

    const rejectSunatTaxi = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${extPedido.id}/emitir-sunat`,
      {},
      tx1Token
    );
    assert.equal(rejectSunatTaxi.status, 400);
  } finally {
    server.close();
  }
});

test('13. Agente IA Multi-Rubro: endpoint de diseño IA, registro de Ferretería con unidades múltiples, catálogo inicial y atributos técnicos', async () => {
  const { server, req } = await startTestServer();
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    // 1) Validación del endpoint IA
    const badAiReq = await req('POST', '/api/public/ai/generar-panel-rubro', {
      rubro_usuario: 'a',
    });
    assert.equal(badAiReq.status, 400);

    const noKeyAiReq = await req('POST', '/api/public/ai/generar-panel-rubro', {
      rubro_usuario: 'Ferretería Industrial',
    });
    assert.equal(noKeyAiReq.status, 503);

    // 2) Registro de Ferretería con panel_ia completo, GPS real y catálogo inicial auto-sembrado
    const ferreteriaPanelIa = {
      rubro_base: 'RESTAURANTE',
      rubro_usuario: 'Ferretería Industrial',
      rubro_titulo: 'Ferretería & Construcción',
      subtitulo_panel: 'Panel especializado en venta fraccionada y técnica',
      badge_panel: 'Ferretería IA · Ingeniería & Acero',
      tema_color: { primaryHex: '#D97706', accentHex: '#2563EB' },
      terminologia: {
        clienteLabel: 'Maestro / Obra',
        pedidoLabel: 'Cotización / Despacho',
        catalogoLabel: 'Inventario Ferretero',
        nuevoItemBtn: 'Agregar Material / Herramienta',
      },
      unidades_medida: [
        'Unidad',
        'Kilo (kg)',
        'Gramo (g)',
        'Litro (L)',
        'Metro (m)',
        'Pulgada (in)',
        'Pie (ft)',
        'Grosor (mm)',
        'Metro cúbico (m³)',
        'Cubo',
        'Amperio (A)',
        'Grano',
      ],
      campos_especificos: [
        { key: 'grosor', label: 'Grosor / Calibre', tipo: 'text', placeholder: 'Ej. 2 mm / #12', unidad: 'mm' },
        { key: 'longitud', label: 'Longitud', tipo: 'text', placeholder: 'Ej. 3 in / 10 m', unidad: 'm / in / ft' },
        { key: 'amperaje', label: 'Amperaje', tipo: 'number', placeholder: 'Ej. 32', unidad: 'A' },
      ],
      modulos_panel: [
        {
          id: 'calc-medidas',
          titulo: 'Conversor Longitud y Calibre',
          descripcion: 'Convierte metros, pulgadas y pies al instante.',
          tipo_herramienta: 'CALCULADORA_MEDIDAS',
        },
      ],
      catalogo_inicial: [
        {
          nombre: 'Clavos de acero 3 pulgadas',
          descripcion: 'Caja fraccionada por kilo',
          precio_centavos: 850,
          unidad_medida: 'Kilo (kg)',
          stock: 120,
          atributos: { grosor: '3.4 mm', longitud: '3 pulgadas' },
        },
        {
          nombre: 'Cable eléctrico THW 12 AWG',
          descripcion: 'Venta por metro lineal o rollo',
          precio_centavos: 320,
          unidad_medida: 'Metro (m)',
          stock: 300,
          atributos: { amperaje: '25 A', longitud: '1 m' },
        },
      ],
      generado_por: 'ia_estatico',
      updated_at: new Date().toISOString(),
    };

    const regFerre = await req('POST', '/api/public/negocios/registro', {
      rubro: 'RESTAURANTE',
      nombre: 'Ferretería El Constructor Cusco',
      telefono: '+51984123999',
      zona: 'Av. La Cultura 1420, Wanchaq',
      lat: -13.5221,
      lng: -71.9642,
      pin: '4321',
      tipo_persona: 'JURIDICA',
      documento_tipo: 'RUC',
      documento_numero: '20601234565',
      razon_social: 'FERRETERIA EL CONSTRUCTOR CUSCO S.A.C.',
      tipo_negocio: 'Ferretería & Construcción',
      modalidades_venta: ferreteriaPanelIa.unidades_medida,
      panel_ia: ferreteriaPanelIa,
      catalogo_inicial: ferreteriaPanelIa.catalogo_inicial,
    });
    assert.equal(regFerre.status, 201);
    assert.equal(regFerre.data.negocio.lat, -13.5221);
    assert.equal(regFerre.data.negocio.lng, -71.9642);
    assert.equal(regFerre.data.negocio.panel_ia.rubro_titulo, 'Ferretería & Construcción');

    const ferreId = regFerre.data.negocio.id;
    const ferreToken = regFerre.data.token;

    // 3) Resumen debe exponer panel_ia y los ítems auto-sembrados con sus atributos y unidades
    const resFerre = await req('GET', `/api/negocio/${ferreId}/resumen`, undefined, ferreToken);
    assert.equal(resFerre.status, 200);
    assert.equal(resFerre.data.negocio.panel_ia.badge_panel, 'Ferretería IA · Ingeniería & Acero');
    assert.ok(resFerre.data.servicios.length >= 2);
    const clavos = resFerre.data.servicios.find((s: any) => s.nombre.includes('Clavos'));
    assert.ok(clavos);
    assert.equal(clavos.unidad_medida, 'Kilo (kg)');
    assert.equal(clavos.atributos.grosor, '3.4 mm');

    // 4) Agregar producto técnico nuevo con unidad "Metro cúbico (m³)" y atributos
    const addArena = await req(
      'POST',
      `/api/negocio/${ferreId}/servicios`,
      {
        nombre: 'Arena Fina Lavada',
        descripcion: 'Agregado de río puesto en obra',
        precio_centavos: 9500,
        unidad_medida: 'Metro cúbico (m³)',
        stock: 15,
        atributos: { volumen: '1 m³ (1 cubo)', grano: 'Fino malla 40' },
      },
      ferreToken
    );
    assert.equal(addArena.status, 201);

    // 5) Directorio público debe exponer el negocio con su lat/lng y panel_ia
    const dir = await req('GET', '/api/public/directorio');
    assert.equal(dir.status, 200);
    const dirFerre = dir.data.negocios.find((n: any) => n.id === ferreId);
    assert.ok(dirFerre);
    assert.equal(dirFerre.lat, -13.5221);
    assert.equal(dirFerre.panel_ia.rubro_titulo, 'Ferretería & Construcción');
    const dirArena = dir.data.servicios.find(
      (s: any) => s.negocio_id === ferreId && s.nombre === 'Arena Fina Lavada'
    );
    assert.ok(dirArena);
    assert.equal(dirArena.unidad_medida, 'Metro cúbico (m³)');
    assert.equal(dirArena.atributos.grano, 'Fino malla 40');
  } finally {
    if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
    server.close();
  }
});

test('14. Flujo taxi en 2 pasos: validar-pin no finaliza el viaje, activa ruta GPS al Destino B y finalizar-viaje liquida al llegar', async () => {
  const { db, server, req } = await startTestServer();
  try {
    const loginAdmin = await req('POST', '/api/admin/login', { pin: '998877' });
    assert.equal(loginAdmin.status, 200);
    const adminToken = loginAdmin.data.token;

    const loginTx1 = await req('POST', '/api/negocio/login', { codigo: 'NEG-TX-01', pin: '2468' });
    assert.equal(loginTx1.status, 200);
    const tx1Id = loginTx1.data.negocio.id;
    const tx1Token = loginTx1.data.token;

    await req(
      'POST',
      '/api/admin/ajustes-saldo',
      { negocio_id: tx1Id, delta_centavos: 10000, motivo: 'Saldo test flujo taxi 2 pasos' },
      adminToken
    );

    const dir = await req('GET', '/api/public/directorio');
    const unitTx1 = dir.data.unidades.find((u: any) => u.negocio_id === tx1Id);
    assert.ok(unitTx1);

    const rideRes = await req('POST', '/api/public/taxi/pedir', {
      unidad_id: unitTx1.id,
      metodo_pago: 'Efectivo',
      cliente_nombre: 'Mateo Paredes',
      cliente_telefono: '+51984223344',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
      origen_texto: 'Plaza de Armas, Cusco',
      destino_texto: 'Real Plaza Cusco',
      origen_lat: -13.5167,
      origen_lng: -71.9788,
      destino_lat: -13.5245,
      destino_lng: -71.9498,
    });
    assert.equal(rideRes.status, 201);
    const pedidoId = rideRes.data.pedido.id;
    const pedidoCodigo = rideRes.data.pedido.codigo;
    const pinCliente = rideRes.data.cliente_pin;

    // 1) Aceptar viaje -> viaja hacia el Punto A (HACIA_PASAJERO)
    const acceptRes = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${pedidoId}/aceptar`,
      {},
      tx1Token
    );
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.pedido.estado, 'CONFIRMADO_PREPARACION');
    assert.equal(acceptRes.data.pedido.viaje_etapa, 'HACIA_PASAJERO');
    assert.equal(acceptRes.data.pedido.pin_validado, 0);

    const resBefore = await req('GET', `/api/negocio/${tx1Id}/resumen`, undefined, tx1Token);
    assert.ok(resBefore.data.negocio.saldo_retenido > 0);

    // 2) No se puede finalizar viaje sin validar PIN primero -> 409
    const earlyFinish = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${pedidoId}/finalizar-viaje`,
      {},
      tx1Token
    );
    assert.equal(earlyFinish.status, 409);

    // 3) PIN incorrecto en /validar-pin -> 400 e incrementa intentos_pin
    const wrongPin = pinCliente === '1122' ? '3344' : '1122';
    const badPinRes = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${pedidoId}/validar-pin`,
      { pin: wrongPin },
      tx1Token
    );
    assert.equal(badPinRes.status, 400);

    // 4) PIN correcto en /validar-pin -> valida identidad, inicia EN_RUTA_DESTINO, NO finaliza todavía
    const verifyRes = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${pedidoId}/validar-pin`,
      { pin: pinCliente },
      tx1Token
    );
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.ok, true);
    assert.equal(verifyRes.data.pedido.pin_validado, 1);
    assert.equal(verifyRes.data.pedido.viaje_etapa, 'EN_RUTA_DESTINO');
    assert.equal(verifyRes.data.pedido.estado, 'CONFIRMADO_PREPARACION');

    // Reintentar /validar-pin es idempotente y tampoco finaliza el viaje
    const verifyRepeat = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${pedidoId}/validar-pin`,
      { pin: pinCliente },
      tx1Token
    );
    assert.equal(verifyRepeat.status, 200);
    assert.equal(verifyRepeat.data.pedido.estado, 'CONFIRMADO_PREPARACION');
    assert.equal(verifyRepeat.data.pedido.viaje_etapa, 'EN_RUTA_DESTINO');

    const resMid = await req('GET', `/api/negocio/${tx1Id}/resumen`, undefined, tx1Token);
    assert.ok(resMid.data.negocio.saldo_retenido > 0);

    // Tracking público refleja pin_validado = 1 y viaje_etapa = EN_RUTA_DESTINO
    const trackMid = await req('GET', `/api/public/pedidos/${pedidoCodigo}`);
    assert.equal(trackMid.status, 200);
    assert.equal(trackMid.data.pedido.pin_validado, 1);
    assert.equal(trackMid.data.pedido.viaje_etapa, 'EN_RUTA_DESTINO');

    // 5) Marcar llegada al Destino B -> LLEGADO_DESTINO
    const arrivedRes = await req(
      'PATCH',
      `/api/negocio/${tx1Id}/pedidos/${pedidoId}/etapa`,
      { etapa: 'LLEGADO_DESTINO' },
      tx1Token
    );
    assert.equal(arrivedRes.status, 200);
    assert.equal(arrivedRes.data.pedido.viaje_etapa, 'LLEGADO_DESTINO');

    // 6) Finalizar viaje desde la tarjeta de llegada -> ENTREGADO_PAGADO, FINALIZADO, saldo_retenido = 0, unidad DISPONIBLE
    const finishRes = await req(
      'POST',
      `/api/negocio/${tx1Id}/pedidos/${pedidoId}/finalizar-viaje`,
      {},
      tx1Token
    );
    assert.equal(finishRes.status, 200);
    assert.equal(finishRes.data.ok, true);
    assert.equal(finishRes.data.pedido.estado, 'ENTREGADO_PAGADO');
    assert.equal(finishRes.data.pedido.viaje_etapa, 'FINALIZADO');
    assert.ok(finishRes.data.puntos_otorgados >= 1);

    const resAfter = await req('GET', `/api/negocio/${tx1Id}/resumen`, undefined, tx1Token);
    assert.equal(resAfter.data.negocio.saldo_retenido, 0);
    const updatedUnit = resAfter.data.unidades.find((u: any) => u.id === unitTx1.id);
    assert.equal(updatedUnit.estado, 'DISPONIBLE');

    assert.equal(auditarLibroContable(db).cuadra, true);
  } finally {
    server.close();
  }
});

test('15. Reglas del agente: taxi muestra solo taxis con destino correcto y farmacia abierta muestra solo farmacias abiertas', async () => {
  const { server, req } = await startTestServer();
  try {
    const { detectConciergeIntent, resolveCuscoDestination } = await import(
      '../frontend/src/lib/cuscoMarkets.ts'
    );

    // 1) Interpretación cliente: taxi a distintos destinos y desde ubicación
    const intentUbic = detectConciergeIntent('Quiero un taxi Desde mi ubicación');
    assert.equal(intentUbic.mode, 'TAXI');
    assert.equal(intentUbic.rubro, 'TRANSPORTE');
    assert.equal(intentUbic.fromMyLocation, true);

    const intentTerminal = detectConciergeIntent('Quiero un taxi al terminal terrestre');
    assert.equal(intentTerminal.mode, 'TAXI');
    assert.equal(intentTerminal.destino, 'Terminal Terrestre Cusco');

    const intentPlaza = detectConciergeIntent('Quiero un taxi para la plaza de armas');
    assert.equal(intentPlaza.mode, 'TAXI');
    assert.equal(intentPlaza.destino, 'Plaza de Armas Cusco');
    const plazaCoords = resolveCuscoDestination('Plaza de Armas Cusco');
    assert.equal(plazaCoords.label, 'Plaza de Armas Cusco');

    const intentFarm = detectConciergeIntent('Quiero una farmacia abierta cerca del aeropuerto');
    assert.equal(intentFarm.mode, 'CATALOG');
    assert.equal(intentFarm.rubro, 'FARMACIA');
    assert.equal(intentFarm.openOnly, true);

    // 2) Backend /api/public/asistente: "quiero un taxi para la plaza de armas" -> SOLO TRANSPORTE
    const taxiRes = await req('POST', '/api/public/asistente', {
      query: 'quiero un taxi para la plaza de armas',
      lat: -13.5228,
      lng: -71.9648,
    });
    assert.equal(taxiRes.status, 200);
    assert.equal(taxiRes.data.categoria, 'TRANSPORTE');
    assert.equal(taxiRes.data.destino_sugerido, 'Plaza de Armas Cusco');
    assert.ok(taxiRes.data.opciones.length > 0);
    assert.ok(
      taxiRes.data.opciones.every((o: any) => o.tipo === 'TAXI' && o.categoria === 'TRANSPORTE')
    );

    // 3) Backend /api/public/asistente: "quiero un taxi al terminal terrestre" -> SOLO TRANSPORTE
    const terminalRes = await req('POST', '/api/public/asistente', {
      query: 'quiero un taxi al terminal terrestre',
      lat: -13.5167,
      lng: -71.9788,
    });
    assert.equal(terminalRes.status, 200);
    assert.equal(terminalRes.data.categoria, 'TRANSPORTE');
    assert.equal(terminalRes.data.destino_sugerido, 'Terminal Terrestre Cusco');
    assert.ok(
      terminalRes.data.opciones.every((o: any) => o.tipo === 'TAXI' && o.categoria === 'TRANSPORTE')
    );

    // 4) Backend /api/public/asistente: "quiero una farmacia abierta" -> SOLO farmacias abiertas (modo NEGOCIOS, sin lista de productos)
    const farmRes = await req('POST', '/api/public/asistente', {
      query: 'quiero una farmacia abierta',
      lat: -13.5167,
      lng: -71.9788,
    });
    assert.equal(farmRes.status, 200);
    assert.equal(farmRes.data.categoria, 'FARMACIA');
    assert.equal(farmRes.data.modo_resultado, 'NEGOCIOS');
    assert.ok(farmRes.data.opciones.length > 0);
    assert.ok(
      farmRes.data.opciones.every(
        (o: any) =>
          o.categoria === 'FARMACIA' &&
          o.tipo === 'CATALOGO' &&
          o.es_negocio === true &&
          o.abierto_ahora === true
      )
    );
    const farmIds = farmRes.data.opciones.map((o: any) => o.negocio_id);
    assert.equal(new Set(farmIds).size, farmIds.length);

    // 5) Backend /api/public/asistente: "quiero una farmacia abierta cerca del aeropuerto" -> SOLO farmacias abiertas (modo NEGOCIOS)
    const farmAeroRes = await req('POST', '/api/public/asistente', {
      query: 'quiero una farmacia abierta cerca del aeropuerto',
      lat: -13.5167,
      lng: -71.9788,
    });
    assert.equal(farmAeroRes.status, 200);
    assert.equal(farmAeroRes.data.categoria, 'FARMACIA');
    assert.equal(farmAeroRes.data.modo_resultado, 'NEGOCIOS');
    assert.ok(
      farmAeroRes.data.opciones.every(
        (o: any) => o.categoria === 'FARMACIA' && o.tipo === 'CATALOGO' && o.es_negocio === true
      )
    );

    // 6) Backend /api/public/asistente: cuando pide un producto ("pastillas para el soroche") -> modo PRODUCTOS
    const prodRes = await req('POST', '/api/public/asistente', {
      query: 'necesito pastillas para el soroche',
      lat: -13.5167,
      lng: -71.9788,
    });
    assert.equal(prodRes.status, 200);
    assert.equal(prodRes.data.categoria, 'FARMACIA');
    assert.equal(prodRes.data.modo_resultado, 'PRODUCTOS');
    assert.ok(prodRes.data.opciones.length > 0);
    assert.ok(
      prodRes.data.opciones.every(
        (o: any) => o.categoria === 'FARMACIA' && o.es_negocio === false && o.precio_centavos > 0
      )
    );
  } finally {
    server.close();
  }
});

test('16. Pasarela Yape (Mercado Pago Opción A), cuentas de transferencia, protección de Access Token y exclusión de emergencias', async () => {
  const { server, req } = await startTestServer();
  const originalFetch = globalThis.fetch;
  try {
    // 1) Negocio inicia sesión y configura sus credenciales Mercado Pago (Opción A) + cuentas de transferencia
    const loginRe = await req('POST', '/api/negocio/login', { codigo: 'NEG-RE-01', pin: '5792' });
    assert.equal(loginRe.status, 200);
    const reId = loginRe.data.negocio.id;
    const reToken = loginRe.data.token;

    const secretToken = 'APP_USR-998877665544-secret-merchant-token-cusco';
    const pubKey = 'APP_USR-11223344-public-key-cusco';
    const cfgRes = await req(
      'PUT',
      `/api/negocio/${reId}/configuracion`,
      {
        mp_public_key: pubKey,
        mp_access_token: secretToken,
        yape_numero: '984330401',
        plin_numero: '984330402',
        banco_nombre: 'BCP Cusco',
        banco_titular: 'Cicciolina & Brasa Andina SAC',
        banco_cuenta: '285-99001122-0-45',
        banco_cci: '002-285-009900112245-12',
      },
      reToken
    );
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.data.negocio.mp_public_key, pubKey);
    assert.equal(cfgRes.data.negocio.mp_yape_configurado, true);
    assert.equal(cfgRes.data.negocio.mp_access_token, undefined);

    // 2) Resumen de dueño devuelve solo máscara y nunca el Access Token real
    const resRes = await req('GET', `/api/negocio/${reId}/resumen`, undefined, reToken);
    assert.equal(resRes.status, 200);
    assert.equal(resRes.data.negocio.mp_access_token, undefined);
    assert.ok(String(resRes.data.negocio.mp_access_token_masked || '').includes('••••'));
    assert.notEqual(resRes.data.negocio.mp_access_token_masked, secretToken);
    assert.equal(resRes.data.negocio.banco_cuenta, '285-99001122-0-45');

    // 3) Directorio público y /pago-config nunca exponen el Access Token
    const dirRes = await req('GET', '/api/public/directorio');
    assert.equal(dirRes.status, 200);
    const rePublic = dirRes.data.negocios.find((n: any) => n.id === reId);
    assert.ok(rePublic);
    assert.equal(rePublic.mp_access_token, undefined);
    assert.equal(rePublic.mp_public_key, pubKey);
    assert.equal(rePublic.mp_yape_configurado, true);
    const restDish = dirRes.data.servicios.find((s: any) => s.negocio_id === reId);
    assert.ok(restDish);

    const pagoCfgRes = await req('GET', `/api/public/negocios/${reId}/pago-config`);
    assert.equal(pagoCfgRes.status, 200);
    assert.equal(pagoCfgRes.data.mp_access_token, undefined);
    assert.equal(pagoCfgRes.data.mp_public_key, pubKey);
    assert.equal(pagoCfgRes.data.mp_yape_configurado, true);
    assert.equal(pagoCfgRes.data.banco_nombre, 'BCP Cusco');
    assert.equal(pagoCfgRes.data.banco_cci, '002-285-009900112245-12');

    // 4) Emergencias SOS están excluidas de cualquier pasarela de pagos
    const sosCfg = await req('GET', '/api/public/negocios/EMERGENCIA/pago-config');
    assert.equal(sosCfg.status, 400);
    const sosPay = await req('POST', '/api/payments/yape', {
      token: 'yape_tok_123',
      businessId: 'EMERGENCIA',
      orderId: 'SOS-9999',
    });
    assert.equal(sosPay.status, 400);

    // 5) Creación de orden con Yape valida celular de 9 dígitos y código de aprobación de 6 dígitos
    const badYapeOrder = await req('POST', '/api/public/pedidos', {
      cliente_nombre: 'Turista Prueba',
      cliente_telefono: '+51984000111',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
      negocio_id: reId,
      servicio_id: restDish.id,
      categoria: 'RESTAURANTE',
      metodo_pago: 'Yape',
      pago_telefono: '12345',
      pago_codigo_aprobacion: '12',
    });
    assert.equal(badYapeOrder.status, 400);

    const okYapeOrder = await req('POST', '/api/public/pedidos', {
      cliente_nombre: 'Turista Prueba',
      cliente_telefono: '+51984000111',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
      negocio_id: reId,
      servicio_id: restDish.id,
      categoria: 'RESTAURANTE',
      metodo_pago: 'Yape',
      pago_telefono: '987654321',
      pago_codigo_aprobacion: '654321',
    });
    assert.equal(okYapeOrder.status, 201);
    const orderCodigo = okYapeOrder.data.pedido.codigo;

    // 6) Validaciones de /api/payments/yape (faltantes y negocio cruzado)
    const missingPay = await req('POST', '/api/payments/yape', { businessId: reId });
    assert.equal(missingPay.status, 400);

    const crossBizPay = await req('POST', '/api/payments/yape', {
      token: 'yape_tok_cross',
      businessId: 'NEG-TX-01',
      orderId: orderCodigo,
    });
    assert.equal(crossBizPay.status, 404);

    // 7) Cobro Yape con Mercado Pago usa Access Token del negocio y monto calculado en servidor (ignora transaction_amount cliente)
    let mpCapturedAuth = '';
    let mpCapturedIdem = '';
    let mpCapturedBody: any = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://api.mercadopago.com/v1/payments') {
        const headers = new Headers(init?.headers);
        mpCapturedAuth = headers.get('Authorization') || '';
        mpCapturedIdem = headers.get('X-Idempotency-Key') || '';
        mpCapturedBody = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({
            id: 9876543210,
            status: 'approved',
            status_detail: 'accredited',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const payRes = await req('POST', '/api/payments/yape', {
      token: 'yape_sdk_token_cusco_01',
      businessId: reId,
      orderId: orderCodigo,
      transaction_amount: 0.01,
    });
    assert.equal(payRes.status, 200);
    assert.equal(payRes.data.status, 'approved');
    assert.equal(payRes.data.paymentId, 9876543210);
    assert.equal(payRes.data.amount, Number((restDish.precio_centavos / 100).toFixed(2)));

    assert.equal(mpCapturedAuth, `Bearer ${secretToken}`);
    assert.ok(mpCapturedIdem.length >= 16);
    assert.equal(mpCapturedBody.payment_method_id, 'yape');
    assert.equal(mpCapturedBody.transaction_amount, Number((restDish.precio_centavos / 100).toFixed(2)));
    assert.equal(mpCapturedBody.token, 'yape_sdk_token_cusco_01');

    // Verificar persistencia en la orden pública
    const trackRes = await req('GET', `/api/public/pedidos/${orderCodigo}`);
    assert.equal(trackRes.status, 200);
    assert.equal(trackRes.data.pedido.pago_gateway, 'MERCADOPAGO_YAPE');
    assert.equal(trackRes.data.pedido.pago_referencia, '9876543210');
    assert.equal(trackRes.data.pedido.pago_estado, 'approved');
  } finally {
    globalThis.fetch = originalFetch;
    server.close();
  }
});

test('17. Precisión estricta por rubro: housekeeping prioriza Hotelería, no mezcla Restaurante, aísla rubro no especificado y separa alternativas', async () => {
  const { db, server, req } = await startTestServer();
  try {
    const { detectConciergeIntent } = await import('../frontend/src/lib/cuscoMarkets.ts');

    // 1) Frontend intent: "housekeeping" y "ama de llaves" deben resolverse estrictamente a Hotelería
    const intentHk = detectConciergeIntent('busco housekeeping');
    assert.equal(intentHk.rubro, 'HOTEL');
    assert.equal(intentHk.sectorKey, 'HOTELERIA');
    assert.equal(intentHk.sectorLabel, 'Hotelería / Hospedaje / Alojamiento');

    const intentAma = detectConciergeIntent('ama de llaves');
    assert.equal(intentAma.rubro, 'HOTEL');
    assert.equal(intentAma.sectorKey, 'HOTELERIA');

    // 2) Insertar puesto de Restaurante (cocina/salón/comedor/azafata/mozo) y registro con rubro no especificado
    const restBiz = db.prepare("SELECT id FROM negocios WHERE codigo = 'NEG-RE-01'").get() as { id: number };
    const hotelBiz = db.prepare("SELECT id FROM negocios WHERE codigo = 'NEG-HO-01'").get() as { id: number };

    db.prepare(
      `INSERT INTO servicios_catalogo (negocio_id, categoria, nombre, descripcion, precio_centavos, duracion_min, stock, disponible)
       VALUES (?, 'RESTAURANTE', ?, ?, 8500, 480, 5, 1)`
    ).run(
      restBiz.id,
      'Limpieza de cocina, salón y comedor · Azafata / Mozo',
      'Personal de apoyo en salón comedor, lavaplatos y cocina de restaurante'
    );

    const unspecRes = db.prepare(
      `INSERT INTO negocios (codigo, rubro, nombre, telefono, descripcion, lat, lng, zona, en_linea, activo, saldo, tipo_negocio)
       VALUES ('NEG-UNSPEC-01', 'RESTAURANTE', 'Servicios Varios Cusco', '+51984009988', 'Ofertas diversas en Cusco', -13.517, -71.978, 'Cusco', 1, 1, 10000, 'Rubro no especificado')`
    ).run();
    const unspecId = Number(unspecRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO servicios_catalogo (negocio_id, categoria, nombre, descripcion, precio_centavos, duracion_min, stock, disponible)
       VALUES (?, 'RESTAURANTE', ?, ?, 7500, 240, 4, 1)`
    ).run(
      unspecId,
      'Apoyo housekeeping general',
      'Servicio de limpieza general sin sector especificado'
    );

    // 3) Antes de existir housekeeping en Hotelería: debe responder transparentemente sin resultados exactos,
    // sin mezclar Restaurante en opciones, aislando el registro sin rubro y mostrando Restaurante aparte
    const noExactRes = await req('POST', '/api/public/asistente', {
      query: 'housekeeping',
      lat: -13.5167,
      lng: -71.9788,
    });
    assert.equal(noExactRes.status, 200);
    assert.equal(noExactRes.data.categoria, 'HOTEL');
    assert.equal(noExactRes.data.rubro_solicitado, 'Hotelería / Hospedaje / Alojamiento');
    assert.equal(noExactRes.data.sin_resultados_exactos, true);
    assert.equal(noExactRes.data.opciones.length, 0);
    assert.match(noExactRes.data.respuesta_voz, /No encontramos resultados exactos/i);

    assert.equal(noExactRes.data.registros_rubro_no_especificado.length, 1);
    assert.equal(noExactRes.data.registros_rubro_no_especificado[0].rubro_estado, 'NO_ESPECIFICADO');
    assert.equal(noExactRes.data.registros_rubro_no_especificado[0].rubro_etiqueta, 'Rubro no especificado');

    assert.ok(noExactRes.data.alternativas_otros_rubros.length >= 1);
    assert.ok(
      noExactRes.data.alternativas_otros_rubros.every(
        (alt: any) => alt.rubro_estado === 'OTRO_RUBRO' && alt.categoria !== 'HOTEL'
      )
    );

    // 4) Ahora registrar oferta exacta de Housekeeping en Hotelería: debe aparecer en opciones exactas
    db.prepare(
      `INSERT INTO servicios_catalogo (negocio_id, categoria, nombre, descripcion, precio_centavos, duracion_min, stock, disponible)
       VALUES (?, 'HOTEL', ?, ?, 9500, 180, 6, 1)`
    ).run(
      hotelBiz.id,
      'Housekeeping · Camarería y Ama de Llaves de Habitaciones',
      'Limpieza y acondicionamiento completo de habitaciones y suites en hotel'
    );

    const exactRes = await req('POST', '/api/public/asistente', {
      query: 'housekeeping',
      lat: -13.5167,
      lng: -71.9788,
    });
    assert.equal(exactRes.status, 200);
    assert.equal(exactRes.data.categoria, 'HOTEL');
    assert.equal(exactRes.data.sin_resultados_exactos, false);
    assert.equal(exactRes.data.opciones.length, 1);
    assert.equal(exactRes.data.opciones[0].rubro_estado, 'EXACTO');
    assert.equal(exactRes.data.opciones[0].rubro_etiqueta, 'Hotelería / Hospedaje / Alojamiento');
    assert.match(exactRes.data.opciones[0].titulo, /Housekeeping/i);
    assert.equal(exactRes.data.alternativas_otros_rubros.length, 0);
    assert.equal(exactRes.data.registros_rubro_no_especificado.length, 1);
  } finally {
    server.close();
  }
});

test('18. Catálogo universal de oficios y profesiones: sinónimos, expansión bajo demanda y precisión estricta en búsqueda', async () => {
  const { server, req } = await startTestServer();
  try {
    // 1) Sinónimos tradicionales: "fontanero" -> Gasfitero / Fontanero, "costurera" -> Sastre / Modista
    const fontRes = await req('GET', '/api/public/oficios?q=fontanero');
    assert.equal(fontRes.status, 200);
    assert.ok(Array.isArray(fontRes.data.oficios) && fontRes.data.oficios.length >= 1);
    assert.equal(fontRes.data.exact_match?.oficio_id, 'gasfitero_fontanero');
    assert.ok(fontRes.data.exact_match?.macro_categoria);
    assert.ok(fontRes.data.exact_match?.tipo_tarifa_sugerida);
    assert.ok(Array.isArray(fontRes.data.exact_match?.atributos_clave));
    assert.ok(Array.isArray(fontRes.data.exact_match?.etiquetas_busqueda));

    const costRes = await req('GET', '/api/public/oficios?q=costurera');
    assert.equal(costRes.status, 200);
    assert.equal(costRes.data.exact_match?.oficio_id, 'sastre_modista');

    // 2) Creación y persistencia bajo demanda de un oficio nuevo ("Tapicero de Muebles")
    const normRes = await req('POST', '/api/public/ai/normalizar-oficio', {
      query: 'Tapicero de Muebles',
    });
    assert.equal(normRes.status, 200);
    assert.ok(normRes.data.oficio?.oficio_id);
    assert.ok(normRes.data.oficio?.nombre_oficial);
    assert.ok(normRes.data.oficio?.macro_categoria);
    assert.ok(Array.isArray(normRes.data.oficio?.sinonimos));
    assert.ok(Array.isArray(normRes.data.oficio?.modalidades_disponibles));
    assert.ok(Array.isArray(normRes.data.oficio?.atributos_clave));
    assert.ok(Array.isArray(normRes.data.oficio?.etiquetas_busqueda));
    assert.equal(normRes.data.created, true);

    const lookupSaved = await req('GET', '/api/public/oficios?q=tapicero');
    assert.equal(lookupSaved.status, 200);
    assert.ok(
      lookupSaved.data.oficios.some((o: any) => o.oficio_id === normRes.data.oficio.oficio_id),
      'El nuevo oficio normalizado debe quedar persistido en SQLite'
    );

    // 3) Registro de negocio en oficio tradicional ("Sastre y Modista") + atributo booleano + búsqueda estricta por sinónimo ("costurera")
    const regRes = await req('POST', '/api/public/negocios/registro', {
      rubro: 'RESTAURANTE',
      nombre: 'Taller Sastrería Inka',
      telefono: '+51984332211',
      zona: 'San Blas, Cusco',
      pin: '4321',
      tipo_persona: 'NATURAL',
      documento_tipo: 'DNI',
      documento_numero: '44556677',
      tipo_negocio: 'Sastre / Modista',
      macro_categoria: 'Textil, Confección y Calzado',
      oficio_especifico: 'Sastre / Modista',
      oficio_id: 'sastre_modista',
      modalidades_venta: ['Por prenda', 'Arreglo express'],
    });
    assert.equal(regRes.status, 201);
    const token = regRes.data.token;
    const negId = regRes.data.negocio.id;
    assert.equal(regRes.data.negocio.oficio_id, 'sastre_modista');

    const srvRes = await req(
      'POST',
      `/api/negocio/${negId}/servicios`,
      {
        nombre: 'Basta y entalle de pantalón o terno (costurera / sastre)',
        descripcion: 'Arreglo profesional de bastas, cierres y ajustes a medida',
        precio_centavos: 2200,
        unidad_medida: 'Por prenda',
        atributos: {
          tipo_prenda: 'Pantalón / Terno',
          toma_medidas_domicilio: 'Sí',
        },
      },
      token
    );
    assert.equal(srvRes.status, 201);

    const searchRes = await req('POST', '/api/public/asistente', {
      query: 'necesito costurera para basta de pantalon',
      lat: -13.5167,
      lng: -71.9788,
    });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.sin_resultados_exactos, false);
    assert.equal(searchRes.data.oficio_normalizado?.oficio_id, 'sastre_modista');
    assert.ok(searchRes.data.opciones.length >= 1);
    assert.ok(
      searchRes.data.opciones.every((op: any) => op.negocio_id === negId),
      'Solo debe mostrar el taller de sastrería registrado sin mezclar restaurantes ni tiendas'
    );
  } finally {
    server.close();
  }
});

test('19. Flujo WeChat de Usuario: Registro RENIEC/Pasaporte + validación obligatoria WhatsApp OTP + Login + Yo/Configuración + Chat Agente', async () => {
  const { server, req } = await startTestServer();
  try {
    // 1. Caso 1 (Peruano con DNI): Registro solicita sincronización RENIEC, WhatsApp y contraseña -> envía código OTP
    const regPeru = await req('POST', '/api/public/usuarios/registro', {
      documento_tipo: 'DNI',
      documento_numero: '44556677',
      pais_codigo: '+51',
      pais_nombre: 'Perú',
      whatsapp: '984556677',
      password: 'cuscoPassword123',
      acepto_terminos: true,
      idioma: 'Español',
    });
    assert.equal(regPeru.status, 201);
    assert.equal(regPeru.data.requires_whatsapp_verification, true);
    assert.equal(regPeru.data.usuario.whatsapp_verificado, false);
    assert.ok(String(regPeru.data.preview_otp_code || '').length === 6);
    assert.ok(String(regPeru.data.usuario.nombre || '').length >= 4);

    // 2. Antes de validar WhatsApp, el login debe quedar bloqueado con 403 WHATSAPP_UNVERIFIED
    const blockedLogin = await req('POST', '/api/public/usuarios/login', {
      documento_tipo: 'DNI',
      documento_numero: '44556677',
      password: 'cuscoPassword123',
    });
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.data.code, 'WHATSAPP_UNVERIFIED');

    // 3. Reenviar código y verificar código incorrecto vs correcto
    const resendRes = await req('POST', '/api/public/usuarios/reenviar-codigo', {
      documento_tipo: 'DNI',
      documento_numero: '44556677',
    });
    assert.equal(resendRes.status, 200);
    const freshOtp = String(resendRes.data.preview_otp_code || '');
    assert.equal(freshOtp.length, 6);

    const badOtp = await req('POST', '/api/public/usuarios/verificar-whatsapp', {
      documento_tipo: 'DNI',
      documento_numero: '44556677',
      codigo: freshOtp === '000000' ? '111111' : '000000',
    });
    assert.equal(badOtp.status, 401);

    const verifyOk = await req('POST', '/api/public/usuarios/verificar-whatsapp', {
      documento_tipo: 'DNI',
      documento_numero: '44556677',
      codigo: freshOtp,
    });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.data.verified, true);
    assert.equal(verifyOk.data.usuario.whatsapp_verificado, true);

    // 4. Caso 2 (Peruano): Iniciar sesión con DNI y contraseña tras validar WhatsApp
    const loginPeru = await req('POST', '/api/public/usuarios/login', {
      documento_tipo: 'DNI',
      documento_numero: '44556677',
      password: 'cuscoPassword123',
    });
    assert.equal(loginPeru.status, 200);
    assert.ok(loginPeru.data.token);
    const userToken = loginPeru.data.token;
    assert.equal(loginPeru.data.usuario.documento_tipo, 'DNI');
    assert.equal(loginPeru.data.usuario.documento_numero, '44556677');

    // 5. Configuración de usuario (Yo > Configuración): perfil + cambio de contraseña
    const perfilRes = await req('GET', '/api/usuario/perfil', undefined, userToken);
    assert.equal(perfilRes.status, 200);
    assert.equal(perfilRes.data.usuario.wechat_id.startsWith('chuspa_'), true);

    const updatePerfil = await req(
      'PUT',
      '/api/usuario/perfil',
      {
        estado_texto: 'En Plaza de Armas Cusco',
        idioma: 'English',
        notificaciones_activas: true,
      },
      userToken
    );
    assert.equal(updatePerfil.status, 200);
    assert.equal(updatePerfil.data.usuario.estado_texto, 'En Plaza de Armas Cusco');
    assert.equal(updatePerfil.data.usuario.idioma, 'English');

    const changePass = await req(
      'PUT',
      '/api/usuario/password',
      {
        current_password: 'cuscoPassword123',
        new_password: 'nuevoPassword456',
      },
      userToken
    );
    assert.equal(changePass.status, 200);

    const reloginNewPass = await req('POST', '/api/public/usuarios/login', {
      documento_tipo: 'DNI',
      documento_numero: '44556677',
      password: 'nuevoPassword456',
    });
    assert.equal(reloginNewPass.status, 200);

    // 6. Chat estilo WeChat con Agente La Chuspa (envía orden real de taxi y devuelve opciones)
    const initialChats = await req('GET', '/api/usuario/chats', undefined, userToken);
    assert.equal(initialChats.status, 200);
    assert.ok(initialChats.data.mensajes.length >= 2);

    const sendChat = await req(
      'POST',
      '/api/usuario/chats/mensaje',
      {
        conversacion_id: 'agente_chuspa',
        tipo_contenido: 'TEXTO',
        texto: 'Quiero un taxi a la Plaza de Armas',
        lat: -13.5167,
        lng: -71.9788,
      },
      userToken
    );
    assert.equal(sendChat.status, 201);
    assert.equal(sendChat.data.user_message.remitente, 'USER');
    assert.equal(sendChat.data.agent_message.remitente, 'AGENT');
    assert.equal(sendChat.data.agent_message.tipo_contenido, 'OPCIONES');
    assert.equal(sendChat.data.assistant_result?.categoria, 'TRANSPORTE');
    assert.ok(Array.isArray(sendChat.data.agent_message.meta?.opciones));
    assert.ok(sendChat.data.agent_message.meta.opciones.length >= 1);

    // 7. Flujo completo para Extranjero (Pasaporte + WhatsApp + contraseña + OTP + Login)
    const regForeign = await req('POST', '/api/public/usuarios/registro', {
      documento_tipo: 'EXTRANJERO',
      documento_numero: 'US8877665',
      nombre: 'Elena Vance',
      pais_codigo: '+1',
      pais_nombre: 'Estados Unidos',
      whatsapp: '3055550188',
      password: 'travelCusco77',
      acepto_terminos: true,
      idioma: 'English',
    });
    assert.equal(regForeign.status, 201);
    const foreignOtp = String(regForeign.data.preview_otp_code || '');
    assert.equal(foreignOtp.length, 6);

    const verifyForeign = await req('POST', '/api/public/usuarios/verificar-whatsapp', {
      documento_tipo: 'EXTRANJERO',
      documento_numero: 'US8877665',
      codigo: foreignOtp,
    });
    assert.equal(verifyForeign.status, 200);

    const loginForeign = await req('POST', '/api/public/usuarios/login', {
      documento_tipo: 'EXTRANJERO',
      documento_numero: 'US8877665',
      password: 'travelCusco77',
    });
    assert.equal(loginForeign.status, 200);
    assert.equal(loginForeign.data.usuario.documento_tipo, 'EXTRANJERO');
    assert.equal(loginForeign.data.usuario.nombre, 'Elena Vance');
  } finally {
    server.close();
  }
});

test('20. Chat sincronizado Usuario <-> Negocio + Notificaciones WhatsApp + Fotos y Precios de Catálogo', async () => {
  const { db, server, req } = await startTestServer();
  try {
    // 1. Login de dos negocios para probar aislamiento y catálogo con foto
    const loginRest = await req('POST', '/api/negocio/login', {
      codigo: 'NEG-RE-01',
      pin: '5792',
    });
    assert.equal(loginRest.status, 200);
    const restToken = loginRest.data.token as string;
    const restId = loginRest.data.negocio.id as number;

    const loginOtro = await req('POST', '/api/negocio/login', {
      codigo: 'NEG-FA-01',
      pin: '7531',
    });
    assert.equal(loginOtro.status, 200);
    const otroToken = loginOtro.data.token as string;

    // 2. Validar rechazo de esquemas inseguros en foto_url
    const badPhoto = await req(
      'POST',
      `/api/negocio/${restId}/servicios`,
      {
        nombre: 'Cuy Chactado Malicioso',
        precio_centavos: 5500,
        foto_url: 'javascript:alert(1)',
      },
      restToken
    );
    assert.equal(badPhoto.status, 400);

    // 3. Publicar producto con foto Data URL válida + precio, y actualizar otra con PATCH
    const sampleJpegDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/';
    const createServ = await req(
      'POST',
      `/api/negocio/${restId}/servicios`,
      {
        nombre: 'Lomo Saltado Imperial Foto',
        descripcion: 'Carne Angus flambeada con papas nativas',
        precio_centavos: 4800,
        unidad_medida: 'Porción',
        foto_url: sampleJpegDataUrl,
        stock: 15,
      },
      restToken
    );
    assert.equal(createServ.status, 201);
    const servId = createServ.data.servicio.id as number;
    assert.equal(createServ.data.servicio.foto_url, sampleJpegDataUrl);

    const updatedPhotoUrl = 'https://cdn.lachuspa.pe/cusco/lomo-imperial.jpg';
    const patchServ = await req(
      'PATCH',
      `/api/negocio/${restId}/servicios/${servId}`,
      { foto_url: updatedPhotoUrl },
      restToken
    );
    assert.equal(patchServ.status, 200);
    assert.equal(patchServ.data.servicio.foto_url, updatedPhotoUrl);

    // 4. Verificar propagación en directorio público y búsqueda del asistente (exacta y alternativas)
    const dirRes = await req('GET', '/api/public/directorio');
    assert.equal(dirRes.status, 200);
    const dirMatch = (dirRes.data.servicios || []).find((s: any) => s.id === servId);
    assert.ok(dirMatch);
    assert.equal(dirMatch.foto_url, updatedPhotoUrl);
    assert.equal(dirMatch.precio_centavos, 4800);

    const searchExact = await req('POST', '/api/public/asistente', {
      query: 'Quiero Lomo Saltado Imperial Foto',
      categoria: 'RESTAURANTE',
    });
    assert.equal(searchExact.status, 200);
    const exactOpt = (searchExact.data.opciones || []).find((o: any) => o.servicio_id === servId);
    assert.ok(exactOpt);
    assert.equal(exactOpt.foto_url, updatedPhotoUrl);
    assert.equal(exactOpt.precio_centavos, 4800);

    // 5. Registrar y verificar usuario cliente WeChat para chatear con el negocio
    const regUser = await req('POST', '/api/public/usuarios/registro', {
      documento_tipo: 'DNI',
      documento_numero: '77889900',
      pais_codigo: '+51',
      pais_nombre: 'Perú',
      whatsapp: '984778899',
      password: 'chatPassword99',
      acepto_terminos: true,
    });
    assert.equal(regUser.status, 201);
    const otp = String(regUser.data.preview_otp_code || '');

    const verifyUser = await req('POST', '/api/public/usuarios/verificar-whatsapp', {
      documento_tipo: 'DNI',
      documento_numero: '77889900',
      codigo: otp,
    });
    assert.equal(verifyUser.status, 200);

    const loginUser = await req('POST', '/api/public/usuarios/login', {
      documento_tipo: 'DNI',
      documento_numero: '77889900',
      password: 'chatPassword99',
    });
    assert.equal(loginUser.status, 200);
    const userToken = loginUser.data.token as string;
    const usuarioId = loginUser.data.usuario.id as number;

    // 6. Cliente envía mensaje directo sobre producto al negocio -> aparece sin leer en panel negocio y dispara log WhatsApp
    const sendToBiz = await req(
      'POST',
      '/api/usuario/chats/mensaje',
      {
        conversacion_id: `negocio_${restId}`,
        tipo_contenido: 'TARJETA',
        texto: 'Hola, ¿tienen Lomo Saltado Imperial Foto disponible ahora?',
        meta: {
          producto_titulo: 'Lomo Saltado Imperial Foto',
          producto_precio_centavos: 4800,
          producto_foto_url: updatedPhotoUrl,
        },
      },
      userToken
    );
    assert.equal(sendToBiz.status, 201);
    assert.equal(sendToBiz.data.user_message.negocio_id, restId);
    assert.equal(sendToBiz.data.agent_message, null);

    // Verificar notificación WhatsApp enviada al negocio
    const waToBiz = db
      .prepare("SELECT * FROM log_procesos_notificaciones WHERE plantilla = 'chat_cliente_negocio' ORDER BY id DESC LIMIT 1")
      .get() as { mensaje?: string } | undefined;
    assert.ok(waToBiz && String(waToBiz.mensaje || '').includes('Lomo Saltado Imperial Foto'));

    // Aislamiento: otro negocio NO puede leer chats de restId
    const crossBizRead = await req('GET', `/api/negocio/${restId}/chats`, undefined, otroToken);
    assert.equal(crossBizRead.status, 403);

    // El negocio dueño sí ve el hilo y unread_total === 1
    const bizChats = await req('GET', `/api/negocio/${restId}/chats`, undefined, restToken);
    assert.equal(bizChats.status, 200);
    assert.equal(bizChats.data.unread_total, 1);
    assert.equal(bizChats.data.threads.length, 1);
    assert.equal(bizChats.data.threads[0].usuario_id, usuarioId);
    assert.equal(
      bizChats.data.threads[0].mensajes[0].meta?.producto_foto_url,
      updatedPhotoUrl
    );

    // 7. Negocio responde al cliente -> notifica al cliente vía WhatsApp y sincroniza hacia WeChat del cliente
    const bizReply = await req(
      'POST',
      `/api/negocio/${restId}/chats/${usuarioId}/mensaje`,
      {
        texto: '¡Sí! Sale en 15 minutos con papas nativas a S/ 48.00.',
        tipo_contenido: 'TARJETA',
        meta: {
          producto_titulo: 'Lomo Saltado Imperial Foto',
          producto_precio_centavos: 4800,
          producto_foto_url: updatedPhotoUrl,
        },
      },
      restToken
    );
    assert.equal(bizReply.status, 201);
    assert.equal(bizReply.data.message.remitente, 'CONTACT');

    const waToClient = db
      .prepare("SELECT * FROM log_procesos_notificaciones WHERE plantilla = 'chat_negocio_cliente' ORDER BY id DESC LIMIT 1")
      .get() as { mensaje?: string } | undefined;
    assert.ok(waToClient && String(waToClient.mensaje || '').includes('15 minutos'));

    // Usuario consulta sus chats: ve la respuesta del negocio y unread_total === 1
    const userChatsAfter = await req('GET', '/api/usuario/chats', undefined, userToken);
    assert.equal(userChatsAfter.status, 200);
    assert.equal(userChatsAfter.data.unread_total, 1);
    assert.equal(userChatsAfter.data.unread_by_conv[`negocio_${restId}`], 1);
    const replyFound = (userChatsAfter.data.mensajes || []).find(
      (m: any) => m.remitente === 'CONTACT' && m.conversacion_id === `negocio_${restId}`
    );
    assert.ok(replyFound);

    // Marcar conversación leída en el cliente -> unread_total pasa a 0
    const markRead = await req(
      'POST',
      '/api/usuario/chats/leer',
      { conversacion_id: `negocio_${restId}` },
      userToken
    );
    assert.equal(markRead.status, 200);

    const userChatsFinal = await req('GET', '/api/usuario/chats', undefined, userToken);
    assert.equal(userChatsFinal.status, 200);
    assert.equal(userChatsFinal.data.unread_total, 0);
  } finally {
    server.close();
  }
});

test('21. Pasarela TAPP (BCP/BCRP) y PAC GMoney: configuración privada por negocio, presets por rubro, Request to Pay, SSRF guard, webhook firmado y cero fugas de secretos', async () => {
  const { db, server, req } = await startTestServer();
  try {
    const loginAdmin = await req('POST', '/api/admin/login', { pin: '998877' });
    assert.equal(loginAdmin.status, 200);
    const adminToken = loginAdmin.data.token as string;

    const loginRest = await req('POST', '/api/negocio/login', { codigo: 'NEG-RE-01', pin: '5792' });
    assert.equal(loginRest.status, 200);
    const restId = loginRest.data.negocio.id as number;
    const restToken = loginRest.data.token as string;

    // 1. Comercio configura TAPP con llave secreta PAC
    const saveTapp = await req(
      'PUT',
      `/api/negocio/${restId}/configuracion`,
      {
        metodos_pago_aceptados: 'Yape,Plin,TAPP,Efectivo,Tarjeta',
        tapp_id: 'sastreria.imperial@bcp',
        tapp_tipo_id: 'alias',
        tapp_verificado_bcrp: true,
        tapp_proveedor_acceso: 'gmoney',
        tapp_proveedor_api_key: 'SEC_KEY_RECAUDACION_998877',
      },
      restToken
    );
    assert.equal(saveTapp.status, 200);

    // El resumen del dueño expone preview enmascarado y preset TAPP, pero nunca el secreto completo
    const resOwner = await req('GET', `/api/negocio/${restId}/resumen`, undefined, restToken);
    assert.equal(resOwner.status, 200);
    assert.equal(resOwner.data.negocio.tapp_id, 'sastreria.imperial@bcp');
    assert.equal(resOwner.data.negocio.tapp_configurado, true);
    assert.equal(resOwner.data.negocio.tapp_verificado_bcrp, true);
    assert.ok(String(resOwner.data.negocio.tapp_api_key_masked || '').includes('••••'));
    assert.equal(resOwner.data.negocio.tapp_proveedor_api_key, undefined);
    assert.equal(resOwner.data.negocio.tapp_integration.tapp_integration.limite_monto_sugerido, 5000);

    // Directorio público y pago-config NUNCA filtran la API key del comercio
    const pubDir = await req('GET', '/api/public/directorio');
    assert.equal(pubDir.status, 200);
    const dirBiz = pubDir.data.negocios.find((n: any) => n.id === restId);
    assert.ok(dirBiz);
    assert.equal(dirBiz.tapp_id, 'sastreria.imperial@bcp');
    assert.equal(dirBiz.tapp_configurado, true);
    assert.equal(dirBiz.tapp_proveedor_api_key, undefined);

    const pagoCfg = await req('GET', `/api/public/negocios/${restId}/pago-config`);
    assert.equal(pagoCfg.status, 200);
    assert.equal(pagoCfg.data.tapp_id, 'sastreria.imperial@bcp');
    assert.equal(pagoCfg.data.tapp_proveedor_api_key, undefined);

    // 2. Presets por rubro diferenciados (Hotel/Turismo vs Restaurante vs Oficio)
    const presetHotel = await req(
      'GET',
      '/api/public/tapp/rubro-preset?rubro=HOTEL&nombre=Hotel%20Andino'
    );
    assert.equal(presetHotel.status, 200);
    assert.equal(presetHotel.data.preset.tapp_integration.metodo_principal, 'cobro_recurrente');
    assert.equal(presetHotel.data.preset.tapp_integration.tiempo_expiracion_solicitud, '24 horas');

    const presetSastre = await req(
      'GET',
      '/api/public/tapp/rubro-preset?rubro=RESTAURANTE&oficio_especifico=Sastre&nombre=Sastreria%20Imperial'
    );
    assert.equal(presetSastre.status, 200);
    assert.equal(presetSastre.data.preset.tapp_integration.tiempo_expiracion_solicitud, '48 horas');

    // 3. Crear orden con metodo_pago TAPP + ejecutar Request-to-Pay (emergencias bloqueadas)
    const blockEmergency = await req('POST', '/api/tapp/request-to-pay', {
      businessId: 'EMERGENCIA',
      orderId: 'EMG-001',
      customerTappId: 'cliente@bcp',
    });
    assert.equal(blockEmergency.status, 400);

    const plato = pubDir.data.servicios.find((s: any) => s.negocio_id === restId);
    assert.ok(plato);
    const orderRes = await req('POST', '/api/public/pedidos', {
      negocio_id: restId,
      servicio_id: plato.id,
      categoria: 'RESTAURANTE',
      metodo_pago: 'TAPP',
      cliente_nombre: 'TURISTA TAPP',
      cliente_telefono: '+51984665544',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '44556677',
      cliente_documento_verificado: true,
    });
    assert.equal(orderRes.status, 201);
    const orderCode = orderRes.data.pedido.codigo as string;

    const rtpRes = await req('POST', '/api/tapp/request-to-pay', {
      businessId: restId,
      orderId: orderCode,
      customerTappId: 'turista@bcp',
    });
    assert.equal(rtpRes.status, 200);
    assert.equal(rtpRes.data.success, true);
    assert.equal(rtpRes.data.pago_estado, 'PENDIENTE_AUTORIZACION');
    assert.equal(rtpRes.data.merchant_tapp_id, 'sastreria.imperial@bcp');
    const txId = rtpRes.data.transaction_id as string;

    // 4. Admin PAC Config: requiere auth, rechaza URL SSRF local y acepta HTTPS + Webhook Secret
    const noAuthPac = await req('GET', '/api/admin/pac-config');
    assert.equal(noAuthPac.status, 401);

    const ssrfPac = await req(
      'PUT',
      '/api/admin/pac-config',
      { api_base_url: 'http://127.0.0.1:9999/internal' },
      adminToken
    );
    assert.equal(ssrfPac.status, 400);

    const okPac = await req(
      'PUT',
      '/api/admin/pac-config',
      {
        proveedor: 'gmoney',
        tapp_alias_plataforma: 'lachuspa.cusco@bcp',
        api_base_url: 'https://sandbox.pac.gmoney.com.pe/v1',
        api_key: 'gm_test_secret_123456',
        webhook_secret: 'whsec_cusco_tapp_2026',
        baas_activo: true,
      },
      adminToken
    );
    assert.equal(okPac.status, 200);
    assert.equal(okPac.data.config.has_api_key, true);
    assert.equal(okPac.data.config.has_webhook_secret, true);

    // 5. Webhook TAPP rechaza secreto inválido (401) y liquida con secreto válido (200)
    const badWebhook = await req('POST', '/api/tapp/webhook', {
      transactionId: txId,
      orderReference: orderCode,
      status: 'SETTLED',
    });
    assert.equal(badWebhook.status, 401);

    // Usar fetch directo con header x-webhook-secret válido
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const validWbhResp = await fetch(`http://127.0.0.1:${port}/api/tapp/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-secret': 'whsec_cusco_tapp_2026',
      },
      body: JSON.stringify({
        transactionId: txId,
        orderReference: orderCode,
        status: 'SETTLED',
      }),
    });
    assert.equal(validWbhResp.status, 200);
    const validWbhJson = (await validWbhResp.json()) as any;
    assert.equal(validWbhJson.status, 'SETTLED');
    assert.equal(validWbhJson.pago_estado, 'PAGADO');

    const statusAfter = await req('GET', `/api/public/tapp/status/${orderCode}`);
    assert.equal(statusAfter.status, 200);
    assert.equal(statusAfter.data.pago_estado, 'PAGADO');

    const waPaidLog = db
      .prepare("SELECT * FROM log_procesos_notificaciones WHERE plantilla = 'pago_tapp_aprobado' AND pedido_codigo = ?")
      .get(orderCode) as { mensaje?: string } | undefined;
    assert.ok(waPaidLog && String(waPaidLog.mensaje || '').includes('Pago TAPP'));
  } finally {
    server.close();
  }
});

test('22. CORS GitHub Pages, /api/business/setup universal y /api/payments/webhook con firma HMAC', async () => {
  const prevWebhookSecret = process.env.MP_WEBHOOK_SECRET;
  const { db, server, req } = await startTestServer();
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. CORS preflight desde https://phyxcius.github.io
    const preflight = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://phyxcius.github.io',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, X-Idempotency-Key, x-webhook-secret, x-signature',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://phyxcius.github.io');
    const allowHeaders = (preflight.headers.get('access-control-allow-headers') || '').toLowerCase();
    assert.ok(allowHeaders.includes('x-idempotency-key'));
    assert.ok(allowHeaders.includes('x-webhook-secret'));
    assert.ok(allowHeaders.includes('x-signature'));
    assert.ok(allowHeaders.includes('x-tapp-signature'));

    // 2. Setup universal /api/business/setup con oficio nuevo persistido en oficios_catalogo
    const setupRes = await req('POST', '/api/business/setup', {
      description: 'Tapicero de Muebles Coloniales',
      nombre: 'Tapicería San Blas',
      zona: 'San Blas, Cusco',
    });
    assert.equal(setupRes.status, 200);
    assert.equal(setupRes.data.ok, true);
    assert.ok(Array.isArray(setupRes.data.unidades_medida) && setupRes.data.unidades_medida.length > 0);
    assert.ok(Array.isArray(setupRes.data.campos_especificos) && setupRes.data.campos_especificos.length > 0);
    assert.ok(Array.isArray(setupRes.data.modulos_panel) && setupRes.data.modulos_panel.length > 0);
    assert.ok(setupRes.data.panel_ia && setupRes.data.panel_ia.rubro_titulo);
    assert.ok(setupRes.data.tapp_preset && setupRes.data.tapp_preset.tapp_integration);

    const oficioId = setupRes.data.oficio?.oficio_id;
    assert.ok(oficioId);
    const savedOficio = db
      .prepare('SELECT oficio_id, nombre_oficial FROM oficios_catalogo WHERE oficio_id = ?')
      .get(oficioId) as { oficio_id?: string; nombre_oficial?: string } | undefined;
    assert.ok(savedOficio && savedOficio.oficio_id === oficioId);

    // 3. Crear orden para validar /api/payments/webhook con MP_WEBHOOK_SECRET y firma HMAC
    const loginRest = await req('POST', '/api/negocio/login', { codigo: 'NEG-RE-01', pin: '5792' });
    assert.equal(loginRest.status, 200);
    const restId = loginRest.data.negocio.id as number;
    const dir = await req('GET', '/api/public/directorio');
    assert.equal(dir.status, 200);
    const plato = dir.data.servicios.find((s: any) => s.negocio_id === restId);
    assert.ok(plato);

    const ordRes = await req('POST', '/api/public/pedidos', {
      negocio_id: restId,
      servicio_id: plato.id,
      categoria: 'RESTAURANTE',
      metodo_pago: 'Yape',
      cliente_nombre: 'CLIENTE WEBHOOK',
      cliente_telefono: '+51984771122',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '41223344',
      cliente_documento_verificado: true,
    });
    assert.equal(ordRes.status, 201);
    const orderCode = ordRes.data.pedido.codigo as string;

    process.env.MP_WEBHOOK_SECRET = 'mp_test_webhook_secret_2026';

    // Sin secreto ni firma -> 401
    const unauthWbh = await req('POST', '/api/payments/webhook', {
      data: { id: '99887766' },
      order_reference: orderCode,
      status: 'approved',
    });
    assert.equal(unauthWbh.status, 401);

    // Con x-webhook-secret inválido -> 401
    const badSecretWbh = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-secret': 'wrong_secret',
      },
      body: JSON.stringify({
        data: { id: '99887766' },
        order_reference: orderCode,
        status: 'approved',
      }),
    });
    assert.equal(badSecretWbh.status, 401);

    // Con firma HMAC Mercado Pago x-signature: ts=...,v1=... -> 200 y PAGADO
    const ts = '1732900000';
    const paymentId = '99887766';
    const manifest = `id:${paymentId};ts:${ts};`;
    const v1 = crypto
      .createHmac('sha256', 'mp_test_webhook_secret_2026')
      .update(manifest)
      .digest('hex');

    const hmacWbh = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://phyxcius.github.io',
        'x-signature': `ts=${ts},v1=${v1}`,
      },
      body: JSON.stringify({
        data: { id: paymentId },
        order_reference: orderCode,
        status: 'approved',
      }),
    });
    assert.equal(hmacWbh.status, 200);
    assert.equal(hmacWbh.headers.get('access-control-allow-origin'), 'https://phyxcius.github.io');
    const hmacJson = (await hmacWbh.json()) as any;
    assert.equal(hmacJson.received, true);
    assert.equal(hmacJson.pago_estado, 'PAGADO');
    assert.equal(hmacJson.order_reference, orderCode);

    // Verificar estado en BD + log WhatsApp
    const dbOrd = db
      .prepare('SELECT pago_estado, pago_referencia FROM pedidos_ordenes WHERE codigo = ?')
      .get(orderCode) as { pago_estado?: string; pago_referencia?: string } | undefined;
    assert.equal(dbOrd?.pago_estado, 'PAGADO');
    assert.equal(dbOrd?.pago_referencia, paymentId);

    const waLog = db
      .prepare("SELECT * FROM log_procesos_notificaciones WHERE plantilla = 'pago_webhook_aprobado' AND pedido_codigo = ?")
      .get(orderCode) as { mensaje?: string } | undefined;
    assert.ok(waLog && String(waLog.mensaje || '').includes('Pago confirmado'));

    // También validar x-webhook-secret directo en un nuevo evento (p. ej. pendiente/aprobado)
    const directWbh = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-secret': 'mp_test_webhook_secret_2026',
      },
      body: JSON.stringify({
        data: { id: paymentId },
        order_reference: orderCode,
        status: 'approved',
      }),
    });
    assert.equal(directWbh.status, 200);
  } finally {
    if (prevWebhookSecret === undefined) {
      delete process.env.MP_WEBHOOK_SECRET;
    } else {
      process.env.MP_WEBHOOK_SECRET = prevWebhookSecret;
    }
    server.close();
  }
});

test('23. FCM Service Worker Push: config pública sin exponer server key, registro de tokens y dispatch al pasar a PAGADO', async () => {
  const { server, req, db } = await startTestServer();
  const prevFcmServerKey = process.env.FCM_SERVER_KEY;
  const prevMpWebhookSecret = process.env.MP_WEBHOOK_SECRET;
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Config pública nunca filtra FCM_SERVER_KEY aunque esté configurada en el servidor
    process.env.FCM_SERVER_KEY = 'super_secret_fcm_server_key_do_not_leak';
    const cfgRes = await req('GET', '/api/public/fcm/config');
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.data.fcmServerConfigured, true);
    assert.ok(!JSON.stringify(cfgRes.data).includes('super_secret_fcm_server_key_do_not_leak'));

    // 2. Validación de registro de token FCM
    const badTokRes = await req('POST', '/api/public/fcm/register', {
      token: 'abc',
      role: 'CLIENT',
    });
    assert.equal(badTokRes.status, 400);

    // 3. Crear orden y registrar tokens FCM (cliente por orden + comercio por negocio_id)
    const loginRest = await req('POST', '/api/negocio/login', { codigo: 'NEG-RE-01', pin: '5792' });
    assert.equal(loginRest.status, 200);
    const restId = loginRest.data.negocio.id as number;
    const dir = await req('GET', '/api/public/directorio');
    const plato = dir.data.servicios.find((s: any) => s.negocio_id === restId);
    assert.ok(plato);

    const ordRes = await req('POST', '/api/public/pedidos', {
      negocio_id: restId,
      servicio_id: plato.id,
      categoria: 'RESTAURANTE',
      metodo_pago: 'Yape',
      cliente_nombre: 'CLIENTE FCM SW',
      cliente_telefono: '+51984123456',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '43556677',
      cliente_documento_verificado: true,
    });
    assert.equal(ordRes.status, 201);
    const orderCode = ordRes.data.pedido.codigo as string;

    const clientToken = `fcm-client-token-${Date.now()}-xyz`;
    const bizToken = `fcm-biz-token-${Date.now()}-abc`;

    const regClient = await req('POST', '/api/public/fcm/register', {
      token: clientToken,
      order_codigo: orderCode,
      role: 'CLIENT',
      platform: 'web-sw',
    });
    assert.equal(regClient.status, 201);
    assert.equal(regClient.data.order_codigo, orderCode);

    const regBiz = await req('POST', '/api/public/fcm/register', {
      token: bizToken,
      negocio_id: restId,
      role: 'BUSINESS',
      platform: 'web-sw',
    });
    assert.equal(regBiz.status, 201);
    assert.equal(regBiz.data.negocio_id, restId);

    // 4. Liquidar orden a PAGADO vía webhook -> debe registrar dispatch FCM a los 2 tokens
    process.env.MP_WEBHOOK_SECRET = 'fcm_test_mp_secret_2026';
    const wbhRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-secret': 'fcm_test_mp_secret_2026',
      },
      body: JSON.stringify({
        data: { id: 'fcm_pay_778899' },
        order_reference: orderCode,
        status: 'approved',
      }),
    });
    assert.equal(wbhRes.status, 200);
    const wbhJson = (await wbhRes.json()) as any;
    assert.equal(wbhJson.pago_estado, 'PAGADO');

    const fcmLog = db
      .prepare(
        "SELECT destinatario, mensaje, estado FROM log_procesos_notificaciones WHERE canal = 'fcm_push' AND plantilla = 'orden_pagada_fcm' AND pedido_codigo = ?"
      )
      .get(orderCode) as { destinatario?: string; mensaje?: string; estado?: string } | undefined;
    assert.ok(fcmLog);
    assert.equal(fcmLog.destinatario, 'tokens:2');
    assert.equal(fcmLog.estado, 'ENVIADO');
    const fcmPayload = JSON.parse(fcmLog.mensaje || '{}');
    assert.equal(fcmPayload.event_type, 'ORDER_PAID');
    assert.equal(fcmPayload.order_codigo, orderCode);
    assert.equal(fcmPayload.status, 'PAGADO');
    assert.equal(fcmPayload.pago_estado, 'PAGADO');

    // 5. Desregistrar token -> activo = 0
    const unregRes = await req('POST', '/api/public/fcm/unregister', { token: clientToken });
    assert.equal(unregRes.status, 200);
    const dbTok = db
      .prepare('SELECT activo FROM fcm_tokens WHERE token = ?')
      .get(clientToken) as { activo?: number } | undefined;
    assert.equal(dbTok?.activo, 0);
  } finally {
    if (prevFcmServerKey === undefined) {
      delete process.env.FCM_SERVER_KEY;
    } else {
      process.env.FCM_SERVER_KEY = prevFcmServerKey;
    }
    if (prevMpWebhookSecret === undefined) {
      delete process.env.MP_WEBHOOK_SECRET;
    } else {
      process.env.MP_WEBHOOK_SECRET = prevMpWebhookSecret;
    }
    server.close();
  }
});

test('24. Travel Compositor Cusco: intents turísticos, adultos/niños, TAPP y despacho a Reservas Pendientes por proveedor', async () => {
  const { server, req, db } = await startTestServer();
  try {
    // 1. Intents turísticos y Machu Picchu clasifican estrictamente a TURISMO (y taxi explícito a TRANSPORTE)
    for (const q of [
      'paquetes turisticos en cusco con travel compositor',
      'Turismo / paquetes turisticos',
      'quiero un paquete turístico a Machupicchu',
      'paquetes turísticos a Machu Picchu',
      'quiero paquetes turísticos a Machu Picchu',
      'tour valle sagrado con traslado',
    ]) {
      const asisRes = await req('POST', '/api/public/asistente', { query: q });
      assert.equal(asisRes.status, 200);
      assert.equal(asisRes.data.categoria, 'TURISMO');
    }
    const taxiExplicitRes = await req('POST', '/api/public/asistente', {
      query: 'taxi a Machu Picchu',
    });
    assert.equal(taxiExplicitRes.status, 200);
    assert.equal(taxiExplicitRes.data.categoria, 'TRANSPORTE');

    // 2. Obtener ideas, destinos y actividades conectadas
    const ideasRes = await req('GET', '/api/public/travel-compositor/ideas');
    assert.equal(ideasRes.status, 200);
    assert.ok(Array.isArray(ideasRes.data.ideas) && ideasRes.data.ideas.length >= 4);
    assert.ok(Array.isArray(ideasRes.data.destinos) && ideasRes.data.destinos.length >= 5);
    assert.ok(Array.isArray(ideasRes.data.negocios_turismo) && ideasRes.data.negocios_turismo.length >= 2);
    assert.ok(ideasRes.data.botica_soroche);

    // 3. Rechazar reserva sin documento válido
    const tourBiz = ideasRes.data.negocios_turismo[0];
    const noDocRes = await req('POST', '/api/public/travel-compositor/reservar', {
      negocio_id: tourBiz.id,
      adults: 2,
      children: 1,
      selected_activity_ids: ['act-machu-picchu-tren'],
      metodo_pago: 'TAPP',
      cliente_nombre: 'Viajero Sin Doc',
      cliente_telefono: '+51984111222',
    });
    assert.equal(noDocRes.status, 400);

    // 4. Crear reserva válida con cálculo autoritativo (2 adultos + 1 niño al 50%, Machu Picchu + Almuerzo + Transporte + Kit Soroche)
    // Machu Picchu (95000*2 + 47500 = 237500) + Almuerzo (7500*2 + 3750 = 18750) + Transporte (9000) + Kit Soroche (8500) = 273750 centavos
    const bookRes = await req('POST', '/api/public/travel-compositor/reservar', {
      negocio_id: tourBiz.id,
      idea_id: 'idea-cusco-imperial-4d',
      origin: 'Lima (Aeropuerto Jorge Chávez)',
      nationality: 'Perú (PE)',
      travel_class: 'Boutique 4★',
      start_date: '2026-12-18',
      adults: 2,
      children: 1,
      extra_acclim_nights: 0,
      include_transport: true,
      include_hotel: false,
      soroche_kit: true,
      selected_activity_ids: ['act-machu-picchu-tren', 'act-almuerzo-aguas-calientes'],
      stops: [
        { id: 'cusco-centro', nights: 2, include_hotel: false },
        { id: 'machu-picchu', nights: 1, include_hotel: false },
      ],
      monto_centavos: 100, // intento de manipulación del cliente debe ignorarse
      metodo_pago: 'TAPP',
      cliente_nombre: 'VALERIA CUSCO TEST',
      cliente_telefono: '+51984111222',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '45678912',
      cliente_documento_verificado: true,
    });
    assert.equal(bookRes.status, 201);
    assert.match(bookRes.data.pedido.codigo, /^TRV-CUSCO-\d+$/);
    assert.equal(bookRes.data.pedido.metodo_pago, 'TAPP');
    assert.equal(bookRes.data.total_centavos, 273750);
    assert.match(bookRes.data.cliente_pin, /^\d{4}$/);

    // 5. Verificar reparto multi-proveedor y visibilidad en Reservas Pendientes de cada proveedor
    assert.ok(Array.isArray(bookRes.data.pedidos_creados) && bookRes.data.pedidos_creados.length === 4);
    const sumSubtotals = bookRes.data.pedidos_creados.reduce(
      (acc: number, p: any) => acc + Number(p.monto_centavos || 0),
      0
    );
    assert.equal(sumSubtotals, 273750);

    const providersToCheck = [
      { codigo: 'NEG-TU-01', pin: '3691', expectedAmount: 237500 },
      { codigo: 'NEG-RE-01', pin: '5792', expectedAmount: 18750 },
      { codigo: 'NEG-TX-01', pin: '2468', expectedAmount: 9000 },
      { codigo: 'NEG-FA-01', pin: '7531', expectedAmount: 8500 },
    ];
    for (const prov of providersToCheck) {
      const loginProv = await req('POST', '/api/negocio/login', { codigo: prov.codigo, pin: prov.pin });
      assert.equal(loginProv.status, 200);
      const inbox = await req(
        'GET',
        `/api/negocio/${loginProv.data.negocio.id}/pedidos`,
        undefined,
        loginProv.data.token
      );
      assert.equal(inbox.status, 200);
      const pendingOrder = (inbox.data.pedidos || []).find(
        (o: any) =>
          String(o.codigo).startsWith(bookRes.data.pedido.codigo) &&
          o.estado === 'PENDIENTE_CONFIRMACION' &&
          o.monto_centavos === prov.expectedAmount
      );
      assert.ok(pendingOrder, `Proveedor ${prov.codigo} debe recibir su reserva pendiente (${prov.expectedAmount})`);
      assert.equal(pendingOrder.fecha_hora_reserva, '2026-12-18');
    }

    // 6. Verificar logs WhatsApp registrados en BD (viajero + proveedores)
    const waViajero = db
      .prepare(
        "SELECT plantilla, estado FROM log_procesos_notificaciones WHERE canal = 'WHATSAPP' AND plantilla = 'travel_compositor_reserva' AND pedido_codigo = ?"
      )
      .get(bookRes.data.pedido.codigo) as { plantilla?: string; estado?: string } | undefined;
    assert.ok(waViajero);
    assert.equal(waViajero.plantilla, 'travel_compositor_reserva');

    const waProvLogs = db
      .prepare(
        "SELECT COUNT(*) as total FROM log_procesos_notificaciones WHERE canal = 'WHATSAPP' AND plantilla = 'travel_compositor_proveedor' AND pedido_codigo LIKE ?"
      )
      .get(`${bookRes.data.pedido.codigo}%`) as { total: number };
    assert.equal(waProvLogs.total, 4);
  } finally {
    server.close();
  }
});

test('25. Sincronización Firebase RTDB <-> SQLite: preserva IDs, verifica PIN SHA-256 de navegador y acepta pedido CH-5736 sin error Pedido no encontrado', async () => {
  const { server, req, db } = await startTestServer();
  try {
    const browserPinSalt = 'rtdb-salt-pizzeria';
    const browserPinHash = crypto
      .createHash('sha256')
      .update(`${browserPinSalt}:4821`)
      .digest('hex');

    const orderSalt = 'ord-CH-5736';
    const orderPinHash = crypto
      .createHash('sha256')
      .update(`${orderSalt}:3064`)
      .digest('hex');

    // Simular snapshot proveniente de Firebase RTDB creado desde cliente móvil / GitHub Pages
    applyRtdbSnapshotToSqlite(db, {
      negocios: [
        {
          id: 9012,
          codigo: 'NEG-PZ-9012',
          rubro: 'RESTAURANTE',
          nombre: 'PIZZERIA LA CHUSPA',
          telefono: '+51984556677',
          zona: 'Centro Histórico, Cusco',
          lat: -13.5171,
          lng: -71.9781,
          saldo: 15000,
          saldo_retenido: 0,
          en_linea: 1,
          activo: 1,
          documento_tipo: 'RUC',
          documento_numero: '20601234565',
          pin_hash: browserPinHash,
          pin_salt: browserPinSalt,
        },
      ],
      servicios: [
        {
          id: 8012,
          negocio_id: 9012,
          nombre: 'Chicha Morada / Refresco Artesanal (1 Litro)',
          descripcion: 'Maíz morado cusqueño artesanal',
          precio_centavos: 1400,
          duracion_min: 15,
          stock: 25,
          unidad_medida: 'Litro',
          activo: 1,
        },
      ],
      pedidos: [
        {
          id: 7012,
          codigo: 'CH-5736',
          negocio_id: 9012,
          categoria: 'RESTAURANTE',
          servicio_id: 8012,
          item_nombre: 'Chicha Morada / Refresco Artesanal (1 Litro)',
          monto_centavos: 1400,
          metodo_pago: 'Yape',
          estado: 'PENDIENTE_CONFIRMACION',
          cliente_nombre: 'EDWIN OBLITAS UBALDE',
          cliente_telefono: '+51984123456',
          cliente_documento_tipo: 'DNI',
          cliente_documento_numero: '42423549',
          cliente_documento_verificado: 1,
          pin_hash: orderPinHash,
          pin_salt: orderSalt,
        },
      ],
      reservables: {
        'rtdb-hotel-nazarenas-sync': {
          id: 'rtdb-hotel-nazarenas-sync',
          businessId: '9012',
          businessName: 'Palacio Nazarenas Suites RTDB',
          name: 'Palacio Nazarenas Suites RTDB',
          type: 'hotel',
          lat: -13.5152,
          lng: -71.9765,
          isAvailable: true,
          capacity: 10,
          priceFrom: 220,
          lastUpdated: '2099-01-01T00:00:00.000Z',
        },
      },
    });

    const syncedUnitsRes = await req('GET', '/api/public/reservables');
    assert.equal(syncedUnitsRes.status, 200);
    assert.ok(
      (syncedUnitsRes.data.units as Array<{ id: string }>).some(
        (u) => u.id === 'rtdb-hotel-nazarenas-sync'
      ),
      'Unidad reservable sincronizada desde RTDB debe persistirse en SQLite'
    );

    // 1. El pedido sincronizado debe ser consultable en SQLite / tracking público
    const trackRes = await req('GET', '/api/public/pedidos/CH-5736');
    assert.equal(trackRes.status, 200);
    assert.equal(trackRes.data.pedido.id, 7012);
    assert.equal(trackRes.data.pedido.negocio_id, 9012);
    assert.equal(trackRes.data.pedido.estado, 'PENDIENTE_CONFIRMACION');

    // 2. El negocio creado en RTDB con hash SHA-256 debe iniciar sesión en backend Node
    const loginBiz = await req('POST', '/api/negocio/login', {
      codigo: 'NEG-PZ-9012',
      pin: '4821',
    });
    assert.equal(loginBiz.status, 200);
    assert.equal(loginBiz.data.negocio.id, 9012);
    const bizToken = loginBiz.data.token;

    // 3. Aceptar pedido CH-5736 (id 7012) funciona sin "Pedido no encontrado."
    const acceptRes = await req(
      'POST',
      '/api/negocio/9012/pedidos/7012/aceptar',
      {},
      bizToken
    );
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.pedido.id, 7012);
    assert.equal(acceptRes.data.pedido.codigo, 'CH-5736');
    assert.equal(acceptRes.data.pedido.estado, 'CONFIRMADO_PREPARACION');

    // 4. Entregar pedido usando el PIN SHA-256 originado en RTDB
    const deliverRes = await req(
      'POST',
      '/api/negocio/9012/pedidos/7012/entregar',
      { pin: '3064' },
      bizToken
    );
    assert.equal(deliverRes.status, 200);
    assert.equal(deliverRes.data.pedido.estado, 'ENTREGADO_PAGADO');

    assert.equal(auditarLibroContable(db).cuadra, true);
  } finally {
    server.close();
  }
});

test('26) Reserva en hotel dinámico y unidades srch-/dir-hotel- sin error Recurso reservable no encontrado', async () => {
  const { server, req } = await startTestServer();
  try {
    // Registrar un hotel nuevo dinámicamente (no presente en seed inicial de reservables)
    const regRes = await req('POST', '/api/public/negocios/registro', {
      rubro: 'HOTEL',
      nombre: 'Hotel huancaro RUC 10424235496',
      telefono: '+51969773064',
      pin: '4321',
      zona: 'Huancaro · Santiago, Cusco',
      documento_tipo: 'RUC',
      documento_numero: '10424235496',
      razon_social: 'Empresa Verificada RUC 10424235496',
    });
    assert.equal(regRes.status, 201);
    const hotelBizId = Number(regRes.data.negocio.id);
    assert.ok(hotelBizId > 0);

    // 1. GET /api/public/reservables incluye el hotel registrado dinámicamente
    const listRes = await req('GET', '/api/public/reservables');
    assert.equal(listRes.status, 200);
    const dirUnit = (listRes.data.units as Array<{ id: string; businessId: string }>).find(
      (u) => u.id === `dir-hotel-${hotelBizId}`
    );
    assert.ok(dirUnit, 'Debe incluir dir-hotel-<id> en /api/public/reservables');

    // 2. Reservar usando unit_id generado por búsqueda (srch-<negId>-0) + unit_snapshot
    const bookSrchRes = await req('POST', '/api/public/reservables/reservar', {
      unit_id: `srch-${hotelBizId}-0`,
      business_id: hotelBizId,
      unit_type: 'hotel',
      unit_snapshot: {
        id: `srch-${hotelBizId}-0`,
        businessId: String(hotelBizId),
        businessName: 'Hotel huancaro RUC 10424235496',
        name: 'Hotel huancaro RUC 10424235496',
        type: 'hotel',
        priceFrom: 220,
        rubro: 'HOTEL',
      },
      booking_mode: 'rooms',
      selected_item_ids: ['room-101'],
      nights: 1,
      guests: 2,
      metodo_pago: 'Yape',
      pago_telefono: '969773064',
      pago_codigo_aprobacion: '123456',
      cliente_nombre: 'EDWIN OBLITAS UBALDE',
      cliente_telefono: '969773064',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '42423549',
      cliente_documento_verificado: true,
    });
    assert.equal(bookSrchRes.status, 201);
    assert.equal(bookSrchRes.data.pedido.monto_centavos, 22000);
    assert.match(bookSrchRes.data.cliente_pin, /^\d{4}$/);

    // 3. Reservar usando dir-hotel-<id> directamente también debe funcionar
    const bookDirRes = await req('POST', '/api/public/reservables/reservar', {
      unit_id: `dir-hotel-${hotelBizId}`,
      business_id: hotelBizId,
      unit_type: 'hotel',
      booking_mode: 'rooms',
      selected_item_ids: ['room-102'],
      nights: 1,
      guests: 2,
      metodo_pago: 'Tarjeta',
      cliente_nombre: 'EDWIN OBLITAS UBALDE',
      cliente_telefono: '969773064',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '42423549',
      cliente_documento_verificado: true,
    });
    assert.equal(bookDirRes.status, 201);
    assert.ok(bookDirRes.data.pedido.monto_centavos > 0);

    // 4. ID inexistente sin negocio ni snapshot sigue devolviendo 404
    const badRes = await req('POST', '/api/public/reservables/reservar', {
      unit_id: 'no-existe-xyz',
      booking_mode: 'rooms',
      selected_item_ids: ['room-101'],
      metodo_pago: 'Efectivo',
      cliente_nombre: 'EDWIN OBLITAS UBALDE',
      cliente_telefono: '969773064',
      cliente_documento_tipo: 'DNI',
      cliente_documento_numero: '42423549',
      cliente_documento_verificado: true,
    });
    assert.equal(badRes.status, 404);
  } finally {
    server.close();
  }
});

test('27) Catálogo beta automático para hoteles/comercios y sincronización en vivo sin sobrescribir borrados manuales', async () => {
  const { server, req } = await startTestServer();
  try {
    // 1. Registrar hotel sin catalogo_inicial
    const regRes = await req('POST', '/api/public/negocios/registro', {
      rubro: 'HOTEL',
      nombre: 'Hotel Beta Sync Cusco',
      telefono: '+51984112233',
      pin: '5678',
      zona: 'Wanchaq, Cusco',
      documento_tipo: 'RUC',
      documento_numero: '10424235496',
      razon_social: 'Hotel Beta Sync Cusco EIRL',
    });
    assert.equal(regRes.status, 201);
    const hotelId = Number(regRes.data.negocio.id);
    const hotelToken = String(regRes.data.token);

    // 2. El resumen del dueño ya incluye las 4 habitaciones beta iniciales (incl. Hab. 201)
    const res1 = await req('GET', `/api/negocio/${hotelId}/resumen`, undefined, hotelToken);
    assert.equal(res1.status, 200);
    assert.equal(res1.data.servicios.length, 4);
    assert.ok(
      res1.data.servicios.some((s: any) => String(s.nombre).includes('Hab. 201')),
      'Debe incluir Hab. 201 inicial en catálogo del hotel'
    );

    // 3. /api/public/reservables sincroniza esas habitaciones reales y refleja nuevas habitaciones creadas
    const addRoom = await req(
      'POST',
      `/api/negocio/${hotelId}/servicios`,
      {
        nombre: 'Suite 401 · Presidencial Cusco',
        descripcion: 'Suite panorámica agregada por el dueño en producción',
        precio_centavos: 45000,
        duracion_min: 1440,
        stock: 2,
        unidad_medida: 'Noche',
      },
      hotelToken
    );
    assert.equal(addRoom.status, 201);

    const listRes = await req('GET', '/api/public/reservables');
    assert.equal(listRes.status, 200);
    const hotelUnit = (listRes.data.units as Array<any>).find((u) => u.id === `dir-hotel-${hotelId}`);
    assert.ok(hotelUnit);
    assert.ok(
      Array.isArray(hotelUnit.rooms) &&
        hotelUnit.rooms.some((r: any) => String(r.label).includes('Suite 401')),
      'La habitación agregada en producción debe aparecer en /api/public/reservables'
    );

    // 4. Si el dueño elimina todo su catálogo manualmente, resumen NO vuelve a sembrar datos beta
    const resBeforeDel = await req('GET', `/api/negocio/${hotelId}/resumen`, undefined, hotelToken);
    for (const s of resBeforeDel.data.servicios) {
      const delRes = await req('DELETE', `/api/negocio/${hotelId}/servicios/${s.id}`, undefined, hotelToken);
      assert.equal(delRes.status, 200);
    }
    const resAfterDel = await req('GET', `/api/negocio/${hotelId}/resumen`, undefined, hotelToken);
    assert.equal(resAfterDel.status, 200);
    assert.equal(resAfterDel.data.servicios.length, 0);
  } finally {
    server.close();
  }
});

test('28) Categorías de alojamiento (1★-5★, Boutique, Hospedajes, Hostel múltiple, Airbnb, Casas de campo con piscina) y tipos Simple/Triple/Cuádruple/Múltiple', async () => {
  const { server, req } = await startTestServer();
  try {
    const listRes = await req('GET', '/api/public/reservables');
    assert.equal(listRes.status, 200);
    const units = (listRes.data.units || []) as Array<{
      id: string;
      type: string;
      zone?: string;
      lodgingCategory?: string;
      stars?: number;
      hasPool?: boolean;
      rooms?: Array<{ id: string; label: string; roomType?: string }>;
    }>;

    const hotels = units.filter((u) => u.type === 'hotel');
    assert.ok(hotels.length >= 12, 'Debe incluir catálogo completo de alojamientos beta');

    const categories = new Set(hotels.map((h) => h.lodgingCategory).filter(Boolean));
    for (const expectedCat of [
      'hotel_1',
      'hotel_2',
      'hotel_3',
      'hotel_4',
      'hotel_5',
      'boutique',
      'hospedaje',
      'hostel',
      'hostel_multiple',
      'airbnb',
      'casa_campo',
      'casa_campo_piscina',
    ]) {
      assert.ok(categories.has(expectedCat), `Falta categoría de alojamiento: ${expectedCat}`);
    }

    const allRoomTypes = new Set(
      hotels.flatMap((h) => (h.rooms || []).map((r) => r.roomType).filter(Boolean))
    );
    for (const expectedRoom of [
      'Simple',
      'Estándar',
      'Doble',
      'Matrimonial',
      'Triple',
      'Cuádruple',
      'Múltiple',
      'Suite',
    ]) {
      assert.ok(allRoomTypes.has(expectedRoom), `Falta tipo de habitación: ${expectedRoom}`);
    }

    assert.ok(
      hotels.some((h) => h.lodgingCategory === 'casa_campo_piscina' && h.hasPool === true),
      'Debe existir al menos una Casa de Campo con Piscina'
    );
    assert.ok(
      hotels.some((h) => String(h.zone || '').toLowerCase().includes('puno')),
      'Debe existir alojamiento en zona Puno'
    );
  } finally {
    server.close();
  }
});





