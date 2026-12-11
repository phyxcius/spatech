import React, { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  EyeOff,
  Globe2,
  KeyRound,
  LockOpen,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { subscribeFirebaseRtdbPath } from '../lib/firebaseRtdb.ts';
import { emitCenterNotification } from '../lib/notifications.ts';
import {
  formatPeruLookupError,
  type PeruDocumentLookupResult,
} from '../lib/peruDocs.ts';
import {
  guardarTokenEnFirebase,
  type ProveedorConsultas,
} from '../lib/reniecSunatService.ts';
import {
  BUSINESS_CATEGORIES,
  formatSoles,
  RUBRO_LABELS,
  SALE_MODALITIES,
  type EstadoRegla,
  type Rubro,
  type TappProveedorAcceso,
} from '../types.ts';

type AdminTab = 'RECARGAS' | 'LIBRO' | 'COMISIONES' | 'NEGOCIOS' | 'ALERTAS' | 'MODO_DEV' | 'PAC_TAPP';

interface AdminPanelData {
  recargas: Array<{
    id: number;
    negocio_id: number;
    negocio_nombre: string;
    negocio_codigo: string;
    rubro: Rubro;
    monto_centavos: number;
    metodo: string;
    codigo_operacion: string;
    estado: string;
    motivo_rechazo: string | null;
    created_at: string;
  }>;
  negocios: Array<{
    id: number;
    codigo: string;
    rubro: Rubro;
    nombre: string;
    telefono: string;
    activo: number;
    estado_regla?: EstadoRegla;
    motivo_estado?: string | null;
    tipo_persona?: 'NATURAL' | 'JURIDICA';
    documento_tipo?: 'DNI' | 'RUC';
    documento_numero?: string;
    razon_social?: string;
    tipo_negocio?: string;
    modalidades_venta?: string[];
    saldo: number;
    saldo_retenido: number;
    saldo_libre: number;
    bloqueado: boolean;
  }>;
  reglas_comision: Array<{
    rubro: Rubro;
    porcentaje_plataforma: number;
    porcentaje_referido: number;
  }>;
  unidades: Array<{
    id: number;
    negocio_nombre: string;
    conductor_nombre: string;
    placa: string;
    modelo: string;
    certificada: number;
  }>;
  emergencias: Array<{
    id: number;
    codigo: string;
    cliente_nombre: string;
    cliente_telefono: string;
    ubicacion_texto: string;
    mensaje: string;
    entidad_objetivo?: string;
    estado: string;
    atendida_por: string | null;
    created_at: string;
  }>;
  partners: Array<{
    id: number;
    codigo: string;
    nombre: string;
    porcentaje_comision: number;
    pedidos_atribuidos: number;
    comision_acumulada_centavos: number;
  }>;
  auditoria: {
    cuadra: boolean;
    ingresos_plataforma_centavos: number;
    verificacion_negocios: Array<{
      negocio_id: number;
      codigo: string;
      nombre: string;
      saldo_cache: number;
      saldo_libro: number;
      retenido_cache: number;
      retenido_libro: number;
      cuadra: boolean;
    }>;
    movimientos: Array<{
      id: number;
      cuenta_tipo: string;
      negocio_nombre: string | null;
      tipo: string;
      monto_centavos: number;
      retenido_delta_centavos: number;
      saldo_posterior_centavos: number;
      referencia: string;
      motivo: string | null;
      created_at: string;
    }>;
  };
}

const ADMIN_SESSION_STORAGE_KEY = 'lachuspa_admin_session_v1';

export const AdminPanel: React.FC = () => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [requiresClaim, setRequiresClaim] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>(() => {
    try {
      const saved = window.sessionStorage.getItem('lachuspa_admin_tab_v1');
      return saved === 'RECARGAS' ||
        saved === 'LIBRO' ||
        saved === 'COMISIONES' ||
        saved === 'NEGOCIOS' ||
        saved === 'ALERTAS' ||
        saved === 'MODO_DEV' ||
        saved === 'PAC_TAPP'
        ? saved
        : 'RECARGAS';
    } catch {
      return 'RECARGAS';
    }
  });
  const [data, setData] = useState<AdminPanelData | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Rechazo motivo y motivos de regla de negocio
  const [rejectMotivos, setRejectMotivos] = useState<Record<number, string>>({});
  const [estadoMotivos, setEstadoMotivos] = useState<Record<number, string>>({});
  const [updatingEstadoBizId, setUpdatingEstadoBizId] = useState<number | null>(null);
  const [bizCardFeedback, setBizCardFeedback] = useState<Record<number, { type: 'ok' | 'err'; text: string }>>({});
  const panelLoadSeqRef = useRef(0);

  // Ajuste manual
  const [adjNegId, setAdjNegId] = useState<number>(1);
  const [adjSoles, setAdjSoles] = useState('');
  const [adjMotivo, setAdjMotivo] = useState('');

  // Registro nuevo negocio con RUC/DNI + categoría + modalidades
  const [newNegRubro, setNewNegRubro] = useState<Rubro>('RESTAURANTE');
  const [newNegTipoPersona, setNewNegTipoPersona] = useState<'NATURAL' | 'JURIDICA'>('JURIDICA');
  const [newNegDocNumero, setNewNegDocNumero] = useState('');
  const [newNegRazonSocial, setNewNegRazonSocial] = useState('');
  const [newNegDocVerified, setNewNegDocVerified] = useState<PeruDocumentLookupResult | null>(null);
  const [newNegDocLoading, setNewNegDocLoading] = useState(false);
  const [newNegTipoNegocio, setNewNegTipoNegocio] = useState<string>(BUSINESS_CATEGORIES[0]);
  const [newNegModalidades, setNewNegModalidades] = useState<string[]>(['Unidad', 'Kilo']);
  const [newNegNombre, setNewNegNombre] = useState('');
  const [newNegTel, setNewNegTel] = useState('');
  const [newNegZona, setNewNegZona] = useState('Plaza de Armas, Cusco');
  const [createdPinOnce, setCreatedPinOnce] = useState<{ nombre: string; codigo: string; pin: string } | null>(null);

  // Nuevo partner
  const [partnerCode, setPartnerCode] = useState('');
  const [partnerName, setPartnerName] = useState('');
  const [partnerPct, setPartnerPct] = useState('10');

  // Modo Desarrollador (ApisPerú / Apis.net.pe / Firebase /dev_api)
  const [devProveedor, setDevProveedor] = useState<ProveedorConsultas>('auto');
  const [devTokenConsultasInput, setDevTokenConsultasInput] = useState('');
  const [devTokenFacturacionInput, setDevTokenFacturacionInput] = useState('');
  const [devShowConsultas, setDevShowConsultas] = useState(false);
  const [devShowFacturacion, setDevShowFacturacion] = useState(false);
  const [devStatus, setDevStatus] = useState<{
    hasTokenConsultas: boolean;
    tokenConsultasPreview: string;
    hasTokenFacturacion: boolean;
    tokenFacturacionPreview: string;
    firebaseDevApiUrl: string;
    updatedAt: string | null;
  } | null>(null);
  const [devSaving, setDevSaving] = useState(false);
  const [devTestDoc, setDevTestDoc] = useState('');
  const [devTestLoading, setDevTestLoading] = useState(false);
  const [devTestResult, setDevTestResult] = useState<PeruDocumentLookupResult | null>(null);
  const [devTestError, setDevTestError] = useState<string | null>(null);

  // PAC TAPP (BCP / BCRP · GMoney PAC-as-a-Service & BaaS)
  const [pacProveedor, setPacProveedor] = useState<TappProveedorAcceso>('gmoney');
  const [pacAlias, setPacAlias] = useState('lachuspa.cusco@bcp');
  const [pacBaseUrl, setPacBaseUrl] = useState('');
  const [pacApiKeyInput, setPacApiKeyInput] = useState('');
  const [pacWebhookSecretInput, setPacWebhookSecretInput] = useState('');
  const [pacShowApiKey, setPacShowApiKey] = useState(false);
  const [pacShowWebhookSecret, setPacShowWebhookSecret] = useState(false);
  const [pacBaasActivo, setPacBaasActivo] = useState(false);
  const [pacStatus, setPacStatus] = useState<{
    has_api_key: boolean;
    api_key_masked: string;
    has_webhook_secret: boolean;
    webhook_secret_masked: string;
    webhook_endpoint: string;
    updated_at: string;
  } | null>(null);
  const [pacSaving, setPacSaving] = useState(false);
  const [pacTestOrderRef, setPacTestOrderRef] = useState('');
  const [pacTestPayerId, setPacTestPayerId] = useState('turista.cusco@bcp');
  const [pacTestResult, setPacTestResult] = useState<string | null>(null);
  const [pacTestError, setPacTestError] = useState<string | null>(null);
  const [pacTestLoading, setPacTestLoading] = useState(false);
  const [copiedKitField, setCopiedKitField] = useState<string | null>(null);

  const seenRechargeIdsRef = useRef<Set<number>>(new Set());
  const seenSosIdsRef = useRef<Set<number>>(new Set());
  const seededAdminRef = useRef(false);

  useEffect(() => {
    try {
      if (token) {
        window.sessionStorage.setItem(ADMIN_SESSION_STORAGE_KEY, token);
      } else {
        window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [token]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem('lachuspa_admin_tab_v1', tab);
    } catch {
      // ignore storage errors
    }
  }, [tab]);

  useEffect(() => {
    apiFetch<{ configured: boolean; requires_claim: boolean }>('/api/admin/bootstrap-status')
      .then((res) => setRequiresClaim(res.requires_claim))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!token) {
      seededAdminRef.current = false;
      seenRechargeIdsRef.current.clear();
      seenSosIdsRef.current.clear();
      return;
    }
    void loadPanel();
    void loadDevApiConfig();
    void loadPacConfig();
    const id = setInterval(() => void loadPanel(), 4000);
    const unsubRec = subscribeFirebaseRtdbPath('recargas', () => void loadPanel());
    const unsubSos = subscribeFirebaseRtdbPath('emergencias', () => void loadPanel());
    return () => {
      clearInterval(id);
      unsubRec();
      unsubSos();
    };
  }, [token]);

  async function loadPacConfig() {
    if (!token) return;
    try {
      const res = await apiFetch<{
        config: {
          proveedor: TappProveedorAcceso;
          tapp_alias_plataforma: string;
          api_base_url: string;
          has_api_key: boolean;
          api_key_masked: string;
          has_webhook_secret: boolean;
          webhook_secret_masked: string;
          baas_activo: boolean;
          webhook_endpoint: string;
          updated_at: string;
        };
      }>('/api/admin/pac-config', { token });
      const cfg = res.config;
      setPacProveedor(cfg.proveedor || 'gmoney');
      setPacAlias(cfg.tapp_alias_plataforma || 'lachuspa.cusco@bcp');
      setPacBaseUrl(cfg.api_base_url || '');
      setPacBaasActivo(Boolean(cfg.baas_activo));
      setPacStatus({
        has_api_key: cfg.has_api_key,
        api_key_masked: cfg.api_key_masked,
        has_webhook_secret: cfg.has_webhook_secret,
        webhook_secret_masked: cfg.webhook_secret_masked,
        webhook_endpoint: cfg.webhook_endpoint || '/api/tapp/webhook',
        updated_at: cfg.updated_at,
      });
    } catch {
      // Non-blocking
    }
  }

  async function handleSavePacConfig(
    e: React.FormEvent,
    opts?: { clearApiKey?: boolean; clearWebhookSecret?: boolean }
  ) {
    e.preventDefault();
    if (!token) return;
    setPacSaving(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        config: {
          proveedor: TappProveedorAcceso;
          tapp_alias_plataforma: string;
          api_base_url: string;
          has_api_key: boolean;
          api_key_masked: string;
          has_webhook_secret: boolean;
          webhook_secret_masked: string;
          baas_activo: boolean;
          webhook_endpoint: string;
          updated_at: string;
        };
      }>('/api/admin/pac-config', {
        method: 'PUT',
        token,
        body: {
          proveedor: pacProveedor,
          tapp_alias_plataforma: pacAlias.trim(),
          api_base_url: pacBaseUrl.trim(),
          ...(opts?.clearApiKey
            ? { clear_api_key: true }
            : pacApiKeyInput.trim()
            ? { api_key: pacApiKeyInput.trim() }
            : {}),
          ...(opts?.clearWebhookSecret
            ? { clear_webhook_secret: true }
            : pacWebhookSecretInput.trim()
            ? { webhook_secret: pacWebhookSecretInput.trim() }
            : {}),
          baas_activo: pacBaasActivo,
        },
      });
      setPacApiKeyInput('');
      setPacWebhookSecretInput('');
      setPacStatus({
        has_api_key: res.config.has_api_key,
        api_key_masked: res.config.api_key_masked,
        has_webhook_secret: res.config.has_webhook_secret,
        webhook_secret_masked: res.config.webhook_secret_masked,
        webhook_endpoint: res.config.webhook_endpoint,
        updated_at: res.config.updated_at,
      });
      setStatusMsg({
        type: 'ok',
        text: 'Configuración PAC TAPP / GMoney guardada de forma segura en el servidor.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar la configuración PAC',
      });
    } finally {
      setPacSaving(false);
    }
  }

  async function handleTestPacSandbox(action: 'REQUEST' | 'WEBHOOK') {
    setPacTestError(null);
    setPacTestResult(null);
    const ref = pacTestOrderRef.trim().toUpperCase();
    if (!ref) {
      setPacTestError('Ingresa el código de una orden real (Ej: PED-CUSCO-...) para probar.');
      return;
    }
    setPacTestLoading(true);
    try {
      if (action === 'REQUEST') {
        const firstBiz = data?.negocios?.[0];
        const res = await apiFetch<Record<string, unknown>>('/api/tapp/request-to-pay', {
          method: 'POST',
          body: {
            businessId: firstBiz?.id || 1,
            orderId: ref,
            customerTappId: pacTestPayerId.trim() || 'turista.cusco@bcp',
          },
        });
        setPacTestResult(JSON.stringify(res, null, 2));
      } else {
        const res = await apiFetch<Record<string, unknown>>('/api/tapp/webhook', {
          method: 'POST',
          body: {
            orderReference: ref,
            status: 'SETTLED',
          },
        });
        setPacTestResult(JSON.stringify(res, null, 2));
      }
    } catch (err) {
      setPacTestError(err instanceof Error ? err.message : 'Error ejecutando prueba TAPP');
    } finally {
      setPacTestLoading(false);
    }
  }

  function copyKitValue(key: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKitField(key);
    window.setTimeout(() => setCopiedKitField(null), 1600);
  }

  async function loadDevApiConfig() {
    if (!token) return;
    try {
      const res = await apiFetch<{
        proveedorConsultas: ProveedorConsultas;
        hasTokenConsultas: boolean;
        tokenConsultasPreview: string;
        hasTokenFacturacion: boolean;
        tokenFacturacionPreview: string;
        firebaseDevApiUrl: string;
        updatedAt: string | null;
      }>('/api/admin/dev-api', { token });
      setDevProveedor(res.proveedorConsultas || 'auto');
      setDevStatus({
        hasTokenConsultas: res.hasTokenConsultas,
        tokenConsultasPreview: res.tokenConsultasPreview,
        hasTokenFacturacion: res.hasTokenFacturacion,
        tokenFacturacionPreview: res.tokenFacturacionPreview,
        firebaseDevApiUrl: res.firebaseDevApiUrl,
        updatedAt: res.updatedAt,
      });
    } catch {
      // Non-blocking
    }
  }

  async function loadPanel() {
    if (!token) return;
    const seq = ++panelLoadSeqRef.current;
    const t0 = performance.now();
    try {
      const res = await apiFetch<AdminPanelData>('/api/admin/panel', { token });
      if (seq !== panelLoadSeqRef.current) return;
      const safeRecargas = Array.isArray(res.recargas) ? res.recargas : [];
      const safeNegocios = Array.isArray(res.negocios) ? res.negocios : [];
      const safeEmergencias = Array.isArray(res.emergencias) ? res.emergencias : [];
      setData({
        ...res,
        recargas: safeRecargas,
        negocios: safeNegocios,
        reglas_comision: Array.isArray(res.reglas_comision) ? res.reglas_comision : [],
        unidades: Array.isArray(res.unidades) ? res.unidades : [],
        emergencias: safeEmergencias,
        partners: Array.isArray(res.partners) ? res.partners : [],
      });
      if (safeNegocios.length > 0 && !safeNegocios.some((n) => n.id === adjNegId)) {
        setAdjNegId(safeNegocios[0].id);
      }

      const pendingRec = safeRecargas.filter((r) => r.estado === 'PENDIENTE');
      const activeSos = safeEmergencias.filter((e) => e.estado === 'ACTIVA');
      if (!seededAdminRef.current) {
        seededAdminRef.current = true;
        seenRechargeIdsRef.current = new Set(pendingRec.map((r) => r.id));
        seenSosIdsRef.current = new Set(activeSos.map((e) => e.id));
      } else {
        const ms = Math.max(1, Math.round(performance.now() - t0));
        for (const r of pendingRec) {
          if (!seenRechargeIdsRef.current.has(r.id)) {
            emitCenterNotification({
              id: `admin-rec-${r.id}`,
              title: `Nueva Recarga Pendiente · ${r.negocio_nombre}`,
              subtitle: `${formatSoles(r.monto_centavos)} · ${r.metodo} (${r.codigo_operacion})`,
              detail: 'Lista para verificación y aprobación contable en Panel Admin.',
              tone: 'ai',
              responseMs: ms,
            });
          }
        }
        for (const e of activeSos) {
          if (!seenSosIdsRef.current.has(e.id)) {
            emitCenterNotification({
              id: `admin-sos-${e.id}`,
              title: `🚨 Nueva Alerta SOS · ${e.codigo}`,
              subtitle: `${e.cliente_nombre} · ${e.ubicacion_texto}`,
              detail: e.mensaje,
              tone: 'emergency',
              responseMs: ms,
            });
          }
        }
        seenRechargeIdsRef.current = new Set(pendingRec.map((r) => r.id));
        seenSosIdsRef.current = new Set(activeSos.map((e) => e.id));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        setAuthError('Sesión de administrador expirada.');
      }
    }
  }

  async function handleAdminAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    try {
      const endpoint = requiresClaim ? '/api/admin/bootstrap-claim' : '/api/admin/login';
      const res = await apiFetch<{ token: string }>(endpoint, {
        method: 'POST',
        body: { pin: pinInput },
      });
      setToken(res.token);
      setRequiresClaim(false);
      setPinInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Error de autenticación');
    }
  }

  async function handleApproveRecharge(id: number) {
    if (!token) return;
    setStatusMsg(null);
    try {
      await apiFetch(`/api/admin/recargas/${id}/aprobar`, { method: 'POST', body: {}, token });
      setStatusMsg({ type: 'ok', text: 'Recarga aprobada y acreditada en el libro contable.' });
      await loadPanel();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Error aprobando recarga' });
    }
  }

  async function handleRejectRecharge(id: number) {
    if (!token) return;
    setStatusMsg(null);
    try {
      await apiFetch(`/api/admin/recargas/${id}/rechazar`, {
        method: 'POST',
        body: { motivo: rejectMotivos[id] || 'Comprobante no verificado' },
        token,
      });
      setStatusMsg({ type: 'ok', text: 'Recarga rechazada.' });
      await loadPanel();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Error rechazando' });
    }
  }

  async function handleAdjustBalance(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setStatusMsg(null);
    try {
      const deltaCentavos = Math.round((Number(adjSoles) || 0) * 100);
      await apiFetch('/api/admin/ajustes-saldo', {
        method: 'POST',
        body: { negocio_id: adjNegId, delta_centavos: deltaCentavos, motivo: adjMotivo },
        token,
      });
      setAdjSoles('');
      setAdjMotivo('');
      setStatusMsg({ type: 'ok', text: 'Ajuste manual registrado en el libro contable.' });
      await loadPanel();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Error en ajuste' });
    }
  }

  async function handleUpdateRule(rubro: Rubro, plat: number, ref: number) {
    if (!token) return;
    setStatusMsg(null);
    try {
      await apiFetch(`/api/admin/reglas-comision/${rubro}`, {
        method: 'PUT',
        body: { porcentaje_plataforma: plat, porcentaje_referido: ref },
        token,
      });
      setStatusMsg({ type: 'ok', text: `Regla de comisión para ${RUBRO_LABELS[rubro]} actualizada.` });
      await loadPanel();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Error actualizando regla' });
    }
  }

  async function handleLookupNewNegDoc() {
    const docTipo = newNegTipoPersona === 'NATURAL' ? 'DNI' : 'RUC';
    const clean = newNegDocNumero.replace(/\D/g, '');
    setStatusMsg(null);
    if (!clean) {
      setStatusMsg({ type: 'err', text: `Ingresa el ${docTipo} para validar con RENIEC/SUNAT.` });
      return;
    }
    setNewNegDocLoading(true);
    try {
      const res = await apiFetch<PeruDocumentLookupResult>(
        `/api/public/consulta-documento?tipo=${docTipo}&numero=${encodeURIComponent(clean)}`
      );
      setNewNegDocVerified(res);
      if (res.nombre_completo) {
        setNewNegRazonSocial(res.nombre_completo);
        if (!newNegNombre.trim()) setNewNegNombre(res.nombre_completo);
      }
      setStatusMsg({ type: 'ok', text: `${res.tipo} ${res.numero} verificado (${res.fuente}).` });
    } catch (err) {
      setNewNegDocVerified(null);
      setStatusMsg({ type: 'err', text: formatPeruLookupError(err) });
    } finally {
      setNewNegDocLoading(false);
    }
  }

  async function handleCreateBusiness(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setStatusMsg(null);
    const docTipo = newNegTipoPersona === 'NATURAL' ? 'DNI' : 'RUC';
    try {
      const res = await apiFetch<{
        negocio: { nombre: string; codigo: string };
        pin_inicial: string;
      }>('/api/admin/negocios', {
        method: 'POST',
        body: {
          rubro: newNegRubro,
          nombre: newNegNombre,
          telefono: newNegTel,
          zona: newNegZona,
          tipo_persona: newNegTipoPersona,
          documento_tipo: docTipo,
          documento_numero: newNegDocNumero.replace(/\D/g, ''),
          razon_social: newNegRazonSocial || newNegNombre,
          tipo_negocio: newNegTipoNegocio,
          modalidades_venta: newNegModalidades,
        },
        token,
      });
      setCreatedPinOnce({
        nombre: res.negocio.nombre,
        codigo: res.negocio.codigo,
        pin: res.pin_inicial,
      });
      setNewNegNombre('');
      setNewNegTel('');
      setNewNegDocNumero('');
      setNewNegRazonSocial('');
      setNewNegDocVerified(null);
      await loadPanel();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Error creando negocio' });
    }
  }

  async function handleChangeBusinessEstado(
    negocioId: number,
    negocioNombre: string,
    estadoRegla: EstadoRegla
  ) {
    if (!token || updatingEstadoBizId === negocioId) return;
    setStatusMsg(null);
    setUpdatingEstadoBizId(negocioId);
    setBizCardFeedback((prev) => {
      const next = { ...prev };
      delete next[negocioId];
      return next;
    });
    const motivo = (estadoMotivos[negocioId] || '').trim();
    const defaultMotivo =
      estadoRegla === 'ACTIVO'
        ? 'Cumplimiento verificado y habilitado'
        : estadoRegla === 'INCUMPLIMIENTO'
        ? 'Incumplimiento de tiempos o condiciones del servicio'
        : 'Reporte crítico por estafa o cobro irregular';
    try {
      const targetBiz = data?.negocios.find((b) => b.id === negocioId);
      const res = await apiFetch<{
        ok: boolean;
        activo: boolean;
        estado_regla: EstadoRegla;
        motivo_estado: string | null;
      }>(`/api/admin/negocios/${negocioId}/estado`, {
        method: 'PATCH',
        body: {
          activo: estadoRegla === 'ACTIVO',
          estado_regla: estadoRegla,
          motivo_estado: motivo || defaultMotivo,
          codigo: targetBiz?.codigo,
        },
        token,
      });

      // Invalidar cualquier polling en vuelo y reflejar al instante en UI
      panelLoadSeqRef.current += 1;
      setData((prev) =>
        prev
          ? {
              ...prev,
              negocios: prev.negocios.map((b) =>
                b.id === negocioId
                  ? {
                      ...b,
                      activo: res.activo ? 1 : 0,
                      estado_regla: res.estado_regla || estadoRegla,
                      motivo_estado:
                        res.motivo_estado !== undefined
                          ? res.motivo_estado
                          : estadoRegla === 'ACTIVO'
                          ? null
                          : motivo || defaultMotivo,
                    }
                  : b
              ),
            }
          : prev
      );
      if (estadoRegla === 'ACTIVO') {
        setEstadoMotivos((prev) => ({ ...prev, [negocioId]: '' }));
      }
      const feedbackText =
        estadoRegla === 'ACTIVO'
          ? `${negocioNombre} activado y habilitado correctamente.`
          : `${negocioNombre} actualizado a ${estadoRegla}.`;
      setStatusMsg({ type: 'ok', text: feedbackText });
      setBizCardFeedback((prev) => ({
        ...prev,
        [negocioId]: { type: 'ok', text: feedbackText },
      }));
      emitCenterNotification({
        id: `admin-rule-${negocioId}-${estadoRegla}-${Date.now()}`,
        title: `Estado Regla: ${estadoRegla}`,
        subtitle: negocioNombre,
        detail: motivo || defaultMotivo,
        tone: estadoRegla === 'ACTIVO' ? 'success' : estadoRegla === 'INCUMPLIMIENTO' ? 'warning' : 'emergency',
      });
      await loadPanel();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        setAuthError('Sesión de administrador expirada. Ingresa tu PIN nuevamente.');
        return;
      }
      const errText = err instanceof Error ? err.message : 'Error cambiando estado del negocio';
      setStatusMsg({ type: 'err', text: errText });
      setBizCardFeedback((prev) => ({
        ...prev,
        [negocioId]: { type: 'err', text: errText },
      }));
    } finally {
      setUpdatingEstadoBizId((curr) => (curr === negocioId ? null : curr));
    }
  }

  async function handleSaveDevApi(
    e: React.FormEvent,
    opts?: { clearConsultas?: boolean; clearFacturacion?: boolean }
  ) {
    e.preventDefault();
    if (!token) return;
    setDevSaving(true);
    setStatusMsg(null);
    try {
      const nextConsultas = devTokenConsultasInput.trim();
      const nextFacturacion = devTokenFacturacionInput.trim();
      const res = await apiFetch<{
        ok: boolean;
        syncedFirebase: boolean;
        proveedorConsultas: ProveedorConsultas;
        hasTokenConsultas: boolean;
        tokenConsultasPreview: string;
        hasTokenFacturacion: boolean;
        tokenFacturacionPreview: string;
        updatedAt: string | null;
      }>('/api/admin/dev-api', {
        method: 'PUT',
        body: {
          proveedorConsultas: devProveedor,
          tokenConsultasDniRuc: nextConsultas || undefined,
          tokenFacturacionApisperu: nextFacturacion || undefined,
          clearConsultas: opts?.clearConsultas,
          clearFacturacion: opts?.clearFacturacion,
        },
        token,
      });

      if (nextConsultas || nextFacturacion || opts?.clearConsultas || opts?.clearFacturacion) {
        void guardarTokenEnFirebase({
          proveedorConsultas: devProveedor,
          tokenConsultasDniRuc: opts?.clearConsultas ? '' : nextConsultas,
          tokenFacturacionApisperu: opts?.clearFacturacion ? '' : nextFacturacion,
        }).catch(() => {});
      }

      setDevStatus((prev) => ({
        hasTokenConsultas: res.hasTokenConsultas,
        tokenConsultasPreview: res.tokenConsultasPreview,
        hasTokenFacturacion: res.hasTokenFacturacion,
        tokenFacturacionPreview: res.tokenFacturacionPreview,
        firebaseDevApiUrl: prev?.firebaseDevApiUrl || '',
        updatedAt: res.updatedAt,
      }));
      setDevTokenConsultasInput('');
      setDevTokenFacturacionInput('');
      setStatusMsg({
        type: 'ok',
        text: `Tokens ApisPerú guardados y sincronizados${res.syncedFirebase ? ' con Firebase (/dev_api.json)' : ''}.`,
      });
      emitCenterNotification({
        id: `admin-dev-api-${Date.now()}`,
        badge: 'MODO DESARROLLADOR',
        title: 'Tokens ApisPerú Actualizados',
        subtitle: `Proveedor: ${devProveedor.toUpperCase()}`,
        detail: `Consultas DNI/RUC: ${res.hasTokenConsultas ? 'Activo' : 'Sin token'} · Facturación SUNAT: ${res.hasTokenFacturacion ? 'Activo' : 'Sin token'}`,
        tone: 'ai',
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudieron guardar los tokens',
      });
    } finally {
      setDevSaving(false);
    }
  }

  async function handleTestDevLookup(e: React.FormEvent) {
    e.preventDefault();
    setDevTestError(null);
    setDevTestResult(null);
    const digits = devTestDoc.replace(/\D/g, '');
    const tipo: 'DNI' | 'RUC' = digits.length === 11 ? 'RUC' : 'DNI';
    const localErr = formatPeruLookupError(tipo, digits);
    if (localErr) {
      setDevTestError(localErr);
      return;
    }
    setDevTestLoading(true);
    try {
      const res = await apiFetch<PeruDocumentLookupResult>(
        `/api/public/consulta-documento?tipo=${tipo}&numero=${encodeURIComponent(digits)}&nocache=1`
      );
      setDevTestResult(res);
    } catch (err) {
      setDevTestError(err instanceof Error ? err.message : 'Error consultando ApisPerú');
    } finally {
      setDevTestLoading(false);
    }
  }

  async function handleCreatePartner(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    try {
      await apiFetch('/api/admin/partners', {
        method: 'POST',
        body: {
          codigo: partnerCode,
          nombre: partnerName,
          porcentaje_comision: Number(partnerPct) || 10,
        },
        token,
      });
      setPartnerCode('');
      setPartnerName('');
      setStatusMsg({ type: 'ok', text: 'Promotor creado correctamente.' });
      await loadPanel();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Error creando promotor' });
    }
  }

  if (!token) {
    return (
      <div className="flex-1 w-full min-h-[calc(100dvh-3.5rem)] bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] px-4 sm:px-8 py-8 sm:py-12 pb-24 flex flex-col justify-center">
        <div className="w-full max-w-md mx-auto space-y-6">
          <div className="text-center space-y-1.5">
            <p className="text-[11px] uppercase tracking-[0.18em] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
              Tesorería Dorada & Auditoría HQ
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
              {requiresClaim ? 'Configurar PIN Maestro' : 'Administrador La Chuspa'}
            </h1>
            <p className="text-xs sm:text-sm text-[#4F5B69] dark:text-[#D5CBB8]">
              {requiresClaim
                ? 'Primer arranque en vista previa: define tu PIN maestro de administración (mínimo 4 caracteres).'
                : 'Ingresa el PIN maestro de administración para auditar el libro contable y aprobar recargas.'}
            </p>
          </div>

          {authError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-500/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 font-semibold">
              {authError}
            </div>
          )}

          <form onSubmit={handleAdminAuth} className="space-y-4">
            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#141E16] px-4 py-3.5 flex items-center gap-3">
              <KeyRound className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E] shrink-0" />
              <input
                type="password"
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder={requiresClaim ? 'Define nuevo PIN maestro' : 'PIN maestro'}
                className="flex-1 min-w-0 min-h-[42px] bg-transparent text-sm font-mono-tabular text-[#041E42] dark:text-[#F5F2E9] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[52px] rounded-2xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-[#F6C700] dark:text-[#0E150F] text-sm font-bold shadow-sm chuspa-tactile-btn"
            >
              {requiresClaim ? 'Guardar PIN Maestro e Ingresar' : 'Ingresar a Administración'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-[calc(100dvh-3.5rem)] bg-[#FAF7F0] dark:bg-[#0E150F] px-3 sm:px-6 py-4 sm:py-6 space-y-6 pb-24 md:pb-12">
      {/* Cabecera Admin · Luxury Andino */}
      <section className="glass-card-elevated rounded-3xl border-[#C8AE5E]/40 bg-gradient-to-br from-[#FAF7F0]/90 via-white/85 to-[#F5F2EA]/80 dark:from-[#18241A]/90 dark:via-[#141E16]/85 dark:to-[#0E150F]/95 p-6 space-y-5 chuspa-google-border">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
              Panel Dorado Imperial · Control Central La Chuspa HQ
            </p>
            <h1 className="font-display text-3xl font-semibold mt-0.5 text-[#041E42] dark:text-[#F5F2E9]">
              Tesorería, Comisiones & Auditoría
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadPanel}
              className="game3d-tile min-h-[44px] px-3.5 rounded-xl border-2 border-[#C8AE5E]/60 bg-[#F6C700]/22 dark:bg-[#C8AE5E]/22 text-xs font-bold flex items-center gap-1.5 text-[#8C7330] dark:text-[#C8AE5E] whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Actualizar</span>
            </button>
            <button
              type="button"
              onClick={() => setToken(null)}
              className="glass-badge glass-badge-danger min-h-[44px] px-3.5 rounded-xl whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        </div>

        {data && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#C8AE5E]/25">
            <div className="glass-card-interactive p-4 rounded-2xl border-[#C8AE5E]/30">
              <p className="text-xs font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">
                Cuadre del Libro Contable
              </p>
              <div className="mt-2">
                <span
                  className={`glass-badge ${
                    data.auditoria.cuadra ? 'glass-badge-success' : 'glass-badge-danger'
                  } text-xs px-3 py-1`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {data.auditoria.cuadra ? 'Cuadre Verificado (100%)' : 'Descuadre Detectado'}
                  </span>
                </span>
              </div>
            </div>
            <div className="glass-card-interactive p-4 rounded-2xl border-[#C8AE5E]/30">
              <p className="text-xs font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">
                Ingreso Neto Plataforma
              </p>
              <p className="font-mono-tabular text-2xl font-bold mt-1 text-[#8C7330] dark:text-[#C8AE5E]">
                {formatSoles(data.auditoria.ingresos_plataforma_centavos)}
              </p>
            </div>
            <div className="glass-card-interactive p-4 rounded-2xl border-[#C8AE5E]/30">
              <p className="text-xs font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">
                Recargas Pendientes
              </p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="font-mono-tabular text-2xl font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                  {data.recargas.filter((r) => r.estado === 'PENDIENTE').length}
                </p>
                {data.recargas.filter((r) => r.estado === 'PENDIENTE').length > 0 && (
                  <span className="glass-badge glass-badge-pending">Por revisar</span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'RECARGAS', label: 'Recargas' },
              { id: 'LIBRO', label: 'Libro Contable y Ajustes' },
              { id: 'COMISIONES', label: 'Reglas de Comisión' },
              { id: 'NEGOCIOS', label: 'Negocios y Unidades' },
              { id: 'ALERTAS', label: 'Emergencias SOS y Partners' },
              { id: 'PAC_TAPP', label: 'PAC TAPP / GMoney' },
              { id: 'MODO_DEV', label: 'Modo Desarrollador (Tokens)' },
            ] as Array<{ id: AdminTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-all inline-flex items-center gap-1.5 ${
                tab === t.id
                  ? 'bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-[#0E150F] border-[#041E42] dark:border-[#C8AE5E] shadow-md chuspa-google-btn'
                  : 'bg-[#FAF7F0] dark:bg-[#18241A] border-[#E2D9C6] dark:border-[#C8AE5E]/25 text-[#041E42] dark:text-[#F5F2E9] hover:border-[#041E42] dark:hover:border-[#C8AE5E]'
              }`}
            >
              {t.id === 'MODO_DEV' && <Code2 className="w-3.5 h-3.5" />}
              {t.id === 'PAC_TAPP' && <Zap className="w-3.5 h-3.5" />}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      {statusMsg && (
        <div
          className={`glass-badge w-full justify-start rounded-2xl px-4 py-3 text-xs sm:text-sm ${
            statusMsg.type === 'ok' ? 'glass-badge-success' : 'glass-badge-danger'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {data && tab === 'RECARGAS' && (
        <div className="space-y-4">
          {data.recargas.length === 0 ? (
            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-10 text-center text-sm text-[#4F5B69] dark:text-[#D5CBB8]">
              No hay solicitudes de recarga registradas.
            </div>
          ) : (
            data.recargas.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="font-mono-tabular text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                    {r.codigo_operacion} · {r.metodo} · {r.estado}
                  </p>
                  <p className="font-display text-2xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                    {r.negocio_nombre} ({r.negocio_codigo})
                  </p>
                  <p className="font-mono-tabular text-lg font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                    {formatSoles(r.monto_centavos)}
                  </p>
                </div>
                {r.estado === 'PENDIENTE' ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      value={rejectMotivos[r.id] || ''}
                      onChange={(e) =>
                        setRejectMotivos((prev) => ({ ...prev, [r.id]: e.target.value }))
                      }
                      placeholder="Motivo si rechazas"
                      className="min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleRejectRecharge(r.id)}
                      className="min-h-[44px] px-4 rounded-xl border border-rose-500/40 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Rechazar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApproveRecharge(r.id)}
                      className="min-h-[44px] px-5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Aprobar</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
                    {r.motivo_rechazo ? `Motivo: ${r.motivo_rechazo}` : 'Procesada'}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {data && tab === 'LIBRO' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAdjustBalance}
            className="lg:col-span-4 rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-2xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">Ajuste Manual de Saldo</h2>
            <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
              Exige motivo obligatorio. Un débito superior al saldo libre será rechazado.
            </p>
            <select
              value={adjNegId}
              onChange={(e) => setAdjNegId(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs"
            >
              {data.negocios.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.codigo} · {n.nombre} (Libre: {formatSoles(n.saldo_libre)})
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.5"
              required
              value={adjSoles}
              onChange={(e) => setAdjSoles(e.target.value)}
              placeholder="Monto S/ (+ crédito o - débito)"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] font-mono-tabular text-sm"
            />
            <input
              type="text"
              required
              value={adjMotivo}
              onChange={(e) => setAdjMotivo(e.target.value)}
              placeholder="Motivo obligatorio del ajuste"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-sm"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-xs font-semibold"
            >
              Registrar Ajuste en Libro
            </button>
          </form>

          <div className="lg:col-span-8 space-y-6">
            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-6 overflow-x-auto">
              <h2 className="font-display text-2xl font-semibold mb-3 text-[#041E42] dark:text-[#F5F2E9]">
                Reconciliación Caché vs Libro Contable
              </h2>
              <table className="w-full text-left text-xs text-[#041E42] dark:text-[#F5F2E9]">
                <thead className="border-b border-[#E2D9C6] dark:border-[#C8AE5E]/20 text-[#4F5B69] dark:text-[#D5CBB8]">
                  <tr>
                    <th className="py-2 pr-3">Negocio</th>
                    <th className="py-2 pr-3 text-right">Saldo Caché</th>
                    <th className="py-2 pr-3 text-right">Suma Libro</th>
                    <th className="py-2 pr-3 text-right">Retenido</th>
                    <th className="py-2 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2D9C6]/60 dark:divide-[#C8AE5E]/15">
                  {data.auditoria.verificacion_negocios.map((v) => (
                    <tr key={v.negocio_id}>
                      <td className="py-2 pr-3">{v.nombre}</td>
                      <td className="py-2 pr-3 font-mono-tabular text-right">
                        {formatSoles(v.saldo_cache)}
                      </td>
                      <td className="py-2 pr-3 font-mono-tabular text-right">
                        {formatSoles(v.saldo_libro)}
                      </td>
                      <td className="py-2 pr-3 font-mono-tabular text-right">
                        {formatSoles(v.retenido_cache)}
                      </td>
                      <td
                        className={`py-2 text-right font-semibold ${
                          v.cuadra ? 'text-[#16A34A] dark:text-[#4ADE80]' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {v.cuadra ? 'Cuadra' : 'Error'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-6 overflow-x-auto">
              <h2 className="font-display text-2xl font-semibold mb-3 text-[#041E42] dark:text-[#F5F2E9]">
                Libro Inmutable (Últimos Movimientos)
              </h2>
              <table className="w-full text-left text-xs text-[#041E42] dark:text-[#F5F2E9]">
                <thead className="border-b border-[#E2D9C6] dark:border-[#C8AE5E]/20 text-[#4F5B69] dark:text-[#D5CBB8]">
                  <tr>
                    <th className="py-2 pr-3">Cuenta</th>
                    <th className="py-2 pr-3">Tipo</th>
                    <th className="py-2 pr-3">Referencia</th>
                    <th className="py-2 pr-3 text-right">Monto Δ</th>
                    <th className="py-2 text-right">Saldo Post.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2D9C6]/60 dark:divide-[#C8AE5E]/15">
                  {data.auditoria.movimientos.slice(0, 25).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2 pr-3">
                        {m.cuenta_tipo === 'PLATAFORMA' ? 'La Chuspa HQ' : m.negocio_nombre}
                      </td>
                      <td className="py-2 pr-3">{m.tipo}</td>
                      <td className="py-2 pr-3 font-mono-tabular">{m.referencia}</td>
                      <td className="py-2 pr-3 font-mono-tabular text-right">
                        {m.monto_centavos >= 0 ? '+' : ''}
                        {formatSoles(m.monto_centavos)}
                      </td>
                      <td className="py-2 font-mono-tabular text-right">
                        {formatSoles(m.saldo_posterior_centavos)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {data && tab === 'COMISIONES' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.reglas_comision.map((r) => (
            <CommissionRuleCard key={r.rubro} rule={r} onSave={handleUpdateRule} />
          ))}
        </div>
      )}

      {data && tab === 'NEGOCIOS' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateBusiness}
              className="lg:col-span-4 rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-6 space-y-3 h-fit"
            >
              <h2 className="font-display text-2xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">Registrar Negocio</h2>
              <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
                Incluye RUC/DNI SUNAT-RENIEC, categoría y modalidades de venta.
              </p>
              <select
                value={newNegRubro}
                onChange={(e) => setNewNegRubro(e.target.value as Rubro)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs"
              >
                {(Object.keys(RUBRO_LABELS) as Rubro[]).map((r) => (
                  <option key={r} value={r}>
                    {RUBRO_LABELS[r]}
                  </option>
                ))}
              </select>

              <select
                value={newNegTipoNegocio}
                onChange={(e) => setNewNegTipoNegocio(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs"
              >
                {BUSINESS_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <div className="rounded-xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <select
                    value={newNegTipoPersona}
                    onChange={(e) => {
                      setNewNegTipoPersona(e.target.value as 'NATURAL' | 'JURIDICA');
                      setNewNegDocVerified(null);
                    }}
                    className="min-h-[34px] px-2 rounded-lg border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#141E16] text-[#041E42] dark:text-[#F5F2E9] text-[11px] font-semibold"
                  >
                    <option value="JURIDICA">Persona Jurídica (RUC)</option>
                    <option value="NATURAL">Persona Natural (DNI)</option>
                  </select>
                  {newNegDocVerified?.validado && (
                    <BadgeCheck className="w-4 h-4 text-emerald-500" />
                  )}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={newNegTipoPersona === 'NATURAL' ? 8 : 11}
                    value={newNegDocNumero}
                    onChange={(e) => {
                      setNewNegDocNumero(e.target.value.replace(/\D/g, ''));
                      setNewNegDocVerified(null);
                    }}
                    placeholder={newNegTipoPersona === 'NATURAL' ? 'DNI 8 dígitos' : 'RUC 11 dígitos'}
                    className="flex-1 min-h-[38px] px-2.5 rounded-lg border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#141E16] text-[#041E42] dark:text-[#F5F2E9] text-xs font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={handleLookupNewNegDoc}
                    disabled={newNegDocLoading}
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-[11px] font-bold"
                  >
                    {newNegDocLoading ? '...' : 'Validar'}
                  </button>
                </div>
                {newNegRazonSocial && (
                  <p className="text-[11px] text-[#16A34A] dark:text-[#4ADE80] truncate">
                    {newNegRazonSocial}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-1">
                {SALE_MODALITIES.map((mod) => {
                  const active = newNegModalidades.includes(mod);
                  return (
                    <button
                      key={mod}
                      type="button"
                      onClick={() =>
                        setNewNegModalidades((prev) =>
                          prev.includes(mod)
                            ? prev.length > 1
                              ? prev.filter((x) => x !== mod)
                              : prev
                            : [...prev, mod]
                        )
                      }
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold border ${
                        active
                          ? 'bg-[#16A34A] text-white border-[#16A34A]'
                          : 'border-[#D5CBB8] dark:border-[#C8AE5E]/30 text-[#4F5B69] dark:text-[#D5CBB8]'
                      }`}
                    >
                      {mod}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                required
                value={newNegNombre}
                onChange={(e) => setNewNegNombre(e.target.value)}
                placeholder="Nombre comercial"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-sm"
              />
              <input
                type="tel"
                required
                value={newNegTel}
                onChange={(e) => setNewNegTel(e.target.value)}
                placeholder="Teléfono WhatsApp"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-sm"
              />
              <input
                type="text"
                value={newNegZona}
                onChange={(e) => setNewNegZona(e.target.value)}
                placeholder="Zona / Dirección"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-sm"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Crear Negocio</span>
              </button>

              {createdPinOnce && (
                <div className="rounded-xl border border-[#C8AE5E] bg-[#F6C700]/15 dark:bg-[#C8AE5E]/15 p-4 space-y-1">
                  <p className="text-xs font-semibold text-[#8C7330] dark:text-[#C8AE5E]">
                    PIN inicial (se muestra una única vez)
                  </p>
                  <p className="text-xs text-[#041E42] dark:text-[#F5F2E9]">
                    {createdPinOnce.nombre} ({createdPinOnce.codigo})
                  </p>
                  <p className="font-mono-tabular text-2xl font-bold tracking-[0.25em] text-[#041E42] dark:text-[#F5F2E9]">
                    {createdPinOnce.pin}
                  </p>
                </div>
              )}
            </form>

            <div className="lg:col-span-8 space-y-4">
              <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-2xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                    Negocios Registrados y Reglas de Cumplimiento
                  </h2>
                  <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-[#16A34A] dark:text-[#4ADE80] border border-emerald-500/35">
                      ● ACTIVO
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-[#8C7330] dark:text-[#F6C700] border border-amber-500/35">
                      ● INCUMPLIMIENTO
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/35">
                      ● ESTAFA
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  {data.negocios.map((n) => {
                    const rule: EstadoRegla =
                      n.estado_regla || (n.activo === 1 ? 'ACTIVO' : 'INCUMPLIMIENTO');
                    const cardTone =
                      rule === 'ACTIVO'
                        ? 'border-emerald-500/45 bg-emerald-500/5'
                        : rule === 'ESTAFA'
                        ? 'border-rose-500/60 bg-rose-500/10'
                        : 'border-[#C8AE5E]/55 bg-[#F6C700]/10 dark:bg-[#C8AE5E]/10';
                    const badgeTone =
                      rule === 'ACTIVO'
                        ? 'bg-[#16A34A] text-white'
                        : rule === 'ESTAFA'
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#F6C700] text-[#041E42]';
                    const mods = Array.isArray(n.modalidades_venta) ? n.modalidades_venta : [];

                    return (
                      <div
                        key={n.id}
                        className={`rounded-2xl border-2 p-4 space-y-3 transition-colors ${cardTone}`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${badgeTone}`}
                              >
                                {rule === 'ACTIVO'
                                  ? 'ACTIVO · HABILITADO'
                                  : rule === 'ESTAFA'
                                  ? 'DESACTIVADO · ESTAFA'
                                  : 'DESACTIVADO · INCUMPLIMIENTO'}
                              </span>
                              <span className="font-mono-tabular text-[11px] text-[#4F5B69] dark:text-[#D5CBB8]">
                                {n.codigo} · {RUBRO_LABELS[n.rubro]}
                              </span>
                            </div>
                            <h3 className="text-base font-bold text-[#041E42] dark:text-[#F5F2E9]">
                              {n.nombre}
                            </h3>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#4F5B69] dark:text-[#D5CBB8]">
                              {n.documento_numero && (
                                <span className="font-mono-tabular">
                                  {n.documento_tipo || 'RUC'}: {n.documento_numero}
                                </span>
                              )}
                              {n.tipo_negocio && <span>· {n.tipo_negocio}</span>}
                              {mods.length > 0 && <span>· Venta: {mods.join(', ')}</span>}
                            </div>
                            {n.motivo_estado && (
                              <p className="text-xs font-medium text-[#041E42] dark:text-[#F5F2E9]">
                                Regla aplicada: {n.motivo_estado}
                              </p>
                            )}
                          </div>

                          <div className="text-left sm:text-right shrink-0">
                            <p className="text-[10px] uppercase text-[#4F5B69] dark:text-[#D5CBB8]">
                              Saldo Total
                            </p>
                            <p className="font-mono-tabular text-lg font-bold text-[#041E42] dark:text-[#F5F2E9]">
                              {formatSoles(n.saldo)}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-[#E2D9C6] dark:border-[#C8AE5E]/20">
                          <input
                            type="text"
                            value={estadoMotivos[n.id] || ''}
                            onChange={(e) =>
                              setEstadoMotivos((prev) => ({ ...prev, [n.id]: e.target.value }))
                            }
                            placeholder="Motivo de activación o suspensión (ej. Demora o estafa)"
                            className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {n.bloqueado && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/negocios/${n.id}/unlock`, {
                                    method: 'POST',
                                    body: {},
                                    token: token!,
                                  });
                                  await loadPanel();
                                }}
                                className="min-h-[38px] px-2.5 rounded-xl border border-[#C8AE5E] text-[#8C7330] dark:text-[#C8AE5E] text-xs font-bold inline-flex items-center gap-1"
                              >
                                <LockOpen className="w-3.5 h-3.5" />
                                <span>Desbloquear PIN</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={updatingEstadoBizId === n.id}
                              onClick={() => handleChangeBusinessEstado(n.id, n.nombre, 'ACTIVO')}
                              className={`min-h-[38px] px-3 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold cursor-pointer active:scale-95 transition-all disabled:opacity-60 ${
                                rule === 'ACTIVO' ? 'ring-2 ring-emerald-400/50' : ''
                              }`}
                            >
                              {updatingEstadoBizId === n.id ? 'Activando...' : 'Activar'}
                            </button>
                            <button
                              type="button"
                              disabled={updatingEstadoBizId === n.id}
                              onClick={() =>
                                handleChangeBusinessEstado(n.id, n.nombre, 'INCUMPLIMIENTO')
                              }
                              className="min-h-[38px] px-3 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-xs font-bold cursor-pointer active:scale-95 transition-all disabled:opacity-60"
                            >
                              {updatingEstadoBizId === n.id ? '...' : 'Incumplimiento'}
                            </button>
                            <button
                              type="button"
                              disabled={updatingEstadoBizId === n.id}
                              onClick={() => handleChangeBusinessEstado(n.id, n.nombre, 'ESTAFA')}
                              className="min-h-[38px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer active:scale-95 transition-all disabled:opacity-60"
                            >
                              {updatingEstadoBizId === n.id ? '...' : 'Estafa'}
                            </button>
                          </div>
                        </div>
                        {bizCardFeedback[n.id] && (
                          <div
                            className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                              bizCardFeedback[n.id].type === 'ok'
                                ? 'bg-emerald-500/15 text-[#15803D] dark:text-[#4ADE80] border border-emerald-500/35'
                                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35'
                            }`}
                          >
                            {bizCardFeedback[n.id].text}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-6 space-y-3">
                <h2 className="font-display text-2xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                  Certificación de Unidades de Transporte
                </h2>
                {data.unidades.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-4 py-2 border-b border-[#E2D9C6]/60 dark:border-[#C8AE5E]/15 last:border-0 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                        {u.modelo} ({u.placa}) · {u.conductor_nombre}
                      </p>
                      <p className="text-[#4F5B69] dark:text-[#D5CBB8]">{u.negocio_nombre}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/unidades/${u.id}/certificar`, {
                          method: 'POST',
                          body: { certificada: u.certificada !== 1 },
                          token: token!,
                        });
                        loadPanel();
                      }}
                      className={`min-h-[40px] px-3.5 rounded-xl border font-semibold ${
                        u.certificada === 1
                          ? 'border-[#16A34A]/45 text-[#16A34A] dark:text-[#4ADE80]'
                          : 'border-[#D5CBB8] dark:border-[#C8AE5E]/30 text-[#041E42] dark:text-[#F5F2E9]'
                      }`}
                    >
                      {u.certificada === 1 ? 'Certificada' : 'Certificar Unidad'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {data && tab === 'ALERTAS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-6 space-y-4">
            <h2 className="font-display text-2xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">Monitor de Emergencias SOS</h2>
            {data.emergencias.length === 0 ? (
              <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">Sin alertas SOS activas.</p>
            ) : (
              data.emergencias.map((em) => (
                <div
                  key={em.id}
                  className="rounded-xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 p-4 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="font-mono-tabular text-xs text-rose-600 dark:text-rose-400 font-semibold">
                      {em.codigo} · {em.estado}
                    </p>
                    <p className="text-sm font-medium text-[#041E42] dark:text-[#F5F2E9]">
                      {em.cliente_nombre} ({em.cliente_telefono})
                    </p>
                    <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
                      {em.ubicacion_texto} — {em.mensaje}
                    </p>
                  </div>
                  {em.estado === 'ACTIVA' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/emergencias/${em.id}/atender`, {
                          method: 'POST',
                          body: { atendida_por: 'Central La Chuspa' },
                          token: token!,
                        });
                        loadPanel();
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold shrink-0"
                    >
                      Marcar Atendida
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleCreatePartner}
              className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-6 space-y-3"
            >
              <h2 className="font-display text-2xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">Promotores & Partners</h2>
              <input
                type="text"
                required
                value={partnerCode}
                onChange={(e) => setPartnerCode(e.target.value)}
                placeholder="Código (ej. HOTELVIP)"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] font-mono-tabular text-sm uppercase"
              />
              <input
                type="text"
                required
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
                placeholder="Nombre del promotor"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-sm"
              />
              <input
                type="number"
                min="1"
                max="25"
                required
                value={partnerPct}
                onChange={(e) => setPartnerPct(e.target.value)}
                placeholder="% de comisión sobre plataforma"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] font-mono-tabular text-sm"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-xs font-semibold"
              >
                Registrar Promotor
              </button>
            </form>

            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-6 space-y-2.5">
              {data.partners.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-[#E2D9C6]/60 dark:border-[#C8AE5E]/15 last:border-0 text-[#041E42] dark:text-[#F5F2E9]"
                >
                  <div>
                    <p className="font-mono-tabular font-semibold">{p.codigo}</p>
                    <p className="text-[#4F5B69] dark:text-[#D5CBB8]">{p.nombre}</p>
                  </div>
                  <div className="text-right font-mono-tabular">
                    <p>{p.porcentaje_comision}% · {p.pedidos_atribuidos} ped.</p>
                    <p>{formatSoles(p.comision_acumulada_centavos)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {tab === 'MODO_DEV' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveDevApi}
            className="lg:col-span-7 rounded-3xl border border-[#C8AE5E]/40 bg-white dark:bg-[#141E16] p-6 space-y-5 shadow-xl chuspa-google-border"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] font-bold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5">
                  <Terminal className="w-4 h-4" />
                  Modo Desarrollador · Integración ApisPerú & Firebase
                </p>
                <h2 className="font-display text-2xl font-semibold mt-1 text-[#041E42] dark:text-[#F5F2E9]">
                  Tokens RENIEC / SUNAT & Facturación Electrónica
                </h2>
                <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8] mt-1">
                  Sincroniza tus tokens en el backend y en Firebase RTDB (/dev_api.json) para que todas las pantallas consulten DNI, RUC y emitan comprobantes SUNAT en tiempo real.
                </p>
              </div>
              {devStatus?.updatedAt && (
                <span className="text-[10px] font-mono-tabular px-2.5 py-1 rounded-full border border-[#C8AE5E]/35 bg-[#F6C700]/15 dark:bg-[#C8AE5E]/15 text-[#8C7330] dark:text-[#C8AE5E]">
                  Actualizado: {new Date(devStatus.updatedAt).toLocaleTimeString()}
                </span>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">
                Proveedor de Consultas DNI / RUC
              </label>
              <select
                value={devProveedor}
                onChange={(e) => setDevProveedor(e.target.value as ProveedorConsultas)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/35 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-sm font-medium"
              >
                <option value="auto">Automático (ApisPerú principal + respaldo Apis.net.pe)</option>
                <option value="apisperu">Solo ApisPerú (dniruc.apisperu.com)</option>
                <option value="apisnetpe">Solo Apis.net.pe (api.apis.net.pe/v2)</option>
              </select>
            </div>

            {/* Token 1: Consultas DNI / RUC */}
            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  1. Token Consultas DNI (RENIEC) y RUC (SUNAT) · ApisPerú
                </label>
                <span
                  className={`text-[10px] font-mono-tabular px-2 py-0.5 rounded-full font-bold ${
                    devStatus?.hasTokenConsultas
                      ? 'bg-emerald-500/15 text-[#16A34A] dark:text-[#4ADE80] border border-emerald-500/30'
                      : 'bg-amber-500/15 text-[#8C7330] dark:text-[#F6C700] border border-amber-500/30'
                  }`}
                >
                  {devStatus?.hasTokenConsultas
                    ? `Activo (${devStatus.tokenConsultasPreview})`
                    : 'Sin configurar'}
                </span>
              </div>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type={devShowConsultas ? 'text' : 'password'}
                    value={devTokenConsultasInput}
                    onChange={(e) => setDevTokenConsultasInput(e.target.value)}
                    placeholder="Pega tu nuevo token JWT de ApisPerú DNI/RUC (eyJ0eX...)"
                    className="w-full min-h-[44px] pl-3.5 pr-10 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] font-mono-tabular text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setDevShowConsultas((v) => !v)}
                    aria-label="Mostrar u ocultar token DNI/RUC"
                    className="absolute right-2 top-2.5 text-[#4F5B69] dark:text-[#D5CBB8] hover:text-[#8C7330] dark:hover:text-[#C8AE5E] p-1"
                  >
                    {devShowConsultas ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {devStatus?.hasTokenConsultas && (
                  <button
                    type="button"
                    disabled={devSaving}
                    onClick={(e) => void handleSaveDevApi(e, { clearConsultas: true })}
                    title="Limpiar token de consultas"
                    className="min-h-[44px] px-3 rounded-xl border border-rose-500/35 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Token 2: Facturación Electrónica ApisPerú */}
            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  2. Token Facturación Electrónica ApisPerú (Boletas y Facturas SUNAT)
                </label>
                <span
                  className={`text-[10px] font-mono-tabular px-2 py-0.5 rounded-full font-bold ${
                    devStatus?.hasTokenFacturacion
                      ? 'bg-emerald-500/15 text-[#16A34A] dark:text-[#4ADE80] border border-emerald-500/30'
                      : 'bg-amber-500/15 text-[#8C7330] dark:text-[#F6C700] border border-amber-500/30'
                  }`}
                >
                  {devStatus?.hasTokenFacturacion
                    ? `Activo (${devStatus.tokenFacturacionPreview})`
                    : 'Sin configurar'}
                </span>
              </div>
              <p className="text-[11px] text-[#4F5B69] dark:text-[#D5CBB8]">
                Se aplica únicamente a minimarkets, boticas/farmacias, restaurantes, hoteles y tours. Los taxistas nunca emiten comprobantes electrónicos.
              </p>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type={devShowFacturacion ? 'text' : 'password'}
                    value={devTokenFacturacionInput}
                    onChange={(e) => setDevTokenFacturacionInput(e.target.value)}
                    placeholder="Pega tu token Bearer de Facturación Electrónica ApisPerú"
                    className="w-full min-h-[44px] pl-3.5 pr-10 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] font-mono-tabular text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setDevShowFacturacion((v) => !v)}
                    aria-label="Mostrar u ocultar token de facturación"
                    className="absolute right-2 top-2.5 text-[#4F5B69] dark:text-[#D5CBB8] hover:text-[#8C7330] dark:hover:text-[#C8AE5E] p-1"
                  >
                    {devShowFacturacion ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {devStatus?.hasTokenFacturacion && (
                  <button
                    type="button"
                    disabled={devSaving}
                    onClick={(e) => void handleSaveDevApi(e, { clearFacturacion: true })}
                    title="Limpiar token de facturación"
                    className="min-h-[44px] px-3 rounded-xl border border-rose-500/35 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={devSaving}
              className="w-full min-h-[48px] rounded-2xl bg-[#F6C700] hover:bg-[#E4B800] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-[#041E42] dark:text-[#0E150F] text-sm font-bold shadow-lg chuspa-google-btn disabled:opacity-60"
            >
              {devSaving ? 'Sincronizando tokens...' : 'Guardar Tokens en Firebase (/dev_api) y Servidor'}
            </button>
          </form>

          {/* Probador en vivo RENIEC / SUNAT */}
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleTestDevLookup}
              className="rounded-3xl border border-[#C8AE5E]/35 bg-white dark:bg-[#141E16] p-6 space-y-4 shadow-xl"
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                  Verificación en Vivo
                </p>
                <h3 className="font-display text-xl font-semibold mt-0.5 text-[#041E42] dark:text-[#F5F2E9]">
                  Probar Token DNI (RENIEC) o RUC (SUNAT)
                </h3>
                <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8] mt-1">
                  Ejecuta una consulta sin caché usando el proveedor y token configurados arriba.
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={11}
                  required
                  value={devTestDoc}
                  onChange={(e) => setDevTestDoc(e.target.value.replace(/\D/g, ''))}
                  placeholder="DNI (8 dígitos) o RUC (11 dígitos)"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/35 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] font-mono-tabular text-sm"
                />
                <button
                  type="submit"
                  disabled={devTestLoading}
                  className="min-h-[44px] px-4 rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-xs font-bold whitespace-nowrap chuspa-google-btn"
                >
                  {devTestLoading ? 'Consultando...' : 'Probar'}
                </button>
              </div>

              {devTestError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                  {devTestError}
                </div>
              )}

              {devTestResult && (
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-1.5 text-xs">
                  <p className="font-bold text-[#16A34A] dark:text-[#4ADE80] flex items-center gap-1.5">
                    <BadgeCheck className="w-4 h-4" />
                    {devTestResult.tipo} {devTestResult.numero} · Fuente: {devTestResult.fuente || devTestResult.source}
                  </p>
                  <p className="text-sm font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                    {devTestResult.nombre_completo}
                  </p>
                  {devTestResult.direccion && (
                    <p className="text-[#4F5B69] dark:text-[#D5CBB8]">{devTestResult.direccion}</p>
                  )}
                  {(devTestResult.estado || devTestResult.condicion) && (
                    <p className="font-mono-tabular text-[11px] text-[#4F5B69] dark:text-[#D5CBB8]">
                      Estado: {devTestResult.estado || '—'} · Condición: {devTestResult.condicion || '—'}
                    </p>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {tab === 'PAC_TAPP' && (() => {
        const allianceEmailBody = `Asunto: Solicitud de Alianza Comercial y Acceso API PAC-as-a-Service / BaaS (TAPP BCRP) - Plataforma La Chuspa (Cusco)

Estimado equipo de Alianzas y Producto GMoney,

Represento a "La Chuspa", plataforma multinegocios y super-app turística/comercial en Cusco (taxis, boticas, restaurantes, hoteles, tours y oficios).

Deseamos integrarnos como plataforma agregadora vía su infraestructura PAC-as-a-Service (gmoney.com.pe/tapp) y BaaS (gmoney.com.pe/baas) para habilitar en producción:
1. Subcuentas / Alias TAPP dinámicos para comercios locales afiliados.
2. Endpoint Request-to-Pay TAPP (BCRP, hasta S/ 5,000 sin comisiones).
3. Webhooks firmados en tiempo real para liquidación instantánea.
4. Conciliación y dispersión automática hacia comercios.

Quedamos atentos para iniciar pruebas en Sandbox y revisión de compliance.

Atentamente,
Equipo La Chuspa · Cusco, Perú`;

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={(e) => void handleSavePacConfig(e)}
              className="lg:col-span-7 rounded-3xl border border-[#C8AE5E]/35 bg-white dark:bg-[#141E16] p-6 space-y-5 shadow-xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wider font-bold text-[#1D56F0] dark:text-[#60A5FA]">
                    Infraestructura TAPP (BCP / BCRP)
                  </p>
                  <h2 className="font-display text-2xl font-semibold mt-0.5 text-[#041E42] dark:text-[#F5F2E9]">
                    Configuración PAC-as-a-Service & BaaS
                  </h2>
                  <p className="text-xs text-[#4F5B69] dark:text-[#D5CBB8] mt-1">
                    Las credenciales PAC y secretos de webhook se almacenan únicamente en el servidor para evitar exposición pública.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#1D56F0]/12 text-[#1D56F0] dark:bg-[#C8AE5E]/15 dark:text-[#C8AE5E] shrink-0">
                  {pacBaasActivo ? 'BaaS Activo' : 'Sandbox Local'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#D5CBB8] mb-1">
                    Proveedor PAC Certificado
                  </label>
                  <select
                    value={pacProveedor}
                    onChange={(e) => setPacProveedor(e.target.value as TappProveedorAcceso)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs"
                  >
                    <option value="gmoney">GMoney PAC-as-a-Service & BaaS</option>
                    <option value="niubiz_tapp">Niubiz TAPP</option>
                    <option value="kasnet">KasNet / Red de Agentes</option>
                    <option value="otro">Otro PAC BCRP</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#D5CBB8] mb-1">
                    Alias TAPP Matriz de La Chuspa
                  </label>
                  <input
                    type="text"
                    value={pacAlias}
                    onChange={(e) => setPacAlias(e.target.value)}
                    placeholder="lachuspa.cusco@bcp"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#D5CBB8] mb-1">
                  URL Base API PAC (Debe ser HTTPS público válido)
                </label>
                <div className="relative flex items-center">
                  <Globe2 className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E] absolute left-3" />
                  <input
                    type="url"
                    value={pacBaseUrl}
                    onChange={(e) => setPacBaseUrl(e.target.value)}
                    placeholder="https://sandbox.pac.gmoney.com.pe/v1"
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">
                      PAC API Key (Solo Servidor)
                    </label>
                    {pacStatus?.has_api_key && (
                      <button
                        type="button"
                        onClick={(e) => void handleSavePacConfig(e, { clearApiKey: true })}
                        className="text-[10px] font-bold text-rose-600 dark:text-rose-400 hover:underline"
                      >
                        Limpiar
                      </button>
                    )}
                  </div>
                  <div className="relative flex items-center">
                    <input
                      type={pacShowApiKey ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={pacApiKeyInput}
                      onChange={(e) => setPacApiKeyInput(e.target.value)}
                      placeholder={pacStatus?.api_key_masked || 'gm_live_... (se oculta)'}
                      className="w-full min-h-[44px] pl-3 pr-9 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs font-mono-tabular"
                    />
                    <button
                      type="button"
                      onClick={() => setPacShowApiKey((v) => !v)}
                      aria-label="Mostrar u ocultar PAC API Key"
                      className="absolute right-2.5 text-[#4F5B69] dark:text-[#D5CBB8] hover:text-[#8C7330] dark:hover:text-[#C8AE5E]"
                    >
                      {pacShowApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#4F5B69] dark:text-[#D5CBB8]">
                      Webhook Secret (HMAC / Header)
                    </label>
                    {pacStatus?.has_webhook_secret && (
                      <button
                        type="button"
                        onClick={(e) => void handleSavePacConfig(e, { clearWebhookSecret: true })}
                        className="text-[10px] font-bold text-rose-600 dark:text-rose-400 hover:underline"
                      >
                        Limpiar
                      </button>
                    )}
                  </div>
                  <div className="relative flex items-center">
                    <input
                      type={pacShowWebhookSecret ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={pacWebhookSecretInput}
                      onChange={(e) => setPacWebhookSecretInput(e.target.value)}
                      placeholder={pacStatus?.webhook_secret_masked || 'whsec_... (se oculta)'}
                      className="w-full min-h-[44px] pl-3 pr-9 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs font-mono-tabular"
                    />
                    <button
                      type="button"
                      onClick={() => setPacShowWebhookSecret((v) => !v)}
                      aria-label="Mostrar u ocultar Webhook Secret"
                      className="absolute right-2.5 text-[#4F5B69] dark:text-[#D5CBB8] hover:text-[#8C7330] dark:hover:text-[#C8AE5E]"
                    >
                      {pacShowWebhookSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer rounded-2xl border border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] p-3.5 text-xs text-[#041E42] dark:text-[#F5F2E9]">
                <input
                  type="checkbox"
                  checked={pacBaasActivo}
                  onChange={(e) => setPacBaasActivo(e.target.checked)}
                  className="mt-0.5 accent-[#1D56F0] w-4 h-4 rounded shrink-0"
                />
                <span>
                  <strong>Modo Producción BaaS / PAC Activo</strong> — Habilita envío directo Request-to-Pay al endpoint HTTPS configurado cuando exista API Key del comercio o de plataforma.
                </span>
              </label>

              <button
                type="submit"
                disabled={pacSaving}
                className="w-full min-h-[48px] rounded-2xl bg-[#F6C700] hover:bg-[#E4B800] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-[#041E42] dark:text-[#0E150F] text-sm font-bold shadow-lg chuspa-google-btn disabled:opacity-60"
              >
                {pacSaving ? 'Guardando configuración PAC...' : 'Guardar Configuración PAC TAPP'}
              </button>
            </form>

            <div className="lg:col-span-5 space-y-5">
              {/* Kit Alianza GMoney */}
              <div className="rounded-3xl border border-[#C8AE5E]/35 bg-white dark:bg-[#141E16] p-6 space-y-4 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                      Kit Alianza PAC-as-a-Service
                    </p>
                    <h3 className="font-display text-xl font-semibold mt-0.5 text-[#041E42] dark:text-[#F5F2E9]">
                      GMoney Perú (TAPP & BaaS)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyKitValue('email', allianceEmailBody)}
                    className="min-h-[36px] px-3 rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    {copiedKitField === 'email' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKitField === 'email' ? 'Correo Copiado' : 'Copiar Correo Alianza'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono-tabular">
                  <div className="rounded-xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] px-3 py-2 flex items-center justify-between gap-2">
                    <span className="truncate">gmoney.com.pe/tapp</span>
                    <button
                      type="button"
                      onClick={() => copyKitValue('tapp-url', 'https://gmoney.com.pe/tapp')}
                      className="text-[#8C7330] dark:text-[#C8AE5E] font-bold shrink-0"
                    >
                      {copiedKitField === 'tapp-url' ? 'OK' : 'Copiar'}
                    </button>
                  </div>
                  <div className="rounded-xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] px-3 py-2 flex items-center justify-between gap-2">
                    <span className="truncate">gmoney.com.pe/baas</span>
                    <button
                      type="button"
                      onClick={() => copyKitValue('baas-url', 'https://gmoney.com.pe/baas')}
                      className="text-[#8C7330] dark:text-[#C8AE5E] font-bold shrink-0"
                    >
                      {copiedKitField === 'baas-url' ? 'OK' : 'Copiar'}
                    </button>
                  </div>
                </div>

                <ul className="space-y-1.5 text-xs text-[#4F5B69] dark:text-[#D5CBB8]">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                    <span>1. Onboarding de comercios y subcuentas Alias TAPP</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                    <span>2. Request-to-Pay BCRP (hasta S/ 5,000 sin comisión)</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                    <span>3. Webhook firmado en tiempo real (/api/tapp/webhook)</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                    <span>4. Conciliación y dispersión automática multinegocio</span>
                  </li>
                </ul>
              </div>

              {/* Probador Sandbox Request-to-Pay / Webhook */}
              <div className="rounded-3xl border border-[#C8AE5E]/35 bg-white dark:bg-[#141E16] p-6 space-y-3 shadow-xl">
                <h3 className="font-display text-xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                  Probar Flujo TAPP Sandbox
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={pacTestOrderRef}
                    onChange={(e) => setPacTestOrderRef(e.target.value)}
                    placeholder="Código Orden (Ej: PED-...)"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs font-mono-tabular uppercase"
                  />
                  <input
                    type="text"
                    value={pacTestPayerId}
                    onChange={(e) => setPacTestPayerId(e.target.value)}
                    placeholder="cliente@bcp"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] text-xs font-mono-tabular"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={pacTestLoading}
                    onClick={() => void handleTestPacSandbox('REQUEST')}
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-xs font-bold"
                  >
                    1. Enviar Request-to-Pay
                  </button>
                  <button
                    type="button"
                    disabled={pacTestLoading}
                    onClick={() => void handleTestPacSandbox('WEBHOOK')}
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#1D56F0] hover:bg-[#1647CC] text-white text-xs font-bold"
                  >
                    2. Simular Webhook SETTLED
                  </button>
                </div>
                {pacTestError && (
                  <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-500/10 rounded-xl px-3 py-2">
                    {pacTestError}
                  </p>
                )}
                {pacTestResult && (
                  <pre className="rounded-xl bg-[#0E150F] border border-[#C8AE5E]/25 text-[#4ADE80] p-3 text-[11px] font-mono-tabular overflow-x-auto max-h-48">
                    {pacTestResult}
                  </pre>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

const CommissionRuleCard: React.FC<{
  rule: { rubro: Rubro; porcentaje_plataforma: number; porcentaje_referido: number };
  onSave: (rubro: Rubro, plat: number, ref: number) => void;
}> = ({ rule, onSave }) => {
  const [plat, setPlat] = useState(String(rule.porcentaje_plataforma));
  const [ref, setRef] = useState(String(rule.porcentaje_referido));

  return (
    <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#141E16] p-5 space-y-4">
      <h3 className="font-display text-2xl font-semibold text-[#041E42] dark:text-[#F5F2E9]">{RUBRO_LABELS[rule.rubro]}</h3>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] text-[#4F5B69] dark:text-[#D5CBB8] mb-1">
            % Plataforma
          </label>
          <input
            type="number"
            min="0"
            max="50"
            value={plat}
            onChange={(e) => setPlat(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] font-mono-tabular text-sm"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#4F5B69] dark:text-[#D5CBB8] mb-1">
            % Referido
          </label>
          <input
            type="number"
            min="0"
            max="50"
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] font-mono-tabular text-sm"
          />
        </div>
      </div>
      <button
        type="button"
        onClick={() => onSave(rule.rubro, Number(plat) || 0, Number(ref) || 0)}
        className="w-full min-h-[44px] rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-xs font-semibold"
      >
        Guardar Regla
      </button>
    </div>
  );
};
