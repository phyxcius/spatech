import cuscoHotelLobbyImg from '../assets/images/cusco_hotel_card_1796238084694.jpg';
import cuscoRoomBathroomImg from '../assets/images/cusco_room_bathroom_1796613337866.jpg';
import cuscoRoomDoubleImg from '../assets/images/cusco_room_double_1796613338890.jpg';
import cuscoRoomMatrimonialImg from '../assets/images/cusco_room_matrimonial_1796613337344.jpg';
import cuscoRoomStandardImg from '../assets/images/cusco_room_standard_1796613338017.jpg';
import cuscoRoomSuiteImg from '../assets/images/cusco_room_suite_1796613337387.jpg';
import cuscoTaxiImg from '../assets/images/cusco_taxi_card_1796238085176.jpg';
import cuscoGastronomyImg from '../assets/images/cusco_gastronomy_card_1796238083468.jpg';
import cuscoArcoImg from '../assets/images/cusco_arco_welcome.jpg';
import type {
  DirectorioNegocio,
  HotelRoomType,
  LodgingCategory,
  ReservableUnit,
  Rubro,
} from '../types.ts';

export type BookingPillarTab =
  | 'ALOJAMIENTO'
  | 'VUELOS'
  | 'COCHES'
  | 'ATRACCIONES'
  | 'TRASLADOS';

export const BOOKING_IMAGES = {
  hotelLobby: cuscoHotelLobbyImg,
  roomDouble: cuscoRoomDoubleImg,
  roomMatrimonial: cuscoRoomMatrimonialImg,
  roomSuite: cuscoRoomSuiteImg,
  roomStandard: cuscoRoomStandardImg,
  roomBathroom: cuscoRoomBathroomImg,
  taxi: cuscoTaxiImg,
  gastronomy: cuscoGastronomyImg,
  cuscoArco: cuscoArcoImg,
  machuPicchu: './assets/travel/machu_picchu_hero.jpg',
  vinicunca: './assets/travel/vinicunca_rainbow.jpg',
  valleSagrado: './assets/travel/valle_sagrado.jpg',
  sanBlas: './assets/travel/cusco_sanblas.jpg',
  humantay: './assets/travel/laguna_humantay.jpg',
} as const;

export const BOOKING_PILLAR_META: Array<{
  id: BookingPillarTab;
  label: string;
  shortLabel: string;
  eyebrow: string;
  desc: string;
  badge: string;
}> = [
  {
    id: 'ALOJAMIENTO',
    label: 'Alojamiento',
    shortLabel: 'Alojamiento',
    eyebrow: 'Hoteles & Casonas Cusco',
    desc: 'Reserva ahora, paga en el alojamiento y compara precios.',
    badge: 'Ofertas -15%',
  },
  {
    id: 'VUELOS',
    label: 'Vuelos',
    shortLabel: 'Vuelos',
    eyebrow: 'LIM ↔ CUZ y Rutas Perú',
    desc: 'Compara Sky Airline, LATAM y elige asiento con XCover.',
    badge: 'Directos CUZ',
  },
  {
    id: 'COCHES',
    label: 'Alquiler de coches',
    shortLabel: 'Coches',
    eyebrow: 'Rent a Car & 4x4 Cusco',
    desc: 'Camionetas, SUVs y vans desde el Aeropuerto Velasco Astete.',
    badge: 'Alamo · Sixt',
  },
  {
    id: 'ATRACCIONES',
    label: 'Atracciones',
    shortLabel: 'Atracciones',
    eyebrow: 'Tours, Tren & Arma tu Paquete',
    desc: 'Machu Picchu, Montaña 7 Colores y tu paquete a medida.',
    badge: '3,686 experiencias',
  },
  {
    id: 'TRASLADOS',
    label: 'Traslados',
    shortLabel: 'Traslados',
    eyebrow: 'Aeropuerto, Estaciones & VIP',
    desc: 'Seguimiento de vuelo, conductor privado y cancelación 24h.',
    badge: 'Desde S/ 32',
  },
];

// ============================================================================
// 1. ALOJAMIENTO (CATÁLOGO ESTILO BOOKING ADAPTADO A CUSCO LUXURY ANDINO)
// ============================================================================
export interface BookingHotelRoomOption {
  id: string;
  name: string;
  roomType: HotelRoomType;
  sizeM2: number;
  guests: number;
  bedLabel: string;
  breakfastIncluded: boolean;
  freeCancellation: boolean;
  noPrepayment: boolean;
  noCardNeeded: boolean;
  unitsLeft: number;
  originalPricePen: number;
  pricePen: number;
  highlights: string[];
  photo: string;
}

export interface BookingHotelReview {
  id: string;
  guestName: string;
  country: string;
  score: number;
  comment: string;
  stayType: string;
}

export interface BookingHotelProperty {
  id: string;
  negocioId: number;
  name: string;
  city: 'Cuzco' | 'Urubamba' | 'Aguas Calientes' | 'Puno' | 'Lima' | 'Arequipa';
  zone: string;
  address: string;
  distanceCenterLabel: string;
  lodgingCategory: LodgingCategory;
  hasPool?: boolean;
  stars: number;
  score: number;
  scoreLabel: string;
  reviewCount: number;
  isNewOnPlatform?: boolean;
  discountBadge?: string;
  geniusBadge?: string;
  lat: number;
  lng: number;
  photos: string[];
  subScores: {
    ubicacion: number;
    limpieza: number;
    comodidad: number;
    personal: number;
    calidadPrecio: number;
  };
  amenities: string[];
  description: string;
  nearbyLandmarks: Array<{ name: string; distance: string; mode: 'A pie' | 'En coche' }>;
  reviews: BookingHotelReview[];
  rooms: BookingHotelRoomOption[];
  linkedUnitId?: string;
}

export const PERU_DISCOVER_CITIES = [
  {
    city: 'Cuzco' as const,
    properties: 2131,
    avgPricePen: 165,
    tagline: 'Capital Imperial · Plaza de Armas & San Blas',
    photo: BOOKING_IMAGES.sanBlas,
  },
  {
    city: 'Urubamba' as const,
    properties: 318,
    avgPricePen: 290,
    tagline: 'Valle Sagrado de los Incas · Clima templado',
    photo: BOOKING_IMAGES.valleSagrado,
  },
  {
    city: 'Aguas Calientes' as const,
    properties: 194,
    avgPricePen: 245,
    tagline: 'Machu Picchu Pueblo · Base hacia la ciudadela',
    photo: BOOKING_IMAGES.machuPicchu,
  },
  {
    city: 'Puno' as const,
    properties: 412,
    avgPricePen: 145,
    tagline: 'Lago Titicaca, Islas Uros y Taquile',
    photo: BOOKING_IMAGES.humantay,
  },
  {
    city: 'Lima' as const,
    properties: 3240,
    avgPricePen: 195,
    tagline: 'Miraflores, Barranco & Hub Internacional',
    photo: BOOKING_IMAGES.hotelLobby,
  },
  {
    city: 'Arequipa' as const,
    properties: 865,
    avgPricePen: 158,
    tagline: 'Ciudad Blanca · Sillar y Cañón del Colca',
    photo: BOOKING_IMAGES.cuscoArco,
  },
];

export const BOOKING_HOTELS_CATALOG: BookingHotelProperty[] = [
  {
    id: 'hotel-anki-cusco',
    negocioId: 4,
    name: 'Casa ANKI Hotel Boutique Cusco',
    city: 'Cuzco',
    zone: 'Centro Histórico · Plaza de Armas',
    address: 'Calle Triunfo 348, Cusco',
    distanceCenterLabel: 'A 250 m del centro de Cuzco',
    lodgingCategory: 'boutique',
    stars: 4,
    score: 9.1,
    scoreLabel: 'Fantástico',
    reviewCount: 412,
    discountBadge: 'Oferta Fin de Semana · -18%',
    geniusBadge: 'Luxury Andino',
    lat: -13.5162,
    lng: -71.9765,
    photos: [
      BOOKING_IMAGES.hotelLobby,
      BOOKING_IMAGES.roomDouble,
      BOOKING_IMAGES.roomMatrimonial,
      BOOKING_IMAGES.roomBathroom,
      BOOKING_IMAGES.sanBlas,
      BOOKING_IMAGES.roomSuite,
    ],
    subScores: {
      ubicacion: 9.7,
      limpieza: 9.3,
      comodidad: 9.0,
      personal: 9.4,
      calidadPrecio: 8.9,
    },
    amenities: [
      'Wi-Fi gratis de alta velocidad',
      'Desayuno buffet andino incluido',
      'Sistema de oxígeno O2 en habitaciones',
      'Recepción 24 horas & resguardo de maletas',
      'Mate de coca y muña ilimitado',
      'Traslado privado al aeropuerto disponible',
    ],
    description:
      'Casona colonial restaurada sobre basamentos incas originales a dos cuadras de la Plaza de Armas. Pensada para viajeros exigentes que buscan descanso térmico, oxigenación asistida contra la altura y atención personalizada.',
    nearbyLandmarks: [
      { name: 'Plaza de Armas del Cusco', distance: '250 m', mode: 'A pie' },
      { name: 'Piedra de los 12 Ángulos', distance: '120 m', mode: 'A pie' },
      { name: 'Barrio de San Blas', distance: '380 m', mode: 'A pie' },
      { name: 'Qorikancha (Templo del Sol)', distance: '650 m', mode: 'A pie' },
      { name: 'Estación San Pedro / Wanchaq', distance: '9 min', mode: 'En coche' },
      { name: 'Aeropuerto Int. Velasco Astete (CUZ)', distance: '16 min', mode: 'En coche' },
    ],
    reviews: [
      {
        id: 'rev-1',
        guestName: 'Lucía Fernández',
        country: 'España',
        score: 9.4,
        stayType: 'Viaje en pareja · Habitación Doble',
        comment: 'Ubicación inmejorable, camas comodísimas y la calefacción radiante hace toda la diferencia en las noches de Cusco.',
      },
      {
        id: 'rev-2',
        guestName: 'Mateo Rojas',
        country: 'Chile',
        score: 9.0,
        stayType: 'Viaje de aventura · 2 noches',
        comment: 'Nos guardaron las maletas sin costo mientras fuimos a Machu Picchu y el desayuno desde las 5:00 AM fue clave.',
      },
    ],
    rooms: [
      {
        id: 'anki-doble',
        name: 'Habitación Doble Superior · 2 Camas Twin',
        roomType: 'Doble',
        sizeM2: 28,
        guests: 2,
        bedLabel: '2 camas individuales amplias',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 2,
        originalPricePen: 295,
        pricePen: 242,
        highlights: ['Desayuno incluido', 'Cancelación gratis', 'Sin pago por adelantado'],
        photo: BOOKING_IMAGES.roomDouble,
      },
      {
        id: 'anki-matrimonial',
        name: 'Habitación Matrimonial King con Balcón Inca',
        roomType: 'Matrimonial',
        sizeM2: 31,
        guests: 2,
        bedLabel: '1 cama King extragrande',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: false,
        unitsLeft: 3,
        originalPricePen: 340,
        pricePen: 289,
        highlights: ['Balcón colonial', 'Oxígeno O2 incluido', 'Sin pago por adelantado'],
        photo: BOOKING_IMAGES.roomMatrimonial,
      },
      {
        id: 'anki-suite',
        name: 'Suite Imperial Luxury Andino + Jacuzzi',
        roomType: 'Suite',
        sizeM2: 44,
        guests: 3,
        bedLabel: '1 cama King + sofá cama lounge',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: false,
        unitsLeft: 1,
        originalPricePen: 510,
        pricePen: 435,
        highlights: ['Tina hidromasaje', 'Late check-out 14:00', 'Transfer de bienvenida'],
        photo: BOOKING_IMAGES.roomSuite,
      },
    ],
    linkedUnitId: 'hotel-palacio-sanblas',
  },
  {
    id: 'hotel-paccha-cusco',
    negocioId: 4,
    name: 'Hotel Cusco La Paccha',
    city: 'Cuzco',
    zone: 'Av. El Sol · Centro Histórico',
    address: 'Av. El Sol 580, Cusco',
    distanceCenterLabel: 'A 600 m del centro de Cuzco',
    lodgingCategory: 'hotel_3',
    stars: 3,
    score: 8.5,
    scoreLabel: 'Muy bien',
    reviewCount: 689,
    discountBadge: 'Oferta Temporada · -15%',
    lat: -13.5205,
    lng: -71.9742,
    photos: [
      BOOKING_IMAGES.roomStandard,
      BOOKING_IMAGES.roomDouble,
      BOOKING_IMAGES.roomBathroom,
      BOOKING_IMAGES.hotelLobby,
    ],
    subScores: {
      ubicacion: 9.0,
      limpieza: 8.7,
      comodidad: 8.4,
      personal: 8.8,
      calidadPrecio: 8.9,
    },
    amenities: [
      'Wi-Fi gratis',
      'Desayuno buffet desde 05:00 AM',
      'Calefacción en todas las habitaciones',
      'Servicio a la habitación',
      'Asistencia médica ante mal de altura',
    ],
    description:
      'A pasos del Qorikancha y sobre la principal avenida de Cusco. Ideal para turistas y viajeros corporativos que buscan excelente relación calidad-precio y acceso rápido a estaciones de tren y tours.',
    nearbyLandmarks: [
      { name: 'Qorikancha (Templo del Sol)', distance: '180 m', mode: 'A pie' },
      { name: 'Plaza de Armas Cusco', distance: '600 m', mode: 'A pie' },
      { name: 'Centro Artesanal Cusco', distance: '450 m', mode: 'A pie' },
      { name: 'Aeropuerto Velasco Astete (CUZ)', distance: '12 min', mode: 'En coche' },
    ],
    reviews: [
      {
        id: 'rev-paccha-1',
        guestName: 'Andrea Mendoza',
        country: 'Perú',
        score: 8.8,
        stayType: 'Viaje por trabajo · Estándar',
        comment: 'Excelente conectividad Wi-Fi para reuniones y muy cerca de bancos y casas de cambio.',
      },
    ],
    rooms: [
      {
        id: 'paccha-estandar',
        name: 'Habitación Estándar Confort Cusco',
        roomType: 'Estándar',
        sizeM2: 20,
        guests: 2,
        bedLabel: '1 cama doble Queen',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 4,
        originalPricePen: 195,
        pricePen: 165,
        highlights: ['No se necesita tarjeta de crédito', 'Sin pago por adelantado', 'Desayuno incluido'],
        photo: BOOKING_IMAGES.roomStandard,
      },
      {
        id: 'paccha-doble',
        name: 'Habitación Doble Twin para Viajeros',
        roomType: 'Doble',
        sizeM2: 24,
        guests: 2,
        bedLabel: '2 camas individuales',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 2,
        originalPricePen: 225,
        pricePen: 189,
        highlights: ['2 camas amplias', 'Cancelación gratis hasta 24h', 'Sin pago por adelantado'],
        photo: BOOKING_IMAGES.roomDouble,
      },
    ],
  },
  {
    id: 'hotel-valle-sagrado-lodge',
    negocioId: 4,
    name: 'Tambo del Valle Sagrado Retreat',
    city: 'Urubamba',
    zone: 'Urubamba · Valle Sagrado',
    address: 'Km 68 Carretera Urubamba - Ollantaytambo',
    distanceCenterLabel: 'A 2.1 km del centro de Urubamba',
    lodgingCategory: 'casa_campo_piscina',
    hasPool: true,
    stars: 5,
    score: 9.4,
    scoreLabel: 'Fantástico',
    reviewCount: 284,
    isNewOnPlatform: false,
    discountBadge: 'Escapada Valle · -20%',
    geniusBadge: 'Colección Oro',
    lat: -13.3046,
    lng: -72.1157,
    photos: [
      BOOKING_IMAGES.valleSagrado,
      BOOKING_IMAGES.roomSuite,
      BOOKING_IMAGES.roomMatrimonial,
      BOOKING_IMAGES.roomBathroom,
    ],
    subScores: {
      ubicacion: 9.5,
      limpieza: 9.6,
      comodidad: 9.6,
      personal: 9.5,
      calidadPrecio: 9.0,
    },
    amenities: [
      'Jardines privados frente al río Vilcanota',
      'Spa Andino & Sauna de eucalipto',
      'Estación de carga para autos y vans',
      'Restaurante de cocina novoandina',
      'Coordinación de trenes desde Ollantaytambo',
    ],
    description:
      'Refugio de lujo a 2,870 m s. n. m. perfecto para aclimatarse sin soroche antes de visitar Machu Picchu. Habitaciones amplias rodeadas de montañas sagradas y huertos orgánicos.',
    nearbyLandmarks: [
      { name: 'Estación de Tren Ollantaytambo', distance: '18 min', mode: 'En coche' },
      { name: 'Salineras de Maras', distance: '20 min', mode: 'En coche' },
      { name: 'Terrazas de Moray', distance: '26 min', mode: 'En coche' },
    ],
    reviews: [
      {
        id: 'rev-valle-1',
        guestName: 'Claire Dubois',
        country: 'Francia',
        score: 9.6,
        stayType: 'Familia · Suite Montaña',
        comment: 'La vista al despertar hacia las montañas cubiertas de niebla y la cercanía a la estación de tren fueron extraordinarias.',
      },
    ],
    rooms: [
      {
        id: 'valle-doble',
        name: 'Habitación Doble Jardín Andino',
        roomType: 'Doble',
        sizeM2: 34,
        guests: 2,
        bedLabel: '2 camas Queen Size',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: false,
        unitsLeft: 3,
        originalPricePen: 410,
        pricePen: 328,
        highlights: ['Terraza al jardín', 'Desayuno gourmet', 'Sin pago por adelantado'],
        photo: BOOKING_IMAGES.roomDouble,
      },
      {
        id: 'valle-suite',
        name: 'Suite Panorámica Río Vilcanota',
        roomType: 'Suite',
        sizeM2: 52,
        guests: 4,
        bedLabel: '1 cama King + sala con chimenea',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: false,
        unitsLeft: 2,
        originalPricePen: 620,
        pricePen: 495,
        highlights: ['Chimenea privada', 'Spa 30 min incluido', 'Transfer a estación Ollantaytambo'],
        photo: BOOKING_IMAGES.roomSuite,
      },
    ],
  },
  {
    id: 'hotel-machupicchu-sanctuary',
    negocioId: 4,
    name: 'Inkaterra Tierra Machu Picchu Boutique',
    city: 'Aguas Calientes',
    zone: 'Aguas Calientes · Junto al río',
    address: 'Av. Pachacútec 114, Aguas Calientes',
    distanceCenterLabel: 'A 350 m de la estación Machu Picchu',
    lodgingCategory: 'boutique',
    stars: 4,
    score: 9.0,
    scoreLabel: 'Fantástico',
    reviewCount: 518,
    discountBadge: 'Nuevo en La Chuspa · -15%',
    lat: -13.1547,
    lng: -72.5254,
    photos: [
      BOOKING_IMAGES.machuPicchu,
      BOOKING_IMAGES.roomMatrimonial,
      BOOKING_IMAGES.roomDouble,
      BOOKING_IMAGES.roomBathroom,
    ],
    subScores: {
      ubicacion: 9.4,
      limpieza: 9.1,
      comodidad: 8.9,
      personal: 9.2,
      calidadPrecio: 8.7,
    },
    amenities: [
      'Desayuno para madrugadores desde 04:30 AM',
      'A 4 minutos a pie de los buses Consettur',
      'Box lunch para llevar a la ciudadela',
      'Wi-Fi Starlink alta velocidad',
    ],
    description:
      'Diseñado especialmente para quienes desean tomar los primeros buses hacia Machu Picchu al amanecer. Habitaciones climatizadas con sonido relajante del río Urubamba.',
    nearbyLandmarks: [
      { name: 'Estación de Tren PeruRail / Inca Rail', distance: '350 m', mode: 'A pie' },
      { name: 'Paradero Buses a Machu Picchu', distance: '280 m', mode: 'A pie' },
      { name: 'Ciudadela Inca Machu Picchu', distance: '25 min', mode: 'En coche' },
    ],
    reviews: [
      {
        id: 'rev-mp-1',
        guestName: 'Daniela Ortiz',
        country: 'Colombia',
        score: 9.2,
        stayType: 'Viajeros · Doble',
        comment: 'Nos prepararon el desayuno a las 4:40 AM antes de abordar el bus al Circuito 2. Servicio impecable.',
      },
    ],
    rooms: [
      {
        id: 'mp-doble',
        name: 'Habitación Doble Selva Alta',
        roomType: 'Doble',
        sizeM2: 26,
        guests: 2,
        bedLabel: '2 camas Twin confort',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 2,
        originalPricePen: 290,
        pricePen: 245,
        highlights: ['Desayuno 04:30 AM', 'Sin pago por adelantado', 'No se necesita tarjeta'],
        photo: BOOKING_IMAGES.roomDouble,
      },
      {
        id: 'mp-matrimonial',
        name: 'Habitación Matrimonial Vista Río Urubamba',
        roomType: 'Matrimonial',
        sizeM2: 29,
        guests: 2,
        bedLabel: '1 cama King Size',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: false,
        unitsLeft: 3,
        originalPricePen: 340,
        pricePen: 289,
        highlights: ['Balcón al bosque nuboso', 'Cancelación gratis', 'Check-in flexible'],
        photo: BOOKING_IMAGES.roomMatrimonial,
      },
    ],
  },
  {
    id: 'hotel-kokopelli-hostel-multiple',
    negocioId: 4,
    name: 'Kokopelli Hostel San Blas · Habitaciones Múltiples',
    city: 'Cuzco',
    zone: 'San Blas · Centro Histórico',
    address: 'Calle Chihuampata 540, San Blas, Cusco',
    distanceCenterLabel: 'A 450 m del centro de Cuzco',
    lodgingCategory: 'hostel_multiple',
    stars: 3,
    score: 8.9,
    scoreLabel: 'Fabuloso',
    reviewCount: 742,
    discountBadge: 'Camas desde S/ 42 · Hostel Social',
    lat: -13.5134,
    lng: -71.9712,
    photos: [
      BOOKING_IMAGES.roomDouble,
      BOOKING_IMAGES.hotelLobby,
      BOOKING_IMAGES.sanBlas,
      BOOKING_IMAGES.roomBathroom,
    ],
    subScores: {
      ubicacion: 9.4,
      limpieza: 8.8,
      comodidad: 8.7,
      personal: 9.5,
      calidadPrecio: 9.6,
    },
    amenities: [
      'Dormitorios múltiples de 4, 6 y 8 camas con cortina y locker',
      'Habitaciones simples, triples y cuádruples privadas',
      'Cocina compartida equipada 24h y terraza panorámica',
      'Desayuno continental desde 05:00 AM',
    ],
    description:
      'Hostel vibrante en el corazón bohemio de San Blas. Elige entre camas en habitaciones múltiples compartidas con máxima privacidad o cuartos privados simples, triples y cuádruples.',
    nearbyLandmarks: [
      { name: 'Mirador de San Blas', distance: '140 m', mode: 'A pie' },
      { name: 'Plaza de Armas del Cusco', distance: '450 m', mode: 'A pie' },
    ],
    reviews: [
      {
        id: 'rev-koko-1',
        guestName: 'Tomás Herrera',
        country: 'Argentina',
        score: 9.1,
        stayType: 'Múltiple 6 camas · Mochileros',
        comment: 'Las literas tienen cortina, enchufe y locker grande. Súper ambiente para conocer viajeros.',
      },
    ],
    rooms: [
      {
        id: 'koko-multiple-6',
        name: 'Habitación Múltiple Mixta 6 Camas · Con Locker',
        roomType: 'Múltiple',
        sizeM2: 40,
        guests: 6,
        bedLabel: '6 literas con cortina, luz y locker individual',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 8,
        originalPricePen: 55,
        pricePen: 42,
        highlights: ['Desayuno incluido', 'Locker individual', 'Cocina 24h'],
        photo: BOOKING_IMAGES.roomDouble,
      },
      {
        id: 'koko-simple',
        name: 'Habitación Simple Privada · Baño Privado',
        roomType: 'Simple',
        sizeM2: 16,
        guests: 1,
        bedLabel: '1 cama individual de 1.5 plazas',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 3,
        originalPricePen: 110,
        pricePen: 88,
        highlights: ['Privacidad total', 'Desayuno incluido', 'Sin pago por adelantado'],
        photo: BOOKING_IMAGES.roomStandard,
      },
      {
        id: 'koko-triple',
        name: 'Habitación Triple Amigos · 3 Camas',
        roomType: 'Triple',
        sizeM2: 32,
        guests: 3,
        bedLabel: '3 camas individuales amplias',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 2,
        originalPricePen: 195,
        pricePen: 158,
        highlights: ['Ideal amigos', 'Baño privado', 'Cancelación gratis'],
        photo: BOOKING_IMAGES.roomDouble,
      },
      {
        id: 'koko-cuadruple',
        name: 'Habitación Cuádruple Privada · 4 Camas',
        roomType: 'Cuádruple',
        sizeM2: 38,
        guests: 4,
        bedLabel: '2 literas dobles privadas con baño',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 2,
        originalPricePen: 240,
        pricePen: 192,
        highlights: ['Grupo de 4 personas', 'Desayuno buffet', 'Wi-Fi Fibra'],
        photo: BOOKING_IMAGES.roomDouble,
      },
    ],
  },
  {
    id: 'hotel-casa-campo-piscina-cusco',
    negocioId: 4,
    name: 'Quinta Sol & Piscina Temperada · Casa de Campo',
    city: 'Cuzco',
    zone: 'Valle Sur · Larapa / Saylla',
    address: 'Av. Los Sauces Mz. B-4, Larapa / Valle Sur, Cusco',
    distanceCenterLabel: 'A 7.2 km del centro de Cuzco',
    lodgingCategory: 'casa_campo_piscina',
    hasPool: true,
    stars: 5,
    score: 9.5,
    scoreLabel: 'Excepcional',
    reviewCount: 164,
    discountBadge: 'Piscina Temperada & Áreas Verdes',
    geniusBadge: 'Casa de Campo',
    lat: -13.5396,
    lng: -71.9022,
    photos: [
      BOOKING_IMAGES.valleSagrado,
      BOOKING_IMAGES.roomSuite,
      BOOKING_IMAGES.roomDouble,
      BOOKING_IMAGES.roomBathroom,
    ],
    subScores: {
      ubicacion: 9.0,
      limpieza: 9.7,
      comodidad: 9.8,
      personal: 9.6,
      calidadPrecio: 9.3,
    },
    amenities: [
      'Piscina temperada al aire libre todo el año',
      'Jardines privados, zona de parrilla y fogata nocturna',
      'Estacionamiento privado gratuito dentro de la quinta',
      'Habitaciones triples, cuádruples y suites familiares',
    ],
    description:
      'Exclusiva casa de campo con piscina temperada solar a minutos de Cusco. Ideal para familias, retiros o escapadas de fin de semana rodeados de naturaleza andina.',
    nearbyLandmarks: [
      { name: 'Parque Arqueológico Tipón', distance: '12 min', mode: 'En coche' },
      { name: 'Plaza de Armas del Cusco', distance: '18 min', mode: 'En coche' },
    ],
    reviews: [
      {
        id: 'rev-quinta-1',
        guestName: 'Valeria Quispe',
        country: 'Perú',
        score: 9.7,
        stayType: 'Familia · Cuádruple',
        comment: 'La piscina temperada estuvo deliciosa incluso de noche y los niños disfrutaron muchísimo del jardín.',
      },
    ],
    rooms: [
      {
        id: 'quinta-triple',
        name: 'Habitación Triple Jardín & Piscina',
        roomType: 'Triple',
        sizeM2: 36,
        guests: 3,
        bedLabel: '1 cama Queen + 1 cama individual',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 3,
        originalPricePen: 320,
        pricePen: 265,
        highlights: ['Acceso libre a piscina', 'Desayuno campestre', 'Estacionamiento gratis'],
        photo: BOOKING_IMAGES.roomDouble,
      },
      {
        id: 'quinta-cuadruple',
        name: 'Bungalow Cuádruple Familiar Frente a Piscina',
        roomType: 'Cuádruple',
        sizeM2: 50,
        guests: 4,
        bedLabel: '2 camas Queen + terraza privada',
        breakfastIncluded: true,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: false,
        unitsLeft: 2,
        originalPricePen: 430,
        pricePen: 355,
        highlights: ['Salida directa a piscina', 'Zona parrilla privada', 'Cancelación gratis'],
        photo: BOOKING_IMAGES.roomSuite,
      },
    ],
  },
  {
    id: 'hotel-airbnb-hospedaje-1star',
    negocioId: 4,
    name: 'Airbnb Lofts & Hospedaje Colonial San Blas',
    city: 'Cuzco',
    zone: 'San Blas · Centro Histórico',
    address: 'Carmen Bajo 218, San Blas, Cusco',
    distanceCenterLabel: 'A 390 m del centro de Cuzco',
    lodgingCategory: 'airbnb',
    stars: 4,
    score: 9.1,
    scoreLabel: 'Fantástico',
    reviewCount: 231,
    discountBadge: 'Loft Completo + Simple & Triple',
    lat: -13.5142,
    lng: -71.9728,
    photos: [
      BOOKING_IMAGES.sanBlas,
      BOOKING_IMAGES.roomMatrimonial,
      BOOKING_IMAGES.roomStandard,
      BOOKING_IMAGES.roomBathroom,
    ],
    subScores: {
      ubicacion: 9.6,
      limpieza: 9.2,
      comodidad: 9.0,
      personal: 9.1,
      calidadPrecio: 9.3,
    },
    amenities: [
      'Check-in autónomo 24h con código inteligente',
      'Kitchenette equipada, microondas y cafetera andina',
      'Wi-Fi Fibra Óptica 300 Mbps ideal trabajo remoto',
    ],
    description:
      'Departamentos tipo Airbnb y habitaciones privadas con cocina equipada y vista panorámica a los tejados de San Blas.',
    nearbyLandmarks: [
      { name: 'Piedra de los 12 Ángulos', distance: '280 m', mode: 'A pie' },
      { name: 'Plaza de Armas Cusco', distance: '390 m', mode: 'A pie' },
    ],
    reviews: [
      {
        id: 'rev-airbnb-1',
        guestName: 'Sebastián Paredes',
        country: 'México',
        score: 9.3,
        stayType: 'Estancia larga · Airbnb',
        comment: 'Llegamos tarde y entramos directo con el código. Muy limpio y equipado.',
      },
    ],
    rooms: [
      {
        id: 'airbnb-simple',
        name: 'Mini Loft Simple Privado · Escritorio + Kitchenette',
        roomType: 'Simple',
        sizeM2: 22,
        guests: 1,
        bedLabel: '1 cama individual plaza y media',
        breakfastIncluded: false,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 3,
        originalPricePen: 165,
        pricePen: 135,
        highlights: ['Self check-in 24h', 'Kitchenette equipada', 'Wi-Fi 300 Mbps'],
        photo: BOOKING_IMAGES.roomStandard,
      },
      {
        id: 'airbnb-matrimonial',
        name: 'Loft Airbnb Panorámico · Matrimonial + Sala',
        roomType: 'Matrimonial',
        sizeM2: 40,
        guests: 2,
        bedLabel: '1 cama King + sofá cama',
        breakfastIncluded: false,
        freeCancellation: true,
        noPrepayment: true,
        noCardNeeded: true,
        unitsLeft: 2,
        originalPricePen: 245,
        pricePen: 198,
        highlights: ['Departamento completo', 'Balcón privado', 'Cancelación gratis'],
        photo: BOOKING_IMAGES.roomMatrimonial,
      },
    ],
  },
];

// ============================================================================
// 2. VUELOS (BUSCADOR + RESULTADOS + CHECKOUT 4 PASOS)
// ============================================================================
export interface BookingAirportOption {
  code: string;
  city: string;
  name: string;
  country: string;
}

export const BOOKING_AIRPORTS: BookingAirportOption[] = [
  { code: 'LIM', city: 'Lima', name: 'Aeropuerto Int. Jorge Chávez', country: 'Perú' },
  { code: 'CUZ', city: 'Cuzco', name: 'Aeropuerto Int. Alejandro Velasco Astete', country: 'Perú' },
  { code: 'AQP', city: 'Arequipa', name: 'Aeropuerto Int. Rodríguez Ballón', country: 'Perú' },
  { code: 'JUL', city: 'Juliaca / Puno', name: 'Aeropuerto Inca Manco Cápac', country: 'Perú' },
  { code: 'IQT', city: 'Iquitos', name: 'Aeropuerto C.F. Secada Vignetta', country: 'Perú' },
  { code: 'SCL', city: 'Santiago', name: 'Aeropuerto Arturo Merino Benítez', country: 'Chile' },
  { code: 'BOG', city: 'Bogotá', name: 'Aeropuerto El Dorado', country: 'Colombia' },
  { code: 'MAD', city: 'Madrid', name: 'Aeropuerto Adolfo Suárez Madrid-Barajas', country: 'España' },
];

export const POPULAR_FLIGHTS_LIST = {
  nacional: [
    { from: 'LIM', to: 'CUZ', route: 'Lima a Cuzco', dates: 'Ida y vuelta · 1h 25m', pricePen: 298, photo: BOOKING_IMAGES.cuscoArco },
    { from: 'AQP', to: 'CUZ', route: 'Arequipa a Cuzco', dates: 'Directo · 1h 05m', pricePen: 265, photo: BOOKING_IMAGES.sanBlas },
    { from: 'LIM', to: 'AQP', route: 'Lima a Arequipa', dates: 'Ida y vuelta · 1h 30m', pricePen: 279, photo: BOOKING_IMAGES.valleSagrado },
    { from: 'JUL', to: 'CUZ', route: 'Juliaca (Titicaca) a Cuzco', dates: 'Conexión Andes', pricePen: 315, photo: BOOKING_IMAGES.humantay },
  ],
  internacional: [
    { from: 'SCL', to: 'CUZ', route: 'Santiago a Cuzco', dates: '1 escala vía LIM', pricePen: 980, photo: BOOKING_IMAGES.machuPicchu },
    { from: 'BOG', to: 'CUZ', route: 'Bogotá a Cuzco', dates: 'Directo / 1 escala', pricePen: 1190, photo: BOOKING_IMAGES.vinicunca },
    { from: 'MAD', to: 'CUZ', route: 'Madrid a Cuzco', dates: 'Vía Lima (LIM)', pricePen: 3450, photo: BOOKING_IMAGES.hotelLobby },
  ],
};

export interface BookingFlightOffer {
  id: string;
  airline: 'Sky Airline' | 'LATAM Airlines' | 'JetSMART';
  airlineCode: 'H2' | 'LA' | 'JA';
  origin: string;
  destination: string;
  departTime: string;
  arriveTime: string;
  durationMinutes: number;
  durationLabel: string;
  stops: 0 | 1;
  stopLabel: string;
  cabinClass: 'Turista' | 'Turista Premium' | 'Business';
  pricePen: number;
  roundTripPricePen: number;
  flexibleUpgradePen: number;
  tag?: 'Lo mejor' | 'Lo más barato' | 'Directo más barato';
  baggageIncluded: string;
  checkedBagPen: number;
  seatMapOccupied: string[];
}

export const BOOKING_FLIGHTS_CATALOG: BookingFlightOffer[] = [
  {
    id: 'fl-sky-0510',
    airline: 'Sky Airline',
    airlineCode: 'H2',
    origin: 'LIM',
    destination: 'CUZ',
    departTime: '05:10',
    arriveTime: '06:35',
    durationMinutes: 85,
    durationLabel: '1h 25m',
    stops: 0,
    stopLabel: 'Directo',
    cabinClass: 'Turista',
    pricePen: 168,
    roundTripPricePen: 318,
    flexibleUpgradePen: 59,
    tag: 'Lo más barato',
    baggageIncluded: '1 artículo personal (mochila 45×35×25 cm)',
    checkedBagPen: 78,
    seatMapOccupied: ['2A', '2B', '4C', '5D', '6A', '7E', '8F'],
  },
  {
    id: 'fl-latam-0745',
    airline: 'LATAM Airlines',
    airlineCode: 'LA',
    origin: 'LIM',
    destination: 'CUZ',
    departTime: '07:45',
    arriveTime: '09:10',
    durationMinutes: 85,
    durationLabel: '1h 25m',
    stops: 0,
    stopLabel: 'Directo',
    cabinClass: 'Turista',
    pricePen: 215,
    roundTripPricePen: 405,
    flexibleUpgradePen: 75,
    tag: 'Lo mejor',
    baggageIncluded: '1 artículo personal + equipaje de mano 12 kg',
    checkedBagPen: 85,
    seatMapOccupied: ['1A', '1B', '3C', '3D', '4A', '6F', '9B'],
  },
  {
    id: 'fl-jetsmart-1020',
    airline: 'JetSMART',
    airlineCode: 'JA',
    origin: 'LIM',
    destination: 'CUZ',
    departTime: '10:20',
    arriveTime: '11:45',
    durationMinutes: 85,
    durationLabel: '1h 25m',
    stops: 0,
    stopLabel: 'Directo',
    cabinClass: 'Turista',
    pricePen: 179,
    roundTripPricePen: 339,
    flexibleUpgradePen: 54,
    tag: 'Directo más barato',
    baggageIncluded: '1 artículo personal',
    checkedBagPen: 74,
    seatMapOccupied: ['2D', '3A', '5E', '6C', '7B'],
  },
  {
    id: 'fl-latam-1415',
    airline: 'LATAM Airlines',
    airlineCode: 'LA',
    origin: 'LIM',
    destination: 'CUZ',
    departTime: '14:15',
    arriveTime: '15:40',
    durationMinutes: 85,
    durationLabel: '1h 25m',
    stops: 0,
    stopLabel: 'Directo',
    cabinClass: 'Turista Premium',
    pricePen: 312,
    roundTripPricePen: 590,
    flexibleUpgradePen: 65,
    baggageIncluded: 'Equipaje mano 16 kg + bodega 23 kg + asiento delante',
    checkedBagPen: 0,
    seatMapOccupied: ['1C', '2B', '4D', '7A'],
  },
  {
    id: 'fl-sky-aqp-cuz',
    airline: 'Sky Airline',
    airlineCode: 'H2',
    origin: 'AQP',
    destination: 'CUZ',
    departTime: '09:30',
    arriveTime: '10:35',
    durationMinutes: 65,
    durationLabel: '1h 05m',
    stops: 0,
    stopLabel: 'Directo',
    cabinClass: 'Turista',
    pricePen: 148,
    roundTripPricePen: 280,
    flexibleUpgradePen: 49,
    tag: 'Directo más barato',
    baggageIncluded: '1 artículo personal + mano 10 kg',
    checkedBagPen: 68,
    seatMapOccupied: ['3B', '4F', '6D'],
  },
  {
    id: 'fl-latam-intl-scl',
    airline: 'LATAM Airlines',
    airlineCode: 'LA',
    origin: 'SCL',
    destination: 'CUZ',
    departTime: '08:00',
    arriveTime: '14:40',
    durationMinutes: 400,
    durationLabel: '6h 40m',
    stops: 1,
    stopLabel: '1 escala (LIM)',
    cabinClass: 'Turista',
    pricePen: 520,
    roundTripPricePen: 980,
    flexibleUpgradePen: 110,
    tag: 'Lo mejor',
    baggageIncluded: 'Equipaje de mano 12 kg + bodega 23 kg',
    checkedBagPen: 0,
    seatMapOccupied: ['2C', '5A', '8D'],
  },
];

// ============================================================================
// 3. ALQUILER DE COCHES (RENT A CAR CUSCO & PERÚ)
// ============================================================================
export interface BookingCarRentalOffer {
  id: string;
  model: string;
  category: 'Económico' | 'SUV 4x4' | 'Familiar' | 'Van 9 pax';
  supplier: 'Alamo' | 'Sixt' | 'Avis' | 'Budget' | 'Europcar' | 'Keddy By Europcar';
  pickupLocation: string;
  seats: number;
  bags: number;
  transmission: 'Automático' | 'Mecánico';
  mileage: string;
  fuelPolicy: string;
  score: number;
  pricePerDayPen: number;
  freeCancellation: boolean;
  photo: string;
  specs: string[];
}

export const CAR_RENTAL_SUPPLIERS = [
  'Alamo',
  'Sixt',
  'Avis',
  'Budget',
  'Europcar',
  'Keddy By Europcar',
] as const;

export const PERU_CAR_CITY_BENCHMARKS = [
  { city: 'Lima', avgPerDayPen: 160.24, pickups: 'Aeropuerto Jorge Chávez & Miraflores' },
  { city: 'Cuzco', avgPerDayPen: 288.47, pickups: 'Aeropuerto Velasco Astete & Centro' },
  { city: 'Arequipa', avgPerDayPen: 376.46, pickups: 'Aeropuerto Rodríguez Ballón' },
  { city: 'Ollantaytambo', avgPerDayPen: 315.0, pickups: 'Plaza & Estación Valle Sagrado' },
];

export const BOOKING_CAR_RENTALS: BookingCarRentalOffer[] = [
  {
    id: 'car-suzuki-swift',
    model: 'Suzuki Swift o similar',
    category: 'Económico',
    supplier: 'Keddy By Europcar',
    pickupLocation: 'Aeropuerto Cuzco (CUZ) · Counter Terminal',
    seats: 5,
    bags: 2,
    transmission: 'Mecánico',
    mileage: 'Kilometraje ilimitado',
    fuelPolicy: 'Lleno a lleno',
    score: 8.6,
    pricePerDayPen: 165,
    freeCancellation: true,
    photo: BOOKING_IMAGES.taxi,
    specs: ['Aire acondicionado', 'Seguro contra terceros incluido', 'Ideal ciudad y Valle Sagrado'],
  },
  {
    id: 'car-creta-suv',
    model: 'Hyundai Creta SUV o similar',
    category: 'SUV 4x4',
    supplier: 'Alamo',
    pickupLocation: 'Aeropuerto Cuzco (CUZ) · Shuttle VIP',
    seats: 5,
    bags: 3,
    transmission: 'Automático',
    mileage: 'Kilometraje ilimitado',
    fuelPolicy: 'Lleno a lleno',
    score: 9.1,
    pricePerDayPen: 245,
    freeCancellation: true,
    photo: BOOKING_IMAGES.taxi,
    specs: ['Asistencia en ruta andina 24h', 'Apple CarPlay & GPS', 'Altura libre al suelo'],
  },
  {
    id: 'car-hilux-4x4',
    model: 'Toyota Hilux 4x4 Turbo Diésel',
    category: 'SUV 4x4',
    supplier: 'Sixt',
    pickupLocation: 'Aeropuerto Cuzco (CUZ) / Av. El Sol',
    seats: 5,
    bags: 5,
    transmission: 'Mecánico',
    mileage: 'Kilometraje ilimitado',
    fuelPolicy: 'Lleno a lleno',
    score: 9.4,
    pricePerDayPen: 335,
    freeCancellation: true,
    photo: BOOKING_IMAGES.valleSagrado,
    specs: ['Tracción 4x4 para Ausangate, Maras y Abra Málaga', 'Kit oxígeno & cadenas', 'Cancelación gratis 48h'],
  },
  {
    id: 'car-staria-van',
    model: 'Hyundai Staria 9 Pasajeros VIP',
    category: 'Van 9 pax',
    supplier: 'Europcar',
    pickupLocation: 'Centro Histórico Cusco / Aeropuerto CUZ',
    seats: 9,
    bags: 7,
    transmission: 'Automático',
    mileage: 'Kilometraje ilimitado',
    fuelPolicy: 'Lleno a lleno',
    score: 9.2,
    pricePerDayPen: 410,
    freeCancellation: true,
    photo: BOOKING_IMAGES.hotelLobby,
    specs: ['Puertas corredizas eléctricas', 'Ideal grupos y familias a Valle Sagrado', 'Conductores adicionales gratis'],
  },
];

export const CAR_RENTAL_FAQS = [
  {
    q: '¿Qué necesito para recoger mi coche en el Aeropuerto de Cusco?',
    a: 'Licencia de conducir vigente (nacional o internacional), DNI o Pasaporte verificado en La Chuspa y tarjeta de crédito/débito para el depósito reembolsable.',
  },
  {
    q: '¿Puedo devolver el coche en otra oficina (por ejemplo Ollantaytambo o Centro)?',
    a: 'Sí, marca la casilla "Devolver el coche en otra oficina" al buscar para ver tarifas con devolución one-way.',
  },
  {
    q: '¿La cancelación es gratuita?',
    a: 'Todos los vehículos con insignia "Cancelación gratis" permiten anular sin penalidad hasta 48 horas antes de la recogida.',
  },
];

// ============================================================================
// 4. ATRACCIONES + PAQUETES TURÍSTICOS + ARMA TU PAQUETE (SIN TRAVEL COMPOSITOR)
// ============================================================================
export interface BookingAttractionItem {
  id: string;
  negocioId: number;
  title: string;
  category: 'Machu Picchu' | 'Montaña & Naturaleza' | 'Valle Sagrado' | 'Ciudad & Cultura' | 'Paquetes por Días';
  destination: 'Cuzco' | 'Urubamba' | 'Machu Picchu' | 'Lima';
  durationLabel: string;
  operatorName: string;
  score: number;
  scoreLabel: string;
  reviewCount: number;
  badge?: string;
  priceAdultPen: number;
  priceYouthPen: number;
  priceJuniorPen: number;
  priceInfantPen: number;
  photos: string[];
  reasonsToGo: string[];
  included: string[];
  notIncluded: string[];
  accessibility: string[];
  languages: string[];
  timeSlots: string[];
  scoreBreakdown: {
    calidadGuia: number;
    relacionCalidadPrecio: number;
    facilidadAcceso: number;
    valoracionGeneral: number;
  };
  reviews: Array<{ name: string; score: number; date: string; comment: string }>;
  faqs: Array<{ q: string; a: string }>;
  durationDays: number;
  itineraryDays: Array<{
    day: number;
    title: string;
    altitude?: string;
    meals?: string;
    transport?: string;
    schedule: Array<{ time: string; activity: string; detail: string }>;
  }>;
}

export const BOOKING_ATTRACTIONS_NEARBY = [
  { city: 'Cuzco', countLabel: '3.686 cosas que hacer', photo: BOOKING_IMAGES.machuPicchu },
  { city: 'Urubamba', countLabel: '428 rutas Valle Sagrado', photo: BOOKING_IMAGES.valleSagrado },
  { city: 'Machu Picchu', countLabel: 'Circuitos 1, 2 y 3 + Trenes', photo: BOOKING_IMAGES.vinicunca },
  { city: 'Lima', countLabel: '1.140 experiencias gastronómicas', photo: BOOKING_IMAGES.gastronomy },
];

export const BOOKING_ATTRACTIONS_CATALOG: BookingAttractionItem[] = [
  {
    id: 'att-machu-picchu-fullday',
    negocioId: 2,
    title: 'Tour de día completo a Machu Picchu desde Cusco con tren Expedition o Voyager',
    category: 'Machu Picchu',
    destination: 'Machu Picchu',
    durationLabel: '14 horas · Todo incluido',
    operatorName: "Q'eswachaka Perú Tours · Operador Oficial Cusco",
    score: 9.2,
    scoreLabel: 'Fantástico',
    reviewCount: 1248,
    badge: 'Más vendido en Cusco',
    priceAdultPen: 790,
    priceYouthPen: 690,
    priceJuniorPen: 320,
    priceInfantPen: 0,
    photos: [
      BOOKING_IMAGES.machuPicchu,
      BOOKING_IMAGES.valleSagrado,
      BOOKING_IMAGES.sanBlas,
    ],
    reasonsToGo: [
      'Viaje escénico a bordo de tren panorámico por el cañón del Urubamba.',
      'Entrada oficial garantizada al Circuito Clásico de Machu Picchu (según disponibilidad vigente).',
      'Bus Consettur ida y vuelta desde Aguas Calientes hasta la puerta de la ciudadela.',
      'Guía oficial certificado en español o inglés en grupos pequeños.',
    ],
    included: [
      'Recojo puntual en tu hotel del Centro Histórico de Cusco (04:30 AM)',
      'Traslado turístico privado Cusco ↔ Estación de Ollantaytambo',
      'Ticket de tren panorámico Expedition / Voyager ida y vuelta',
      'Boleto de bus Aguas Calientes ↔ Ciudadela Machu Picchu',
      'Ingreso oficial a Machu Picchu y tour guiado de 2h 30m',
    ],
    notIncluded: [
      'Almuerzo en Aguas Calientes (puedes añadir opción buffet en tu paquete)',
      'Ascenso adicional a Huayna Picchu o Montaña Machu Picchu (+S/ 95)',
    ],
    accessibility: [
      'Circuitos 1 y 3 disponibles con menor número de escalinatas para adultos mayores',
      'No apto para sillas de ruedas en terrazas altas de piedra inca',
    ],
    languages: ['Español', 'Inglés'],
    timeSlots: ['04:30', '06:00', '08:00'],
    scoreBreakdown: {
      calidadGuia: 9.5,
      relacionCalidadPrecio: 9.0,
      facilidadAcceso: 9.1,
      valoracionGeneral: 9.2,
    },
    reviews: [
      {
        name: 'Santiago V.',
        score: 9.6,
        date: 'Hace 3 días',
        comment: 'Todo súper sincronizado: movilidad en el hotel, tren panorámico y nuestro guía Edwin nos consiguió fotos icónicas sin multitudes.',
      },
      {
        name: 'Emily Carter',
        score: 9.0,
        date: 'Hace 1 semana',
        comment: 'Zero stress logistics from Cusco to Aguas Calientes. Returning at night right to our hotel door.',
      },
    ],
    faqs: [
      {
        q: '¿Necesito validar mi documento de identidad para reservar?',
        a: 'Sí. Tu DNI, RUC o Pasaporte se sincroniza automáticamente para emitir los tickets oficiales del Ministerio de Cultura y el tren.',
      },
      {
        q: '¿Qué equipaje puedo llevar en el tren a Machu Picchu?',
        a: 'Cada pasajero puede llevar una mochila o bolso de hasta 8 kg / 18 lb. Tu maleta grande se resguarda gratis en Cusco.',
      },
    ],
    durationDays: 1,
    itineraryDays: [
      {
        day: 1,
        title: 'Cusco → Ollantaytambo → Machu Picchu → Retorno Cusco',
        altitude: '2,430 m s. n. m.',
        meals: 'Snack andino a bordo del tren',
        transport: 'Van privada + Tren Expedition/Voyager + Bus Consettur',
        schedule: [
          { time: '04:30', activity: 'Recojo en hotel en Cusco', detail: 'Traslado panorámico directo hacia la estación de Ollantaytambo.' },
          { time: '07:05', activity: 'Tren panorámico por el río Urubamba', detail: 'Vistas del valle nuboso camino a Machu Picchu Pueblo.' },
          { time: '09:30', activity: 'Subida en bus y tour guiado en la Ciudadela', detail: 'Recorrido de 2h 30m por Terrazas, Templo del Sol e Intihuatana.' },
          { time: '16:20', activity: 'Tren de retorno y traslado al hotel', detail: 'Llegada aproximada a Cusco a las 20:15 PM.' },
        ],
      },
    ],
  },
  {
    id: 'att-vinicunca-valle-rojo',
    negocioId: 2,
    title: 'Montaña Arcoiris Y Valle Rojo (Vinicunca) · Desayuno & Almuerzo Buffet',
    category: 'Montaña & Naturaleza',
    destination: 'Cuzco',
    durationLabel: '12 horas · Salida madrugada',
    operatorName: 'Transportes Cordillera Andina & Tours',
    score: 8.6,
    scoreLabel: 'Muy bien',
    reviewCount: 834,
    badge: 'Cancelación gratis',
    priceAdultPen: 115,
    priceYouthPen: 95,
    priceJuniorPen: 55,
    priceInfantPen: 0,
    photos: [
      BOOKING_IMAGES.vinicunca,
      BOOKING_IMAGES.humantay,
      BOOKING_IMAGES.valleSagrado,
    ],
    reasonsToGo: [
      'Visita en una sola ruta la Montaña de 7 Colores y el mirador secreto del Valle Rojo.',
      'Sprinter VIP con asientos reclinables, mantas térmicas y oxígeno medicinal a bordo.',
      'Desayuno buffet andino y almuerzo caliente incluidos.',
    ],
    included: [
      'Transporte turístico ida y vuelta desde Cusco',
      'Desayuno buffet + Almuerzo buffet andino',
      'Bastones de trekking + Oxígeno de emergencia + Botiquín',
      'Guía bilingüe especializado en alta montaña',
    ],
    notIncluded: [
      'Ticket comunal Vinicunca (S/ 25 nacional / S/ 35 extranjero en ruta)',
      'Caballo opcional de apoyo o cuatrimoto',
    ],
    accessibility: [
      'Altitud máxima 5,036 m s. n. m. Recomendado aclimatarse al menos 1 día en Cusco',
    ],
    languages: ['Español', 'Inglés'],
    timeSlots: ['04:00', '04:30', '05:00'],
    scoreBreakdown: {
      calidadGuia: 8.9,
      relacionCalidadPrecio: 8.8,
      facilidadAcceso: 8.2,
      valoracionGeneral: 8.6,
    },
    reviews: [
      {
        name: 'Valentina Paredes',
        score: 8.9,
        date: 'Hace 2 días',
        comment: 'Llegar temprano nos permitió ver Vinicunca despejada. El desayuno caliente después de bajar estuvo increíble.',
      },
    ],
    faqs: [
      {
        q: '¿Qué ropa llevar a Vinicunca?',
        a: 'Casaca cortaviento, guantes, gorro, bloqueador solar, lentes UV y zapatillas de trekking con buena tracción.',
      },
    ],
    durationDays: 1,
    itineraryDays: [
      {
        day: 1,
        title: 'Cusco → Cusipata → Vinicunca → Mirador Valle Rojo',
        altitude: '5,036 m s. n. m.',
        meals: 'Desayuno buffet + Almuerzo buffet andino',
        transport: 'Sprinter VIP con oxígeno medicinal',
        schedule: [
          { time: '04:30', activity: 'Salida de Cusco hacia Cusipata', detail: 'Ruta sur con manta térmica y mate de coca.' },
          { time: '06:45', activity: 'Desayuno buffet andino', detail: 'Reposición de energía antes del ascenso.' },
          { time: '08:30', activity: 'Caminata a Montaña 7 Colores y Valle Rojo', detail: 'Ascenso guiado de 1h 30m con bastones incluidos.' },
          { time: '13:00', activity: 'Almuerzo caliente y retorno', detail: 'Regreso a Plaza Regocijo en Cusco ~17:00 PM.' },
        ],
      },
    ],
  },
  {
    id: 'att-valle-sagrado-maras',
    negocioId: 2,
    title: 'Valle Sagrado VIP + Salineras de Maras, Moray, Chinchero y Ollantaytambo',
    category: 'Valle Sagrado',
    destination: 'Urubamba',
    durationLabel: '10 horas · Ideal antes de Machu Picchu',
    operatorName: "Q'eswachaka Perú Tours",
    score: 9.0,
    scoreLabel: 'Fantástico',
    reviewCount: 642,
    badge: 'Combinable con Tren',
    priceAdultPen: 165,
    priceYouthPen: 140,
    priceJuniorPen: 70,
    priceInfantPen: 0,
    photos: [
      BOOKING_IMAGES.valleSagrado,
      BOOKING_IMAGES.cuscoArco,
      BOOKING_IMAGES.gastronomy,
    ],
    reasonsToGo: [
      'Puedes terminar el tour en la estación de Ollantaytambo para abordar tu tren a Machu Picchu.',
      'Demostración textil tradicional en Chinchero con tintes naturales.',
      'Almuerzo buffet gourmet en Urubamba frente a las montañas.',
    ],
    included: [
      'Movilidad turística panorámica',
      'Guía oficial en historia inca',
      'Almuerzo buffet novoandino en Urubamba',
    ],
    notIncluded: [
      'Boleto Turístico del Cusco (BTC) e ingreso comunal a Maras (S/ 20)',
    ],
    accessibility: [
      'Caminatas moderadas en andenes arqueológicos',
    ],
    languages: ['Español', 'Inglés', 'Portugués'],
    timeSlots: ['07:00', '08:00'],
    scoreBreakdown: {
      calidadGuia: 9.3,
      relacionCalidadPrecio: 9.0,
      facilidadAcceso: 8.9,
      valoracionGeneral: 9.0,
    },
    reviews: [
      {
        name: 'Jorge Salgado',
        score: 9.2,
        date: 'Hace 5 días',
        comment: 'Perfecto para hacer conexión directo en Ollantaytambo sin volver a Cusco. Ahorramos horas de viaje.',
      },
    ],
    faqs: [
      {
        q: '¿Puedo quedarme en Ollantaytambo al final del tour?',
        a: 'Sí, solo indícalo al confirmar tu reserva y el guía coordinará tu descenso cerca de la estación de tren.',
      },
    ],
    durationDays: 1,
    itineraryDays: [
      {
        day: 1,
        title: 'Chinchero → Maras & Moray → Urubamba → Ollantaytambo',
        altitude: '2,870 m s. n. m.',
        meals: 'Almuerzo buffet novoandino en Urubamba',
        transport: 'Minivan panorámica VIP',
        schedule: [
          { time: '07:30', activity: 'Taller textil de Chinchero', detail: 'Teñido tradicional con cochinilla y lana de alpaca.' },
          { time: '09:45', activity: 'Andenes circulares de Moray y Salineras de Maras', detail: 'Visita a los más de 3,000 pozos de sal rosada inca.' },
          { time: '12:45', activity: 'Almuerzo buffet en el Valle Sagrado', detail: 'Cocina cusqueña frente al río Vilcanota.' },
          { time: '15:00', activity: 'Fortaleza de Ollantaytambo', detail: 'Posibilidad de conectar directo a tu tren a Machu Picchu.' },
        ],
      },
    ],
  },
  {
    id: 'att-laguna-humantay',
    negocioId: 2,
    title: 'Laguna Turquesa de Humantay · Expedición Amanecer Cordillera Vilcabamba',
    category: 'Montaña & Naturaleza',
    destination: 'Cuzco',
    durationLabel: '11 horas',
    operatorName: 'Transportes Cordillera Andina & Tours',
    score: 8.9,
    scoreLabel: 'Muy bien',
    reviewCount: 511,
    priceAdultPen: 120,
    priceYouthPen: 100,
    priceJuniorPen: 50,
    priceInfantPen: 0,
    photos: [
      BOOKING_IMAGES.humantay,
      BOOKING_IMAGES.vinicunca,
      BOOKING_IMAGES.valleSagrado,
    ],
    reasonsToGo: [
      'Aguas turquesas al pie del nevado sagrado Humantay (5,473 m).',
      'Desayuno y almuerzo buffet en Mollepata.',
    ],
    included: ['Transporte turístico', 'Desayuno y almuerzo', 'Guía + bastones + oxígeno'],
    notIncluded: ['Ingreso municipal Soraypampa (S/ 20)'],
    accessibility: ['Caminata de ascenso de 1h 30m (caballos locales disponibles en Soraypampa)'],
    languages: ['Español', 'Inglés'],
    timeSlots: ['04:30', '05:00'],
    scoreBreakdown: {
      calidadGuia: 9.1,
      relacionCalidadPrecio: 9.0,
      facilidadAcceso: 8.5,
      valoracionGeneral: 8.9,
    },
    reviews: [
      {
        name: 'Paula Ríos',
        score: 9.0,
        date: 'Hace 6 días',
        comment: 'Paisaje irreal. Los bastones incluidos nos ayudaron muchísimo en la subida.',
      },
    ],
    faqs: [
      {
        q: '¿A qué hora se regresa a Cusco?',
        a: 'Aproximadamente a las 17:30 PM en las cercanías de la Plaza de Armas.',
      },
    ],
    durationDays: 1,
    itineraryDays: [
      {
        day: 1,
        title: 'Cusco → Mollepata → Soraypampa → Laguna Humantay',
        altitude: '4,200 m s. n. m.',
        meals: 'Desayuno y Almuerzo buffet',
        transport: 'Transporte turístico panorámico',
        schedule: [
          { time: '04:30', activity: 'Recojo y viaje hacia Mollepata', detail: 'Desayuno andino en ruta.' },
          { time: '08:30', activity: 'Inicio de caminata desde Soraypampa', detail: 'Ascenso escénico con vistas del nevado Salkantay.' },
          { time: '10:15', activity: 'Laguna Turquesa de Humantay', detail: 'Tiempo libre para fotografías y ceremonia andina.' },
          { time: '13:30', activity: 'Almuerzo y regreso a Cusco', detail: 'Llegada estimada a las 17:30 PM.' },
        ],
      },
    ],
  },
  {
    id: 'att-city-tour-4-ruinas',
    negocioId: 2,
    title: 'City Tour Cusco + Sacsayhuamán, Qorikancha, Qenqo, Puka Pukara y Tambomachay',
    category: 'Ciudad & Cultura',
    destination: 'Cuzco',
    durationLabel: '5 horas · Tarde panorámica',
    operatorName: "Q'eswachaka Perú Tours",
    score: 8.7,
    scoreLabel: 'Muy bien',
    reviewCount: 730,
    priceAdultPen: 75,
    priceYouthPen: 60,
    priceJuniorPen: 35,
    priceInfantPen: 0,
    photos: [
      BOOKING_IMAGES.sanBlas,
      BOOKING_IMAGES.cuscoArco,
      BOOKING_IMAGES.valleSagrado,
    ],
    reasonsToGo: [
      'La mejor introducción de medio día para aclimatarte mientras conoces los templos incas.',
      'Vistas panorámicas de todo el Cusco desde Cristo Blanco y Sacsayhuamán.',
    ],
    included: ['Transporte turístico', 'Guía profesional de historia', 'Asistencia en ingreso'],
    notIncluded: ['Boleto Turístico Parcial e ingreso Qorikancha'],
    accessibility: ['Recorrido suave ideal para el primer día en Cusco'],
    languages: ['Español', 'Inglés'],
    timeSlots: ['09:00', '13:30'],
    scoreBreakdown: {
      calidadGuia: 9.0,
      relacionCalidadPrecio: 8.8,
      facilidadAcceso: 9.1,
      valoracionGeneral: 8.7,
    },
    reviews: [
      {
        name: 'Carlos Navarro',
        score: 8.8,
        date: 'Hace 4 días',
        comment: 'Excelente primer tour del día de llegada. Muy didáctico y sin apuros.',
      },
    ],
    faqs: [
      {
        q: '¿Puedo hacerlo el mismo día que llego en vuelo de la mañana?',
        a: 'Sí, el turno de las 13:30 es perfecto si aterrizas en Cusco antes del mediodía.',
      },
    ],
    durationDays: 1,
    itineraryDays: [
      {
        day: 1,
        title: 'Qorikancha → Sacsayhuamán → Qenqo → Puka Pukara → Tambomachay',
        altitude: '3,700 m s. n. m.',
        meals: 'No incluidas (paradas panorámicas)',
        transport: 'Bus turístico panorámico',
        schedule: [
          { time: '13:30', activity: 'Templo del Sol Qorikancha', detail: 'Explicación de la arquitectura antisísmica inca.' },
          { time: '14:45', activity: 'Fortaleza megalítica de Sacsayhuamán', detail: 'Recorrido por murallas zigzagueantes y mirador.' },
          { time: '16:15', activity: 'Qenqo, Puka Pukara y Tambomachay', detail: 'Santuario ritual y fuentes sagradas de agua.' },
        ],
      },
    ],
  },
  {
    id: 'att-machu-valle-2d1n',
    negocioId: 2,
    title: 'Valle Sagrado + Machu Picchu Amanecer · Tour 2 Días / 1 Noche (Hotel + Tren)',
    category: 'Paquetes por Días',
    destination: 'Machu Picchu',
    durationLabel: '2 Días / 1 Noche · Hotel 3★/4★ en Aguas Calientes',
    operatorName: "Q'eswachaka Perú Tours · Operador Oficial Cusco",
    score: 9.5,
    scoreLabel: 'Excepcional',
    reviewCount: 492,
    badge: 'Itinerario 2 Días',
    priceAdultPen: 1180,
    priceYouthPen: 990,
    priceJuniorPen: 480,
    priceInfantPen: 0,
    photos: [
      BOOKING_IMAGES.machuPicchu,
      BOOKING_IMAGES.valleSagrado,
      BOOKING_IMAGES.hotelLobby,
      BOOKING_IMAGES.sanBlas,
    ],
    reasonsToGo: [
      'Recorre el Valle Sagrado completo el Día 1 y duerme al pie de Machu Picchu.',
      'Ingresa en el primer turno de la mañana para disfrutar la salida del sol sin prisas.',
      'Incluye tren Vistadome/Expedition, hotel en Aguas Calientes y guía privado.',
    ],
    included: [
      'Día 1: Tour Valle Sagrado + Almuerzo buffet en Urubamba',
      'Tren panorámico Ollantaytambo → Aguas Calientes',
      '1 noche de hotel boutique con desayuno incluido',
      'Día 2: Bus Consettur + Ingreso Machu Picchu + Guía oficial + Tren retorno',
    ],
    notIncluded: ['Boleto Turístico del Cusco (BTC)', 'Almuerzo del Día 2'],
    accessibility: ['Ideal para familias y viajeros que prefieren ritmo descansado sin madrugar desde Cusco'],
    languages: ['Español', 'Inglés', 'Portugués'],
    timeSlots: ['07:30', '08:00'],
    scoreBreakdown: {
      calidadGuia: 9.6,
      relacionCalidadPrecio: 9.4,
      facilidadAcceso: 9.5,
      valoracionGeneral: 9.5,
    },
    reviews: [
      {
        name: 'Luciana Mendoza',
        score: 9.7,
        date: 'Hace 2 días',
        comment: 'Dormir en Aguas Calientes cambia totalmente la experiencia. Subimos descansados a las 6:00 AM.',
      },
    ],
    faqs: [
      {
        q: '¿Qué pasa con nuestras maletas grandes mientras vamos a Machu Picchu?',
        a: 'Se guardan de forma segura en tu hotel de Cusco y te llevas solo una mochila de mano para la noche en Aguas Calientes.',
      },
    ],
    durationDays: 2,
    itineraryDays: [
      {
        day: 1,
        title: 'Cusco → Pisac → Urubamba → Ollantaytambo → Aguas Calientes',
        altitude: '2,870 m → 2,040 m',
        meals: 'Almuerzo buffet novoandino en Urubamba',
        transport: 'Van turística + Tren panorámico',
        schedule: [
          { time: '07:30', activity: 'Recojo en Cusco y mirador de Taray', detail: 'Vista aérea del Valle Sagrado y mercado artesanal de Pisac.' },
          { time: '12:30', activity: 'Almuerzo buffet en Urubamba', detail: 'Gastronomía típica del valle.' },
          { time: '15:00', activity: 'Parque Arqueológico de Ollantaytambo', detail: 'Templo del Sol y andenes reales.' },
          { time: '19:04', activity: 'Tren hacia Aguas Calientes & Check-in Hotel', detail: 'Recepción en estación y descanso.' },
        ],
      },
      {
        day: 2,
        title: 'Amanecer en Machu Picchu → Aguas Calientes → Cusco',
        altitude: '2,430 m s. n. m.',
        meals: 'Desayuno en hotel',
        transport: 'Bus Consettur + Tren panorámico + Traslado privado',
        schedule: [
          { time: '06:00', activity: 'Desayuno y bus hacia la ciudadela', detail: 'Subida escénica por el camino Hiram Bingham.' },
          { time: '07:00', activity: 'Tour guiado Circuito Clásico (2h 30m)', detail: 'Fotografía postal, sector urbano y templos sagrados.' },
          { time: '14:55', activity: 'Tren panorámico de retorno', detail: 'Traslado privado desde Ollantaytambo a tu hotel en Cusco.' },
        ],
      },
    ],
  },
  {
    id: 'att-cusco-imperial-4d3n',
    negocioId: 2,
    title: 'Cusco Imperial + Valle Sagrado + Machu Picchu + Vinicunca (4 Días / 3 Noches)',
    category: 'Paquetes por Días',
    destination: 'Cuzco',
    durationLabel: '4 Días / 3 Noches · Circuito Completo Cusco',
    operatorName: "Q'eswachaka Perú Tours · Expediciones VIP",
    score: 9.6,
    scoreLabel: 'Excepcional',
    reviewCount: 386,
    badge: 'Circuito 4 Días',
    priceAdultPen: 2150,
    priceYouthPen: 1850,
    priceJuniorPen: 920,
    priceInfantPen: 0,
    photos: [
      BOOKING_IMAGES.machuPicchu,
      BOOKING_IMAGES.vinicunca,
      BOOKING_IMAGES.valleSagrado,
      BOOKING_IMAGES.cuscoArco,
    ],
    reasonsToGo: [
      'Aclimatación progresiva diseñada por especialistas cusqueños: ciudad → valle → Machu Picchu → 7 Colores.',
      'Incluye 3 noches de hotel 4★ con desayuno, tren Vistadome, entradas y traslados aeropuerto.',
    ],
    included: [
      'Traslados aeropuerto Cusco (llegada y salida)',
      '2 noches en Cusco + 1 noche en Aguas Calientes con desayunos',
      'City Tour + Valle Sagrado + Machu Picchu + Montaña de 7 Colores',
      'Tren panorámico ida y vuelta + Buses + Guías oficiales',
    ],
    notIncluded: ['Vuelos domésticos (puedes añadirlos en pestaña Vuelos)', 'Cenas libres'],
    accessibility: ['Apto para viajeros que buscan itinerario 100% organizado sin preocupaciones'],
    languages: ['Español', 'Inglés'],
    timeSlots: ['08:00', '09:00'],
    scoreBreakdown: {
      calidadGuia: 9.7,
      relacionCalidadPrecio: 9.5,
      facilidadAcceso: 9.4,
      valoracionGeneral: 9.6,
    },
    reviews: [
      {
        name: 'Fernando & Sofía',
        score: 9.8,
        date: 'Hace 1 semana',
        comment: 'El orden de los días nos ayudó a no sufrir de soroche y conocer todo Cusco en 4 días.',
      },
    ],
    faqs: [
      {
        q: '¿Puedo personalizar los hoteles o añadir días extra?',
        a: 'Sí, también puedes usar la pestaña "Arma tu Paquete a Medida" para elegir hotel específico, categoría de tren y vuelos.',
      },
    ],
    durationDays: 4,
    itineraryDays: [
      {
        day: 1,
        title: 'Llegada a Cusco + City Tour Arqueológico (Aclimatación)',
        altitude: '3,399 m s. n. m.',
        meals: 'Mate de coca de bienvenida',
        transport: 'Traslado Aeropuerto + Bus turístico',
        schedule: [
          { time: '10:00', activity: 'Recepción en Aeropuerto Velasco Astete', detail: 'Traslado a tu casona hotel en el Centro Histórico.' },
          { time: '13:30', activity: 'City Tour Cusco: Qorikancha & 4 Ruinas', detail: 'Visita guiada suave a Sacsayhuamán, Qenqo y Tambomachay.' },
        ],
      },
      {
        day: 2,
        title: 'Valle Sagrado de los Incas → Tren a Aguas Calientes',
        altitude: '2,870 m → 2,040 m',
        meals: 'Desayuno + Almuerzo buffet en Urubamba',
        transport: 'Minivan VIP + Tren Vistadome',
        schedule: [
          { time: '07:45', activity: 'Pisac, Maras, Moray & Ollantaytambo', detail: 'Jornada completa entre terrazas agrícolas y salineras.' },
          { time: '19:04', activity: 'Tren nocturno a Machu Picchu Pueblo', detail: 'Alojamiento en hotel boutique junto al río.' },
        ],
      },
      {
        day: 3,
        title: 'Ciudadela Inca de Machu Picchu → Retorno a Cusco',
        altitude: '2,430 m s. n. m.',
        meals: 'Desayuno en hotel',
        transport: 'Bus Consettur + Tren panorámico + Van privada',
        schedule: [
          { time: '07:00', activity: 'Visita guiada en Machu Picchu', detail: 'Acceso al Circuito Clásico con guía historiador.' },
          { time: '16:20', activity: 'Retorno en tren hacia Cusco', detail: 'Noche libre en Plaza de Armas.' },
        ],
      },
      {
        day: 4,
        title: 'Montaña de 7 Colores Vinicunca → Despedida',
        altitude: '5,036 m s. n. m.',
        meals: 'Desayuno + Almuerzo buffet',
        transport: 'Sprinter VIP con oxígeno',
        schedule: [
          { time: '04:30', activity: 'Expedición a Vinicunca y Valle Rojo', detail: 'Ascenso con bastones y vistas panorámicas del Ausangate.' },
          { time: '17:00', activity: 'Retorno a Cusco / Traslado final', detail: 'Fin de la experiencia imperial.' },
        ],
      },
    ],
  },
];

// Armador de Paquetes a Medida (Cusco + Machu Picchu + Trenes + Hotel + Vuelo)
export type PackageAgencyKey = 'NEG-TU-01' | 'NEG-TU-02' | 'NEG-VU-01';

export interface CustomPackageTrainTier {
  id: string;
  name: string;
  operator: string;
  badge: string;
  desc: string;
  pricePerPersonPen: number;
  agencyKey: PackageAgencyKey;
  agencyName: string;
}

export interface CustomPackageCircuitTier {
  id: string;
  name: string;
  desc: string;
  pricePerPersonPen: number;
  agencyKey: PackageAgencyKey;
  agencyName: string;
}

export interface CustomPackageTourAddon {
  id: string;
  title: string;
  duration: string;
  pricePerPersonPen: number;
  photo: string;
  agencyKey: PackageAgencyKey;
  agencyName: string;
}

export const CUSTOM_PACKAGE_TRAINS: CustomPackageTrainTier[] = [
  {
    id: 'train-expedition',
    name: 'Tren Turístico Expedition / Voyager',
    operator: 'Ruta Ollantaytambo ↔ Machu Picchu',
    badge: 'Esencial · Mejor precio',
    desc: 'Ventanas panorámicas ampliadas, ambiente andino y múltiples horarios de salida.',
    pricePerPersonPen: 390,
    agencyKey: 'NEG-TU-02',
    agencyName: 'Andes Heritage Concierge',
  },
  {
    id: 'train-vistadome',
    name: 'Tren Panorámico Vistadome 360°',
    operator: 'Ruta Ollantaytambo / Poroy ↔ Machu Picchu',
    badge: 'Coupon VISTA10 · -10%',
    desc: 'Techo y ventanales panorámicos 360°, snack andino gourmet y show cultural a bordo.',
    pricePerPersonPen: 540,
    agencyKey: 'NEG-TU-01',
    agencyName: 'Apu Salkantay Atelier',
  },
  {
    id: 'train-observatory',
    name: 'Tren Vistadome Observatory & Balcón',
    operator: 'Coche Observatorio con música en vivo',
    badge: 'Luxury Andino',
    desc: 'Acceso exclusivo al coche mirador al aire libre, cata andina y asientos preferenciales.',
    pricePerPersonPen: 685,
    agencyKey: 'NEG-VU-01',
    agencyName: 'Cusco Sky Flights & Paquetes',
  },
];

export const CUSTOM_PACKAGE_CIRCUITS: CustomPackageCircuitTier[] = [
  {
    id: 'circuit-2',
    name: 'Circuito 2 Clásico · Foto Postal + Ciudadela',
    desc: 'Ruta completa por la Casa del Guardián, Templo del Sol, Plaza Sagrada e Intihuatana.',
    pricePerPersonPen: 215,
    agencyKey: 'NEG-TU-01',
    agencyName: 'Apu Salkantay Atelier',
  },
  {
    id: 'circuit-1',
    name: 'Circuito 1 Panorámico · Terrazas Superiores',
    desc: 'Vista postal emblemática desde las plataformas altas sin largas escalinatas.',
    pricePerPersonPen: 195,
    agencyKey: 'NEG-TU-02',
    agencyName: 'Andes Heritage Concierge',
  },
  {
    id: 'circuit-3',
    name: 'Circuito 3 Realeza · Sector Agrícola & Huayna Picchu (opcional)',
    desc: 'Zona baja ceremonial ideal para caminatas tranquilas y acceso a templos reales.',
    pricePerPersonPen: 235,
    agencyKey: 'NEG-VU-01',
    agencyName: 'Cusco Sky Flights & Paquetes',
  },
];

export const CUSTOM_PACKAGE_TOURS: CustomPackageTourAddon[] = [
  {
    id: 'pkg-tour-valle',
    title: 'Valle Sagrado VIP + Maras & Moray + Almuerzo',
    duration: 'Día completo',
    pricePerPersonPen: 165,
    photo: BOOKING_IMAGES.valleSagrado,
    agencyKey: 'NEG-TU-01',
    agencyName: 'Apu Salkantay Atelier',
  },
  {
    id: 'pkg-tour-machu-express',
    title: 'Machu Picchu Citadel Full Day con Guía Bilingüe',
    duration: 'Día completo',
    pricePerPersonPen: 280,
    photo: BOOKING_IMAGES.machuPicchu,
    agencyKey: 'NEG-TU-01',
    agencyName: 'Apu Salkantay Atelier',
  },
  {
    id: 'pkg-tour-vinicunca',
    title: 'Montaña de 7 Colores (Vinicunca) & Valle Rojo',
    duration: 'Día completo',
    pricePerPersonPen: 115,
    photo: BOOKING_IMAGES.vinicunca,
    agencyKey: 'NEG-TU-02',
    agencyName: 'Andes Heritage Concierge',
  },
  {
    id: 'pkg-tour-city',
    title: 'City Tour Cusco + Sacsayhuamán & Qorikancha',
    duration: 'Medio día',
    pricePerPersonPen: 75,
    photo: BOOKING_IMAGES.sanBlas,
    agencyKey: 'NEG-TU-02',
    agencyName: 'Andes Heritage Concierge',
  },
  {
    id: 'pkg-tour-humantay',
    title: 'Laguna Turquesa Humantay con desayuno & almuerzo',
    duration: 'Día completo',
    pricePerPersonPen: 120,
    photo: BOOKING_IMAGES.humantay,
    agencyKey: 'NEG-VU-01',
    agencyName: 'Cusco Sky Flights & Paquetes',
  },
  {
    id: 'pkg-tour-maras',
    title: 'Salineras de Maras + Andenes de Moray Atardecer',
    duration: 'Medio día',
    pricePerPersonPen: 95,
    photo: BOOKING_IMAGES.valleSagrado,
    agencyKey: 'NEG-VU-01',
    agencyName: 'Cusco Sky Flights & Paquetes',
  },
];

export const CUSTOM_PACKAGE_PRESETS = [
  {
    id: 'preset-clasico-4d',
    title: 'Cusco & Machu Picchu Clásico · 4 Días / 3 Noches',
    subtitle: 'Hotel 4★ Centro + Tren Vistadome + Circuito 2 + Valle Sagrado + Traslados CUZ',
    days: 4,
    hotelId: 'hotel-anki-cusco',
    trainId: 'train-vistadome',
    circuitId: 'circuit-2',
    tourIds: ['pkg-tour-valle', 'pkg-tour-machu-express'],
    includeFlight: false,
    includeTransfer: true,
    photo: BOOKING_IMAGES.machuPicchu,
    agencyKey: 'NEG-TU-01' as PackageAgencyKey,
    agencyName: 'Apu Salkantay Atelier',
  },
  {
    id: 'preset-aventura-5d',
    title: 'Cusco Aventura Total (Vinicunca + City + Expedition) · 5D/4N',
    subtitle: 'Hotel + Vuelo LIM-CUZ + Tren Expedition + Circuito 1 + Vinicunca + City Tour',
    days: 5,
    hotelId: 'hotel-paccha-cusco',
    trainId: 'train-expedition',
    circuitId: 'circuit-1',
    tourIds: ['pkg-tour-vinicunca', 'pkg-tour-city'],
    includeFlight: true,
    includeTransfer: true,
    photo: BOOKING_IMAGES.vinicunca,
    agencyKey: 'NEG-TU-02' as PackageAgencyKey,
    agencyName: 'Andes Heritage Concierge',
  },
  {
    id: 'preset-luxury-valle',
    title: 'Luxury Andino Retreat (Humantay + Maras + Observatory 360°) · 4D/3N',
    subtitle: 'Tambo del Valle 5★ + Tren Observatory + Circuito 3 + Humantay + SUV VIP',
    days: 4,
    hotelId: 'hotel-valle-sagrado-lodge',
    trainId: 'train-observatory',
    circuitId: 'circuit-3',
    tourIds: ['pkg-tour-humantay', 'pkg-tour-maras'],
    includeFlight: false,
    includeTransfer: true,
    photo: BOOKING_IMAGES.valleSagrado,
    agencyKey: 'NEG-VU-01' as PackageAgencyKey,
    agencyName: 'Cusco Sky Flights & Paquetes',
  },
];

// ============================================================================
// 5. TRASLADOS (AEROPUERTO / ESTACIÓN / HOTEL / PRIVADO)
// ============================================================================
export interface BookingTransferTier {
  id: string;
  name: string;
  subtitle: string;
  maxPassengers: number;
  maxLuggage: number;
  basePricePen: number;
  perKmPen: number;
  highlights: string[];
  photo: string;
}

export const TRANSFER_LOCATIONS_CUSCO = [
  { id: 'cuz-airport', label: 'Aeropuerto Int. Alejandro Velasco Astete (CUZ)', zone: 'Velasco Astete' },
  { id: 'cusco-plaza', label: 'Plaza de Armas / Centro Histórico de Cusco', zone: 'Centro' },
  { id: 'ollanta-station', label: 'Estación de Tren Ollantaytambo', zone: 'Valle Sagrado (62 km)' },
  { id: 'poroy-station', label: 'Estación de Tren Poroy', zone: 'Poroy (14 km)' },
  { id: 'urubamba-valley', label: 'Hoteles en Urubamba / Valle Sagrado', zone: 'Valle Sagrado (54 km)' },
  { id: 'wanchaq-station', label: 'Estación Wanchaq / Terminal Terrestre Cusco', zone: 'Wanchaq' },
];

export const BOOKING_TRANSFER_TIERS: BookingTransferTier[] = [
  {
    id: 'tr-estandar',
    name: 'Sedán Estándar',
    subtitle: 'Toyota Corolla / Hyundai Elantra o similar',
    maxPassengers: 3,
    maxLuggage: 3,
    basePricePen: 32,
    perKmPen: 2.8,
    highlights: ['Seguimiento de vuelo en vivo', 'Espera gratuita 45 min en CUZ', 'Cancelación gratis 24h'],
    photo: BOOKING_IMAGES.taxi,
  },
  {
    id: 'tr-executive',
    name: 'Executive Luxury',
    subtitle: 'Sedán Ejecutivo o SUV Híbrida · Chofer bilingüe',
    maxPassengers: 3,
    maxLuggage: 4,
    basePricePen: 54,
    perKmPen: 3.4,
    highlights: ['Meet & Greet con cartel en llegadas', 'Agua + caramelos de coca a bordo', 'Wi-Fi portátil'],
    photo: BOOKING_IMAGES.hotelLobby,
  },
  {
    id: 'tr-suv-4x4',
    name: 'SUV / Van H1 / Staria Familiar',
    subtitle: 'Ideal para familias y equipaje amplio de montaña',
    maxPassengers: 7,
    maxLuggage: 7,
    basePricePen: 78,
    perKmPen: 4.1,
    highlights: ['Asientos amplios reclinables', 'Botiquín + oxígeno de cortesía', 'Silla de bebé bajo pedido'],
    photo: BOOKING_IMAGES.valleSagrado,
  },
  {
    id: 'tr-sprinter-vip',
    name: 'Sprinter Turística VIP',
    subtitle: 'Mercedes-Benz Sprinter hasta 15 pasajeros',
    maxPassengers: 15,
    maxLuggage: 15,
    basePricePen: 135,
    perKmPen: 5.5,
    highlights: ['Cabina climatizada alta', 'Bodega trasera independiente', 'Ideal grupos Cusco ↔ Ollantaytambo'],
    photo: BOOKING_IMAGES.machuPicchu,
  },
];

export const TRANSFER_HOW_IT_WORKS = [
  {
    step: 1,
    title: 'Reserva tu traslado en segundos',
    desc: 'Indica recogida, destino (Aeropuerto CUZ, hotel o estación de tren), horario y número de pasajeros.',
  },
  {
    step: 2,
    title: 'Confirmación inmediata con PIN',
    desc: 'Recibe el código de tu traslado y los datos del conductor verificado por La Chuspa.',
  },
  {
    step: 3,
    title: 'Te recibimos al llegar',
    desc: 'Tu conductor monitorea retrasos de vuelo o tren y te espera con cartel personalizado en puerta.',
  },
  {
    step: 4,
    title: 'Viaje seguro y directo',
    desc: 'Tarifa cerrada sin sorpresas ni cobros ocultos, con cancelación gratuita hasta 24h antes.',
  },
];

export const TRANSFER_FAQS = [
  {
    q: '¿Qué pasa si mi vuelo a Cusco se retrasa o cambia de horario?',
    a: 'Monitoreamos tu número de vuelo automáticamente. El conductor ajustará la hora de encuentro en Velasco Astete sin cargos adicionales.',
  },
  {
    q: '¿Puedo reservar ida y vuelta (por ejemplo Aeropuerto CUZ ↔ Plaza de Armas)?',
    a: 'Sí. Activa "Ida y vuelta" arriba para programar tu recojo de retorno al aeropuerto o a la estación de Ollantaytambo con un 8% de descuento automático.',
  },
  {
    q: '¿Puedo cancelar gratis mi traslado?',
    a: 'Puedes cancelar o modificar tu horario sin costo hasta 24 horas antes de la hora de recogida programada.',
  },
];

// ============================================================================
// HELPER DE SINCRONIZACIÓN CON NEGOCIOS REALES EN DIRECTORIO DE LA CHUSPA
// ============================================================================
export function resolveTargetNegocioId(
  directorio: DirectorioNegocio[],
  preferredRubro: Rubro,
  fallbackId: number
): { negocioId: number; negocioNombre: string } {
  const exact = directorio.find((d) => d.rubro === preferredRubro && d.en_linea === 1);
  if (exact) return { negocioId: exact.id, negocioNombre: exact.nombre };
  const anyByRubro = directorio.find((d) => d.rubro === preferredRubro);
  if (anyByRubro) return { negocioId: anyByRubro.id, negocioNombre: anyByRubro.nombre };
  const firstActive = directorio[0];
  if (firstActive) return { negocioId: firstActive.id, negocioNombre: firstActive.nombre };
  return {
    negocioId: fallbackId,
    negocioNombre:
      preferredRubro === 'HOTEL'
        ? 'Casa ANKI Hotel Cusco'
        : preferredRubro === 'TURISMO'
        ? "Q'eswachaka Perú Tours"
        : 'Transportes Cordillera Andina',
  };
}

export function mergeHotelsWithAerialUnits(
  baseHotels: BookingHotelProperty[],
  aerialUnits: ReservableUnit[]
): BookingHotelProperty[] {
  const existingNames = new Set(baseHotels.map((h) => h.name.toLowerCase()));
  const extraHotels: BookingHotelProperty[] = aerialUnits
    .filter((u) => u.type === 'hotel' && !existingNames.has(u.name.toLowerCase()))
    .map((u) => {
      const z = (u.zone || '').toLowerCase();
      const city: BookingHotelProperty['city'] = z.includes('urubamba')
        ? 'Urubamba'
        : z.includes('aguas') || z.includes('machu picchu')
        ? 'Aguas Calientes'
        : z.includes('lima') || z.includes('miraflores')
        ? 'Lima'
        : z.includes('arequipa')
        ? 'Arequipa'
        : z.includes('puno') || z.includes('titicaca')
        ? 'Puno'
        : 'Cuzco';
      return {
        id: `aerial-${u.id}`,
        negocioId: Number(u.businessId) || 4,
        name: u.name,
        city,
        zone: u.zone || 'Cusco Centro',
        address: u.zone || 'Centro Histórico, Cusco',
        distanceCenterLabel: 'A 0.6 km de tu ubicación Sky View',
        lodgingCategory: u.lodgingCategory || 'hotel_3',
        hasPool: Boolean(u.hasPool),
        stars: u.stars || 4,
        score: Number(((u.rating || 4.7) * 1.9).toFixed(1)),
        scoreLabel: (u.rating || 4.7) >= 4.7 ? 'Fantástico' : 'Muy bien',
        reviewCount: 185,
        lat: u.lat,
        lng: u.lng,
        photos: [
          BOOKING_IMAGES.hotelLobby,
          BOOKING_IMAGES.roomDouble,
          BOOKING_IMAGES.roomMatrimonial,
          BOOKING_IMAGES.roomBathroom,
        ],
        subScores: {
          ubicacion: 9.2,
          limpieza: 9.0,
          comodidad: 8.9,
          personal: 9.1,
          calidadPrecio: 8.8,
        },
        amenities: [
          'Wi-Fi gratis',
          'Desayuno andino incluido',
          ...(u.hasPool ? ['Piscina temperada incluida'] : []),
          'Calefacción & Agua caliente 24h',
          'Sincronizado con Mapa Aéreo Sky View',
        ],
        description:
          u.subtitleBadge
            ? `${u.subtitleBadge} · Alojamiento conectado en tiempo real con La Chuspa y disponible en el Mapa Aéreo Sky View.`
            : 'Alojamiento conectado en tiempo real con La Chuspa y disponible en el Mapa Aéreo Sky View.',
        nearbyLandmarks: [
          { name: 'Plaza de Armas', distance: '450 m', mode: 'A pie' },
          { name: 'Aeropuerto / Terminal', distance: '15 min', mode: 'En coche' },
        ],
        reviews: [
          {
            id: `rev-${u.id}`,
            guestName: 'Viajero Verificado',
            country: 'Perú',
            score: 9.0,
            stayType: 'Reserva verificada',
            comment: 'Excelente atención y confirmación instantánea con PIN de La Chuspa.',
          },
        ],
        rooms: (u.rooms || []).map((r) => ({
          id: r.id,
          name: r.label,
          roomType: r.roomType || 'Doble',
          sizeM2: r.sizeM2 || 28,
          guests: r.capacityGuests || 2,
          bedLabel: r.bedSummary || 'Cama confort andino',
          breakfastIncluded: r.breakfastIncluded ?? true,
          freeCancellation: r.freeCancellation ?? true,
          noPrepayment: true,
          noCardNeeded: true,
          unitsLeft: r.status === 'available' ? 2 : 0,
          originalPricePen: Math.round(r.price * 1.15),
          pricePen: Math.round(r.price),
          highlights: (r.amenities || []).slice(0, 3),
          photo:
            r.roomType === 'Suite'
              ? BOOKING_IMAGES.roomSuite
              : r.roomType === 'Matrimonial'
              ? BOOKING_IMAGES.roomMatrimonial
              : r.roomType === 'Doble' || r.roomType === 'Triple' || r.roomType === 'Cuádruple' || r.roomType === 'Múltiple'
              ? BOOKING_IMAGES.roomDouble
              : BOOKING_IMAGES.roomStandard,
        })),
        linkedUnitId: u.id,
      };
    });
  return [...baseHotels, ...extraHotels];
}
