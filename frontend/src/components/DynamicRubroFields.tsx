import React from 'react';
import { Receipt, Ruler, Tag } from 'lucide-react';
import { formatSoles, type AiBusinessPanelSchema, type Rubro } from '../types.ts';

interface DynamicRubroFieldsProps {
  schema?: AiBusinessPanelSchema | null;
  rubro?: Rubro;
  unidadMedida?: string;
  atributos?: Record<string, string> | null;
  values?: Record<string, string>;
  onChangeValue?: (key: string, val: string) => void;
  mode?: 'display' | 'form';
  title?: string;
}

/**
 * Renderizador dinámico y flexible de unidades de medida y atributos específicos
 * por rubro/oficio (ferretería, turismo, sastrería, gastronomía, farmacia, etc.).
 */
export const DynamicRubroFields: React.FC<DynamicRubroFieldsProps> = ({
  schema,
  unidadMedida,
  atributos,
  values,
  onChangeValue,
  mode = 'display',
  title,
}) => {
  const campos = schema?.campos_especificos || [];
  const unidades = schema?.unidades_medida || [];
  const attrEntries = Object.entries(atributos || {}).filter(([, v]) => Boolean(v && String(v).trim()));

  if (mode === 'form' && onChangeValue) {
    if (campos.length === 0 && unidades.length === 0) return null;

    return (
      <div className="rounded-2xl chuspa-notebook-pad p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-[0.1em] text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5">
            <Ruler className="w-3.5 h-3.5" />
            <span>{title || `Especificaciones · ${schema?.rubro_titulo || 'Oficio / Negocio'}`}</span>
          </p>
          {unidadMedida && (
            <span className="text-xs font-mono-tabular font-semibold text-[#041E42] dark:text-[#F5F2E9]">
              Unidad: {unidadMedida}
            </span>
          )}
        </div>

        {campos.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {campos.map((campo) => {
              const val = values?.[campo.key] ?? '';
              return (
                <div key={campo.key}>
                  <label className="block text-[11px] font-semibold text-[#4F5B69] dark:text-[#B8B2A4] mb-1">
                    {campo.label}
                    {campo.unidad ? ` (${campo.unidad})` : ''}
                  </label>
                  {campo.tipo === 'select' && Array.isArray(campo.opciones) && campo.opciones.length > 0 ? (
                    <select
                      value={val}
                      onChange={(e) => onChangeValue(campo.key, e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                    >
                      <option value="">Seleccionar...</option>
                      {campo.opciones.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : campo.tipo === 'boolean' ? (
                    <select
                      value={val}
                      onChange={(e) => onChangeValue(campo.key, e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                    >
                      <option value="">Seleccionar...</option>
                      <option value="Sí">Sí</option>
                      <option value="No">No</option>
                    </select>
                  ) : (
                    <input
                      type={campo.tipo === 'number' ? 'number' : 'text'}
                      value={val}
                      onChange={(e) => onChangeValue(campo.key, e.target.value)}
                      placeholder={campo.placeholder}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (attrEntries.length === 0 && !unidadMedida && !schema?.macro_categoria) {
    return null;
  }

  return (
    <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#243227] px-3 py-2.5 space-y-1.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[#041E42] dark:text-[#F5F2E9] flex items-center gap-1.5">
          <Tag className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#C8AE5E]" />
          <span>{title || schema?.oficio_especifico || schema?.rubro_titulo || 'Ficha técnica'}</span>
        </span>
        {unidadMedida && (
          <span className="font-mono-tabular font-semibold text-[#041E42] dark:text-[#C8AE5E]">
            Por {unidadMedida}
          </span>
        )}
      </div>

      {attrEntries.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 pt-1 chuspa-ticket-divider">
          {attrEntries.map(([key, val]) => {
            const matchedField = campos.find((c) => c.key === key);
            const label = matchedField?.label || key.replace(/_/g, ' ');
            return (
              <div key={key} className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#4F5B69] dark:text-[#B8B2A4] capitalize truncate">{label}</span>
                <span className="font-medium text-[#041E42] dark:text-[#F5F2E9] text-right truncate">{val}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface PerforatedTicketSummaryProps {
  title: string;
  businessName: string;
  categoryLabel?: string;
  code?: string;
  lines: Array<{ label: string; value: string }>;
  totalCentavos: number;
  footerNote?: string;
}

/**
 * Comprobante / Ticket perforado con divisores punteados y tipografía tabular.
 */
export const PerforatedTicketSummary: React.FC<PerforatedTicketSummaryProps> = ({
  title,
  businessName,
  categoryLabel,
  code,
  lines,
  totalCentavos,
  footerNote,
}) => {
  return (
    <div className="w-full min-w-0 rounded-2xl chuspa-ticket-card p-4 space-y-3 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5 min-w-0">
            <Receipt className="w-3.5 h-3.5 shrink-0" />
            <span className="break-words">
              {categoryLabel ? `${businessName} · ${categoryLabel}` : businessName}
            </span>
          </p>
          <p className="font-display text-lg sm:text-xl font-bold text-[#041E42] dark:text-[#F5F2E9] mt-0.5 leading-snug break-words">
            {title}
          </p>
        </div>
        {code && (
          <span className="font-mono-tabular text-[11px] font-bold text-[#041E42] dark:text-[#C8AE5E] bg-white dark:bg-[#18241A] border border-[#E2D9C6] dark:border-[#2E3D31] px-2 py-0.5 rounded-md shrink-0">
            {code}
          </span>
        )}
      </div>

      {lines.length > 0 && (
        <div className="pt-2.5 chuspa-ticket-divider space-y-2">
          {lines.map((row) => (
            <div
              key={row.label}
              className="flex flex-wrap sm:flex-nowrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs min-w-0"
            >
              <span className="text-[#4F5B69] dark:text-[#B8B2A4] shrink-0">{row.label}</span>
              <span className="min-w-0 max-w-full font-medium text-[#041E42] dark:text-[#F5F2E9] sm:text-right font-mono-tabular break-all sm:break-words">
                {row.value}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="pt-2.5 chuspa-ticket-divider flex items-baseline justify-between gap-3">
        <span className="text-xs font-bold uppercase tracking-[0.08em] text-[#4F5B69] dark:text-[#B8B2A4] shrink-0">
          Total a pagar
        </span>
        <span className="font-mono-tabular text-xl font-extrabold text-[#041E42] dark:text-[#C8AE5E] whitespace-nowrap shrink-0">
          {formatSoles(totalCentavos)}
        </span>
      </div>

      {footerNote && (
        <p className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4] leading-snug break-words">{footerNote}</p>
      )}
    </div>
  );
};
