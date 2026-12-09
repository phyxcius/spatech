import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Search, Store } from 'lucide-react';

export interface SwitcherCardItem {
  id: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  metric?: string;
  active?: boolean;
  icon?: React.ReactNode;
  accentGradient?: string;
  onClick: () => void;
}

interface RevolutSwitcherBarProps {
  heading: string;
  subheading?: string;
  items: SwitcherCardItem[];
  rightAction?: React.ReactNode;
}

const COVER_PALETTES = [
  'linear-gradient(145deg, #041E42 0%, #0A2E5C 60%, #1D56F0 100%)',
  'linear-gradient(145deg, #8C7330 0%, #A6904B 55%, #F6C700 100%)',
  'linear-gradient(145deg, #0E150F 0%, #19291C 58%, #A6904B 100%)',
  'linear-gradient(145deg, #166534 0%, #16A34A 60%, #4ADE80 100%)',
  'linear-gradient(145deg, #1E3A8A 0%, #1D56F0 62%, #60A5FA 100%)',
  'linear-gradient(145deg, #6E5921 0%, #A6904B 62%, #E8D599 100%)',
  'linear-gradient(145deg, #041E42 0%, #172B4D 62%, #A6904B 100%)',
];

/**
 * Carrusel 3D estilo iTunes Cover Flow con relieve táctil (cálido y sin desborde horizontal)
 * para cambiar rápidamente entre categorías, servicios o negocios.
 */
export const RevolutSwitcherBar: React.FC<RevolutSwitcherBarProps> = ({
  heading,
  subheading,
  items,
  rightAction,
}) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const dragStartXRef = useRef<number | null>(null);
  const wheelLockRef = useRef<number>(0);

  useEffect(() => {
    const matched = items.findIndex((i) => i.active);
    if (matched >= 0) {
      setActiveIdx(matched);
    } else if (activeIdx >= items.length && items.length > 0) {
      setActiveIdx(0);
    }
  }, [items]);

  if (items.length === 0) return null;

  const safeIdx = Math.max(0, Math.min(items.length - 1, activeIdx));
  const activeItem = items[safeIdx];

  function stepIndex(delta: number) {
    setActiveIdx((prev) => Math.max(0, Math.min(items.length - 1, prev + delta)));
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    dragStartXRef.current = e.clientX;
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    if (Math.abs(dx) > 36) {
      stepIndex(dx < 0 ? 1 : -1);
    }
  }

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0;
    if (Math.abs(delta) < 12) return;
    const now = Date.now();
    if (now - wheelLockRef.current < 160) return;
    wheelLockRef.current = now;
    stepIndex(delta > 0 ? 1 : -1);
  }

  return (
    <section
      aria-label={heading}
      className="rounded-3xl glass-card p-4 sm:p-5 space-y-3 overflow-hidden min-w-0 w-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8C7330] dark:text-[#C8AE5E]">
            {heading}
          </p>
          {subheading && (
            <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4] mt-0.5 break-words">{subheading}</p>
          )}
        </div>
        {rightAction && <div className="shrink-0">{rightAction}</div>}
      </div>

      {/* Escenario 3D Cover Flow estilo iTunes */}
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        className="relative w-full h-[196px] sm:h-[218px] overflow-hidden select-none touch-pan-y"
        style={{ perspective: '1100px' }}
      >
        <div
          className="relative w-full h-full flex items-center justify-center"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {items.map((item, idx) => {
            const offset = idx - safeIdx;
            const abs = Math.abs(offset);
            if (abs > 4) return null;

            const isCenter = offset === 0;
            const sign = offset < 0 ? -1 : 1;
            const shiftX = isCenter ? 0 : sign * (102 + (abs - 1) * 56);
            const depthZ = isCenter ? 46 : -abs * 68;
            const rotY = isCenter ? 0 : -sign * 36;
            const scale = isCenter ? 1 : Math.max(0.7, 1 - abs * 0.11);
            const opacity = isCenter ? 1 : Math.max(0.28, 1 - abs * 0.22);
            const zIndex = 40 - abs;
            const coverBg = item.accentGradient || COVER_PALETTES[idx % COVER_PALETTES.length];
            const isLightGold = !item.accentGradient && idx % COVER_PALETTES.length === 1;

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (isCenter) {
                    item.onClick();
                  } else {
                    setActiveIdx(idx);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isCenter) {
                      item.onClick();
                    } else {
                      setActiveIdx(idx);
                    }
                  }
                }}
                aria-label={`${item.title} · ${item.eyebrow}`}
                style={{
                  transform: `translate3d(${shiftX}px, 0px, ${depthZ}px) rotateY(${rotY}deg) scale(${scale})`,
                  zIndex,
                  opacity,
                  transition: 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms ease',
                }}
                className={`absolute w-[166px] h-[166px] sm:w-[186px] sm:h-[186px] rounded-2xl overflow-hidden text-left cursor-pointer border-2 transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#041E42] ${
                  isCenter
                    ? 'border-[#041E42] dark:border-[#C8AE5E] ring-2 ring-[#F6C700]/75 shadow-[0_18px_36px_-10px_rgba(4,30,66,0.45)]'
                    : 'border-white/80 dark:border-[#C8AE5E]/30 shadow-[0_10px_22px_-8px_rgba(4,30,66,0.28)]'
                }`}
              >
                {/* Portada estilo álbum Cover Flow */}
                <div
                  className="w-full h-full p-3.5 sm:p-4 flex flex-col justify-between relative"
                  style={{ background: coverBg }}
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-tr from-black/25 via-transparent to-white/20 pointer-events-none"
                  />

                  <div className="relative z-10 flex items-start justify-between gap-2">
                    <span
                      className={`text-[10px] font-extrabold uppercase tracking-[0.14em] truncate ${
                        isLightGold ? 'text-[#041E42]/85' : 'text-white/85'
                      }`}
                    >
                      {item.eyebrow}
                    </span>
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                        isLightGold
                          ? 'bg-[#041E42]/18 border-[#041E42]/25 text-[#041E42]'
                          : 'bg-white/22 border-white/30 text-white'
                      }`}
                    >
                      {item.icon || <Store className="w-4 h-4" />}
                    </span>
                  </div>

                  <div className="relative z-10 space-y-1">
                    <p
                      className={`font-display text-lg sm:text-xl font-bold leading-tight line-clamp-2 ${
                        isLightGold ? 'text-[#041E42]' : 'text-white'
                      }`}
                    >
                      {item.title}
                    </p>
                    <div className="flex items-end justify-between gap-1.5">
                      {item.metric ? (
                        <p
                          className={`text-[11px] font-mono-tabular font-bold truncate ${
                            isLightGold ? 'text-[#041E42]' : 'text-[#F6C700]'
                          }`}
                        >
                          {item.metric}
                        </p>
                      ) : (
                        <span />
                      )}
                      {isCenter && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            item.onClick();
                          }}
                          aria-label={`Buscar negocios en ${item.title}`}
                          className={`shrink-0 px-2 py-1 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 border shadow-xs transition-transform active:scale-95 ${
                            isLightGold
                              ? 'bg-[#041E42] text-[#F6C700] border-[#041E42]'
                              : 'bg-white/95 text-[#041E42] border-white'
                          }`}
                        >
                          <Search className="w-2.5 h-2.5" />
                          <span>Buscar</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Botones laterales izquierda/derecha */}
        <button
          type="button"
          onClick={() => stepIndex(-1)}
          disabled={safeIdx <= 0}
          aria-label="Tarjeta anterior"
          className="absolute left-1 sm:left-2 top-1/2 -translate-y-1/2 z-50 w-9 h-9 rounded-full bg-white/95 dark:bg-[#141E16]/95 border border-[#E2D9C6] dark:border-[#C8AE5E]/30 text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center shadow-md hover:bg-white dark:hover:bg-[#18241A] disabled:opacity-30"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => stepIndex(1)}
          disabled={safeIdx >= items.length - 1}
          aria-label="Siguiente tarjeta"
          className="absolute right-1 sm:right-2 top-1/2 -translate-y-1/2 z-50 w-9 h-9 rounded-full bg-white/95 dark:bg-[#141E16]/95 border border-[#E2D9C6] dark:border-[#C8AE5E]/30 text-[#041E42] dark:text-[#F5F2E9] flex items-center justify-center shadow-md hover:bg-white dark:hover:bg-[#18241A] disabled:opacity-30"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Pie centrado estilo iTunes Cover Flow (Título + Subtítulo + Abrir) */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-2 border-t border-[#E2D9C6] dark:border-[#243227]">
        <div className="text-center sm:text-left min-w-0 flex-1">
          <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">{activeItem.title}</p>
          <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4] truncate">
            {activeItem.subtitle || activeItem.eyebrow}
            {activeItem.metric ? ` · ${activeItem.metric}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {items.map((it, i) => (
              <button
                key={it.id}
                type="button"
                onClick={() => setActiveIdx(i)}
                className={`h-1.5 rounded-full transition-all ${
                  i === safeIdx ? 'w-5 bg-[#041E42] dark:bg-[#C8AE5E]' : 'w-1.5 bg-[#D8D0BE] dark:bg-white/25'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={activeItem.onClick}
            className="min-h-[38px] px-4 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] dark:border-[#C8AE5E] dark:text-[#0E150F] text-xs font-extrabold inline-flex items-center gap-1.5 chuspa-tactile-btn"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Buscar negocios</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};

export interface ExecutiveMetricItem {
  id: string;
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'positive' | 'warning' | 'accent';
}

interface ExecutiveKpiStripProps {
  metrics: ExecutiveMetricItem[];
}

/**
 * Strip ejecutivo de 3 a 4 métricas clave inspirado en Stripe y Shopify:
 * superficies claras, tipografía grande tabular y lectura inmediata.
 */
export const ExecutiveKpiStrip: React.FC<ExecutiveKpiStripProps> = ({ metrics }) => {
  const visible = metrics.slice(0, 5);
  if (visible.length === 0) return null;

  return (
    <div
      className={`grid grid-cols-2 ${
        visible.length === 5
          ? 'lg:grid-cols-5'
          : visible.length === 3
            ? 'lg:grid-cols-3'
            : 'lg:grid-cols-4'
      } gap-3`}
    >
      {visible.map((m) => {
        const valueColor =
          m.tone === 'positive'
            ? 'text-[#16A34A] dark:text-[#4ADE80]'
            : m.tone === 'warning'
              ? 'text-[#8C7330] dark:text-[#C8AE5E]'
              : m.tone === 'accent'
                ? 'text-[#1D56F0] dark:text-[#60A5FA]'
                : 'text-[#041E42] dark:text-[#F5F2E9]';
        return (
          <div
            key={m.id}
            className="rounded-2xl glass-card-interactive px-4 py-3.5 space-y-1"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#4F5B69] dark:text-[#B8B2A4] truncate">
              {m.label}
            </p>
            <p className={`font-mono-tabular text-xl sm:text-2xl font-bold ${valueColor}`}>
              {m.value}
            </p>
            {m.hint && (
              <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4] truncate">{m.hint}</p>
            )}
          </div>
        );
      })}
    </div>
  );
};
