import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AdvancedMarker,
  APIProvider,
  APILoadingStatus,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertCircle,
  ArrowLeft,
  BedDouble,
  Bus,
  Calendar,
  CarFront,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Crosshair,
  Globe2,
  Hotel,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  Radar,
  RotateCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { EarthFlyGlobe3D } from './cusco3d/EarthFlyGlobe3D.tsx';
import { resolveHotelRoomPhotos } from '../lib/hotelCatalogMedia.ts';
import {
  playArcadeMenuConfirm,
  playArcadeMenuWhoosh,
  playPokemonMapEnter,
} from '../lib/notificationSounds.ts';
import {
  AERIAL_DATE_OPTIONS,
  AERIAL_RADIUS_OPTIONS_KM,
  AERIAL_SHIFT_OPTIONS,
  AERIAL_TYPE_FILTER_LABELS,
  filterAndSortReservableUnits,
  findNearbyAvailableAlternatives,
  ROOM_TYPE_FILTER_LABELS,
  type AerialTypeFilter,
  type FilteredReservableRow,
  type RoomTypeFilter,
} from '../lib/reservableUnits.ts';
import type {
  ReservableDateKey,
  ReservableShiftKey,
  ReservableUnit,
  ReservableUnitType,
  RoomItem,
} from '../types.ts';

const MAPS_API_KEY = String(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_GOOGLE_MAPS_API_KEY || ''
).trim();

export interface AerialSkyReservationMapProps {
  units: ReservableUnit[];
  userLat: number;
  userLng: number;
  gpsLive?: boolean;
  onRequestGps?: () => void;
  typeFilter: AerialTypeFilter;
  onChangeTypeFilter: (next: AerialTypeFilter) => void;
  roomFilter?: RoomTypeFilter;
  onChangeRoomFilter?: (next: RoomTypeFilter) => void;
  radiusKm: number;
  onChangeRadiusKm: (km: number) => void;
  dateFilter: ReservableDateKey;
  onChangeDateFilter: (next: ReservableDateKey) => void;
  shiftFilter: ReservableShiftKey;
  onChangeShiftFilter: (next: ReservableShiftKey) => void;
  onOpenUnitModal: (unit: ReservableUnit, preselectedRoomId?: string | null) => void;
  embedded?: boolean;
  fullScreenDefault?: boolean;
  onExitFullScreen?: () => void;
  onSwitchToView?: (target: 'FLIPCARD' | 'BENTO_MAP') => void;
  onOpenRoller?: () => void;
  onOpenCoverFlow?: () => void;
  activePlanetLabel?: string | null;
  planetCtaLabel?: string | null;
  onPlanetCtaAction?: () => void;
  initialAutoOrbit?: boolean;
  focusCenter?: { lat: number; lng: number } | null;
}

interface AerialFlyTarget {
  lat: number;
  lng: number;
  zoom: number;
  label?: string;
  seq: number;
}

interface AerialPlaceSuggestionItem {
  placePrediction?: {
    placeId?: string;
    text: { text: string };
    toPlace: () => {
      id?: string;
      displayName?: string | null;
      formattedAddress?: string | null;
      location?: { lat: () => number; lng: () => number } | { lat: number; lng: number } | null;
      fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
    };
  } | null;
}

function formatUnitPinPrice(unit: ReservableUnit, roomFilter: RoomTypeFilter = 'all'): string {
  if (!unit.isAvailable) return 'Sin cupo';
  if (unit.priceFrom <= 0) return 'Ver carta';
  if (unit.type === 'hotel' && roomFilter !== 'all') {
    return `${roomFilter} S/ ${Math.round(unit.priceFrom)}`;
  }
  return `S/ ${Math.round(unit.priceFrom)}`;
}

function formatUnitTablePrice(unit: ReservableUnit): string {
  if (unit.priceFrom <= 0) return 'Según carta';
  return `S/ ${unit.priceFrom.toFixed(2)}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function unitTypeBadgeLabel(type: ReservableUnitType): string {
  if (type === 'sprinter') return 'Sprinter';
  if (type === 'van') return 'Van / H1 / Staria';
  if (type === 'bus') return 'Bus Turístico';
  if (type === 'hotel') return 'Hotel';
  return 'Servicio';
}

function UnitTypeIcon({
  type,
  className = 'w-4 h-4',
}: {
  type: ReservableUnitType;
  className?: string;
}) {
  if (type === 'bus') return <Bus className={className} />;
  if (type === 'sprinter') return <Truck className={className} />;
  if (type === 'van') return <CarFront className={className} />;
  if (type === 'hotel') return <Hotel className={className} />;
  return <Compass className={className} />;
}

function inlineSvgForType(type: ReservableUnitType): string {
  if (type === 'hotel') {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 22v-6.57"/><path d="M12 11h.01"/><path d="M12 7h.01"/><path d="M14 15.43V22"/><path d="M15 16a5 5 0 0 0-6 0"/><path d="M16 11h.01"/><path d="M16 7h.01"/><path d="M8 11h.01"/><path d="M8 7h.01"/><rect x="4" y="2" width="16" height="20" rx="2"/></svg>`;
  }
  if (type === 'service') {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>`;
  }
  if (type === 'bus') {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/></svg>`;
  }
  if (type === 'sprinter') {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`;
  }
  return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`;
}

function zoomForRadiusKm(radiusKm: number): number {
  if (radiusKm <= 1) return 15;
  if (radiusKm <= 3) return 14;
  if (radiusKm <= 5) return 13;
  if (radiusKm <= 10) return 12.5;
  return 11;
}

const GoogleAerialPlacesSearchBar: React.FC<{
  googleReady: boolean;
  biasCenter: { lat: number; lng: number };
  units: FilteredReservableRow[];
  onFlyToSpot: (spot: { lat: number; lng: number; zoom: number; label: string }) => void;
  onSelectUnit: (unit: ReservableUnit) => void;
}> = ({ googleReady, biasCenter, units, onFlyToSpot, onSelectUnit }) => {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<unknown>(null);
  const lastFetchedRef = useRef<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState<AerialPlaceSuggestionItem[]>([]);
  const [loadingPlaces, setLoadingPlaces] = useState(false);

  const trimmed = searchText.trim();
  const biasKey = `${biasCenter.lat.toFixed(3)},${biasCenter.lng.toFixed(3)}`;

  useEffect(() => {
    if (!googleReady || !placesLib || trimmed.length < 2) {
      lastFetchedRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setLoadingPlaces(false);
      return;
    }

    const reqKey = `${trimmed}::${biasKey}`;
    if (lastFetchedRef.current === reqKey) return;
    let cancelled = false;
    let completed = false;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedRef.current = reqKey;
      const typedLib = placesLib as unknown as {
        AutocompleteSessionToken: new () => unknown;
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: (
            req: Record<string, unknown>
          ) => Promise<{ suggestions?: AerialPlaceSuggestionItem[] }>;
        };
      };
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new typedLib.AutocompleteSessionToken();
      }
      setLoadingPlaces(true);
      typedLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        locationBias: { center: biasCenter, radius: 45000 },
        language: 'es',
        region: 'PE',
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(Array.isArray(res?.suggestions) ? res.suggestions : []);
          setLoadingPlaces(false);
        })
        .catch(() => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setLoadingPlaces(false);
        });
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (!completed) {
        if (lastFetchedRef.current === reqKey) lastFetchedRef.current = null;
        setLoadingPlaces(false);
      }
    };
  }, [googleReady, placesLib, trimmed, biasKey, biasCenter]);

  const localUnitMatches = useMemo(() => {
    if (trimmed.length < 2) return [];
    const q = trimmed.toLowerCase();
    return units
      .filter((r) =>
        `${r.unit.name} ${r.unit.businessName || ''} ${r.unit.zone || ''} ${r.unit.model || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 3);
  }, [trimmed, units]);

  const handleSelectSuggestion = async (s: AerialPlaceSuggestionItem) => {
    const pred = s.placePrediction;
    if (!pred) return;
    playArcadeMenuConfirm();
    const label = pred.text.text;
    setSearchText('');
    setSuggestions([]);
    sessionTokenRef.current = null;
    try {
      const place = pred.toPlace();
      await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
      const loc = place.location;
      if (loc) {
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          onFlyToSpot({
            lat,
            lng,
            zoom: 17,
            label: place.displayName || label,
          });
        }
      }
    } catch {
      // silent fallback
    }
  };

  return (
    <div className="relative w-full sm:max-w-md pointer-events-auto">
      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#041E42]/92 border-2 border-[#C8AE5E]/65 text-white shadow-lg">
        <Search className="w-3.5 h-3.5 text-[#F6C700] shrink-0" />
        <input
          type="text"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Volar en Earth a hotel, aeropuerto, tour o negocio..."
          className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-white/65 focus:outline-none"
        />
        {loadingPlaces && (
          <span className="text-[10px] font-bold text-[#F6C700] shrink-0">Buscando...</span>
        )}
        {searchText && (
          <button
            type="button"
            onClick={() => {
              setSearchText('');
              setSuggestions([]);
            }}
            aria-label="Limpiar búsqueda"
            className="text-white/75 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {(localUnitMatches.length > 0 || suggestions.length > 0) && trimmed.length >= 2 && (
        <div className="mt-1 rounded-xl bg-[#041E42]/96 border border-[#F6C700]/70 shadow-2xl overflow-hidden max-h-56 overflow-y-auto">
          {localUnitMatches.map((r) => (
            <button
              key={`loc-${r.unit.id}`}
              type="button"
              onClick={() => {
                setSearchText('');
                setSuggestions([]);
                onFlyToSpot({
                  lat: r.unit.lat,
                  lng: r.unit.lng,
                  zoom: 17,
                  label: r.unit.name,
                });
                onSelectUnit(r.unit);
              }}
              className="w-full px-3 py-2 text-left text-xs text-white hover:bg-white/10 border-b border-white/10 flex items-center justify-between gap-2"
            >
              <span className="truncate font-bold">{r.unit.name}</span>
              <span className="text-[10px] font-black text-[#4ADE80] shrink-0">
                La Chuspa · {r.distanceKm.toFixed(1)} km
              </span>
            </button>
          ))}
          {suggestions.map((s, idx) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <button
                key={`${pred.placeId || idx}`}
                type="button"
                onClick={() => void handleSelectSuggestion(s)}
                className="w-full px-3 py-2 text-left text-xs text-[#FAF7F0] hover:bg-white/10 border-b border-white/10 last:border-b-0 flex items-center gap-2"
              >
                <MapPin className="w-3.5 h-3.5 text-[#F6C700] shrink-0" />
                <span className="truncate">{pred.text.text}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const GoogleAerialScene: React.FC<{
  units: FilteredReservableRow[];
  userLat: number;
  userLng: number;
  radiusKm: number;
  selectedId: string | null;
  roomFilter: RoomTypeFilter;
  skyTilt: boolean;
  satelliteLayer: boolean;
  autoOrbit: boolean;
  flyTarget: AerialFlyTarget | null;
  onUserBreakOrbit: () => void;
  onSelectUnit: (unit: ReservableUnit) => void;
}> = ({
  units,
  userLat,
  userLng,
  radiusKm,
  selectedId,
  roomFilter,
  skyTilt,
  satelliteLayer,
  autoOrbit,
  flyTarget,
  onUserBreakOrbit,
  onSelectUnit,
}) => {
  const map = useMap();
  const headingRef = useRef(18);
  const flySeqProcessedRef = useRef(0);
  const circleRef = useRef<{
    setCenter: (center: { lat: number; lng: number }) => void;
    setRadius: (radius: number) => void;
    setMap: (m: unknown) => void;
  } | null>(null);

  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('dragstart', () => {
      onUserBreakOrbit();
    });
    return () => {
      listener.remove();
    };
  }, [map, onUserBreakOrbit]);

  useEffect(() => {
    if (!map) return;
    const g = (
      window as unknown as {
        google?: {
          maps?: {
            Circle?: new (opts: Record<string, unknown>) => {
              setCenter: (center: { lat: number; lng: number }) => void;
              setRadius: (radius: number) => void;
              setMap: (m: unknown) => void;
            };
          };
        };
      }
    ).google;
    if (!g?.maps?.Circle) return;
    if (!circleRef.current) {
      circleRef.current = new g.maps.Circle({
        map,
        center: { lat: userLat, lng: userLng },
        radius: radiusKm * 1000,
        strokeColor: '#F6C700',
        strokeOpacity: 0.9,
        strokeWeight: 2,
        fillColor: '#16A34A',
        fillOpacity: 0.08,
        clickable: false,
      });
    } else {
      circleRef.current.setCenter({ lat: userLat, lng: userLng });
      circleRef.current.setRadius(radiusKm * 1000);
    }
    return () => {
      circleRef.current?.setMap(null);
      circleRef.current = null;
    };
  }, [map, userLat, userLng, radiusKm]);

  useEffect(() => {
    if (!map) return;
    map.setTilt(skyTilt ? 45 : 0);
    if (!autoOrbit) {
      map.setHeading(skyTilt ? 18 : 0);
    }
    map.setZoom(Math.round(zoomForRadiusKm(radiusKm)));
    map.panTo({ lat: userLat, lng: userLng });
  }, [map, skyTilt, radiusKm, userLat, userLng]);

  useEffect(() => {
    if (!map || !selectedId) return;
    const hit = units.find((r) => r.unit.id === selectedId);
    if (hit) {
      map.panTo({ lat: hit.unit.lat, lng: hit.unit.lng });
    }
  }, [map, selectedId, units]);

  // Vuelo suave Google Earth hacia lugar buscado o planeta seleccionado
  useEffect(() => {
    if (!map || !flyTarget || flyTarget.seq === flySeqProcessedRef.current) return;
    flySeqProcessedRef.current = flyTarget.seq;

    let cancelled = false;
    const currentZoom = map.getZoom() ?? 15;
    if (currentZoom > 14.5) {
      map.setZoom(14);
    }
    const t1 = window.setTimeout(() => {
      if (cancelled) return;
      map.panTo({ lat: flyTarget.lat, lng: flyTarget.lng });
    }, 120);
    const t2 = window.setTimeout(() => {
      if (cancelled) return;
      map.setZoom(flyTarget.zoom);
      map.setTilt(skyTilt ? 45 : 0);
    }, 420);

    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [map, flyTarget, skyTilt]);

  // Giro orbital 360° tipo Google Earth alrededor de Cusco
  useEffect(() => {
    if (!map || !autoOrbit) return;
    let rafId = 0;
    const step = () => {
      headingRef.current = (headingRef.current + 0.25) % 360;
      map.setHeading(headingRef.current);
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [map, autoOrbit]);

  return (
    <GoogleMap
      defaultCenter={{ lat: userLat, lng: userLng }}
      defaultZoom={Math.round(zoomForRadiusKm(radiusKm))}
      mapId="DEMO_MAP_ID"
      mapTypeId={satelliteLayer ? 'hybrid' : 'roadmap'}
      tilt={skyTilt ? 45 : 0}
      heading={skyTilt ? 18 : 0}
      gestureHandling="greedy"
      disableDefaultUI={true}
      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      style={{ width: '100%', height: '100%' }}
    >
      <AdvancedMarker position={{ lat: userLat, lng: userLng }} title="Tu ubicación GPS">
        <div className="relative flex items-center justify-center">
          <span className="absolute w-9 h-9 rounded-full bg-[#1D56F0]/35 animate-ping" />
          <div className="w-6 h-6 rounded-full bg-[#1D56F0] border-2 border-white shadow-lg flex items-center justify-center">
            <span className="w-2 h-2 rounded-full bg-white" />
          </div>
        </div>
      </AdvancedMarker>

      {flyTarget?.label && (
        <AdvancedMarker position={{ lat: flyTarget.lat, lng: flyTarget.lng }} title={flyTarget.label}>
          <div className="px-2.5 py-1 rounded-xl bg-[#F6C700] border-2 border-[#041E42] text-[#041E42] text-[10px] font-black shadow-xl whitespace-nowrap">
            ★ {flyTarget.label}
          </div>
        </AdvancedMarker>
      )}

      {units.map(({ unit }, idx) => {
        const isSel = selectedId === unit.id;
        return (
          <AdvancedMarker
            key={`${unit.id}-${idx}`}
            position={{ lat: unit.lat, lng: unit.lng }}
            onClick={() => onSelectUnit(unit)}
          >
            <button
              type="button"
              onClick={() => onSelectUnit(unit)}
              className={`group relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl border-2 text-xs font-extrabold shadow-xl transition-transform cursor-pointer ${
                unit.isAvailable
                  ? isSel
                    ? 'bg-[#F6C700] border-[#041E42] text-[#041E42] scale-110'
                    : 'bg-[#16A34A] border-white text-white hover:scale-105'
                  : isSel
                  ? 'bg-[#E11D48] border-[#F6C700] text-white scale-110'
                  : 'bg-[#E11D48] border-white text-white opacity-95 hover:scale-105'
              }`}
            >
              {unit.isAvailable && (
                <span className="pointer-events-none absolute -inset-1.5 rounded-2xl bg-[#16A34A]/35 animate-ping" />
              )}
              <UnitTypeIcon type={unit.type} className="w-3.5 h-3.5 relative z-10 shrink-0" />
              <span className="relative z-10 font-mono-tabular whitespace-nowrap">
                {formatUnitPinPrice(unit, roomFilter)}
              </span>
            </button>
          </AdvancedMarker>
        );
      })}
    </GoogleMap>
  );
};

const LeafletAerialScene: React.FC<{
  units: FilteredReservableRow[];
  userLat: number;
  userLng: number;
  radiusKm: number;
  selectedId: string | null;
  roomFilter: RoomTypeFilter;
  skyTilt: boolean;
  satelliteLayer: boolean;
  zoomDeltaSignal: number;
  onSelectUnit: (unit: ReservableUnit) => void;
}> = ({
  units,
  userLat,
  userLng,
  radiusKm,
  selectedId,
  roomFilter,
  skyTilt,
  satelliteLayer,
  zoomDeltaSignal,
  onSelectUnit,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const labelLayerRef = useRef<L.TileLayer | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectUnit);
  const prevZoomSignalRef = useRef(0);

  useEffect(() => {
    onSelectRef.current = onSelectUnit;
  }, [onSelectUnit]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [userLat, userLng],
      zoom: zoomForRadiusKm(radiusKm),
      zoomControl: false,
      attributionControl: false,
    });
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
          })
        : null;
    if (ro && containerRef.current) {
      ro.observe(containerRef.current);
    }

    return () => {
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      labelLayerRef.current = null;
      circleRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || zoomDeltaSignal === prevZoomSignalRef.current) return;
    const diff = zoomDeltaSignal - prevZoomSignalRef.current;
    prevZoomSignalRef.current = zoomDeltaSignal;
    if (diff > 0) map.zoomIn();
    else if (diff < 0) map.zoomOut();
  }, [zoomDeltaSignal]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (labelLayerRef.current) {
      map.removeLayer(labelLayerRef.current);
      labelLayerRef.current = null;
    }

    if (satelliteLayer) {
      tileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19 }
      ).addTo(map);
      labelLayerRef.current = L.tileLayer(
        'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.9 }
      ).addTo(map);
    } else {
      tileLayerRef.current = L.tileLayer(
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        { maxZoom: 19, attribution: '&copy; OpenStreetMap' }
      ).addTo(map);
    }
  }, [satelliteLayer]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([userLat, userLng], zoomForRadiusKm(radiusKm), { animate: true });

    if (circleRef.current) {
      circleRef.current.setLatLng([userLat, userLng]);
      circleRef.current.setRadius(radiusKm * 1000);
    } else {
      circleRef.current = L.circle([userLat, userLng], {
        radius: radiusKm * 1000,
        color: '#F6C700',
        weight: 2.5,
        dashArray: '8 6',
        fillColor: '#16A34A',
        fillOpacity: 0.08,
      }).addTo(map);
    }
  }, [userLat, userLng, radiusKm]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId) return;
    const found = units.find((u) => u.unit.id === selectedId);
    if (found) {
      map.panTo([found.unit.lat, found.unit.lng], { animate: true });
    }
  }, [selectedId, units]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const userIcon = L.divIcon({
      className: 'cusco-leaflet-pin',
      iconSize: [34, 34],
      iconAnchor: [17, 17],
      html: `
        <div style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;">
          <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(29,86,240,0.35);animation:chuspa-pulse-ring 2s infinite;"></span>
          <span style="width:16px;height:16px;border-radius:9999px;background:#1D56F0;border:2.5px solid #ffffff;box-shadow:0 4px 10px rgba(0,0,0,0.4);"></span>
        </div>
      `,
    });
    L.marker([userLat, userLng], { icon: userIcon, zIndexOffset: 900 }).addTo(group);

    units.forEach(({ unit }) => {
      const isSelected = selectedId === unit.id;
      const bg = !unit.isAvailable ? '#E11D48' : isSelected ? '#F6C700' : '#16A34A';
      const fg = unit.isAvailable && isSelected ? '#041E42' : '#FFFFFF';
      const border = isSelected ? '#041E42' : '#FFFFFF';
      const pulseHtml = unit.isAvailable
        ? `<span style="position:absolute;inset:-5px;border-radius:16px;background:rgba(22,163,74,0.36);animation:chuspa-pulse-ring 2.1s infinite;pointer-events:none;"></span>`
        : '';
      const shortPrice = formatUnitPinPrice(unit, roomFilter);
      const pinIcon = L.divIcon({
        className: 'cusco-leaflet-pin',
        iconSize: [128, 42],
        iconAnchor: [64, 21],
        html: `
          <div style="position:relative;display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:14px;background:${bg};color:${fg};border:2px solid ${border};box-shadow:0 10px 22px rgba(4,30,66,0.36);font-family:var(--font-sans);font-size:11px;font-weight:800;white-space:nowrap;cursor:pointer;transform:${isSelected ? 'scale(1.09)' : 'scale(1)'};">
            ${pulseHtml}
            <span style="position:relative;z-index:2;display:inline-flex;">${inlineSvgForType(unit.type)}</span>
            <span style="position:relative;z-index:2;font-variant-numeric:tabular-nums;">${escapeHtml(shortPrice)}</span>
          </div>
        `,
      });
      const marker = L.marker([unit.lat, unit.lng], {
        icon: pinIcon,
        zIndexOffset: isSelected ? 800 : unit.isAvailable ? 500 : 300,
      }).addTo(group);
      marker.on('click', () => onSelectRef.current(unit));
    });
  }, [units, userLat, userLng, selectedId, roomFilter]);

  return (
    <div
      className="w-full h-full overflow-hidden relative"
      style={{
        perspective: '1250px',
      }}
    >
      <div
        ref={containerRef}
        className="w-full h-full transition-transform duration-500 ease-out"
        style={
          skyTilt
            ? {
                transform: 'rotateX(20deg) scale(1.14)',
                transformOrigin: '50% 60%',
              }
            : { transform: 'none' }
        }
      />
    </div>
  );
};

const GoogleApiWrapper: React.FC<{
  apiKey: string;
  children: (googleReady: boolean) => React.ReactNode;
}> = ({ apiKey, children }) => {
  const status = useApiLoadingStatus();
  const [authFailed, setAuthFailed] = useState(() =>
    Boolean((window as unknown as { __cuscoGoogleMapsFailed?: boolean }).__cuscoGoogleMapsFailed)
  );

  useEffect(() => {
    const win = window as unknown as {
      gm_authFailure?: () => void;
      __cuscoGoogleMapsFailed?: boolean;
    };
    const prev = win.gm_authFailure;
    const onFail = () => {
      win.__cuscoGoogleMapsFailed = true;
      setAuthFailed(true);
    };
    win.gm_authFailure = () => {
      onFail();
      prev?.();
    };
    window.addEventListener('gmp-quota-exceeded', onFail);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onFail);
      win.gm_authFailure = prev;
    };
  }, []);

  const ready =
    Boolean(apiKey) &&
    !/key\s*required|your_api_key/i.test(apiKey) &&
    !authFailed &&
    status !== APILoadingStatus.FAILED &&
    status !== APILoadingStatus.AUTH_FAILURE;

  return <>{children(ready)}</>;
};

export const AerialSkyReservationMap: React.FC<AerialSkyReservationMapProps> = ({
  units,
  userLat,
  userLng,
  gpsLive = false,
  onRequestGps,
  typeFilter,
  onChangeTypeFilter,
  roomFilter = 'all',
  onChangeRoomFilter,
  radiusKm,
  onChangeRadiusKm,
  dateFilter,
  onChangeDateFilter,
  shiftFilter,
  onChangeShiftFilter,
  onOpenUnitModal,
  embedded = false,
  fullScreenDefault = true,
  onExitFullScreen,
  onSwitchToView,
  onOpenRoller,
  onOpenCoverFlow,
  activePlanetLabel = null,
  planetCtaLabel = null,
  onPlanetCtaAction,
  initialAutoOrbit = true,
  focusCenter = null,
}) => {
  const [isFullScreen, setIsFullScreen] = useState(fullScreenDefault);
  const [skyTilt, setSkyTilt] = useState(true);
  const [satelliteLayer, setSatelliteLayer] = useState(true);
  const [autoOrbit, setAutoOrbit] = useState(initialAutoOrbit);
  const [showGlobe3D, setShowGlobe3D] = useState(false);
  const [flyTarget, setFlyTarget] = useState<AerialFlyTarget | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(false);
  const [zoomSignal, setZoomSignal] = useState(0);

  const effectiveCenterLat = focusCenter?.lat ?? userLat;
  const effectiveCenterLng = focusCenter?.lng ?? userLng;

  const triggerFlyTo = useCallback(
    (spot: { lat: number; lng: number; zoom: number; label?: string }) => {
      setFlyTarget((prev) => ({
        lat: spot.lat,
        lng: spot.lng,
        zoom: spot.zoom,
        label: spot.label,
        seq: (prev?.seq || 0) + 1,
      }));
      setSkyTilt(true);
    },
    []
  );

  useEffect(() => {
    if (focusCenter) {
      triggerFlyTo({
        lat: focusCenter.lat,
        lng: focusCenter.lng,
        zoom: Math.round(zoomForRadiusKm(radiusKm)) + 1,
        label: activePlanetLabel || undefined,
      });
    }
  }, [focusCenter?.lat, focusCenter?.lng, activePlanetLabel, radiusKm, triggerFlyTo]);

  useEffect(() => {
    if (isFullScreen) {
      playPokemonMapEnter();
    }
  }, [isFullScreen]);

  const filteredRows = useMemo(
    () =>
      filterAndSortReservableUnits({
        units,
        userLat,
        userLng,
        radiusKm,
        typeFilter,
        dateFilter,
        shiftFilter,
        roomFilter,
      }),
    [units, userLat, userLng, radiusKm, typeFilter, dateFilter, shiftFilter, roomFilter]
  );

  const selectedRow = useMemo(
    () => filteredRows.find((r) => r.unit.id === selectedUnitId) || null,
    [filteredRows, selectedUnitId]
  );

  const nearbyAlternatives = useMemo(() => {
    if (!selectedRow || selectedRow.unit.isAvailable) return [];
    return findNearbyAvailableAlternatives(
      selectedRow.unit,
      units,
      Math.max(radiusKm, 25),
      roomFilter
    );
  }, [selectedRow, units, radiusKm, roomFilter]);

  const availableRows = useMemo(
    () => filteredRows.filter((r) => r.effectiveAvailable),
    [filteredRows]
  );

  // Lista comparativa desglosada: si es búsqueda de hoteles / habitaciones (ej. "Doble"), muestra exactamente las habitaciones que coinciden por hotel
  interface ComparativeRoomRow {
    key: string;
    unit: ReservableUnit;
    room?: RoomItem;
    distanceKm: number;
    price: number;
    title: string;
    subtitle: string;
    badgeText: string;
    thumbUrl?: string;
  }

  const comparativeGreenItems = useMemo<ComparativeRoomRow[]>(() => {
    const isHotelOrRoomSearch = typeFilter === 'hotel' || roomFilter !== 'all';
    const items: ComparativeRoomRow[] = [];

    for (const row of availableRows) {
      if (isHotelOrRoomSearch && row.unit.type === 'hotel' && row.unit.rooms) {
        const roomsPool =
          roomFilter !== 'all'
            ? row.unit.rooms.filter(
                (r) => r.roomType === roomFilter && r.status === 'available'
              )
            : row.unit.rooms.filter((r) => r.status === 'available');

        for (const rm of roomsPool) {
          const thumb = resolveHotelRoomPhotos(rm, row.unit.zone)[0]?.url;
          items.push({
            key: `${row.unit.id}-${rm.id}`,
            unit: row.unit,
            room: rm,
            distanceKm: row.distanceKm,
            price: rm.price,
            title: rm.label,
            subtitle: `${row.unit.businessName || row.unit.name} · ${rm.bedSummary || rm.roomType || 'Hab.'}`,
            badgeText: `${row.distanceKm.toFixed(1)} km · ${(rm.amenities || []).slice(0, 2).join(' · ')}`,
            thumbUrl: thumb,
          });
        }
      } else {
        items.push({
          key: row.unit.id,
          unit: row.unit,
          distanceKm: row.distanceKm,
          price: row.effectivePriceFrom,
          title: row.unit.name,
          subtitle: `${unitTypeBadgeLabel(row.unit.type)} · ${row.remainingUnitsLabel}`,
          badgeText: `${row.distanceKm.toFixed(1)} km · ${row.unit.zone || 'Cusco'}`,
        });
      }
    }

    if (isHotelOrRoomSearch) {
      items.sort((a, b) => a.price - b.price || a.distanceKm - b.distanceKm);
    }
    return items;
  }, [availableRows, typeFilter, roomFilter]);

  const handlePinSelect = (unit: ReservableUnit) => {
    playArcadeMenuConfirm();
    setSelectedUnitId(unit.id);
    if (unit.isAvailable) {
      onOpenUnitModal(unit, null);
    }
  };

  const handleExitFullScreen = () => {
    playArcadeMenuWhoosh();
    setIsFullScreen(false);
    onExitFullScreen?.();
  };

  const renderMapViewport = (fullMode: boolean) => (
    <div
      className={
        fullMode
          ? 'fixed inset-0 z-[1050] w-screen h-[100dvh] bg-[#0E150F] overflow-hidden poke-map-iris'
          : 'relative h-[430px] sm:h-[520px] rounded-2xl overflow-hidden border border-[#C8AE5E]/40 dark:border-[#C8AE5E]/35 shadow-xl bg-[#0E150F]'
      }
    >
      {/* Mapa Base Google / Leaflet + Buscador Earth Places */}
      {showGlobe3D ? (
        <div className="w-full h-full relative">
          <EarthFlyGlobe3D
            mode="INTERACTIVE"
            onDiveToCusco={() => {
              playPokemonMapEnter();
              setShowGlobe3D(false);
              setAutoOrbit(true);
              triggerFlyTo({ lat: effectiveCenterLat, lng: effectiveCenterLng, zoom: 16 });
            }}
          />
        </div>
      ) : MAPS_API_KEY ? (
        <APIProvider apiKey={MAPS_API_KEY}>
          <GoogleApiWrapper apiKey={MAPS_API_KEY}>
            {(googleReady) => (
              <>
                {googleReady ? (
                  <GoogleAerialScene
                    units={filteredRows}
                    userLat={effectiveCenterLat}
                    userLng={effectiveCenterLng}
                    radiusKm={radiusKm}
                    selectedId={selectedUnitId}
                    roomFilter={roomFilter}
                    skyTilt={skyTilt}
                    satelliteLayer={satelliteLayer}
                    autoOrbit={autoOrbit}
                    flyTarget={flyTarget}
                    onUserBreakOrbit={() => setAutoOrbit(false)}
                    onSelectUnit={handlePinSelect}
                  />
                ) : (
                  <LeafletAerialScene
                    units={filteredRows}
                    userLat={effectiveCenterLat}
                    userLng={effectiveCenterLng}
                    radiusKm={radiusKm}
                    selectedId={selectedUnitId}
                    roomFilter={roomFilter}
                    skyTilt={skyTilt}
                    satelliteLayer={satelliteLayer}
                    zoomDeltaSignal={zoomSignal}
                    onSelectUnit={handlePinSelect}
                  />
                )}
                {fullMode && (
                  <div className="pointer-events-none fixed top-[62px] left-2.5 right-[132px] sm:left-4 sm:right-auto sm:w-[400px] z-[435]">
                    <GoogleAerialPlacesSearchBar
                      googleReady={googleReady}
                      biasCenter={{ lat: effectiveCenterLat, lng: effectiveCenterLng }}
                      units={filteredRows}
                      onFlyToSpot={(spot) => {
                        setAutoOrbit(true);
                        triggerFlyTo(spot);
                      }}
                      onSelectUnit={handlePinSelect}
                    />
                  </div>
                )}
              </>
            )}
          </GoogleApiWrapper>
        </APIProvider>
      ) : (
        <LeafletAerialScene
          units={filteredRows}
          userLat={effectiveCenterLat}
          userLng={effectiveCenterLng}
          radiusKm={radiusKm}
          selectedId={selectedUnitId}
          roomFilter={roomFilter}
          skyTilt={skyTilt}
          satelliteLayer={satelliteLayer}
          zoomDeltaSignal={zoomSignal}
          onSelectUnit={handlePinSelect}
        />
      )}

      {/* Onda Radar Pokémon de Apertura */}
      {fullMode && (
        <span
          aria-hidden="true"
          className="pointer-events-none fixed left-1/2 top-1/2 w-[55vmax] h-[55vmax] rounded-full border-2 border-[#4ADE80]/65 bg-emerald-400/10 poke-radar-wave z-[410]"
        />
      )}

      {/* ================================================================== */}
      {/* HUD SUPERIOR TÁCTICO NO SUPERPUESTO (Street Fighter Arcade Bar)    */}
      {/* ================================================================== */}
      <div className="pointer-events-none fixed sm:absolute top-0 inset-x-0 z-[430] p-2.5 sm:p-4 flex items-start justify-between gap-2">
        {/* Columna Izquierda: Volver / Estado Radar / Chips rápidos */}
        <div className="pointer-events-auto flex flex-col items-start gap-1.5 max-w-[calc(100%-122px)] sm:max-w-[70%] sf-fly-left">
          <div className="flex flex-wrap items-center gap-1.5">
            {fullMode ? (
              <button
                type="button"
                onClick={handleExitFullScreen}
                className="min-h-[40px] px-3 rounded-xl bg-[#041E42]/95 hover:bg-[#0A2B5C] border-2 border-[#F6C700]/80 text-[#F6C700] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[0_4px_0_rgba(2,16,38,0.85),0_10px_20px_rgba(4,30,66,0.45)] sf-arcade-btn"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Volver</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playPokemonMapEnter();
                  setIsFullScreen(true);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-[#041E42]/95 border-2 border-[#F6C700]/80 text-[#F6C700] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[0_4px_0_rgba(2,16,38,0.85),0_10px_20px_rgba(4,30,66,0.45)] sf-arcade-btn"
              >
                <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                <span>Pantalla Completa</span>
              </button>
            )}

            <div className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0E150F]/94 border-2 border-[#4ADE80]/65 text-[#FAF7F0] text-[11px] font-bold flex items-center gap-1.5 shadow-[0_4px_0_rgba(8,14,10,0.85),0_10px_20px_rgba(0,0,0,0.4)]">
              <Radar className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
              <span className="truncate">
                {activePlanetLabel
                  ? `${activePlanetLabel} · ${radiusKm} km`
                  : roomFilter !== 'all'
                  ? `${roomFilter} · ${radiusKm} km`
                  : `Radio ${radiusKm} km`}
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-[#16A34A] text-white font-mono-tabular text-[10px] font-black shrink-0">
                {availableRows.length} disp.
              </span>
            </div>

            {fullMode && planetCtaLabel && onPlanetCtaAction && (
              <button
                type="button"
                onClick={() => {
                  playArcadeMenuConfirm();
                  setIsFullScreen(false);
                  onPlanetCtaAction();
                }}
                className="min-h-[40px] px-3 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border-2 border-[#041E42] text-[#041E42] text-[11px] font-black inline-flex items-center gap-1.5 shadow-lg sf-arcade-btn"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{planetCtaLabel}</span>
              </button>
            )}
          </div>

          {/* Cambiadores rápidos Street Fighter (Flipcard / Bento) en desktop/tablet */}
          {fullMode && (onSwitchToView || onOpenRoller || onOpenCoverFlow) && (
            <div className="hidden md:flex flex-wrap items-center gap-1.5">
              {onSwitchToView && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      playArcadeMenuWhoosh();
                      setIsFullScreen(false);
                      onSwitchToView('FLIPCARD');
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#041E42]/94 hover:bg-[#0A2B5C] border border-[#C8AE5E]/40 text-white text-[11px] font-bold shadow-md sf-arcade-btn"
                  >
                    Dynamic Flipcard
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playArcadeMenuWhoosh();
                      setIsFullScreen(false);
                      onSwitchToView('BENTO_MAP');
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#041E42]/94 hover:bg-[#0A2B5C] border border-[#C8AE5E]/40 text-white text-[11px] font-bold shadow-md sf-arcade-btn"
                  >
                    Bento + Mapa
                  </button>
                </>
              )}
              {onOpenRoller && (
                <button
                  type="button"
                  onClick={() => {
                    playArcadeMenuWhoosh();
                    setIsFullScreen(false);
                    onOpenRoller();
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-[#041E42]/94 hover:bg-[#0A2B5C] border border-[#C8AE5E]/40 text-white text-[11px] font-bold shadow-md sf-arcade-btn"
                >
                  Rollo
                </button>
              )}
              {onOpenCoverFlow && (
                <button
                  type="button"
                  onClick={() => {
                    playArcadeMenuWhoosh();
                    setIsFullScreen(false);
                    onOpenCoverFlow();
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-[#041E42]/94 hover:bg-[#0A2B5C] border border-[#C8AE5E]/40 text-white text-[11px] font-bold shadow-md sf-arcade-btn"
                >
                  Cover Flow 3D
                </button>
              )}
            </div>
          )}
        </div>

        {/* Columna Derecha: Rail de Herramientas (Cero superposición en móvil) */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5 shrink-0 sf-fly-right">
          <button
            type="button"
            onClick={() => {
              playArcadeMenuConfirm();
              setFiltersOpen((v) => !v);
            }}
            className="min-h-[40px] px-3 rounded-xl bg-[#F6C700] hover:bg-[#E4B800] border border-[#041E42]/30 text-[#041E42] text-[11px] font-black flex items-center gap-1.5 shadow-lg sf-arcade-btn"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Filtros · {radiusKm} km</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playArcadeMenuConfirm();
              setSkyTilt((v) => !v);
            }}
            className={`min-h-[36px] px-2.5 rounded-xl border-2 text-[11px] font-extrabold flex items-center gap-1.5 shadow-md sf-arcade-btn ${
              skyTilt
                ? 'bg-[#041E42]/95 border-[#F6C700]/75 text-[#F6C700]'
                : 'bg-white/96 border-[#C8AE5E]/60 text-[#041E42]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{skyTilt ? 'Sky 45°' : '2D'}</span>
          </button>

          {MAPS_API_KEY && !showGlobe3D && (
            <button
              type="button"
              onClick={() => {
                playArcadeMenuConfirm();
                setAutoOrbit((v) => !v);
              }}
              className={`min-h-[36px] px-2.5 rounded-xl border-2 text-[11px] font-extrabold flex items-center gap-1.5 shadow-md sf-arcade-btn ${
                autoOrbit
                  ? 'bg-[#16A34A] border-white text-white'
                  : 'bg-[#041E42]/95 border-[#C8AE5E]/55 text-[#FAF7F0]'
              }`}
            >
              <RotateCw className={`w-3.5 h-3.5 shrink-0 ${autoOrbit ? 'animate-spin' : ''}`} />
              <span>{autoOrbit ? 'Girando 360°' : 'Girar 360°'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              playArcadeMenuConfirm();
              setShowGlobe3D((v) => !v);
            }}
            className={`min-h-[36px] px-2.5 rounded-xl border-2 text-[11px] font-extrabold flex items-center gap-1.5 shadow-md sf-arcade-btn ${
              showGlobe3D
                ? 'bg-[#F6C700] border-[#041E42] text-[#041E42]'
                : 'bg-[#041E42]/95 border-[#38BDF8]/65 text-[#38BDF8]'
            }`}
          >
            <Globe2 className="w-3.5 h-3.5 shrink-0" />
            <span>{showGlobe3D ? 'Ver Satélite' : 'Globo 3D'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playArcadeMenuConfirm();
              setSatelliteLayer((v) => !v);
            }}
            className="min-h-[36px] px-2.5 rounded-xl bg-white/96 dark:bg-[#141E16]/96 border-2 border-[#C8AE5E]/55 dark:border-[#C8AE5E]/40 text-[#041E42] dark:text-[#F5F2E9] text-[11px] font-bold flex items-center gap-1.5 shadow-md sf-arcade-btn"
          >
            <Layers className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#C8AE5E] shrink-0" />
            <span>{satelliteLayer ? 'Satélite' : 'Mapa'}</span>
          </button>

          {onRequestGps && (
            <button
              type="button"
              onClick={() => {
                playArcadeMenuConfirm();
                onRequestGps();
              }}
              className={`min-h-[36px] px-2.5 rounded-xl border-2 text-[11px] font-bold flex items-center gap-1.5 shadow-md sf-arcade-btn ${
                gpsLive
                  ? 'bg-[#1D56F0] border-[#93C5FD] text-white'
                  : 'bg-white/96 dark:bg-[#141E16]/96 border-[#C8AE5E]/55 dark:border-[#C8AE5E]/40 text-[#041E42] dark:text-[#F5F2E9]'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
              <span>{gpsLive ? 'GPS Vivo' : 'Mi GPS'}</span>
            </button>
          )}

          {!MAPS_API_KEY && (
            <div className="flex items-center gap-1 bg-white/95 dark:bg-[#141E16]/95 rounded-xl border border-[#E2D9C6] dark:border-[#C8AE5E]/30 p-0.5 shadow-md">
              <button
                type="button"
                aria-label="Acercar mapa"
                onClick={() => setZoomSignal((z) => z + 1)}
                className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-sm text-[#041E42] dark:text-[#F5F2E9] hover:bg-black/5"
              >
                +
              </button>
              <button
                type="button"
                aria-label="Alejar mapa"
                onClick={() => setZoomSignal((z) => z - 1)}
                className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-sm text-[#041E42] dark:text-[#F5F2E9] hover:bg-black/5"
              >
                −
              </button>
            </div>
          )}

          {fullMode && (
            <button
              type="button"
              aria-label="Minimizar mapa"
              onClick={handleExitFullScreen}
              className="min-h-[34px] px-2.5 rounded-xl bg-[#041E42]/92 hover:bg-[#041E42] border border-[#C8AE5E]/40 text-white text-[10px] font-bold flex items-center gap-1"
            >
              <Minimize2 className="w-3 h-3" />
              <span>Vista Normal</span>
            </button>
          )}
        </div>
      </div>

      {/* ================================================================== */}
      {/* CAJÓN DE FILTROS FLY-IN ESTILO STREET FIGHTER                      */}
      {/* ================================================================== */}
      <AnimatePresence>
        {filtersOpen && (
          <motion.div
            initial={{ opacity: 0, x: -48, skewX: -4 }}
            animate={{ opacity: 1, x: 0, skewX: 0 }}
            exit={{ opacity: 0, x: -48, skewX: -4 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            className="fixed sm:absolute top-16 left-2.5 right-2.5 sm:right-auto sm:w-[360px] z-[460] max-h-[65dvh] overflow-y-auto rounded-2xl bg-[#0E150F]/96 border-2 border-[#F6C700]/75 text-[#FAF7F0] p-4 shadow-[0_6px_0_rgba(8,14,10,0.88),0_22px_40px_rgba(0,0,0,0.55)] space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/12 pb-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#F6C700] flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" /> Radar Táctico · Filtros
              </span>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Radio en km */}
            <div className="space-y-1.5">
              <span className="text-[10px] uppercase tracking-wider font-bold text-[#C8AE5E]">
                Radio de búsqueda ({radiusKm} km)
              </span>
              <div className="grid grid-cols-5 gap-1.5">
                {AERIAL_RADIUS_OPTIONS_KM.map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => {
                      playArcadeMenuConfirm();
                      onChangeRadiusKm(km);
                    }}
                    className={`min-h-[38px] rounded-xl font-mono-tabular text-xs font-extrabold border ${
                      radiusKm === km
                        ? 'bg-[#F6C700] border-[#F6C700] text-[#041E42]'
                        : 'bg-white/8 border-white/15 text-white hover:border-[#F6C700]/60'
                    }`}
                  >
                    {km}km
                  </button>
                ))}
              </div>
            </div>

            {/* Tipo de Recurso */}
            <div className="space-y-1.5">
              <span className="text-[10px] uppercase tracking-wider font-bold text-[#C8AE5E]">
                Categoría
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(AERIAL_TYPE_FILTER_LABELS) as AerialTypeFilter[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      playArcadeMenuConfirm();
                      onChangeTypeFilter(key);
                    }}
                    className={`min-h-[36px] px-3 rounded-xl border text-xs font-bold ${
                      typeFilter === key
                        ? 'bg-[#16A34A] border-[#4ADE80] text-white'
                        : 'bg-white/8 border-white/15 text-white/90'
                    }`}
                  >
                    {AERIAL_TYPE_FILTER_LABELS[key]}
                  </button>
                ))}
              </div>
            </div>

            {/* Tipo de Habitación cuando hay hoteles */}
            {(typeFilter === 'hotel' || typeFilter === 'all') && onChangeRoomFilter && (
              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider font-bold text-[#C8AE5E]">
                  Tipo de Habitación (Hoteles)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(ROOM_TYPE_FILTER_LABELS) as RoomTypeFilter[]).map((rk) => (
                    <button
                      key={rk}
                      type="button"
                      onClick={() => {
                        playArcadeMenuConfirm();
                        onChangeRoomFilter(rk);
                        if (rk !== 'all') onChangeTypeFilter('hotel');
                      }}
                      className={`min-h-[36px] px-3 rounded-xl border text-xs font-bold ${
                        roomFilter === rk
                          ? 'bg-[#F6C700] border-[#F6C700] text-[#041E42]'
                          : 'bg-white/8 border-white/15 text-white/90'
                      }`}
                    >
                      {ROOM_TYPE_FILTER_LABELS[rk]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Fecha */}
            <div className="space-y-1.5">
              <span className="text-[10px] uppercase tracking-wider font-bold text-[#C8AE5E]">
                Fecha
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {AERIAL_DATE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      playArcadeMenuConfirm();
                      onChangeDateFilter(opt.key);
                    }}
                    className={`min-h-[36px] rounded-xl border text-xs font-bold ${
                      dateFilter === opt.key
                        ? 'bg-[#F6C700] border-[#F6C700] text-[#041E42]'
                        : 'bg-white/8 border-white/15 text-white/90'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Turno */}
            <div className="space-y-1.5">
              <span className="text-[10px] uppercase tracking-wider font-bold text-[#C8AE5E]">
                Turno
              </span>
              <div className="flex flex-wrap gap-1.5">
                {AERIAL_SHIFT_OPTIONS.map((sh) => (
                  <button
                    key={sh.key}
                    type="button"
                    onClick={() => {
                      playArcadeMenuConfirm();
                      onChangeShiftFilter(sh.key);
                    }}
                    className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-bold ${
                      shiftFilter === sh.key
                        ? 'bg-[#F6C700] border-[#F6C700] text-[#041E42]'
                        : 'bg-white/8 border-white/15 text-white/90'
                    }`}
                  >
                    {sh.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Cambiar modo de vista desde móvil */}
            {fullMode && (onSwitchToView || onOpenRoller || onOpenCoverFlow) && (
              <div className="pt-2 border-t border-white/12 space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider font-bold text-[#C8AE5E]">
                  Cambiar Vista
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {onSwitchToView && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          playArcadeMenuWhoosh();
                          setFiltersOpen(false);
                          setIsFullScreen(false);
                          onSwitchToView('FLIPCARD');
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-white/12 text-xs font-bold text-white"
                      >
                        Dynamic Flipcard
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playArcadeMenuWhoosh();
                          setFiltersOpen(false);
                          setIsFullScreen(false);
                          onSwitchToView('BENTO_MAP');
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-white/12 text-xs font-bold text-white"
                      >
                        Bento + Mapa
                      </button>
                    </>
                  )}
                  {onOpenRoller && (
                    <button
                      type="button"
                      onClick={() => {
                        playArcadeMenuWhoosh();
                        setFiltersOpen(false);
                        setIsFullScreen(false);
                        onOpenRoller();
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-white/12 text-xs font-bold text-white"
                    >
                      Rollo de Categorías
                    </button>
                  )}
                  {onOpenCoverFlow && (
                    <button
                      type="button"
                      onClick={() => {
                        playArcadeMenuWhoosh();
                        setFiltersOpen(false);
                        setIsFullScreen(false);
                        onOpenCoverFlow();
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-white/12 text-xs font-bold text-white"
                    >
                      Cover Flow 3D
                    </button>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================== */}
      {/* AVISO FLOTANTE PIN ROJO (SIN CUPO) + ALTERNATIVAS VERDES            */}
      {/* ================================================================== */}
      {selectedRow && !selectedRow.effectiveAvailable && (
        <div className="absolute bottom-[196px] sm:bottom-[210px] left-2.5 right-2.5 sm:left-auto sm:right-3 sm:max-w-sm z-[445] rounded-2xl bg-white/98 dark:bg-[#141E16]/98 border-2 border-[#E11D48] p-3.5 shadow-[0_6px_0_rgba(159,18,57,0.45),0_20px_36px_rgba(4,30,66,0.45)] space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[#E11D48] dark:text-[#FB7185] text-[11px] font-extrabold uppercase tracking-wider">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Sin disponibilidad</span>
              </div>
              <p className="font-display text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate mt-0.5">
                {selectedRow.unit.name}
              </p>
              <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4] mt-0.5">
                {selectedRow.unit.unavailableReason || 'Cupos completados para el filtro actual.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedUnitId(null)}
              aria-label="Cerrar aviso"
              className="min-h-[34px] min-w-[34px] rounded-lg border border-[#E2D9C6] dark:border-white/15 flex items-center justify-center text-[#4F5B69] dark:text-[#C8CFC4]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {nearbyAlternatives.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[#E2D9C6] dark:border-[#C8AE5E]/20">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#15803D] dark:text-[#4ADE80]">
                Alternativas verdes cercanas:
              </p>
              {nearbyAlternatives.slice(0, 2).map((alt) => (
                <button
                  key={alt.unit.id}
                  type="button"
                  onClick={() => {
                    playArcadeMenuConfirm();
                    setSelectedUnitId(alt.unit.id);
                    if (alt.distanceKm > radiusKm) {
                      const nextR =
                        AERIAL_RADIUS_OPTIONS_KM.find((r) => r >= alt.distanceKm) || 25;
                      onChangeRadiusKm(nextR);
                    }
                    onOpenUnitModal(alt.unit, null);
                  }}
                  className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-500/35 bg-emerald-50/85 dark:bg-emerald-950/35 flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                      {alt.unit.name}
                    </p>
                    <p className="text-[10px] text-[#4F5B69] dark:text-[#C8CFC4] font-mono-tabular">
                      {alt.distanceKm.toFixed(1)} km · {alt.remainingUnitsLabel}
                    </p>
                  </div>
                  <span className="px-2 py-1 rounded-lg bg-[#16A34A] text-white text-[11px] font-extrabold font-mono-tabular shrink-0">
                    {formatUnitPinPrice(alt.unit, roomFilter)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================== */}
      {/* DOCK INFERIOR COMPARATIVO DE PRECIOS (OPCIONES EN VERDE)           */}
      {/* ================================================================== */}
      {fullMode && (
        <motion.div
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 28, delay: 0.08 }}
          className="fixed bottom-0 inset-x-0 z-[450] rounded-t-3xl bg-white/98 dark:bg-[#0E150F]/98 border-t-2 border-[#16A34A]/80 shadow-[0_-18px_45px_-12px_rgba(4,30,66,0.55)] flex flex-col"
          style={{
            maxHeight: dockExpanded ? '56dvh' : '192px',
          }}
        >
          {/* Barra Superior del Dock (Tocar para expandir / contraer) */}
          <button
            type="button"
            onClick={() => {
              playArcadeMenuWhoosh();
              setDockExpanded((v) => !v);
            }}
            className="w-full px-4 pt-2.5 pb-2 flex items-center justify-between gap-2 text-left border-b border-[#E2D9C6] dark:border-[#C8AE5E]/20 shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A] ring-2 ring-[#4ADE80]/45 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-[#041E42] dark:text-[#F5F2E9] truncate">
                  {roomFilter !== 'all'
                    ? `Habitaciones ${roomFilter} disponibles (${comparativeGreenItems.length}) · ${radiusKm} km`
                    : typeFilter === 'hotel'
                    ? `Hoteles & Habitaciones disponibles (${comparativeGreenItems.length}) · ${radiusKm} km`
                    : `Comparativa de precios disponibles (${comparativeGreenItems.length}) · ${radiusKm} km`}
                </p>
                <p className="text-[10px] text-[#4F5B69] dark:text-[#C8CFC4] truncate">
                  {typeFilter === 'hotel' || roomFilter !== 'all'
                    ? 'Estilo Booking · Toca una habitación para ver galería de fotos y servicios'
                    : 'Pines verdes ordenados por cercanía · Toca para abrir croquis y reservar'}
                </p>
              </div>
            </div>
            <span className="min-h-[32px] px-2.5 rounded-lg bg-[#FAF7F0] dark:bg-[#1B271D] border border-[#D5CBB8] dark:border-white/15 text-[11px] font-bold text-[#041E42] dark:text-[#F6C700] inline-flex items-center gap-1 shrink-0">
              {dockExpanded ? (
                <>
                  <span>Ocultar</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  <span>Ver lista</span>
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              )}
            </span>
          </button>

          {/* Chips rápidos de habitación cuando es búsqueda de hotel */}
          {(typeFilter === 'hotel' || roomFilter !== 'all') && onChangeRoomFilter && (
            <div className="px-3.5 py-1.5 flex items-center gap-1.5 overflow-x-auto border-b border-[#EFE9DA] dark:border-white/10 shrink-0">
              {(Object.keys(ROOM_TYPE_FILTER_LABELS) as RoomTypeFilter[]).map((rk) => (
                <button
                  key={`dock-rm-${rk}`}
                  type="button"
                  onClick={() => {
                    playArcadeMenuConfirm();
                    onChangeRoomFilter(rk);
                  }}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap shrink-0 border ${
                    roomFilter === rk
                      ? 'bg-[#003580] border-[#003580] text-white dark:bg-[#F6C700] dark:border-[#F6C700] dark:text-[#041E42]'
                      : 'bg-[#FAF7F0] dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15 text-[#041E42] dark:text-[#F5F2E9]'
                  }`}
                >
                  {ROOM_TYPE_FILTER_LABELS[rk]}
                </button>
              ))}
            </div>
          )}

          {/* Lista Horizontal / Vertical Comparativa de Precios Verdes */}
          <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2">
            {comparativeGreenItems.length === 0 ? (
              <div className="py-3 text-center space-y-2">
                <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9]">
                  No hay opciones disponibles en {radiusKm} km para este filtro.
                </p>
                {radiusKm < 25 && (
                  <button
                    type="button"
                    onClick={() => {
                      playArcadeMenuConfirm();
                      onChangeRadiusKm(25);
                    }}
                    className="min-h-[36px] px-4 rounded-xl bg-[#F6C700] text-[#041E42] text-xs font-extrabold"
                  >
                    Ampliar radar a 25 km
                  </button>
                )}
              </div>
            ) : (
              <div
                className={
                  dockExpanded
                    ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2'
                    : 'flex items-stretch gap-2.5 overflow-x-auto pb-1'
                }
              >
                {comparativeGreenItems.map((item, idx) => (
                  <motion.div
                    key={`${item.key}-${idx}`}
                    initial={{ opacity: 0, x: 42, rotateY: 36, scale: 0.86 }}
                    animate={{ opacity: 1, x: 0, rotateY: 0, scale: 1 }}
                    whileHover={{ scale: 1.03, rotateY: -6, y: -2 }}
                    whileTap={{ scale: 0.96, rotateY: 12 }}
                    transition={{
                      type: 'spring',
                      stiffness: 290,
                      damping: 22,
                      delay: Math.min(idx * 0.045, 0.36),
                    }}
                    onClick={() => {
                      playArcadeMenuConfirm();
                      setSelectedUnitId(item.unit.id);
                      onOpenUnitModal(item.unit, item.room?.id || null);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedUnitId(item.unit.id);
                        onOpenUnitModal(item.unit, item.room?.id || null);
                      }
                    }}
                    className={`${
                      dockExpanded ? 'w-full' : 'min-w-[272px] sm:min-w-[300px] max-w-[320px] shrink-0'
                    } rounded-2xl border border-emerald-400/60 dark:border-emerald-500/40 bg-[#F7FDF9] dark:bg-[#142018] hover:border-[#16A34A] p-2.5 flex items-center gap-2.5 cursor-pointer transition-all shadow-xs sf-arcade-btn`}
                  >
                    {item.thumbUrl ? (
                      <img
                        src={item.thumbUrl}
                        alt={item.title}
                        className="w-14 h-14 rounded-xl object-cover shrink-0 border border-[#D5CBB8]"
                      />
                    ) : (
                      <span className="w-11 h-11 rounded-xl bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                        {item.room ? (
                          <BedDouble className="w-5 h-5" />
                        ) : (
                          <UnitTypeIcon type={item.unit.type} className="w-5 h-5" />
                        )}
                      </span>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold text-[#041E42] dark:text-[#F5F2E9] truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80] truncate">
                        {item.subtitle}
                      </p>
                      <p className="text-[10px] text-[#4F5B69] dark:text-[#B9C4BA] truncate font-mono-tabular">
                        {item.badgeText}
                      </p>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <span className="font-mono-tabular text-xs sm:text-sm font-black text-[#041E42] dark:text-[#F6C700]">
                        {item.price > 0 ? `S/ ${item.price.toFixed(0)}` : 'Ver'}
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-[#16A34A] text-white text-[10px] font-extrabold whitespace-nowrap">
                        {item.room ? 'Ver catálogo' : 'Reservar'}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </div>
  );

  // Cuando está en Pantalla Completa Edge-to-Edge, renderizamos con Portal directo en body para ocultar el menú superior y barra La Chuspa
  if (isFullScreen && typeof document !== 'undefined') {
    return createPortal(renderMapViewport(true), document.body);
  }

  return (
    <section className="space-y-5">
      <div className="rounded-3xl chuspa-paper-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          {!embedded ? (
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] font-bold text-[#8C7330] dark:text-[#C8AE5E]">
                Radar Aéreo Interactivo · Tiempo Real Cusco
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#041E42] dark:text-[#F5F2E9] mt-0.5">
                Mapa Aéreo Sky View &amp; Reserva Visual
              </h2>
              <p className="text-xs sm:text-sm text-[#4F5B69] dark:text-[#C8CFC4]">
                Toca cualquier pin verde pulsante o abre el mapa en pantalla completa.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
              <Radar className="w-4 h-4 text-[#16A34A] shrink-0" />
              <span>
                Toca Pantalla Completa o cualquier pin verde pulsante para ver y reservar al instante
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(AERIAL_TYPE_FILTER_LABELS) as AerialTypeFilter[]).map((key) => {
              const active = typeFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChangeTypeFilter(key)}
                  className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-extrabold transition-all whitespace-nowrap sf-arcade-btn ${
                    active
                      ? 'bg-[#041E42] border-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:border-[#C8AE5E] dark:text-white shadow-sm'
                      : 'bg-[#FAF7F0] dark:bg-[#1B271D] border-[#E2D9C6] dark:border-white/15 text-[#041E42] dark:text-[#F5F2E9] hover:border-[#C8AE5E]'
                  }`}
                >
                  {AERIAL_TYPE_FILTER_LABELS[key]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <aside className="hidden lg:block lg:col-span-3 rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#141E16] p-4 space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5">
                  <Radar className="w-3.5 h-3.5" />
                  Radio de búsqueda
                </span>
                <span className="font-mono-tabular text-xs font-black text-[#041E42] dark:text-[#F6C700]">
                  {radiusKm} km
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {AERIAL_RADIUS_OPTIONS_KM.map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => onChangeRadiusKm(km)}
                    className={`min-h-[40px] rounded-xl border font-mono-tabular text-xs font-extrabold ${
                      radiusKm === km
                        ? 'bg-[#F6C700] border-[#D9B000] text-[#041E42]'
                        : 'bg-white dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15 text-[#4F5B69] dark:text-[#D5D1C5]'
                    }`}
                  >
                    {km} km
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Fecha
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {AERIAL_DATE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onChangeDateFilter(opt.key)}
                    className={`min-h-[40px] px-2 rounded-xl border text-xs font-bold ${
                      dateFilter === opt.key
                        ? 'bg-[#041E42] border-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:border-[#C8AE5E] dark:text-white'
                        : 'bg-white dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15 text-[#4F5B69] dark:text-[#D5D1C5]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Turno
              </span>
              <div className="space-y-1.5">
                {AERIAL_SHIFT_OPTIONS.map((sh) => (
                  <button
                    key={sh.key}
                    type="button"
                    onClick={() => onChangeShiftFilter(sh.key)}
                    className={`w-full min-h-[38px] px-3 rounded-xl border text-left text-xs font-bold flex items-center justify-between ${
                      shiftFilter === sh.key
                        ? 'bg-[#041E42] border-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:border-[#C8AE5E] dark:text-white'
                        : 'bg-white dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15 text-[#4F5B69] dark:text-[#D5D1C5]'
                    }`}
                  >
                    <span>{sh.label}</span>
                    {shiftFilter === sh.key && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          <div className="lg:col-span-9">{renderMapViewport(false)}</div>
        </div>

        {/* Lista comparativa inferior en modo normal */}
        <div className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg sm:text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
              Opciones disponibles en {radiusKm} km ({comparativeGreenItems.length})
            </h3>
            {radiusKm < 25 && (
              <button
                type="button"
                onClick={() => onChangeRadiusKm(25)}
                className="min-h-[38px] px-3 rounded-xl border border-[#C8AE5E]/50 text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]"
              >
                Ampliar a 25 km
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {comparativeGreenItems.map((item) => (
              <div
                key={`inline-${item.key}`}
                onClick={() => {
                  setSelectedUnitId(item.unit.id);
                  onOpenUnitModal(item.unit, item.room?.id || null);
                }}
                className="rounded-2xl border border-emerald-400/50 bg-[#F7FDF9] dark:bg-[#142018] p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:border-[#16A34A] sf-arcade-btn"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {item.thumbUrl ? (
                    <img
                      src={item.thumbUrl}
                      alt={item.title}
                      className="w-14 h-14 rounded-xl object-cover shrink-0 border border-[#D5CBB8]"
                    />
                  ) : (
                    <span className="w-10 h-10 rounded-xl bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                      <UnitTypeIcon type={item.unit.type} className="w-5 h-5" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-[#15803D] dark:text-[#4ADE80] truncate">
                      {item.subtitle}
                    </p>
                    <p className="text-[11px] text-[#4F5B69] dark:text-[#B9C4BA] font-mono-tabular truncate">
                      {item.badgeText}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <p className="font-mono-tabular text-sm font-black text-[#041E42] dark:text-[#F6C700]">
                    {item.price > 0 ? `S/ ${item.price.toFixed(0)}` : formatUnitTablePrice(item.unit)}
                  </p>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#16A34A] text-white text-[11px] font-extrabold">
                    <Navigation className="w-3 h-3" />
                    {item.room ? 'Ver catálogo' : 'Reservar'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
