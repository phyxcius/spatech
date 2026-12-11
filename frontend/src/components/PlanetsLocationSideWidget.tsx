import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  X,
} from 'lucide-react';
import {
  findClosestSearchZone,
  PERU_SEARCH_ZONES,
  resolveSearchZoneQuery,
  type SearchZonePreset,
} from '../lib/cuscoMarkets.ts';
import {
  playArcadeMenuConfirm,
  playArcadeMenuWhoosh,
} from '../lib/notificationSounds.ts';

export interface ActiveSearchZoneState {
  id: string;
  label: string;
  city: string;
  bookingCity: SearchZonePreset['bookingCity'];
  regionLabel: string;
  lat: number;
  lng: number;
  defaultRadiusKm: number;
  gpsVerificado: boolean;
  seq: number;
}

interface PlanetsLocationSideWidgetProps {
  selectedZone: ActiveSearchZoneState;
  onSelectZone: (next: Omit<ActiveSearchZoneState, 'seq'>) => void;
}

interface NominatimHit {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

function inferBookingCityFromText(text: string): SearchZonePreset['bookingCity'] {
  const low = text.toLowerCase();
  if (low.includes('urubamba') || low.includes('ollantay') || low.includes('pisac') || low.includes('calca')) {
    return 'Urubamba';
  }
  if (low.includes('aguas calientes') || low.includes('machu')) return 'Aguas Calientes';
  if (low.includes('puno') || low.includes('juliaca') || low.includes('titicaca')) return 'Puno';
  if (low.includes('arequipa')) return 'Arequipa';
  if (low.includes('lima') || low.includes('miraflores') || low.includes('barranco') || low.includes('callao')) {
    return 'Lima';
  }
  if (low.includes('cusco') || low.includes('cuzco') || low.includes('wanchaq') || low.includes('santiago') || low.includes('san sebastian') || low.includes('san jeronimo')) {
    return 'Cuzco';
  }
  return 'Todos';
}

export const PlanetsLocationSideWidget: React.FC<PlanetsLocationSideWidgetProps> = ({
  selectedZone,
  onSelectZone,
}) => {
  const [open, setOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [gpsBusy, setGpsBusy] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [remoteHits, setRemoteHits] = useState<NominatimHit[]>([]);

  useEffect(() => {
    const clean = searchText.trim();
    if (clean.length < 2) {
      setRemoteHits([]);
    }
  }, [searchText]);

  const handlePresetPick = (preset: SearchZonePreset) => {
    playArcadeMenuConfirm();
    setStatusError(null);
    setRemoteHits([]);
    onSelectZone({
      id: preset.id,
      label: preset.label,
      city: preset.city,
      bookingCity: preset.bookingCity,
      regionLabel: preset.regionLabel,
      lat: preset.lat,
      lng: preset.lng,
      defaultRadiusKm: preset.defaultRadiusKm,
      gpsVerificado: false,
    });
    setOpen(false);
  };

  const handleUseGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatusError('Tu navegador no permite obtener GPS.');
      return;
    }
    setGpsBusy(true);
    setStatusError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const nearest = findClosestSearchZone(lat, lng);
        playArcadeMenuConfirm();
        onSelectZone({
          id: `gps-${nearest.id}`,
          label: `Mi GPS · ${nearest.city}`,
          city: nearest.city,
          bookingCity: nearest.bookingCity,
          regionLabel: `${nearest.regionLabel} · GPS activo`,
          lat,
          lng,
          defaultRadiusKm: nearest.defaultRadiusKm,
          gpsVerificado: true,
        });
        setOpen(false);
      },
      () => {
        setGpsBusy(false);
        setStatusError('No pudimos leer tu GPS. Elige tu ciudad o zona abajo.');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const handleSearchZoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = searchText.trim();
    if (!clean) return;
    setStatusError(null);

    const localMatch = resolveSearchZoneQuery(clean);
    if (localMatch) {
      handlePresetPick(localMatch);
      return;
    }

    setGeoBusy(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=pe&limit=5&q=${encodeURIComponent(clean)}`
      );
      if (!resp.ok) throw new Error('nominatim_error');
      const data = (await resp.json()) as NominatimHit[];
      if (Array.isArray(data) && data.length > 0) {
        setRemoteHits(data);
        if (data.length === 1) {
          applyNominatimHit(data[0]);
        }
      } else {
        setRemoteHits([]);
        setStatusError('No encontramos esa zona en Perú. Prueba otra ciudad o elige una de la lista.');
      }
    } catch {
      setStatusError('Sin conexión para buscar esa dirección. Elige una ciudad de la lista.');
    } finally {
      setGeoBusy(false);
    }
  };

  const applyNominatimHit = (hit: NominatimHit) => {
    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const parts = hit.display_name.split(',').map((s) => s.trim()).filter(Boolean);
    const shortCity = parts[0] || searchText.trim();
    const region = parts.slice(1, 3).join(' · ') || 'Perú';
    playArcadeMenuConfirm();
    onSelectZone({
      id: `geo-${hit.place_id}`,
      label: parts.slice(0, 2).join(' · ') || shortCity,
      city: shortCity,
      bookingCity: inferBookingCityFromText(hit.display_name),
      regionLabel: region,
      lat,
      lng,
      defaultRadiusKm: 18,
      gpsVerificado: false,
    });
    setRemoteHits([]);
    setOpen(false);
  };

  const localSuggestions = searchText.trim()
    ? PERU_SEARCH_ZONES.filter((z) => {
        const q = searchText.toLowerCase();
        return (
          z.label.toLowerCase().includes(q) ||
          z.city.toLowerCase().includes(q) ||
          z.regionLabel.toLowerCase().includes(q) ||
          z.aliases.some((a) => a.includes(q))
        );
      })
    : PERU_SEARCH_ZONES;

  return (
    <div className="fixed top-[120px] lg:top-[76px] right-2.5 sm:right-5 z-[45] pointer-events-auto flex flex-col items-end">
      <button
        type="button"
        onClick={() => {
          playArcadeMenuWhoosh();
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-label="Cambiar ciudad o zona de búsqueda"
        className="min-h-[42px] max-w-[calc(100vw-1.25rem)] px-3.5 py-2 rounded-2xl bg-[#041E42]/92 hover:bg-[#041E42] dark:bg-[#111A14]/94 dark:hover:bg-[#16221A] text-white border border-[#F6C700]/65 dark:border-[#C8AE5E]/55 shadow-lg backdrop-blur-md flex items-center gap-2 transition-all chuspa-tactile-btn"
      >
        <span className="w-6 h-6 rounded-lg bg-[#F6C700] text-[#041E42] flex items-center justify-center shrink-0">
          {selectedZone.gpsVerificado ? (
            <LocateFixed className="w-3.5 h-3.5" />
          ) : (
            <MapPin className="w-3.5 h-3.5" />
          )}
        </span>
        <div className="text-left min-w-0 leading-tight">
          <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[#F6C700] dark:text-[#C8AE5E] whitespace-nowrap">
            {selectedZone.gpsVerificado ? 'GPS · Tu zona' : 'Zona de búsqueda'}
          </p>
          <p className="text-xs font-extrabold text-white truncate max-w-[140px] sm:max-w-[190px]">
            {selectedZone.city}
          </p>
        </div>
        <span className="px-2 py-1 rounded-lg bg-white/12 text-[10px] font-bold text-[#F6C700] dark:text-[#C8AE5E] whitespace-nowrap shrink-0 flex items-center gap-1">
          <span>Cambiar</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="mt-2 w-[calc(100vw-1.25rem)] max-w-[350px] sm:w-[350px] rounded-3xl bg-[#FAF7F0]/98 dark:bg-[#111A14]/98 text-[#041E42] dark:text-[#F5F2E9] border border-[#C8AE5E]/50 shadow-2xl backdrop-blur-xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#E2D9C6] dark:border-[#C8AE5E]/20 flex items-center justify-between gap-2 bg-white/70 dark:bg-black/25">
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#8C7330] dark:text-[#C8AE5E]">
                  Ubicación del usuario
                </p>
                <p className="text-xs font-bold truncate">{selectedZone.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar selector de zona"
                className="min-h-[36px] min-w-[36px] rounded-xl border border-[#D8D0BE] dark:border-white/15 flex items-center justify-center text-[#041E42] dark:text-white hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 space-y-3 max-h-[68vh] overflow-y-auto chuspa-edge-scroll">
              <button
                type="button"
                onClick={handleUseGps}
                disabled={gpsBusy}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#041E42] hover:bg-[#082A5C] dark:bg-[#A6904B] dark:hover:bg-[#917C3D] text-[#F6C700] dark:text-white text-xs font-extrabold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <Navigation className="w-4 h-4 shrink-0" />
                <span>{gpsBusy ? 'Detectando GPS...' : 'Usar mi GPS actual'}</span>
              </button>

              <form onSubmit={handleSearchZoneSubmit} className="flex items-center gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-[#7B8694] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Buscar ciudad o distrito (ej. Puno, Urubamba)"
                    className="w-full min-h-[40px] pl-8 pr-3 rounded-xl border border-[#D8D0BE] dark:border-[#C8AE5E]/25 bg-white dark:bg-[#0B120D] text-xs font-semibold text-[#041E42] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#F6C700]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={geoBusy || !searchText.trim()}
                  className="min-h-[40px] px-3 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-xs font-extrabold whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {geoBusy ? '...' : 'Ir'}
                </button>
              </form>

              {statusError && (
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 px-1">
                  {statusError}
                </p>
              )}

              {remoteHits.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#1D56F0] dark:text-[#60A5FA]">
                    Resultados encontrados
                  </p>
                  {remoteHits.map((hit) => (
                    <button
                      key={hit.place_id}
                      type="button"
                      onClick={() => applyNominatimHit(hit)}
                      className="w-full min-h-[38px] px-3 py-2 rounded-xl border border-[#1D56F0]/30 bg-white dark:bg-[#17231A] text-left text-xs font-semibold hover:border-[#1D56F0] flex items-center gap-2"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#1D56F0] shrink-0" />
                      <span className="truncate">{hit.display_name}</span>
                    </button>
                  ))}
                </div>
              )}

              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#7B8694] dark:text-[#B8B2A4] mb-1.5">
                  Ciudades y zonas principales
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {localSuggestions.map((preset) => {
                    const active =
                      selectedZone.id === preset.id ||
                      (!selectedZone.gpsVerificado &&
                        selectedZone.city.toLowerCase() === preset.city.toLowerCase());
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handlePresetPick(preset)}
                        className={`w-full min-h-[40px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                          active
                            ? 'bg-[#041E42] text-[#F6C700] border-[#041E42] dark:bg-[#A6904B] dark:text-white dark:border-[#A6904B]'
                            : 'bg-white dark:bg-[#17231A] border-[#E2D9C6] dark:border-white/12 text-[#041E42] dark:text-[#F5F2E9] hover:border-[#C8AE5E]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold truncate">{preset.label}</p>
                          <p
                            className={`text-[10px] truncate ${
                              active ? 'text-white/80' : 'text-[#5C6672] dark:text-[#A9B5AA]'
                            }`}
                          >
                            {preset.regionLabel} · Radio {preset.defaultRadiusKm} km
                          </p>
                        </div>
                        {active && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
