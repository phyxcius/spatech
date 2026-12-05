import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, CornerDownLeft, Search, Store } from 'lucide-react';
import { RUBRO_LABELS, type Rubro } from '../types.ts';

export interface BusinessRollerItem {
  codigo: string;
  nombre: string;
  rubro: Rubro;
  zona?: string;
  demoPin?: string;
}

interface BusinessRollerBoxProps {
  title?: string;
  subtitle?: string;
  items: BusinessRollerItem[];
  selectedCodigo: string;
  onSelectCodigo: (codigo: string, autoPin?: string) => void;
  onConfirmCodigo?: (codigo: string, autoPin?: string) => void;
  confirmLabel?: string;
  compact?: boolean;
}

const ITEM_HEIGHT = 48;

export const BusinessRollerBox: React.FC<BusinessRollerBoxProps> = ({
  title = 'Rollo de Negocios · Selector rápido',
  subtitle,
  items,
  selectedCodigo,
  onSelectCodigo,
  onConfirmCodigo,
  confirmLabel = 'Seleccionar',
  compact = false,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollTimeoutRef = useRef<number | null>(null);
  const [expanded, setExpanded] = useState(!compact);
  const [filterText, setFilterText] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const filteredItems = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (b) =>
        b.nombre.toLowerCase().includes(q) ||
        b.codigo.toLowerCase().includes(q) ||
        (RUBRO_LABELS[b.rubro] || b.rubro).toLowerCase().includes(q) ||
        (b.zona || '').toLowerCase().includes(q)
    );
  }, [items, filterText]);

  useEffect(() => {
    const idx = filteredItems.findIndex((b) => b.codigo === selectedCodigo);
    const nextIdx = idx >= 0 ? idx : 0;
    setActiveIndex(nextIdx);
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: nextIdx * ITEM_HEIGHT, behavior: 'auto' });
    }
  }, [selectedCodigo, filteredItems.length]);

  function scrollToIndex(idx: number, smooth = true) {
    if (filteredItems.length === 0) return;
    const clamped = Math.max(0, Math.min(filteredItems.length - 1, idx));
    setActiveIndex(clamped);
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: clamped * ITEM_HEIGHT,
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
    const chosen = filteredItems[clamped];
    if (chosen) {
      onSelectCodigo(chosen.codigo, chosen.demoPin);
    }
  }

  function handleContainerScroll() {
    const el = scrollRef.current;
    if (!el || filteredItems.length === 0) return;
    const rawIdx = Math.round(el.scrollTop / ITEM_HEIGHT);
    const clamped = Math.max(0, Math.min(filteredItems.length - 1, rawIdx));
    if (clamped !== activeIndex) {
      setActiveIndex(clamped);
    }
    if (scrollTimeoutRef.current) {
      window.clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = window.setTimeout(() => {
      const snapped = Math.max(
        0,
        Math.min(
          filteredItems.length - 1,
          Math.round((scrollRef.current?.scrollTop ?? 0) / ITEM_HEIGHT)
        )
      );
      setActiveIndex(snapped);
      const chosen = filteredItems[snapped];
      if (chosen && chosen.codigo !== selectedCodigo) {
        onSelectCodigo(chosen.codigo, chosen.demoPin);
      }
    }, 100);
  }

  const currentItem = filteredItems[activeIndex] || filteredItems[0] || null;

  return (
    <div className="w-full rounded-2xl border border-[#E2D9C6] dark:border-[#243227] bg-[#FAF7F0] dark:bg-[#141E16] shadow-[0_3px_14px_rgba(4,30,66,0.06)] overflow-hidden text-left">
      <div className="px-3.5 py-2.5 border-b border-[#E2D9C6] dark:border-[#243227] bg-[#F5F2EA] dark:bg-[#18241A] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Store className="w-4 h-4 text-[#8C7330] dark:text-[#C8AE5E] shrink-0" />
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#041E42] dark:text-[#F5F2E9] block truncate">
                {title}
              </span>
              {subtitle && (
                <span className="text-[11px] text-[#4F5B69] dark:text-[#B8B2A4] block truncate">{subtitle}</span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#141E16] border border-[#E2D9C6] dark:border-[#2E3D31] text-[11px] font-bold text-[#041E42] dark:text-[#C8AE5E] whitespace-nowrap shrink-0"
          >
            {expanded ? 'Ocultar rollo' : 'Abrir rollo'}
          </button>
        </div>

        {expanded && (
          <div className="flex items-center gap-2 px-3 rounded-xl bg-white dark:bg-[#0E150F] border border-[#E2D9C6] dark:border-[#2E3D31] focus-within:border-[#041E42] dark:focus-within:border-[#C8AE5E]">
            <Search className="w-3.5 h-3.5 text-[#4F5B69] dark:text-[#B8B2A4] shrink-0" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Buscar negocio, rubro o código (ej: Palacio, NEG-TX-01...)"
              aria-label="Filtrar negocios en el rollo"
              className="w-full min-w-0 min-h-[38px] bg-transparent text-xs sm:text-sm text-[#041E42] dark:text-[#F5F2E9] placeholder:text-[#8A949E] dark:placeholder:text-[#7E887C] focus:outline-none"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                className="text-[11px] font-bold text-[#4F5B69] dark:text-[#B8B2A4] hover:text-[#041E42] dark:hover:text-[#F5F2E9] shrink-0"
              >
                Limpiar
              </button>
            )}
          </div>
        )}
      </div>

      {expanded && (
        <div className="flex items-stretch gap-2.5 px-3 py-2.5 bg-[#FAF7F0] dark:bg-[#141E16]">
          <div className="relative flex-1 min-w-0 h-[144px] overflow-hidden rounded-2xl bg-white dark:bg-[#0E150F] border border-[#E2D9C6] dark:border-[#243227]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-2 right-2 top-[48px] h-[48px] rounded-xl bg-[#FFF6D6]/85 dark:bg-[#A6904B]/18 border-y border-[#D9B000]/45 dark:border-[#C8AE5E]/45 z-0"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 right-0 h-11 bg-gradient-to-b from-white via-white/85 dark:from-[#0E150F] dark:via-[#0E150F]/85 to-transparent z-10"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 right-0 h-11 bg-gradient-to-t from-white via-white/85 dark:from-[#0E150F] dark:via-[#0E150F]/85 to-transparent z-10"
            />

            {filteredItems.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#4F5B69] dark:text-[#B8B2A4] px-4 text-center">
                No se encontraron negocios con ese filtro.
              </div>
            ) : (
              <div
                ref={scrollRef}
                onScroll={handleContainerScroll}
                role="listbox"
                aria-label="Rollo de negocios La Chuspa"
                className="relative z-10 h-full overflow-y-auto snap-y snap-mandatory"
                style={{ scrollbarWidth: 'none' }}
              >
                <div style={{ height: `${ITEM_HEIGHT}px` }} aria-hidden="true" />
                {filteredItems.map((item, idx) => {
                  const dist = Math.abs(idx - activeIndex);
                  const isCenter = dist === 0;
                  const opacityClass =
                    dist === 0
                      ? 'opacity-100 scale-100'
                      : dist === 1
                        ? 'opacity-50 scale-[0.94]'
                        : 'opacity-20 scale-[0.88]';
                  return (
                    <button
                      key={item.codigo}
                      type="button"
                      role="option"
                      aria-selected={isCenter}
                      onClick={() => {
                        if (isCenter) {
                          if (onConfirmCodigo) {
                            onConfirmCodigo(item.codigo, item.demoPin);
                          } else {
                            onSelectCodigo(item.codigo, item.demoPin);
                          }
                        } else {
                          scrollToIndex(idx, true);
                        }
                      }}
                      style={{ height: `${ITEM_HEIGHT}px` }}
                      className={`w-full snap-center px-3.5 flex items-center justify-between gap-2 text-left transition-all duration-150 ${opacityClass}`}
                    >
                      <div className="min-w-0">
                        <span
                          className={`block truncate ${
                            isCenter
                              ? 'text-sm font-extrabold text-[#041E42] dark:text-[#F5F2E9]'
                              : 'text-xs font-semibold text-[#4F5B69] dark:text-[#8E968C]'
                          }`}
                        >
                          {item.nombre}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-mono-tabular font-bold whitespace-nowrap shrink-0 ${
                          isCenter ? 'text-[#8C7330] dark:text-[#C8AE5E]' : 'text-[#7E8894] dark:text-[#6B736A]'
                        }`}
                      >
                        {item.codigo} · {RUBRO_LABELS[item.rubro] || item.rubro}
                      </span>
                    </button>
                  );
                })}
                <div style={{ height: `${ITEM_HEIGHT}px` }} aria-hidden="true" />
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollToIndex(activeIndex - 1, true)}
              disabled={activeIndex <= 0}
              aria-label="Negocio anterior"
              className="w-11 h-11 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center hover:bg-[#F5F2EA] dark:hover:bg-[#1F2D21] disabled:opacity-35 chuspa-tactile-btn"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (currentItem) {
                  onSelectCodigo(currentItem.codigo, currentItem.demoPin);
                  onConfirmCodigo?.(currentItem.codigo, currentItem.demoPin);
                }
              }}
              aria-label={confirmLabel}
              title={confirmLabel}
              className="w-11 h-11 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] border border-[#D9B000] dark:border-[#C8AE5E] text-[#041E42] dark:text-[#0E150F] flex items-center justify-center shadow-xs chuspa-tactile-btn"
            >
              <CornerDownLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollToIndex(activeIndex + 1, true)}
              disabled={activeIndex >= filteredItems.length - 1}
              aria-label="Siguiente negocio"
              className="w-11 h-11 rounded-xl border border-[#E2D9C6] dark:border-[#2E3D31] bg-white dark:bg-[#18241A] text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center hover:bg-[#F5F2EA] dark:hover:bg-[#1F2D21] disabled:opacity-35 chuspa-tactile-btn"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
