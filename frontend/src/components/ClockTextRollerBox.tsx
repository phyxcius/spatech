import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, CornerDownLeft, Search, SlidersHorizontal } from 'lucide-react';
import { detectSectorIntent } from '../lib/cuscoMarkets.ts';
import type { Rubro } from '../types.ts';

export type RollerTargetTab = 'OFICIOS' | 'DIVISAS' | 'BUTACAS' | 'BODEGA' | 'CAMPO';

export interface RollerPromptItem {
  id: string;
  text: string;
  categoryLabel: string;
  keywords: string;
  rubro?: Rubro;
  targetTab?: RollerTargetTab;
  openConnectedOnly?: boolean;
}

export const CUSCO_ROLLER_PROMPTS: RollerPromptItem[] = [
  {
    id: 'cat-transporte',
    text: 'Taxi InDrive · Movilidad en Cusco',
    categoryLabel: 'TRANSPORTE',
    keywords: 'taxi movilidad aeropuerto traslado chofer auto',
    rubro: 'TRANSPORTE',
  },
  {
    id: 'cat-farmacia',
    text: 'Farmacias & Boticas 24 horas',
    categoryLabel: 'SALUD',
    keywords: 'farmacia botica soroche oxigeno pastillas medicina',
    rubro: 'FARMACIA',
    openConnectedOnly: true,
  },
  {
    id: 'cat-restaurante',
    text: 'Restaurantes & Gastronomía Cusqueña',
    categoryLabel: 'GASTRONOMÍA',
    keywords: 'restaurante comida menu almuerzo cena ceviche pollo',
    rubro: 'RESTAURANTE',
    openConnectedOnly: true,
  },
  {
    id: 'cat-bodega',
    text: 'Bodegas, Viveros & Tiendas',
    categoryLabel: 'TIENDAS',
    keywords: 'bodega vivero tienda abarrotes productos locales',
    targetTab: 'BODEGA',
  },
  {
    id: 'cat-hotel',
    text: 'Hoteles, Hospedajes & Housekeeping',
    categoryLabel: 'HOTELERÍA',
    keywords: 'hotel hospedaje alojamiento habitacion oxigenada housekeeping',
    rubro: 'HOTEL',
    openConnectedOnly: true,
  },
  {
    id: 'cat-paquetes-travel',
    text: 'Paquetes Turísticos · Travel Compositor Cusco',
    categoryLabel: 'PAQUETES',
    keywords: 'paquete paquetes turisticos travel compositor itinerario circuito multidestino cusco machu picchu humantay vinicunca',
    rubro: 'TURISMO',
  },
  {
    id: 'cat-turismo',
    text: 'Tours, Guías & Machu Picchu VIP',
    categoryLabel: 'TURISMO',
    keywords: 'tour guia machu picchu valle sagrado excursion paquetes turisticos',
    rubro: 'TURISMO',
    openConnectedOnly: true,
  },
  {
    id: 'cat-butacas',
    text: 'Butacas VIP · Vinicunca y Rutas',
    categoryLabel: 'RUTAS',
    keywords: 'butacas asiento bus van vinicunca montaña ruta',
    targetTab: 'BUTACAS',
  },
  {
    id: 'cat-divisas',
    text: 'Casas de Cambio · Dólares y Euros',
    categoryLabel: 'DIVISAS',
    keywords: 'divisas dolares euros cambiar casa de cambio tipo cambio',
    rubro: 'CASA_CAMBIO',
    targetTab: 'DIVISAS',
  },
  {
    id: 'cat-sastre',
    text: 'Sastrería, Costura & Confección',
    categoryLabel: 'OFICIOS',
    keywords: 'sastre costura terno pantalon bordado ropa arreglos',
    targetTab: 'OFICIOS',
  },
  {
    id: 'cat-gasfitero',
    text: 'Gasfitería, Fontanería & Tuberías',
    categoryLabel: 'OFICIOS',
    keywords: 'gasfitero fontanero plomero fuga agua caño baño',
    targetTab: 'OFICIOS',
  },
  {
    id: 'cat-electricista',
    text: 'Electricidad, Cableado & Tableros',
    categoryLabel: 'OFICIOS',
    keywords: 'electricista luz tablero cortocircuito instalacion',
    targetTab: 'OFICIOS',
  },
  {
    id: 'cat-mecanico',
    text: 'Mecánica Automotriz & Auxilio Vial',
    categoryLabel: 'OFICIOS',
    keywords: 'mecanico carro auto llanta bateria auxilio',
    targetTab: 'OFICIOS',
  },
  {
    id: 'cat-albanil',
    text: 'Albañilería, Pintura & Carpintería',
    categoryLabel: 'OFICIOS',
    keywords: 'albanil pintor carpintero madera obra construccion',
    targetTab: 'OFICIOS',
  },
  {
    id: 'cat-tecnico',
    text: 'Técnico de Celulares & Cómputo',
    categoryLabel: 'TECNOLOGÍA',
    keywords: 'tecnico celular laptop pantalla computadora reparacion',
    targetTab: 'OFICIOS',
  },
  {
    id: 'cat-panadero',
    text: 'Panadería, Pastelería & Catering',
    categoryLabel: 'PANADERÍA',
    keywords: 'panadero pan tortas pasteleria bocaditos',
    rubro: 'RESTAURANTE',
  },
  {
    id: 'cat-campo',
    text: 'Campo Directo · Productores B2B',
    categoryLabel: 'AGRO',
    keywords: 'campo papa maiz queso productores agricola cosecha',
    targetTab: 'CAMPO',
  },
];

interface ClockTextRollerBoxProps {
  value: string;
  onChangeText: (nextText: string, rubro?: Rubro) => void;
  onSubmitPrompt: (promptText: string, rubro?: Rubro, targetTab?: RollerTargetTab) => void;
  items?: RollerPromptItem[];
}

const ITEM_HEIGHT = 48;

const ROLLER_STOP_WORDS = new Set(['para', 'con', 'por', 'los', 'las', 'del', 'una', 'uno', 'que', 'quiero']);

function normalizeRollerStr(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export const ClockTextRollerBox: React.FC<ClockTextRollerBoxProps> = ({
  value,
  onChangeText,
  onSubmitPrompt,
  items = CUSCO_ROLLER_PROMPTS,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollTimeoutRef = useRef<number | null>(null);
  const userInteractedRef = useRef(false);
  const [expanded, setExpanded] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const effectiveItems = useMemo<RollerPromptItem[]>(() => {
    const qNorm = normalizeRollerStr(categoryFilter);
    if (!qNorm) return items;

    const tokens = qNorm
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !ROLLER_STOP_WORDS.has(w));

    const scored = items
      .map((it) => {
        const hay = normalizeRollerStr(`${it.text} ${it.categoryLabel} ${it.keywords}`);
        if (hay.includes(qNorm)) return { it, score: 100 };
        if (tokens.length === 0) return { it, score: 0 };
        const hits = tokens.filter((t) => hay.includes(t)).length;
        return { it, score: hits };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.it);

    if (scored.length > 0) return scored;

    const inferredSector = detectSectorIntent(categoryFilter);
    return [
      {
        id: 'cat-custom-search',
        text: `Buscar "${categoryFilter.trim()}" en Cusco`,
        categoryLabel: inferredSector.sectorKey === 'TURISMO' ? 'TURISMO' : 'PERSONALIZADO',
        keywords: categoryFilter.trim(),
        rubro: inferredSector.rubroBase,
      },
      ...items.slice(0, 5),
    ];
  }, [categoryFilter, items]);

  useEffect(() => {
    setActiveIndex(0);
    userInteractedRef.current = false;
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [categoryFilter]);

  function scrollToIndex(idx: number, smooth = true) {
    const clamped = Math.max(0, Math.min(effectiveItems.length - 1, idx));
    userInteractedRef.current = true;
    setActiveIndex(clamped);
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({
        top: clamped * ITEM_HEIGHT,
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
    const chosen = effectiveItems[clamped];
    if (chosen) {
      onChangeText(chosen.text, chosen.rubro);
    }
  }

  useEffect(() => {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return;
    let idx = effectiveItems.findIndex((it) => it.text.toLowerCase() === trimmed);
    if (idx < 0) {
      const sector = detectSectorIntent(value);
      if (sector.sectorKey === 'TURISMO') {
        idx = effectiveItems.findIndex((it) => it.id === 'cat-paquetes-travel' || it.rubro === 'TURISMO');
      } else if (sector.sectorKey === 'CASA_CAMBIO') {
        idx = effectiveItems.findIndex((it) => it.targetTab === 'DIVISAS' || it.rubro === 'CASA_CAMBIO');
      } else if (sector.sectorKey === 'OFICIO_ESPECIFICO') {
        idx = effectiveItems.findIndex(
          (it) =>
            it.targetTab === 'OFICIOS' &&
            trimmed.split(/\s+/).some((w) => w.length >= 4 && `${it.text} ${it.keywords}`.toLowerCase().includes(w))
        );
      } else {
        idx = effectiveItems.findIndex((it) => it.rubro === sector.rubroBase);
      }
    }
    if (idx >= 0 && idx !== activeIndex) {
      userInteractedRef.current = false;
      setActiveIndex(idx);
      const el = scrollRef.current;
      if (el) {
        el.scrollTo({ top: idx * ITEM_HEIGHT, behavior: 'smooth' });
      }
    }
  }, [value, effectiveItems]);

  function handleContainerScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const rawIdx = Math.round(el.scrollTop / ITEM_HEIGHT);
    const clamped = Math.max(0, Math.min(effectiveItems.length - 1, rawIdx));
    if (clamped !== activeIndex) {
      setActiveIndex(clamped);
    }
    if (scrollTimeoutRef.current) {
      window.clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = window.setTimeout(() => {
      const snapped = Math.max(
        0,
        Math.min(effectiveItems.length - 1, Math.round((scrollRef.current?.scrollTop ?? 0) / ITEM_HEIGHT))
      );
      setActiveIndex(snapped);
      const item = effectiveItems[snapped];
      if (userInteractedRef.current && item && item.text !== value) {
        userInteractedRef.current = false;
        onChangeText(item.text, item.rubro);
      }
    }, 100);
  }

  const currentItem = effectiveItems[activeIndex] || effectiveItems[0];

  function handleConfirmItem(item: RollerPromptItem) {
    const rawFilter = categoryFilter.trim();
    const rawVal = value.trim();
    const contextualSource = rawFilter || rawVal;
    const cleanPrompt =
      item.id === 'cat-custom-search' && rawFilter
        ? rawFilter
        : item.id === 'cat-paquetes-travel' && /(machu|vinicunca|humantay|valle)/i.test(contextualSource)
          ? contextualSource
          : item.openConnectedOnly
            ? ''
            : item.text;
    onSubmitPrompt(cleanPrompt, item.rubro, item.targetTab);
  }

  return (
    <div className="w-full max-w-xl mx-auto rounded-3xl border border-[#D5CBB8] bg-[#FDFBF7] shadow-[0_4px_18px_rgba(28,37,44,0.06)] overflow-hidden text-left">
      {/* Cabecera tipo configurador con buscador de categorías integrado */}
      <div className="px-3.5 py-2.5 border-b border-[#E6DFD3] bg-[#FAF8F5] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#8A6820] shrink-0" />
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#8A6820] truncate">
              Buscador de Categorías · Rollo estilo Reloj
            </span>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-[11px] font-bold text-[#04334B] hover:underline whitespace-nowrap shrink-0 px-1.5 py-0.5"
          >
            {expanded ? 'Ocultar' : 'Abrir rollo'}
          </button>
        </div>

        <div className="flex items-center gap-2 px-3 rounded-xl bg-white border border-[#D5CBB8] focus-within:border-[#04334B]">
          <Search className="w-3.5 h-3.5 text-[#5A6570] shrink-0" />
          <input
            type="text"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              if (!expanded) setExpanded(true);
            }}
            placeholder="Filtra categoría o rubro (ej: sastre, taxi, hotel, botica...)"
            aria-label="Filtrar categorías en el rollo de texto"
            className="w-full min-w-0 min-h-[38px] bg-transparent text-xs sm:text-sm text-[#1C252C] placeholder:text-[#8A949E] focus:outline-none"
          />
          {categoryFilter && (
            <button
              type="button"
              onClick={() => setCategoryFilter('')}
              className="text-[11px] font-bold text-[#5A6570] hover:text-[#1C252C] shrink-0"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="flex items-stretch gap-2.5 px-3 py-2.5 bg-[#FDFBF7]">
          {/* Tambor vertical tipo configurador de reloj Samsung/iOS */}
          <div className="relative flex-1 min-w-0 h-[144px] overflow-hidden rounded-2xl bg-white border border-[#E6DFD3]">
            {/* Banda central enfocada */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-2 right-2 top-[48px] h-[48px] rounded-xl bg-[#FBF5E4]/85 border-y border-[#D9AA00]/45 z-0"
            />
            {/* Gradiente superior */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 right-0 h-11 bg-gradient-to-b from-white via-white/85 to-transparent z-10"
            />
            {/* Gradiente inferior */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 right-0 h-11 bg-gradient-to-t from-white via-white/85 to-transparent z-10"
            />

            <div
              ref={scrollRef}
              onScroll={handleContainerScroll}
              onPointerDown={() => {
                userInteractedRef.current = true;
              }}
              onWheel={() => {
                userInteractedRef.current = true;
              }}
              onTouchStart={() => {
                userInteractedRef.current = true;
              }}
              role="listbox"
              aria-label="Rollo de categorías La Chuspa"
              className="relative z-10 h-full overflow-y-auto snap-y snap-mandatory"
              style={{ scrollbarWidth: 'none' }}
            >
              <div style={{ height: `${ITEM_HEIGHT}px` }} aria-hidden="true" />

              {effectiveItems.map((item, idx) => {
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
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isCenter}
                    onClick={() => {
                      if (isCenter) {
                        handleConfirmItem(item);
                      } else {
                        scrollToIndex(idx, true);
                      }
                    }}
                    style={{ height: `${ITEM_HEIGHT}px` }}
                    className={`w-full snap-center px-3.5 flex items-center justify-between gap-2 text-left transition-all duration-150 ${opacityClass}`}
                  >
                    <span
                      className={`truncate ${
                        isCenter
                          ? 'text-sm sm:text-base font-extrabold text-[#04334B]'
                          : 'text-xs sm:text-sm font-semibold text-[#64748B]'
                      }`}
                    >
                      {item.text}
                    </span>
                    <span
                      className={`text-[10px] font-mono-tabular font-bold whitespace-nowrap shrink-0 ${
                        isCenter ? 'text-[#8A6820]' : 'text-[#94A3B8]'
                      }`}
                    >
                      {item.categoryLabel}
                    </span>
                  </button>
                );
              })}

              <div style={{ height: `${ITEM_HEIGHT}px` }} aria-hidden="true" />
            </div>
          </div>

          {/* Controles táctiles laterales (subir / ir / bajar) */}
          <div className="flex flex-col justify-between gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollToIndex(activeIndex - 1, true)}
              disabled={activeIndex <= 0}
              aria-label="Categoría anterior"
              className="w-11 h-11 rounded-xl border border-[#D5CBB8] bg-white text-[#04334B] flex items-center justify-center hover:bg-[#FAF8F5] disabled:opacity-35 chuspa-tactile-btn"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (currentItem) handleConfirmItem(currentItem);
              }}
              aria-label="Buscar categoría seleccionada"
              title="Buscar esta categoría"
              className="w-11 h-11 rounded-xl bg-[#F5C400] hover:bg-[#E2B400] border border-[#D9AA00] text-[#04334B] flex items-center justify-center shadow-xs chuspa-tactile-btn"
            >
              <CornerDownLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollToIndex(activeIndex + 1, true)}
              disabled={activeIndex >= effectiveItems.length - 1}
              aria-label="Siguiente categoría"
              className="w-11 h-11 rounded-xl border border-[#D5CBB8] bg-white text-[#04334B] flex items-center justify-center hover:bg-[#FAF8F5] disabled:opacity-35 chuspa-tactile-btn"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
