import React, { useState } from 'react';
import {
  Calculator,
  Check,
  Cpu,
  Layers,
  Plus,
  Ruler,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { buildClientFallbackPanelForRubro } from '../lib/aiPanelBuilder.ts';
import {
  formatSoles,
  OFICIO_TARIFA_LABELS,
  type AiBusinessPanelSchema,
} from '../types.ts';

interface AiBusinessBuilderProps {
  nombreComercial?: string;
  zona?: string;
  value: AiBusinessPanelSchema | null;
  onChange: (next: AiBusinessPanelSchema) => void;
}

const PRESET_INDUSTRIES = [
  'Agencia de Turismo & Atracciones',
  'Hotel Boutique estilo Booking',
  'Alquiler de Autos & 4x4',
  'Traslados VIP Aeropuerto',
  'Sastre / Modista',
  'Gasfitero / Fontanero',
  'Pintor de Casas y Obras',
  'Albañil / Maestro de Obra',
  'Electricista Domiciliario',
  'Técnico de Celulares',
  'Ferretería & Materiales',
  'Restaurante / Pollería',
] as const;

export const AiBusinessBuilder: React.FC<AiBusinessBuilderProps> = ({
  nombreComercial,
  zona,
  value,
  onChange,
}) => {
  const [rubroPrompt, setRubroPrompt] = useState(value?.rubro_usuario || '');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [customUnitInput, setCustomUnitInput] = useState('');

  async function generateWithAi(customPrompt?: string) {
    const target = (customPrompt ?? rubroPrompt).trim();
    if (target.length < 2) {
      setStatusMsg('Escribe el rubro o oficio de tu negocio (ej: Ferretería, Sastre, Hotel, Pintor).');
      return;
    }
    setRubroPrompt(target);
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        ok?: boolean;
        oficio_created?: boolean;
        panel_ia: AiBusinessPanelSchema;
      }>('/api/business/setup', {
        method: 'POST',
        body: {
          description: target,
          rubro_usuario: target,
          nombre: nombreComercial || undefined,
          zona: zona || 'Cusco, Perú',
        },
      });
      if (res?.panel_ia) {
        onChange(res.panel_ia);
        if (res.oficio_created) {
          setStatusMsg('Nuevo oficio registrado automáticamente en el catálogo universal.');
        }
      }
    } catch {
      const fallback = buildClientFallbackPanelForRubro({
        rubro_usuario: target,
        nombre: nombreComercial,
      });
      onChange(fallback);
      setStatusMsg('Modo diseñador multi-rubro aplicado localmente.');
    } finally {
      setLoading(false);
    }
  }

  function handleAddCustomUnit() {
    if (!value) return;
    const clean = customUnitInput.trim();
    if (!clean) return;
    if (!value.unidades_medida.includes(clean)) {
      onChange({
        ...value,
        unidades_medida: [...value.unidades_medida, clean],
      });
    }
    setCustomUnitInput('');
  }

  function handleRemoveStarterItem(idx: number) {
    if (!value) return;
    onChange({
      ...value,
      catalogo_inicial: value.catalogo_inicial.filter((_, i) => i !== idx),
    });
  }

  return (
    <div className="rounded-3xl chuspa-paper-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] font-bold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-[#041E42] dark:text-[#C8AE5E]" />
            <span>Agente IA Multi-Rubro · Constructor de Panel</span>
          </p>
          <h3 className="text-base font-bold text-[#041E42] dark:text-[#F5F2E9] mt-0.5">
            Describe cualquier negocio u oficio y armamos tu ficha, unidades y catálogo
          </h3>
        </div>
        {value && (
          <span className="text-[11px] font-bold text-[#16A34A] dark:text-[#4ADE80] shrink-0">
            {value.generado_por === 'gemini' ? 'Asistente La Chuspa activo' : 'Panel Multi-Rubro activo'}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {PRESET_INDUSTRIES.map((preset) => (
          <button
            key={preset}
            type="button"
            disabled={loading}
            onClick={() => void generateWithAi(preset)}
            className="min-h-[36px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9] hover:border-[#041E42] dark:hover:border-[#C8AE5E] hover:bg-white dark:hover:bg-[#1F2D21] transition-colors chuspa-tactile-btn"
          >
            {preset}
          </button>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={rubroPrompt}
          onChange={(e) => setRubroPrompt(e.target.value)}
          placeholder='Ej: "Sastre", "Gasfitero", "Pintor", "Albañil", "Ferretería", "Hotel"...'
          className="flex-1 min-h-[46px] px-4 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-sm text-[#041E42] dark:text-[#F5F2E9] focus:outline-none focus:border-[#041E42] dark:focus:border-[#C8AE5E]"
        />
        <button
          type="button"
          disabled={loading}
          onClick={() => void generateWithAi()}
          className="min-h-[46px] px-5 rounded-xl bg-[#041E42] hover:bg-[#0A2B5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-white dark:text-[#0E150F] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0 chuspa-tactile-btn disabled:opacity-60"
        >
          <Wand2 className="w-4 h-4 text-[#F6C700] dark:text-[#0E150F]" />
          <span>{loading ? 'Construyendo panel...' : 'Diseñar Panel con IA'}</span>
        </button>
      </div>

      {statusMsg && (
        <p className="text-xs text-[#8C7330] dark:text-[#C8AE5E] bg-[#FFFDF4] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] rounded-xl px-3.5 py-2.5 font-medium">
          {statusMsg}
        </p>
      )}

      {value && (
        <div className="rounded-2xl chuspa-notebook-pad p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 chuspa-ticket-divider">
            <div className="space-y-0.5">
              <p className="text-[11px] uppercase tracking-[0.12em] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                {value.badge_panel}
              </p>
              <p className="text-base font-bold text-[#041E42] dark:text-[#F5F2E9]">{value.rubro_titulo}</p>
              <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">{value.subtitulo_panel}</p>
              {(value.macro_categoria || value.tipo_tarifa_sugerida) && (
                <p className="pt-1 text-xs font-medium text-[#041E42] dark:text-[#C8AE5E]">
                  {value.macro_categoria || 'Oficio universal'}
                  {value.tipo_tarifa_sugerida
                    ? ` · Tarifa: ${OFICIO_TARIFA_LABELS[value.tipo_tarifa_sugerida] || value.tipo_tarifa_sugerida}`
                    : ''}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className="w-5 h-5 rounded-lg border border-[#D5CBB8] dark:border-[#2E3D31] shadow-xs"
                style={{ backgroundColor: value.tema_color.primaryHex }}
              />
              <span
                className="w-5 h-5 rounded-lg border border-[#D5CBB8] dark:border-[#2E3D31] shadow-xs"
                style={{ backgroundColor: value.tema_color.accentHex }}
              />
            </div>
          </div>

          {/* Unidades de medida generadas */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5">
              <Ruler className="w-4 h-4 text-[#041E42] dark:text-[#C8AE5E]" />
              <span>Unidades y medidas activas ({value.unidades_medida.length})</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {value.unidades_medida.map((unit) => (
                <span
                  key={unit}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#141E16] border border-[#D5CBB8] dark:border-[#2E3D31] text-xs font-semibold text-[#041E42] dark:text-[#F5F2E9]"
                >
                  <Check className="w-3 h-3 text-[#16A34A] dark:text-[#4ADE80]" />
                  {unit}
                </span>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={customUnitInput}
                onChange={(e) => setCustomUnitInput(e.target.value)}
                placeholder="Añadir otra medida (ej: Tonelada, Pulgada 3/4, Amperio...)"
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
              />
              <button
                type="button"
                onClick={handleAddCustomUnit}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-white dark:text-[#0E150F] text-xs font-bold flex items-center gap-1 chuspa-tactile-btn"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar</span>
              </button>
            </div>
          </div>

          {/* Campos técnicos y módulos */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#141E16] p-3 space-y-1">
              <p className="font-bold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
                <span>Campos de producto ({value.campos_especificos.length})</span>
              </p>
              {value.campos_especificos.map((c) => (
                <p key={c.key} className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
                  • <span className="font-semibold text-[#041E42] dark:text-[#F5F2E9]">{c.label}</span>
                  {c.unidad ? ` (${c.unidad})` : ''}
                  {c.tipo === 'boolean' ? ' [Sí/No]' : ''}
                </p>
              ))}
            </div>

            <div className="rounded-xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#141E16] p-3 space-y-1">
              <p className="font-bold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#C8AE5E]" />
                <span>Módulos del panel ({value.modulos_panel.length})</span>
              </p>
              {value.modulos_panel.map((m) => (
                <p key={m.id} className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
                  • <span className="font-semibold text-[#041E42] dark:text-[#F5F2E9]">{m.titulo}</span>
                </p>
              ))}
            </div>
          </div>

          {/* Catálogo inicial auto-generado */}
          {value.catalogo_inicial.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">
                Catálogo inicial sugerido ({value.catalogo_inicial.length} ítems listos al crear):
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {value.catalogo_inicial.map((item, idx) => (
                  <div
                    key={`${item.nombre}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E2D9C6] dark:border-[#243227] bg-white dark:bg-[#141E16] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate text-[#041E42] dark:text-[#F5F2E9]">{item.nombre}</p>
                      <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4]">
                        Por {item.unidad_medida} · Stock {item.stock} ·{' '}
                        <span className="font-mono-tabular font-bold text-[#16A34A] dark:text-[#4ADE80]">
                          {formatSoles(item.precio_centavos)}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveStarterItem(idx)}
                      title="Quitar ítem inicial"
                      className="min-h-[36px] min-w-[36px] rounded-lg text-[#C81E5B] dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/35 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface AiDynamicToolsBarProps {
  panelIa: AiBusinessPanelSchema;
}

export const AiDynamicToolsBar: React.FC<AiDynamicToolsBarProps> = ({ panelIa }) => {
  const [lengthInput, setLengthInput] = useState('1');
  const [lengthUnit, setLengthUnit] = useState<'m' | 'in' | 'ft'>('m');
  const [volL, setVolL] = useState('2');
  const [volW, setVolW] = useState('1.5');
  const [volH, setVolH] = useState('1');
  const [watts, setWatts] = useState('3500');
  const [volts, setVolts] = useState('220');

  const valNum = Number(lengthInput) || 0;
  const meters =
    lengthUnit === 'm' ? valNum : lengthUnit === 'in' ? valNum * 0.0254 : valNum * 0.3048;
  const inches = meters / 0.0254;
  const feet = meters / 0.3048;

  const cubicMeters = (Number(volL) || 0) * (Number(volW) || 0) * (Number(volH) || 0);
  const liters = cubicMeters * 1000;
  const amps = (Number(watts) || 0) / Math.max(1, Number(volts) || 220);

  const hasCalc = panelIa.modulos_panel.some(
    (m) => m.tipo_herramienta === 'CALCULADORA_MEDIDAS' || m.tipo_herramienta === 'COTIZADOR_VOLUMEN'
  );

  return (
    <section className="rounded-3xl chuspa-paper-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] font-bold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{panelIa.badge_panel}</span>
          </p>
          <h2 className="font-display text-2xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
            {panelIa.rubro_titulo}
          </h2>
          <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">{panelIa.subtitulo_panel}</p>
        </div>

        <p className="text-xs font-medium text-[#4F5B69] dark:text-[#B8B2A4]">
          {panelIa.unidades_medida.slice(0, 6).join(' · ')}
        </p>
      </div>

      {/* Módulos de negocio generados por IA */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {panelIa.modulos_panel.map((mod) => (
          <div
            key={mod.id}
            className="rounded-2xl chuspa-cream-card p-3.5 space-y-1"
          >
            <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5">
              <Calculator className="w-3.5 h-3.5 text-[#041E42] dark:text-[#C8AE5E]" />
              <span>{mod.titulo}</span>
            </p>
            <p className="text-xs text-[#4F5B69] dark:text-[#B8B2A4]">{mod.descripcion}</p>
          </div>
        ))}
      </div>

      {/* Herramientas interactivas reales cuando el rubro maneja medidas/volumen/amperaje */}
      {hasCalc && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-1">
          <div className="rounded-2xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] p-3.5 space-y-2">
            <p className="text-xs font-bold text-[#041E42] dark:text-[#C8AE5E]">
              Conversor Longitud (m / in / ft)
            </p>
            <div className="flex gap-2">
              <input
                type="number"
                step="0.1"
                value={lengthInput}
                onChange={(e) => setLengthInput(e.target.value)}
                className="w-24 min-h-[38px] px-2.5 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
              />
              <select
                value={lengthUnit}
                onChange={(e) => setLengthUnit(e.target.value as 'm' | 'in' | 'ft')}
                className="flex-1 min-h-[38px] px-2 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs text-[#041E42] dark:text-[#F5F2E9]"
              >
                <option value="m">Metros (m)</option>
                <option value="in">Pulgadas (in)</option>
                <option value="ft">Pies (ft)</option>
              </select>
            </div>
            <p className="text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]">
              = {meters.toFixed(2)} m · {inches.toFixed(2)} in · {feet.toFixed(2)} ft
            </p>
          </div>

          <div className="rounded-2xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] p-3.5 space-y-2">
            <p className="text-xs font-bold text-[#16A34A] dark:text-[#4ADE80]">
              Cubicación / Volumen (m³ · Litros)
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="number"
                step="0.1"
                value={volL}
                onChange={(e) => setVolL(e.target.value)}
                placeholder="Largo m"
                className="min-h-[38px] px-2 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
              />
              <input
                type="number"
                step="0.1"
                value={volW}
                onChange={(e) => setVolW(e.target.value)}
                placeholder="Ancho m"
                className="min-h-[38px] px-2 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
              />
              <input
                type="number"
                step="0.1"
                value={volH}
                onChange={(e) => setVolH(e.target.value)}
                placeholder="Alto m"
                className="min-h-[38px] px-2 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
              />
            </div>
            <p className="text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]">
              = {cubicMeters.toFixed(2)} m³ · {liters.toFixed(0)} L
            </p>
          </div>

          <div className="rounded-2xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-[#FAF7F0] dark:bg-[#18241A] p-3.5 space-y-2">
            <p className="text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
              Carga Eléctrica (Amperios A = W / V)
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                value={watts}
                onChange={(e) => setWatts(e.target.value)}
                placeholder="Watts (W)"
                className="min-h-[38px] px-2 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
              />
              <input
                type="number"
                value={volts}
                onChange={(e) => setVolts(e.target.value)}
                placeholder="Voltios (V)"
                className="min-h-[38px] px-2 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#141E16] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
              />
            </div>
            <p className="text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]">
              = {amps.toFixed(2)} Amperios (A)
            </p>
          </div>
        </div>
      )}
    </section>
  );
};
