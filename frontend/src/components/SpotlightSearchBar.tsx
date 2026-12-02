import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  MapPin,
  Mic,
  MicOff,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { IncaSolarDiscButton } from './RealisticHumanoidWidget.tsx';

interface SpotlightSearchBarProps {
  docked: boolean;
  query: string;
  onChangeQuery: (val: string) => void;
  onSubmitSearch: (customQuery?: string) => void;
  onResetHome: () => void;
  onVoicePress: () => void;
  onSpeakReply: () => void;
  onRequestGps: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  loading: boolean;
  voiceActive: boolean;
  avatarSpeaking: boolean;
  avatarMouthLevel: number;
  gpsStatus: 'default' | 'live' | 'denied';
  replyText: string;
  lastTranscript: string | null;
  lastResponseMs: number | null;
  placeholder: string;
  searchButtonLabel: string;
}

export const SpotlightSearchBar: React.FC<SpotlightSearchBarProps> = ({
  docked,
  query,
  onChangeQuery,
  onSubmitSearch,
  onResetHome,
  onVoicePress,
  onSpeakReply,
  onRequestGps,
  inputRef,
  loading,
  voiceActive,
  avatarSpeaking,
  avatarMouthLevel,
  gpsStatus,
  replyText,
  lastTranscript,
  lastResponseMs,
  placeholder,
  searchButtonLabel,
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
        <div className="glass-spotlight rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 space-y-2">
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
              className="min-h-[44px] px-3 rounded-xl glass-card-interactive text-[#04334B] dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Inicio</span>
            </button>

            <div className="relative flex-1 min-w-[200px] flex items-center">
              <Search className="w-4 h-4 text-[#04334B] dark:text-[#F5C400] absolute left-3.5 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => onChangeQuery(e.target.value)}
                placeholder={placeholder}
                aria-label="Buscador IA La Chuspa"
                className="w-full min-h-[44px] pl-10 pr-20 rounded-xl glass-input text-sm"
              />
              <div className="absolute right-1.5 flex items-center gap-1">
                {query && (
                  <button
                    type="button"
                    onClick={() => onChangeQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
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
                      : 'text-[#04334B] dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10'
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
                onClick={onRequestGps}
                title="GPS en vivo"
                className={`min-h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  gpsStatus === 'live'
                    ? 'glass-badge-success border'
                    : 'glass-card-interactive text-slate-900 dark:text-slate-100'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{gpsStatus === 'live' ? 'GPS' : 'Ubicar'}</span>
              </button>
            </div>
          </form>

          {/* Línea conversacional híbrida de la IA debajo de la barra superior */}
          <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-slate-900/10 dark:border-white/10 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <p className="text-slate-800 dark:text-slate-100 truncate font-medium">
                {lastTranscript ? `«${lastTranscript}» — ` : ''}
                {replyText}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {lastResponseMs !== null && (
                <span className="hidden sm:inline font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300">
                  {lastResponseMs} ms
                </span>
              )}
              <button
                type="button"
                onClick={onSpeakReply}
                aria-label="Escuchar respuesta"
                className="min-h-[34px] min-w-[34px] px-2 rounded-lg glass-card-interactive text-[#04334B] dark:text-[#F5C400] flex items-center justify-center"
              >
                <Volume2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    );
  }

  // Estado Inicial Centrado Limpio (Solo Disco Solar + Barra Spotlight Liquid Glass)
  return (
    <motion.section
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-3xl glass-spotlight overflow-hidden"
    >
      <div className="px-4 sm:px-8 py-6 sm:py-7 relative">
        <div className="max-w-3xl mx-auto flex flex-col items-center text-center gap-4">
          {/* Disco Solar Inca centrado */}
          <div className="flex flex-col items-center gap-2">
            <IncaSolarDiscButton
              sizeClass="w-24 h-24 sm:w-28 sm:h-28"
              listening={voiceActive}
              speaking={avatarSpeaking}
              mouthLevel={avatarMouthLevel}
              onClick={onVoicePress}
              ariaLabel="Presionar Disco Solar Inca para hablar"
              title="Presiona para hablar"
            />
            {(lastTranscript || voiceActive) && (
              <div className="flex items-center justify-center gap-2 max-w-xl">
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
                  {lastTranscript ? `Escuché: «${lastTranscript}» — ` : ''}
                  {replyText}
                </p>
                <button
                  type="button"
                  onClick={onSpeakReply}
                  aria-label="Escuchar guía de voz"
                  className="w-8 h-8 rounded-full glass-card-interactive text-[#04334B] dark:text-[#F5C400] flex items-center justify-center shrink-0"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Barra Central Flotante estilo macOS Spotlight / Liquid Glass */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitSearch();
            }}
            className="w-full max-w-2xl rounded-2xl glass-card-elevated p-2 focus-within:ring-2 focus-within:ring-[#1565F5]/25 transition-all"
          >
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 flex items-center">
                <Search className="w-4 h-4 text-[#04334B] dark:text-[#F5C400] absolute left-3.5 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => onChangeQuery(e.target.value)}
                  placeholder={placeholder}
                  aria-label="Buscador inteligente Spotlight La Chuspa"
                  className="w-full min-h-[48px] pl-10 pr-24 rounded-xl bg-transparent text-sm sm:text-base text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-300 focus:outline-none"
                />
                <div className="absolute right-1.5 flex items-center gap-1.5">
                  <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-600 dark:text-slate-300 bg-white/60 dark:bg-white/10 border border-slate-900/10 dark:border-white/15 rounded">
                    Ctrl K
                  </kbd>
                  {query && (
                    <button
                      type="button"
                      onClick={() => onChangeQuery('')}
                      aria-label="Limpiar texto"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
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
                        : 'bg-white/65 dark:bg-white/10 text-[#04334B] dark:text-slate-100 hover:bg-[#F5C400]/25'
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
        </div>
      </div>
    </motion.section>
  );
};
