export interface TravelIdeaSeed {
  id: string;
  titulo: string;
  subtitulo: string;
  categoria: 'CLÁSICO' | 'TREKKING' | 'CULTURAL' | 'LUJO';
  dias: number;
  destinos: string[];
  precio_desde_centavos: number;
  imagen: string;
  rating: number;
  resumen: string;
  altitud_max_m: number;
  default_stop_ids: string[];
  default_activity_ids: string[];
}

export interface TravelDestinationStopSeed {
  id: string;
  nombre: string;
  zona: string;
  altitud_m: number;
  lat: number;
  lng: number;
  imagen: string;
  aeropuerto_cercano: string;
  noches_sugeridas: number;
  noche_hotel_centavos: number;
  descripcion: string;
  rutas_sugeridas: Array<{ id: string; titulo: string; detalle: string; precio_centavos: number }>;
}

export interface TravelActivitySeed {
  id: string;
  titulo: string;
  operador: string;
  negocio_codigo: string;
  destino_id: string;
  duracion: string;
  altitud_m: number;
  precio_pp_centavos: number;
  descripcion: string;
  requiere_aclimatacion?: boolean;
}

export const SOROCHE_KIT_PRICE_CENTAVOS = 8500;
export const AIRPORT_TRANSFER_LEG_CENTAVOS = 4500;
export const RESIDENT_DISCOUNT_RATE = 0.12;

export const CUSCO_DESTINATIONS_SEED: TravelDestinationStopSeed[] = [
  {
    id: 'cusco-centro',
    nombre: 'Cusco Centro Histórico',
    zona: 'Plaza de Armas · San Blas',
    altitud_m: 3399,
    lat: -13.5167,
    lng: -71.9788,
    imagen: './assets/travel/cusco_sanblas.jpg',
    aeropuerto_cercano: 'Aeropuerto Intl. Alejandro Velasco Astete (CUZ) · 15 min',
    noches_sugeridas: 2,
    noche_hotel_centavos: 32000,
    descripcion:
      'Base imperial para aclimatación gradual, caminatas por Hatun Rumiyoc, San Blas y Sacsayhuamán.',
    rutas_sugeridas: [
      { id: 'rt-city', titulo: 'City Tour Cusco y Sacsayhuamán', detalle: 'Qorikancha + 4 parques arqueológicos', precio_centavos: 4500 },
      { id: 'rt-sanblas', titulo: 'San Blas Artesanal & Miradores', detalle: 'Caminata suave de primer día', precio_centavos: 3500 },
    ],
  },
  {
    id: 'valle-sagrado',
    nombre: 'Valle Sagrado · Urubamba',
    zona: 'Pisac · Ollantaytambo · Maras',
    altitud_m: 2870,
    lat: -13.3045,
    lng: -72.1162,
    imagen: './assets/travel/valle_sagrado.jpg',
    aeropuerto_cercano: 'Estación Ollantaytambo (Inca Rail / PeruRail) · 22 min',
    noches_sugeridas: 1,
    noche_hotel_centavos: 36000,
    descripcion:
      'Menor altitud que la ciudad del Cusco (2,870 m): ideal para dormir la primera noche y aclimatarse sin soroche.',
    rutas_sugeridas: [
      { id: 'rt-valle', titulo: 'Valle Sagrado VIP + Almuerzo', detalle: 'Pisac, Urubamba y Ollantaytambo', precio_centavos: 18000 },
      { id: 'rt-maras', titulo: 'Salineras de Maras & Moray', detalle: 'Andenes circulares incas y sal artesanal', precio_centavos: 11000 },
    ],
  },
  {
    id: 'machu-picchu',
    nombre: 'Aguas Calientes · Machu Picchu',
    zona: 'Machupicchu Pueblo · Llaqta',
    altitud_m: 2430,
    lat: -13.1631,
    lng: -72.5450,
    imagen: './assets/travel/machu_picchu_hero.jpg',
    aeropuerto_cercano: 'Estación Machu Picchu Pueblo · Tren Vistadome 360°',
    noches_sugeridas: 1,
    noche_hotel_centavos: 42000,
    descripcion:
      'Santuario Histórico en ceja de selva a 2,430 m con circuito oficial guiado y tren panorámico.',
    rutas_sugeridas: [
      { id: 'rt-mp-tren', titulo: 'Machu Picchu Clásico + Tren Panorámico', detalle: 'Circuito 2 + bus Consettur + guía oficial', precio_centavos: 95000 },
      { id: 'rt-huayna', titulo: 'Ascenso Montaña Huayna Picchu', detalle: 'Cupo matutino verificado', precio_centavos: 21000 },
    ],
  },
  {
    id: 'humantay',
    nombre: 'Laguna Humantay · Soraypampa',
    zona: 'Mollepata · Cordillera Vilcabamba',
    altitud_m: 4200,
    lat: -13.3469,
    lng: -72.5701,
    imagen: './assets/travel/laguna_humantay.jpg',
    aeropuerto_cercano: 'Partida vial desde Cusco (04:30 AM) · 3 h',
    noches_sugeridas: 0,
    noche_hotel_centavos: 24000,
    descripcion:
      'Laguna glaciar turquesa a 4,200 m s. n. m. Requiere al menos 1 día previo en altura y buena hidratación.',
    rutas_sugeridas: [
      { id: 'rt-humantay', titulo: 'Laguna Humantay Full Day con desayuno', detalle: 'Transporte turístico + bastones + oxígeno', precio_centavos: 13000 },
    ],
  },
  {
    id: 'vinicunca',
    nombre: 'Montaña de 7 Colores · Vinicunca',
    zona: 'Cusipata · Ausangate',
    altitud_m: 5020,
    lat: -13.8694,
    lng: -71.3031,
    imagen: './assets/travel/vinicunca_rainbow.jpg',
    aeropuerto_cercano: 'Ruta Sur Cusipata desde Cusco · 3 h 15 min',
    noches_sugeridas: 0,
    noche_hotel_centavos: 22000,
    descripcion:
      'Cumbre arcoíris a 5,020 m. Recomendamos pasar mínimo 2 días en Cusco o Valle Sagrado antes de ascender.',
    rutas_sugeridas: [
      { id: 'rt-vinicunca', titulo: 'Vinicunca 7 Colores + Desayuno Andino', detalle: 'Oxígeno en ruta + guía de alta montaña', precio_centavos: 14000 },
    ],
  },
];

export const CUSCO_ACTIVITIES_SEED: TravelActivitySeed[] = [
  {
    id: 'act-city-sacsayhuaman',
    titulo: 'City tour Cusco y Sacsayhuamán',
    operador: 'Andes Heritage Concierge',
    negocio_codigo: 'NEG-TU-02',
    destino_id: 'cusco-centro',
    duracion: 'Medio día',
    altitud_m: 3500,
    precio_pp_centavos: 4500,
    descripcion: 'Qorikancha, Sacsayhuamán, Qenqo, Puka Pukara y Tambomachay con guía oficial.',
  },
  {
    id: 'act-valle-sagrado-vip',
    titulo: 'Valle Sagrado de los Incas VIP',
    operador: 'Apu Salkantay Atelier',
    negocio_codigo: 'NEG-TU-01',
    destino_id: 'valle-sagrado',
    duracion: 'Día completo',
    altitud_m: 2900,
    precio_pp_centavos: 18000,
    descripcion: 'Pisac, almuerzo buffet en Urubamba, fortaleza de Ollantaytambo y textilería Chinchero.',
  },
  {
    id: 'act-machu-picchu-tren',
    titulo: 'Machu Picchu clásico, tren panorámico',
    operador: 'Apu Salkantay Atelier',
    negocio_codigo: 'NEG-TU-01',
    destino_id: 'machu-picchu',
    duracion: 'Día completo',
    altitud_m: 2430,
    precio_pp_centavos: 95000,
    descripcion: 'Tren panorámico ida y vuelta, bus de subida, boleto oficial y guiado de 2h30.',
  },
  {
    id: 'act-humantay',
    titulo: 'Laguna Humantay con desayuno',
    operador: 'Andes Heritage Concierge',
    negocio_codigo: 'NEG-TU-02',
    destino_id: 'humantay',
    duracion: 'Día completo',
    altitud_m: 4200,
    precio_pp_centavos: 13000,
    descripcion: 'Desayuno y almuerzo buffet en Mollepata, bastones de trekking y botiquín con oxígeno.',
    requiere_aclimatacion: true,
  },
  {
    id: 'act-vinicunca',
    titulo: 'Montaña de 7 Colores Vinicunca',
    operador: 'Apu Salkantay Atelier',
    negocio_codigo: 'NEG-TU-01',
    destino_id: 'vinicunca',
    duracion: 'Día completo',
    altitud_m: 5020,
    precio_pp_centavos: 14000,
    descripcion: 'Ruta rápida por Cusipata, desayuno caliente, guía bilingüe y balón de oxígeno.',
    requiere_aclimatacion: true,
  },
];

export const CUSCO_IDEAS_SEED: TravelIdeaSeed[] = [
  {
    id: 'idea-cusco-imperial-4d',
    titulo: 'Cusco Imperial & Machu Picchu Panorámico',
    subtitulo: 'Aclimatación inteligente + Tren Vistadome + Valle Sagrado',
    categoria: 'CLÁSICO',
    dias: 4,
    destinos: ['Cusco', 'Valle Sagrado', 'Machu Picchu'],
    precio_desde_centavos: 149000,
    imagen: './assets/travel/machu_picchu_hero.jpg',
    rating: 4.96,
    resumen: 'Itinerario diseñado por altitud progresiva para disfrutar Cusco sin soroche.',
    altitud_max_m: 3500,
    default_stop_ids: ['valle-sagrado', 'machu-picchu', 'cusco-centro'],
    default_activity_ids: ['act-city-sacsayhuaman', 'act-valle-sagrado-vip', 'act-machu-picchu-tren'],
  },
  {
    id: 'idea-trek-colores-5d',
    titulo: 'Expedición Humantay & 7 Colores + Machu Picchu',
    subtitulo: 'Alta montaña andina con noches previas de aclimatación',
    categoria: 'TREKKING',
    dias: 5,
    destinos: ['Cusco', 'Valle Sagrado', 'Machu Picchu', 'Humantay', 'Vinicunca'],
    precio_desde_centavos: 184000,
    imagen: './assets/travel/vinicunca_rainbow.jpg',
    rating: 4.92,
    resumen: 'Incluye laguna Humantay (4,200 m) y Vinicunca (5,020 m) con kit preventivo.',
    altitud_max_m: 5020,
    default_stop_ids: ['cusco-centro', 'valle-sagrado', 'machu-picchu', 'humantay', 'vinicunca'],
    default_activity_ids: ['act-city-sacsayhuaman', 'act-valle-sagrado-vip', 'act-machu-picchu-tren', 'act-vinicunca'],
  },
  {
    id: 'idea-valle-lujo-3d',
    titulo: 'Escapada Valle Sagrado & Moray Boutique',
    subtitulo: 'Dormir a 2,870 m entre andenes y salineras milenarias',
    categoria: 'CULTURAL',
    dias: 3,
    destinos: ['Valle Sagrado', 'Cusco'],
    precio_desde_centavos: 78000,
    imagen: './assets/travel/valle_sagrado.jpg',
    rating: 4.89,
    resumen: 'Ideal para familias y adultos mayores con poca exigencia física y baja altura.',
    altitud_max_m: 3500,
    default_stop_ids: ['valle-sagrado', 'cusco-centro'],
    default_activity_ids: ['act-city-sacsayhuaman', 'act-valle-sagrado-vip'],
  },
  {
    id: 'idea-humantay-sanblas-3d',
    titulo: 'San Blas Histórico & Laguna Glaciar Humantay',
    subtitulo: 'Gastronomía cusqueña + caminata glaciar con guía',
    categoria: 'LUJO',
    dias: 3,
    destinos: ['Cusco', 'Laguna Humantay'],
    precio_desde_centavos: 69000,
    imagen: './assets/travel/laguna_humantay.jpg',
    rating: 4.94,
    resumen: 'Combina calles coloniales de San Blas con el espejo turquesa del nevado Salkantay.',
    altitud_max_m: 4200,
    default_stop_ids: ['cusco-centro', 'humantay'],
    default_activity_ids: ['act-city-sacsayhuaman', 'act-humantay'],
  },
];

export interface TravelAuthoritativeCalculation {
  adults: number;
  extraAcclimNights: number;
  totalNights: number;
  totalDays: number;
  activitiesTotalCentavos: number;
  hotelTotalCentavos: number;
  transportTotalCentavos: number;
  sorocheKitCentavos: number;
  discountCentavos: number;
  totalCentavos: number;
  resolvedActivities: TravelActivitySeed[];
  resolvedStops: Array<{ stop: TravelDestinationStopSeed; nights: number; includeHotel: boolean }>;
}

export function computeTravelCompositorTotal(input: {
  adults: unknown;
  extra_acclim_nights?: unknown;
  include_transport?: unknown;
  include_hotel?: unknown;
  soroche_kit?: unknown;
  resident_discount?: unknown;
  selected_activity_ids?: unknown;
  stops?: unknown;
}): TravelAuthoritativeCalculation {
  const adults = Math.max(1, Math.min(12, Math.floor(Number(input.adults) || 2)));
  const extraAcclimNights = Math.max(0, Math.min(5, Math.floor(Number(input.extra_acclim_nights) || 0)));
  const includeTransport = input.include_transport !== false;
  const includeHotelAll = Boolean(input.include_hotel);
  const sorocheKit = Boolean(input.soroche_kit);
  const residentDiscount = Boolean(input.resident_discount);

  const actIds = Array.isArray(input.selected_activity_ids)
    ? Array.from(new Set(input.selected_activity_ids.map((x) => String(x || '').trim()).filter(Boolean)))
    : ['act-city-sacsayhuaman', 'act-valle-sagrado-vip', 'act-machu-picchu-tren'];

  const resolvedActivities = actIds
    .map((id) => CUSCO_ACTIVITIES_SEED.find((a) => a.id === id))
    .filter((a): a is TravelActivitySeed => Boolean(a));

  if (resolvedActivities.length === 0) {
    resolvedActivities.push(CUSCO_ACTIVITIES_SEED[0]);
  }

  const rawStops = Array.isArray(input.stops) ? input.stops : [];
  const resolvedStops: Array<{ stop: TravelDestinationStopSeed; nights: number; includeHotel: boolean }> = [];
  for (const s of rawStops) {
    if (!s || typeof s !== 'object') continue;
    const rec = s as { id?: unknown; nights?: unknown; include_hotel?: unknown };
    const found = CUSCO_DESTINATIONS_SEED.find((d) => d.id === String(rec.id || '').trim());
    if (!found) continue;
    const nights = Math.max(0, Math.min(7, Math.floor(Number(rec.nights) || 0)));
    resolvedStops.push({
      stop: found,
      nights,
      includeHotel: rec.include_hotel !== undefined ? Boolean(rec.include_hotel) : includeHotelAll,
    });
  }

  if (resolvedStops.length === 0) {
    resolvedStops.push(
      { stop: CUSCO_DESTINATIONS_SEED[1], nights: 1, includeHotel: includeHotelAll },
      { stop: CUSCO_DESTINATIONS_SEED[2], nights: 1, includeHotel: includeHotelAll },
      { stop: CUSCO_DESTINATIONS_SEED[0], nights: 2, includeHotel: includeHotelAll }
    );
  }

  const activitiesTotalCentavos = resolvedActivities.reduce(
    (sum, a) => sum + a.precio_pp_centavos * adults,
    0
  );

  // Habitaciones calculadas por ocupación doble (cada 2 viajeros = 1 habitación)
  const rooms = Math.max(1, Math.ceil(adults / 2));
  const stopHotelCentavos = resolvedStops.reduce(
    (sum, s) => sum + (s.includeHotel && s.nights > 0 ? s.stop.noche_hotel_centavos * s.nights * rooms : 0),
    0
  );
  const acclimNightCentavos = extraAcclimNights * 32000 * rooms;
  const hotelTotalCentavos = stopHotelCentavos + acclimNightCentavos;

  // Traslados llegada + salida aeropuerto Cusco (incluido si está activo el switch de transporte)
  const transportTotalCentavos = includeTransport ? AIRPORT_TRANSFER_LEG_CENTAVOS * 2 : 0;
  const sorocheKitCentavos = sorocheKit ? SOROCHE_KIT_PRICE_CENTAVOS : 0;

  const subtotalCentavos =
    activitiesTotalCentavos + hotelTotalCentavos + transportTotalCentavos + sorocheKitCentavos;
  const discountCentavos = residentDiscount ? Math.round(activitiesTotalCentavos * RESIDENT_DISCOUNT_RATE) : 0;
  const totalCentavos = Math.max(100, subtotalCentavos - discountCentavos);

  const stopNightsSum = resolvedStops.reduce((sum, s) => sum + s.nights, 0);
  const totalNights = Math.max(resolvedActivities.length, stopNightsSum) + extraAcclimNights;
  const totalDays = Math.max(2, totalNights + 1);

  return {
    adults,
    extraAcclimNights,
    totalNights,
    totalDays,
    activitiesTotalCentavos,
    hotelTotalCentavos,
    transportTotalCentavos,
    sorocheKitCentavos,
    discountCentavos,
    totalCentavos,
    resolvedActivities,
    resolvedStops,
  };
}
