import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Layers,
  MapPin,
  Mic,
  MicOff,
  Search,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react';
import type { Rubro } from '../types.ts';
import { IncaSolarDiscButton } from './RealisticHumanoidWidget.tsx';

export interface QuickIntentPrompt {
  id: string;
  label: string;
  query: string;
  categoria?: Rubro;
}

const QUICK_SPOTLIGHT_PROMPTS: QuickIntentPrompt[] = [
  {
    id: 'sp-near',
    label: 'Cerca de mí en mapa',
    query: 'Restaurantes y boticas abiertas cerca de mi ubicación',
    categoria: 'RESTAURANTE',
  },
  {
    id: 'sp-menu',
    label: 'Menú y gastronomía',
    query: 'Quiero ver el menú y platos de comida cusqueña hoy',
    categoria: 'RESTAURANTE',
  },
  {
    id: 'sp-taxi',
    label: 'Taxi aeropuerto',
    query: 'Quiero un taxi cerca al aeropuerto Velasco Astete',
    categoria: 'TRANSPORTE',
  },
  {
    id: 'sp-machu',
    label: 'Paquetes Machu Picchu',
    query: 'Quiero un paquete turístico a Machu Picchu',
    categoria: 'TURISMO',
  },
  {
    id: 'sp-oficios',
    label: 'Ferretería y oficios',
    query: 'Ferretería o gasfitero con tarifas por unidad',
  },
];

interface SpotlightSearchBarProps {
  docked: boolean;
  query: string;
  onChangeQuery: (val: string) => void;
  onSubmitSearch: (customQuery?: string, forcedCat?: Rubro) => void;
  onResetHome: () => void;
  onVoicePress: () => void;
  onSpeakReply: () => void;
  onToggleSpeakReplies: () => void;
  onRequestGps: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  loading: boolean;
  voiceActive: boolean;
  avatarSpeaking: boolean;
  avatarMouthLevel: number;
  gpsStatus: 'default' | 'live' | 'denied';
  speakReplies: boolean;
  replyText: string;
  lastTranscript: string | null;
  lastResponseMs: number | null;
  heroBadge: string;
  heroHeading: string;
  placeholder: string;
  searchButtonLabel: string;
  showRoller: boolean;
  onToggleRoller: () => void;
  showCoverFlow: boolean;
  onToggleCoverFlow: () => void;
}

export const SpotlightSearchBar: React.FC<SpotlightSearchBarProps> = ({
  docked,
  query,
  onChangeQuery,
  onSubmitSearch,
  onResetHome,
  onVoicePress,
  onSpeakReply,
  onToggleSpeakReplies,
  onRequestGps,
  inputRef,
  loading,
  voiceActive,
  avatarSpeaking,
  avatarMouthLevel,
  gpsStatus,
  speakReplies,
  replyText,
  lastTranscript,
  lastResponseMs,
  heroBadge,
  heroHeading,
  placeholder,
  searchButtonLabel,
  showRoller,
  onToggleRoller,
  showCoverFlow,
  onToggleCoverFlow,
}) => {
  // Atajo Mac Spotlight Cmd+K / Ctrl+K para enfocar inmediatamente el buscador
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inputRef]);

  if (docked) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="sticky top-[68px] z-[640] w-full"
      >
        <div className="rounded-2xl border border-[#D5CBB8] bg-[#FFFFFF]/95 backdrop-blur-md shadow-[0_14px_34px_-12px_rgba(4,51,75,0.22)] px-3.5 py-2.5 sm:px-4 sm:py-3 space-y-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitSearch();
            }}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2"
          >
            <button
              type="button"
              onClick={onResetHome}
              title="Volver al buscador central"
              className="min-h-[44px] px-3 rounded-xl border border-[#E6DFD3] bg-[#FAF8F5] hover:border-[#04334B] text-[#04334B] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Inicio</span>
            </button>

            <div className="relative flex-1 min-w-[200px] flex items-center">
              <Search className="w-4 h-4 text-[#04334B] absolute left-3.5 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => onChangeQuery(e.target.value)}
                placeholder={placeholder}
                aria-label="Buscador IA La Chuspa"
                className="w-full min-h-[44px] pl-10 pr-20 rounded-xl border border-[#D5CBB8] bg-[#FAF8F5] focus:bg-white text-sm text-[#1C252C] placeholder:text-[#5A6570] focus:outline-none focus:border-[#04334B] transition-colors"
              />
              <div className="absolute right-1.5 flex items-center gap-1">
                {query && (
                  <button
                    type="button"
                    onClick={() => onChangeQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5A6570] hover:text-[#1C252C]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onVoicePress}
                  aria-label="Dictar por voz"
                  className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                    voiceActive
                      ? 'bg-[#E11D48] text-white'
                      : 'text-[#04334B] hover:bg-[#E6DFD3]/50'
                  }`}
                >
                  {voiceActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="submit"
                disabled={loading}
                className="min-h-[44px] px-4 sm:px-5 rounded-xl bg-[#F5C400] hover:bg-[#E2B400] border border-[#D9AA00] text-[#04334B] text-xs font-extrabold whitespace-nowrap shrink-0 chuspa-tactile-btn"
              >
                {loading ? 'Buscando...' : searchButtonLabel}
              </button>
              <button
                type="button"
                onClick={onToggleRoller}
                title="Abrir o cerrar rollo de categorías"
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  showRoller
                    ? 'bg-[#04334B] border-[#04334B] text-[#F5C400]'
                    : 'bg-white border-[#D5CBB8] text-[#1C252C] hover:border-[#04334B]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Categorías</span>
              </button>
              <button
                type="button"
                onClick={onRequestGps}
                title="GPS en vivo"
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  gpsStatus === 'live'
                    ? 'border-emerald-400 bg-emerald-50 text-[#15803D]'
                    : 'border-[#D5CBB8] bg-white text-[#1C252C] hover:border-[#04334B]'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{gpsStatus === 'live' ? 'GPS' : 'Ubicar'}</span>
              </button>
            </div>
          </form>

          {/* Línea conversacional híbrida de la IA debajo de la barra superior */}
          <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#E6DFD3]/70 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold text-[#04334B] shrink-0">Agente Cusco</span>
              <span aria-hidden="true" className="text-[#8A6820]">·</span>
              <p className="text-[#1C252C] truncate font-medium">
                {lastTranscript ? `«${lastTranscript}» — ` : ''}
                {replyText}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {lastResponseMs !== null && (
                <span className="hidden sm:inline font-mono-tabular text-[11px] text-[#5A6570]">
                  {lastResponseMs} ms
                </span>
              )}
              <button
                type="button"
                onClick={onSpeakReply}
                aria-label="Escuchar respuesta"
                className="min-h-[34px] min-w-[34px] px-2 rounded-lg border border-[#E6DFD3] bg-[#FAF8F5] text-[#04334B] flex items-center justify-center hover:border-[#04334B]"
              >
                <Volume2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    );
  }

  // Estado Inicial Centrado (Spotlight Flotante en Hero de Inicio)
  return (
    <motion.section
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-3xl chuspa-paper-card overflow-hidden"
    >
      <div
        className="px-4 sm:px-8 pt-7 pb-8 relative"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 24%, rgba(245, 196, 0, 0.22), transparent 62%), linear-gradient(180deg, #FDFBF7 0%, #FBF5E4 55%, #FAF8F5 100%)',
        }}
      >
        <div className="max-w-3xl mx-auto flex flex-col items-center text-center gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A6820]">
              {heroBadge}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#04334B] [text-wrap:balance]">
              {heroHeading}
            </h1>
          </div>

          {/* Disco Solar Inca centrado con feedback de escucha y voz */}
          <div className="flex flex-col items-center gap-2 py-1">
            <IncaSolarDiscButton
              sizeClass="w-24 h-24 sm:w-28 sm:h-28"
              listening={voiceActive}
              speaking={avatarSpeaking}
              mouthLevel={avatarMouthLevel}
              onClick={onVoicePress}
              ariaLabel="Presionar Disco Solar Inca para hablar"
              title="Presiona para hablar con el Agente La Chuspa"
            />
            <div className="flex items-center justify-center gap-2 max-w-xl">
              <p className="text-xs sm:text-sm text-[#5A6570] font-medium leading-relaxed">
                {lastTranscript ? `Escuché: «${lastTranscript}» — ` : ''}
                {replyText}
              </p>
              <button
                type="button"
                onClick={onSpeakReply}
                aria-label="Escuchar guía de voz"
                className="w-8 h-8 rounded-full border border-[#D5CBB8] bg-white text-[#04334B] flex items-center justify-center shrink-0 hover:border-[#04334B]"
              >
                <Volume2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Barra Central Flotante estilo Mac Spotlight / ChatGPT */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitSearch();
            }}
            className="w-full max-w-2xl rounded-2xl border border-[#D5CBB8] bg-white p-2 shadow-[0_20px_48px_-14px_rgba(4,51,75,0.22)] focus-within:border-[#04334B] focus-within:ring-2 focus-within:ring-[#04334B]/15 transition-all"
          >
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 flex items-center">
                <Search className="w-4 h-4 text-[#04334B] absolute left-3.5 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => onChangeQuery(e.target.value)}
                  placeholder={placeholder}
                  aria-label="Buscador inteligente Spotlight La Chuspa"
                  className="w-full min-h-[48px] pl-10 pr-24 rounded-xl bg-transparent text-sm sm:text-base text-[#1C252C] placeholder:text-[#5A6570] focus:outline-none"
                />
                <div className="absolute right-1.5 flex items-center gap-1.5">
                  <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono-tabular text-[#5A6570] bg-[#FAF8F5] border border-[#E6DFD3] rounded">
                    Ctrl K
                  </kbd>
                  {query && (
                    <button
                      type="button"
                      onClick={() => onChangeQuery('')}
                      aria-label="Limpiar texto"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5A6570] hover:text-[#1C252C]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onVoicePress}
                    aria-label="Hablar por micrófono"
                    className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                      voiceActive
                        ? 'bg-[#E11D48] text-white'
                        : 'bg-[#FAF8F5] text-[#04334B] hover:bg-[#F5C400]/25'
                    }`}
                  >
                    {voiceActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="min-h-[48px] px-6 rounded-xl bg-[#F5C400] hover:bg-[#E2B400] border border-[#D9AA00] text-[#04334B] text-sm font-extrabold whitespace-nowrap shrink-0 chuspa-tactile-btn"
              >
                {loading ? 'Buscando...' : searchButtonLabel}
              </button>
            </div>
          </form>

          {/* Intenciones directas adaptables (Generative UI triggers) */}
          <div className="flex flex-wrap items-center justify-center gap-2 max-w-2xl">
            {QUICK_SPOTLIGHT_PROMPTS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onChangeQuery(item.query);
                  onSubmitSearch(item.query, item.categoria);
                }}
                className="min-h-[38px] px-3.5 rounded-xl border border-[#E6DFD3] bg-white hover:border-[#04334B] hover:bg-[#FFFDF4] text-xs font-semibold text-[#1C252C] whitespace-nowrap shrink-0 transition-colors"
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Controles compactos de utilidades */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onRequestGps}
              className="min-h-[40px] px-3.5 rounded-xl border border-[#D5CBB8] bg-white text-xs font-semibold text-[#1C252C] flex items-center gap-1.5 hover:border-[#04334B] whitespace-nowrap shrink-0"
            >
              <MapPin className="w-3.5 h-3.5 text-[#15803D]" />
              <span>{gpsStatus === 'live' ? 'GPS Activo' : 'Activar mi GPS'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleSpeakReplies}
              className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                speakReplies
                  ? 'border-[#04334B] bg-[#FFFDF4] text-[#04334B]'
                  : 'border-[#D5CBB8] bg-white text-[#5A6570]'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{speakReplies ? 'Voz Activa' : 'Voz Silenciada'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleRoller}
              className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                showRoller
                  ? 'border-[#04334B] bg-[#04334B] text-[#F5C400]'
                  : 'border-[#D5CBB8] bg-white text-[#1C252C] hover:border-[#04334B]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{showRoller ? 'Ocultar Rollo' : 'Rollo de Categorías'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleCoverFlow}
              className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                showCoverFlow
                  ? 'border-[#04334B] bg-[#04334B] text-[#F5C400]'
                  : 'border-[#D5CBB8] bg-white text-[#1C252C] hover:border-[#04334B]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{showCoverFlow ? 'Ocultar Cover Flow' : 'Cover Flow 3D'}</span>
            </button>
          </div>
        </div>
      </div>
    </motion.section>
  );
};
