import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  APILoadingStatus,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertCircle,
  Bus,
  Calendar,
  CarFront,
  CheckCircle2,
  Clock,
  Compass,
  Crosshair,
  Hotel,
  Layers,
  MapPin,
  Navigation,
  Radar,
  SlidersHorizontal,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import {
  AERIAL_DATE_OPTIONS,
  AERIAL_RADIUS_OPTIONS_KM,
  AERIAL_SHIFT_OPTIONS,
  AERIAL_TYPE_FILTER_LABELS,
  filterAndSortReservableUnits,
  findNearbyAvailableAlternatives,
  type AerialTypeFilter,
  type FilteredReservableRow,
} from '../lib/reservableUnits.ts';
import type {
  ReservableDateKey,
  ReservableShiftKey,
  ReservableUnit,
  ReservableUnitType,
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
  radiusKm: number;
  onChangeRadiusKm: (km: number) => void;
  dateFilter: ReservableDateKey;
  onChangeDateFilter: (next: ReservableDateKey) => void;
  shiftFilter: ReservableShiftKey;
  onChangeShiftFilter: (next: ReservableShiftKey) => void;
  onOpenUnitModal: (unit: ReservableUnit) => void;
  embedded?: boolean;
}

function formatUnitPinPrice(unit: ReservableUnit): string {
  if (!unit.isAvailable) return 'Sin cupo';
  if (unit.priceFrom <= 0) return 'Ver carta';
  return `S/ ${unit.priceFrom}`;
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
  if (radiusKm <= 10) return 12;
  return 11;
}

const GoogleAerialScene: React.FC<{
  units: FilteredReservableRow[];
  userLat: number;
  userLng: number;
  radiusKm: number;
  selectedId: string | null;
  skyTilt: boolean;
  satelliteLayer: boolean;
  onSelectUnit: (unit: ReservableUnit) => void;
}> = ({
  units,
  userLat,
  userLng,
  radiusKm,
  selectedId,
  skyTilt,
  satelliteLayer,
  onSelectUnit,
}) => {
  const map = useMap();
  const circleRef = useRef<{
    setCenter: (center: { lat: number; lng: number }) => void;
    setRadius: (radius: number) => void;
    setMap: (m: unknown) => void;
  } | null>(null);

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
    map.setHeading(skyTilt ? 18 : 0);
    map.setZoom(zoomForRadiusKm(radiusKm));
    map.panTo({ lat: userLat, lng: userLng });
  }, [map, skyTilt, radiusKm, userLat, userLng]);

  useEffect(() => {
    if (!map || !selectedId) return;
    const hit = units.find((r) => r.unit.id === selectedId);
    if (hit) {
      map.panTo({ lat: hit.unit.lat, lng: hit.unit.lng });
    }
  }, [map, selectedId, units]);

  return (
    <GoogleMap
      defaultCenter={{ lat: userLat, lng: userLng }}
      defaultZoom={zoomForRadiusKm(radiusKm)}
      mapId="DEMO_MAP_ID"
      mapTypeId={satelliteLayer ? 'hybrid' : 'roadmap'}
      tilt={skyTilt ? 45 : 0}
      heading={skyTilt ? 18 : 0}
      gestureHandling="greedy"
      disableDefaultUI={false}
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

      {units.map(({ unit }) => {
        const isSel = selectedId === unit.id;
        return (
          <AdvancedMarker
            key={unit.id}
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
                {formatUnitPinPrice(unit)}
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
  skyTilt: boolean;
  satelliteLayer: boolean;
  onSelectUnit: (unit: ReservableUnit) => void;
}> = ({
  units,
  userLat,
  userLng,
  radiusKm,
  selectedId,
  skyTilt,
  satelliteLayer,
  onSelectUnit,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const labelLayerRef = useRef<L.TileLayer | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectUnit);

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
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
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
        'https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png',
        { maxZoom: 19, opacity: 0.9 }
      ).addTo(map);
    } else {
      tileLayerRef.current = L.tileLayer(
        'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
        { maxZoom: 19 }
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

    // Marcador GPS Usuario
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

    // Marcadores de Unidades / Hoteles / Servicios
    units.forEach(({ unit }) => {
      const isSelected = selectedId === unit.id;
      const bg = !unit.isAvailable ? '#E11D48' : isSelected ? '#F6C700' : '#16A34A';
      const fg = unit.isAvailable && isSelected ? '#041E42' : '#FFFFFF';
      const border = isSelected ? '#041E42' : '#FFFFFF';
      const pulseHtml = unit.isAvailable
        ? `<span style="position:absolute;inset:-5px;border-radius:16px;background:rgba(22,163,74,0.36);animation:chuspa-pulse-ring 2.1s infinite;pointer-events:none;"></span>`
        : '';
      const shortPrice = formatUnitPinPrice(unit);
      const pinIcon = L.divIcon({
        className: 'cusco-leaflet-pin',
        iconSize: [122, 42],
        iconAnchor: [61, 21],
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
  }, [units, userLat, userLng, selectedId]);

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
                transform: 'rotateX(22deg) scale(1.16)',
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
  const [authFailed, setAuthFailed] = useState(false);

  useEffect(() => {
    const win = window as unknown as { gm_authFailure?: () => void };
    const prev = win.gm_authFailure;
    win.gm_authFailure = () => {
      setAuthFailed(true);
      prev?.();
    };
    return () => {
      win.gm_authFailure = prev;
    };
  }, []);

  const ready =
    Boolean(apiKey) &&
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
  radiusKm,
  onChangeRadiusKm,
  dateFilter,
  onChangeDateFilter,
  shiftFilter,
  onChangeShiftFilter,
  onOpenUnitModal,
  embedded = false,
}) => {
  const [skyTilt, setSkyTilt] = useState(true);
  const [satelliteLayer, setSatelliteLayer] = useState(true);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);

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
      }),
    [units, userLat, userLng, radiusKm, typeFilter, dateFilter, shiftFilter]
  );

  const selectedRow = useMemo(
    () => filteredRows.find((r) => r.unit.id === selectedUnitId) || null,
    [filteredRows, selectedUnitId]
  );

  const nearbyAlternatives = useMemo(() => {
    if (!selectedRow || selectedRow.unit.isAvailable) return [];
    return findNearbyAvailableAlternatives(selectedRow.unit, units, Math.max(radiusKm, 25));
  }, [selectedRow, units, radiusKm]);

  const availableCount = useMemo(
    () => filteredRows.filter((r) => r.unit.isAvailable).length,
    [filteredRows]
  );

  const handlePinSelect = (unit: ReservableUnit) => {
    setSelectedUnitId(unit.id);
    if (unit.isAvailable) {
      onOpenUnitModal(unit);
    }
  };

  const mapContent = (
    <div className="relative h-[430px] sm:h-[500px] rounded-2xl overflow-hidden border border-[#C8AE5E]/40 dark:border-[#C8AE5E]/35 shadow-xl bg-[#0E150F]">
      {MAPS_API_KEY ? (
        <APIProvider apiKey={MAPS_API_KEY}>
          <GoogleApiWrapper apiKey={MAPS_API_KEY}>
            {(googleReady) =>
              googleReady ? (
                <GoogleAerialScene
                  units={filteredRows}
                  userLat={userLat}
                  userLng={userLng}
                  radiusKm={radiusKm}
                  selectedId={selectedUnitId}
                  skyTilt={skyTilt}
                  satelliteLayer={satelliteLayer}
                  onSelectUnit={handlePinSelect}
                />
              ) : (
                <LeafletAerialScene
                  units={filteredRows}
                  userLat={userLat}
                  userLng={userLng}
                  radiusKm={radiusKm}
                  selectedId={selectedUnitId}
                  skyTilt={skyTilt}
                  satelliteLayer={satelliteLayer}
                  onSelectUnit={handlePinSelect}
                />
              )
            }
          </GoogleApiWrapper>
        </APIProvider>
      ) : (
        <LeafletAerialScene
          units={filteredRows}
          userLat={userLat}
          userLng={userLng}
          radiusKm={radiusKm}
          selectedId={selectedUnitId}
          skyTilt={skyTilt}
          satelliteLayer={satelliteLayer}
          onSelectUnit={handlePinSelect}
        />
      )}

      {/* HUD Superior Izquierdo */}
      <div className="pointer-events-none absolute top-3 left-3 z-[420] flex flex-wrap items-center gap-1.5 max-w-[75%]">
        <div className="px-3 py-1.5 rounded-xl bg-[#041E42]/90 dark:bg-[#0E150F]/92 border border-[#F6C700]/45 text-[#FAF7F0] text-[11px] font-bold flex items-center gap-1.5 shadow-lg backdrop-blur-md">
          <Radar className="w-3.5 h-3.5 text-[#F6C700] shrink-0" />
          <span>Sky View · Radio {radiusKm} km</span>
          <span className="text-[#F6C700] font-mono-tabular">
            · {availableCount}/{filteredRows.length} disp.
          </span>
        </div>
      </div>

      {/* Controles Flotantes Superior Derecho */}
      <div className="absolute top-3 right-3 z-[420] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => setSkyTilt((v) => !v)}
          className={`min-h-[38px] px-3 rounded-xl border text-[11px] font-extrabold flex items-center gap-1.5 shadow-lg backdrop-blur-md transition-colors ${
            skyTilt
              ? 'bg-[#041E42]/92 border-[#F6C700]/60 text-[#F6C700]'
              : 'bg-white/95 dark:bg-[#141E16]/95 border-[#E2D9C6] dark:border-[#C8AE5E]/30 text-[#041E42] dark:text-[#F5F2E9]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{skyTilt ? 'Sky 45°' : 'Cenital 2D'}</span>
        </button>

        <button
          type="button"
          onClick={() => setSatelliteLayer((v) => !v)}
          className="min-h-[38px] px-3 rounded-xl bg-white/95 dark:bg-[#141E16]/95 border border-[#E2D9C6] dark:border-[#C8AE5E]/30 text-[#041E42] dark:text-[#F5F2E9] text-[11px] font-bold flex items-center gap-1.5 shadow-lg backdrop-blur-md"
        >
          <Layers className="w-3.5 h-3.5 text-[#8C7330] dark:text-[#C8AE5E]" />
          <span>{satelliteLayer ? 'Satélite' : 'Vector'}</span>
        </button>

        {onRequestGps && (
          <button
            type="button"
            onClick={onRequestGps}
            className={`min-h-[38px] px-3 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 shadow-lg backdrop-blur-md ${
              gpsLive
                ? 'bg-[#1D56F0] border-[#93C5FD] text-white'
                : 'bg-white/95 dark:bg-[#141E16]/95 border-[#E2D9C6] dark:border-[#C8AE5E]/30 text-[#041E42] dark:text-[#F5F2E9]'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{gpsLive ? 'GPS Vivo' : 'Mi GPS'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setMobileControlsOpen((v) => !v)}
          className="lg:hidden min-h-[38px] px-3 rounded-xl bg-[#F6C700] border border-[#D9B000] text-[#041E42] text-[11px] font-extrabold flex items-center gap-1.5 shadow-lg"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Filtros · {radiusKm} km</span>
        </button>
      </div>

      {/* Leyenda inferior izquierda */}
      <div className="hidden sm:flex absolute bottom-3 left-3 z-[420] items-center gap-3 rounded-xl bg-white/95 dark:bg-[#141E16]/95 border border-[#E2D9C6] dark:border-[#C8AE5E]/30 px-3 py-2 text-[11px] font-bold shadow-lg backdrop-blur-md">
        <span className="flex items-center gap-1.5 text-[#15803D] dark:text-[#4ADE80]">
          <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A] animate-pulse" /> Disponible
        </span>
        <span className="flex items-center gap-1.5 text-[#E11D48] dark:text-[#FB7185]">
          <span className="w-2.5 h-2.5 rounded-full bg-[#E11D48]" /> Sin cupo
        </span>
      </div>

      {/* Tarjeta flotante cuando el cliente toca un Pin NO disponible (Rojo) */}
      {selectedRow && !selectedRow.unit.isAvailable && (
        <div className="absolute bottom-3 left-3 right-3 sm:left-auto sm:right-3 sm:max-w-sm z-[430] rounded-2xl bg-white/97 dark:bg-[#141E16]/97 border-2 border-[#E11D48] p-4 shadow-2xl space-y-3 backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[#E11D48] dark:text-[#FB7185] text-[11px] font-extrabold uppercase tracking-wider">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Unidad sin disponibilidad</span>
              </div>
              <p className="font-display text-base font-bold text-[#041E42] dark:text-[#F5F2E9] truncate mt-0.5">
                {selectedRow.unit.name}
              </p>
              <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4] mt-0.5">
                {selectedRow.unit.unavailableReason ||
                  'Cupos completados para el turno seleccionado.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedUnitId(null)}
              aria-label="Cerrar aviso"
              className="min-h-[36px] min-w-[36px] rounded-lg border border-[#E2D9C6] dark:border-white/15 flex items-center justify-center text-[#4F5B69] dark:text-[#C8CFC4]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {nearbyAlternatives.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[#E2D9C6] dark:border-[#C8AE5E]/20">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#15803D] dark:text-[#4ADE80]">
                Alternativas cercanas disponibles:
              </p>
              <div className="space-y-1.5">
                {nearbyAlternatives.map((alt) => (
                  <button
                    key={alt.unit.id}
                    type="button"
                    onClick={() => {
                      setSelectedUnitId(alt.unit.id);
                      if (alt.distanceKm > radiusKm) {
                        const nextR =
                          AERIAL_RADIUS_OPTIONS_KM.find((r) => r >= alt.distanceKm) || 25;
                        onChangeRadiusKm(nextR);
                      }
                      onOpenUnitModal(alt.unit);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-500/35 bg-emerald-50/80 dark:bg-emerald-950/35 hover:bg-emerald-100 dark:hover:bg-emerald-900/45 flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                        {alt.unit.name}
                      </p>
                      <p className="text-[11px] text-[#4F5B69] dark:text-[#C8CFC4] font-mono-tabular">
                        {alt.distanceKm.toFixed(1)} km · {alt.remainingUnitsLabel}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[#16A34A] text-white text-[11px] font-extrabold font-mono-tabular shrink-0">
                      {formatUnitPinPrice(alt.unit)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <section className="space-y-5">
      {/* Cabecera Táctica Luxury Andino */}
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
                Toca cualquier pin verde pulsante (Sprinter, H1, Staria, Bus, Hotel o Tour) para abrir su croquis de asientos, habitaciones o turnos y reservar al instante.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E]">
              <Radar className="w-4 h-4 text-[#16A34A] shrink-0" />
              <span>
                Toca cualquier pin verde pulsante en el radar Sky View para ver y reservar al instante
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
                  className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-extrabold transition-all whitespace-nowrap ${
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

        {/* Cuerpo Principal: Panel Lateral de Control (Radio / Fecha / Turno) + Mapa Sky View */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Control Lateral (visible siempre en desktop, toggle en móvil) */}
          <aside
            className={`${
              mobileControlsOpen ? 'block' : 'hidden lg:block'
            } lg:col-span-3 rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#141E16] p-4 space-y-5`}
          >
            {/* Control de Radio en km */}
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
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 gap-1.5">
                {AERIAL_RADIUS_OPTIONS_KM.map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => onChangeRadiusKm(km)}
                    className={`min-h-[42px] rounded-xl border font-mono-tabular text-xs font-extrabold transition-all ${
                      radiusKm === km
                        ? 'bg-[#F6C700] border-[#D9B000] text-[#041E42] shadow-xs'
                        : 'bg-white dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15 text-[#4F5B69] dark:text-[#D5D1C5] hover:border-[#041E42]'
                    }`}
                  >
                    {km} km
                  </button>
                ))}
              </div>
            </div>

            {/* Selector de Fecha */}
            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Fecha de viaje / estadía
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {AERIAL_DATE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onChangeDateFilter(opt.key)}
                    className={`min-h-[42px] px-2 rounded-xl border text-xs font-bold transition-all ${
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

            {/* Selector de Turno / Horario */}
            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#8C7330] dark:text-[#C8AE5E] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Turno de salida
              </span>
              <div className="space-y-1.5">
                {AERIAL_SHIFT_OPTIONS.map((sh) => (
                  <button
                    key={sh.key}
                    type="button"
                    onClick={() => onChangeShiftFilter(sh.key)}
                    className={`w-full min-h-[40px] px-3 rounded-xl border text-left text-xs font-bold flex items-center justify-between transition-all ${
                      shiftFilter === sh.key
                        ? 'bg-[#041E42] border-[#041E42] text-[#F6C700] dark:bg-[#A6904B] dark:border-[#C8AE5E] dark:text-white'
                        : 'bg-white dark:bg-[#1B271D] border-[#D5CBB8] dark:border-white/15 text-[#4F5B69] dark:text-[#D5D1C5] hover:border-[#C8AE5E]'
                    }`}
                  >
                    <span>{sh.label}</span>
                    {shiftFilter === sh.key && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Viewport Mapa Aéreo */}
          <div className="lg:col-span-9">{mapContent}</div>
        </div>

        {/* Tabla / Lista Comparativa Inferior sincronizada con el radio actual */}
        <div className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#041E42] dark:text-[#F5F2E9]">
                Recursos sincronizados dentro de {radiusKm} km ({filteredRows.length})
              </h3>
              <p className="text-xs text-[#4F5B69] dark:text-[#C8CFC4]">
                Ordenados por disponibilidad y cercanía · Haz clic en una fila para enfocar el pin en el mapa aéreo.
              </p>
            </div>
            {radiusKm < 25 && (
              <button
                type="button"
                onClick={() => onChangeRadiusKm(25)}
                className="min-h-[38px] px-3 rounded-xl border border-[#C8AE5E]/50 text-xs font-bold text-[#8C7330] dark:text-[#C8AE5E] hover:bg-[#FAF7F0] dark:hover:bg-[#1B271D]"
              >
                Ampliar a 25 km (Valle Sagrado)
              </button>
            )}
          </div>

          {filteredRows.length === 0 ? (
            <div className="rounded-2xl border border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#141E16] p-6 text-center space-y-2.5">
              <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9]">
                No hay unidades en {radiusKm} km con los filtros seleccionados.
              </p>
              <button
                type="button"
                onClick={() => {
                  onChangeTypeFilter('all');
                  onChangeShiftFilter('all');
                  onChangeRadiusKm(25);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#F6C700] text-[#041E42] text-xs font-extrabold chuspa-tactile-btn"
              >
                Ver todos en radio 25 km
              </button>
            </div>
          ) : (
            <>
              {/* Vista Tabla Escritorio */}
              <div className="hidden md:block overflow-x-auto glass-table-wrap">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2D9C6] dark:border-[#C8AE5E]/20 text-[11px] uppercase tracking-wider text-[#8C7330] dark:text-[#C8AE5E]">
                      <th className="py-3 px-4 font-extrabold">Unidad / Recurso</th>
                      <th className="py-3 px-4 font-extrabold">Tipo &amp; Capacidad</th>
                      <th className="py-3 px-4 font-extrabold">Distancia</th>
                      <th className="py-3 px-4 font-extrabold">Tarifa Ref.</th>
                      <th className="py-3 px-4 font-extrabold">Estado</th>
                      <th className="py-3 px-4 font-extrabold text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE9DA] dark:divide-white/10 text-xs">
                    {filteredRows.map(({ unit, distanceKm, remainingUnitsLabel }) => {
                      const isSel = selectedUnitId === unit.id;
                      return (
                        <tr
                          key={unit.id}
                          onClick={() => setSelectedUnitId(unit.id)}
                          className={`cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-[#FFFDF2] dark:bg-[#1F2D21]'
                              : 'hover:bg-[#FAF7F0] dark:hover:bg-[#1B271D]'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                  unit.isAvailable
                                    ? 'bg-emerald-500/15 text-[#15803D] dark:text-[#4ADE80]'
                                    : 'bg-rose-500/15 text-[#E11D48] dark:text-[#FB7185]'
                                }`}
                              >
                                <UnitTypeIcon type={unit.type} className="w-4 h-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                                  {unit.name}
                                </p>
                                <p className="text-[11px] text-[#4F5B69] dark:text-[#B9C4BA] truncate">
                                  {unit.businessName || 'La Chuspa Cusco'} · {unit.zone || 'Cusco'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#041E42] dark:text-[#F5F2E9]">
                              {unitTypeBadgeLabel(unit.type)}
                            </p>
                            <p className="font-mono-tabular text-[11px] text-[#4F5B69] dark:text-[#B9C4BA]">
                              {remainingUnitsLabel}
                            </p>
                          </td>
                          <td className="py-3 px-4 font-mono-tabular font-bold text-[#041E42] dark:text-[#F5F2E9]">
                            {distanceKm.toFixed(1)} km
                          </td>
                          <td className="py-3 px-4 font-mono-tabular font-black text-[#041E42] dark:text-[#F6C700]">
                            {formatUnitTablePrice(unit)}
                          </td>
                          <td className="py-3 px-4">
                            {unit.isAvailable ? (
                              <span className="glass-badge glass-badge-success">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Disponible
                              </span>
                            ) : (
                              <span className="glass-badge glass-badge-danger">
                                <AlertCircle className="w-3.5 h-3.5" />
                                Sin cupo
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedUnitId(unit.id);
                                if (unit.isAvailable) {
                                  onOpenUnitModal(unit);
                                }
                              }}
                              className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 chuspa-tactile-btn ${
                                unit.isAvailable
                                  ? 'bg-[#F6C700] hover:bg-[#E4B800] border border-[#D9B000] text-[#041E42]'
                                  : 'bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/40 text-[#E11D48] dark:text-[#FB7185]'
                              }`}
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              <span>{unit.isAvailable ? 'Ver / Reservar' : 'Ver motivo'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Vista Tarjetas Móvil */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:hidden">
                {filteredRows.map(({ unit, distanceKm, remainingUnitsLabel }) => (
                  <div
                    key={unit.id}
                    onClick={() => setSelectedUnitId(unit.id)}
                    className={`rounded-2xl border p-4 space-y-3 transition-all ${
                      selectedUnitId === unit.id
                        ? 'border-[#041E42] dark:border-[#C8AE5E] bg-[#FFFDF2] dark:bg-[#1F2D21]'
                        : 'border-[#E2D9C6] dark:border-[#C8AE5E]/25 bg-[#FAF7F0] dark:bg-[#141E16]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            unit.isAvailable
                              ? 'bg-emerald-500/15 text-[#15803D] dark:text-[#4ADE80]'
                              : 'bg-rose-500/15 text-[#E11D48] dark:text-[#FB7185]'
                          }`}
                        >
                          <UnitTypeIcon type={unit.type} className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#041E42] dark:text-[#F5F2E9] truncate">
                            {unit.name}
                          </p>
                          <p className="text-[11px] text-[#4F5B69] dark:text-[#B9C4BA] truncate">
                            {unitTypeBadgeLabel(unit.type)} · {remainingUnitsLabel}
                          </p>
                        </div>
                      </div>
                      {unit.isAvailable ? (
                        <span className="glass-badge glass-badge-success shrink-0">Disponible</span>
                      ) : (
                        <span className="glass-badge glass-badge-danger shrink-0">Sin cupo</span>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#E2D9C6] dark:border-white/10">
                      <div className="flex items-center gap-3 text-xs font-mono-tabular">
                        <span className="text-[#4F5B69] dark:text-[#C8CFC4] flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {distanceKm.toFixed(1)} km
                        </span>
                        <span className="font-black text-[#041E42] dark:text-[#F6C700]">
                          {formatUnitTablePrice(unit)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedUnitId(unit.id);
                          if (unit.isAvailable) {
                            onOpenUnitModal(unit);
                          }
                        }}
                        className={`min-h-[44px] px-4 rounded-xl text-xs font-extrabold chuspa-tactile-btn ${
                          unit.isAvailable
                            ? 'bg-[#F6C700] border border-[#D9B000] text-[#041E42]'
                            : 'bg-rose-50 dark:bg-rose-950/40 border border-rose-300 text-[#E11D48]'
                        }`}
                      >
                        {unit.isAvailable ? 'Ver / Reservar' : 'Alternativas'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
