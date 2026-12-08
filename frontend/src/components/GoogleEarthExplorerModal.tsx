import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AdvancedMarker,
  APIProvider,
  APILoadingStatus,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  ArrowLeft,
  Crosshair,
  Globe2,
  Layers,
  MapPin,
  Navigation,
  RotateCw,
  Route as RouteIcon,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type { BookingPillarTab } from '../lib/bookingTourismCatalog.ts';
import {
  playArcadeMenuConfirm,
  playArcadeMenuWhoosh,
  playPokemonMapEnter,
} from '../lib/notificationSounds.ts';
import {
  formatSoles,
  type DirectorioNegocio,
  type ReservableUnit,
} from '../types.ts';
import type { Cusco3DLandmarkAction } from './cusco3d/cusco3dModels.ts';
import { EarthFlyGlobe3D } from './cusco3d/EarthFlyGlobe3D.tsx';

const MAPS_API_KEY = String(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_GOOGLE_MAPS_API_KEY || ''
).trim();

const CUSCO_CENTER = { lat: -13.5167, lng: -71.9788 };

function calcDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

interface PlanetMeta {
  title: string;
  subtitle: string;
  searchPlaceholder: string;
  ctaLabel: string;
  accentBg: string;
  accentText: string;
  defaultQuery: string;
  includedPrimaryTypes?: string[];
  matchRubros: string[];
  matchUnitTypes: string[];
}

const PLANET_META: Record<Cusco3DLandmarkAction, PlanetMeta> = {
  ALOJAMIENTO: {
    title: 'Planeta Alojamiento · Google Earth',
    subtitle: 'Vuela y gira 360° sobre hoteles, boutiques y hospedajes en Cusco',
    searchPlaceholder: 'Buscar hotel, plaza o hospedaje (ej. Belmond, Plaza de Armas)...',
    ctaLabel: 'Catálogo Booking Hoteles',
    accentBg: 'bg-[#F6C700]',
    accentText: 'text-[#041E42]',
    defaultQuery: 'Hoteles en Cusco',
    includedPrimaryTypes: ['hotel', 'lodging', 'resort_hotel'],
    matchRubros: ['HOTEL'],
    matchUnitTypes: ['hotel'],
  },
  VUELOS: {
    title: 'Planeta Vuelos · Google Earth',
    subtitle: 'Sobrevuela el Aeropuerto Velasco Astete (CUZ) y aerolíneas',
    searchPlaceholder: 'Buscar aeropuerto, terminal aéreo o agencia de vuelos...',
    ctaLabel: 'Comparador Vuelos LIM ↔ CUZ',
    accentBg: 'bg-[#1D56F0]',
    accentText: 'text-white',
    defaultQuery: 'Aeropuerto Cusco',
    includedPrimaryTypes: ['airport', 'travel_agency'],
    matchRubros: ['TRANSPORTE', 'TURISMO'],
    matchUnitTypes: ['van', 'sprinter'],
  },
  COCHES: {
    title: 'Planeta Alquiler 4x4 · Google Earth',
    subtitle: 'Localiza rentadoras 4x4, SUV y cocheras verificadas girando en 3D',
    searchPlaceholder: 'Buscar alquiler de autos 4x4, SUV o taller en Cusco...',
    ctaLabel: 'Catálogo 4x4 & SUV Booking',
    accentBg: 'bg-[#0284C7]',
    accentText: 'text-white',
    defaultQuery: 'Alquiler de autos Cusco',
    includedPrimaryTypes: ['car_rental', 'car_repair'],
    matchRubros: ['TRANSPORTE'],
    matchUnitTypes: ['van', 'sprinter', 'service'],
  },
  ATRACCIONES: {
    title: 'Planeta Atracciones & Machu Picchu',
    subtitle: 'Vuela sobre Machu Picchu, Sacsayhuamán, Valle Sagrado y tours',
    searchPlaceholder: 'Buscar Machu Picchu, Ollantaytambo, Montaña 7 Colores...',
    ctaLabel: 'Paquetes & Tours Machu Picchu',
    accentBg: 'bg-[#16A34A]',
    accentText: 'text-white',
    defaultQuery: 'Machu Picchu Cusco',
    includedPrimaryTypes: ['tourist_attraction', 'travel_agency', 'museum', 'park'],
    matchRubros: ['TURISMO'],
    matchUnitTypes: ['bus', 'sprinter', 'service'],
  },
  TRASLADOS: {
    title: 'Planeta Traslados VIP · Google Earth',
    subtitle: 'Rutas aéreas Sprinter y Van entre aeropuerto, hoteles y Ollantaytambo',
    searchPlaceholder: 'Buscar estación Wanchaq, Poroy, Ollantaytambo o terminal...',
    ctaLabel: 'Reservar Traslado VIP',
    accentBg: 'bg-[#0D9488]',
    accentText: 'text-white',
    defaultQuery: 'Estación Ollantaytambo',
    includedPrimaryTypes: ['transit_station', 'train_station', 'bus_station'],
    matchRubros: ['TRANSPORTE', 'TURISMO'],
    matchUnitTypes: ['sprinter', 'van', 'bus'],
  },
  TAXI: {
    title: 'Planeta Pedir Taxi · Google Earth GPS',
    subtitle: 'Ubica tu punto exacto en 3D y solicita taxi InDrive al instante',
    searchPlaceholder: '¿A dónde vas? Ej: Plaza de Armas, Real Plaza, Aeropuerto...',
    ctaLabel: 'Abrir Taxi InDrive Sky Map',
    accentBg: 'bg-[#F6C700]',
    accentText: 'text-[#041E42]',
    defaultQuery: 'Plaza de Armas Cusco',
    matchRubros: ['TRANSPORTE'],
    matchUnitTypes: ['van', 'service'],
  },
  COMERCIOS: {
    title: 'Planeta Comercios & Negocios · Google Earth',
    subtitle: 'Gira y vuela hasta restaurantes, boticas, oficios y casas de cambio',
    searchPlaceholder: 'Buscar restaurante, botica, ferretería o casa de cambio...',
    ctaLabel: 'Ver Comercios (Dynamic Flipcard)',
    accentBg: 'bg-[#E11D48]',
    accentText: 'text-white',
    defaultQuery: 'Restaurantes Cusco',
    matchRubros: ['RESTAURANTE', 'FARMACIA', 'CASA_CAMBIO', 'HOTEL', 'TURISMO'],
    matchUnitTypes: ['hotel', 'service'],
  },
  MAPA_SKY: {
    title: 'Google Earth Cusco · Explorador 3D',
    subtitle: 'Busca cualquier negocio o lugar, vuela y gira 360° sobre él',
    searchPlaceholder: 'Buscar cualquier lugar, hotel, negocio o destino en Cusco...',
    ctaLabel: 'Mapa Sky Reservas 3D',
    accentBg: 'bg-[#16A34A]',
    accentText: 'text-white',
    defaultQuery: 'Centro Histórico Cusco',
    matchRubros: ['HOTEL', 'TURISMO', 'TRANSPORTE', 'RESTAURANTE', 'FARMACIA', 'CASA_CAMBIO'],
    matchUnitTypes: ['hotel', 'sprinter', 'van', 'bus', 'service'],
  },
  CHASQUI: {
    title: 'Google Earth Cusco · Explorador 3D',
    subtitle: 'Busca cualquier negocio o lugar, vuela y gira 360° sobre él',
    searchPlaceholder: 'Buscar cualquier lugar, hotel o negocio en Cusco...',
    ctaLabel: 'Abrir Mapa Sky Reservas',
    accentBg: 'bg-[#F6C700]',
    accentText: 'text-[#041E42]',
    defaultQuery: 'Plaza de Armas Cusco',
    matchRubros: ['HOTEL', 'TURISMO', 'TRANSPORTE', 'RESTAURANTE', 'FARMACIA', 'CASA_CAMBIO'],
    matchUnitTypes: ['hotel', 'sprinter', 'van', 'bus', 'service'],
  },
};

export interface ExplorerSpot {
  id: string;
  source: 'CHUSPA_UNIT' | 'CHUSPA_BIZ' | 'GOOGLE_PLACE';
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  priceLabel?: string;
  rating?: number;
  address?: string;
  unit?: ReservableUnit;
  negocioId?: number;
}

interface FlyTarget {
  lat: number;
  lng: number;
  zoom: number;
  seq: number;
}

interface EarthPlaceLike {
  id?: string;
  displayName?: string | null;
  formattedAddress?: string | null;
  rating?: number | null;
  location?: { lat: () => number; lng: () => number } | { lat: number; lng: number } | null;
  fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
}

interface EarthAutocompleteSuggestionItem {
  placePrediction?: {
    placeId?: string;
    text: { text: string };
    toPlace: () => EarthPlaceLike;
  } | null;
}

interface EarthPolylineLike {
  setOptions: (opts: Record<string, unknown>) => void;
  setMap: (m: unknown) => void;
}

function serializeLocationBiasKey(lat: number, lng: number): string {
  return `${lat.toFixed(3)},${lng.toFixed(3)}`;
}

function useEarthAutocompleteSuggestions(
  inputString: string,
  biasCenter: { lat: number; lng: number }
) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<unknown>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const [suggestions, setSuggestions] = useState<EarthAutocompleteSuggestionItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const trimmed = inputString.trim();
  const biasKey = serializeLocationBiasKey(biasCenter.lat, biasCenter.lng);

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setErrorMsg(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${biasKey}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const libTyped = placesLib as unknown as {
        AutocompleteSessionToken: new () => unknown;
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: (
            req: Record<string, unknown>
          ) => Promise<{ suggestions?: EarthAutocompleteSuggestionItem[] }>;
        };
      };

      const { AutocompleteSessionToken, AutocompleteSuggestion } = libTyped;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setErrorMsg(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        locationBias: {
          center: biasCenter,
          radius: 50000,
        },
        language: 'es',
        region: 'PE',
      })
        .then((res: { suggestions?: EarthAutocompleteSuggestionItem[] }) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(Array.isArray(res?.suggestions) ? res.suggestions : []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          const msg = err instanceof Error ? err.message : String(err);
          if (
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('OVER_QUERY_LIMIT') ||
            msg.includes('429')
          ) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setErrorMsg('No se pudieron cargar sugerencias de Places.');
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, biasKey, biasCenter]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setSuggestions([]);
    setErrorMsg(null);
    setIsLoading(false);
  }, []);

  return { suggestions, isLoading, errorMsg, resetSession };
}

const EarthCameraController: React.FC<{
  flyTarget: FlyTarget | null;
  autoOrbit: boolean;
  tilt45: boolean;
  onUserBreakOrbit: () => void;
}> = ({ flyTarget, autoOrbit, tilt45, onUserBreakOrbit }) => {
  const map = useMap();
  const headingRef = useRef(18);
  const flySeqProcessedRef = useRef(0);

  useEffect(() => {
    if (!map) return;
    map.setTilt(tilt45 ? 45 : 0);
  }, [map, tilt45]);

  // Detener órbita si el usuario arrastra o hace zoom manualmente
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('dragstart', () => {
      onUserBreakOrbit();
    });
    return () => {
      listener.remove();
    };
  }, [map, onUserBreakOrbit]);

  // Vuelo suave Google Earth hacia el negocio/lugar elegido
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
    }, 140);
    const t2 = window.setTimeout(() => {
      if (cancelled) return;
      map.setZoom(flyTarget.zoom);
      map.setTilt(tilt45 ? 45 : 0);
    }, 460);

    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [map, flyTarget, tilt45]);

  // Giro orbital 360° continuo alrededor del negocio/lugar
  useEffect(() => {
    if (!map || !autoOrbit) return;
    let rafId = 0;
    const step = () => {
      headingRef.current = (headingRef.current + 0.28) % 360;
      map.setHeading(headingRef.current);
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [map, autoOrbit]);

  return null;
};

const EarthRouteOverlay: React.FC<{
  origin: { lat: number; lng: number } | null;
  destination: { lat: number; lng: number } | null;
  onRouteResult: (summary: { distanceKm: number; durationMin: number } | null) => void;
}> = ({ origin, destination, onRouteResult }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<EarthPolylineLike[]>([]);

  useEffect(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    if (!map || !routesLib || !origin || !destination) {
      onRouteResult(null);
      return;
    }

    let cancelled = false;
    const request = {
      origin,
      destination,
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    };

    const routeClass = (routesLib as unknown as {
      Route: {
        computeRoutes: (req: unknown) => Promise<{
          routes?: Array<{
            distanceMeters?: number;
            durationMillis?: number;
            viewport?: unknown;
            createPolylines: () => EarthPolylineLike[];
          }>;
        }>;
      };
    }).Route;

    routeClass
      .computeRoutes(request)
      .then(({ routes }) => {
        if (cancelled) return;
        if (!routes || routes.length === 0) {
          onRouteResult(null);
          return;
        }
        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: '#F6C700',
            strokeOpacity: 0.96,
            strokeWeight: 6,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;
        if (primaryRoute.viewport) {
          (map as unknown as { fitBounds: (bounds: unknown) => void }).fitBounds(
            primaryRoute.viewport
          );
        }
        onRouteResult({
          distanceKm: Number(((primaryRoute.distanceMeters ?? 0) / 1000).toFixed(2)),
          durationMin: Math.max(1, Math.round((primaryRoute.durationMillis ?? 0) / 60000)),
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onRouteResult(null);
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, origin, destination, onRouteResult]);

  return null;
};

interface GoogleEarthInnerProps {
  planet: Cusco3DLandmarkAction;
  userLat: number;
  userLng: number;
  units: ReservableUnit[];
  directorio: DirectorioNegocio[];
  onClose: () => void;
  onOpenCategoryFlow: () => void;
  onOpenReservableUnit: (unit: ReservableUnit) => void;
  onOpenBusinessDrawer: (negocioId: number) => void;
  onOpenTaxiFlow: () => void;
}

const GoogleEarthExplorerInner: React.FC<GoogleEarthInnerProps> = ({
  planet,
  userLat,
  userLng,
  units,
  directorio,
  onClose,
  onOpenCategoryFlow,
  onOpenReservableUnit,
  onOpenBusinessDrawer,
  onOpenTaxiFlow,
}) => {
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');
  const meta = PLANET_META[planet];

  const [viewMode, setViewMode] = useState<'GLOBE_FLY' | 'GLOBE_3D' | 'MAP'>('GLOBE_FLY');
  const [mapStyleMode, setMapStyleMode] = useState<'hybrid' | 'satellite' | 'roadmap'>('hybrid');
  const [tilt45, setTilt45] = useState(true);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [googleSpots, setGoogleSpots] = useState<ExplorerSpot[]>([]);
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(null);
  const [routeDestination, setRouteDestination] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [routeSummary, setRouteSummary] = useState<{
    distanceKm: number;
    durationMin: number;
  } | null>(null);

  const initialCenter = useMemo(
    () =>
      planet === 'ATRACCIONES'
        ? { lat: -13.1631, lng: -72.545 } // Machu Picchu
        : Number.isFinite(userLat) && Number.isFinite(userLng)
        ? { lat: userLat, lng: userLng }
        : CUSCO_CENTER,
    [planet, userLat, userLng]
  );

  const [flyTarget, setFlyTarget] = useState<FlyTarget>({
    lat: initialCenter.lat,
    lng: initialCenter.lng,
    zoom: planet === 'ATRACCIONES' ? 16 : 17,
    seq: 1,
  });

  const { suggestions, isLoading: suggestionsLoading, errorMsg, resetSession } =
    useEarthAutocompleteSuggestions(searchText, initialCenter);

  // Construir lista de negocios y unidades verificadas de La Chuspa filtradas para este planeta
  const localSpots = useMemo<ExplorerSpot[]>(() => {
    const spots: ExplorerSpot[] = [];
    const qLower = searchText.trim().toLowerCase();

    units.forEach((u) => {
      const typeMatch =
        meta.matchUnitTypes.includes(String(u.type)) ||
        (u.rubro ? meta.matchRubros.includes(u.rubro) : false);
      if (!typeMatch && planet !== 'MAPA_SKY' && planet !== 'CHASQUI') return;
      const textMatch =
        !qLower ||
        u.name.toLowerCase().includes(qLower) ||
        (u.zone || '').toLowerCase().includes(qLower) ||
        (u.businessName || '').toLowerCase().includes(qLower) ||
        (u.model || '').toLowerCase().includes(qLower);
      if (!textMatch) return;
      spots.push({
        id: `unit-${u.id}`,
        source: 'CHUSPA_UNIT',
        name: u.name,
        subtitle: `${u.zone || 'Cusco'} · ${u.isAvailable ? 'Disponible' : 'Ocupado'}`,
        lat: u.lat,
        lng: u.lng,
        priceLabel: u.priceFrom > 0 ? formatSoles(Math.round(u.priceFrom * 100)) : undefined,
        unit: u,
      });
    });

    directorio.forEach((b) => {
      const rubroMatch = meta.matchRubros.includes(b.rubro);
      if (!rubroMatch && planet !== 'MAPA_SKY' && planet !== 'CHASQUI') return;
      const alreadyUnit = spots.some((s) => s.name.toLowerCase() === b.nombre.toLowerCase());
      if (alreadyUnit) return;
      const textMatch =
        !qLower ||
        b.nombre.toLowerCase().includes(qLower) ||
        (b.zona || '').toLowerCase().includes(qLower) ||
        (b.oficio_especifico || '').toLowerCase().includes(qLower);
      if (!textMatch) return;
      spots.push({
        id: `biz-${b.id}`,
        source: 'CHUSPA_BIZ',
        name: b.nombre,
        subtitle: `${b.oficio_especifico || b.rubro} · ${b.zona || 'Cusco'}`,
        lat: b.lat,
        lng: b.lng,
        rating: b.calificacion || 4.8,
        negocioId: b.id,
      });
    });

    return spots.slice(0, 14);
  }, [units, directorio, meta, planet, searchText]);

  const allSpots = useMemo(() => [...googleSpots, ...localSpots], [googleSpots, localSpots]);
  const selectedSpot = useMemo(
    () => allSpots.find((s) => s.id === selectedSpotId) || allSpots[0] || null,
    [allSpots, selectedSpotId]
  );

  const flyToCoordinates = useCallback((lat: number, lng: number, zoom = 18.2, startOrbit = true) => {
    playPokemonMapEnter();
    setViewMode('MAP');
    setAutoOrbit(startOrbit);
    setFlyTarget((prev) => ({
      lat,
      lng,
      zoom,
      seq: prev.seq + 1,
    }));
  }, []);

  const handleSelectSuggestion = useCallback(
    async (suggestion: EarthAutocompleteSuggestionItem) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: [
            'displayName',
            'formattedAddress',
            'location',
            'viewport',
            'rating',
            'userRatingCount',
          ],
        });
        const loc = place.location;
        if (!loc) return;
        const lat = typeof loc.lat === 'function' ? loc.lat() : (loc as unknown as { lat: number }).lat;
        const lng = typeof loc.lng === 'function' ? loc.lng() : (loc as unknown as { lng: number }).lng;
        const newSpot: ExplorerSpot = {
          id: `gp-${place.id || Date.now()}`,
          source: 'GOOGLE_PLACE',
          name: place.displayName || suggestion.placePrediction.text.text,
          subtitle: place.formattedAddress || 'Lugar encontrado en Google Earth',
          address: place.formattedAddress || undefined,
          rating: place.rating ?? undefined,
          lat,
          lng,
        };
        setGoogleSpots((prev) => [newSpot, ...prev.filter((p) => p.id !== newSpot.id)].slice(0, 6));
        setSelectedSpotId(newSpot.id);
        setDropdownOpen(false);
        setSearchText(newSpot.name);
        resetSession();
        flyToCoordinates(lat, lng, 18.4, true);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }
    },
    [placesLib, resetSession, flyToCoordinates]
  );

  const handleStopOrbitByDrag = useCallback(() => {
    setAutoOrbit(false);
  }, []);

  const handleRouteResult = useCallback(
    (summary: { distanceKm: number; durationMin: number } | null) => {
      setRouteSummary(summary);
    },
    []
  );

  const mapsUnavailable =
    !MAPS_API_KEY || apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={meta.title}
      className="fixed inset-0 z-[1350] flex flex-col bg-[#020817] text-white overflow-hidden"
    >
      {/* BARRA SUPERIOR LUXURY GOOGLE EARTH */}
      <header className="shrink-0 bg-[#041E42] border-b border-[#C8AE5E]/40 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 z-30 shadow-xl">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              playArcadeMenuWhoosh();
              onClose();
            }}
            className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Universo 3D</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Globe2 className="w-4 h-4 text-[#F6C700] shrink-0" />
              <p className="text-xs sm:text-sm font-extrabold text-[#F6C700] truncate">
                {meta.title}
              </p>
            </div>
            <p className="text-[11px] text-white/80 truncate hidden sm:block">{meta.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              playArcadeMenuConfirm();
              setViewMode((m) => (m === 'GLOBE_3D' ? 'MAP' : 'GLOBE_3D'));
            }}
            className={`min-h-[36px] px-3 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'GLOBE_3D'
                ? 'bg-[#F6C700] border-[#F6C700] text-[#041E42]'
                : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
            }`}
          >
            <Globe2 className="w-3.5 h-3.5" />
            <span>{viewMode === 'GLOBE_3D' ? 'Satélite 3D' : 'Globo 3D'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playArcadeMenuConfirm();
              setMapStyleMode((s) =>
                s === 'hybrid' ? 'satellite' : s === 'satellite' ? 'roadmap' : 'hybrid'
              );
              setViewMode('MAP');
            }}
            className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span>
              {mapStyleMode === 'hybrid'
                ? 'Híbrido'
                : mapStyleMode === 'satellite'
                ? 'Satélite'
                : 'Mapa'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              playArcadeMenuConfirm();
              setAutoOrbit((v) => !v);
              setViewMode('MAP');
            }}
            className={`min-h-[36px] px-3 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
              autoOrbit
                ? 'bg-[#16A34A] border-[#4ADE80] text-white'
                : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
            }`}
          >
            <RotateCw className={`w-3.5 h-3.5 ${autoOrbit ? 'animate-spin' : ''}`} />
            <span>{autoOrbit ? 'Girando 360°' : 'Girar 360°'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playArcadeMenuConfirm();
              setTilt45((v) => !v);
            }}
            className={`min-h-[36px] px-2.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
              tilt45
                ? 'bg-white/20 border-[#F6C700]/70 text-[#F6C700]'
                : 'bg-white/10 border-white/20 text-white/80'
            }`}
          >
            {tilt45 ? '3D 45°' : '2D'}
          </button>

          <button
            type="button"
            onClick={() => {
              playArcadeMenuConfirm();
              onOpenCategoryFlow();
            }}
            className={`min-h-[36px] px-3.5 rounded-xl ${meta.accentBg} ${meta.accentText} text-[11px] font-extrabold inline-flex items-center gap-1.5 shadow-md cursor-pointer`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{meta.ctaLabel}</span>
          </button>
        </div>
      </header>

      {/* BUSCADOR GOOGLE PLACES + NEGOCIOS DE LA CHUSPA */}
      <div className="shrink-0 bg-[#071936] border-b border-[#C8AE5E]/25 px-3 sm:px-5 py-2 z-30 relative">
        <div className="max-w-4xl mx-auto relative">
          <div className="flex items-center gap-2 bg-[#020B1C] border border-[#C8AE5E]/55 rounded-2xl px-3.5 py-2 focus-within:border-[#F6C700]">
            <Search className="w-4 h-4 text-[#F6C700] shrink-0" />
            <input
              type="text"
              value={searchText}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setSearchText(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder={meta.searchPlaceholder}
              className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => {
                  setSearchText('');
                  resetSession();
                }}
                aria-label="Limpiar búsqueda"
                className="p-1 rounded-full hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => flyToCoordinates(userLat || CUSCO_CENTER.lat, userLng || CUSCO_CENTER.lng, 17.5, true)}
              title="Volar a mi GPS actual"
              className="min-h-[32px] px-2.5 rounded-xl bg-[#1D56F0] hover:bg-[#1647CC] text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mi GPS</span>
            </button>
          </div>

          {dropdownOpen && (suggestions.length > 0 || suggestionsLoading || errorMsg) && (
            <div className="absolute left-0 right-0 top-full mt-1.5 rounded-2xl bg-[#041E42] border border-[#F6C700]/65 shadow-2xl overflow-hidden z-50 max-h-64 overflow-y-auto">
              {suggestionsLoading && (
                <div className="px-4 py-2.5 text-xs text-[#F6C700]">
                  Buscando lugares en Google Earth...
                </div>
              )}
              {errorMsg && <div className="px-4 py-2.5 text-xs text-rose-300">{errorMsg}</div>}
              {suggestions.map((sug) => {
                const pred = sug.placePrediction;
                if (!pred) return null;
                return (
                  <button
                    key={pred.placeId || pred.text.text}
                    type="button"
                    onClick={() => void handleSelectSuggestion(sug)}
                    className="w-full px-4 py-2.5 text-left hover:bg-white/10 border-b border-white/10 last:border-b-0 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MapPin className="w-4 h-4 text-[#F6C700] shrink-0" />
                      <span className="text-xs sm:text-sm font-semibold text-white truncate">
                        {pred.text.text}
                      </span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#4ADE80] shrink-0">
                      Volar 3D
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ESCENARIO PRINCIPAL: GLOBO 3D FLY-IN / INTERACTIVO <-> GOOGLE EARTH SATÉLITE */}
      <div className="relative flex-1 min-h-0 w-full">
        {(viewMode === 'GLOBE_FLY' || viewMode === 'GLOBE_3D') && (
          <div className="absolute inset-0 z-20">
            <EarthFlyGlobe3D
              mode={viewMode === 'GLOBE_FLY' ? 'FLY_IN' : 'INTERACTIVE'}
              onFlyComplete={() => {
                playPokemonMapEnter();
                setViewMode('MAP');
              }}
              onDiveToCusco={() => {
                flyToCoordinates(initialCenter.lat, initialCenter.lng, 17, true);
              }}
            />
            {viewMode === 'GLOBE_FLY' && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 px-4 py-2 rounded-full bg-[#041E42]/92 border border-[#F6C700] text-xs font-extrabold text-white shadow-xl">
                <span className="text-[#F6C700]">Volando sobre la Tierra hacia Cusco...</span>
                <button
                  type="button"
                  onClick={() => setViewMode('MAP')}
                  className="px-2.5 py-0.5 rounded-full bg-[#F6C700] text-[#041E42] text-[11px] font-black cursor-pointer"
                >
                  Aterrizar ya
                </button>
              </div>
            )}
          </div>
        )}

        {mapsUnavailable ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#041E42] text-white space-y-3">
            <Globe2 className="w-12 h-12 text-[#F6C700]" />
            <p className="font-display text-xl font-bold">Vista Globo 3D Lista</p>
            <p className="text-xs sm:text-sm text-slate-300 max-w-md">
              Usa el modo Globo 3D interactivo o abre directamente los catálogos verificados en Cusco para este planeta.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setViewMode('GLOBE_3D')}
                className="min-h-[42px] px-4 rounded-xl bg-white/15 border border-white/25 text-xs font-extrabold cursor-pointer"
              >
                Explorar Globo 3D
              </button>
              <button
                type="button"
                onClick={onOpenCategoryFlow}
                className="min-h-[42px] px-4 rounded-xl bg-[#F6C700] text-[#041E42] text-xs font-extrabold cursor-pointer"
              >
                {meta.ctaLabel}
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full h-full relative" style={{ minHeight: '280px' }}>
            <GoogleMap
              defaultCenter={initialCenter}
              defaultZoom={planet === 'ATRACCIONES' ? 16 : 17}
              mapId="DEMO_MAP_ID"
              mapTypeId={mapStyleMode}
              tilt={tilt45 ? 45 : 0}
              heading={18}
              gestureHandling="greedy"
              disableDefaultUI={true}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
              onClick={() => setDropdownOpen(false)}
            >
              <EarthCameraController
                flyTarget={flyTarget}
                autoOrbit={autoOrbit}
                tilt45={tilt45}
                onUserBreakOrbit={handleStopOrbitByDrag}
              />

              <EarthRouteOverlay
                origin={routeDestination ? { lat: userLat, lng: userLng } : null}
                destination={routeDestination}
                onRouteResult={handleRouteResult}
              />

              <AdvancedMarker position={{ lat: userLat, lng: userLng }} title="Tu ubicación GPS">
                <div className="w-6 h-6 rounded-full bg-[#1D56F0] border-2 border-white shadow-xl flex items-center justify-center">
                  <span className="w-2 h-2 rounded-full bg-white" />
                </div>
              </AdvancedMarker>

              {allSpots.map((spot) => {
                const isSel = selectedSpot?.id === spot.id;
                return (
                  <AdvancedMarker
                    key={spot.id}
                    position={{ lat: spot.lat, lng: spot.lng }}
                    onClick={() => {
                      setSelectedSpotId(spot.id);
                      flyToCoordinates(spot.lat, spot.lng, 18.4, true);
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSpotId(spot.id);
                        flyToCoordinates(spot.lat, spot.lng, 18.4, true);
                      }}
                      className={`px-2.5 py-1.5 rounded-2xl border-2 text-[11px] font-extrabold shadow-xl flex items-center gap-1.5 cursor-pointer transition-transform ${
                        isSel
                          ? 'bg-[#F6C700] border-[#041E42] text-[#041E42] scale-110'
                          : spot.source === 'GOOGLE_PLACE'
                          ? 'bg-[#E11D48] border-white text-white'
                          : 'bg-[#16A34A] border-white text-white'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="max-w-[140px] truncate">{spot.name}</span>
                      {spot.priceLabel && (
                        <span className="font-mono-tabular opacity-90">{spot.priceLabel}</span>
                      )}
                    </button>
                  </AdvancedMarker>
                );
              })}
            </GoogleMap>

            {/* Resumen de Ruta API si se solicitó "Cómo llegar" */}
            {routeSummary && (
              <div className="absolute top-3 left-3 z-20 px-3.5 py-2 rounded-2xl bg-[#041E42]/95 border border-[#F6C700] text-xs font-extrabold text-white flex items-center gap-2 shadow-xl">
                <RouteIcon className="w-4 h-4 text-[#F6C700]" />
                <span>
                  Ruta GPS: {routeSummary.distanceKm} km · ~{routeSummary.durationMin} min
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRouteDestination(null);
                    setRouteSummary(null);
                  }}
                  className="ml-1 p-0.5 rounded-full hover:bg-white/15 cursor-pointer"
                  aria-label="Cerrar ruta"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* BANDEJA INFERIOR COMPARATIVA · VOLAR Y RESERVAR DESDE GOOGLE EARTH */}
      <footer className="shrink-0 bg-[#041E42] border-t border-[#C8AE5E]/40 px-3 sm:px-5 py-2.5 z-30">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#F6C700]">
              Negocios &amp; Lugares en órbita ({allSpots.length})
            </span>
            {selectedSpot && (
              <span className="text-[11px] text-white/80 truncate hidden sm:inline">
                · Enfocado: {selectedSpot.name}
              </span>
            )}
          </div>
          {planet === 'TAXI' && (
            <button
              type="button"
              onClick={onOpenTaxiFlow}
              className="min-h-[30px] px-3 rounded-lg bg-[#F6C700] text-[#041E42] text-[11px] font-extrabold cursor-pointer"
            >
              Confirmar Taxi Aquí
            </button>
          )}
        </div>

        <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
          {allSpots.map((spot) => {
            const isSel = selectedSpot?.id === spot.id;
            const distKm = calcDistanceKm(userLat, userLng, spot.lat, spot.lng).toFixed(1);
            return (
              <div
                key={spot.id}
                className={`w-[260px] sm:w-[290px] shrink-0 rounded-2xl p-2.5 border transition-colors ${
                  isSel
                    ? 'bg-[#0B2D5E] border-[#F6C700]'
                    : 'bg-[#071B3B] border-white/15 hover:border-[#C8AE5E]/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSpotId(spot.id);
                      flyToCoordinates(spot.lat, spot.lng, 18.4, true);
                    }}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <p className="text-xs font-extrabold text-white truncate">{spot.name}</p>
                    <p className="text-[10.5px] text-slate-300 truncate">{spot.subtitle}</p>
                  </button>
                  {spot.rating ? (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#F6C700] shrink-0">
                      <Star className="w-3 h-3 fill-[#F6C700]" />
                      {spot.rating.toFixed(1)}
                    </span>
                  ) : null}
                </div>

                <div className="mt-2 flex items-center justify-between gap-1.5">
                  <span className="text-[10.5px] font-mono-tabular text-[#4ADE80] font-bold">
                    {distKm} km{spot.priceLabel ? ` · ${spot.priceLabel}` : ''}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSpotId(spot.id);
                        flyToCoordinates(spot.lat, spot.lng, 18.5, true);
                      }}
                      className="min-h-[28px] px-2 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Navigation className="w-3 h-3 text-[#60A5FA]" />
                      <span>Volar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSpotId(spot.id);
                        setViewMode('MAP');
                        setAutoOrbit(false);
                        setRouteDestination({ lat: spot.lat, lng: spot.lng });
                      }}
                      className="min-h-[28px] px-2 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RouteIcon className="w-3 h-3 text-[#F6C700]" />
                      <span>Ruta</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (spot.unit) {
                          onOpenReservableUnit(spot.unit);
                        } else if (spot.negocioId) {
                          onOpenBusinessDrawer(spot.negocioId);
                        } else {
                          onOpenCategoryFlow();
                        }
                      }}
                      className="min-h-[28px] px-2.5 rounded-lg bg-[#F6C700] hover:bg-[#E4B800] text-[#041E42] text-[10px] font-extrabold cursor-pointer"
                    >
                      Abrir
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </footer>
    </div>
  );
};

export interface GoogleEarthExplorerModalProps {
  planet: Cusco3DLandmarkAction | null;
  userLat: number;
  userLng: number;
  units: ReservableUnit[];
  directorio: DirectorioNegocio[];
  onClose: () => void;
  onOpenBookingPillar: (pillar: BookingPillarTab, customQuery?: string) => void;
  onOpenTaxiInDrive: () => void;
  onOpenComerciosFlipcard: () => void;
  onOpenSkyReservationMap: () => void;
  onOpenReservableUnit: (unit: ReservableUnit) => void;
  onOpenBusinessDrawer: (negocioId: number) => void;
}

export const GoogleEarthExplorerModal: React.FC<GoogleEarthExplorerModalProps> = ({
  planet,
  userLat,
  userLng,
  units,
  directorio,
  onClose,
  onOpenBookingPillar,
  onOpenTaxiInDrive,
  onOpenComerciosFlipcard,
  onOpenSkyReservationMap,
  onOpenReservableUnit,
  onOpenBusinessDrawer,
}) => {
  if (!planet) return null;

  const handleOpenCategoryFlow = () => {
    onClose();
    if (planet === 'ALOJAMIENTO') onOpenBookingPillar('ALOJAMIENTO');
    else if (planet === 'VUELOS') onOpenBookingPillar('VUELOS');
    else if (planet === 'COCHES') onOpenBookingPillar('COCHES');
    else if (planet === 'ATRACCIONES') onOpenBookingPillar('ATRACCIONES');
    else if (planet === 'TRASLADOS') onOpenBookingPillar('TRASLADOS');
    else if (planet === 'TAXI') onOpenTaxiInDrive();
    else if (planet === 'COMERCIOS') onOpenComerciosFlipcard();
    else onOpenSkyReservationMap();
  };

  const handleOpenTaxi = () => {
    onClose();
    onOpenTaxiInDrive();
  };

  const innerContent = MAPS_API_KEY ? (
    <APIProvider apiKey={MAPS_API_KEY}>
      <GoogleEarthExplorerInner
        planet={planet}
        userLat={userLat}
        userLng={userLng}
        units={units}
        directorio={directorio}
        onClose={onClose}
        onOpenCategoryFlow={handleOpenCategoryFlow}
        onOpenReservableUnit={(unit) => {
          onClose();
          onOpenReservableUnit(unit);
        }}
        onOpenBusinessDrawer={(id) => {
          onClose();
          onOpenBusinessDrawer(id);
        }}
        onOpenTaxiFlow={handleOpenTaxi}
      />
    </APIProvider>
  ) : (
    <GoogleEarthExplorerInner
      planet={planet}
      userLat={userLat}
      userLng={userLng}
      units={units}
      directorio={directorio}
      onClose={onClose}
      onOpenCategoryFlow={handleOpenCategoryFlow}
      onOpenReservableUnit={(unit) => {
        onClose();
        onOpenReservableUnit(unit);
      }}
      onOpenBusinessDrawer={(id) => {
        onClose();
        onOpenBusinessDrawer(id);
      }}
      onOpenTaxiFlow={handleOpenTaxi}
    />
  );

  return typeof document !== 'undefined' ? createPortal(innerContent, document.body) : innerContent;
};
