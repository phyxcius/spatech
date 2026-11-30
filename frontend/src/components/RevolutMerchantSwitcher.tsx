import React from 'react';
import { ArrowRight, Store } from 'lucide-react';

export interface SwitcherCardItem {
  id: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  metric?: string;
  active?: boolean;
  icon?: React.ReactNode;
  onClick: () => void;
}

interface RevolutSwitcherBarProps {
  heading: string;
  subheading?: string;
  items: SwitcherCardItem[];
  rightAction?: React.ReactNode;
}

/**
 * Selector superior deslizable con relieve táctil (inspirado en Revolut + Shopify)
 * para cambiar rápidamente entre rubros o negocios sin perder contexto.
 */
export const RevolutSwitcherBar: React.FC<RevolutSwitcherBarProps> = ({
  heading,
  subheading,
  items,
  rightAction,
}) => {
  if (items.length === 0) return null;

  return (
    <section
      aria-label={heading}
      className="rounded-3xl chuspa-cream-card p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A6820]">
            {heading}
          </p>
          {subheading && (
            <p className="text-xs text-[#5A6570] mt-0.5 truncate">{subheading}</p>
          )}
        </div>
        {rightAction && <div className="shrink-0">{rightAction}</div>}
      </div>

      <div className="flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory pb-1.5 chuspa-edge-scroll">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            className={`snap-start min-w-[205px] sm:min-w-[225px] max-w-[250px] shrink-0 rounded-2xl p-3.5 text-left transition-all flex flex-col justify-between gap-2.5 min-h-[104px] border chuspa-tactile-btn ${
              item.active
                ? 'bg-[#FFFDF4] border-[#04334B] ring-2 ring-[#F5C400]/70'
                : 'bg-white border-[#E6DFD3] hover:border-[#C5B9A3]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#5A6570] truncate">
                {item.eyebrow}
              </span>
              {item.icon ? (
                <span
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 border ${
                    item.active
                      ? 'bg-[#F5C400] border-[#D9AA00] text-[#04334B]'
                      : 'bg-[#FAF8F5] border-[#E6DFD3] text-[#04334B]'
                  }`}
                >
                  {item.icon}
                </span>
              ) : (
                <Store className="w-4 h-4 text-[#8A6820] shrink-0" />
              )}
            </div>

            <div className="space-y-0.5">
              <p className="text-sm font-bold text-[#1C252C] truncate">{item.title}</p>
              {item.subtitle && (
                <p className="text-[11px] text-[#5A6570] truncate">{item.subtitle}</p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1.5 chuspa-ticket-divider text-[11px]">
              <span className="font-mono-tabular font-bold text-[#04334B] truncate">
                {item.metric || 'Abrir'}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#5A6570] shrink-0" />
            </div>
          </button>
        ))}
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
  const visible = metrics.slice(0, 4);
  if (visible.length === 0) return null;

  return (
    <div
      className={`grid grid-cols-2 ${
        visible.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
      } gap-3`}
    >
      {visible.map((m) => {
        const valueColor =
          m.tone === 'positive'
            ? 'text-[#15803D]'
            : m.tone === 'warning'
              ? 'text-[#B45309]'
              : m.tone === 'accent'
                ? 'text-[#1565F5]'
                : 'text-[#1C252C]';
        return (
          <div
            key={m.id}
            className="rounded-2xl bg-white border border-[#E6DFD3] px-4 py-3.5 space-y-1 shadow-[0_1px_2px_rgba(28,37,44,0.03)]"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5A6570] truncate">
              {m.label}
            </p>
            <p className={`font-mono-tabular text-xl sm:text-2xl font-bold ${valueColor}`}>
              {m.value}
            </p>
            {m.hint && (
              <p className="text-[11px] text-[#5A6570] truncate">{m.hint}</p>
            )}
          </div>
        );
      })}
    </div>
  );
};
