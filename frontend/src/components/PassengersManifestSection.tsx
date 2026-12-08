import React, { useState } from 'react';
import { BadgeCheck, Minus, Plus, Search, UserCheck, UserPlus, Users } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  formatPeruLookupError,
  isValidForeignDoc,
  type PeruDocumentLookupResult,
} from '../lib/peruDocs.ts';
import type { SharedCustomerDoc } from '../types.ts';

export interface PassengerEntry {
  index: number;
  seatOrSlotLabel?: string;
  docTipo: 'DNI' | 'RUC' | 'EXTRANJERO';
  docNumero: string;
  nombre: string;
  telefono: string;
  verified: boolean;
  source?: string;
}

export interface ApiPassengerPayload {
  index: number;
  label?: string;
  doc_tipo: 'DNI' | 'RUC' | 'EXTRANJERO';
  doc_numero: string;
  nombre: string;
  telefono?: string;
}

/**
 * Synchronizes an existing list of PassengerEntry items to match the target
 * slot/seat labels, automatically keeping Pax 1 populated with the logged-in
 * user's document/name/phone when available while preserving manual Pax 2..N input.
 */
export function syncPassengersWithLabels(
  prev: PassengerEntry[],
  labels: string[],
  customerDoc?: SharedCustomerDoc | null,
  fallbackName = '',
  fallbackPhone = '',
  preferManualPax1 = false
): PassengerEntry[] {
  const effectiveLabels = labels.length > 0 ? labels : ['Titular Principal'];
  return effectiveLabels.map((lbl, idx) => {
    const existing = prev[idx];
    if (idx === 0 && !preferManualPax1) {
      return {
        index: 1,
        seatOrSlotLabel: lbl,
        docTipo: customerDoc?.tipo || existing?.docTipo || 'DNI',
        docNumero: customerDoc?.numero || existing?.docNumero || '',
        nombre: customerDoc?.nombre || existing?.nombre || fallbackName || '',
        telefono: customerDoc?.whatsapp || existing?.telefono || fallbackPhone || '',
        verified: Boolean(customerDoc?.verificado ?? existing?.verified),
        source: customerDoc?.fuente || existing?.source,
      };
    }
    if (idx === 0 && preferManualPax1 && existing) {
      return {
        ...existing,
        index: 1,
        seatOrSlotLabel: lbl,
      };
    }
    if (existing) {
      return {
        ...existing,
        index: idx + 1,
        seatOrSlotLabel: lbl,
      };
    }
    return {
      index: idx + 1,
      seatOrSlotLabel: lbl,
      docTipo: 'DNI',
      docNumero: '',
      nombre: '',
      telefono: '',
      verified: false,
    };
  });
}

export function validatePassengersManifest(
  passengers: PassengerEntry[],
  options?: { requireExtraDocs?: boolean }
): string | null {
  if (passengers.length === 0) return 'Falta completar el registro de Pax 1.';
  const requireExtra = options?.requireExtraDocs !== false;

  for (let i = 0; i < passengers.length; i++) {
    const p = passengers[i];
    if (i === 0) {
      if (p.nombre.trim().length < 2) {
        return `Ingresa el nombre completo de Pax 1${p.seatOrSlotLabel ? ` (${p.seatOrSlotLabel})` : ''}.`;
      }
      if (!p.docNumero.trim()) {
        return `Ingresa y valida el documento de Pax 1${p.seatOrSlotLabel ? ` (${p.seatOrSlotLabel})` : ''}.`;
      }
      continue;
    }

    if (!requireExtra) continue;

    const cleanDoc =
      p.docTipo === 'EXTRANJERO' ? p.docNumero.trim().toUpperCase() : p.docNumero.replace(/\D/g, '');

    if (p.nombre.trim().length < 2) {
      return `Completa manualmente el nombre de Pax ${p.index}${
        p.seatOrSlotLabel ? ` (${p.seatOrSlotLabel})` : ''
      }.`;
    }
    if (p.docTipo === 'DNI' && !/^\d{8}$/.test(cleanDoc)) {
      return `Ingresa un DNI válido (8 dígitos) para Pax ${p.index}${
        p.seatOrSlotLabel ? ` (${p.seatOrSlotLabel})` : ''
      }.`;
    }
    if (p.docTipo === 'RUC' && !/^\d{11}$/.test(cleanDoc)) {
      return `Ingresa un RUC válido (11 dígitos) para Pax ${p.index}.`;
    }
    if (p.docTipo === 'EXTRANJERO' && !isValidForeignDoc(cleanDoc)) {
      return `Ingresa un Pasaporte / CE válido (6-20 caracteres) para Pax ${p.index}.`;
    }
  }
  return null;
}

export function toApiPassengersPayload(passengers: PassengerEntry[]): ApiPassengerPayload[] {
  return passengers
    .filter((p) => p.nombre.trim().length >= 2 || p.docNumero.trim().length >= 4)
    .map((p) => ({
      index: p.index,
      label: p.seatOrSlotLabel,
      doc_tipo: p.docTipo,
      doc_numero: p.docNumero.trim(),
      nombre: p.nombre.trim() || `Pax ${p.index}`,
      telefono: p.telefono.trim() || undefined,
    }));
}

interface PassengersManifestSectionProps {
  passengers: PassengerEntry[];
  onChange: React.Dispatch<React.SetStateAction<PassengerEntry[]>>;
  customerDoc?: SharedCustomerDoc | null;
  onRequestIdentityGate?: () => void;
  title?: string;
  itemNoun?: string;
  allowAddRemove?: boolean;
  maxExtra?: number;
  minCount?: number;
  compact?: boolean;
}

export const PassengersManifestSection: React.FC<PassengersManifestSectionProps> = ({
  passengers,
  onChange,
  customerDoc,
  onRequestIdentityGate,
  title = 'Pasajeros y Documentos',
  itemNoun = 'Pax',
  allowAddRemove = false,
  maxExtra = 12,
  minCount = 1,
  compact = false,
}) => {
  const [editingPax1, setEditingPax1] = useState(false);
  const [lookupStates, setLookupStates] = useState<
    Record<number, { loading: boolean; error: string | null }>
  >({});

  const updatePassenger = (idx: number, patch: Partial<PassengerEntry>) => {
    onChange((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, ...patch } : p))
    );
  };

  const resetPax1FromSession = () => {
    if (!customerDoc) return;
    updatePassenger(0, {
      docTipo: customerDoc.tipo,
      docNumero: customerDoc.numero,
      nombre: customerDoc.nombre,
      telefono: customerDoc.whatsapp || passengers[0]?.telefono || '',
      verified: Boolean(customerDoc.verificado),
      source: customerDoc.fuente,
    });
    setEditingPax1(false);
  };

  const handleLookupDocForIndex = async (idx: number) => {
    const target = passengers[idx];
    if (!target) return;

    const clean =
      target.docTipo === 'EXTRANJERO'
        ? target.docNumero.trim().toUpperCase()
        : target.docNumero.replace(/\D/g, '');

    if (
      (target.docTipo === 'DNI' && !/^\d{8}$/.test(clean)) ||
      (target.docTipo === 'RUC' && !/^\d{11}$/.test(clean)) ||
      (target.docTipo === 'EXTRANJERO' && !isValidForeignDoc(clean))
    ) {
      setLookupStates((prev) => ({
        ...prev,
        [idx]: {
          loading: false,
          error:
            target.docTipo === 'DNI'
              ? 'El DNI debe tener 8 dígitos.'
              : target.docTipo === 'RUC'
              ? 'El RUC debe tener 11 dígitos.'
              : 'Documento extranjero inválido (6-20 caracteres).',
        },
      }));
      return;
    }

    setLookupStates((prev) => ({
      ...prev,
      [idx]: { loading: true, error: null },
    }));

    try {
      const res = await apiFetch<PeruDocumentLookupResult>(
        `/api/public/consulta-documento?tipo=${target.docTipo}&numero=${encodeURIComponent(clean)}${
          target.docTipo === 'EXTRANJERO' && target.nombre.trim()
            ? `&nombre=${encodeURIComponent(target.nombre.trim())}`
            : ''
        }`
      );
      updatePassenger(idx, {
        docTipo: res.tipo,
        docNumero: res.numero,
        nombre:
          res.nombre_completo && !res.nombre_completo.startsWith('Ciudadano Verificado')
            ? res.nombre_completo
            : target.nombre || res.nombre_completo,
        verified: Boolean(res.valid || res.validado),
        source: res.fuente || res.source,
      });
      setLookupStates((prev) => ({
        ...prev,
        [idx]: { loading: false, error: null },
      }));
    } catch (err) {
      setLookupStates((prev) => ({
        ...prev,
        [idx]: { loading: false, error: formatPeruLookupError(err) },
      }));
    }
  };

  const handleAddPax = () => {
    onChange((prev) => {
      if (prev.length >= maxExtra) return prev;
      const nextIdx = prev.length + 1;
      return [
        ...prev,
        {
          index: nextIdx,
          seatOrSlotLabel: `${itemNoun} ${nextIdx}`,
          docTipo: 'DNI',
          docNumero: '',
          nombre: '',
          telefono: '',
          verified: false,
        },
      ];
    });
  };

  const handleRemoveLastPax = () => {
    onChange((prev) => {
      if (prev.length <= Math.max(1, minCount)) return prev;
      return prev.slice(0, prev.length - 1);
    });
  };

  return (
    <div className="rounded-2xl border border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-[#FAF7F0] dark:bg-[#0E150F] p-3 sm:p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Users className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#F6C700] shrink-0" />
          <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#041E42] dark:text-[#F6C700]">
            {title} ({passengers.length} {passengers.length === 1 ? 'persona' : 'personas'})
          </span>
        </div>

        {allowAddRemove && (
          <div className="flex items-center gap-1.5">
            {passengers.length > Math.max(1, minCount) && (
              <button
                type="button"
                onClick={handleRemoveLastPax}
                aria-label="Quitar pasajero adicional"
                className="min-h-[32px] px-2 rounded-lg border border-[#D5CBB8] dark:border-white/15 bg-white dark:bg-[#18241A] text-[11px] font-bold text-[#4F5B69] dark:text-[#C8CFC4] inline-flex items-center gap-1"
              >
                <Minus className="w-3 h-3" />
                <span>Quitar</span>
              </button>
            )}
            {passengers.length < maxExtra && (
              <button
                type="button"
                onClick={handleAddPax}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-[11px] font-extrabold inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>Agregar Pax {passengers.length + 1}</span>
              </button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        {passengers.map((pax, idx) => {
          const isPax1 = idx === 0;
          const lookup = lookupStates[idx] || { loading: false, error: null };
          const hasAutoDoc = Boolean(isPax1 && customerDoc?.verificado && pax.docNumero);

          if (isPax1 && hasAutoDoc && !editingPax1) {
            return (
              <div
                key={`pax-card-${pax.index}`}
                className="rounded-xl border border-emerald-400/60 bg-emerald-50/90 dark:bg-emerald-950/35 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <UserCheck className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
                    <span className="text-xs font-extrabold text-[#15803D] dark:text-[#4ADE80] truncate">
                      Pax 1 · Titular automático
                      {pax.seatOrSlotLabel ? ` (${pax.seatOrSlotLabel})` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingPax1(true)}
                    className="text-[11px] font-bold text-[#041E42] dark:text-[#F6C700] underline shrink-0"
                  >
                    Editar Pax 1
                  </button>
                </div>

                <p className="text-xs font-extrabold text-[#041E42] dark:text-[#F5F2E9] truncate">
                  {pax.nombre}
                </p>
                <p className="font-mono-tabular text-[11px] font-semibold text-[#4F5B69] dark:text-[#C8CFC4]">
                  {pax.docTipo}: {pax.docNumero}
                  {pax.telefono ? ` · ${pax.telefono}` : ''}
                </p>
              </div>
            );
          }

          return (
            <div
              key={`pax-card-${pax.index}`}
              className={`rounded-xl border p-3 space-y-2 ${
                isPax1
                  ? 'border-[#C8AE5E]/60 bg-white dark:bg-[#141E16]'
                  : 'border-[#D5CBB8] dark:border-[#C8AE5E]/30 bg-white dark:bg-[#141E16]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#041E42] dark:text-[#F6C700] inline-flex items-center gap-1.5">
                  {isPax1 ? (
                    <BadgeCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#F6C700]" />
                  )}
                  <span>
                    Pax {pax.index}
                    {pax.seatOrSlotLabel ? ` · ${pax.seatOrSlotLabel}` : ''}
                    {!isPax1 ? ' (Llenado manual)' : ''}
                  </span>
                </span>

                <div className="flex items-center gap-2">
                  {isPax1 && customerDoc?.verificado && (
                    <button
                      type="button"
                      onClick={resetPax1FromSession}
                      className="text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80] underline"
                    >
                      Usar mi DNI de ingreso
                    </button>
                  )}
                  {isPax1 && !customerDoc?.verificado && onRequestIdentityGate && (
                    <button
                      type="button"
                      onClick={onRequestIdentityGate}
                      className="px-2.5 py-1 rounded-lg bg-[#F6C700] text-[#041E42] text-[11px] font-extrabold"
                    >
                      Validar titular
                    </button>
                  )}
                  {pax.verified && (
                    <span className="text-[10px] font-bold text-[#15803D] dark:text-[#4ADE80] inline-flex items-center gap-0.5">
                      <BadgeCheck className="w-3 h-3" /> Verificado
                    </span>
                  )}
                </div>
              </div>

              <div className="flex gap-1.5">
                <select
                  aria-label={`Tipo de documento Pax ${pax.index}`}
                  value={pax.docTipo}
                  onChange={(e) => {
                    updatePassenger(idx, {
                      docTipo: e.target.value as 'DNI' | 'RUC' | 'EXTRANJERO',
                      verified: false,
                    });
                    setLookupStates((prev) => ({ ...prev, [idx]: { loading: false, error: null } }));
                  }}
                  className="min-h-[40px] px-2 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#0E150F] text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]"
                >
                  <option value="DNI">DNI</option>
                  <option value="RUC">RUC</option>
                  <option value="EXTRANJERO">Pasaporte</option>
                </select>
                <input
                  type="text"
                  required
                  aria-label={`Número de documento Pax ${pax.index}`}
                  inputMode={pax.docTipo === 'EXTRANJERO' ? 'text' : 'numeric'}
                  maxLength={pax.docTipo === 'DNI' ? 8 : pax.docTipo === 'RUC' ? 11 : 20}
                  value={pax.docNumero}
                  onChange={(e) => {
                    const val =
                      pax.docTipo === 'EXTRANJERO'
                        ? e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')
                        : e.target.value.replace(/\D/g, '');
                    updatePassenger(idx, { docNumero: val, verified: false });
                    setLookupStates((prev) => ({ ...prev, [idx]: { loading: false, error: null } }));
                  }}
                  placeholder={
                    pax.docTipo === 'DNI'
                      ? `DNI 8 dígitos Pax ${pax.index}`
                      : pax.docTipo === 'RUC'
                      ? `RUC 11 dígitos Pax ${pax.index}`
                      : `Pasaporte / CE Pax ${pax.index}`
                  }
                  className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#0E150F] text-xs font-mono-tabular text-[#041E42] dark:text-[#F5F2E9]"
                />
                <button
                  type="button"
                  disabled={lookup.loading}
                  onClick={() => void handleLookupDocForIndex(idx)}
                  title="Buscar datos por DNI en RENIEC"
                  className="min-h-[40px] px-2.5 rounded-xl bg-[#041E42] dark:bg-[#A6904B] text-[#F6C700] dark:text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                >
                  <Search className="w-3 h-3" />
                  <span>{lookup.loading ? '...' : 'Buscar'}</span>
                </button>
              </div>

              <div className={`grid ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'} gap-2`}>
                <input
                  type="text"
                  required
                  aria-label={`Nombre completo Pax ${pax.index}`}
                  value={pax.nombre}
                  onChange={(e) => updatePassenger(idx, { nombre: e.target.value })}
                  placeholder={`Nombre completo Pax ${pax.index} *`}
                  className="min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#0E150F] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                />
                <input
                  type="tel"
                  required={isPax1}
                  aria-label={`WhatsApp o celular Pax ${pax.index}`}
                  value={pax.telefono}
                  onChange={(e) => updatePassenger(idx, { telefono: e.target.value })}
                  placeholder={isPax1 ? 'WhatsApp (+51...)' : 'Celular (opcional)'}
                  className="min-h-[42px] px-3 rounded-xl border border-[#D5CBB8] dark:border-white/15 bg-[#FAF7F0] dark:bg-[#0E150F] text-xs text-[#041E42] dark:text-[#F5F2E9]"
                />
              </div>

              {lookup.error && (
                <p className="text-[11px] font-semibold text-[#E11D48] dark:text-[#FB7185]">
                  {lookup.error}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
