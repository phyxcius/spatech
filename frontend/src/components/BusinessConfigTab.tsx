import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Building2,
  CarFront,
  CheckCircle2,
  Clock,
  Code2,
  CreditCard,
  Eye,
  EyeOff,
  FileCheck2,
  KeyRound,
  MapPin,
  Plus,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { buildClientTappPreset } from '../lib/firebaseRtdb.ts';
import {
  formatPeruLookupError,
  type PeruDocumentLookupResult,
} from '../lib/peruDocs.ts';
import {
  BUSINESS_CATEGORIES,
  formatSoles,
  RUBRO_LABELS,
  SALE_MODALITIES,
  type AiBusinessPanelSchema,
  type MetodoPago,
  type OficioNormalizado,
  type Rubro,
  type TappIntegrationPreset,
  type TappProveedorAcceso,
  type TappTipoId,
} from '../types.ts';
import { buildClientFallbackPanelForRubro } from '../lib/aiPanelBuilder.ts';
import { mapOficioAtributosToCampos } from '../lib/oficiosUniversal.ts';
import { AiBusinessBuilder } from './AiBusinessBuilder.tsx';
import { CuscoGeoMap } from './CuscoGeoMap.tsx';
import { OficioAutocomplete } from './OficioAutocomplete.tsx';

export interface BusinessConfigResumen {
  negocio: {
    id: number;
    codigo: string;
    rubro: Rubro;
    nombre: string;
    telefono?: string;
    descripcion?: string;
    zona: string;
    lat?: number;
    lng?: number;
    en_linea: boolean;
    horario_apertura?: string;
    horario_cierre?: string;
    abierto_24h?: boolean | number;
    metodos_pago_aceptados?: string;
    auto_aceptar_pedidos?: boolean | number;
    alerta_voz_activa?: boolean | number;
    tarifa_minima_centavos?: number;
    radio_cobertura_km?: number;
    tipo_persona?: 'NATURAL' | 'JURIDICA';
    documento_tipo?: 'DNI' | 'RUC';
    documento_numero?: string;
    razon_social?: string;
    tipo_negocio?: string;
    macro_categoria?: string;
    oficio_especifico?: string;
    oficio_id?: string;
    modalidades_venta?: string[];
    panel_ia?: AiBusinessPanelSchema | null;
    mp_public_key?: string;
    mp_yape_configurado?: boolean;
    mp_access_token_masked?: string;
    yape_numero?: string;
    plin_numero?: string;
    banco_nombre?: string;
    banco_titular?: string;
    banco_cuenta?: string;
    banco_cci?: string;
    tapp_id?: string;
    tapp_tipo_id?: TappTipoId;
    tapp_verificado_bcrp?: boolean;
    tapp_proveedor_acceso?: TappProveedorAcceso;
    tapp_configurado?: boolean;
    tapp_api_key_masked?: string;
    tapp_integration?: TappIntegrationPreset | null;
  };
  servicios: Array<{
    id: number;
    nombre: string;
    descripcion?: string;
    precio_centavos: number;
    unidad_medida?: string;
    atributos?: Record<string, string> | null;
    stock: number;
    disponible: number;
  }>;
  unidades: Array<{
    id: number;
    conductor_nombre: string;
    placa: string;
    modelo: string;
    color?: string;
    tarifa_base_centavos?: number;
    tarifa_km_centavos?: number;
    estado: string;
    certificada: number;
  }>;
  tasas: Array<{
    id: number;
    moneda_origen: string;
    moneda_destino: string;
    tasa_compra: number;
    tasa_venta: number;
    disponible?: number;
  }>;
  facturacion_apisperu_activa?: boolean;
}

interface BusinessConfigTabProps {
  negocioId: number;
  token: string;
  resumen: BusinessConfigResumen;
  onRefresh: () => Promise<void>;
  onFeedback: (msg: { type: 'ok' | 'err'; text: string }) => void;
}

const ALL_PAYMENTS: MetodoPago[] = ['Yape', 'Plin', 'TAPP', 'Efectivo', 'Tarjeta'];

export const BusinessConfigTab: React.FC<BusinessConfigTabProps> = ({
  negocioId,
  token,
  resumen,
  onRefresh,
  onFeedback,
}) => {
  const n = resumen.negocio;

  const [nombre, setNombre] = useState(n.nombre);
  const [telefono, setTelefono] = useState(n.telefono || '+51984000000');
  const [zona, setZona] = useState(n.zona || 'Centro Histórico, Cusco');
  const [descripcion, setDescripcion] = useState(n.descripcion || '');
  const [lat, setLat] = useState(String(n.lat ?? -13.5167));
  const [lng, setLng] = useState(String(n.lng ?? -71.9788));
  const [enLinea, setEnLinea] = useState(Boolean(n.en_linea));
  const [horarioApertura, setHorarioApertura] = useState(n.horario_apertura || '07:00');
  const [horarioCierre, setHorarioCierre] = useState(n.horario_cierre || '22:30');
  const [abierto24h, setAbierto24h] = useState(Boolean(n.abierto_24h));
  const [pagos, setPagos] = useState<string[]>(() =>
    (n.metodos_pago_aceptados || 'Yape,Plin,Efectivo,Tarjeta')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const [autoAceptar, setAutoAceptar] = useState(Boolean(n.auto_aceptar_pedidos));
  const [alertaVoz, setAlertaVoz] = useState(n.alerta_voz_activa !== false && n.alerta_voz_activa !== 0);
  const [tarifaMinSoles, setTarifaMinSoles] = useState(
    String(((n.tarifa_minima_centavos ?? 600) / 100).toFixed(2))
  );
  const [radioKm, setRadioKm] = useState(String(n.radio_cobertura_km ?? 8));
  const [tipoPersona, setTipoPersona] = useState<'NATURAL' | 'JURIDICA'>(
    n.tipo_persona || (n.documento_tipo === 'DNI' ? 'NATURAL' : 'JURIDICA')
  );
  const [documentoNumero, setDocumentoNumero] = useState(n.documento_numero || '');
  const [razonSocial, setRazonSocial] = useState(n.razon_social || '');
  const [tipoNegocio, setTipoNegocio] = useState(n.tipo_negocio || BUSINESS_CATEGORIES[0]);
  const [macroCategoria, setMacroCategoria] = useState(n.macro_categoria || n.panel_ia?.macro_categoria || '');
  const [oficioEspecifico, setOficioEspecifico] = useState(
    n.oficio_especifico || n.panel_ia?.oficio_especifico || n.tipo_negocio || ''
  );
  const [oficioId, setOficioId] = useState(n.oficio_id || n.panel_ia?.oficio_id || '');
  const [selectedOficio, setSelectedOficio] = useState<OficioNormalizado | null>(null);
  const [modalidadesVenta, setModalidadesVenta] = useState<string[]>(() =>
    Array.isArray(n.modalidades_venta) && n.modalidades_venta.length > 0
      ? n.modalidades_venta
      : ['Unidad']
  );
  const [panelIa, setPanelIa] = useState<AiBusinessPanelSchema | null>(n.panel_ia || null);
  const [mpPublicKey, setMpPublicKey] = useState(n.mp_public_key || '');
  const [mpAccessTokenInput, setMpAccessTokenInput] = useState('');
  const [showAccessToken, setShowAccessToken] = useState(false);
  const [clearMpAccessToken, setClearMpAccessToken] = useState(false);
  const [yapeNumero, setYapeNumero] = useState(n.yape_numero || '');
  const [plinNumero, setPlinNumero] = useState(n.plin_numero || '');
  const [bancoNombre, setBancoNombre] = useState(n.banco_nombre || '');
  const [bancoTitular, setBancoTitular] = useState(n.banco_titular || '');
  const [bancoCuenta, setBancoCuenta] = useState(n.banco_cuenta || '');
  const [bancoCci, setBancoCci] = useState(n.banco_cci || '');
  const [tappId, setTappId] = useState(n.tapp_id || '');
  const [tappTipoId, setTappTipoId] = useState<TappTipoId>(n.tapp_tipo_id || 'alias');
  const [tappVerificadoBcrp, setTappVerificadoBcrp] = useState(Boolean(n.tapp_verificado_bcrp));
  const [tappProveedorAcceso, setTappProveedorAcceso] = useState<TappProveedorAcceso>(
    n.tapp_proveedor_acceso || 'gmoney'
  );
  const [tappApiKeyInput, setTappApiKeyInput] = useState('');
  const [showTappApiKey, setShowTappApiKey] = useState(false);
  const [clearTappApiKey, setClearTappApiKey] = useState(false);
  const [tappPresetPreview, setTappPresetPreview] = useState<TappIntegrationPreset | null>(
    n.tapp_integration || null
  );
  const [showTappPresetJson, setShowTappPresetJson] = useState(false);
  const [docLookupLoading, setDocLookupLoading] = useState(false);
  const [docVerified, setDocVerified] = useState<PeruDocumentLookupResult | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  // Cambio de PIN
  const [pinActual, setPinActual] = useState('');
  const [pinNuevo, setPinNuevo] = useState('');

  // Nueva unidad de taxi (TRANSPORTE)
  const [uConductor, setUConductor] = useState('');
  const [uPlaca, setUPlaca] = useState('');
  const [uModelo, setUModelo] = useState('');
  const [uColor, setUColor] = useState('Plata');
  const [uBaseSoles, setUBaseSoles] = useState('6.00');
  const [uKmSoles, setUKmSoles] = useState('2.20');

  // Nueva divisa (CASA_CAMBIO)
  const [fxMoneda, setFxMoneda] = useState('USD');
  const [fxCompra, setFxCompra] = useState('3.720');
  const [fxVenta, setFxVenta] = useState('3.760');

  useEffect(() => {
    setNombre(n.nombre);
    setTelefono(n.telefono || '+51984000000');
    setZona(n.zona || 'Centro Histórico, Cusco');
    setDescripcion(n.descripcion || '');
    setLat(String(n.lat ?? -13.5167));
    setLng(String(n.lng ?? -71.9788));
    setEnLinea(Boolean(n.en_linea));
    setHorarioApertura(n.horario_apertura || '07:00');
    setHorarioCierre(n.horario_cierre || '22:30');
    setAbierto24h(Boolean(n.abierto_24h));
    setPagos(
      (n.metodos_pago_aceptados || 'Yape,Plin,Efectivo,Tarjeta')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    setAutoAceptar(Boolean(n.auto_aceptar_pedidos));
    setAlertaVoz(n.alerta_voz_activa !== false && n.alerta_voz_activa !== 0);
    setTarifaMinSoles(String(((n.tarifa_minima_centavos ?? 600) / 100).toFixed(2)));
    setRadioKm(String(n.radio_cobertura_km ?? 8));
    setTipoPersona(n.tipo_persona || (n.documento_tipo === 'DNI' ? 'NATURAL' : 'JURIDICA'));
    setDocumentoNumero(n.documento_numero || '');
    setRazonSocial(n.razon_social || '');
    setTipoNegocio(n.tipo_negocio || BUSINESS_CATEGORIES[0]);
    setMacroCategoria(n.macro_categoria || n.panel_ia?.macro_categoria || '');
    setOficioEspecifico(
      n.oficio_especifico || n.panel_ia?.oficio_especifico || n.tipo_negocio || ''
    );
    setOficioId(n.oficio_id || n.panel_ia?.oficio_id || '');
    setModalidadesVenta(
      Array.isArray(n.modalidades_venta) && n.modalidades_venta.length > 0
        ? n.modalidades_venta
        : ['Unidad']
    );
    setPanelIa(n.panel_ia || null);
    setMpPublicKey(n.mp_public_key || '');
    setMpAccessTokenInput('');
    setClearMpAccessToken(false);
    setYapeNumero(n.yape_numero || '');
    setPlinNumero(n.plin_numero || '');
    setBancoNombre(n.banco_nombre || '');
    setBancoTitular(n.banco_titular || '');
    setBancoCuenta(n.banco_cuenta || '');
    setBancoCci(n.banco_cci || '');
    setTappId(n.tapp_id || '');
    setTappTipoId(n.tapp_tipo_id || 'alias');
    setTappVerificadoBcrp(Boolean(n.tapp_verificado_bcrp));
    setTappProveedorAcceso(n.tapp_proveedor_acceso || 'gmoney');
    setTappApiKeyInput('');
    setClearTappApiKey(false);
    setTappPresetPreview(n.tapp_integration || null);
  }, [n.id, n.nombre, n.zona, n.en_linea, n.horario_apertura, n.horario_cierre, n.tapp_id]);

  function togglePago(p: MetodoPago) {
    setPagos((prev) => {
      if (prev.includes(p)) {
        return prev.length > 1 ? prev.filter((x) => x !== p) : prev;
      }
      return [...prev, p];
    });
  }

  function toggleModalidad(mod: string) {
    setModalidadesVenta((prev) => {
      if (prev.includes(mod)) {
        return prev.length > 1 ? prev.filter((x) => x !== mod) : prev;
      }
      return [...prev, mod];
    });
  }

  async function handleLookupBusinessDoc() {
    const docTipo = tipoPersona === 'NATURAL' ? 'DNI' : 'RUC';
    const clean = documentoNumero.replace(/\D/g, '');
    if (!clean) {
      onFeedback({ type: 'err', text: `Ingresa el ${docTipo} para validar con RENIEC/SUNAT.` });
      return;
    }
    setDocLookupLoading(true);
    try {
      const res = await apiFetch<PeruDocumentLookupResult>(
        `/api/public/consulta-documento?tipo=${docTipo}&numero=${encodeURIComponent(clean)}`
      );
      setDocVerified(res);
      if (res.nombre_completo) {
        setRazonSocial(res.nombre_completo);
        if (!nombre.trim()) setNombre(res.nombre_completo);
      }
      onFeedback({
        type: 'ok',
        text: `${res.tipo} ${res.numero} verificado (${res.fuente}): ${res.nombre_completo}`,
      });
    } catch (err) {
      setDocVerified(null);
      onFeedback({ type: 'err', text: formatPeruLookupError(err) });
    } finally {
      setDocLookupLoading(false);
    }
  }

  function detectGpsForBiz() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(5));
        setLng(pos.coords.longitude.toFixed(5));
      },
      () => onFeedback({ type: 'err', text: 'No se pudo obtener el GPS del navegador.' }),
      { timeout: 6000 }
    );
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    const docTipo = tipoPersona === 'NATURAL' ? 'DNI' : 'RUC';
    try {
      await apiFetch(`/api/negocio/${negocioId}/configuracion`, {
        method: 'PUT',
        body: {
          nombre,
          telefono,
          zona,
          descripcion,
          lat: Number(lat) || -13.5167,
          lng: Number(lng) || -71.9788,
          en_linea: enLinea,
          horario_apertura: horarioApertura,
          horario_cierre: horarioCierre,
          abierto_24h: abierto24h,
          metodos_pago_aceptados: pagos.join(','),
          auto_aceptar_pedidos: autoAceptar,
          alerta_voz_activa: alertaVoz,
          tarifa_minima_centavos: Math.max(100, Math.round((Number(tarifaMinSoles) || 6) * 100)),
          radio_cobertura_km: Math.max(1, Math.min(80, Number(radioKm) || 8)),
          tipo_persona: tipoPersona,
          documento_tipo: docTipo,
          documento_numero: documentoNumero.replace(/\D/g, ''),
          razon_social: razonSocial,
          tipo_negocio: tipoNegocio,
          macro_categoria: macroCategoria.trim() || panelIa?.macro_categoria || undefined,
          oficio_especifico:
            oficioEspecifico.trim() || panelIa?.oficio_especifico || tipoNegocio,
          oficio_id: oficioId.trim() || panelIa?.oficio_id || undefined,
          modalidades_venta: modalidadesVenta,
          panel_ia: panelIa || undefined,
          mp_public_key: mpPublicKey.trim(),
          ...(clearMpAccessToken
            ? { mp_access_token: '' }
            : mpAccessTokenInput.trim()
            ? { mp_access_token: mpAccessTokenInput.trim() }
            : {}),
          yape_numero: yapeNumero.trim(),
          plin_numero: plinNumero.trim(),
          banco_nombre: bancoNombre.trim(),
          banco_titular: bancoTitular.trim(),
          banco_cuenta: bancoCuenta.trim(),
          banco_cci: bancoCci.trim(),
          tapp_id: tappId.trim(),
          tapp_tipo_id: tappTipoId,
          tapp_verificado_bcrp: tappVerificadoBcrp,
          tapp_proveedor_acceso: tappProveedorAcceso,
          ...(clearTappApiKey
            ? { tapp_proveedor_api_key: '' }
            : tappApiKeyInput.trim()
            ? { tapp_proveedor_api_key: tappApiKeyInput.trim() }
            : {}),
        },
        token,
      });
      setMpAccessTokenInput('');
      setClearMpAccessToken(false);
      setTappApiKeyInput('');
      setClearTappApiKey(false);
      onFeedback({ type: 'ok', text: 'Configuración del panel guardada y sincronizada en vivo.' });
      await onRefresh();
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar la configuración',
      });
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleChangePin(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(`/api/negocio/${negocioId}/pin`, {
        method: 'PUT',
        body: { pin_actual: pinActual, pin_nuevo: pinNuevo },
        token,
      });
      setPinActual('');
      setPinNuevo('');
      onFeedback({ type: 'ok', text: 'PIN de seguridad del panel actualizado correctamente.' });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error actualizando el PIN',
      });
    }
  }

  async function handleAddUnit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(`/api/negocio/${negocioId}/unidades`, {
        method: 'POST',
        body: {
          conductor_nombre: uConductor,
          placa: uPlaca,
          modelo: uModelo,
          color: uColor,
          tarifa_base_centavos: Math.round((Number(uBaseSoles) || 6) * 100),
          tarifa_km_centavos: Math.round((Number(uKmSoles) || 2.2) * 100),
        },
        token,
      });
      setUConductor('');
      setUPlaca('');
      setUModelo('');
      onFeedback({ type: 'ok', text: 'Unidad vehicular añadida a tu flota activa.' });
      await onRefresh();
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error registrando unidad',
      });
    }
  }

  async function handleUnitPatch(
    unidadId: number,
    patch: { estado?: string; tarifa_base_centavos?: number; tarifa_km_centavos?: number }
  ) {
    try {
      await apiFetch(`/api/negocio/${negocioId}/unidades/${unidadId}`, {
        method: 'PATCH',
        body: patch,
        token,
      });
      onFeedback({ type: 'ok', text: 'Unidad actualizada.' });
      await onRefresh();
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo actualizar la unidad',
      });
    }
  }

  async function handleDeleteUnit(unidadId: number) {
    try {
      await apiFetch(`/api/negocio/${negocioId}/unidades/${unidadId}`, {
        method: 'DELETE',
        token,
      });
      onFeedback({ type: 'ok', text: 'Unidad retirada del panel.' });
      await onRefresh();
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la unidad',
      });
    }
  }

  async function handleServiceToggle(servicioId: number, currentDisponible: number) {
    try {
      await apiFetch(`/api/negocio/${negocioId}/servicios/${servicioId}`, {
        method: 'PATCH',
        body: { disponible: currentDisponible !== 1 },
        token,
      });
      onFeedback({ type: 'ok', text: 'Disponibilidad de producto/servicio actualizada.' });
      await onRefresh();
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error actualizando servicio',
      });
    }
  }

  async function handleServicePriceDelta(servicioId: number, currentCentavos: number, deltaCentavos: number) {
    const next = Math.max(100, currentCentavos + deltaCentavos);
    try {
      await apiFetch(`/api/negocio/${negocioId}/servicios/${servicioId}`, {
        method: 'PATCH',
        body: { precio_centavos: next },
        token,
      });
      onFeedback({ type: 'ok', text: `Precio actualizado a ${formatSoles(next)}.` });
      await onRefresh();
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error actualizando precio',
      });
    }
  }

  async function handleDeleteService(servicioId: number) {
    try {
      await apiFetch(`/api/negocio/${negocioId}/servicios/${servicioId}`, {
        method: 'DELETE',
        token,
      });
      onFeedback({ type: 'ok', text: 'Ítem eliminado del catálogo.' });
      await onRefresh();
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo eliminar el ítem',
      });
    }
  }

  async function handleAddFxPair(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(`/api/negocio/${negocioId}/divisas`, {
        method: 'POST',
        body: {
          moneda_origen: fxMoneda,
          tasa_compra: Number(fxCompra),
          tasa_venta: Number(fxVenta),
        },
        token,
      });
      onFeedback({ type: 'ok', text: `Par ${fxMoneda.toUpperCase()}/PEN configurado.` });
      await onRefresh();
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error guardando divisa',
      });
    }
  }

  const mapLat = Number(lat) || -13.5167;
  const mapLng = Number(lng) || -71.9788;
  const mergedModalities = Array.from(
    new Set([...(panelIa?.unidades_medida || []), ...modalidadesVenta, ...SALE_MODALITIES])
  );

  return (
    <div className="space-y-6">
      <AiBusinessBuilder
        nombreComercial={nombre}
        zona={zona}
        value={panelIa}
        onChange={(schema) => {
          setPanelIa(schema);
          setTipoNegocio(schema.rubro_titulo);
          if (schema.unidades_medida.length > 0) {
            setModalidadesVenta(schema.unidades_medida);
          }
        }}
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Formulario Principal de Configuración del Panel del Negocio */}
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-7 chuspa-paper-card p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Settings className="w-5 h-5 text-[#8C7330] dark:text-[#C8AE5E]" />
              <div>
                <h2 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  Configuración del Panel ({RUBRO_LABELS[n.rubro]})
                </h2>
                <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">
                  Personaliza tu perfil público, horarios de apertura, ubicación GPS, voz y tarifas
                </p>
              </div>
            </div>
            <label className="min-h-[40px] px-3 rounded-xl border border-[#16A34A]/35 bg-[#16A34A]/10 text-xs font-bold text-[#16A34A] dark:text-[#4ADE80] flex items-center gap-2 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={enLinea}
                onChange={(e) => setEnLinea(e.target.checked)}
                className="accent-[#16A34A]"
              />
              <span>{enLinea ? 'En Línea ●' : 'Pausado'}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                Nombre comercial público
              </label>
              <input
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                WhatsApp / Teléfono de contacto
              </label>
              <input
                type="tel"
                required
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
              Dirección o zona en Cusco
            </label>
            <input
              type="text"
              required
              value={zona}
              onChange={(e) => setZona(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
            />
          </div>

          {/* Identidad Tributaria SUNAT / RENIEC + Categoría y Modalidades de Venta */}
          <div className="chuspa-cream-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                Identidad RUC / DNI (SUNAT & RENIEC) y Categoría
              </span>
              {docVerified?.validado && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16A34A] dark:text-[#4ADE80]">
                  <BadgeCheck className="w-3.5 h-3.5" /> {docVerified.tipo} Verificado
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Tipo de Persona
                </label>
                <select
                  value={tipoPersona}
                  onChange={(e) => {
                    setTipoPersona(e.target.value as 'NATURAL' | 'JURIDICA');
                    setDocVerified(null);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9]"
                >
                  <option value="JURIDICA">Persona Jurídica (RUC 11 dígitos)</option>
                  <option value="NATURAL">Persona Natural (DNI 8 dígitos)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  {tipoPersona === 'NATURAL' ? 'Número de DNI' : 'Número de RUC'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={tipoPersona === 'NATURAL' ? 8 : 11}
                    value={documentoNumero}
                    onChange={(e) => {
                      setDocumentoNumero(e.target.value.replace(/\D/g, ''));
                      setDocVerified(null);
                    }}
                    placeholder={tipoPersona === 'NATURAL' ? '44556677' : '20601234561'}
                    className="flex-1 min-h-[44px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                  />
                  <button
                    type="button"
                    onClick={handleLookupBusinessDoc}
                    disabled={docLookupLoading}
                    className="min-h-[44px] px-3 rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-xs font-bold whitespace-nowrap chuspa-tactile-btn"
                  >
                    {docLookupLoading ? 'Validando...' : 'Validar'}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Razón Social / Titular SUNAT-RENIEC
                </label>
                <input
                  type="text"
                  value={razonSocial}
                  onChange={(e) => setRazonSocial(e.target.value)}
                  placeholder="Razón social o nombres completos"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
              <div>
                <OficioAutocomplete
                  value={oficioEspecifico || tipoNegocio}
                  selectedOficio={selectedOficio}
                  label="Categoría u Oficio Universal (cualquier oficio o profesión)"
                  placeholder="Busca o crea tu oficio (ej: Sastre, Gasfitero, Pintor, Carpintero...)"
                  onSelectOficio={(oficio) => {
                    setSelectedOficio(oficio);
                    setTipoNegocio(oficio.nombre_oficial);
                    setOficioEspecifico(oficio.nombre_oficial);
                    setMacroCategoria(oficio.macro_categoria);
                    setOficioId(oficio.oficio_id);
                    if (oficio.modalidades_disponibles.length > 0) {
                      setModalidadesVenta((prev) =>
                        Array.from(new Set([...oficio.modalidades_disponibles, ...prev])).slice(0, 10)
                      );
                    }
                    const autoPanel = buildClientFallbackPanelForRubro({
                      rubro_usuario: oficio.nombre_oficial,
                      nombre,
                    });
                    setPanelIa((prev) => ({
                      ...(prev || autoPanel),
                      rubro_usuario: oficio.nombre_oficial,
                      rubro_titulo: oficio.nombre_oficial,
                      macro_categoria: oficio.macro_categoria,
                      oficio_especifico: oficio.nombre_oficial,
                      oficio_id: oficio.oficio_id,
                      sinonimos: oficio.sinonimos,
                      tipo_tarifa_sugerida: oficio.tipo_tarifa_sugerida,
                      campos_especificos:
                        oficio.atributos_clave.length > 0
                          ? mapOficioAtributosToCampos(oficio.atributos_clave)
                          : (prev || autoPanel).campos_especificos,
                    }));
                  }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4]">
                Modalidades de Venta (Unidades, Kilos, Metros, Pulgadas, Pies, Litros, Amperios, m³, etc.)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {mergedModalities.map((mod) => {
                  const active = modalidadesVenta.includes(mod);
                  return (
                    <button
                      key={mod}
                      type="button"
                      onClick={() => toggleModalidad(mod)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-[#16A34A] text-white border-[#16A34A]'
                          : 'border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-[#4F5B69] dark:text-[#B8B2A4]'
                      }`}
                    >
                      {mod}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
              Descripción visible para el agente de voz y clientes
            </label>
            <textarea
              rows={2}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9]"
            />
          </div>

          {/* Coordenadas GPS + Mapa Real Google Maps */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Latitud GPS
                </label>
                <input
                  type="number"
                  step="0.00001"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Longitud GPS
                </label>
                <input
                  type="number"
                  step="0.00001"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
              <button
                type="button"
                onClick={detectGpsForBiz}
                className="min-h-[44px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E] flex items-center justify-center gap-1.5"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Usar GPS actual</span>
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden border border-[#E2D9C6] dark:border-[#243227]">
              <CuscoGeoMap
                mode="MARKET"
                userLat={mapLat}
                userLng={mapLng}
                originLabel={nombre || 'Mi Local'}
                pins={[
                  {
                    id: `cfg-biz-${negocioId}`,
                    lat: mapLat,
                    lng: mapLng,
                    priceText: panelIa?.rubro_titulo || RUBRO_LABELS[n.rubro],
                    sublabel: zona,
                    detailTitle: nombre,
                    tier: 'cheapest',
                    kind: 'MARKET',
                    isOpen: enLinea,
                  },
                ]}
                onRequestGps={detectGpsForBiz}
                onMapClick={(nextLat, nextLng) => {
                  setLat(nextLat.toFixed(5));
                  setLng(nextLng.toFixed(5));
                }}
                heightClass="h-[220px] sm:h-[260px]"
              />
            </div>
          </div>

          {/* Horario y cobertura */}
          <div className="chuspa-cream-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#C8AE5E]" /> Horario de Atención y Cobertura
              </span>
              <label className="text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={abierto24h}
                  onChange={(e) => setAbierto24h(e.target.checked)}
                  className="accent-[#041E42] dark:accent-[#A6904B]"
                />
                <span>Abierto 24 Horas</span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Apertura
                </label>
                <input
                  type="time"
                  disabled={abierto24h}
                  value={horarioApertura}
                  onChange={(e) => setHorarioApertura(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9] disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Cierre
                </label>
                <input
                  type="time"
                  disabled={abierto24h}
                  value={horarioCierre}
                  onChange={(e) => setHorarioCierre(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9] disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Tarifa mín. (S/)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={tarifaMinSoles}
                  onChange={(e) => setTarifaMinSoles(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Radio (km)
                </label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max="80"
                  value={radioKm}
                  onChange={(e) => setRadioKm(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
            </div>
          </div>

          {/* Métodos de pago aceptados y automatización */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-[#4F5B69] dark:text-[#B8B2A4]">
              Métodos de pago aceptados por tu negocio
            </label>
            <div className="flex flex-wrap gap-2">
              {ALL_PAYMENTS.map((p) => {
                const active = pagos.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => togglePago(p)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold border transition-colors ${
                      active
                        ? 'bg-[#041E42] dark:bg-[#A6904B] text-white dark:text-[#0E150F] border-[#041E42] dark:border-[#C8AE5E]'
                        : 'border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-[#4F5B69] dark:text-[#B8B2A4]'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="text-xs text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertaVoz}
                  onChange={(e) => setAlertaVoz(e.target.checked)}
                  className="accent-[#041E42] dark:accent-[#A6904B]"
                />
                <Volume2 className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#C8AE5E]" />
                <span>Leer nuevos pedidos por voz automáticamente</span>
              </label>

              <label className="text-xs text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAceptar}
                  onChange={(e) => setAutoAceptar(e.target.checked)}
                  className="accent-[#16A34A]"
                />
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
                <span>Auto-confirmar si tengo saldo libre</span>
              </label>
            </div>
          </div>

          {/* Pasarela Yape (Mercado Pago Opción A) y Datos de Transferencia Bancaria */}
          <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#243227] bg-[#FAF7F0] dark:bg-[#18241A] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold flex items-center gap-1.5 text-[#742284] dark:text-[#D8B4FE]">
                <CreditCard className="w-4 h-4" />
                Pasarela Yape (Mercado Pago) y Cuentas de Transferencia
              </span>
              {n.mp_yape_configurado && !clearMpAccessToken ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#16A34A]/15 border border-[#16A34A]/35 text-[#16A34A] dark:text-[#4ADE80]">
                  <ShieldCheck className="w-3 h-3" /> Cobro Yape MP Activo ({n.mp_access_token_masked || 'APP_USR...'})
                </span>
              ) : (
                <span className="text-[10px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4]">
                  Opcional · Validación local por código 6 dígitos activa
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Mercado Pago Public Key (Frontend)
                </label>
                <input
                  type="text"
                  value={mpPublicKey}
                  onChange={(e) => setMpPublicKey(e.target.value)}
                  placeholder="APP_USR-xxxxxxxx-xxxx-xxxx"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4]">
                    Mercado Pago Access Token (Solo Servidor)
                  </label>
                  {n.mp_yape_configurado && !clearMpAccessToken && (
                    <button
                      type="button"
                      onClick={() => {
                        setClearMpAccessToken(true);
                        setMpAccessTokenInput('');
                      }}
                      className="text-[10px] font-bold text-[#E11D48] dark:text-[#FB7185] hover:underline"
                    >
                      Limpiar token
                    </button>
                  )}
                </div>
                <div className="relative flex items-center">
                  <input
                    type={showAccessToken ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={mpAccessTokenInput}
                    onChange={(e) => {
                      setMpAccessTokenInput(e.target.value);
                      if (e.target.value) setClearMpAccessToken(false);
                    }}
                    placeholder={
                      clearMpAccessToken
                        ? 'Se eliminará al guardar'
                        : n.mp_access_token_masked || 'APP_USR-xxxxxxxx-xxxx (se oculta al guardar)'
                    }
                    className="w-full min-h-[42px] pl-3 pr-9 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAccessToken((v) => !v)}
                    aria-label="Mostrar u ocultar token"
                    className="absolute right-2.5 text-[#4F5B69] dark:text-[#B8B2A4] hover:text-[#041E42] dark:hover:text-[#F5F2E9]"
                  >
                    {showAccessToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Celular Yape receptor (9 dígitos)
                </label>
                <input
                  type="tel"
                  maxLength={15}
                  value={yapeNumero}
                  onChange={(e) => setYapeNumero(e.target.value)}
                  placeholder="984123456"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                  Celular Plin receptor (9 dígitos)
                </label>
                <input
                  type="tel"
                  maxLength={15}
                  value={plinNumero}
                  onChange={(e) => setPlinNumero(e.target.value)}
                  placeholder="984123456"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#E2D9C6] dark:border-[#243227] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-bold flex items-center gap-1.5 text-[#8C7330] dark:text-[#C8AE5E]">
                  <Zap className="w-3.5 h-3.5" />
                  Cobros TAPP (BCP / BCRP) & PAC GMoney / Niubiz
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const preset = buildClientTappPreset({
                        nombre,
                        rubro: n.rubro,
                        tipo_negocio: tipoNegocio,
                        oficio_especifico: oficioEspecifico,
                        tapp_id: tappId.trim() || undefined,
                      });
                      setTappPresetPreview(preset);
                      if (!tappId.trim()) {
                        setTappId(preset.negocio.tapp_id_configurado);
                      }
                      if (!pagos.includes('TAPP')) {
                        setPagos((prev) => [...prev, 'TAPP']);
                      }
                      setShowTappPresetJson(true);
                      onFeedback({
                        type: 'ok',
                        text: `Preset TAPP aplicado para ${preset.negocio.rubro_detectado} (${preset.tapp_integration.tiempo_expiracion_solicitud}).`,
                      });
                    }}
                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#FFF6D6] dark:bg-[#A6904B]/18 border border-[#D9B000]/50 dark:border-[#C8AE5E]/40 text-[#8C7330] dark:text-[#C8AE5E] hover:brightness-95 inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Aplicar Preset TAPP por Rubro</span>
                  </button>
                  {tappPresetPreview && (
                    <button
                      type="button"
                      onClick={() => setShowTappPresetJson((v) => !v)}
                      className="text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] hover:underline inline-flex items-center gap-1"
                    >
                      <Code2 className="w-3 h-3" />
                      <span>{showTappPresetJson ? 'Ocultar JSON' : 'Ver JSON'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                    ID / Alias TAPP del Comercio
                  </label>
                  <input
                    type="text"
                    value={tappId}
                    onChange={(e) => setTappId(e.target.value)}
                    placeholder="mi.negocio@bcp o 2060..."
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                    Tipo de ID TAPP
                  </label>
                  <select
                    value={tappTipoId}
                    onChange={(e) => setTappTipoId(e.target.value as TappTipoId)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                  >
                    <option value="alias">Alias (@bcp)</option>
                    <option value="ruc">RUC (11 dígitos)</option>
                    <option value="dni">DNI (8 dígitos)</option>
                    <option value="telefono">Celular vinculado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                    Proveedor PAC (Acceso BCRP)
                  </label>
                  <select
                    value={tappProveedorAcceso}
                    onChange={(e) => setTappProveedorAcceso(e.target.value as TappProveedorAcceso)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                  >
                    <option value="gmoney">GMoney PAC / BaaS</option>
                    <option value="niubiz_tapp">Niubiz TAPP</option>
                    <option value="kasnet">KasNet / Agente</option>
                    <option value="otro">Otro PAC certificado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4]">
                      API Key Recaudación PAC (Solo Servidor)
                    </label>
                    {n.tapp_configurado && !clearTappApiKey && (
                      <button
                        type="button"
                        onClick={() => {
                          setClearTappApiKey(true);
                          setTappApiKeyInput('');
                        }}
                        className="text-[10px] font-bold text-[#E11D48] dark:text-[#FB7185] hover:underline"
                      >
                        Limpiar llave
                      </button>
                    )}
                  </div>
                  <div className="relative flex items-center">
                    <input
                      type={showTappApiKey ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={tappApiKeyInput}
                      onChange={(e) => {
                        setTappApiKeyInput(e.target.value);
                        if (e.target.value) setClearTappApiKey(false);
                      }}
                      placeholder={
                        clearTappApiKey
                          ? 'Se eliminará al guardar'
                          : n.tapp_api_key_masked || 'SEC_KEY_PAC_... (oculta en servidor)'
                      }
                      className="w-full min-h-[42px] pl-3 pr-9 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTappApiKey((v) => !v)}
                      aria-label="Mostrar u ocultar API Key PAC"
                      className="absolute right-2.5 text-[#4F5B69] dark:text-[#B8B2A4] hover:text-[#041E42] dark:hover:text-[#F5F2E9]"
                    >
                      {showTappApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#141E16] p-2.5 text-[11px]">
                  <input
                    type="checkbox"
                    checked={tappVerificadoBcrp}
                    onChange={(e) => setTappVerificadoBcrp(e.target.checked)}
                    className="mt-0.5 accent-[#16A34A] w-4 h-4 rounded shrink-0"
                  />
                  <span className="text-[#041E42] dark:text-[#F5F2E9] leading-snug">
                    <strong>Comercio Verificado BCRP</strong> — Habilita cobros Request to Pay TAPP hasta S/ 5,000.00 sin comisiones.
                  </span>
                </label>
              </div>

              {showTappPresetJson && tappPresetPreview && (
                <pre className="rounded-xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#0E150F] text-[#041E42] dark:text-[#F5F2E9] p-3 text-[11px] font-mono-tabular overflow-x-auto">
                  {JSON.stringify(tappPresetPreview, null, 2)}
                </pre>
              )}
            </div>

            <div className="pt-2 border-t border-[#E2D9C6] dark:border-[#243227] space-y-2.5">
              <p className="text-[11px] font-bold flex items-center gap-1.5 text-[#041E42] dark:text-[#C8AE5E]">
                <Building2 className="w-3.5 h-3.5" />
                Cuenta Bancaria para Pagos con Tarjeta / Transferencia
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={bancoNombre}
                  onChange={(e) => setBancoNombre(e.target.value)}
                  placeholder="Banco (Ej: BCP / Interbank / BBVA)"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                />
                <input
                  type="text"
                  value={bancoTitular}
                  onChange={(e) => setBancoTitular(e.target.value)}
                  placeholder="Titular / Razón Social de la cuenta"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                />
                <input
                  type="text"
                  value={bancoCuenta}
                  onChange={(e) => setBancoCuenta(e.target.value)}
                  placeholder="N° de Cuenta / Tarjeta (Ej: 194-...)"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
                <input
                  type="text"
                  value={bancoCci}
                  onChange={(e) => setBancoCci(e.target.value)}
                  placeholder="CCI Interbancario (20 dígitos)"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="w-full min-h-[48px] rounded-2xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 chuspa-tactile-btn"
          >
            <Save className="w-4 h-4" />
            <span>{savingConfig ? 'Guardando configuración...' : 'Guardar Configuración del Panel'}</span>
          </button>
        </form>

        {/* Columna derecha: Seguridad PIN + Configuración específica por Rubro */}
        <div className="lg:col-span-5 space-y-6">
          {/* Cambio de PIN */}
          <form
            onSubmit={handleChangePin}
            className="chuspa-paper-card p-6 space-y-3"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E]" />
              <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Seguridad y Cambio de PIN</h3>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                value={pinActual}
                onChange={(e) => setPinActual(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="PIN actual"
                className="min-h-[44px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] font-mono-tabular text-sm text-[#041E42] dark:text-[#F5F2E9]"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                value={pinNuevo}
                onChange={(e) => setPinNuevo(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Nuevo PIN"
                className="min-h-[44px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] font-mono-tabular text-sm text-[#041E42] dark:text-[#F5F2E9]"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E] hover:bg-[#F5F2EA] dark:hover:bg-[#1F2D21]"
            >
              Actualizar PIN de Acceso
            </button>
          </form>

          {/* Facturación Electrónica ApisPeru (Solo negocios no-taxi) o Regla Taxi */}
          {n.rubro !== 'TRANSPORTE' ? (
            <div className="chuspa-paper-card p-6 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80]" />
                  <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                    Facturación Electrónica SUNAT (ApisPeru)
                  </h3>
                </div>
                <span
                  className={`text-[11px] font-bold ${
                    resumen.facturacion_apisperu_activa
                      ? 'text-[#16A34A] dark:text-[#4ADE80]'
                      : 'text-[#8C7330] dark:text-[#C8AE5E]'
                  }`}
                >
                  {resumen.facturacion_apisperu_activa
                    ? 'Conectado en servidor'
                    : 'Comprobante local listo'}
                </span>
              </div>
              <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] leading-relaxed">
                {resumen.facturacion_apisperu_activa
                  ? 'El servidor Node.js tiene activo el token de ApisPeru SUNAT. Al validar el PIN de entrega se emitirá automáticamente Boleta (DNI) o Factura (RUC) con IGV 18%.'
                  : 'Se generan Boletas (DNI) y Facturas (RUC) locales con IGV 18% al finalizar cada pedido, listas para envío a SUNAT desde el Historial cuando el token de servidor esté activo.'}
              </p>
            </div>
          ) : (
            <div className="chuspa-paper-card p-6 space-y-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#041E42] dark:text-[#C8AE5E]" />
                <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  Identificación de Pasajeros (Sin Facturación)
                </h3>
              </div>
              <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4] leading-relaxed">
                Para taxis y movilidad el sistema exige validar DNI (RENIEC), RUC (SUNAT) o Pasaporte/CE antes de solicitar el viaje para seguridad del conductor. No se emiten Boletas ni Facturas electrónicas en traslados de taxi.
              </p>
            </div>
          )}

          {/* Módulo Transporte: Configurar Unidades y Tarifas */}
          {n.rubro === 'TRANSPORTE' && (
            <div className="chuspa-paper-card p-6 space-y-4">
              <div className="flex items-center gap-2">
                <CarFront className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80]" />
                <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Mi Flota de Taxis y Tarifas</h3>
              </div>

              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {(resumen.unidades || []).map((u) => (
                  <div
                    key={u.id}
                    className="chuspa-cream-card p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#041E42] dark:text-[#F5F2E9]">
                          {u.conductor_nombre} · <span className="font-mono-tabular">{u.placa}</span>
                        </p>
                        <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
                          {u.modelo} · Base {formatSoles(u.tarifa_base_centavos ?? 600)} +{' '}
                          {formatSoles(u.tarifa_km_centavos ?? 220)}/km
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteUnit(u.id)}
                        title="Eliminar unidad"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#E11D48] dark:text-[#FB7185] hover:bg-[#E11D48]/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['DISPONIBLE', 'OCUPADO', 'FUERA_SERVICIO'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleUnitPatch(u.id, { estado: st })}
                          className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                            u.estado === st
                              ? 'bg-[#16A34A] text-white border-[#16A34A]'
                              : 'border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-[#4F5B69] dark:text-[#B8B2A4]'
                          }`}
                        >
                          {st.replace('_', ' ')}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddUnit} className="space-y-2.5 pt-3 border-t border-[#E2D9C6] dark:border-[#243227]">
                <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">Registrar nueva unidad / conductor</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    type="text"
                    value={uConductor}
                    onChange={(e) => setUConductor(e.target.value)}
                    placeholder="Conductor"
                    className="min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                  />
                  <input
                    required
                    type="text"
                    value={uPlaca}
                    onChange={(e) => setUPlaca(e.target.value.toUpperCase())}
                    placeholder="Placa (X3A-901)"
                    className="min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-mono-tabular uppercase text-[#041E42] dark:text-[#F5F2E9]"
                  />
                  <input
                    required
                    type="text"
                    value={uModelo}
                    onChange={(e) => setUModelo(e.target.value)}
                    placeholder="Modelo (Toyota Yaris)"
                    className="min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                  />
                  <input
                    type="text"
                    value={uColor}
                    onChange={(e) => setUColor(e.target.value)}
                    placeholder="Color"
                    className="min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                  />
                  <input
                    type="number"
                    step="0.5"
                    value={uBaseSoles}
                    onChange={(e) => setUBaseSoles(e.target.value)}
                    placeholder="Base S/"
                    className="min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={uKmSoles}
                    onChange={(e) => setUKmSoles(e.target.value)}
                    placeholder="Por km S/"
                    className="min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold flex items-center justify-center gap-1.5 chuspa-tactile-btn"
                >
                  <Plus className="w-4 h-4" />
                  <span>Agregar Unidad</span>
                </button>
              </form>
            </div>
          )}

          {/* Módulo Casa de Cambio: Configurar Divisas */}
          {n.rubro === 'CASA_CAMBIO' && (
            <form
              onSubmit={handleAddFxPair}
              className="chuspa-paper-card p-6 space-y-3"
            >
              <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">Configurar Moneda (PEN)</h3>
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  maxLength={3}
                  value={fxMoneda}
                  onChange={(e) => setFxMoneda(e.target.value.toUpperCase())}
                  placeholder="USD"
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-mono-tabular uppercase text-[#041E42] dark:text-[#F5F2E9]"
                />
                <input
                  required
                  type="number"
                  step="0.001"
                  value={fxCompra}
                  onChange={(e) => setFxCompra(e.target.value)}
                  placeholder="Compra"
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
                <input
                  required
                  type="number"
                  step="0.001"
                  value={fxVenta}
                  onChange={(e) => setFxVenta(e.target.value)}
                  placeholder="Venta"
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-xs font-bold chuspa-tactile-btn"
              >
                Guardar / Actualizar Tasa
              </button>
            </form>
          )}

          {/* Módulo Otros Rubros: Edición Rápida de Productos / Servicios */}
          {n.rubro !== 'TRANSPORTE' && n.rubro !== 'CASA_CAMBIO' && (
            <div className="chuspa-paper-card p-6 space-y-3">
              <h3 className="font-display text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                Productos / Servicios Configurados ({(resumen.servicios || []).length})
              </h3>
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {(resumen.servicios || []).map((s) => (
                  <div
                    key={s.id}
                    className="chuspa-cream-card p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">{s.nombre}</p>
                      <p className="font-mono-tabular text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
                        {formatSoles(s.precio_centavos)} / {s.unidad_medida || 'Unidad'} · Stock {s.stock}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleServicePriceDelta(s.id, s.precio_centavos, -200)}
                        className="min-h-[32px] px-2 py-1 rounded-lg border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                      >
                        -2
                      </button>
                      <button
                        type="button"
                        onClick={() => handleServicePriceDelta(s.id, s.precio_centavos, 200)}
                        className="min-h-[32px] px-2 py-1 rounded-lg border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                      >
                        +2
                      </button>
                      <button
                        type="button"
                        onClick={() => handleServiceToggle(s.id, s.disponible)}
                        className={`min-h-[32px] px-2 py-1 rounded-lg font-bold ${
                          s.disponible === 1
                            ? 'bg-[#16A34A]/15 border border-[#16A34A]/35 text-[#16A34A] dark:text-[#4ADE80]'
                            : 'bg-[#FAF7F0] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] text-[#4F5B69] dark:text-[#B8B2A4]'
                        }`}
                      >
                        {s.disponible === 1 ? 'Activo' : 'Oculto'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteService(s.id)}
                        className="min-h-[32px] min-w-[32px] flex items-center justify-center text-[#E11D48] dark:text-[#FB7185] hover:bg-[#E11D48]/10 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
