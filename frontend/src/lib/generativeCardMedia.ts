import cuscoCraftsToolsImg from '../assets/images/cusco_crafts_tools_card_1796238085375.jpg';
import cuscoGastronomyImg from '../assets/images/cusco_gastronomy_card_1796238083468.jpg';
import cuscoHotelImg from '../assets/images/cusco_hotel_card_1796238084694.jpg';
import cuscoMarketBodegaImg from '../assets/images/cusco_market_bodega_card_1796238085409.jpg';
import cuscoPharmacyImg from '../assets/images/cusco_pharmacy_card_1796238084464.jpg';
import cuscoTaxiImg from '../assets/images/cusco_taxi_card_1796238085176.jpg';
import { isSafePhotoUrl } from './imageUpload.ts';
import type { ConciergeOpcion, Rubro } from '../types.ts';

export type GenerativeBentoIntent =
  | 'PROXIMITY_MAP'
  | 'CULINARY_MENU'
  | 'HARDWARE_SPECS'
  | 'FLIPCARD_MOSAIC';

export interface GenerativeUiPlan {
  intent: GenerativeBentoIntent;
  headline: string;
  explanation: string;
  primaryZoneLabel: string;
  mapSpanClass: string;
  mapHeightClass: string;
  secondarySpanClass: string;
  defaultView: 'BENTO_MAP' | 'FLIPCARD';
}

const TRAVEL_IMAGES = [
  './assets/travel/machu_picchu_hero.jpg',
  './assets/travel/valle_sagrado.jpg',
  './assets/travel/cusco_sanblas.jpg',
  './assets/travel/laguna_humantay.jpg',
  './assets/travel/vinicunca_rainbow.jpg',
];

function normalizeForMatch(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Selecciona una imagen verificada local (o foto subida del comercio si es segura)
 * evitando URLs externas frágiles y garantizando carga instantánea en Flipcards.
 */
export function resolveFlipcardPhoto(params: {
  fotoUrl?: string | null;
  categoria?: Rubro;
  textHint?: string;
  index?: number;
}): string {
  if (isSafePhotoUrl(params.fotoUrl)) {
    return params.fotoUrl as string;
  }
  const hay = normalizeForMatch(params.textHint || '');
  const idx = Math.abs(params.index || 0);

  if (/machu\s*picchu|machupicchu/.test(hay)) return TRAVEL_IMAGES[0];
  if (/valle sagrado|ollantaytambo|maras|moray|pisac/.test(hay)) return TRAVEL_IMAGES[1];
  if (/san blas|city tour|centro historico|qorikancha/.test(hay)) return TRAVEL_IMAGES[2];
  if (/humantay|laguna|salkantay/.test(hay)) return TRAVEL_IMAGES[3];
  if (/vinicunca|7 colores|arcoiris|montana/.test(hay)) return TRAVEL_IMAGES[4];

  if (
    /ferreteria|clavo|tornillo|cemento|tubo|taladro|herramienta|sastre|costura|gasfitero|plomero|electricista|carpintero|albanil|mecanico|cerrajero|soldador|tecnico|oficio/.test(
      hay
    )
  ) {
    return cuscoCraftsToolsImg;
  }
  if (/bodega|minimarket|market|abarrote|panader|pan andino|campo|agro|papa|cafe/.test(hay)) {
    return cuscoMarketBodegaImg;
  }
  if (/farmacia|botica|soroche|oxigeno|medicina|salud|pastilla|veterinaria/.test(hay)) {
    return cuscoPharmacyImg;
  }
  if (/hotel|hospedaje|hostal|suite|alojamiento|housekeeping|habitacion/.test(hay)) {
    return cuscoHotelImg;
  }
  if (/taxi|movilidad|sedan|suv|aeropuerto|chofer|van|auto/.test(hay)) {
    return cuscoTaxiImg;
  }
  if (/restaurante|gastronomia|menu|almuerzo|cena|plato|ceviche|brasa|chicha|cicciolina|comida/.test(hay)) {
    return cuscoGastronomyImg;
  }

  switch (params.categoria) {
    case 'TRANSPORTE':
      return cuscoTaxiImg;
    case 'FARMACIA':
      return cuscoPharmacyImg;
    case 'HOTEL':
      return cuscoHotelImg;
    case 'TURISMO':
      return TRAVEL_IMAGES[idx % TRAVEL_IMAGES.length];
    case 'CASA_CAMBIO':
      return cuscoHotelImg;
    case 'RESTAURANTE':
    default:
      return idx % 3 === 1 ? cuscoMarketBodegaImg : cuscoGastronomyImg;
  }
}

/**
 * Motor de UI Generativa: adapta la proporción de las tarjetas Bento y los datos destacados
 * según la intención del usuario (cercanía/mapa vs comida/menú vs especificaciones técnicas vs galería Flipcard).
 */
export function buildGenerativeUiPlan(params: {
  query: string;
  activeCategory: Rubro;
  modoResultado: 'NEGOCIOS' | 'PRODUCTOS';
  opciones: ConciergeOpcion[];
}): GenerativeUiPlan {
  const q = normalizeForMatch(params.query);

  const asksProximity =
    /\b(cerca|cercano|cercana|cercanos|cercanas|distancia|ubicacion|gps|mapa|como llegar|llegar|mas proximo|alrededor|abierto ahora|abierta|de turno|24h|aqui)\b/.test(
      q
    );
  const asksFoodOrMenu =
    params.activeCategory === 'RESTAURANTE' &&
    !/\b(ferreteria|clavo|tornillo|sastre|gasfitero|electricista|carpintero|albanil|mecanico)\b/.test(q) &&
    (params.modoResultado === 'PRODUCTOS' ||
      /\b(comida|menu|almuerzo|cena|desayuno|plato|ceviche|pollo|trucha|cafe|restaurante|comer|hambre|gastronomia|carta)\b/.test(
        q
      ));
  const asksSpecsOrTrade =
    params.activeCategory === 'FARMACIA' ||
    params.activeCategory === 'HOTEL' ||
    /\b(ferreteria|clavo|tornillo|cemento|tubo|taladro|herramienta|medida|precio|cotizar|sastre|gasfitero|electricista|mecanico|carpintero|albanil|tecnico|housekeeping|habitacion|soroche|stock)\b/.test(
      q
    );

  if (asksProximity) {
    return {
      intent: 'PROXIMITY_MAP',
      headline: 'Mapa ampliado por cercanía y ruta GPS',
      explanation:
        'La IA priorizó tu ubicación en Cusco: ampliamos el mapa GPS en vivo y ordenamos los negocios por distancia y tiempo de llegada.',
      primaryZoneLabel: 'Mapa GPS Prioritario',
      mapSpanClass: 'lg:col-span-8',
      mapHeightClass: 'h-[52vh] sm:h-[540px] min-h-[420px]',
      secondarySpanClass: 'lg:col-span-4',
      defaultView: 'BENTO_MAP',
    };
  }

  if (asksFoodOrMenu) {
    return {
      intent: 'CULINARY_MENU',
      headline: 'Menú destacado y cartas gastronómicas',
      explanation:
        'La IA expandió la vista de menú y platos disponibles con precios en soles y pedido directo, dejando el mapa compacto a un lado.',
      primaryZoneLabel: 'Menú y Carta en Vivo',
      mapSpanClass: 'lg:col-span-5',
      mapHeightClass: 'h-[320px] sm:h-[380px] min-h-[300px]',
      secondarySpanClass: 'lg:col-span-7',
      defaultView: 'BENTO_MAP',
    };
  }

  if (asksSpecsOrTrade) {
    return {
      intent: 'HARDWARE_SPECS',
      headline: 'Ficha técnica, tarifas y stock por unidad',
      explanation:
        'La IA destacó unidades de medida, disponibilidad inmediata, horarios y atributos técnicos en la tarjeta principal.',
      primaryZoneLabel: 'Especificaciones y Tarifas',
      mapSpanClass: 'lg:col-span-5',
      mapHeightClass: 'h-[320px] sm:h-[380px] min-h-[300px]',
      secondarySpanClass: 'lg:col-span-7',
      defaultView: 'BENTO_MAP',
    };
  }

  return {
    intent: 'FLIPCARD_MOSAIC',
    headline: 'Dynamic Views Flipcard · Exploración Visual',
    explanation:
      'Vista de tarjetas dinámicas listas para explorar cada negocio, ver su catálogo completo, calcular ruta y generar reserva.',
    primaryZoneLabel: 'Dynamic Views Flipcard',
    mapSpanClass: 'lg:col-span-7',
    mapHeightClass: 'h-[400px] sm:h-[460px]',
    secondarySpanClass: 'lg:col-span-5',
    defaultView: 'FLIPCARD',
  };
}
