export interface TravelIdea {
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

export interface TravelDestinationStop {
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

export type TravelServiceRubro = 'TURISMO' | 'RESTAURANTE' | 'TRANSPORTE' | 'FARMACIA' | 'HOTEL';

export interface TravelActivityItem {
  id: string;
  titulo: string;
  operador: string;
  negocio_codigo: string;
  rubro?: TravelServiceRubro;
  destino_id: string;
  duracion: string;
  altitud_m: number;
  precio_pp_centavos: number;
  descripcion: string;
  requiere_aclimatacion?: boolean;
  servicio_id?: number;
  negocio_id?: number;
}

export const SOROCHE_KIT_PRICE_CENTAVOS = 8500;
export const AIRPORT_TRANSFER_LEG_CENTAVOS = 4500;
export const RESIDENT_DISCOUNT_RATE = 0.12;
export const CHILD_PRICE_RATIO = 0.5;

export function computeClientActivityAmountCentavos(
  precioAdultoCentavos: number,
  adults: number,
  children: number
): number {
  const childUnitCentavos = Math.round(precioAdultoCentavos * CHILD_PRICE_RATIO);
  return precioAdultoCentavos * adults + childUnitCentavos * children;
}

export const CUSCO_DESTINATIONS: TravelDestinationStop[] = [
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

export const CUSCO_ACTIVITIES: TravelActivityItem[] = [
  {
    id: 'act-city-sacsayhuaman',
    titulo: 'City tour Cusco y Sacsayhuamán',
    operador: 'Andes Heritage Concierge',
    negocio_codigo: 'NEG-TU-02',
    rubro: 'TURISMO',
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
    rubro: 'TURISMO',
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
    rubro: 'TURISMO',
    destino_id: 'machu-picchu',
    duracion: 'Día completo',
    altitud_m: 2430,
    precio_pp_centavos: 95000,
    descripcion: 'Tren panorámico ida y vuelta, bus de subida, boleto oficial y guiado de 2h30.',
  },
  {
    id: 'act-almuerzo-aguas-calientes',
    titulo: 'Almuerzo Andino en Cusco / Aguas Calientes',
    operador: 'Cicciolina & Brasa Andina',
    negocio_codigo: 'NEG-RE-01',
    rubro: 'RESTAURANTE',
    destino_id: 'machu-picchu',
    duracion: '1h 30m',
    altitud_m: 2430,
    precio_pp_centavos: 7500,
    descripcion: 'Menú gourmet andino de 3 tiempos (trucha, alpaca o vegetariano) coordinado con tu ruta.',
  },
  {
    id: 'act-humantay',
    titulo: 'Laguna Humantay con desayuno',
    operador: 'Andes Heritage Concierge',
    negocio_codigo: 'NEG-TU-02',
    rubro: 'TURISMO',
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
    rubro: 'TURISMO',
    destino_id: 'vinicunca',
    duracion: 'Día completo',
    altitud_m: 5020,
    precio_pp_centavos: 14000,
    descripcion: 'Ruta rápida por Cusipata, desayuno caliente, guía bilingüe y balón de oxígeno.',
    requiere_aclimatacion: true,
  },
];

export const CUSCO_TRAVEL_IDEAS: TravelIdea[] = [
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
    default_activity_ids: ['act-city-sacsayhuaman', 'act-valle-sagrado-vip', 'act-machu-picchu-tren', 'act-almuerzo-aguas-calientes'],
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
    default_activity_ids: ['act-city-sacsayhuaman', 'act-humantay', 'act-almuerzo-aguas-calientes'],
  },
];

export const TRAVEL_ORIGINS_SUGGESTIONS = [
  'Lima (Aeropuerto Jorge Chávez)',
  'Arequipa (Terminal / Aeropuerto)',
  'Cusco (Aeropuerto Velasco Astete)',
  'Puno (Terminal Terrestre)',
  'Madrid · Internacional',
  'Santiago · Internacional',
  'Bogotá · Internacional',
];

export const TRAVEL_NATIONALITIES = [
  'Perú (PE)',
  'Estados Unidos (US)',
  'España (ES)',
  'México (MX)',
  'Colombia (CO)',
  'Chile (CL)',
  'Argentina (AR)',
  'Brasil (BR)',
  'Francia (FR)',
  'Alemania (DE)',
  'Reino Unido (GB)',
  'Japón (JP)',
  'Otro país',
];
