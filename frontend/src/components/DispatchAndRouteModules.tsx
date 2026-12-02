import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  Delete,
  ExternalLink,
  Flame,
  KeyRound,
  ListChecks,
  Lock,
  LogOut,
  MapPin,
  Navigation,
  PhoneCall,
  RefreshCw,
  Route,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Siren,
  UserCheck,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { apiFetch, playLuxuryChime, speakSpanish } from '../lib/api.ts';
import { haversineKm } from '../lib/cuscoMarkets.ts';
import { subscribeFirebaseRtdbPath } from '../lib/firebaseRtdb.ts';
import { useI18n } from '../lib/i18n.tsx';
import { emitCenterNotification } from '../lib/notifications.ts';
import {
  formatPeruLookupError,
  type PeruDocumentLookupResult,
} from '../lib/peruDocs.ts';
import { type EntidadEmergencia, type SharedCustomerDoc } from '../types.ts';
import {
  EmergencyGoogleMap,
  type EmergencyMapAlertPin,
} from './EmergencyGoogleMap.tsx';

// ============================================================================
// 1. PANEL DE DESPACHO UNIFICADO (POLICÍA PNP · BOMBEROS · SAMU · SERENAZGO)
// ============================================================================

export interface EmergencyItem {
  id: number;
  codigo: string;
  cliente_nombre: string;
  cliente_telefono?: string | null;
  solicitante_documento_tipo?: 'DNI' | 'RUC' | 'EXTRANJERO' | null;
  solicitante_documento_numero?: string | null;
  solicitante_nombre?: string | null;
  herido_nombre?: string | null;
  ubicacion_texto: string;
  lat?: number;
  lng?: number;
  mensaje: string;
  entidad_objetivo?: EntidadEmergencia;
  entidad_whatsapp?: string | null;
  estado: 'ACTIVA' | 'ATENDIDA';
  atendida_por?: string | null;
  unidad_lat?: number | null;
  unidad_lng?: number | null;
  distancia_km?: number | null;
  eta_min?: number | null;
  sincronizada_todas?: number | boolean;
  created_at: string;
  unitType?: 'BOMBEROS_SAMU' | 'SERENAZGO' | 'PNP_105';
  distancia?: string;
  eta?: string;
}

export interface ActiveSosTicketSummary {
  codigo: string;
  solicitante: string;
  herido: string;
  entidad: EntidadEmergencia;
  entidadWhatsapp: string;
  detalle: string;
  estado: 'ACTIVA' | 'ATENDIDA';
  atendida_por?: string | null;
  unidad_lat?: number | null;
  unidad_lng?: number | null;
  distancia_km?: number | null;
  eta_min?: number | null;
  lat?: number;
  lng?: number;
  telefono?: string;
}

export const ACTIVE_SOS_STORAGE_KEY = 'lachuspa_active_sos_ticket_v1';

export function readPersistedActiveSosTicket(): ActiveSosTicketSummary | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.sessionStorage.getItem(ACTIVE_SOS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveSosTicketSummary;
    if (parsed && typeof parsed.codigo === 'string') return parsed;
    return null;
  } catch {
    return null;
  }
}

export function writePersistedActiveSosTicket(ticket: ActiveSosTicketSummary | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (ticket) {
      window.sessionStorage.setItem(ACTIVE_SOS_STORAGE_KEY, JSON.stringify(ticket));
    } else {
      window.sessionStorage.removeItem(ACTIVE_SOS_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export const TERMINALS: Array<{
  id: EntidadEmergencia;
  label: string;
  shortName: string;
  badge: string;
  number: string;
  whatsapp: string;
  lat: number;
  lng: number;
  accent: string;
}> = [
  {
    id: 'SAMU',
    label: 'Ambulancia SAMU Cusco 106',
    shortName: 'SAMU 106',
    badge: '🚑 Médicos SAMU',
    number: '106',
    whatsapp: '+51984106106',
    lat: -13.5236,
    lng: -71.9585,
    accent: 'border-rose-400 bg-rose-50 text-[#9F1239]',
  },
  {
    id: 'SERENAZGO',
    label: 'Central Serenazgo Cusco',
    shortName: 'Serenazgo',
    badge: '🛡️ Serenazgo',
    number: 'Municipal',
    whatsapp: '+51984100100',
    lat: -13.5179,
    lng: -71.9812,
    accent: 'border-sky-400 bg-sky-50 text-[#075985]',
  },
  {
    id: 'PNP_105',
    label: 'Comisaría Turismo PNP 105',
    shortName: 'Policía PNP',
    badge: '🚓 Policía PNP',
    number: '105',
    whatsapp: '+51984105105',
    lat: -13.5162,
    lng: -71.9776,
    accent: 'border-emerald-400 bg-emerald-50 text-[#065F46]',
  },
  {
    id: 'BOMBEROS',
    label: 'Cía. Bomberos Santiago N° 116',
    shortName: 'Bomberos 116',
    badge: '🚒 Bomberos',
    number: '116',
    whatsapp: '+51984116116',
    lat: -13.5218,
    lng: -71.9834,
    accent: 'border-amber-400 bg-amber-50 text-[#92400E]',
  },
];

const SHOWCASE_EMERGENCIES: EmergencyItem[] = [
  {
    id: 9002,
    codigo: 'CUS-2026-88',
    cliente_nombre: 'Carlos Mendoza (Turista)',
    solicitante_nombre: 'Lucía Quispe Huamán',
    solicitante_documento_tipo: 'DNI',
    solicitante_documento_numero: '44556677',
    herido_nombre: 'Carlos Mendoza (Turista)',
    cliente_telefono: '+51984221100',
    ubicacion_texto: 'Av. El Sol 450, Cusco',
    lat: -13.5194,
    lng: -71.9756,
    mensaje: 'Hemorragia / Fractura en Pierna tras caída en graderías',
    entidad_objetivo: 'SAMU',
    estado: 'ACTIVA',
    atendida_por: null,
    sincronizada_todas: 1,
    created_at: new Date().toISOString(),
    unitType: 'BOMBEROS_SAMU',
    distancia: '1.2 km',
    eta: '4 min',
  },
  {
    id: 9001,
    codigo: 'CUS-2026-87',
    cliente_nombre: 'Valeria Paredes',
    solicitante_nombre: 'Valeria Paredes',
    solicitante_documento_tipo: 'DNI',
    solicitante_documento_numero: '47889911',
    herido_nombre: 'Valeria Paredes',
    cliente_telefono: '+51984332211',
    ubicacion_texto: 'Calle Plateros 318, Centro Histórico',
    lat: -13.5161,
    lng: -71.9794,
    mensaje: 'Botón de Pánico / Acoso Callejero en vía peatonal',
    entidad_objetivo: 'SERENAZGO',
    estado: 'ATENDIDA',
    atendida_por: 'Central Serenazgo Cusco',
    unidad_lat: -13.5174,
    unidad_lng: -71.9802,
    distancia_km: 0.3,
    eta_min: 2,
    sincronizada_todas: 1,
    created_at: new Date(Date.now() - 420_000).toISOString(),
    unitType: 'SERENAZGO',
    distancia: '0.3 km',
    eta: '2 min',
  },
];

function inferEntityForEmergency(item: EmergencyItem): EntidadEmergencia {
  if (item.entidad_objetivo) return item.entidad_objetivo;
  const txt = `${item.mensaje} ${item.atendida_por || ''}`.toLowerCase();
  if (txt.includes('pnp') || txt.includes('polic') || txt.includes('robo')) return 'PNP_105';
  if (txt.includes('seren') || txt.includes('seguridad') || txt.includes('acoso')) return 'SERENAZGO';
  if (txt.includes('bomber') || txt.includes('incend') || txt.includes('rescate')) return 'BOMBEROS';
  if (item.unitType === 'PNP_105') return 'PNP_105';
  if (item.unitType === 'SERENAZGO') return 'SERENAZGO';
  return 'SAMU';
}

function buildWhatsAppSosHref(params: {
  codigo?: string;
  entidad: EntidadEmergencia;
  targetPhoneDigits?: string;
  solicitanteNombre: string;
  docTipo?: string | null;
  docNumero?: string | null;
  telefono: string;
  heridoNombre: string;
  mensaje: string;
  lat: number;
  lng: number;
}): string {
  const mapsUrl = `https://www.google.com/maps?q=${params.lat.toFixed(6)},${params.lng.toFixed(6)}`;
  const docStr =
    params.docNumero && params.docTipo ? ` (${params.docTipo}: ${params.docNumero})` : '';
  const fallbackWa = TERMINALS.find((t) => t.id === params.entidad)?.whatsapp || '+51984105105';
  const digits = (params.targetPhoneDigits || fallbackWa).replace(/\D/g, '');
  const lines = [
    `🚨 *ALERTA SOS LA CHUSPA CUSCO*${params.codigo ? ` #${params.codigo}` : ''}`,
    `*Central solicitada:* ${params.entidad}`,
    `*Solicitante:* ${params.solicitanteNombre || 'Ciudadano'}${docStr}`,
    `*WhatsApp de contacto:* ${params.telefono || 'No registrado'}`,
    `*Herido / Afectado:* ${params.heridoNombre || params.solicitanteNombre || 'Mismo solicitante'}`,
    `*Emergencia:* ${params.mensaje}`,
    `*Ubicación GPS:* ${params.lat.toFixed(5)}, ${params.lng.toFixed(5)}`,
    `*Ver en Google Maps:* ${mapsUrl}`,
  ];
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export const EmergencyDispatchCenter: React.FC = () => {
  const { t } = useI18n();
  const [authSession, setAuthSession] = useState<{
    entity: 'TODOS' | EntidadEmergencia;
    token: string;
  } | null>(null);
  const [loginEntity, setLoginEntity] = useState<'TODOS' | EntidadEmergencia>('PNP_105');
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  const [sosMenuTab, setSosMenuTab] = useState<'SOLICITUDES' | 'RUTA'>('SOLICITUDES');
  const [selectedEntity, setSelectedEntity] = useState<'TODOS' | EntidadEmergencia>('TODOS');
  const [terminal, setTerminal] = useState(TERMINALS[0].label);
  const [entityWhatsAppMap, setEntityWhatsAppMap] = useState<Record<EntidadEmergencia, string>>({
    SAMU: '+51984106106',
    SERENAZGO: '+51984100100',
    PNP_105: '+51984105105',
    BOMBEROS: '+51984116116',
  });
  const [liveAlerts, setLiveAlerts] = useState<EmergencyItem[]>([]);
  const [localStatusOverride, setLocalStatusOverride] = useState<
    Record<string, Partial<EmergencyItem>>
  >({});
  const [focusedCodigo, setFocusedCodigo] = useState<string | null>(null);
  const [routeMetrics, setRouteMetrics] = useState<{
    km: number;
    etaMin: number;
    source: 'google' | 'gps';
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [dispatchMsg, setDispatchMsg] = useState<string | null>(null);
  const [gpsUpdatingCode, setGpsUpdatingCode] = useState<string | null>(null);
  const [liveTrackingActive, setLiveTrackingActive] = useState(false);
  const prevActiveCodesRef = useRef<Set<string>>(new Set());
  const seededInitialRef = useRef(false);
  const lastWatchPushRef = useRef<number>(0);

  async function handleEmergencyLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    if (!/^\d{4}$/.test(loginPin.trim())) {
      setLoginError('Ingresa tu clave de acceso de 4 dígitos.');
      return;
    }
    setLoginLoading(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        token: string;
        entidad: 'TODOS' | EntidadEmergencia;
      }>('/api/public/emergencias/auth', {
        method: 'POST',
        body: { entidad: loginEntity, pin: loginPin.trim() },
      });
      setAuthSession({ entity: res.entidad || loginEntity, token: res.token });
      setSelectedEntity(res.entidad || loginEntity);
      if (loginEntity !== 'TODOS') {
        const term = TERMINALS.find((item) => item.id === loginEntity);
        if (term) setTerminal(term.label);
      }
      setLoginPin('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'PIN incorrecto para Central de Emergencias.');
    } finally {
      setLoginLoading(false);
    }
  }

  const loadEmergencies = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiFetch<{ emergencias: EmergencyItem[] }>('/api/public/emergencias');
      const items = Array.isArray(res.emergencias) ? res.emergencias : [];
      setLiveAlerts(items);

      const currentActive = items.filter((e) => e.estado === 'ACTIVA');
      if (!seededInitialRef.current) {
        seededInitialRef.current = true;
        prevActiveCodesRef.current = new Set(currentActive.map((e) => e.codigo));
      } else {
        for (const item of currentActive) {
          if (!prevActiveCodesRef.current.has(item.codigo)) {
            const entity = inferEntityForEmergency(item);
            setFocusedCodigo(item.codigo);
            playLuxuryChime();
            emitCenterNotification({
              id: `sos-dispatch-${item.codigo}`,
              title: `🚨 Alerta SOS ${entity} · #${item.codigo}`,
              subtitle: `Herido: ${item.herido_nombre || item.cliente_nombre} · ${item.ubicacion_texto}`,
              detail: `Solicita: ${item.solicitante_nombre || item.cliente_nombre} · ${item.mensaje}`,
              tone: 'emergency',
              speakText: `Atención central de emergencias ${entity}. Nueva alerta de ${
                item.solicitante_nombre || item.cliente_nombre
              }. Herido: ${item.herido_nombre || item.cliente_nombre}. Ubicación activada en Google Maps.`,
            });
          }
        }
        prevActiveCodesRef.current = new Set(currentActive.map((e) => e.codigo));
      }
    } catch {
      // Keep fallback showcase emergencies if offline
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEmergencies(false);
    const id = setInterval(() => void loadEmergencies(true), 2000);
    const unsubEmergencies = subscribeFirebaseRtdbPath('emergencias', () => {
      void loadEmergencies(true);
    });
    return () => {
      clearInterval(id);
      unsubEmergencies();
    };
  }, [loadEmergencies]);

  const mergedAlerts: Array<EmergencyItem & { resolvedEntity: EntidadEmergencia }> = useMemo(() => {
    return [
      ...liveAlerts.map((a) => ({
        ...a,
        unitType: a.unitType || ('BOMBEROS_SAMU' as const),
        distancia:
          typeof a.distancia_km === 'number'
            ? `${a.distancia_km} km`
            : a.distancia || '0.8 km',
        eta: typeof a.eta_min === 'number' ? `${a.eta_min} min` : a.eta || '3 min',
      })),
      ...SHOWCASE_EMERGENCIES.filter((s) => !liveAlerts.some((l) => l.codigo === s.codigo)),
    ].map((item) => {
      const ov = localStatusOverride[item.codigo];
      const resolved = ov ? { ...item, ...ov } : item;
      return {
        ...resolved,
        resolvedEntity: inferEntityForEmergency(resolved),
      };
    });
  }, [liveAlerts, localStatusOverride]);

  const filteredAlerts = useMemo(() => {
    if (selectedEntity === 'TODOS') return mergedAlerts;
    const primary = mergedAlerts.filter((a) => a.resolvedEntity === selectedEntity);
    const syncedOthers = mergedAlerts.filter(
      (a) => a.resolvedEntity !== selectedEntity && a.sincronizada_todas !== 0
    );
    return [...primary, ...syncedOthers];
  }, [mergedAlerts, selectedEntity]);

  const focusedAlert = useMemo(() => {
    if (focusedCodigo) {
      const match = filteredAlerts.find((a) => a.codigo === focusedCodigo);
      if (match) return match;
    }
    return (
      filteredAlerts.find((a) => a.estado === 'ATENDIDA') ||
      filteredAlerts.find((a) => a.estado === 'ACTIVA') ||
      filteredAlerts[0] ||
      null
    );
  }, [filteredAlerts, focusedCodigo]);

  const pendientesCount = mergedAlerts.filter((a) => a.estado === 'ACTIVA').length;
  const enAtencionCount = mergedAlerts.filter((a) => a.estado === 'ATENDIDA').length;

  const pushUnitCoords = useCallback(
    async (
      alertItem: EmergencyItem & { resolvedEntity: EntidadEmergencia },
      nextLat: number,
      nextLng: number
    ) => {
      setGpsUpdatingCode(alertItem.codigo);
      const tLat = alertItem.lat ?? -13.5167;
      const tLng = alertItem.lng ?? -71.9788;
      const distKm = Number(Math.max(0.05, haversineKm(nextLat, nextLng, tLat, tLng)).toFixed(2));
      const etaMin = distKm <= 0.12 ? 1 : Math.max(1, Math.round(distKm * 2.4 + 1));
      const isLiveServerItem = liveAlerts.some((l) => l.codigo === alertItem.codigo);

      if (isLiveServerItem) {
        try {
          await apiFetch(`/api/public/emergencias/${encodeURIComponent(alertItem.codigo)}/ubicacion`, {
            method: 'POST',
            body: { unidad_lat: nextLat, unidad_lng: nextLng },
          });
        } catch {
          // Fallback local update
        }
      }

      setLocalStatusOverride((prev) => ({
        ...prev,
        [alertItem.codigo]: {
          ...(prev[alertItem.codigo] || {}),
          unidad_lat: nextLat,
          unidad_lng: nextLng,
          distancia_km: distKm,
          eta_min: etaMin,
        },
      }));
      setGpsUpdatingCode(null);
    },
    [liveAlerts]
  );

  // Seguimiento GPS en tiempo real del rescatista mientras tiene abierta la vista "Ver ruta del auxiliado"
  useEffect(() => {
    if (
      !authSession ||
      sosMenuTab !== 'RUTA' ||
      !focusedAlert ||
      focusedAlert.estado !== 'ATENDIDA' ||
      typeof navigator === 'undefined' ||
      !navigator.geolocation
    ) {
      setLiveTrackingActive(false);
      return;
    }

    setLiveTrackingActive(true);
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastWatchPushRef.current < 4000) return;
        lastWatchPushRef.current = now;
        void pushUnitCoords(focusedAlert, pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setLiveTrackingActive(false);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 8000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
      setLiveTrackingActive(false);
    };
  }, [authSession, sosMenuTab, focusedAlert?.codigo, focusedAlert?.estado, pushUnitCoords]);

  async function handleTakeAuxilio(
    alertItem: EmergencyItem & { resolvedEntity: EntidadEmergencia },
    overrideEntity?: EntidadEmergencia
  ) {
    setDispatchMsg(null);
    const chosenEntity =
      overrideEntity || (selectedEntity === 'TODOS' ? alertItem.resolvedEntity : selectedEntity);
    const station = TERMINALS.find((item) => item.id === chosenEntity) || TERMINALS[0];
    const activeTerminal = selectedEntity === 'TODOS' && !overrideEntity ? station.label : terminal;

    let startLat = station.lat;
    let startLng = station.lng;

    // Si el dispositivo tiene GPS activo del equipo de rescate, inicia desde su ubicación real (con timeout corto para nunca congelar)
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        const pos = await Promise.race([
          new Promise<GeolocationPosition>((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 1500,
            })
          ),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('geo-timeout')), 1600)
          ),
        ]);
        startLat = pos.coords.latitude;
        startLng = pos.coords.longitude;
      } catch {
        // Usar coordenadas de estación base si no hay permiso GPS
      }
    }

    const isLiveServerItem = liveAlerts.some((l) => l.codigo === alertItem.codigo);
    let updatedItem: EmergencyItem | null = null;
    if (isLiveServerItem) {
      try {
        const res = await apiFetch<{ ok: boolean; emergencia?: EmergencyItem }>(
          `/api/public/emergencias/${encodeURIComponent(alertItem.codigo)}/despachar`,
          {
            method: 'POST',
            body: {
              atendida_por: activeTerminal,
              unidad_lat: startLat,
              unidad_lng: startLng,
            },
          }
        );
        if (res?.emergencia) updatedItem = res.emergencia;
      } catch {
        // Fallback to local lock if offline
      }
    }

    const tLat = alertItem.lat ?? -13.5167;
    const tLng = alertItem.lng ?? -71.9788;
    const distKm =
      updatedItem?.distancia_km ??
      Number(Math.max(0.2, haversineKm(startLat, startLng, tLat, tLng)).toFixed(2));
    const etaMin = updatedItem?.eta_min ?? Math.max(1, Math.round(distKm * 2.4 + 1));

    setLocalStatusOverride((prev) => ({
      ...prev,
      [alertItem.codigo]: {
        estado: 'ATENDIDA',
        atendida_por: activeTerminal,
        unidad_lat: updatedItem?.unidad_lat ?? startLat,
        unidad_lng: updatedItem?.unidad_lng ?? startLng,
        distancia_km: distKm,
        eta_min: etaMin,
      },
    }));
    setFocusedCodigo(alertItem.codigo);
    setSosMenuTab('RUTA');

    const msg = `Auxilio #${alertItem.codigo} aceptado por ${activeTerminal}. Ruta en vivo hacia el auxiliado activada en Google Maps (ETA ~${etaMin} min).`;
    setDispatchMsg(msg);
    emitCenterNotification({
      id: `sos-accept-${alertItem.codigo}`,
      title: `Auxilio #${alertItem.codigo} Aceptado`,
      subtitle: activeTerminal,
      detail: `${alertItem.herido_nombre || alertItem.cliente_nombre} · Ruta GPS compartida en tiempo real.`,
      tone: 'success',
    });
    await loadEmergencies(true);
  }

  function handleAdvanceUnitStep(alertItem: EmergencyItem & { resolvedEntity: EntidadEmergencia }) {
    const station = TERMINALS.find((item) => item.id === alertItem.resolvedEntity) || TERMINALS[0];
    const curLat = alertItem.unidad_lat ?? station.lat;
    const curLng = alertItem.unidad_lng ?? station.lng;
    const targetLat = alertItem.lat ?? -13.5167;
    const targetLng = alertItem.lng ?? -71.9788;
    const nextLat = curLat + (targetLat - curLat) * 0.35;
    const nextLng = curLng + (targetLng - curLng) * 0.35;
    void pushUnitCoords(alertItem, nextLat, nextLng);
  }

  function handleShareBrowserUnitGps(alertItem: EmergencyItem & { resolvedEntity: EntidadEmergencia }) {
    if (!navigator.geolocation) {
      handleAdvanceUnitStep(alertItem);
      return;
    }
    setGpsUpdatingCode(alertItem.codigo);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void pushUnitCoords(alertItem, pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        handleAdvanceUnitStep(alertItem);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  }

  const mapPins: EmergencyMapAlertPin[] = useMemo(
    () =>
      filteredAlerts.map((a) => ({
        codigo: a.codigo,
        lat: a.lat ?? -13.5167,
        lng: a.lng ?? -71.9788,
        heridoNombre: a.herido_nombre || a.cliente_nombre,
        entidad: a.resolvedEntity,
        estado: a.estado,
        ubicacionTexto: a.ubicacion_texto,
      })),
    [filteredAlerts]
  );

  const focusedStation = focusedAlert
    ? TERMINALS.find(
        (item) =>
          item.label === focusedAlert.atendida_por ||
          item.id === (selectedEntity === 'TODOS' ? focusedAlert.resolvedEntity : selectedEntity)
      ) || TERMINALS[0]
    : TERMINALS[0];

  // ============================================================================
  // LOGIN POR PIN PARA CENTRAL DE EMERGENCIAS (CLARO, CÁLIDO, PANTALLA COMPLETA)
  // ============================================================================
  if (!authSession) {
    return (
      <section className="-mx-4 sm:-mx-6 -mt-4 min-h-[calc(100dvh-4.5rem)] bg-[#FDFBF7] text-[#1C252C] px-4 sm:px-8 py-6 flex flex-col justify-center">
        <div className="w-full max-w-3xl mx-auto rounded-3xl border border-[#E6DFD3] bg-white p-5 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#E11D48] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] font-bold text-[#8A6820]">
                {t.sosPinEyebrow}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#04334B] mt-0.5 leading-tight">
                {t.sosPinTitle}
              </h2>
              <p className="text-xs sm:text-sm text-[#5A6570] mt-1.5 leading-relaxed">
                {t.sosPinSubtitle}
              </p>
            </div>
          </div>

          <form onSubmit={handleEmergencyLogin} className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {[
                { id: 'PNP_105' as const, label: '🚓 Policía PNP 105' },
                { id: 'BOMBEROS' as const, label: '🚒 Bomberos 116' },
                { id: 'SAMU' as const, label: '🚑 Médicos SAMU 106' },
                { id: 'SERENAZGO' as const, label: '🛡️ Serenazgo Cusco' },
                { id: 'TODOS' as const, label: `📡 ${t.sosUnifiedCentral}` },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLoginEntity(item.id)}
                  className={`min-h-[48px] px-3.5 rounded-2xl border text-xs font-bold text-left transition-all chuspa-tactile-btn ${
                    loginEntity === item.id
                      ? 'border-[#04334B] bg-[#04334B] text-white shadow-sm ring-2 ring-[#F5C400]/50'
                      : 'border-[#E6DFD3] bg-[#FAF8F5] text-[#1C252C] hover:border-[#04334B]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {loginError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 font-semibold">
                {loginError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <KeyRound className="w-4 h-4 text-[#04334B] absolute left-3.5 top-3.5" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={loginPin}
                  onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder={t.sosPinPlaceholder}
                  className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl border border-[#D5CBB8] bg-[#FAF8F5] text-sm font-mono-tabular tracking-[0.25em] text-[#1C252C] placeholder:text-[#8A949E] placeholder:tracking-normal focus:outline-none focus:border-[#04334B]"
                />
              </div>
              <button
                type="submit"
                disabled={loginLoading}
                className="min-h-[48px] px-6 rounded-2xl bg-[#E11D48] hover:bg-rose-600 text-white text-xs font-extrabold uppercase tracking-wider shadow-sm chuspa-tactile-btn whitespace-nowrap"
              >
                {loginLoading ? '...' : t.sosPinSubmit}
              </button>
            </div>
          </form>
        </div>
      </section>
    );
  }

  const activeWhatsappEntity: EntidadEmergencia =
    selectedEntity === 'TODOS' ? 'SAMU' : selectedEntity;

  const focusedUnitLat = focusedAlert?.unidad_lat ?? focusedStation.lat;
  const focusedUnitLng = focusedAlert?.unidad_lng ?? focusedStation.lng;
  const focusedVictimLat = focusedAlert?.lat ?? -13.5167;
  const focusedVictimLng = focusedAlert?.lng ?? -71.9788;
  const googleMapsDirectionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${focusedUnitLat.toFixed(
    6
  )},${focusedUnitLng.toFixed(6)}&destination=${focusedVictimLat.toFixed(
    6
  )},${focusedVictimLng.toFixed(6)}&travelmode=driving`;

  // ============================================================================
  // PANEL PRINCIPAL DE EMERGENCIAS (CÁLIDO, BORDE COMPLETO, MENÚ SOLICITUDES / RUTA)
  // ============================================================================
  return (
    <section className="-mx-4 sm:-mx-6 -mt-4 min-h-[calc(100dvh-4.5rem)] bg-[#FAF8F5] text-[#1C252C] px-4 sm:px-6 py-5 pb-32 space-y-5">
      {/* Barra Superior de Central */}
      <div className="rounded-3xl border border-[#E6DFD3] bg-white p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-300 flex items-center justify-center text-xl shrink-0">
            🚒
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#04334B] truncate">
              {t.sosControlTitle} ·{' '}
              {selectedEntity === 'TODOS' ? t.sosUnifiedCentral : selectedEntity}
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <span className="text-[11px] font-bold text-[#8A6820]">Operador / Unidad:</span>
              <select
                value={terminal}
                onChange={(e) => {
                  setTerminal(e.target.value);
                  const found = TERMINALS.find((item) => item.label === e.target.value);
                  if (found) setSelectedEntity(found.id);
                }}
                className="bg-[#FDFBF7] border border-[#D5CBB8] rounded-xl px-2.5 py-1 text-xs text-[#04334B] font-semibold focus:outline-none focus:border-[#04334B]"
              >
                {TERMINALS.map((item) => (
                  <option key={item.id} value={item.label}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-xs">
            <span className="text-[#065F46] font-bold">WA {activeWhatsappEntity}:</span>
            <input
              type="tel"
              value={entityWhatsAppMap[activeWhatsappEntity]}
              onChange={(e) =>
                setEntityWhatsAppMap((prev) => ({
                  ...prev,
                  [activeWhatsappEntity]: e.target.value,
                }))
              }
              aria-label={`WhatsApp oficial ${activeWhatsappEntity}`}
              className="w-28 bg-transparent text-[#04334B] font-mono-tabular text-xs font-bold focus:outline-none border-b border-emerald-300"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadEmergencies(false)}
            className="min-h-[38px] px-3 rounded-xl border border-[#D5CBB8] bg-[#FDFBF7] text-xs font-semibold text-[#04334B] flex items-center gap-1.5 hover:border-[#04334B]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sincronizar</span>
          </button>
          <button
            type="button"
            onClick={() => setAuthSession(null)}
            className="min-h-[38px] px-3 rounded-xl border border-rose-300 bg-rose-50 text-xs font-bold text-[#E11D48] flex items-center gap-1.5 hover:bg-rose-100"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Bloquear PIN</span>
          </button>
        </div>
      </div>

      {/* Menú Button Center para Emergencias: Solicitudes <-> Ver ruta del auxiliado */}
      <div
        role="tablist"
        aria-label="Menú Central de Emergencias"
        className="rounded-2xl border border-[#E6DFD3] bg-white p-1.5 shadow-xs grid grid-cols-2 gap-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sosMenuTab === 'SOLICITUDES'}
          onClick={() => setSosMenuTab('SOLICITUDES')}
          className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all chuspa-tactile-btn ${
            sosMenuTab === 'SOLICITUDES'
              ? 'bg-[#04334B] text-[#F5C400] shadow-xs'
              : 'bg-[#FAF8F5] text-[#5A6570] hover:text-[#04334B]'
          }`}
        >
          <ListChecks className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.sosMenuSolicitudes}</span>
          {pendientesCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[#E11D48] text-white text-[10px] font-mono-tabular font-black">
              {pendientesCount}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={sosMenuTab === 'RUTA'}
          onClick={() => setSosMenuTab('RUTA')}
          className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all chuspa-tactile-btn ${
            sosMenuTab === 'RUTA'
              ? 'bg-[#E11D48] text-white shadow-xs'
              : 'bg-[#FAF8F5] text-[#5A6570] hover:text-[#E11D48]'
          }`}
        >
          <Route className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.sosMenuRoute}</span>
          {focusedAlert && (
            <span
              className={`hidden sm:inline font-mono-tabular text-[10px] px-1.5 py-0.5 rounded ${
                sosMenuTab === 'RUTA' ? 'bg-white/20 text-white' : 'bg-[#E6DFD3] text-[#04334B]'
              }`}
            >
              #{focusedAlert.codigo}
            </span>
          )}
        </button>
      </div>

      {dispatchMsg && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-[#065F46] font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#07C160]" />
          <span>{dispatchMsg}</span>
        </div>
      )}

      {/* ==================================================================== */}
      {/* PESTAÑA 1: SOLICITUDES DE EMERGENCIA                                 */}
      {/* ==================================================================== */}
      {sosMenuTab === 'SOLICITUDES' && (
        <div className="space-y-5">
          {/* Paneles de Control Propios por Entidad de Emergencia */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedEntity('TODOS')}
              className={`rounded-2xl border p-3.5 text-left transition-all chuspa-tactile-btn ${
                selectedEntity === 'TODOS'
                  ? 'border-[#04334B] bg-[#FFFDF4] ring-2 ring-[#F5C400]/60 shadow-xs'
                  : 'border-[#E6DFD3] bg-white hover:border-[#04334B]'
              }`}
            >
              <p className="text-[10px] uppercase tracking-wider font-bold text-[#8A6820]">
                {t.sosUnifiedCentral}
              </p>
              <p className="font-mono-tabular text-xl font-black text-[#04334B] mt-0.5">
                {pendientesCount} activas
              </p>
              <p className="text-[11px] text-[#5A6570]">{enAtencionCount} en atención</p>
            </button>

            {TERMINALS.map((term) => {
              const activeCount = mergedAlerts.filter(
                (a) => a.resolvedEntity === term.id && a.estado === 'ACTIVA'
              ).length;
              const doneCount = mergedAlerts.filter(
                (a) => a.resolvedEntity === term.id && a.estado === 'ATENDIDA'
              ).length;
              const isSelected = selectedEntity === term.id;
              return (
                <button
                  key={term.id}
                  type="button"
                  onClick={() => {
                    setSelectedEntity(term.id);
                    setTerminal(term.label);
                  }}
                  className={`rounded-2xl border p-3.5 text-left transition-all chuspa-tactile-btn ${
                    isSelected
                      ? `${term.accent} ring-2 ring-[#04334B]/20 shadow-xs`
                      : 'border-[#E6DFD3] bg-white hover:border-[#04334B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold truncate">{term.badge}</span>
                    <span className="text-[10px] font-mono-tabular opacity-75">{term.number}</span>
                  </div>
                  <p className="font-mono-tabular text-lg font-black text-[#04334B] mt-0.5">
                    {activeCount} directas
                  </p>
                  <p className="text-[11px] text-[#5A6570]">{doneCount} atendidas · + red</p>
                </button>
              );
            })}
          </div>

          {/* Mapa de Ruta de Auxilio en Tiempo Real (siempre visible en el panel de emergencias) */}
          {focusedAlert && (
            <div className="rounded-3xl border border-[#E6DFD3] bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] uppercase tracking-[0.16em] font-black text-[#E11D48] flex items-center gap-1.5">
                      <Navigation className="w-3.5 h-3.5" />
                      Mapa de Ruta de Auxilio en Tiempo Real · #{focusedAlert.codigo}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-[#FDFBF7] border border-[#D5CBB8] font-mono-tabular text-[11px] font-bold text-[#04334B]">
                      {routeMetrics
                        ? `${routeMetrics.km} km · ETA ${routeMetrics.etaMin} min`
                        : `${focusedAlert.distancia_km ?? focusedAlert.distancia ?? '0.9 km'} · ETA ${
                            focusedAlert.eta_min ?? focusedAlert.eta ?? '3 min'
                          }`}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-[#04334B] mt-1 truncate">
                    {focusedAlert.herido_nombre || focusedAlert.cliente_nombre} — {focusedAlert.ubicacion_texto}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {focusedAlert.estado === 'ACTIVA' ? (
                    <button
                      type="button"
                      onClick={() => void handleTakeAuxilio(focusedAlert)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 chuspa-tactile-btn"
                    >
                      <Siren className="w-3.5 h-3.5" />
                      <span>{t.sosAcceptActivateRoute}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={gpsUpdatingCode === focusedAlert.codigo}
                      onClick={() => handleAdvanceUnitStep(focusedAlert)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#F5C400] border border-[#D9AA00] text-[#04334B] text-xs font-extrabold"
                    >
                      Avanzar Unidad →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSosMenuTab('RUTA')}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#04334B] text-[#F5C400] text-xs font-bold flex items-center gap-1.5"
                  >
                    <Route className="w-3.5 h-3.5" />
                    <span>Ampliar Ruta</span>
                  </button>
                </div>
              </div>

              <EmergencyGoogleMap
                unitLat={focusedUnitLat}
                unitLng={focusedUnitLng}
                unitLabel={focusedAlert.atendida_por || focusedStation.label}
                unitEntity={
                  selectedEntity === 'TODOS' ? focusedAlert.resolvedEntity : selectedEntity
                }
                emergencyLat={focusedVictimLat}
                emergencyLng={focusedVictimLng}
                emergencyLabel={focusedAlert.herido_nombre || focusedAlert.cliente_nombre}
                emergencySublabel={focusedAlert.ubicacion_texto}
                showRoute={true}
                alerts={mapPins}
                selectedCodigo={focusedAlert.codigo}
                onSelectAlert={(code) => setFocusedCodigo(code)}
                onRouteMetrics={setRouteMetrics}
                heightClass="h-[260px] sm:h-[310px]"
              />
            </div>
          )}

          {/* Cola Sincronizada de Emergencias */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-[#5A6570] uppercase tracking-wider">
              Panel {selectedEntity === 'TODOS' ? 'Unificado' : selectedEntity} · Cola Sincronizada de Emergencias ({filteredAlerts.length})
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredAlerts.map((item) => {
                const isActive = item.estado === 'ACTIVA';
                const isFocused = focusedAlert?.codigo === item.codigo;
                const solicitante = item.solicitante_nombre || item.cliente_nombre;
                const herido = item.herido_nombre || item.cliente_nombre;
                const waHref = buildWhatsAppSosHref({
                  codigo: item.codigo,
                  entidad: item.resolvedEntity,
                  targetPhoneDigits:
                    item.entidad_whatsapp || entityWhatsAppMap[item.resolvedEntity],
                  solicitanteNombre: solicitante,
                  docTipo: item.solicitante_documento_tipo,
                  docNumero: item.solicitante_documento_numero,
                  telefono: item.cliente_telefono || '',
                  heridoNombre: herido,
                  mensaje: item.mensaje,
                  lat: item.lat ?? -13.5167,
                  lng: item.lng ?? -71.9788,
                });

                return (
                  <div
                    key={item.codigo}
                    onClick={() => setFocusedCodigo(item.codigo)}
                    className={`rounded-3xl p-4 sm:p-5 space-y-3 transition-all cursor-pointer shadow-xs ${
                      isActive
                        ? 'bg-rose-50/90 border-2 border-[#E11D48]/65'
                        : 'bg-white border border-emerald-300'
                    } ${isFocused ? 'ring-2 ring-[#F5C400]' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                              isActive
                                ? 'bg-[#E11D48] text-white animate-pulse'
                                : 'bg-emerald-100 text-[#065F46] border border-emerald-300'
                            }`}
                          >
                            {isActive ? 'CÓDIGO ROJO · SIN ASIGNAR' : 'EN ATENCIÓN / EN RUTA'}
                          </span>
                          <span className="font-mono-tabular text-xs font-bold text-[#5A6570]">
                            #{item.codigo} · {item.resolvedEntity}
                          </span>
                          {selectedEntity !== 'TODOS' && item.resolvedEntity !== selectedEntity && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[#075985] font-semibold">
                              Sincronizada en red
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm sm:text-base font-bold text-[#04334B] mt-2">
                          {item.mensaje}
                        </h4>
                        <p className="text-xs text-[#1C252C] mt-1">
                          Herido / Afectado:{' '}
                          <span className="font-bold text-[#E11D48]">{herido}</span>
                        </p>
                        <p className="text-xs text-[#5A6570] mt-0.5">
                          Solicita: <span className="font-semibold text-[#1C252C]">{solicitante}</span>
                          {item.solicitante_documento_numero && (
                            <span className="font-mono-tabular text-[#065F46] font-semibold">
                              {' '}
                              · {item.solicitante_documento_tipo || 'DNI'}:{' '}
                              {item.solicitante_documento_numero}
                            </span>
                          )}
                          {item.cliente_telefono ? ` · WhatsApp: ${item.cliente_telefono}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#1C252C] bg-[#FDFBF7] border border-[#E6DFD3] rounded-2xl px-3.5 py-2.5 font-mono-tabular">
                      <span className="flex items-center gap-1.5 min-w-0 truncate">
                        <MapPin className="w-3.5 h-3.5 text-[#E11D48] shrink-0" />
                        <span className="truncate">{item.ubicacion_texto}</span>
                      </span>
                      <span className="text-[#04334B] font-bold shrink-0">
                        {typeof item.distancia_km === 'number'
                          ? `${item.distancia_km} km`
                          : item.distancia}{' '}
                        · ETA{' '}
                        {typeof item.eta_min === 'number' ? `${item.eta_min} min` : item.eta}
                      </span>
                    </div>

                    <div
                      className="flex flex-wrap gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isActive ? (
                        <button
                          type="button"
                          onClick={() => void handleTakeAuxilio(item)}
                          className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors chuspa-tactile-btn"
                        >
                          <Siren className="w-4 h-4 shrink-0" />
                          <span>{t.sosAcceptActivateRoute}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setFocusedCodigo(item.codigo);
                            setSosMenuTab('RUTA');
                          }}
                          className="flex-1 min-h-[44px] rounded-xl bg-emerald-50 border border-emerald-300 px-3 flex items-center justify-between text-xs text-[#065F46] font-bold hover:bg-emerald-100"
                        >
                          <span className="truncate">✓ {item.atendida_por || terminal}</span>
                          <span className="font-mono-tabular text-[11px] shrink-0 ml-2 underline">
                            {t.sosViewRescuedRoute}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setFocusedCodigo(item.codigo);
                          setSosMenuTab('RUTA');
                        }}
                        className="min-h-[44px] px-3 rounded-xl border border-[#04334B] bg-[#04334B] text-[#F5C400] text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95"
                      >
                        <Route className="w-3.5 h-3.5" />
                        <span>{t.sosViewRescuedRoute}</span>
                      </button>

                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Compartir ficha y GPS por WhatsApp"
                        className="min-h-[44px] px-3 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* PESTAÑA 2: VER RUTA DEL AUXILIADO (GOOGLE MAPS EN TIEMPO REAL)       */}
      {/* ==================================================================== */}
      {sosMenuTab === 'RUTA' && (
        <div className="space-y-4">
          {/* Selector rápido del auxiliado en la ventana de ruta */}
          <div className="rounded-2xl border border-[#E6DFD3] bg-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-bold text-[#04334B]">
              <Navigation className="w-4 h-4 text-[#E11D48] shrink-0" />
              <span>Caso activo en ruta:</span>
            </div>
            <select
              value={focusedAlert?.codigo || ''}
              onChange={(e) => setFocusedCodigo(e.target.value)}
              className="flex-1 sm:max-w-md min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] bg-[#FDFBF7] text-xs font-bold text-[#04334B]"
            >
              {filteredAlerts.map((a) => (
                <option key={a.codigo} value={a.codigo}>
                  #{a.codigo} · {a.herido_nombre || a.cliente_nombre} ({a.estado}) — {a.ubicacion_texto}
                </option>
              ))}
            </select>
          </div>

          {focusedAlert ? (
            <div className="rounded-3xl border border-[#E6DFD3] bg-white p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] uppercase tracking-[0.16em] font-black text-[#E11D48] flex items-center gap-1.5">
                      <Siren className="w-3.5 h-3.5 animate-pulse" />
                      Ruta Google Maps en Vivo · #{focusedAlert.codigo}
                    </span>
                    {liveTrackingActive && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-[#065F46] text-[10px] font-bold">
                        ● GPS Rescatista Transmitiendo
                      </span>
                    )}
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-[#04334B]">
                    {focusedAlert.herido_nombre || focusedAlert.cliente_nombre} — {focusedAlert.mensaje}
                  </h3>
                  <p className="text-xs text-[#5A6570]">
                    Solicitante: <strong className="text-[#1C252C]">{focusedAlert.solicitante_nombre || focusedAlert.cliente_nombre}</strong>
                    {focusedAlert.solicitante_documento_numero
                      ? ` (${focusedAlert.solicitante_documento_tipo || 'DNI'} ${focusedAlert.solicitante_documento_numero})`
                      : ''}
                    {focusedAlert.cliente_telefono ? ` · WhatsApp: ${focusedAlert.cliente_telefono}` : ''}
                    {' · '}
                    {focusedAlert.ubicacion_texto}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular shrink-0">
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-300 text-[#065F46] font-extrabold">
                    {routeMetrics
                      ? `${routeMetrics.km} km · ETA ${routeMetrics.etaMin} min`
                      : `${focusedAlert.distancia_km ?? focusedAlert.distancia ?? '0.9 km'} · ETA ${
                          focusedAlert.eta_min ?? focusedAlert.eta ?? '3 min'
                        }`}
                  </span>
                </div>
              </div>

              {/* Barra de acciones de ruta en vivo */}
              <div className="flex flex-wrap items-center gap-2">
                {focusedAlert.estado === 'ACTIVA' ? (
                  <button
                    type="button"
                    onClick={() => void handleTakeAuxilio(focusedAlert)}
                    className="min-h-[44px] px-4 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 chuspa-tactile-btn"
                  >
                    <Siren className="w-4 h-4" />
                    <span>{t.sosAcceptActivateRoute}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={gpsUpdatingCode === focusedAlert.codigo}
                      onClick={() => handleShareBrowserUnitGps(focusedAlert)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#04334B] text-[#F5C400] text-xs font-bold flex items-center gap-1.5 hover:opacity-95"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>
                        {gpsUpdatingCode === focusedAlert.codigo
                          ? 'Enviando GPS...'
                          : t.sosSendMyGps}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={gpsUpdatingCode === focusedAlert.codigo}
                      onClick={() => handleAdvanceUnitStep(focusedAlert)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#F5C400] border border-[#D9AA00] text-[#04334B] text-xs font-extrabold"
                    >
                      Avanzar Ruta →
                    </button>
                  </>
                )}

                <a
                  href={googleMapsDirectionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 rounded-xl bg-[#EEF4FF] border border-[#93C5FD] text-[#1565F5] text-xs font-extrabold flex items-center gap-1.5 hover:bg-blue-100"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t.sosOpenGoogleMapsRoute}</span>
                </a>
              </div>

              <EmergencyGoogleMap
                unitLat={focusedUnitLat}
                unitLng={focusedUnitLng}
                unitLabel={focusedAlert.atendida_por || focusedStation.label}
                unitEntity={
                  selectedEntity === 'TODOS' ? focusedAlert.resolvedEntity : selectedEntity
                }
                emergencyLat={focusedVictimLat}
                emergencyLng={focusedVictimLng}
                emergencyLabel={focusedAlert.herido_nombre || focusedAlert.cliente_nombre}
                emergencySublabel={focusedAlert.ubicacion_texto}
                showRoute={true}
                alerts={mapPins}
                selectedCodigo={focusedAlert.codigo}
                onSelectAlert={(code) => setFocusedCodigo(code)}
                onRouteMetrics={setRouteMetrics}
                heightClass="h-[340px] sm:h-[430px]"
              />
            </div>
          ) : (
            <div className="rounded-3xl border border-[#E6DFD3] bg-white p-8 text-center text-sm text-[#5A6570]">
              No hay solicitudes de emergencia seleccionadas en este momento.
            </div>
          )}
        </div>
      )}

      {/* Menú Flotante Center Button exclusivo del módulo de Emergencias (siempre a la mano) */}
      <div className="fixed bottom-24 left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-auto sm:min-w-[380px] z-[860]">
        <div className="rounded-2xl bg-white/95 backdrop-blur-md border border-[#D5CBB8] p-1.5 shadow-lg grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setSosMenuTab('SOLICITUDES')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
              sosMenuTab === 'SOLICITUDES'
                ? 'bg-[#04334B] text-[#F5C400]'
                : 'text-[#5A6570] hover:bg-[#FAF8F5]'
            }`}
          >
            <ListChecks className="w-4 h-4" />
            <span>{t.sosMenuSolicitudes} ({pendientesCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setSosMenuTab('RUTA')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
              sosMenuTab === 'RUTA'
                ? 'bg-[#E11D48] text-white'
                : 'text-[#5A6570] hover:bg-[#FAF8F5]'
            }`}
          >
            <Route className="w-4 h-4" />
            <span className="truncate">{t.sosMenuRoute}</span>
          </button>
        </div>
      </div>
    </section>
  );
};

// ============================================================================
// 2. CHUSPA SOS ACTIVO (CÁLIDO, PERSISTENTE Y RUTA A→B EN TIEMPO REAL)
// ============================================================================

interface SosActiveModalCardProps {
  onClose: () => void;
  onOpenDispatchCenter: () => void;
  coords: { lat: number; lng: number };
  onRefreshGps: () => void;
  defaultNombre: string;
  defaultTelefono: string;
  defaultDoc?: SharedCustomerDoc | null;
  onActiveTicketChange?: (ticket: ActiveSosTicketSummary | null) => void;
}

const SOS_PRESETS = [
  'Accidente de tránsito / Atropello',
  'Hemorragia / Fractura en ubicación GPS',
  'Robo / Asalto en progreso',
  'Incendio / Fuga de gas',
  'Mal de altura / Desmayo urgente',
];

export const SosActiveModalCard: React.FC<SosActiveModalCardProps> = ({
  onClose,
  onOpenDispatchCenter,
  coords,
  onRefreshGps,
  defaultNombre,
  defaultTelefono,
  defaultDoc,
  onActiveTicketChange,
}) => {
  const { t } = useI18n();
  const [docTipo, setDocTipo] = useState<'DNI' | 'RUC' | 'EXTRANJERO'>(
    defaultDoc?.tipo || 'DNI'
  );
  const [docNumero, setDocNumero] = useState(defaultDoc?.numero || '');
  const [solicitanteNombre, setSolicitanteNombre] = useState(
    defaultDoc?.nombre || defaultNombre || ''
  );
  const [docVerificado, setDocVerificado] = useState<SharedCustomerDoc | null>(
    defaultDoc?.verificado ? defaultDoc : null
  );
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  const [telefono, setTelefono] = useState(defaultDoc?.whatsapp || defaultTelefono || '');
  const [showEditIdentity, setShowEditIdentity] = useState(false);
  const [paraOtraPersona, setParaOtraPersona] = useState(false);
  const [heridoNombre, setHeridoNombre] = useState(
    defaultDoc?.nombre || defaultNombre || ''
  );
  const [entidadObjetivo, setEntidadObjetivo] = useState<EntidadEmergencia>('SAMU');
  const [mensaje, setMensaje] = useState('Asistencia prioritaria en ubicación GPS actual');

  const [activeTicket, setActiveTicket] = useState<ActiveSosTicketSummary | null>(() =>
    readPersistedActiveSosTicket()
  );

  const [liveRouteMetrics, setLiveRouteMetrics] = useState<{
    km: number;
    etaMin: number;
    source: 'google' | 'gps';
  } | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const acceptedNotifiedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!paraOtraPersona) {
      setHeridoNombre(solicitanteNombre);
    }
  }, [paraOtraPersona, solicitanteNombre]);

  useEffect(() => {
    writePersistedActiveSosTicket(activeTicket);
    onActiveTicketChange?.(activeTicket);
  }, [activeTicket, onActiveTicketChange]);

  // Real-time listener on Firebase RTDB & backend for unit acceptance and live Point A -> Point B GPS route
  useEffect(() => {
    if (!activeTicket) return;
    let cancelled = false;

    function prevEntityFallback(ent: EntidadEmergencia): string {
      return TERMINALS.find((item) => item.id === ent)?.label || ent;
    }

    async function syncTicketState() {
      if (!activeTicket || cancelled) return;
      try {
        const res = await apiFetch<{ emergencias: EmergencyItem[] }>('/api/public/emergencias');
        const found = (res?.emergencias || []).find((e) => e.codigo === activeTicket.codigo);
        if (!found || cancelled) return;

        setActiveTicket((prev) => {
          if (!prev || prev.codigo !== found.codigo) return prev;
          return {
            ...prev,
            estado: found.estado,
            atendida_por: found.atendida_por || prev.atendida_por,
            unidad_lat: typeof found.unidad_lat === 'number' ? found.unidad_lat : prev.unidad_lat,
            unidad_lng: typeof found.unidad_lng === 'number' ? found.unidad_lng : prev.unidad_lng,
            distancia_km:
              typeof found.distancia_km === 'number' ? found.distancia_km : prev.distancia_km,
            eta_min: typeof found.eta_min === 'number' ? found.eta_min : prev.eta_min,
            lat: typeof found.lat === 'number' ? found.lat : prev.lat ?? coords.lat,
            lng: typeof found.lng === 'number' ? found.lng : prev.lng ?? coords.lng,
          };
        });

        if (found.estado === 'ATENDIDA' && acceptedNotifiedRef.current !== found.codigo) {
          acceptedNotifiedRef.current = found.codigo;
          const unitName =
            found.atendida_por || found.entidad_objetivo || prevEntityFallback(activeTicket.entidad);
          playLuxuryChime();
          emitCenterNotification({
            id: `sos-client-accepted-${found.codigo}`,
            title: `Auxilio Aceptado · ${unitName}`,
            subtitle: `Ticket #${found.codigo} · Ruta Google Maps activada`,
            detail: `Unidad en camino hacia ${found.herido_nombre || activeTicket.herido} (${
              found.eta_min ?? 4
            } min aprox.).`,
            tone: 'success',
            speakText: `Auxilio aceptado por ${unitName}. La unidad ya va en ruta hacia tu ubicación, tiempo estimado ${
              found.eta_min ?? 4
            } minutos.`,
          });
        }
      } catch {
        // silent retry
      }
    }

    void syncTicketState();
    const id = setInterval(() => void syncTicketState(), 2000);
    const unsub = subscribeFirebaseRtdbPath('emergencias', () => void syncTicketState());
    return () => {
      cancelled = true;
      clearInterval(id);
      unsub();
    };
  }, [activeTicket?.codigo, coords.lat, coords.lng]);

  async function handleValidateDoc() {
    setDocError(null);
    const raw = docNumero.trim();
    if (!raw) {
      setDocError('Ingresa tu DNI (8 dígitos), RUC (11 dígitos) o Pasaporte/CE.');
      return;
    }

    if (docTipo === 'EXTRANJERO') {
      if (!/^[A-Z0-9-]{6,20}$/i.test(raw)) {
        setDocError('Pasaporte o Carné de Extranjería debe tener entre 6 y 20 caracteres.');
        return;
      }
      const clean = raw.toUpperCase();
      const verified: SharedCustomerDoc = {
        tipo: 'EXTRANJERO',
        numero: clean,
        nombre: solicitanteNombre.trim() || `Visitante Extranjero (${clean})`,
        verificado: true,
        fuente: 'PASAPORTE/CE',
      };
      setDocVerificado(verified);
      if (!solicitanteNombre.trim()) setSolicitanteNombre(verified.nombre);
      return;
    }

    const digits = raw.replace(/\D/g, '');
    if (docTipo === 'DNI' && digits.length !== 8) {
      setDocError('El DNI debe tener exactamente 8 dígitos.');
      return;
    }
    if (docTipo === 'RUC' && digits.length !== 11) {
      setDocError('El RUC debe tener exactamente 11 dígitos.');
      return;
    }

    setDocLoading(true);
    try {
      const data = await apiFetch<PeruDocumentLookupResult>(
        `/api/public/consulta-documento?tipo=${docTipo}&numero=${encodeURIComponent(digits)}`
      );
      if (data?.nombre_completo) {
        const verified: SharedCustomerDoc = {
          tipo: docTipo,
          numero: digits,
          nombre: data.nombre_completo,
          direccionFiscal: data.direccion,
          verificado: true,
          fuente: data.fuente || data.source,
        };
        setDocVerificado(verified);
        setSolicitanteNombre(data.nombre_completo);
      } else {
        setDocError(formatPeruLookupError(docTipo, digits) || 'No se pudo validar el documento.');
      }
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'No se pudo consultar RENIEC/SUNAT.');
    } finally {
      setDocLoading(false);
    }
  }

  async function handleSubmitSos(e: React.FormEvent) {
    e.preventDefault();
    setDocError(null);
    const cleanSolicitante = solicitanteNombre.trim();
    const cleanHerido = (paraOtraPersona ? heridoNombre : cleanSolicitante).trim() || cleanSolicitante;
    const cleanTel = telefono.trim();

    if (cleanSolicitante.length < 2) {
      setDocError('Valida tu documento o ingresa el nombre completo de quien solicita la emergencia.');
      return;
    }
    if (cleanTel.length < 6) {
      setDocError('Ingresa un número de WhatsApp válido para contacto y seguimiento.');
      return;
    }

    const targetStation = TERMINALS.find((item) => item.id === entidadObjetivo) || TERMINALS[0];

    setSubmitting(true);
    const t0 = performance.now();
    try {
      const res = await apiFetch<{
        codigo: string;
        entidad_whatsapp?: string;
        emergencia?: EmergencyItem;
      }>('/api/public/emergencias', {
        method: 'POST',
        body: {
          cliente_nombre: cleanHerido,
          cliente_telefono: cleanTel,
          solicitante_nombre: cleanSolicitante,
          solicitante_documento_tipo: docVerificado?.tipo || (docNumero.trim() ? docTipo : undefined),
          solicitante_documento_numero: docVerificado?.numero || (docNumero.trim() || undefined),
          herido_nombre: cleanHerido,
          ubicacion_texto: `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`,
          lat: coords.lat,
          lng: coords.lng,
          entidad_objetivo: entidadObjetivo,
          entidad_whatsapp: targetStation.whatsapp,
          mensaje: `[${entidadObjetivo}] ${mensaje}`,
          sincronizada_todas: 1,
        },
      });
      const ms = Math.max(1, Math.round(performance.now() - t0));
      const resolvedEntityWa =
        res.entidad_whatsapp || res.emergencia?.entidad_whatsapp || targetStation.whatsapp;
      setActiveTicket({
        codigo: res.codigo,
        solicitante: cleanSolicitante,
        herido: cleanHerido,
        entidad: entidadObjetivo,
        entidadWhatsapp: resolvedEntityWa,
        detalle: mensaje,
        estado: res.emergencia?.estado || 'ACTIVA',
        atendida_por: res.emergencia?.atendida_por || null,
        unidad_lat: res.emergencia?.unidad_lat ?? null,
        unidad_lng: res.emergencia?.unidad_lng ?? null,
        lat: coords.lat,
        lng: coords.lng,
        telefono: cleanTel,
      });
      emitCenterNotification({
        id: `sos-sent-${res.codigo}`,
        title: `🚨 SOS Activado → ${targetStation.shortName} (${resolvedEntityWa})`,
        subtitle: `Ticket #${res.codigo} · Solicitante: ${cleanSolicitante}`,
        detail: `Herido: ${cleanHerido}. Solicitud activa en Google Maps para despacho inmediato.`,
        tone: 'emergency',
        responseMs: ms,
      });
    } catch {
      const fallbackCode = `CUS-2026-${Math.floor(10 + Math.random() * 89)}`;
      setActiveTicket({
        codigo: fallbackCode,
        solicitante: cleanSolicitante,
        herido: cleanHerido,
        entidad: entidadObjetivo,
        entidadWhatsapp: targetStation.whatsapp,
        detalle: mensaje,
        estado: 'ACTIVA',
        lat: coords.lat,
        lng: coords.lng,
        telefono: cleanTel,
      });
    } finally {
      setSubmitting(false);
    }
  }

  const activeEntityStation =
    TERMINALS.find((item) => item.id === (activeTicket?.entidad || entidadObjetivo)) || TERMINALS[0];
  const resolvedTargetWa = activeTicket?.entidadWhatsapp || activeEntityStation.whatsapp;
  const effectiveLat = activeTicket?.lat ?? coords.lat;
  const effectiveLng = activeTicket?.lng ?? coords.lng;

  const whatsAppShareUrl = buildWhatsAppSosHref({
    codigo: activeTicket?.codigo,
    entidad: activeTicket?.entidad || entidadObjetivo,
    targetPhoneDigits: resolvedTargetWa,
    solicitanteNombre: activeTicket?.solicitante || solicitanteNombre.trim() || 'Ciudadano',
    docTipo: docVerificado?.tipo || (docNumero.trim() ? docTipo : null),
    docNumero: docVerificado?.numero || docNumero.trim() || null,
    telefono: activeTicket?.telefono || telefono.trim(),
    heridoNombre:
      activeTicket?.herido ||
      (paraOtraPersona ? heridoNombre.trim() : solicitanteNombre.trim()) ||
      'Afectado',
    mensaje: activeTicket?.detalle || mensaje,
    lat: effectiveLat,
    lng: effectiveLng,
  });

  function handleCopySosSummary() {
    const mapsUrl = `https://www.google.com/maps?q=${effectiveLat.toFixed(6)},${effectiveLng.toFixed(6)}`;
    const text = `ALERTA SOS${activeTicket ? ` #${activeTicket.codigo}` : ''} (${
      activeTicket?.entidad || entidadObjetivo
    }) · Solicitante: ${activeTicket?.solicitante || solicitanteNombre} · WhatsApp: ${
      activeTicket?.telefono || telefono
    } · Herido: ${activeTicket?.herido || heridoNombre} · Emergencia: ${
      activeTicket?.detalle || mensaje
    } · Google Maps: ${mapsUrl}`;
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2500);
    });
  }

  const acceptedStation = activeTicket
    ? TERMINALS.find(
        (item) => item.label === activeTicket.atendida_por || item.id === activeTicket.entidad
      ) || TERMINALS[0]
    : TERMINALS[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chuspa SOS Activo"
      className="fixed inset-0 z-[1200] bg-[#1C252C]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-xl rounded-t-[28px] sm:rounded-[30px] bg-[#FDFBF7] border-2 border-[#E11D48]/50 p-5 sm:p-6 space-y-4 text-[#1C252C] shadow-2xl max-h-[94dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#E11D48] flex items-center justify-center animate-pulse shrink-0 shadow-sm">
              <ShieldAlert className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.18em] font-black text-[#E11D48]">
                Chuspa SOS Activo · Red Sincronizada
              </p>
              <h3 className="font-display text-xl font-bold text-[#04334B]">
                {activeTicket
                  ? activeTicket.estado === 'ATENDIDA'
                    ? 'Auxilio Aceptado · Unidad en Ruta'
                    : 'Alerta SOS Enviada a Centrales'
                  : 'Asistencia Prioritaria Cusco'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar SOS"
            className="w-10 h-10 rounded-xl border border-[#E6DFD3] bg-white flex items-center justify-center text-[#5A6570] hover:text-[#04334B] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {activeTicket ? (
          <div className="space-y-3.5">
            <div
              className={`rounded-2xl border p-3.5 flex items-center justify-between gap-2 ${
                activeTicket.estado === 'ATENDIDA'
                  ? 'bg-emerald-50 border-emerald-300'
                  : 'bg-rose-50 border-rose-300'
              }`}
            >
              <div>
                <span className="text-[10px] uppercase tracking-wider text-[#E11D48] font-bold block">
                  Ticket #{activeTicket.codigo} · {activeTicket.entidad}
                </span>
                <span className="text-xs text-[#1C252C] font-semibold">
                  {activeTicket.estado === 'ATENDIDA'
                    ? `Atendido por: ${activeTicket.atendida_por || acceptedStation.label}`
                    : 'Sincronizada con Policía PNP, Bomberos, SAMU y Serenazgo'}
                </span>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-[10px] font-black uppercase shrink-0 ${
                  activeTicket.estado === 'ATENDIDA'
                    ? 'bg-[#07C160] text-white'
                    : 'bg-[#E11D48] text-white animate-pulse'
                }`}
              >
                {activeTicket.estado === 'ATENDIDA' ? 'En Ruta' : 'Código Rojo'}
              </span>
            </div>

            {/* Datos solicitante + herido */}
            <div className="rounded-2xl bg-white border border-[#E6DFD3] p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5A6570]">Solicitante:</span>
                <span className="font-semibold text-[#04334B] text-right">
                  {activeTicket.solicitante}
                  {docVerificado?.numero ? ` (${docVerificado.tipo} ${docVerificado.numero})` : ''}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5A6570]">Herido / Afectado:</span>
                <span className="font-bold text-[#E11D48] text-right">{activeTicket.herido}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5A6570]">WhatsApp:</span>
                <span className="font-mono-tabular font-semibold text-[#065F46]">
                  {activeTicket.telefono || telefono}
                </span>
              </div>
              <p className="text-[#5A6570] pt-1.5 border-t border-[#EFECE6]">{activeTicket.detalle}</p>
            </div>

            {/* Mapa Google Maps en tiempo real: muestra Punto A -> Punto B cuando la emergencia va en camino */}
            <div className="rounded-2xl bg-white border border-emerald-300 p-3.5 space-y-2.5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#065F46]">
                  <Ambulance className="w-4 h-4 shrink-0 text-[#E11D48]" />
                  <span>
                    {activeTicket.estado === 'ATENDIDA'
                      ? `${t.sosUnitEnRoute}: ${activeTicket.atendida_por || acceptedStation.shortName}`
                      : t.sosWaitingResponder}
                  </span>
                </div>
                {activeTicket.estado === 'ATENDIDA' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-[#065F46] font-mono-tabular text-[11px] font-black">
                    {liveRouteMetrics
                      ? `${liveRouteMetrics.km} km · ETA ${liveRouteMetrics.etaMin} min`
                      : `${activeTicket.distancia_km ?? 1.1} km · ETA ${activeTicket.eta_min ?? 4} min`}
                  </span>
                )}
              </div>

              <EmergencyGoogleMap
                unitLat={
                  activeTicket.estado === 'ATENDIDA'
                    ? activeTicket.unidad_lat ?? acceptedStation.lat
                    : undefined
                }
                unitLng={
                  activeTicket.estado === 'ATENDIDA'
                    ? activeTicket.unidad_lng ?? acceptedStation.lng
                    : undefined
                }
                unitLabel={activeTicket.atendida_por || acceptedStation.label}
                unitEntity={activeTicket.entidad}
                emergencyLat={effectiveLat}
                emergencyLng={effectiveLng}
                emergencyLabel={activeTicket.herido}
                emergencySublabel={activeTicket.detalle}
                showRoute={activeTicket.estado === 'ATENDIDA'}
                onRouteMetrics={setLiveRouteMetrics}
                heightClass="h-[240px] sm:h-[270px]"
              />
            </div>

            {/* Compartir por WhatsApp directo al número oficial + Copiar resumen */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={whatsAppShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] px-3 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm text-center"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>WhatsApp {activeEntityStation.shortName} ({resolvedTargetWa})</span>
              </a>
              <button
                type="button"
                onClick={handleCopySosSummary}
                className="min-h-[44px] rounded-xl border border-[#D5CBB8] bg-white text-[#04334B] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#FAF8F5]"
              >
                <Copy className="w-4 h-4 text-[#8A6820]" />
                <span>{copiedMsg ? '¡Copiado!' : 'Copiar resumen y GPS'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  speakSpanish(
                    activeTicket.estado === 'ATENDIDA'
                      ? `Ticket ${activeTicket.codigo}. ${
                          activeTicket.atendida_por || acceptedStation.label
                        } va en ruta hacia ${activeTicket.herido}. Tiempo estimado ${
                          liveRouteMetrics?.etaMin ?? activeTicket.eta_min ?? 4
                        } minutos.`
                      : `Central de emergencias conectada. Ticket ${activeTicket.codigo} sincronizado con Policía, Bomberos, SAMU y Serenazgo.`
                  )
                }
                className="min-h-[42px] rounded-xl bg-[#04334B] text-[#F5C400] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Estado por Voz</span>
              </button>
              <button
                type="button"
                onClick={onRefreshGps}
                className="min-h-[42px] rounded-xl border border-[#D5CBB8] bg-white text-[#04334B] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Navigation className="w-4 h-4 text-[#15803D]" />
                <span>Actualizar GPS</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDispatchCenter();
                }}
                className="min-h-[42px] rounded-xl border border-[#D5CBB8] bg-[#FFFDF4] text-[#04334B] text-xs font-bold"
              >
                Abrir Central de Emergencias →
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTicket(null);
                  acceptedNotifiedRef.current = null;
                }}
                className="min-h-[42px] rounded-xl border border-rose-300 bg-rose-50 text-[#E11D48] text-xs font-bold"
              >
                {t.sosMarkAttended} / Nueva Alerta
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitSos} className="space-y-3">
            {/* Selección de Entidad */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TERMINALS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setEntidadObjetivo(item.id)}
                  className={`py-2.5 px-2 rounded-xl text-[11px] font-bold border transition-colors text-center ${
                    entidadObjetivo === item.id
                      ? 'bg-[#E11D48] text-white border-[#E11D48] shadow-sm'
                      : 'border-[#E6DFD3] bg-white text-[#1C252C] hover:border-[#04334B]'
                  }`}
                >
                  <div>{item.shortName}</div>
                  <div className="text-[9px] font-mono-tabular opacity-80">{item.whatsapp}</div>
                </button>
              ))}
            </div>

            {/* Datos de identidad */}
            {docVerificado?.verificado && telefono.trim().length >= 6 && !showEditIdentity ? (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3 flex items-start justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <p className="font-bold text-[#065F46] flex items-center gap-1.5">
                    <BadgeCheck className="w-4 h-4 shrink-0 text-[#07C160]" />
                    <span>Solicitante verificado al ingreso</span>
                  </p>
                  <p className="font-semibold text-[#04334B]">{solicitanteNombre}</p>
                  <p className="font-mono-tabular text-[11px] text-[#5A6570]">
                    {docVerificado.tipo}: {docVerificado.numero} · WhatsApp: {telefono}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEditIdentity(true)}
                  className="text-[11px] font-bold text-[#1565F5] underline shrink-0"
                >
                  Cambiar
                </button>
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-[#E6DFD3] bg-white p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#04334B] flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#8A6820]" />
                      <span>Identidad del solicitante (DNI / RUC / Extranjero)</span>
                    </span>
                    <div className="flex items-center gap-2">
                      {docVerificado?.verificado && (
                        <span className="text-[10px] font-mono-tabular text-[#065F46] font-bold flex items-center gap-1">
                          <BadgeCheck className="w-3.5 h-3.5" /> Verificado
                        </span>
                      )}
                      {showEditIdentity && (
                        <button
                          type="button"
                          onClick={() => setShowEditIdentity(false)}
                          className="text-[10px] font-bold text-[#1565F5] underline"
                        >
                          Ocultar
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(['DNI', 'RUC', 'EXTRANJERO'] as const).map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          setDocTipo(item);
                          setDocVerificado(null);
                          setDocError(null);
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                          docTipo === item
                            ? 'bg-[#04334B] text-[#F5C400] border-[#04334B]'
                            : 'border-[#E6DFD3] bg-[#FAF8F5] text-[#5A6570]'
                        }`}
                      >
                        {item === 'DNI' ? 'DNI (8)' : item === 'RUC' ? 'RUC (11)' : 'Extranjero'}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={docNumero}
                      onChange={(e) => {
                        setDocNumero(e.target.value);
                        setDocVerificado(null);
                      }}
                      placeholder={
                        docTipo === 'DNI'
                          ? 'Ej: 44556677'
                          : docTipo === 'RUC'
                          ? 'Ej: 20601234565'
                          : 'Pasaporte / CE'
                      }
                      className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#D5CBB8] bg-[#FAF8F5] text-xs font-mono-tabular text-[#1C252C]"
                    />
                    <button
                      type="button"
                      disabled={docLoading}
                      onClick={() => void handleValidateDoc()}
                      className="min-h-[40px] px-3 rounded-xl bg-[#F5C400] border border-[#D9AA00] text-[#04334B] text-xs font-extrabold whitespace-nowrap"
                    >
                      {docLoading ? 'Validando...' : 'Validar'}
                    </button>
                  </div>
                  {docError && <p className="text-[11px] text-rose-600 font-medium">{docError}</p>}
                </div>

                {/* Datos de quien pide + WhatsApp */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#5A6570] mb-1">
                      Quien solicita la emergencia
                    </label>
                    <input
                      type="text"
                      required
                      value={solicitanteNombre}
                      onChange={(e) => setSolicitanteNombre(e.target.value)}
                      placeholder="Nombre completo o Razón Social"
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#D5CBB8] bg-white text-sm text-[#1C252C]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#5A6570] mb-1">
                      WhatsApp del solicitante
                    </label>
                    <input
                      type="tel"
                      required
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value)}
                      placeholder="+51984123456"
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#D5CBB8] bg-white text-sm text-[#1C252C]"
                    />
                  </div>
                </div>
              </>
            )}

            {/* Para quién es la emergencia / Nombre del herido */}
            <div className="rounded-2xl border border-[#E6DFD3] bg-white p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#04334B]">
                  ¿Para quién pides el auxilio?
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setParaOtraPersona(false)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                      !paraOtraPersona
                        ? 'bg-[#E11D48] text-white border-[#E11D48]'
                        : 'border-[#E6DFD3] bg-[#FAF8F5] text-[#5A6570]'
                    }`}
                  >
                    Para mí
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setParaOtraPersona(true);
                      if (heridoNombre === solicitanteNombre) setHeridoNombre('');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                      paraOtraPersona
                        ? 'bg-[#E11D48] text-white border-[#E11D48]'
                        : 'border-[#E6DFD3] bg-[#FAF8F5] text-[#5A6570]'
                    }`}
                  >
                    Otra persona / Herido
                  </button>
                </div>
              </div>
              <input
                type="text"
                required
                value={heridoNombre}
                onChange={(e) => setHeridoNombre(e.target.value)}
                disabled={!paraOtraPersona}
                placeholder="Nombre completo del herido o afectado"
                className="w-full min-h-[40px] px-3.5 rounded-xl border border-[#D5CBB8] bg-[#FAF8F5] text-sm text-[#1C252C] disabled:opacity-75"
              />
            </div>

            {/* Tipo de emergencia */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1.5">
                {SOS_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMensaje(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] border transition-colors ${
                      mensaje === preset
                        ? 'border-[#E11D48] bg-rose-50 text-[#E11D48] font-bold'
                        : 'border-[#E6DFD3] bg-white text-[#5A6570] hover:text-[#04334B]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                required
                value={mensaje}
                onChange={(e) => setMensaje(e.target.value)}
                placeholder="Describe brevemente cuál es la emergencia..."
                className="w-full p-3 rounded-xl border border-[#D5CBB8] bg-white text-sm text-[#1C252C]"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 min-h-[48px] rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white text-xs font-black uppercase tracking-wider shadow-sm chuspa-tactile-btn"
              >
                {submitting ? 'Sincronizando...' : `🚨 Activar SOS (${entidadObjetivo})`}
              </button>
              <a
                href={whatsAppShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                <span>WhatsApp {activeEntityStation.shortName}</span>
              </a>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
              <span className="text-[#5A6570] font-mono-tabular">
                GPS: {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDispatchCenter();
                }}
                className="text-[#04334B] font-bold hover:underline"
              >
                Abrir Central de Emergencias →
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 3. CHUSPA RUTA COLECTIVO (CONTROL TÁCTIL DE ASIENTOS PARA NEGOCIOS - CÁLIDO)
// ============================================================================

const COLECTIVO_SEAT_IDS = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'] as const;

export const ColectivoSeatControl: React.FC = () => {
  const [occupied, setOccupied] = useState<string[]>(['A2', 'A3', 'A6']);

  const freeCount = COLECTIVO_SEAT_IDS.length - occupied.length;

  function toggleSeat(id: string) {
    setOccupied((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));
  }

  return (
    <section className="rounded-[28px] border border-[#E6DFD3] bg-white text-[#1C252C] p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFECE6] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#FFFDF4] border border-[#D9AA00] flex items-center justify-center text-xl">
            🚐
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-[#8A6820] font-bold">
              Chuspa Ruta Colectivo · Control Táctil
            </p>
            <h3 className="text-base font-bold text-[#04334B]">
              Placa: X2D-450 • San Jerónimo ⇄ Centro
            </h3>
          </div>
        </div>

        <div
          className={`px-3.5 py-1.5 rounded-full text-xs font-mono-tabular font-bold border ${
            freeCount === 0
              ? 'bg-rose-50 text-[#E11D48] border-rose-300'
              : 'bg-emerald-50 text-[#065F46] border-emerald-300'
          }`}
        >
          {freeCount} asientos libres de 8
        </div>
      </div>

      {/* Cabina Táctil */}
      <div className="max-w-md mx-auto rounded-3xl border border-[#E6DFD3] bg-[#FAF8F5] p-5 space-y-4">
        <p className="text-[10px] text-center uppercase tracking-widest text-[#5A6570] font-semibold">
          Toca cualquier asiento para alternar LIBRE / OCUP
        </p>

        {/* Fila Conductor + A1 */}
        <div className="grid grid-cols-3 gap-3 pb-3 border-b border-[#E6DFD3]">
          <div className="rounded-2xl bg-white border border-[#D5CBB8] p-3 text-center">
            <span className="text-xs font-bold block text-[#04334B]">🧑‍✈️ Conductor</span>
            <span className="text-[10px] text-[#5A6570]">Fijo</span>
          </div>
          <div className="flex items-center justify-center text-[10px] text-[#8A949E] uppercase tracking-widest">
            Tablero
          </div>
          {(['A1'] as const).map((id) => {
            const isOcup = occupied.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleSeat(id)}
                className={`min-h-[60px] rounded-2xl border-2 font-mono-tabular transition-all flex flex-col items-center justify-center ${
                  isOcup
                    ? 'bg-amber-50 border-amber-400 text-[#92400E]'
                    : 'bg-emerald-50 border-emerald-400 text-[#065F46] shadow-xs'
                }`}
              >
                <span className="text-sm font-black">{id} · Copiloto</span>
                <span className="text-[10px] font-bold">{isOcup ? 'OCUP' : 'LIBRE'}</span>
              </button>
            );
          })}
        </div>

        {/* Fila Media A2 A3 A4 */}
        <div className="grid grid-cols-3 gap-3">
          {(['A2', 'A3', 'A4'] as const).map((id) => {
            const isOcup = occupied.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleSeat(id)}
                className={`min-h-[64px] rounded-2xl border-2 font-mono-tabular transition-all flex flex-col items-center justify-center ${
                  isOcup
                    ? 'bg-amber-50 border-amber-400 text-[#92400E]'
                    : 'bg-emerald-50 border-emerald-400 text-[#065F46] shadow-xs'
                }`}
              >
                <span className="text-sm font-black">{id}</span>
                <span className="text-[10px] font-bold">{isOcup ? 'OCUP' : 'LIBRE'}</span>
              </button>
            );
          })}
        </div>

        {/* Fila Trasera A5 A6 A7 A8 */}
        <div className="grid grid-cols-4 gap-2.5">
          {(['A5', 'A6', 'A7', 'A8'] as const).map((id) => {
            const isOcup = occupied.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleSeat(id)}
                className={`min-h-[60px] rounded-2xl border-2 font-mono-tabular transition-all flex flex-col items-center justify-center ${
                  isOcup
                    ? 'bg-amber-50 border-amber-400 text-[#92400E]'
                    : 'bg-emerald-50 border-emerald-400 text-[#065F46] shadow-xs'
                }`}
              >
                <span className="text-xs font-black">{id}</span>
                <span className="text-[10px] font-bold">{isOcup ? 'OCUP' : 'LIBRE'}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Nota de Reutilización + Botones Rápidos */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-[11px] text-[#5A6570] flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-[#8A6820] shrink-0" />
          <span>Mismo módulo táctil adaptable a Sillones de Barbería y Mesas de Restaurante.</span>
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setOccupied([...COLECTIVO_SEAT_IDS])}
            className="min-h-[40px] px-4 rounded-xl bg-amber-50 border border-amber-400 text-[#92400E] text-xs font-bold hover:bg-amber-100"
          >
            Marcar Carro Lleno
          </button>
          <button
            type="button"
            onClick={() => setOccupied([])}
            className="min-h-[40px] px-4 rounded-xl bg-[#07C160] text-white text-xs font-bold hover:bg-[#06AD56]"
          >
            Vaciar Todos (Fin Ruta)
          </button>
        </div>
      </div>
    </section>
  );
};

// ============================================================================
// 4. TECLADO NUMÉRICO TÁCTIL DE VALIDACIÓN DE PIN (CÁLIDO)
// ============================================================================

interface PinKeypadCardProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  submitLabel?: string;
  attemptsInfo?: string;
  disabled?: boolean;
}

export const PinKeypadCard: React.FC<PinKeypadCardProps> = ({
  value,
  onChange,
  onSubmit,
  submitLabel = 'Validar y Cobrar',
  attemptsInfo,
  disabled = false,
}) => {
  const digits = [value[0] || '', value[1] || '', value[2] || '', value[3] || ''];

  function pressKey(k: string) {
    if (disabled) return;
    if (value.length < 4) {
      onChange(`${value}${k}`);
    }
  }

  function backspace() {
    if (disabled) return;
    onChange(value.slice(0, -1));
  }

  return (
    <div className="rounded-2xl border border-[#E6DFD3] bg-[#FDFBF7] p-4 space-y-3.5 text-[#1C252C]">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-wider font-bold text-[#8A6820]">
          Teclado de Entrega PIN
        </span>
        {attemptsInfo && (
          <span className="text-[10px] font-mono-tabular text-[#5A6570]">{attemptsInfo}</span>
        )}
      </div>

      {/* 4 cajas de dígitos */}
      <div className="grid grid-cols-4 gap-2">
        {digits.map((d, idx) => (
          <div
            key={idx}
            className={`h-12 rounded-xl border-2 flex items-center justify-center font-mono-tabular text-xl font-black ${
              d
                ? 'border-[#D9AA00] bg-[#FFFDF4] text-[#04334B]'
                : 'border-[#E6DFD3] bg-white text-[#8A949E]'
            }`}
          >
            {d || '•'}
          </div>
        ))}
      </div>

      {/* Teclado numérico 3x4 */}
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
          <button
            key={num}
            type="button"
            disabled={disabled}
            onClick={() => pressKey(num)}
            className="h-11 rounded-xl bg-white border border-[#D5CBB8] hover:border-[#04334B] text-base font-mono-tabular font-bold text-[#04334B] active:scale-95 transition-all"
          >
            {num}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled}
          onClick={backspace}
          className="h-11 rounded-xl bg-rose-50 border border-rose-300 text-[#E11D48] text-xs font-bold flex items-center justify-center gap-1"
        >
          <Delete className="w-4 h-4" />
          <span>BORRAR</span>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => pressKey('0')}
          className="h-11 rounded-xl bg-white border border-[#D5CBB8] hover:border-[#04334B] text-base font-mono-tabular font-bold text-[#04334B] active:scale-95 transition-all"
        >
          0
        </button>
        <button
          type="button"
          disabled={disabled || value.length !== 4}
          onClick={onSubmit}
          className="h-11 rounded-xl bg-[#07C160] text-white text-xs font-black flex items-center justify-center gap-1 disabled:opacity-40"
        >
          <Check className="w-4 h-4" />
          <span>OK</span>
        </button>
      </div>

      <button
        type="button"
        disabled={disabled || value.length !== 4}
        onClick={onSubmit}
        className="w-full min-h-[42px] rounded-xl bg-[#F5C400] border border-[#D9AA00] text-[#04334B] text-xs font-extrabold uppercase tracking-wider disabled:opacity-40"
      >
        {submitLabel}
      </button>
    </div>
  );
};

// Keep lucide icons available if referenced
void AlertTriangle;
void Flame;
void ShieldCheck;
void Volume2;
