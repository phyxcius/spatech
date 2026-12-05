import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  APILoadingStatus,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, Layers, MapPin, Navigation } from 'lucide-react';
import { haversineKm } from '../lib/cuscoMarkets.ts';
import { type EntidadEmergencia } from '../types.ts';

export interface EmergencyMapAlertPin {
  codigo: string;
  lat: number;
  lng: number;
  heridoNombre: string;
  entidad: EntidadEmergencia;
  estado: 'ACTIVA' | 'ATENDIDA';
  ubicacionTexto: string;
}

export interface EmergencyGoogleMapProps {
  unitLat?: number | null;
  unitLng?: number | null;
  unitLabel?: string;
  unitEntity?: EntidadEmergencia;
  emergencyLat: number;
  emergencyLng: number;
  emergencyLabel: string;
  emergencySublabel?: string;
  showRoute?: boolean;
  alerts?: EmergencyMapAlertPin[];
  selectedCodigo?: string | null;
  onSelectAlert?: (codigo: string) => void;
  heightClass?: string;
  onRouteMetrics?: (info: { km: number; etaMin: number; source: 'google' | 'gps' }) => void;
}

const MAPS_API_KEY = String(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_GOOGLE_MAPS_API_KEY || ''
).trim();

const ENTITY_COLORS: Record<EntidadEmergencia, { bg: string; glyph: string; short: string }> = {
  SAMU: { bg: '#DC2626', glyph: '🚑', short: 'SAMU 106' },
  PNP_105: { bg: '#059669', glyph: '🚓', short: 'PNP 105' },
  BOMBEROS: { bg: '#EA580C', glyph: '🚒', short: 'BOMBEROS' },
  SERENAZGO: { bg: '#0284C7', glyph: '🛡️', short: 'SERENAZGO' },
};

interface LatLngLiteral {
  lat: number;
  lng: number;
}

interface PolylineLike {
  setMap: (map: unknown) => void;
  setOptions: (opts: { strokeColor: string; strokeOpacity: number; strokeWeight: number; zIndex?: number }) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEmergencyGridFallback(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): Array<[number, number]> {
  const steps = 6;
  const pts: Array<[number, number]> = [[lat1, lng1]];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const prev = pts[pts.length - 1];
    const targetLat = lat1 + (lat2 - lat1) * t;
    const targetLng = lng1 + (lng2 - lng1) * t;
    pts.push(i % 2 === 1 ? [targetLat, prev[1]] : [prev[0], targetLng]);
  }
  pts.push([lat2, lng2]);
  return pts;
}

interface GoogleRouteOverlayProps {
  origin: LatLngLiteral;
  destination: LatLngLiteral;
  strokeColor: string;
  onRouteMetrics?: (info: { km: number; etaMin: number; source: 'google' | 'gps' }) => void;
}

const GoogleRouteOverlay: React.FC<GoogleRouteOverlayProps> = ({
  origin,
  destination,
  strokeColor,
  onRouteMetrics,
}) => {
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const routesLib = useMapsLibrary('routes');
  const mapsLib = useMapsLibrary('maps');
  const polylinesRef = useRef<PolylineLike[]>([]);

  useEffect(() => {
    if (!map) return;

    const cleanupPolylines = () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };

    const fitOriginDest = () => {
      if (
        coreLib &&
        (coreLib as unknown as { LatLngBounds?: new () => { extend: (p: LatLngLiteral) => void } })
          .LatLngBounds
      ) {
        const BoundsCtor = (
          coreLib as unknown as {
            LatLngBounds: new () => { extend: (p: LatLngLiteral) => void };
          }
        ).LatLngBounds;
        const bounds = new BoundsCtor();
        bounds.extend(origin);
        bounds.extend(destination);
        (map as unknown as { fitBounds: (b: unknown, pad?: number) => void }).fitBounds(bounds, 54);
      }
    };

    const drawDirectFallback = () => {
      if (!mapsLib) return;
      cleanupPolylines();
      const PolylineCtor = (
        mapsLib as unknown as {
          Polyline: new (opts: Record<string, unknown>) => PolylineLike;
        }
      ).Polyline;
      const gridPath = buildEmergencyGridFallback(
        origin.lat,
        origin.lng,
        destination.lat,
        destination.lng
      ).map(([lat, lng]) => ({ lat, lng }));
      const halo = new PolylineCtor({
        path: gridPath,
        geodesic: true,
        strokeColor: '#FFFFFF',
        strokeOpacity: 0.95,
        strokeWeight: 9,
        zIndex: 10,
        map,
      });
      const line = new PolylineCtor({
        path: gridPath,
        geodesic: true,
        strokeColor,
        strokeOpacity: 0.95,
        strokeWeight: 5.5,
        zIndex: 11,
        map,
      });
      polylinesRef.current = [halo, line];
      fitOriginDest();

      const km = Number(
        Math.max(0.15, haversineKm(origin.lat, origin.lng, destination.lat, destination.lng)).toFixed(2)
      );
      const etaMin = Math.max(1, Math.round(km * 2.4 + 1));
      onRouteMetrics?.({ km, etaMin, source: 'gps' });
    };

    if (!routesLib || !(routesLib as { Route?: unknown }).Route) {
      drawDirectFallback();
      return cleanupPolylines;
    }

    let cancelled = false;
    cleanupPolylines();

    const routeClass = (
      routesLib as unknown as {
        Route: {
          computeRoutes: (req: {
            origin: LatLngLiteral;
            destination: LatLngLiteral;
            travelMode: string;
            fields: string[];
          }) => Promise<{
            routes?: Array<{
              createPolylines: () => PolylineLike[];
              viewport?: unknown;
              distanceMeters?: number;
              durationMillis?: number;
            }>;
          }>;
        };
      }
    ).Route;

    routeClass
      .computeRoutes({
        origin,
        destination,
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      })
      .then(({ routes }) => {
        if (cancelled) return;
        const primary = routes?.[0];
        if (!primary) {
          drawDirectFallback();
          return;
        }
        const haloLines = primary.createPolylines();
        haloLines.forEach((poly) => {
          poly.setOptions({
            strokeColor: '#FFFFFF',
            strokeOpacity: 0.95,
            strokeWeight: 9,
            zIndex: 10,
          });
          poly.setMap(map);
        });
        const newLines = primary.createPolylines();
        newLines.forEach((poly) => {
          poly.setOptions({
            strokeColor,
            strokeOpacity: 0.96,
            strokeWeight: 5.5,
            zIndex: 11,
          });
          poly.setMap(map);
        });
        polylinesRef.current = [...haloLines, ...newLines];

        if (primary.viewport) {
          (map as unknown as { fitBounds: (b: unknown, pad?: number) => void }).fitBounds(
            primary.viewport,
            48
          );
        } else {
          fitOriginDest();
        }

        const km = Number(
          Math.max(
            0.1,
            (primary.distanceMeters ??
              haversineKm(origin.lat, origin.lng, destination.lat, destination.lng) * 1000) /
              1000
          ).toFixed(2)
        );
        const etaMin = Math.max(1, Math.round((primary.durationMillis ?? km * 140_000) / 60_000));
        onRouteMetrics?.({ km, etaMin, source: 'google' });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err || '');
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.includes('OVER_QUERY_LIMIT')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        drawDirectFallback();
      });

    return () => {
      cancelled = true;
      cleanupPolylines();
    };
  }, [
    map,
    coreLib,
    routesLib,
    mapsLib,
    origin.lat,
    origin.lng,
    destination.lat,
    destination.lng,
    strokeColor,
    onRouteMetrics,
  ]);

  return null;
};

interface GoogleMapInnerProps extends EmergencyGoogleMapProps {
  onStatusFail: () => void;
}

const GoogleMapInner: React.FC<GoogleMapInnerProps> = ({
  unitLat,
  unitLng,
  unitLabel = 'Unidad de Auxilio',
  unitEntity = 'SAMU',
  emergencyLat,
  emergencyLng,
  emergencyLabel,
  showRoute = false,
  alerts = [],
  selectedCodigo,
  onSelectAlert,
  onStatusFail,
  onRouteMetrics,
}) => {
  const status = useApiLoadingStatus();
  const map = useMap();

  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
      onStatusFail();
    }
  }, [status, onStatusFail]);

  useEffect(() => {
    if (!map || showRoute) return;
    map.panTo({ lat: emergencyLat, lng: emergencyLng });
    map.setZoom(15);
  }, [map, showRoute, emergencyLat, emergencyLng]);

  const entityStyle = ENTITY_COLORS[unitEntity] || ENTITY_COLORS.SAMU;
  const hasUnit =
    typeof unitLat === 'number' &&
    Number.isFinite(unitLat) &&
    typeof unitLng === 'number' &&
    Number.isFinite(unitLng);

  return (
    <GoogleMap
      mapId="DEMO_MAP_ID"
      defaultCenter={{ lat: emergencyLat, lng: emergencyLng }}
      defaultZoom={15}
      colorScheme="LIGHT"
      gestureHandling="greedy"
      disableDefaultUI={false}
      fullscreenControl={false}
      streetViewControl={false}
      mapTypeControl={true}
      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      style={{ width: '100%', height: '100%' }}
    >
      {hasUnit && showRoute && (
        <GoogleRouteOverlay
          origin={{ lat: unitLat, lng: unitLng }}
          destination={{ lat: emergencyLat, lng: emergencyLng }}
          strokeColor={entityStyle.bg}
          onRouteMetrics={onRouteMetrics}
        />
      )}

      {hasUnit && (
        <AdvancedMarker position={{ lat: unitLat, lng: unitLng }} title={unitLabel}>
          <div
            style={{ backgroundColor: entityStyle.bg }}
            className="px-2.5 py-1 rounded-full text-white text-[11px] font-black shadow-lg border-2 border-white flex items-center gap-1 whitespace-nowrap"
          >
            <span>{entityStyle.glyph}</span>
            <span>A · {entityStyle.short}</span>
          </div>
        </AdvancedMarker>
      )}

      <AdvancedMarker position={{ lat: emergencyLat, lng: emergencyLng }} title={emergencyLabel}>
        <div className="flex flex-col items-center">
          <div className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-black shadow-lg border-2 border-white whitespace-nowrap animate-pulse">
            🚨 B · {emergencyLabel}
          </div>
          <Pin background="#DC2626" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
        </div>
      </AdvancedMarker>

      {alerts
        .filter((a) => a.codigo !== selectedCodigo)
        .map((a) => (
          <AdvancedMarker
            key={a.codigo}
            position={{ lat: a.lat, lng: a.lng }}
            title={`${a.codigo} · ${a.heridoNombre}`}
            onClick={() => onSelectAlert?.(a.codigo)}
          >
            <div
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shadow cursor-pointer whitespace-nowrap ${
                a.estado === 'ACTIVA'
                  ? 'bg-red-600 text-white border-white animate-pulse'
                  : 'bg-emerald-600 text-white border-white'
              }`}
            >
              {ENTITY_COLORS[a.entidad]?.glyph || '🚨'} #{a.codigo}
            </div>
          </AdvancedMarker>
        ))}
    </GoogleMap>
  );
};

// Fallback dedicado exclusivamente a Emergencias (sin íconos de taxi) cuando no hay API Key o está offline
const EmergencyLeafletFallback: React.FC<EmergencyGoogleMapProps> = ({
  unitLat,
  unitLng,
  unitLabel = 'Unidad de Auxilio',
  unitEntity = 'SAMU',
  emergencyLat,
  emergencyLng,
  emergencyLabel,
  showRoute = true,
  alerts = [],
  selectedCodigo,
  onSelectAlert,
  onRouteMetrics,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const [satelliteMode, setSatelliteMode] = useState(false);

  const entityStyle = ENTITY_COLORS[unitEntity] || ENTITY_COLORS.SAMU;
  const hasUnit =
    typeof unitLat === 'number' &&
    Number.isFinite(unitLat) &&
    typeof unitLng === 'number' &&
    Number.isFinite(unitLng);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;
    const map = L.map(el, {
      center: [emergencyLat, emergencyLng],
      zoom: 15,
      zoomControl: true,
      attributionControl: false,
    });
    const tile = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
    }).addTo(map);
    tileRef.current = tile;
    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      tileRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
    }
    const url = satelliteMode
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
    tileRef.current = L.tileLayer(url, { maxZoom: 19 }).addTo(map);
  }, [satelliteMode]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    let cancelled = false;
    layer.clearLayers();

    // Punto B: Auxiliado / Emergencia
    const victimIcon = L.divIcon({
      className: 'emergency-victim-pin',
      iconSize: [160, 42],
      iconAnchor: [80, 21],
      html: `<div style="display:inline-flex;align-items:center;gap:5px;background:#DC2626;color:#FFFFFF;border:2px solid #FFFFFF;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:900;box-shadow:0 4px 12px rgba(220,38,38,0.45);white-space:nowrap;">🚨 B · ${escapeHtml(emergencyLabel)}</div>`,
    });
    L.marker([emergencyLat, emergencyLng], { icon: victimIcon }).addTo(layer);

    // Otras alertas visibles
    alerts
      .filter((a) => a.codigo !== selectedCodigo)
      .forEach((a) => {
        const badgeIcon = L.divIcon({
          className: 'emergency-other-pin',
          iconSize: [110, 28],
          iconAnchor: [55, 14],
          html: `<div style="background:${a.estado === 'ACTIVA' ? '#E11D48' : '#059669'};color:#FFFFFF;border:1.5px solid #FFFFFF;border-radius:999px;padding:2px 8px;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.22);">${ENTITY_COLORS[a.entidad]?.glyph || '🚨'} #${escapeHtml(a.codigo)}</div>`,
        });
        const m = L.marker([a.lat, a.lng], { icon: badgeIcon }).addTo(layer);
        m.on('click', () => onSelectAlert?.(a.codigo));
      });

    if (hasUnit) {
      const unitIcon = L.divIcon({
        className: 'emergency-unit-pin',
        iconSize: [150, 36],
        iconAnchor: [75, 18],
        html: `<div style="display:inline-flex;align-items:center;gap:5px;background:${entityStyle.bg};color:#FFFFFF;border:2px solid #FFFFFF;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:900;box-shadow:0 4px 12px rgba(0,0,0,0.28);white-space:nowrap;">${entityStyle.glyph} A · ${escapeHtml(entityStyle.short)}</div>`,
      });
      L.marker([unitLat, unitLng], { icon: unitIcon }).bindPopup(escapeHtml(unitLabel)).addTo(layer);

      if (showRoute) {
        const drawRoute = (pts: Array<[number, number]>, km: number, etaMin: number) => {
          if (cancelled) return;
          L.polyline(pts, { color: '#FFFFFF', weight: 9, opacity: 0.92 }).addTo(layer);
          L.polyline(pts, { color: entityStyle.bg, weight: 5, opacity: 0.96 }).addTo(layer);
          try {
            map.fitBounds(L.latLngBounds(pts), { padding: [46, 46], maxZoom: 16 });
          } catch {
            // ignore
          }
          onRouteMetrics?.({ km, etaMin, source: 'gps' });
        };

        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${unitLng},${unitLat};${emergencyLng},${emergencyLat}?overview=full&geometries=geojson`;
        fetch(osrmUrl)
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (cancelled) return;
            const route = data?.routes?.[0];
            const coords = route?.geometry?.coordinates as Array<[number, number]> | undefined;
            if (Array.isArray(coords) && coords.length >= 2) {
              const pts = coords.map(([lng, lat]) => [lat, lng] as [number, number]);
              const km = Number(Math.max(0.1, (route.distance || 800) / 1000).toFixed(2));
              const etaMin = Math.max(1, Math.round((route.duration || km * 150) / 60));
              drawRoute(pts, km, etaMin);
              return;
            }
            const km = Number(
              Math.max(0.15, haversineKm(unitLat, unitLng, emergencyLat, emergencyLng)).toFixed(2)
            );
            drawRoute(
              buildEmergencyGridFallback(unitLat, unitLng, emergencyLat, emergencyLng),
              km,
              Math.max(1, Math.round(km * 2.4 + 1))
            );
          })
          .catch(() => {
            if (cancelled) return;
            const km = Number(
              Math.max(0.15, haversineKm(unitLat, unitLng, emergencyLat, emergencyLng)).toFixed(2)
            );
            drawRoute(
              buildEmergencyGridFallback(unitLat, unitLng, emergencyLat, emergencyLng),
              km,
              Math.max(1, Math.round(km * 2.4 + 1))
            );
          });
      }
    } else {
      map.setView([emergencyLat, emergencyLng], 15);
    }

    return () => {
      cancelled = true;
    };
  }, [
    hasUnit,
    unitLat,
    unitLng,
    unitLabel,
    entityStyle.bg,
    entityStyle.glyph,
    entityStyle.short,
    emergencyLat,
    emergencyLng,
    emergencyLabel,
    showRoute,
    alerts,
    selectedCodigo,
    onSelectAlert,
    onRouteMetrics,
  ]);

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full z-0" />
      <button
        type="button"
        onClick={() => setSatelliteMode((v) => !v)}
        className="absolute bottom-2.5 right-2.5 z-10 px-2.5 py-1.5 rounded-xl bg-white/95 dark:bg-[#141E16]/95 border border-[#E2D9C6] dark:border-[#C8AE5E]/30 text-[10px] font-bold text-[#041E42] dark:text-[#F5F2E9] shadow-xs inline-flex items-center gap-1"
      >
        <Layers className="w-3 h-3" />
        <span>{satelliteMode ? 'Mapa Claro' : 'Satélite'}</span>
      </button>
    </div>
  );
};

export const EmergencyGoogleMap: React.FC<EmergencyGoogleMapProps> = (props) => {
  const {
    unitLat,
    unitLng,
    unitLabel = 'Unidad en Ruta',
    unitEntity = 'SAMU',
    emergencyLat,
    emergencyLng,
    emergencyLabel,
    showRoute = true,
    heightClass = 'h-[270px] sm:h-[320px]',
  } = props;

  const [googleFailed, setGoogleFailed] = useState(false);

  useEffect(() => {
    const onQuota = () => setGoogleFailed(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const canUseGoogleSdk = Boolean(MAPS_API_KEY) && !googleFailed;
  const hasUnit =
    typeof unitLat === 'number' &&
    Number.isFinite(unitLat) &&
    typeof unitLng === 'number' &&
    Number.isFinite(unitLng);

  const googleMapsExternalUrl = hasUnit
    ? `https://www.google.com/maps/dir/?api=1&origin=${unitLat},${unitLng}&destination=${emergencyLat},${emergencyLng}&travelmode=driving`
    : `https://www.google.com/maps/search/?api=1&query=${emergencyLat},${emergencyLng}`;

  const entityStyle = ENTITY_COLORS[unitEntity] || ENTITY_COLORS.SAMU;

  return (
    <div className="space-y-2">
      <div
        className={`relative isolate z-0 w-full ${heightClass} rounded-2xl overflow-hidden border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#141E16] shadow-xs`}
        style={{ minHeight: '240px' }}
      >
        {canUseGoogleSdk ? (
          <APIProvider apiKey={MAPS_API_KEY} language="es" region="PE" libraries={['routes', 'marker']}>
            <GoogleMapInner
              {...props}
              showRoute={showRoute}
              onStatusFail={() => setGoogleFailed(true)}
            />
          </APIProvider>
        ) : (
          <EmergencyLeafletFallback {...props} showRoute={showRoute} />
        )}

        <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5">
          <span className="px-2.5 py-1 rounded-full bg-white/95 dark:bg-[#141E16]/95 backdrop-blur text-[10px] font-bold text-[#041E42] dark:text-[#F5F2E9] border border-[#E2D9C6] dark:border-[#C8AE5E]/30 shadow-xs flex items-center gap-1">
            <Navigation className="w-3 h-3 text-[#16A34A] dark:text-[#4ADE80]" />
            <span>
              {canUseGoogleSdk
                ? `Google Maps · ${entityStyle.glyph} A → 🚨 B`
                : `Ruta GPS en Vivo · ${entityStyle.glyph} A → 🚨 B`}
            </span>
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 text-[#4F5B69] dark:text-[#B8B2A4] font-mono-tabular">
          <MapPin className="w-3.5 h-3.5 text-[#E11D48] shrink-0" />
          <span>
            Auxiliado ({emergencyLabel}): {emergencyLat.toFixed(5)}, {emergencyLng.toFixed(5)}
          </span>
        </div>

        <a
          href={googleMapsExternalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF7F0] dark:bg-[#18241A] border border-[#1D56F0]/35 dark:border-[#C8AE5E]/35 text-[#1D56F0] dark:text-[#C8AE5E] hover:bg-[#EFE9DA] dark:hover:bg-[#1F2D21] font-bold transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>{hasUnit ? 'Ver ruta A→B en Google Maps' : 'Abrir ubicación en Google Maps'}</span>
        </a>
      </div>
    </div>
  );
};
