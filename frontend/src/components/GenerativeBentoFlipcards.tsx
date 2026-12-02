import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Grid,
  Layers,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Navigation,
  Search,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import {
  ALPHABET_LETTERS,
  buildAlphabetCategories,
  matchesAlphabetFilter,
  type AlphabetCategoryItem,
  type AlphabetLetter,
} from '../lib/alphabetCategories.ts';
import {
  buildGenerativeUiPlan,
  resolveFlipcardPhoto,
} from '../lib/generativeCardMedia.ts';
import {
  formatSoles,
  RUBRO_LABELS,
  type ConciergeOpcion,
  type DirectorioNegocio,
  type Rubro,
  type ServicioCatalogo,
} from '../types.ts';
import { CuscoGeoMap, type GeoMapPin } from './CuscoGeoMap.tsx';
import { DynamicRubroFields } from './DynamicRubroFields.tsx';

export interface GenerativeBentoFlipcardsProps {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  query: string;
  activeCategory: Rubro;
  modoResultado: 'NEGOCIOS' | 'PRODUCTOS';
  opciones: ConciergeOpcion[];
  directorio: DirectorioNegocio[];
  allServicios: ServicioCatalogo[];
  userLat: number;
  userLng: number;
  gpsLive: boolean;
  onRequestGps: () => void;
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
  onOrderOption: (op: ConciergeOpcion) => void;
  onOpenBusinessChat?: (
    negocioId: number,
    negocioName: string,
    product?: { titulo: string; precioCentavos: number; fotoUrl?: string | null }
  ) => void;
  featuredMode?: boolean;
  onResetHome?: () => void;
  onQuickPrompt?: (query: string, categoria?: Rubro) => void;
  showPriceTable?: boolean;
  onTogglePriceTable?: () => void;
  showRoller?: boolean;
  onToggleRoller?: () => void;
  showCoverFlow?: boolean;
  onToggleCoverFlow?: () => void;
  extraNavPanel?: React.ReactNode;
  defaultViewMode?: 'FLIPCARD' | 'BENTO_MAP';
}

interface CardEntry {
  key: string;
  op: ConciergeOpcion;
  lat: number;
  lng: number;
  priceText: string;
  photoSrc: string;
  biz?: DirectorioNegocio;
  services: ServicioCatalogo[];
}

const OFFSETS: Array<[number, number]> = [
  [0.0018, -0.0016],
  [-0.0021, 0.0024],
  [0.0028, 0.0019],
  [-0.0015, -0.0028],
  [0.0034, -0.0008],
  [-0.0029, 0.0009],
];

export const GenerativeBentoFlipcards: React.FC<GenerativeBentoFlipcardsProps> = ({
  title,
  eyebrow,
  subtitle,
  query,
  activeCategory,
  modoResultado,
  opciones,
  directorio,
  allServicios,
  userLat,
  userLng,
  gpsLive,
  onRequestGps,
  selectedKey,
  onSelectKey,
  onOrderOption,
  onOpenBusinessChat,
  featuredMode = false,
  onResetHome,
  onQuickPrompt,
  showPriceTable = false,
  onTogglePriceTable,
  showRoller = false,
  onToggleRoller,
  showCoverFlow = false,
  onToggleCoverFlow,
  extraNavPanel,
  defaultViewMode,
}) => {
  const plan = useMemo(
    () =>
      buildGenerativeUiPlan({
        query,
        activeCategory,
        modoResultado,
        opciones,
      }),
    [query, activeCategory, modoResultado, opciones]
  );

  const [viewMode, setViewMode] = useState<'BENTO_MAP' | 'FLIPCARD'>(() =>
    defaultViewMode ?? (featuredMode ? 'FLIPCARD' : plan.defaultView)
  );
  const [selectedLetter, setSelectedLetter] = useState<AlphabetLetter>('TODAS');
  const [selectedAlphaCat, setSelectedAlphaCat] = useState<AlphabetCategoryItem | null>(null);
  const [inlineFilter, setInlineFilter] = useState('');
  const [flippedKey, setFlippedKey] = useState<string | null>(null);
  const [ambientFlippedKey, setAmbientFlippedKey] = useState<string | null>(null);
  const [deckWaveKey, setDeckWaveKey] = useState(0);
  const [detailEntryKey, setDetailEntryKey] = useState<string | null>(null);
  const [modalStepDir, setModalStepDir] = useState<1 | -1>(1);
  const [showRouteMap, setShowRouteMap] = useState(false);

  // Adapta el modo visual automáticamente cuando cambia la intención de búsqueda de la IA
  useEffect(() => {
    setViewMode(defaultViewMode ?? (featuredMode ? 'FLIPCARD' : plan.defaultView));
    setDetailEntryKey(null);
    setShowRouteMap(false);
    setInlineFilter('');
    setSelectedLetter('TODAS');
    setSelectedAlphaCat(null);
    setDeckWaveKey((k) => k + 1);
  }, [defaultViewMode, featuredMode, plan.intent, plan.defaultView, query, activeCategory]);

  const alphabetCategories = useMemo(
    () => buildAlphabetCategories(directorio, opciones),
    [directorio, opciones]
  );

  const availableLetters = useMemo(() => {
    const set = new Set<string>();
    for (const cat of alphabetCategories) {
      set.add(cat.letter);
    }
    return set;
  }, [alphabetCategories]);

  const visibleCategories = useMemo(() => {
    const base =
      selectedLetter === 'TODAS'
        ? alphabetCategories
        : alphabetCategories.filter((cat) => cat.letter === selectedLetter);
    return [...base].sort((a, b) =>
      a.label.localeCompare(b.label, 'es', { sensitivity: 'base' })
    );
  }, [alphabetCategories, selectedLetter]);

  const rawEntries: CardEntry[] = useMemo(() => {
    return opciones.map((op, idx) => {
      const key = `${op.negocio_id}-${op.unidad_id || op.servicio_id || idx}`;
      const biz = directorio.find((d) => d.id === op.negocio_id);
      const [dLat, dLng] = OFFSETS[idx % OFFSETS.length];
      const baseLat = op.lat ?? biz?.lat ?? userLat;
      const baseLng = op.lng ?? biz?.lng ?? userLng;
      const hasRealCoords = Boolean(op.lat || biz?.lat);
      const lat = Number((baseLat + (idx === 0 && hasRealCoords ? 0 : dLat * 0.25)).toFixed(5));
      const lng = Number((baseLng + (idx === 0 && hasRealCoords ? 0 : dLng * 0.25)).toFixed(5));

      const services = allServicios.filter(
        (s) => s.negocio_id === op.negocio_id && (s.disponible ?? 1) === 1
      );
      const minServicePrice = services.reduce(
        (min, s) => (min === 0 || s.precio_centavos < min ? s.precio_centavos : min),
        0
      );

      const effectivePriceCentavos =
        op.precio_centavos > 0 ? op.precio_centavos : minServicePrice;
      const priceText = op.es_negocio
        ? effectivePriceCentavos > 0
          ? `Desde ${formatSoles(effectivePriceCentavos)}`
          : op.horario === '24 horas'
          ? 'Abierta 24h'
          : op.abierto_ahora !== false
          ? 'Abierta'
          : 'Cerrada'
        : op.tipo === 'DIVISA' && op.tasa_compra
        ? `S/ ${op.tasa_compra.toFixed(3)}`
        : formatSoles(op.precio_centavos);

      const photoSrc = resolveFlipcardPhoto({
        fotoUrl: op.foto_url || services[0]?.foto_url || null,
        categoria: op.categoria,
        textHint: `${op.negocio_nombre} ${op.titulo} ${op.descripcion} ${biz?.oficio_especifico || ''} ${biz?.tipo_negocio || ''}`,
        index: idx,
      });

      return {
        key,
        op,
        lat,
        lng,
        priceText,
        photoSrc,
        biz,
        services,
      };
    });
  }, [opciones, directorio, allServicios, userLat, userLng]);

  const filteredEntries = useMemo(() => {
    const f = inlineFilter.trim().toLowerCase();
    const list = rawEntries.filter((entry) => {
      if (
        !matchesAlphabetFilter({
          op: entry.op,
          biz: entry.biz,
          letter: selectedLetter,
          selectedCategory: selectedAlphaCat,
        })
      ) {
        return false;
      }
      if (!f) return true;
      const hay = `${entry.op.negocio_nombre} ${entry.op.titulo} ${entry.op.descripcion} ${
        entry.op.zona || ''
      } ${entry.biz?.tipo_negocio || ''} ${entry.biz?.oficio_especifico || ''} ${
        RUBRO_LABELS[entry.op.categoria]
      }`.toLowerCase();
      return hay.includes(f);
    });

    return [...list].sort((a, b) => {
      const catA = a.biz?.tipo_negocio || a.biz?.oficio_especifico || RUBRO_LABELS[a.op.categoria];
      const catB = b.biz?.tipo_negocio || b.biz?.oficio_especifico || RUBRO_LABELS[b.op.categoria];
      const catCmp = catA.localeCompare(catB, 'es', { sensitivity: 'base' });
      if (catCmp !== 0) return catCmp;
      return a.op.negocio_nombre.localeCompare(b.op.negocio_nombre, 'es', {
        sensitivity: 'base',
      });
    });
  }, [rawEntries, selectedLetter, selectedAlphaCat, inlineFilter]);

  // Efecto cascada automático Dynamic Views Flipcard: voltea tarjetas periódicamente para demostrar vuelo 3D también en móvil
  useEffect(() => {
    if (viewMode !== 'FLIPCARD' || detailEntryKey || filteredEntries.length === 0) {
      setAmbientFlippedKey(null);
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    let idx = 0;
    let clearFlipTimer: number | null = null;
    const triggerWaveStep = () => {
      const target = filteredEntries[idx % filteredEntries.length];
      idx += 1;
      if (!target) return;
      setAmbientFlippedKey(target.key);
      if (clearFlipTimer) window.clearTimeout(clearFlipTimer);
      clearFlipTimer = window.setTimeout(() => {
        setAmbientFlippedKey((curr) => (curr === target.key ? null : curr));
      }, 1350);
    };

    const startTimeout = window.setTimeout(triggerWaveStep, 900);
    const interval = window.setInterval(triggerWaveStep, 2600);
    return () => {
      window.clearTimeout(startTimeout);
      window.clearInterval(interval);
      if (clearFlipTimer) window.clearTimeout(clearFlipTimer);
    };
  }, [viewMode, detailEntryKey, filteredEntries, deckWaveKey]);

  const mapPins: GeoMapPin[] = useMemo(
    () =>
      filteredEntries.map((entry, idx) => ({
        id: entry.key,
        lat: entry.lat,
        lng: entry.lng,
        priceText: entry.priceText,
        sublabel: entry.op.negocio_nombre,
        detailTitle: entry.op.es_negocio
          ? `${entry.op.negocio_nombre} · ${entry.op.zona || 'Cusco'}`
          : `${entry.op.titulo} · ${entry.op.negocio_nombre}`,
        tier:
          entry.op.abierto_ahora === false
            ? 'closed'
            : entry.op.mejor_precio
            ? 'cheapest'
            : idx % 3 === 2
            ? 'high'
            : 'mid',
        kind: 'BUSINESS',
        isOpen: entry.op.abierto_ahora !== false,
      })),
    [filteredEntries]
  );

  const activeDetailIndex = useMemo(() => {
    if (!detailEntryKey) return -1;
    return filteredEntries.findIndex((e) => e.key === detailEntryKey);
  }, [detailEntryKey, filteredEntries]);

  const activeDetailEntry =
    activeDetailIndex >= 0 ? filteredEntries[activeDetailIndex] : null;

  function openEntryModal(entry: CardEntry) {
    onSelectKey(entry.key);
    setModalStepDir(1);
    setDetailEntryKey(entry.key);
    setShowRouteMap(false);
  }

  function stepModal(delta: number) {
    if (filteredEntries.length === 0 || activeDetailIndex < 0) return;
    setModalStepDir(delta >= 0 ? 1 : -1);
    const nextIdx =
      (activeDetailIndex + delta + filteredEntries.length) % filteredEntries.length;
    const next = filteredEntries[nextIdx];
    onSelectKey(next.key);
    setDetailEntryKey(next.key);
    setShowRouteMap(false);
  }

  function buildOrderableOptionFromService(
    entry: CardEntry,
    srv: ServicioCatalogo
  ): ConciergeOpcion {
    return {
      tipo: 'CATALOGO',
      es_negocio: false,
      servicio_id: srv.id,
      negocio_id: entry.op.negocio_id,
      negocio_nombre: entry.op.negocio_nombre,
      categoria: srv.categoria,
      titulo: srv.nombre,
      descripcion: srv.descripcion,
      foto_url: srv.foto_url || entry.photoSrc,
      zona: entry.op.zona,
      lat: entry.lat,
      lng: entry.lng,
      abierto_ahora: entry.op.abierto_ahora,
      horario: entry.op.horario,
      calificacion: entry.op.calificacion,
      distancia_km: entry.op.distancia_km,
      eta_min: srv.duracion_min,
      stock: srv.stock,
      precio_centavos: srv.precio_centavos,
      mejor_precio: false,
      disponible: true,
      unidad_medida: srv.unidad_medida,
      atributos: srv.atributos,
    };
  }

  function handleDirectReserve(entry: CardEntry) {
    setDetailEntryKey(null);
    if (!entry.op.es_negocio) {
      onOrderOption(entry.op);
      return;
    }
    if (entry.services.length > 0) {
      onOrderOption(buildOrderableOptionFromService(entry, entry.services[0]));
      return;
    }
    onOrderOption({
      ...entry.op,
      es_negocio: false,
      titulo: `Reserva directa · ${entry.op.negocio_nombre}`,
      precio_centavos: entry.op.precio_centavos > 0 ? entry.op.precio_centavos : 2500,
    });
  }

  if (rawEntries.length === 0) {
    return null;
  }

  const intentBadgeIcon =
    plan.intent === 'PROXIMITY_MAP' ? (
      <MapPin className="w-3.5 h-3.5 text-[#15803D]" />
    ) : plan.intent === 'CULINARY_MENU' ? (
      <Utensils className="w-3.5 h-3.5 text-[#8A6820]" />
    ) : plan.intent === 'HARDWARE_SPECS' ? (
      <Wrench className="w-3.5 h-3.5 text-[#04334B]" />
    ) : (
      <Sparkles className="w-3.5 h-3.5 text-[#8A6820]" />
    );

  return (
    <section className="space-y-4">
      {/* Encabezado Generativo Adaptable */}
      <div className="glass-card px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A6820] dark:text-[#F5C400] flex items-center gap-1.5">
            {intentBadgeIcon}
            <span>{eyebrow || plan.headline}</span>
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#04334B] dark:text-white leading-tight">
            {title}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
            {subtitle || plan.explanation}
          </p>
        </div>

        {/* Selector de Navegación: Dynamic Flipcard · Bento + Mapa · Rollo de Categorías · Cover Flow 3D */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('FLIPCARD')}
            className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              viewMode === 'FLIPCARD'
                ? 'bg-[#1C252C] dark:bg-[#F5C400] border-[#1C252C] dark:border-[#F5C400] text-[#F5C400] dark:text-[#04334B]'
                : 'bg-white/65 dark:bg-white/10 border-slate-900/10 dark:border-white/15 text-slate-900 dark:text-slate-100 hover:border-[#04334B] dark:hover:border-white/30'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>Dynamic Flipcard</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('BENTO_MAP')}
            className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              viewMode === 'BENTO_MAP'
                ? 'bg-[#04334B] dark:bg-[#F5C400] border-[#04334B] dark:border-[#F5C400] text-[#F5C400] dark:text-[#04334B]'
                : 'bg-white/65 dark:bg-white/10 border-slate-900/10 dark:border-white/15 text-slate-900 dark:text-slate-100 hover:border-[#04334B] dark:hover:border-white/30'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Bento + Mapa</span>
          </button>
          {onToggleRoller && (
            <button
              type="button"
              onClick={onToggleRoller}
              className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                showRoller
                  ? 'bg-[#04334B] dark:bg-[#F5C400] border-[#04334B] dark:border-[#F5C400] text-[#F5C400] dark:text-[#04334B]'
                  : 'bg-white/65 dark:bg-white/10 border-slate-900/10 dark:border-white/15 text-slate-900 dark:text-slate-100 hover:border-[#04334B] dark:hover:border-white/30'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Rollo de Categorías</span>
            </button>
          )}
          {onToggleCoverFlow && (
            <button
              type="button"
              onClick={onToggleCoverFlow}
              className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                showCoverFlow
                  ? 'bg-[#04334B] dark:bg-[#F5C400] border-[#04334B] dark:border-[#F5C400] text-[#F5C400] dark:text-[#04334B]'
                  : 'bg-white/65 dark:bg-white/10 border-slate-900/10 dark:border-white/15 text-slate-900 dark:text-slate-100 hover:border-[#04334B] dark:hover:border-white/30'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Cover Flow 3D</span>
            </button>
          )}
        </div>
      </div>

      {/* Paneles desplegables de navegación (Rollo de Categorías / Cover Flow 3D) */}
      {extraNavPanel}

      {/* ================================================================== */}
      {/* VISTA A: DYNAMIC VIEWS FLIPCARD MOSAIC (ESTILO BLOGGER CON VUELO)  */}
      {/* ================================================================== */}
      {viewMode === 'FLIPCARD' ? (
        <div className="glass-card-elevated rounded-3xl overflow-hidden">
          {/* Franja Superior Dynamic Views: Flipcard ▾ | Inicio | Search */}
          <div className="bg-slate-900/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-white/10 text-white px-3.5 py-2.5 sm:px-5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setViewMode('BENTO_MAP')}
                className="min-h-[36px] px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-[#F5C400] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>Flipcard</span>
                <span aria-hidden="true">▾</span>
              </button>
              <span className="text-white/25" aria-hidden="true">|</span>
              <button
                type="button"
                onClick={() => {
                  setInlineFilter('');
                  setSelectedLetter('TODAS');
                  setSelectedAlphaCat(null);
                  setDeckWaveKey((k) => k + 1);
                  onResetHome?.();
                }}
                className="min-h-[36px] px-2 rounded-lg text-xs font-semibold text-white/90 hover:text-white whitespace-nowrap shrink-0"
              >
                Inicio
              </button>
            </div>

            <div className="relative flex-1 max-w-xs min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={inlineFilter}
                onChange={(e) => setInlineFilter(e.target.value)}
                placeholder="Filtrar tarjetas..."
                aria-label="Filtrar tarjetas Dynamic Views"
                className="w-full min-h-[36px] pl-8 pr-3 rounded-lg bg-white/95 dark:bg-slate-900/85 border border-white/20 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F5C400]/50"
              />
            </div>
          </div>

          {/* ABECEDARIO A-Z ENCIMA DE LAS CATEGORÍAS DE NEGOCIOS INSCRITAS */}
          <div className="px-3.5 sm:px-5 pt-3 pb-3 bg-white/40 dark:bg-slate-900/45 border-b border-slate-900/10 dark:border-white/10 space-y-2.5">
            {/* Fila 1: Abecedario A -> Z */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {ALPHABET_LETTERS.map((letter) => {
                const isSelected = selectedLetter === letter;
                const hasCats = letter === 'TODAS' || availableLetters.has(letter);
                return (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => {
                      setSelectedLetter(letter);
                      setSelectedAlphaCat(null);
                      setDeckWaveKey((k) => k + 1);
                    }}
                    className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-[#04334B] dark:bg-[#F5C400] border-[#04334B] dark:border-[#F5C400] text-[#F5C400] dark:text-[#04334B] shadow-xs'
                        : hasCats
                        ? 'bg-white/75 dark:bg-white/10 border-slate-900/10 dark:border-white/15 text-slate-900 dark:text-slate-100 hover:border-[#009EB8] hover:text-[#009EB8] dark:hover:text-[#38BDF8]'
                        : 'bg-white/35 dark:bg-white/5 border-slate-900/5 dark:border-white/10 text-slate-400 dark:text-slate-500 hover:border-slate-400'
                    }`}
                  >
                    {letter === 'TODAS' ? 'Todas A–Z' : letter}
                  </button>
                );
              })}
            </div>

            {/* Fila 2: Categorías de Negocios Inscritas Ordenadas Alfabéticamente A -> Z */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  {selectedLetter === 'TODAS'
                    ? `Categorías de negocios inscritas A–Z (${visibleCategories.length})`
                    : `Categorías con la letra «${selectedLetter}» (${visibleCategories.length})`}
                </p>
                <div className="flex items-center gap-2">
                  {(selectedLetter !== 'TODAS' || selectedAlphaCat) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLetter('TODAS');
                        setSelectedAlphaCat(null);
                        setDeckWaveKey((k) => k + 1);
                      }}
                      className="text-[11px] font-bold text-[#009EB8] dark:text-[#38BDF8] hover:underline whitespace-nowrap"
                    >
                      Ver todas A–Z
                    </button>
                  )}
                  {onQuickPrompt && featuredMode && (
                    <button
                      type="button"
                      onClick={() =>
                        onQuickPrompt('Quiero un paquete turístico a Machu Picchu', 'TURISMO')
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-[#04334B] dark:bg-[#F5C400] text-[#F5C400] dark:text-[#04334B] text-[11px] font-bold whitespace-nowrap shrink-0 hover:brightness-110"
                    >
                      Armar paquete Machu Picchu →
                    </button>
                  )}
                </div>
              </div>

              {visibleCategories.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 max-h-[124px] overflow-y-auto pr-1">
                  {visibleCategories.map((cat) => {
                    const active = selectedAlphaCat?.id === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setSelectedAlphaCat((prev) => (prev?.id === cat.id ? null : cat));
                          setDeckWaveKey((k) => k + 1);
                        }}
                        className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-[#009EB8] border-[#009EB8] text-white font-bold shadow-xs'
                            : 'bg-white/75 dark:bg-white/10 border-slate-900/10 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-[#009EB8] hover:text-[#009EB8] dark:hover:text-[#38BDF8]'
                        }`}
                      >
                        <span>{cat.label}</span>
                        {cat.enrolledCount > 0 && (
                          <span
                            className={`text-[10px] font-mono-tabular ${
                              active ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            ({cat.enrolledCount})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-300 bg-white/60 dark:bg-white/5 border border-slate-900/10 dark:border-white/10 rounded-lg px-3 py-2">
                  No hay subtipos inscritos aún bajo la letra «{selectedLetter}». Selecciona otra letra del abecedario o escribe en el buscador superior.
                </p>
              )}
            </div>
          </div>

          {/* Mosaico Cuadrado 3D Flipcard con Vuelo y Reordenamiento Dinámico */}
          <div className="p-3 sm:p-4 overflow-hidden">
            {filteredEntries.length === 0 ? (
              <div className="glass-card p-6 text-center space-y-3">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  No hay negocios inscritos aún en «
                  {selectedAlphaCat?.label ||
                    (selectedLetter !== 'TODAS' ? `letra ${selectedLetter}` : inlineFilter)}
                  ».
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                  Puedes buscar disponibilidad en tiempo real con el Agente IA o volver a explorar todo el directorio A–Z de Cusco.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {onQuickPrompt && selectedAlphaCat && (
                    <button
                      type="button"
                      onClick={() =>
                        onQuickPrompt(selectedAlphaCat.label, selectedAlphaCat.rubroHint)
                      }
                      className="min-h-[40px] px-4 rounded-xl bg-[#04334B] dark:bg-[#F5C400] text-[#F5C400] dark:text-[#04334B] text-xs font-bold whitespace-nowrap"
                    >
                      Buscar «{selectedAlphaCat.label}» con IA →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLetter('TODAS');
                      setSelectedAlphaCat(null);
                      setInlineFilter('');
                      setDeckWaveKey((k) => k + 1);
                    }}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-900/15 dark:border-white/15 bg-white/70 dark:bg-white/10 text-xs font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap"
                  >
                    Ver todas las categorías (A–Z)
                  </button>
                </div>
              </div>
            ) : (
            <motion.div
              layout
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2 sm:gap-2.5"
            >
              <AnimatePresence mode="popLayout">
                {filteredEntries.map((entry, idx) => {
                  const isFlipped =
                    flippedKey === entry.key || ambientFlippedKey === entry.key;
                  const isBiz = Boolean(entry.op.es_negocio);
                  const displayTitle = isBiz ? entry.op.negocio_nombre : entry.op.titulo;
                  const flyFromX = idx % 2 === 0 ? -42 : 42;
                  const flyFromY = -44 + (idx % 3) * 22;
                  const flyRotateY = idx % 2 === 0 ? -78 : 78;
                  const flyRotateZ = idx % 3 === 0 ? -9 : idx % 3 === 1 ? 8 : -5;

                  return (
                    <motion.div
                      key={`${deckWaveKey}-${entry.key}`}
                      layout
                      initial={{
                        opacity: 0,
                        x: flyFromX,
                        y: flyFromY,
                        rotateX: 28,
                        rotateY: flyRotateY,
                        rotateZ: flyRotateZ,
                        scale: 0.7,
                      }}
                      animate={{
                        opacity: 1,
                        x: 0,
                        y: 0,
                        rotateX: 0,
                        rotateY: 0,
                        rotateZ: 0,
                        scale: 1,
                      }}
                      exit={{
                        opacity: 0,
                        y: -30,
                        rotateY: 60,
                        scale: 0.72,
                      }}
                      transition={{
                        type: 'spring',
                        stiffness: 225,
                        damping: 20,
                        mass: 0.9,
                        delay: Math.min(idx * 0.045, 0.55),
                        layout: { type: 'spring', stiffness: 250, damping: 24 },
                      }}
                      whileHover={{ y: -6, scale: 1.03, zIndex: 20 }}
                      whileTap={{ scale: 0.97 }}
                      className={`chuspa-flip-scene chuspa-flip-card aspect-square group relative ${
                        isFlipped ? 'is-flipped' : ''
                      }`}
                      style={
                        {
                          '--flip-delay': `${(idx % 6) * 280}ms`,
                        } as React.CSSProperties
                      }
                    >
                      <div className="chuspa-flip-float w-full h-full">
                        <div className="chuspa-flip-inner rounded-xl shadow-[0_6px_16px_rgba(28,37,44,0.16)]">
                          {/* Cara Frontal: Foto cuadrada limpia */}
                          <button
                            type="button"
                            onClick={() => openEntryModal(entry)}
                            className="chuspa-flip-face w-full h-full rounded-xl overflow-hidden bg-gradient-to-br from-[#EFECE6] to-[#DFD8CA] border border-[#CCCCCC] text-left focus:outline-none focus:ring-2 focus:ring-[#009EB8]"
                          >
                            <img
                              src={entry.photoSrc}
                              alt={displayTitle}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                            />
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1C252C]/90 via-[#1C252C]/45 to-transparent p-2.5 pt-8">
                              <p className="text-[11px] font-bold text-white leading-tight line-clamp-1">
                                {displayTitle}
                              </p>
                              <p className="text-[10px] text-[#F5C400] font-mono-tabular font-bold mt-0.5 truncate">
                                {entry.priceText} · {entry.op.zona || 'Cusco'}
                              </p>
                            </div>
                          </button>

                          {/* Cara Posterior 3D (estilo Dark Dynamic Views Flipcard #333333) */}
                          <div
                            onClick={() => openEntryModal(entry)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openEntryModal(entry);
                              }
                            }}
                            className="chuspa-flip-face chuspa-flip-back rounded-xl bg-[#333333] text-white p-3 flex flex-col justify-between border border-[#4A4A4A] cursor-pointer"
                          >
                            <div className="space-y-1 text-center pt-1">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-[#009EB8] truncate">
                                {RUBRO_LABELS[entry.op.categoria]}
                              </p>
                              <p className="text-xs font-bold leading-snug line-clamp-2 text-white">
                                {displayTitle}
                              </p>
                              <p className="text-[11px] text-[#CCCCCC] line-clamp-1">
                                {entry.op.zona || 'Cusco'} · ★ {entry.op.calificacion.toFixed(1)}
                              </p>
                            </div>

                            <div className="space-y-1.5 pt-2 border-t border-white/10">
                              <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                                <span className="text-[#F5C400] font-bold">{entry.priceText}</span>
                                <span className="text-[#CCCCCC]">
                                  {entry.services.length > 0
                                    ? `${entry.services.length} opc.`
                                    : `${entry.op.eta_min}m`}
                                </span>
                              </div>
                              <span className="block w-full text-center py-1.5 rounded-lg bg-[#F5C400] text-[#04334B] text-[11px] font-extrabold">
                                Ver y reservar
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Botón para voltear tarjeta manualmente en móvil o desktop */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAmbientFlippedKey(null);
                          setFlippedKey((prev) => (prev === entry.key ? null : entry.key));
                        }}
                        aria-label={`Voltear tarjeta ${displayTitle}`}
                        className="absolute top-1.5 right-1.5 z-10 w-8 h-8 rounded-lg bg-[#333333]/80 hover:bg-[#AD3A2B] text-white text-xs font-bold flex items-center justify-center border border-white/25 transition-colors"
                      >
                        ↻
                      </button>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </motion.div>
            )}
          </div>
        </div>
      ) : (
        /* ================================================================== */
        /* VISTA B: UI GENERATIVA (TARJETAS BENTO ADAPTABLES + MAPA GPS)      */
        /* ================================================================== */
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Tarjeta Bento de Mapa GPS (se agranda a col-span-8 si pide cercanía/mapa) */}
            <div className={plan.mapSpanClass}>
              <CuscoGeoMap
                mode="MARKET"
                userLat={userLat}
                userLng={userLng}
                pins={mapPins}
                selectedPinId={selectedKey ?? filteredEntries[0]?.key ?? null}
                onSelectPin={(id) => {
                  onSelectKey(id);
                  const found = filteredEntries.find((e) => e.key === id);
                  if (found) openEntryModal(found);
                }}
                onRequestPinAction={(id) => {
                  const found = filteredEntries.find((e) => e.key === id);
                  if (found) openEntryModal(found);
                }}
                onRequestGps={onRequestGps}
                gpsLive={gpsLive}
                heightClass={plan.mapHeightClass}
              />
            </div>

            {/* Tarjeta Bento Adaptativa: Menú Gastronómico / Ficha Técnica / Lista de Cercanía */}
            <div
              className={`${plan.secondarySpanClass} glass-card-elevated rounded-3xl p-4 flex flex-col max-h-[540px]`}
            >
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-900/10 dark:border-white/10">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8A6820] dark:text-[#F5C400]">
                    {plan.primaryZoneLabel}
                  </p>
                  <p className="text-sm font-bold text-[#04334B] dark:text-white">
                    {plan.intent === 'CULINARY_MENU'
                      ? 'Platos y Menús Disponibles'
                      : plan.intent === 'HARDWARE_SPECS'
                      ? 'Unidades, Tarifas y Ficha Técnica'
                      : modoResultado === 'NEGOCIOS'
                      ? 'Establecimientos Conectados'
                      : 'Resultados Adaptados'}
                  </p>
                </div>
                <span className="glass-badge glass-badge-info font-mono-tabular">
                  {filteredEntries.length}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {filteredEntries.map((entry) => {
                  const isSelected =
                    (selectedKey ?? filteredEntries[0]?.key) === entry.key;
                  const isBiz = Boolean(entry.op.es_negocio);
                  const displayTitle = isBiz ? entry.op.negocio_nombre : entry.op.titulo;

                  return (
                    <article
                      key={`bento-${entry.key}`}
                      onClick={() => onSelectKey(entry.key)}
                      className={`rounded-2xl border p-3 transition-all cursor-pointer space-y-2 ${
                        isSelected
                          ? 'border-[#04334B] dark:border-[#F5C400] bg-white/85 dark:bg-white/12 shadow-xs'
                          : 'border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-white/5 hover:border-slate-900/25 dark:hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <img
                          src={entry.photoSrc}
                          alt={displayTitle}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-xl object-cover border border-slate-900/10 dark:border-white/15 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs sm:text-sm font-bold text-[#04334B] dark:text-white truncate">
                              {displayTitle}
                            </p>
                            <span className="font-mono-tabular text-xs font-extrabold text-[#04334B] dark:text-[#F5C400] whitespace-nowrap shrink-0">
                              {entry.priceText}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                            {isBiz
                              ? entry.op.descripcion
                              : `${entry.op.negocio_nombre} · ${entry.op.descripcion}`}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span
                              className={`glass-badge ${
                                entry.op.abierto_ahora !== false
                                  ? 'glass-badge-success'
                                  : 'glass-badge-danger'
                              }`}
                            >
                              {entry.op.abierto_ahora !== false ? 'Abierto' : 'Cerrado'}
                            </span>
                            <span>
                              {entry.op.zona || 'Cusco'}
                              {entry.op.distancia_km !== undefined
                                ? ` · ${entry.op.distancia_km.toFixed(1)} km`
                                : ''}
                              {entry.op.unidad_medida
                                ? ` · Por ${entry.op.unidad_medida}`
                                : ''}
                            </span>
                          </p>
                        </div>
                      </div>

                      {/* Vista adaptada para Comida o Especificaciones Técnicas */}
                      {(plan.intent === 'CULINARY_MENU' ||
                        plan.intent === 'HARDWARE_SPECS') &&
                        entry.services.length > 0 && (
                          <div className="rounded-xl bg-white border border-[#E6DFD3] p-2 space-y-1.5">
                            {entry.services.slice(0, 3).map((srv) => (
                              <div
                                key={srv.id}
                                className="flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="font-medium text-[#1C252C] truncate">
                                  {srv.nombre}
                                  {srv.unidad_medida ? ` (${srv.unidad_medida})` : ''}
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono-tabular font-bold text-[#04334B]">
                                    {formatSoles(srv.precio_centavos)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOrderOption(
                                        buildOrderableOptionFromService(entry, srv)
                                      );
                                    }}
                                    className="px-2 py-1 rounded-md bg-[#F5C400] hover:bg-[#E2B400] text-[#04334B] font-extrabold"
                                  >
                                    Pedir
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                      {plan.intent === 'HARDWARE_SPECS' &&
                        (entry.op.atributos || entry.op.unidad_medida) && (
                          <DynamicRubroFields
                            rubro={entry.op.categoria}
                            unidadMedida={entry.op.unidad_medida}
                            atributos={entry.op.atributos}
                          />
                        )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEntryModal(entry);
                          }}
                          className="min-h-[36px] px-3 rounded-xl border border-[#D5CBB8] bg-white hover:border-[#04334B] text-[11px] font-bold text-[#04334B]"
                        >
                          Flipcard y Ruta
                        </button>
                        <div className="flex items-center gap-1.5">
                          {onOpenBusinessChat && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenBusinessChat(
                                  entry.op.negocio_id,
                                  entry.op.negocio_nombre,
                                  !isBiz
                                    ? {
                                        titulo: entry.op.titulo,
                                        precioCentavos: entry.op.precio_centavos,
                                        fotoUrl: entry.photoSrc,
                                      }
                                    : undefined
                                );
                              }}
                              className="min-h-[36px] px-2.5 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>Chat</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isBiz && entry.services.length > 1) {
                                openEntryModal(entry);
                              } else {
                                handleDirectReserve(entry);
                              }
                            }}
                            className="min-h-[36px] px-3.5 rounded-xl bg-[#F5C400] hover:bg-[#E2B400] border border-[#D9AA00] text-[#04334B] text-[11px] font-extrabold chuspa-tactile-btn"
                          >
                            {isBiz && entry.services.length > 1 ? 'Ver catálogo' : 'Reservar'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>

          {modoResultado === 'PRODUCTOS' && onTogglePriceTable && (
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={onTogglePriceTable}
                className="text-xs font-bold text-[#04334B] hover:underline"
              >
                {showPriceTable
                  ? 'Ocultar lista comparativa'
                  : 'Ver lista comparativa de tarifas →'}
              </button>
            </div>
          )}

          {modoResultado === 'PRODUCTOS' && showPriceTable && (
            <div className="rounded-2xl border border-[#D5CBB8] bg-white p-4 overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E6DFD3] text-[11px] uppercase tracking-wider text-[#5A6570]">
                    <th className="py-2 pr-3">Negocio</th>
                    <th className="py-2 pr-3">Producto / Servicio</th>
                    <th className="py-2 pr-3">ETA · Distancia</th>
                    <th className="py-2 pr-3 text-right">Precio</th>
                    <th className="py-2 pl-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DFD3]">
                  {filteredEntries.map((entry) => (
                    <tr key={`tbl-${entry.key}`} className="hover:bg-[#FAF8F5]">
                      <td className="py-2.5 pr-3 font-semibold text-[#04334B]">
                        {entry.op.negocio_nombre}
                      </td>
                      <td className="py-2.5 pr-3 text-[#1C252C]">{entry.op.titulo}</td>
                      <td className="py-2.5 pr-3 font-mono-tabular text-[#5A6570] whitespace-nowrap">
                        {entry.op.distancia_km !== undefined
                          ? `${entry.op.distancia_km.toFixed(1)} km · `
                          : ''}
                        {entry.op.eta_min} min
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-tabular font-bold text-[#04334B] whitespace-nowrap">
                        {entry.priceText}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDirectReserve(entry)}
                          className="min-h-[34px] px-3 rounded-lg bg-[#F5C400] text-[#04334B] font-extrabold"
                        >
                          Reservar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL DYNAMIC VIEWS FLIPCARD CON VUELO 3D, RUTA GPS Y RESERVA      */}
      {/* ================================================================== */}
      <AnimatePresence>
        {activeDetailEntry && (
          <motion.div
            key="flipcard-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            role="dialog"
            aria-modal="true"
            aria-label={`Detalle ${activeDetailEntry.op.negocio_nombre}`}
            className="fixed inset-0 z-[1150] bg-[#1C252C]/55 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 [perspective:1400px]"
          >
            <motion.div
              key="flipcard-modal-shell"
              initial={{ opacity: 0, scale: 0.72, y: 42, rotateX: 16, rotateY: -22 }}
              animate={{ opacity: 1, scale: 1, y: 0, rotateX: 0, rotateY: 0 }}
              exit={{ opacity: 0, scale: 0.78, y: 32, rotateY: 18 }}
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
              className="w-full max-w-3xl max-h-[92vh] rounded-2xl bg-white border border-[#D5CBB8] shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Barra superior de navegación < > y × idéntica al Dynamic Views Modal */}
              <div className="px-4 py-3 border-b border-[#E6DFD3] bg-[#FDFBF7] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepModal(-1)}
                    aria-label="Tarjeta anterior"
                    className="w-10 h-10 rounded-lg border border-[#D5CBB8] bg-white hover:bg-[#FAF8F5] text-[#1C252C] flex items-center justify-center"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepModal(1)}
                    aria-label="Tarjeta siguiente"
                    className="w-10 h-10 rounded-lg border border-[#D5CBB8] bg-white hover:bg-[#FAF8F5] text-[#1C252C] flex items-center justify-center"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] font-mono-tabular text-[#5A6570] pl-2">
                    {activeDetailIndex + 1} / {filteredEntries.length}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setDetailEntryKey(null)}
                  aria-label="Cerrar tarjeta"
                  className="w-10 h-10 rounded-lg border border-[#D5CBB8] bg-white hover:bg-[#FAF8F5] text-[#1C252C] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Contenido de la Tarjeta Editorial Dynamic Views con giro 3D al navegar < > */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-8">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeDetailEntry.key}
                    initial={{ opacity: 0, x: modalStepDir * 44, rotateY: modalStepDir * 14 }}
                    animate={{ opacity: 1, x: 0, rotateY: 0 }}
                    exit={{ opacity: 0, x: -modalStepDir * 44, rotateY: -modalStepDir * 14 }}
                    transition={{ type: 'spring', stiffness: 280, damping: 25 }}
                    className="space-y-6"
                  >
                    <div className="relative flex flex-col items-center text-center gap-2 pt-1">
                      {/* Cinta lateral estilo bookmark Dynamic Views (#666666 -> hover #AD3A2B) */}
                      <div
                        className="hidden sm:flex flex-col items-center justify-center w-12 py-2 bg-[#666666] hover:bg-[#AD3A2B] transition-colors text-white absolute left-0 top-0 rounded-t-sm shadow-xs"
                        style={{
                          clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 82%, 0 100%)',
                        }}
                      >
                        <span className="text-[9px] font-bold uppercase tracking-wider">
                          {activeDetailEntry.op.abierto_ahora !== false ? 'HOY' : 'CERR'}
                        </span>
                        <span className="text-sm font-extrabold font-mono-tabular pb-2">
                          ★ {activeDetailEntry.op.calificacion.toFixed(1)}
                        </span>
                      </div>

                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A6820]">
                        {RUBRO_LABELS[activeDetailEntry.op.categoria]} ·{' '}
                        {activeDetailEntry.op.zona || 'Cusco'}
                      </p>

                      <h3 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-[#333333] max-w-xl">
                        {activeDetailEntry.op.es_negocio
                          ? activeDetailEntry.op.negocio_nombre
                          : activeDetailEntry.op.titulo}
                      </h3>

                      <p className="text-xs font-bold uppercase tracking-wider text-[#555555]">
                        {activeDetailEntry.op.negocio_nombre}
                        {activeDetailEntry.op.distancia_km !== undefined
                          ? ` · ${activeDetailEntry.op.distancia_km.toFixed(1)} km`
                          : ''}
                        {` · ${activeDetailEntry.priceText}`}
                      </p>

                      {/* Enlace centrado ( Cómo llegar ) en color Dynamic Views #009EB8 */}
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowRouteMap((v) => !v)}
                          className="text-sm font-bold text-[#009EB8] hover:underline inline-flex items-center gap-1.5"
                        >
                          <Navigation className="w-3.5 h-3.5 text-[#009EB8]" />
                          <span>
                            {showRouteMap ? '( Ocultar ruta en mapa )' : '( Cómo llegar )'}
                          </span>
                        </button>
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&origin=${userLat},${userLng}&destination=${activeDetailEntry.lat},${activeDetailEntry.lng}&travelmode=driving`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-semibold text-[#5A6570] hover:text-[#009EB8] inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Google Maps</span>
                        </a>
                      </div>
                    </div>

                    {/* Mapa de Ruta en Vivo dentro de la tarjeta al pulsar ( Cómo llegar ) */}
                    {showRouteMap && (
                      <div className="rounded-2xl border border-[#D5CBB8] overflow-hidden">
                        <CuscoGeoMap
                          mode="TAXI"
                          userLat={userLat}
                          userLng={userLng}
                          originLabel="Tu ubicación actual"
                          destLat={activeDetailEntry.lat}
                          destLng={activeDetailEntry.lng}
                          destLabel={activeDetailEntry.op.negocio_nombre}
                          pins={[
                            {
                              id: activeDetailEntry.key,
                              lat: activeDetailEntry.lat,
                              lng: activeDetailEntry.lng,
                              priceText: activeDetailEntry.priceText,
                              sublabel: activeDetailEntry.op.negocio_nombre,
                              tier: 'cheapest',
                              kind: 'BUSINESS',
                            },
                          ]}
                          selectedPinId={activeDetailEntry.key}
                          onRequestGps={onRequestGps}
                          gpsLive={gpsLive}
                          heightClass="h-[300px] sm:h-[340px]"
                        />
                      </div>
                    )}

                    {/* Foto centrada principal */}
                    <div className="max-w-md mx-auto rounded-2xl overflow-hidden border border-[#E6DFD3] bg-[#FAF8F5] shadow-xs">
                      <img
                        src={activeDetailEntry.photoSrc}
                        alt={activeDetailEntry.op.negocio_nombre}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-72 object-cover"
                      />
                    </div>

                    {/* Descripción completa del negocio y medios aceptados */}
                    <div className="max-w-2xl mx-auto space-y-2 text-center sm:text-left">
                      <p className="text-sm text-[#333333] leading-relaxed">
                        {activeDetailEntry.op.descripcion}
                      </p>
                      <p className="text-xs text-[#5A6570]">
                        Horario: {activeDetailEntry.op.horario || 'Atención verificada en Cusco'} ·
                        Medios de pago: Yape · Plin · TAPP · Tarjeta · Efectivo
                      </p>
                    </div>

                    {/* Productos / Servicios del establecimiento listos para reservar */}
                    <div className="space-y-3 pt-2 border-t border-[#E6DFD3]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-[0.12em] text-[#04334B]">
                          Servicios y productos de {activeDetailEntry.op.negocio_nombre} (
                          {activeDetailEntry.services.length})
                        </h4>
                        <div className="flex items-center gap-2">
                          {onOpenBusinessChat && (
                            <button
                              type="button"
                              onClick={() => {
                                const bizId = activeDetailEntry.op.negocio_id;
                                const bizName = activeDetailEntry.op.negocio_nombre;
                                setDetailEntryKey(null);
                                onOpenBusinessChat(bizId, bizName, {
                                  titulo: activeDetailEntry.op.titulo,
                                  precioCentavos: activeDetailEntry.op.precio_centavos,
                                  fotoUrl: activeDetailEntry.photoSrc,
                                });
                              }}
                              className="min-h-[38px] px-3.5 rounded-xl bg-[#07C160] hover:bg-[#06AD56] text-white text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Chat directo</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDirectReserve(activeDetailEntry)}
                            className="min-h-[38px] px-4 rounded-xl bg-[#F5C400] hover:bg-[#E2B400] border border-[#D9AA00] text-[#04334B] text-xs font-extrabold chuspa-tactile-btn"
                          >
                            Reservar / Pedir
                          </button>
                        </div>
                      </div>

                      {activeDetailEntry.services.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {activeDetailEntry.services.map((srv) => (
                            <div
                              key={srv.id}
                              className="rounded-2xl border border-[#E6DFD3] bg-[#FAF8F5] p-3.5 space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-[#04334B] leading-snug">
                                    {srv.nombre}
                                  </p>
                                  <p className="text-xs text-[#5A6570] line-clamp-2 mt-0.5">
                                    {srv.descripcion}
                                  </p>
                                </div>
                                <span className="font-mono-tabular text-sm font-extrabold text-[#04334B] whitespace-nowrap shrink-0">
                                  {formatSoles(srv.precio_centavos)}
                                </span>
                              </div>

                              {(srv.atributos || srv.unidad_medida) && (
                                <DynamicRubroFields
                                  rubro={srv.categoria}
                                  unidadMedida={srv.unidad_medida}
                                  atributos={srv.atributos}
                                />
                              )}

                              <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-[11px] font-mono-tabular text-[#5A6570]">
                                  Stock: {srv.stock} · {srv.duracion_min} min
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDetailEntryKey(null);
                                    onOrderOption(
                                      buildOrderableOptionFromService(activeDetailEntry, srv)
                                    );
                                  }}
                                  className="min-h-[36px] px-3.5 rounded-xl bg-[#F5C400] hover:bg-[#E2B400] text-[#04334B] text-xs font-extrabold"
                                >
                                  Reservar
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-[#5A6570] bg-[#FAF8F5] rounded-xl p-3 border border-[#E6DFD3]">
                          Puedes pulsar «Reservar / Pedir» o «Chat directo» para coordinar tu atención personalizada con este negocio en Cusco.
                        </p>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
