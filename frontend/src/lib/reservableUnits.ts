import {
  RUBRO_LABELS,
  type ConciergeOpcion,
  type DirectorioNegocio,
  type HotelRoomType,
  type LodgingCategory,
  type ReservableDateKey,
  type ReservableShiftKey,
  type ReservableUnit,
  type ReservableUnitType,
  type RoomItem,
  type SeatItem,
  type ServiceSlotItem,
  type ServicioCatalogo,
} from '../types.ts';
import { haversineKm } from './cuscoMarkets.ts';

export type AerialTypeFilter = 'all' | 'sprinter_van' | 'bus' | 'hotel' | 'service';
export type RoomTypeFilter = 'all' | HotelRoomType;
export type LodgingCategoryFilter = 'all' | LodgingCategory;

export const ROOM_TYPE_FILTER_LABELS: Record<RoomTypeFilter, string> = {
  all: 'Todas',
  Simple: 'Simple',
  Estándar: 'Estándar',
  Doble: 'Doble',
  Matrimonial: 'Matrimonial',
  Triple: 'Triple',
  Cuádruple: 'Cuádruple',
  Múltiple: 'Múltiple',
  Suite: 'Suite VIP',
};

export const LODGING_CATEGORY_OPTIONS: Array<{
  key: LodgingCategoryFilter;
  label: string;
  shortLabel: string;
}> = [
  { key: 'all', label: 'Todos los alojamientos', shortLabel: 'Todos' },
  { key: 'hotel_5', label: 'Hoteles 5 estrellas', shortLabel: 'Hotel 5★' },
  { key: 'hotel_4', label: 'Hoteles 4 estrellas', shortLabel: 'Hotel 4★' },
  { key: 'hotel_3', label: 'Hoteles 3 estrellas', shortLabel: 'Hotel 3★' },
  { key: 'hotel_2', label: 'Hoteles 2 estrellas', shortLabel: 'Hotel 2★' },
  { key: 'hotel_1', label: 'Hoteles 1 estrella', shortLabel: 'Hotel 1★' },
  { key: 'boutique', label: 'Hoteles Boutique', shortLabel: 'Boutique' },
  { key: 'hospedaje', label: 'Hospedajes', shortLabel: 'Hospedaje' },
  { key: 'hostel', label: 'Hostel', shortLabel: 'Hostel' },
  { key: 'hostel_multiple', label: 'Hostels de habitaciones múltiples', shortLabel: 'Hostel Múltiple' },
  { key: 'airbnb', label: 'Airbnb & Departamentos', shortLabel: 'Airbnb' },
  { key: 'casa_campo', label: 'Casas de campo', shortLabel: 'Casa de Campo' },
  { key: 'casa_campo_piscina', label: 'Casas de campo con piscina', shortLabel: 'C. Campo c/ Piscina' },
];

export function inferLodgingMeta(text: string): {
  lodgingCategory: LodgingCategory;
  stars: number;
  hasPool: boolean;
} {
  const q = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const hasPool = /\b(piscina|alberca|pool|temperada)\b/.test(q);
  if (/casa de campo|quinta|villa campestre|finca/.test(q)) {
    return { lodgingCategory: hasPool ? 'casa_campo_piscina' : 'casa_campo', stars: 4, hasPool };
  }
  if (/airbnb|loft|departamento|mini depa|aparta/.test(q)) {
    return { lodgingCategory: 'airbnb', stars: 4, hasPool };
  }
  if (/hostel|mochiler|albergue/.test(q)) {
    const isMult = /multiple|compartid|literas|dorm/.test(q);
    return { lodgingCategory: isMult ? 'hostel_multiple' : 'hostel', stars: 2, hasPool };
  }
  if (/hospedaje|posada|residencial|casa familiar/.test(q)) {
    return { lodgingCategory: 'hospedaje', stars: 2, hasPool };
  }
  if (/boutique/.test(q)) {
    return { lodgingCategory: 'boutique', stars: /5/.test(q) ? 5 : 4, hasPool };
  }
  if (/5\s*estrellas|5★|luxury/.test(q)) return { lodgingCategory: 'hotel_5', stars: 5, hasPool };
  if (/4\s*estrellas|4★/.test(q)) return { lodgingCategory: 'hotel_4', stars: 4, hasPool };
  if (/3\s*estrellas|3★/.test(q)) return { lodgingCategory: 'hotel_3', stars: 3, hasPool };
  if (/2\s*estrellas|2★/.test(q)) return { lodgingCategory: 'hotel_2', stars: 2, hasPool };
  if (/1\s*estrella|1★|economico/.test(q)) return { lodgingCategory: 'hotel_1', stars: 1, hasPool };
  return { lodgingCategory: 'hotel_3', stars: 3, hasPool };
}

export function unitMatchesLodgingFilter(
  unit: {
    type?: ReservableUnitType;
    name?: string;
    model?: string;
    lodgingCategory?: LodgingCategory;
    stars?: number;
    hasPool?: boolean;
  },
  filter: LodgingCategoryFilter = 'all'
): boolean {
  if (filter === 'all') return true;
  if (unit.type && unit.type !== 'hotel') return true;
  const meta = unit.lodgingCategory
    ? {
        lodgingCategory: unit.lodgingCategory,
        stars: unit.stars ?? 3,
        hasPool: Boolean(unit.hasPool),
      }
    : inferLodgingMeta(`${unit.name || ''} ${unit.model || ''}`);

  if (meta.lodgingCategory === filter) return true;
  if (filter === 'hostel' && meta.lodgingCategory === 'hostel_multiple') return true;
  if (filter === 'casa_campo' && meta.lodgingCategory === 'casa_campo_piscina') return true;
  if (filter === 'hotel_5' && meta.stars === 5) return true;
  if (filter === 'hotel_4' && meta.stars === 4 && (meta.lodgingCategory === 'boutique' || meta.lodgingCategory === 'hotel_4')) return true;
  if (filter === 'hotel_3' && meta.stars === 3) return true;
  if (filter === 'hotel_2' && meta.stars === 2 && meta.lodgingCategory === 'hotel_2') return true;
  if (filter === 'hotel_1' && meta.stars === 1 && meta.lodgingCategory === 'hotel_1') return true;
  return false;
}

export interface SeatRouteSeedLike {
  id: number;
  negocio_id: number;
  negocio_nombre: string;
  codigo_ruta: string;
  ruta: string;
  unidad: string;
  salida_at: string;
  precio_centavos: number;
  total_asientos: number;
  asientos_ocupados: number[];
}

export const AERIAL_RADIUS_OPTIONS_KM = [1, 3, 5, 10, 25] as const;

export const AERIAL_TYPE_FILTER_LABELS: Record<AerialTypeFilter, string> = {
  all: 'Todos',
  sprinter_van: 'Sprinter / Van',
  bus: 'Bus',
  hotel: 'Hoteles',
  service: 'Servicios',
};

export const AERIAL_SHIFT_OPTIONS: Array<{ key: ReservableShiftKey; label: string; shortLabel: string }> = [
  { key: 'all', label: 'Todos los turnos', shortLabel: 'Todos' },
  { key: 'madrugada', label: 'Madrugada · 04:30', shortLabel: '04:30' },
  { key: 'manana', label: 'Mañana · 08:30', shortLabel: '08:30' },
  { key: 'tarde', label: 'Tarde · 14:00', shortLabel: '14:00' },
  { key: 'noche', label: 'Noche · 19:00', shortLabel: '19:00' },
];

export const AERIAL_DATE_OPTIONS: Array<{ key: ReservableDateKey; label: string }> = [
  { key: 'today', label: 'Hoy' },
  { key: 'tomorrow', label: 'Mañana' },
  { key: 'in_2_days', label: '+2 días' },
];

export function formatSeatZoneLabel(
  seatNumber: number,
  capacity: number,
  unitType: ReservableUnitType
): { label: string; zone: SeatItem['zone'] } {
  if (seatNumber === 1) {
    return { label: 'Asiento 1 · Copiloto Panorámico', zone: 'copilot' };
  }
  if (unitType === 'bus') {
    const pos = (seatNumber - 1) % 4;
    const isWindow = pos === 1 || pos === 0;
    return {
      label: `Asiento #${seatNumber} · ${isWindow ? 'Ventana' : 'Pasillo'}`,
      zone: isWindow ? 'window' : 'aisle',
    };
  }
  if (seatNumber > capacity - 4 && capacity >= 11) {
    return {
      label: `Asiento #${seatNumber} · Fila Trasera`,
      zone: 'rear',
    };
  }
  const mod = (seatNumber - 1) % 3;
  if (mod === 1 || mod === 0) {
    return { label: `Asiento #${seatNumber} · Ventana`, zone: 'window' };
  }
  return { label: `Asiento #${seatNumber} · Pasillo`, zone: 'aisle' };
}

export function generateSeatsForVehicle(
  unitType: 'sprinter' | 'van' | 'bus',
  capacity: number,
  seatPriceSoles: number,
  occupiedNumbers: number[] = []
): SeatItem[] {
  const count = Math.max(6, Math.min(44, capacity));
  const occupiedSet = new Set(occupiedNumbers);
  const seats: SeatItem[] = [];
  for (let i = 1; i <= count; i++) {
    const meta = formatSeatZoneLabel(i, count, unitType);
    const isFrontOrWindow = meta.zone === 'copilot' || meta.zone === 'window';
    const tierDelta = i === 1 ? 5 : isFrontOrWindow ? 0 : 0;
    seats.push({
      id: `seat-${i}`,
      label: meta.label,
      status: occupiedSet.has(i) ? 'occupied' : 'available',
      price: Number((seatPriceSoles + tierDelta).toFixed(2)),
      seatNumber: i,
      zone: meta.zone,
    });
  }
  return seats;
}

export function generateRoomsForHotel(
  baseNightPriceSoles: number,
  occupiedRoomIds: string[] = []
): RoomItem[] {
  const occupiedSet = new Set(occupiedRoomIds);
  const catalog: Array<{
    id: string;
    label: string;
    roomType: RoomItem['roomType'];
    factor: number;
    capacityGuests: number;
    floorLabel: string;
    sizeM2: number;
    bedSummary: string;
    viewLabel: string;
    breakfastIncluded: boolean;
    freeCancellation: boolean;
    description: string;
    amenities: string[];
  }> = [
    {
      id: 'room-100',
      label: 'Hab. 100 · Simple Individual Confort',
      roomType: 'Simple',
      factor: 0.78,
      capacityGuests: 1,
      floorLabel: 'Piso 1',
      sizeM2: 18,
      bedSummary: '1 cama individual de 1.5 plazas',
      viewLabel: 'Patio interior tranquilo',
      breakfastIncluded: true,
      freeCancellation: true,
      description:
        'Habitación simple privada pensada para viajeros solos o ejecutivos, con escritorio ergonómico, Wi-Fi fibra y agua caliente 24h.',
      amenities: ['1 Cama 1.5 Plz', 'Wi-Fi Fibra', 'Desayuno incluido', 'Calefacción'],
    },
    {
      id: 'room-101',
      label: 'Hab. 101 · Estándar Patio Inca',
      roomType: 'Estándar',
      factor: 1,
      capacityGuests: 2,
      floorLabel: 'Piso 1',
      sizeM2: 24,
      bedSummary: '1 cama Queen ortopédica',
      viewLabel: 'Vista al patio colonial de piedra',
      breakfastIncluded: true,
      freeCancellation: true,
      description:
        'Habitación acogedora con muro inca original, calefacción radiante, aislamiento acústico y baño privado en mármol travertino.',
      amenities: ['Wi-Fi Fibra', 'Oxígeno O2', 'Desayuno Buffet', 'Calefacción', 'TV 43"'],
    },
    {
      id: 'room-102',
      label: 'Hab. 102 · Doble Twin Sacsayhuamán',
      roomType: 'Doble',
      factor: 1.18,
      capacityGuests: 2,
      floorLabel: 'Piso 1',
      sizeM2: 30,
      bedSummary: '2 camas individuales / Twin confort',
      viewLabel: 'Vista a casonas de San Blas',
      breakfastIncluded: true,
      freeCancellation: true,
      description:
        'Ideal para viajeros o amigos: dos amplias camas twin con edredones de pluma, escritorio de madera andina, ducha lluvia y desayuno buffet.',
      amenities: ['2 Camas Twin', 'Calefacción', 'Desayuno Buffet', 'Baño Privado', 'Wi-Fi Alta Velocidad'],
    },
    {
      id: 'room-201',
      label: 'Hab. 201 · Matrimonial Balcón Imperial',
      roomType: 'Matrimonial',
      factor: 1.32,
      capacityGuests: 2,
      floorLabel: 'Piso 2',
      sizeM2: 32,
      bedSummary: '1 cama King Size imperial',
      viewLabel: 'Balcón hacia tejados de Cusco',
      breakfastIncluded: true,
      freeCancellation: true,
      description:
        'Suite matrimonial luminosa con balcón de madera tallada, iluminación cálida andina, cafetera espresso y amenities orgánicos.',
      amenities: ['Cama King', 'Balcón Privado', 'Desayuno Buffet', 'Mate de Coca', 'Caja Fuerte'],
    },
    {
      id: 'room-203',
      label: 'Hab. 203 · Triple Familiar Andina',
      roomType: 'Triple',
      factor: 1.48,
      capacityGuests: 3,
      floorLabel: 'Piso 2',
      sizeM2: 36,
      bedSummary: '3 camas individuales o 1 matrimonial + 1 simple',
      viewLabel: 'Vista a los Andes y tejados',
      breakfastIncluded: true,
      freeCancellation: true,
      description:
        'Espaciosa habitación triple ideal para familias pequeñas o amigos que viajan juntos, con calefacción y desayuno buffet incluido.',
      amenities: ['3 Camas Confort', 'Baño Privado', 'Desayuno Buffet', 'Calefacción'],
    },
    {
      id: 'room-204',
      label: 'Hab. 204 · Cuádruple Grupos & Familias',
      roomType: 'Cuádruple',
      factor: 1.68,
      capacityGuests: 4,
      floorLabel: 'Piso 2',
      sizeM2: 42,
      bedSummary: '2 camas dobles Queen o 4 camas individuales',
      viewLabel: 'Ventanales panorámicos',
      breakfastIncluded: true,
      freeCancellation: true,
      description:
        'Habitación cuádruple de gran amplitud diseñada para familias o grupos de amigos, con doble lavabo, lockers y late check-out.',
      amenities: ['4 Plazas / 2 Queen', 'Late Check-out', 'Desayuno Buffet', 'Oxígeno O2'],
    },
    {
      id: 'room-105',
      label: 'Hab. 105 · Múltiple Compartida (6 camas)',
      roomType: 'Múltiple',
      factor: 0.45,
      capacityGuests: 6,
      floorLabel: 'Piso 1',
      sizeM2: 44,
      bedSummary: 'Literas ergonómicas con cortina, luz y locker por cama',
      viewLabel: 'Patio social & áreas comunes',
      breakfastIncluded: true,
      freeCancellation: true,
      description:
        'Habitación múltiple estilo hostel con literas con enchufe USB, casillero con llave, cortina de privacidad y acceso a cocina compartida.',
      amenities: ['Locker Individual', 'Luz + Enchufe por Cama', 'Cocina Común', 'Wi-Fi Fibra'],
    },
    {
      id: 'room-301',
      label: 'Suite 301 · Suite Panorámica Luxury Andina',
      roomType: 'Suite',
      factor: 1.85,
      capacityGuests: 3,
      floorLabel: 'Piso 3',
      sizeM2: 48,
      bedSummary: '1 cama King + sofá cama lounge',
      viewLabel: 'Terraza privada 180° Cusco',
      breakfastIncluded: true,
      freeCancellation: true,
      description:
        'Nuestra suite insignia de lujo andino: sala de estar independiente, tina hidromasaje, climatización inteligente y traslado VIP incluido.',
      amenities: ['Jacuzzi', 'Terraza Privada', 'Transfer VIP', 'Desayuno a la Hab.', 'Oxígeno O2'],
    },
  ];
  return catalog.map((room) => ({
    id: room.id,
    label: room.label,
    roomType: room.roomType,
    capacityGuests: room.capacityGuests,
    floorLabel: room.floorLabel,
    sizeM2: room.sizeM2,
    bedSummary: room.bedSummary,
    viewLabel: room.viewLabel,
    breakfastIncluded: room.breakfastIncluded,
    freeCancellation: room.freeCancellation,
    description: room.description,
    amenities: room.amenities,
    status: occupiedSet.has(room.id) ? 'occupied' : 'available',
    price: Number((baseNightPriceSoles * room.factor).toFixed(2)),
  }));
}

export interface BetaStarterCatalogItem {
  nombre: string;
  descripcion: string;
  precio_centavos: number;
  duracion_min: number;
  stock: number;
  unidad_medida: string;
  atributos?: Record<string, string>;
}

export function buildBetaStarterCatalogForRubro(
  rubro: string,
  oficioEspecifico?: string
): BetaStarterCatalogItem[] {
  const cleanRubro = String(rubro || '').toUpperCase();
  if (cleanRubro === 'HOTEL') {
    return [
      {
        nombre: 'Hab. 101 · Estándar Patio Cusco',
        descripcion: 'Habitación acogedora con cama Queen, calefacción, Wi-Fi fibra y desayuno andino incluido.',
        precio_centavos: 22000,
        duracion_min: 1440,
        stock: 6,
        unidad_medida: 'Noche',
        atributos: {
          room_code: 'room-101',
          tipo_habitacion: 'Estándar',
          capacidad: '1 cama Queen · 2 huésp.',
          m2: '24',
          desayuno: 'Incluido',
          cancelacion: 'Gratis',
          vista: 'Patio colonial Cusco',
        },
      },
      {
        nombre: 'Hab. 102 · Doble Twin Mirador',
        descripcion: 'Dos camas individuales confort con edredones de pluma, ducha lluvia y desayuno buffet.',
        precio_centavos: 25960,
        duracion_min: 1440,
        stock: 5,
        unidad_medida: 'Noche',
        atributos: {
          room_code: 'room-102',
          tipo_habitacion: 'Doble',
          capacidad: '2 camas Twin · 2 huésp.',
          m2: '30',
          desayuno: 'Incluido',
          cancelacion: 'Gratis',
          vista: 'Centro Histórico Cusco',
        },
      },
      {
        nombre: 'Hab. 201 · Matrimonial Balcón Imperial',
        descripcion: 'Habitación matrimonial luminosa con cama King Size, balcón hacia los tejados de Cusco y café.',
        precio_centavos: 29040,
        duracion_min: 1440,
        stock: 4,
        unidad_medida: 'Noche',
        atributos: {
          room_code: 'room-201',
          tipo_habitacion: 'Matrimonial',
          capacidad: '1 cama King Size imperial · 2 huésp.',
          m2: '32',
          desayuno: 'Incluido',
          cancelacion: 'Gratis',
          vista: 'Balcón hacia tejados de Cusco',
        },
      },
      {
        nombre: 'Suite 301 · Junior Suite Panorámica O2',
        descripcion: 'Suite insignia con oxígeno suplementario, tina relajante, vista panorámica y desayuno VIP.',
        precio_centavos: 39600,
        duracion_min: 1440,
        stock: 3,
        unidad_medida: 'Noche',
        atributos: {
          room_code: 'room-301',
          tipo_habitacion: 'Suite',
          capacidad: '1 cama King + sofá lounge · 3 huésp.',
          m2: '45',
          desayuno: 'Incluido',
          cancelacion: 'Gratis',
          vista: 'Terraza panorámica Cusco',
        },
      },
    ];
  }
  if (cleanRubro === 'RESTAURANTE') {
    return [
      {
        nombre: 'Lomo Saltado Clásico al Wok',
        descripcion: 'Lomo fino flambeado con cebolla morada, tomate, papas doradas y arroz con choclo.',
        precio_centavos: 4800,
        duracion_min: 25,
        stock: 30,
        unidad_medida: 'Plato',
      },
      {
        nombre: 'Trucha del Valle a la Plancha & Quinoto',
        descripcion: 'Filete fresco de trucha cusqueña con quinoto cremoso de hierbas andinas.',
        precio_centavos: 5400,
        duracion_min: 25,
        stock: 25,
        unidad_medida: 'Plato',
      },
      {
        nombre: 'Menú Ejecutivo Andino (Entrada + Fondo + Bebida)',
        descripcion: 'Almuerzo completo preparado al momento con empaque térmico para entrega rápida.',
        precio_centavos: 3200,
        duracion_min: 20,
        stock: 40,
        unidad_medida: 'Porción',
      },
    ];
  }
  if (cleanRubro === 'FARMACIA') {
    return [
      {
        nombre: 'Kit Alivio Altura Cusco (Oxígeno + Electrolitos)',
        descripcion: 'Balón portátil de oxígeno + sales rehidratantes y caramelos de coca para aclimatación.',
        precio_centavos: 7800,
        duracion_min: 15,
        stock: 25,
        unidad_medida: 'Kit',
      },
      {
        nombre: 'Analgésico & Antifebril Express (Caja x 10)',
        descripcion: 'Alivio rápido para dolor de cabeza por altura con entrega inmediata a domicilio u hotel.',
        precio_centavos: 2400,
        duracion_min: 15,
        stock: 50,
        unidad_medida: 'Caja',
      },
      {
        nombre: 'Infusión Concentrada de Muña Digestiva',
        descripcion: 'Preparado natural andino para malestar estomacal y digestión en altura.',
        precio_centavos: 2800,
        duracion_min: 15,
        stock: 40,
        unidad_medida: 'Frasco',
      },
    ];
  }
  if (cleanRubro === 'TURISMO') {
    const label = oficioEspecifico && oficioEspecifico.length >= 3 ? oficioEspecifico : 'Cusco Imperial';
    return [
      {
        nombre: `City Tour Arqueológico · ${label}`,
        descripcion: 'Visita guiada por Qorikancha, Sacsayhuamán, Qenqo, Puka Pukara y Tambomachay.',
        precio_centavos: 12000,
        duracion_min: 240,
        stock: 15,
        unidad_medida: 'Persona',
      },
      {
        nombre: 'Excursión Valle Sagrado Full Day (Pisac + Ollantaytambo)',
        descripcion: 'Transporte turístico, guía oficial bilingüe y almuerzo buffet en Urubamba.',
        precio_centavos: 18500,
        duracion_min: 540,
        stock: 15,
        unidad_medida: 'Persona',
      },
      {
        nombre: 'Aventura Montaña de 7 Colores Vinicunca',
        descripcion: 'Salida amanecer 04:30 AM con desayuno, almuerzo, bastones de trekking y oxígeno.',
        precio_centavos: 14500,
        duracion_min: 660,
        stock: 16,
        unidad_medida: 'Persona',
      },
    ];
  }
  return [];
}

function inferRoomTypeFromService(label: string, attrs?: Record<string, string> | null): RoomItem['roomType'] {
  const hint = `${attrs?.tipo_habitacion || ''} ${label}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/suite|vip|panoram|jacuzzi|lujo|claustro/.test(hint)) return 'Suite';
  if (/multiple|compartid|dorm|litera|camarote|grupal/.test(hint)) return 'Múltiple';
  if (/cuadruple|4 camas|cuatro/.test(hint)) return 'Cuádruple';
  if (/triple|3 camas|tres/.test(hint)) return 'Triple';
  if (/matrimonial|king|queen/.test(hint)) return 'Matrimonial';
  if (/doble|twin|familiar|2 camas/.test(hint)) return 'Doble';
  if (/simple|individual|sencilla|single/.test(hint)) return 'Simple';
  return 'Estándar';
}

export function buildRoomsFromHotelServicios(
  servicios: ServicioCatalogo[],
  businessOnline: boolean,
  basePriceFallback = 220,
  existingRooms: RoomItem[] = []
): RoomItem[] {
  const active = servicios.filter((s) => (s.disponible ?? 1) !== 0);
  if (active.length === 0) {
    return generateRoomsForHotel(basePriceFallback, businessOnline ? [] : ['room-101', 'room-102']);
  }
  const existingMap = new Map(existingRooms.map((r) => [r.id, r]));
  const usedIds = new Set<string>();
  return active.map((s, idx) => {
    let attrs = (s.atributos && typeof s.atributos === 'object' ? s.atributos : null) as Record<string, string> | null;
    if (!attrs && s.atributos_json) {
      try {
        attrs = JSON.parse(s.atributos_json) as Record<string, string>;
      } catch {
        attrs = null;
      }
    }
    const codeMatch = /(?:Hab\.|Suite)\s*(\d{3})/i.exec(s.nombre || '');
    const preferredId = attrs?.room_code || (codeMatch ? `room-${codeMatch[1]}` : `svc-${s.id}`);
    const id = !usedIds.has(preferredId) ? preferredId : `svc-${s.id}-${idx}`;
    usedIds.add(id);
    const prevRoom = existingMap.get(id);
    const rType = inferRoomTypeFromService(s.nombre, attrs);
    const isOut = !businessOnline || (s.stock ?? 1) <= 0 || prevRoom?.status === 'occupied';
    const price = Math.max(10, Number(((s.precio_centavos || basePriceFallback * 100) / 100).toFixed(2)));
    const defaultCap =
      rType === 'Múltiple'
        ? 6
        : rType === 'Cuádruple'
        ? 4
        : rType === 'Triple' || rType === 'Suite'
        ? 3
        : rType === 'Simple'
        ? 1
        : 2;
    const capNum = Number(attrs?.capacidad?.match(/(\d+)\s*hu/i)?.[1] || defaultCap);
    const defaultM2 =
      rType === 'Suite'
        ? 45
        : rType === 'Múltiple'
        ? 44
        : rType === 'Cuádruple'
        ? 40
        : rType === 'Triple'
        ? 35
        : rType === 'Matrimonial'
        ? 32
        : rType === 'Doble'
        ? 30
        : rType === 'Simple'
        ? 18
        : 24;
    const m2Num = Number(attrs?.m2 || defaultM2);
    const breakfast = attrs?.desayuno ? !/no|opcional/i.test(attrs.desayuno) : true;
    const freeCancel = attrs?.cancelacion ? !/no|reembols/i.test(attrs.cancelacion) : true;
    const customPhotos =
      s.foto_url && (/^https?:\/\//i.test(s.foto_url) || s.foto_url.startsWith('data:image/'))
        ? [{ url: s.foto_url, caption: s.nombre }]
        : undefined;
    return {
      id,
      label: s.nombre,
      roomType: rType,
      capacityGuests: Math.max(1, Math.min(12, capNum)),
      floorLabel: codeMatch ? `Piso ${codeMatch[1][0]}` : 'Disponible',
      sizeM2: Math.max(16, Math.min(140, m2Num)),
      bedSummary:
        attrs?.capacidad ||
        (rType === 'Suite'
          ? '1 cama King + sofá lounge'
          : rType === 'Múltiple'
          ? 'Literas con lockers y luz privada'
          : rType === 'Cuádruple'
          ? '2 camas Queen o 4 camas'
          : rType === 'Triple'
          ? '3 camas individuales confort'
          : rType === 'Matrimonial'
          ? '1 cama King Size imperial'
          : rType === 'Doble'
          ? '2 camas confort andino'
          : rType === 'Simple'
          ? '1 cama individual 1.5 plazas'
          : '1 cama Queen ortopédica'),
      viewLabel: attrs?.vista || 'Vista al Centro Histórico de Cusco',
      breakfastIncluded: breakfast,
      freeCancellation: freeCancel,
      description:
        s.descripcion ||
        'Habitación verificada con Wi-Fi fibra, baño privado con agua caliente 24h y atención personalizada.',
      amenities: [
        'Wi-Fi Fibra',
        breakfast ? 'Desayuno incluido' : 'Alojamiento Cusco',
        freeCancel ? 'Cancelación gratis' : 'Reserva garantizada',
        /ox[ií]geno|\bo2\b/i.test(`${s.nombre} ${s.descripcion || ''}`) ? 'Oxígeno O2' : 'Calefacción',
      ],
      ...(customPhotos ? { photos: customPhotos } : {}),
      status: isOut ? 'occupied' : 'available',
      price,
    };
  });
}

export function generateSlotsForService(
  basePriceSoles: number,
  occupiedSlotIds: string[] = []
): ServiceSlotItem[] {
  const occupiedSet = new Set(occupiedSlotIds);
  const templates: Array<{
    id: string;
    label: string;
    timeWindow: string;
    shift: Exclude<ReservableShiftKey, 'all'>;
    spotsRemaining: number;
    factor: number;
  }> = [
    {
      id: 'slot-madrugada',
      label: 'Salida Amanecer · 04:30 - 11:30',
      timeWindow: '04:30 AM',
      shift: 'madrugada',
      spotsRemaining: 6,
      factor: 1,
    },
    {
      id: 'slot-manana',
      label: 'Turno Mañana · 08:30 - 13:30',
      timeWindow: '08:30 AM',
      shift: 'manana',
      spotsRemaining: 8,
      factor: 1,
    },
    {
      id: 'slot-tarde',
      label: 'Turno Tarde · 14:00 - 18:30',
      timeWindow: '02:00 PM',
      shift: 'tarde',
      spotsRemaining: 4,
      factor: 1.05,
    },
    {
      id: 'slot-noche',
      label: 'Experiencia Nocturna · 19:00 - 21:30',
      timeWindow: '07:00 PM',
      shift: 'noche',
      spotsRemaining: 5,
      factor: 1.15,
    },
  ];
  return templates.map((t) => ({
    id: t.id,
    label: t.label,
    timeWindow: t.timeWindow,
    shift: t.shift,
    spotsRemaining: occupiedSet.has(t.id) ? 0 : t.spotsRemaining,
    status: occupiedSet.has(t.id) ? 'occupied' : 'available',
    price: Number((basePriceSoles * t.factor).toFixed(2)),
  }));
}

export function buildSeedReservableUnits(): ReservableUnit[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'unit-sprinter-inka-1',
      businessId: '1',
      businessName: 'Inka Executive Mobility',
      name: 'Sprinter Lounge · Ollantaytambo Express',
      type: 'sprinter',
      model: 'Mercedes-Benz Sprinter 516 VIP (16 as.)',
      plate: 'X4M-891',
      zone: 'Av. Pardo 540 · Centro Cusco',
      lat: -13.5204,
      lng: -71.9735,
      isAvailable: true,
      capacity: 16,
      priceFrom: 65,
      fullVehiclePrice: 890,
      shift: 'manana',
      shiftLabel: 'Mañana · 08:30 / Tarde · 14:00',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.95,
      rubro: 'TRANSPORTE',
      sourceRouteId: 1,
      lastUpdated: now,
      seats: generateSeatsForVehicle('sprinter', 16, 65, [2, 3, 7]),
    },
    {
      id: 'unit-staria-ausangate-2',
      businessId: '3',
      businessName: 'Transportes Cordillera Andina',
      name: 'Hyundai Staria 2026 · Valle Sagrado',
      type: 'van',
      model: 'Hyundai Staria Panorama (11 as.)',
      plate: 'C7V-412',
      zone: 'Plaza Regocijo · Cusco',
      lat: -13.5162,
      lng: -71.9802,
      isAvailable: true,
      capacity: 11,
      priceFrom: 55,
      fullVehiclePrice: 520,
      shift: 'madrugada',
      shiftLabel: 'Madrugada · 04:30 / Mañana · 08:30',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.92,
      rubro: 'TRANSPORTE',
      lastUpdated: now,
      seats: generateSeatsForVehicle('van', 11, 55, [4, 5]),
    },
    {
      id: 'unit-h1-wanchaq-3',
      businessId: '3',
      businessName: 'Transportes Cordillera Andina',
      name: 'Hyundai H1 Executive · Aeropuerto / Maras',
      type: 'van',
      model: 'Hyundai H1 Grand Starex (10 as.)',
      plate: 'X2B-305',
      zone: 'Wanchaq · Av. La Cultura 910',
      lat: -13.5252,
      lng: -71.9614,
      isAvailable: true,
      capacity: 10,
      priceFrom: 45,
      fullVehiclePrice: 410,
      shift: 'tarde',
      shiftLabel: 'Tarde · 14:00 / Noche · 19:00',
      availableDates: ['today', 'tomorrow'],
      rating: 4.86,
      rubro: 'TRANSPORTE',
      lastUpdated: now,
      seats: generateSeatsForVehicle('van', 10, 45, [1, 8]),
    },
    {
      id: 'unit-sprinter-full-4',
      businessId: '1',
      businessName: 'Inka Executive Mobility',
      name: 'Sprinter Panorámica · Vinicunca 04:30',
      type: 'sprinter',
      model: 'Mercedes-Benz Sprinter 415 (15 as.)',
      plate: 'X9K-208',
      zone: 'Plaza San Francisco · Cusco',
      lat: -13.5186,
      lng: -71.9829,
      isAvailable: false,
      unavailableReason: 'Sin cupo · Salida de las 04:30 completada (15/15 asientos reservados).',
      capacity: 15,
      priceFrom: 58,
      fullVehiclePrice: 780,
      shift: 'madrugada',
      shiftLabel: 'Madrugada · 04:30 (Completa)',
      availableDates: ['today', 'tomorrow'],
      rating: 4.9,
      rubro: 'TRANSPORTE',
      lastUpdated: now,
      seats: generateSeatsForVehicle(
        'sprinter',
        15,
        58,
        Array.from({ length: 15 }, (_, i) => i + 1)
      ),
    },
    {
      id: 'unit-bus-imperial-5',
      businessId: '2',
      businessName: "Q'eswachaka Perú Tours",
      name: 'Bus Panorámico 2 Pisos · Ruta del Sol / Puno',
      type: 'bus',
      model: 'Bus Turístico Volvo MarcoPolo (28 as.)',
      plate: 'B8Z-774',
      zone: 'Terminal Terrestre / Av. Velasco Astete',
      lat: -13.5326,
      lng: -71.9628,
      isAvailable: true,
      capacity: 28,
      priceFrom: 95,
      fullVehiclePrice: 2150,
      shift: 'manana',
      shiftLabel: 'Mañana · 08:30 / Noche · 19:00',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.91,
      rubro: 'TURISMO',
      lastUpdated: now,
      seats: generateSeatsForVehicle('bus', 28, 95, [2, 3, 6, 7, 13, 14, 19]),
    },
    {
      id: 'unit-hotel-nazarenas-6',
      businessId: '5',
      businessName: 'Palacio Nazarenas Boutique',
      name: 'Palacio Nazarenas Luxury Suites 5★',
      type: 'hotel',
      model: 'Hotel 5★ Oxigenado · Centro Histórico',
      zone: 'Plaza Nazarenas 223 · Cusco',
      lodgingCategory: 'hotel_5',
      stars: 5,
      hasPool: true,
      lat: -13.5143,
      lng: -71.9762,
      isAvailable: true,
      capacity: 14,
      priceFrom: 320,
      shift: 'tarde',
      shiftLabel: 'Check-in 14:00 · Disponible Hoy',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.97,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(320, ['room-202']),
    },
    {
      id: 'unit-hotel-sanblas-6b',
      businessId: '9015',
      businessName: 'Casona San Blas Mirador',
      name: 'Hotel Boutique San Blas Mirador 4★',
      type: 'hotel',
      model: 'Hotel Boutique 4★ · Barrio Artesanal San Blas',
      zone: 'Cuesta San Blas 412 · Cusco',
      lodgingCategory: 'boutique',
      stars: 4,
      lat: -13.5129,
      lng: -71.9721,
      isAvailable: true,
      capacity: 12,
      priceFrom: 185,
      shift: 'tarde',
      shiftLabel: 'Check-in 13:00 · Desayuno Incluido',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.91,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(185, []),
    },
    {
      id: 'unit-hotel-el-sol-6c',
      businessId: '9016',
      businessName: 'Imperial Qorikancha Suites',
      name: 'Hotel Imperial El Sol Cusco 4★',
      type: 'hotel',
      model: 'Hotel 4★ Superior · Av. El Sol',
      zone: 'Av. El Sol 490 · Cusco',
      lodgingCategory: 'hotel_4',
      stars: 4,
      lat: -13.5215,
      lng: -71.9718,
      isAvailable: true,
      capacity: 16,
      priceFrom: 215,
      shift: 'tarde',
      shiftLabel: 'Check-in 14:00 · Cancelación Gratis',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.89,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(215, ['room-101']),
    },
    {
      id: 'unit-hotel-valle-7',
      businessId: '6',
      businessName: 'Tambo San Blas Boutique',
      name: 'Hotel Boutique Qorikancha Garden',
      type: 'hotel',
      model: 'Hotel Boutique 4★ · Jardines & Spa',
      zone: 'Av. El Sol 620 · Cusco',
      lodgingCategory: 'boutique',
      stars: 4,
      lat: -13.5194,
      lng: -71.9742,
      isAvailable: false,
      unavailableReason: 'Sin habitaciones libres para hoy por temporada Inti Raymi.',
      capacity: 10,
      priceFrom: 240,
      shift: 'noche',
      shiftLabel: 'Sin disponibilidad hoy',
      availableDates: ['today'],
      rating: 4.88,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(240, ['room-100', 'room-101', 'room-102', 'room-201', 'room-203', 'room-204', 'room-105', 'room-301']),
    },
    {
      id: 'unit-hotel-urubamba-8',
      businessId: '7',
      businessName: 'Casona Sacred Valley Lodge',
      name: 'Casona Urubamba & Valle Sagrado Resort 5★',
      type: 'hotel',
      model: 'Lodge Campestre c/ Piscina · 22 km de Plaza Cusco',
      zone: 'Valle Sagrado · Urubamba',
      lodgingCategory: 'casa_campo_piscina',
      stars: 5,
      hasPool: true,
      lat: -13.3046,
      lng: -72.1157,
      isAvailable: true,
      capacity: 18,
      priceFrom: 290,
      shift: 'tarde',
      shiftLabel: 'Check-in 14:00 · Valle Sagrado',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.94,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(290, ['room-102']),
    },
    {
      id: 'unit-hotel-3star-plaza-12',
      businessId: '9017',
      businessName: 'Hotel Plaza Sur Cusco',
      name: 'Hotel Cusco Plaza Sur 3★',
      type: 'hotel',
      model: 'Hotel 3★ · Wanchaq & Av. Pardo',
      zone: 'Av. Pardo 710 · Cusco',
      lodgingCategory: 'hotel_3',
      stars: 3,
      lat: -13.5228,
      lng: -71.9696,
      isAvailable: true,
      capacity: 18,
      priceFrom: 130,
      shift: 'manana',
      shiftLabel: 'Check-in 12:00 · 3 Estrellas',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.78,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(130, []),
    },
    {
      id: 'unit-hotel-2star-koricancha-13',
      businessId: '9018',
      businessName: 'Koricancha Express Cusco',
      name: 'Hotel Koricancha Express 2★',
      type: 'hotel',
      model: 'Hotel 2★ Céntrico · Simple, Doble y Triple',
      zone: 'Av. Tullumayo 310 · Cusco',
      lodgingCategory: 'hotel_2',
      stars: 2,
      lat: -13.5198,
      lng: -71.9731,
      isAvailable: true,
      capacity: 16,
      priceFrom: 85,
      shift: 'manana',
      shiftLabel: 'Check-in 11:00 · 2 Estrellas',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.65,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(85, []),
    },
    {
      id: 'unit-hotel-1star-terminal-14',
      businessId: '9019',
      businessName: 'Alojamiento Terminal Económico',
      name: 'Hotel Terminal Económico 1★',
      type: 'hotel',
      model: 'Hotel 1★ Económico · Cerca Terminal Terrestre',
      zone: 'Santiago · Frente Terminal Terrestre',
      lodgingCategory: 'hotel_1',
      stars: 1,
      lat: -13.5318,
      lng: -71.9642,
      isAvailable: true,
      capacity: 14,
      priceFrom: 58,
      shift: 'manana',
      shiftLabel: 'Recepción 24h · 1 Estrella',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.52,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(58, []),
    },
    {
      id: 'unit-hotel-hospedaje-intiwasi-15',
      businessId: '9020',
      businessName: 'Hospedaje Familiar Inti Wasi',
      name: 'Hospedaje Inti Wasi · Cusco Centro',
      type: 'hotel',
      model: 'Hospedaje Tradicional · Atención Familiar',
      zone: 'Calle Nueva Alta 220 · Cusco',
      lodgingCategory: 'hospedaje',
      stars: 2,
      lat: -13.5179,
      lng: -71.9818,
      isAvailable: true,
      capacity: 14,
      priceFrom: 65,
      shift: 'manana',
      shiftLabel: 'Hospedaje · Check-in flexible',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.74,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(65, []),
    },
    {
      id: 'unit-hotel-hostel-pariwana-16',
      businessId: '9021',
      businessName: 'Pariwana Hostel Cusco',
      name: 'Pariwana Hostel · Casona Colonial',
      type: 'hotel',
      model: 'Hostel Social · Privadas & Camas Compartidas',
      zone: 'Calle Mesón de la Estrella 136 · Cusco',
      lodgingCategory: 'hostel',
      stars: 3,
      lat: -13.5171,
      lng: -71.9799,
      isAvailable: true,
      capacity: 32,
      priceFrom: 48,
      shift: 'tarde',
      shiftLabel: 'Hostel · Bar & Patio Social',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.86,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(48, []),
    },
    {
      id: 'unit-hotel-hostel-multiple-17',
      businessId: '9022',
      businessName: 'Kokopelli Hostel San Blas',
      name: 'Kokopelli Hostel · Habitaciones Múltiples',
      type: 'hotel',
      model: 'Hostel de Habitaciones Múltiples (4, 6 y 8 camas)',
      zone: 'San Blas · Calle Chihuampata 540',
      lodgingCategory: 'hostel_multiple',
      stars: 3,
      lat: -13.5134,
      lng: -71.9712,
      isAvailable: true,
      capacity: 40,
      priceFrom: 42,
      shift: 'tarde',
      shiftLabel: 'Dormitorios Múltiples & Privadas',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.89,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(42, []),
    },
    {
      id: 'unit-hotel-airbnb-loft-18',
      businessId: '9023',
      businessName: 'Andean Lofts & Airbnb Cusco',
      name: 'Airbnb Lofts Panorámicos San Blas',
      type: 'hotel',
      model: 'Airbnb Departamento Completo · Cocina & Wi-Fi',
      zone: 'San Blas · Carmen Bajo 218',
      lodgingCategory: 'airbnb',
      stars: 4,
      lat: -13.5142,
      lng: -71.9728,
      isAvailable: true,
      capacity: 8,
      priceFrom: 160,
      shift: 'tarde',
      shiftLabel: 'Airbnb Self Check-in 24h',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.92,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(160, []),
    },
    {
      id: 'unit-hotel-casa-campo-19',
      businessId: '9024',
      businessName: 'Casa de Campo Chinchero & Maras',
      name: 'Casa de Campo El Mirador de Sacsayhuamán',
      type: 'hotel',
      model: 'Casa de Campo · Jardines, Parrilla y Chimenea',
      zone: 'San Sebastián · Vía Sacsayhuamán Km 4',
      lodgingCategory: 'casa_campo',
      stars: 4,
      lat: -13.5045,
      lng: -71.9648,
      isAvailable: true,
      capacity: 12,
      priceFrom: 210,
      shift: 'tarde',
      shiftLabel: 'Casa de Campo · Ideal Familias',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.91,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(210, []),
    },
    {
      id: 'unit-hotel-casa-piscina-20',
      businessId: '9025',
      businessName: 'Quinta Sol y Piscina Cusco',
      name: 'Casa de Campo con Piscina Temperada · Valle Sur',
      type: 'hotel',
      model: 'Casa de Campo con Piscina Temperada & Sauna',
      zone: 'Saylla / Larapa · Valle Sur Cusco',
      lodgingCategory: 'casa_campo_piscina',
      stars: 5,
      hasPool: true,
      lat: -13.5396,
      lng: -71.9022,
      isAvailable: true,
      capacity: 16,
      priceFrom: 265,
      shift: 'tarde',
      shiftLabel: 'Piscina Temperada & Áreas Verdes',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.95,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(265, []),
    },
    {
      id: 'unit-hotel-lima-miraflores-21',
      businessId: '9026',
      businessName: 'Miraflores Oceanfront Suites',
      name: 'Hotel Boutique Larcomar Miraflores 4★',
      type: 'hotel',
      model: 'Hotel Boutique 4★ · Malecón Miraflores',
      zone: 'Miraflores · Malecón de la Reserva, Lima',
      lodgingCategory: 'boutique',
      stars: 4,
      hasPool: true,
      lat: -12.1318,
      lng: -77.0301,
      isAvailable: true,
      capacity: 16,
      priceFrom: 245,
      shift: 'tarde',
      shiftLabel: 'Lima · Check-in 14:00',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.91,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(245, []),
    },
    {
      id: 'unit-hotel-arequipa-sillar-22',
      businessId: '9027',
      businessName: 'Casona del Sillar Arequipa',
      name: 'Hotel Casona Blanca Plaza Arequipa 4★',
      type: 'hotel',
      model: 'Hotel 4★ · Plaza de Armas Arequipa',
      zone: 'Centro Histórico · Santa Catalina, Arequipa',
      lodgingCategory: 'hotel_4',
      stars: 4,
      lat: -16.3988,
      lng: -71.5369,
      isAvailable: true,
      capacity: 14,
      priceFrom: 175,
      shift: 'tarde',
      shiftLabel: 'Arequipa · Desayuno Buffet',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.88,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(175, []),
    },
    {
      id: 'unit-hotel-puno-titicaca-23',
      businessId: '9028',
      businessName: 'Titicaca Lake View Lodge',
      name: 'Hotel Mirador del Lago Titicaca 3★',
      type: 'hotel',
      model: 'Hotel 3★ · Bahía de Puno',
      zone: 'Av. Sesquicentenario · Puno',
      lodgingCategory: 'hotel_3',
      stars: 3,
      lat: -15.8396,
      lng: -70.0195,
      isAvailable: true,
      capacity: 14,
      priceFrom: 145,
      shift: 'manana',
      shiftLabel: 'Puno · Vista al Lago Titicaca',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.84,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRoomsForHotel(145, []),
    },
    {
      id: 'unit-service-vinicunca-9',
      businessId: '2',
      businessName: "Q'eswachaka Perú Tours",
      name: 'Expedición Montaña de 7 Colores + Guía',
      type: 'service',
      model: 'Servicio Turístico Todo Incluido',
      zone: 'Plaza de Armas · Punto de Encuentro',
      lat: -13.5174,
      lng: -71.9781,
      isAvailable: true,
      capacity: 15,
      priceFrom: 85,
      shift: 'madrugada',
      shiftLabel: 'Madrugada · 04:30 / Mañana · 08:30',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.93,
      rubro: 'TURISMO',
      lastUpdated: now,
      serviceSlots: generateSlotsForService(85, ['slot-noche']),
    },
    {
      id: 'unit-service-spa-10',
      businessId: '8',
      businessName: 'Spa Termal Inka Relax',
      name: 'Circuito Spa Andino & Masaje Piedras Calientes',
      type: 'service',
      model: 'Wellness & Recuperación Altura',
      zone: 'San Blas · Carmen Alto 192',
      lat: -13.5137,
      lng: -71.9739,
      isAvailable: true,
      capacity: 8,
      priceFrom: 120,
      shift: 'noche',
      shiftLabel: 'Tarde · 14:00 / Noche · 19:00',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.96,
      rubro: 'TURISMO',
      lastUpdated: now,
      serviceSlots: generateSlotsForService(120, ['slot-madrugada']),
    },
  ];
}

export function mergeDirectoryAndRoutesIntoReservables(params: {
  baseUnits: ReservableUnit[];
  directorio: DirectorioNegocio[];
  servicios: ServicioCatalogo[];
  rutasButacas: SeatRouteSeedLike[];
}): ReservableUnit[] {
  const map = new Map<string, ReservableUnit>();
  params.baseUnits.forEach((u) => map.set(u.id, u));

  // Integrar rutas de butacas conectadas al sistema
  params.rutasButacas.forEach((route) => {
    const id = `route-${route.id}`;
    const biz = params.directorio.find((b) => b.id === route.negocio_id);
    const low = `${route.unidad} ${route.ruta}`.toLowerCase();
    const vehicleType: 'sprinter' | 'van' | 'bus' = low.includes('bus')
      ? 'bus'
      : low.includes('staria') || low.includes('h1') || low.includes('minivan')
      ? 'van'
      : 'sprinter';
    const priceSoles = Math.max(15, Number(((route.precio_centavos || 6500) / 100).toFixed(2)));
    const occupied = Array.isArray(route.asientos_ocupados) ? route.asientos_ocupados : [];
    const cap = Math.max(10, route.total_asientos || 16);
    const seats = generateSeatsForVehicle(vehicleType, cap, priceSoles, occupied);
    const freeCount = seats.filter((s) => s.status === 'available').length;

    if (!map.has(id)) {
      map.set(id, {
        id,
        businessId: String(route.negocio_id),
        businessName: route.negocio_nombre || biz?.nombre || 'Operador La Chuspa',
        name: route.ruta,
        type: vehicleType,
        model: route.unidad,
        zone: biz?.zona || 'Centro Cusco',
        lat: biz?.lat ?? -13.5189,
        lng: biz?.lng ?? -71.9765,
        isAvailable: freeCount > 0,
        unavailableReason: freeCount === 0 ? 'Todos los asientos ocupados en esta salida.' : undefined,
        capacity: cap,
        priceFrom: priceSoles,
        fullVehiclePrice: Number((priceSoles * cap * 0.82).toFixed(2)),
        shift: low.includes('04:') || low.includes('05:') ? 'madrugada' : low.includes('mañana') ? 'manana' : 'tarde',
        shiftLabel: route.salida_at,
        availableDates: ['today', 'tomorrow', 'in_2_days'],
        rating: biz?.calificacion || 4.9,
        rubro: 'TRANSPORTE',
        sourceRouteId: route.id,
        lastUpdated: new Date().toISOString(),
        seats,
      });
    }
  });

  // Integrar y sincronizar hoteles reales registrados en directorio con su catálogo real
  params.directorio
    .filter((b) => b.rubro === 'HOTEL')
    .forEach((hotelBiz) => {
      const hotelSvcs = params.servicios.filter(
        (s) => s.negocio_id === hotelBiz.id && (s.disponible ?? 1) !== 0
      );
      const existingUnit = Array.from(map.values()).find(
        (u) => u.type === 'hotel' && u.businessId === String(hotelBiz.id)
      );
      if (existingUnit) {
        if (hotelSvcs.length > 0) {
          const syncedRooms = buildRoomsFromHotelServicios(
            hotelSvcs,
            hotelBiz.en_linea === 1,
            existingUnit.priceFrom || 220,
            existingUnit.rooms || []
          );
          const availRooms = syncedRooms.filter((r) => r.status === 'available');
          map.set(existingUnit.id, {
            ...existingUnit,
            isAvailable: hotelBiz.en_linea === 1 && availRooms.length > 0,
            priceFrom:
              availRooms.length > 0
                ? Math.min(...availRooms.map((r) => r.price))
                : existingUnit.priceFrom,
            sourceServiceId: existingUnit.sourceServiceId || hotelSvcs[0]?.id,
            rooms: syncedRooms,
          });
        }
        return;
      }
      const minCentavos = hotelSvcs.reduce(
        (min, s) => (s.precio_centavos > 0 && (min === 0 || s.precio_centavos < min) ? s.precio_centavos : min),
        0
      );
      const basePrice = Math.max(80, Number(((minCentavos > 0 ? minCentavos : 22000) / 100).toFixed(2)));
      const meta = inferLodgingMeta(`${hotelBiz.nombre} ${hotelBiz.descripcion || ''} ${hotelBiz.zona}`);
      const rooms = buildRoomsFromHotelServicios(hotelSvcs, hotelBiz.en_linea === 1, basePrice);
      const availRooms = rooms.filter((r) => r.status === 'available');
      const id = `dir-hotel-${hotelBiz.id}`;
      map.set(id, {
        id,
        businessId: String(hotelBiz.id),
        businessName: hotelBiz.nombre,
        name: hotelBiz.nombre,
        type: 'hotel',
        model: hotelBiz.descripcion || 'Alojamiento Verificado Cusco',
        zone: hotelBiz.zona,
        lodgingCategory: meta.lodgingCategory,
        stars: meta.stars,
        hasPool: meta.hasPool,
        lat: hotelBiz.lat,
        lng: hotelBiz.lng,
        isAvailable: hotelBiz.en_linea === 1 && availRooms.length > 0,
        unavailableReason:
          hotelBiz.en_linea === 1 ? undefined : 'Establecimiento temporalmente sin habitaciones en línea.',
        capacity: Math.max(4, rooms.length * 2),
        priceFrom: availRooms.length > 0 ? Math.min(...availRooms.map((r) => r.price)) : basePrice,
        shift: 'tarde',
        shiftLabel: 'Check-in 14:00',
        availableDates: ['today', 'tomorrow', 'in_2_days'],
        rating: hotelBiz.calificacion || 4.85,
        rubro: 'HOTEL',
        sourceServiceId: hotelSvcs[0]?.id,
        lastUpdated: new Date().toISOString(),
        rooms,
      });
    });

  return Array.from(map.values());
}

export function unitMatchesTypeFilter(unit: ReservableUnit, filter: AerialTypeFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'sprinter_van') return unit.type === 'sprinter' || unit.type === 'van';
  return unit.type === filter;
}

export function unitMatchesShiftAndDate(
  unit: ReservableUnit,
  dateFilter: ReservableDateKey,
  shiftFilter: ReservableShiftKey
): boolean {
  const dateOk = !unit.availableDates || unit.availableDates.includes(dateFilter);
  if (!dateOk) return false;
  if (shiftFilter === 'all') return true;
  if (unit.shift === shiftFilter) return true;
  if (unit.type === 'hotel') return true;
  if (unit.sourceOption) return true;
  if (unit.serviceSlots && unit.serviceSlots.some((s) => s.shift === shiftFilter && s.status === 'available')) {
    return true;
  }
  return false;
}

export interface FilteredReservableRow {
  unit: ReservableUnit;
  distanceKm: number;
  remainingUnitsLabel: string;
  matchingRooms: RoomItem[];
  effectivePriceFrom: number;
  effectiveAvailable: boolean;
}

export function getMatchingRoomsForUnit(
  unit: ReservableUnit,
  roomFilter: RoomTypeFilter = 'all'
): RoomItem[] {
  const rooms = unit.rooms || [];
  if (roomFilter === 'all') return rooms;
  return rooms.filter((r) => r.roomType === roomFilter);
}

export function filterAndSortReservableUnits(params: {
  units: ReservableUnit[];
  userLat: number;
  userLng: number;
  radiusKm: number;
  typeFilter: AerialTypeFilter;
  dateFilter: ReservableDateKey;
  shiftFilter: ReservableShiftKey;
  roomFilter?: RoomTypeFilter;
  lodgingFilter?: LodgingCategoryFilter;
}): FilteredReservableRow[] {
  const roomFilter = params.roomFilter || 'all';
  const lodgingFilter = params.lodgingFilter || 'all';
  return params.units
    .filter((u) => unitMatchesTypeFilter(u, params.typeFilter))
    .filter((u) => (params.typeFilter === 'hotel' || lodgingFilter === 'all' ? unitMatchesLodgingFilter(u, lodgingFilter) : true))
    .filter((u) => unitMatchesShiftAndDate(u, params.dateFilter, params.shiftFilter))
    .map((unit) => {
      const distanceKm = Number(
        Math.max(0.1, haversineKm(params.userLat, params.userLng, unit.lat, unit.lng)).toFixed(2)
      );
      let remainingUnitsLabel = `${unit.capacity} cap.`;
      let matchingRooms: RoomItem[] = [];
      let effectivePriceFrom = unit.priceFrom;
      let effectiveAvailable = unit.isAvailable;

      if (unit.seats && unit.seats.length > 0) {
        const free = unit.seats.filter((s) => s.status === 'available').length;
        remainingUnitsLabel = `${free}/${unit.capacity} asientos`;
      } else if (unit.rooms && unit.rooms.length > 0) {
        matchingRooms = getMatchingRoomsForUnit(unit, roomFilter);
        const availRooms = matchingRooms.filter((r) => r.status === 'available');
        if (roomFilter !== 'all') {
          effectiveAvailable = unit.isAvailable && availRooms.length > 0;
          if (availRooms.length > 0) {
            effectivePriceFrom = Math.min(...availRooms.map((r) => r.price));
            remainingUnitsLabel = `${availRooms.length} hab. ${roomFilter} libres`;
          } else {
            effectivePriceFrom =
              matchingRooms.length > 0 ? Math.min(...matchingRooms.map((r) => r.price)) : unit.priceFrom;
            remainingUnitsLabel = `Sin ${roomFilter} disp.`;
          }
        } else {
          const free = unit.rooms.filter((r) => r.status === 'available').length;
          remainingUnitsLabel = `${free}/${unit.rooms.length} hab.`;
          if (availRooms.length > 0) {
            effectivePriceFrom = Math.min(...availRooms.map((r) => r.price));
          }
        }
      } else if (unit.serviceSlots && unit.serviceSlots.length > 0) {
        const free = unit.serviceSlots.filter((s) => s.status === 'available').length;
        remainingUnitsLabel = `${free} turnos libres`;
      } else if (unit.sourceOption) {
        const op = unit.sourceOption;
        if (op.tipo === 'TAXI') {
          remainingUnitsLabel = op.placa
            ? `${op.placa} · ${op.eta_min} min`
            : `${op.eta_min} min aprox.`;
        } else if (op.es_negocio) {
          remainingUnitsLabel = op.total_productos
            ? `${op.total_productos} prod. · ${op.horario || 'Abierto'}`
            : op.horario || 'Establecimiento';
        } else {
          remainingUnitsLabel = op.unidad_medida
            ? `Por ${op.unidad_medida}`
            : op.abierto_ahora !== false
            ? `${op.eta_min || 15} min`
            : 'Cerrado';
        }
      }

      const normalizedUnit: ReservableUnit =
        effectivePriceFrom !== unit.priceFrom || effectiveAvailable !== unit.isAvailable
          ? {
              ...unit,
              priceFrom: effectivePriceFrom,
              isAvailable: effectiveAvailable,
              unavailableReason:
                !effectiveAvailable && roomFilter !== 'all' && unit.type === 'hotel'
                  ? `No quedan habitaciones tipo ${roomFilter} disponibles hoy en este hotel.`
                  : unit.unavailableReason,
            }
          : unit;

      return {
        unit: normalizedUnit,
        distanceKm,
        remainingUnitsLabel,
        matchingRooms,
        effectivePriceFrom,
        effectiveAvailable,
      };
    })
    .filter((row) => row.distanceKm <= params.radiusKm)
    .sort((a, b) => {
      if (a.effectiveAvailable !== b.effectiveAvailable) return a.effectiveAvailable ? -1 : 1;
      if (roomFilter !== 'all') {
        if (a.effectivePriceFrom !== b.effectivePriceFrom) {
          return a.effectivePriceFrom - b.effectivePriceFrom;
        }
      }
      return a.distanceKm - b.distanceKm;
    });
}

export function findNearbyAvailableAlternatives(
  target: ReservableUnit,
  allUnits: ReservableUnit[],
  maxRadiusKm = 25,
  roomFilter: RoomTypeFilter = 'all'
): FilteredReservableRow[] {
  const isTransport = target.type === 'sprinter' || target.type === 'van' || target.type === 'bus';
  return allUnits
    .filter((u) => u.id !== target.id && u.isAvailable)
    .filter((u) => {
      if (isTransport) return u.type === 'sprinter' || u.type === 'van' || u.type === 'bus';
      return u.type === target.type;
    })
    .map((unit) => {
      const matchingRooms = unit.rooms ? getMatchingRoomsForUnit(unit, roomFilter) : [];
      const availRooms = matchingRooms.filter((r) => r.status === 'available');
      const effectiveAvailable =
        unit.type === 'hotel' && roomFilter !== 'all' ? availRooms.length > 0 : unit.isAvailable;
      const effectivePriceFrom =
        availRooms.length > 0 ? Math.min(...availRooms.map((r) => r.price)) : unit.priceFrom;
      return {
        unit: { ...unit, priceFrom: effectivePriceFrom, isAvailable: effectiveAvailable },
        distanceKm: Number(
          Math.max(0.1, haversineKm(target.lat, target.lng, unit.lat, unit.lng)).toFixed(2)
        ),
        remainingUnitsLabel: unit.seats
          ? `${unit.seats.filter((s) => s.status === 'available').length} libres`
          : unit.rooms
          ? roomFilter !== 'all'
            ? `${availRooms.length} ${roomFilter} libres`
            : `${unit.rooms.filter((r) => r.status === 'available').length} hab. libres`
          : unit.sourceOption?.es_negocio
          ? `${unit.sourceOption.total_productos || 'Varios'} opciones`
          : `${unit.capacity} cupos`,
        matchingRooms,
        effectivePriceFrom,
        effectiveAvailable,
      };
    })
    .filter((row) => row.effectiveAvailable && row.distanceKm <= maxRadiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 3);
}

export function inferRoomTypeFilterFromQuery(query: string): RoomTypeFilter {
  const q = query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/\b(multiple|multiples|compartida|compartido|literas|dormitorio|dorm)\b/.test(q)) return 'Múltiple';
  if (/\b(cuadruple|cuadruples|4 camas|cuatro personas)\b/.test(q)) return 'Cuádruple';
  if (/\b(triple|triples|3 camas|tres personas)\b/.test(q)) return 'Triple';
  if (/\b(doble|dobles|dos\s*camas|2\s*camas|twin)\b/.test(q)) return 'Doble';
  if (/\b(matrimonial|king|pareja|queen)\b/.test(q)) return 'Matrimonial';
  if (/\b(suite|suites|jacuzzi|presidencial|panoramica|lujo)\b/.test(q)) return 'Suite';
  if (/\b(simple|simples|individual|sencilla|1 persona)\b/.test(q)) return 'Simple';
  if (/\b(estandar)\b/.test(q)) return 'Estándar';
  return 'all';
}

export function inferAerialTypeFilterFromQuery(query: string): AerialTypeFilter {
  const q = query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/\b(bus|omnibus|autobus|2 pisos)\b/.test(q)) return 'bus';
  if (/\b(sprinter|staria|h1|minivan|van|combi|furgon|butaca|butacas)\b/.test(q)) return 'sprinter_van';
  if (/\b(hotel|hoteles|hostal|hostel|hospedaje|airbnb|casa de campo|boutique|suite|suites|habitacion|habitaciones|lodge|cama\s*doble|doble|matrimonial|triple|cuadruple|multiple|simple)\b/.test(q)) return 'hotel';
  if (/\b(spa|tour|vinicunca|servicio|guia)\b/.test(q)) return 'service';
  return 'all';
}

const SEARCH_PIN_OFFSETS: Array<[number, number]> = [
  [0.0014, -0.0012],
  [-0.0016, 0.0018],
  [0.0022, 0.0014],
  [-0.0012, -0.0022],
  [0.0026, -0.0006],
  [-0.0023, 0.0008],
];

export function conciergeOpcionesToReservableUnits(params: {
  opciones: ConciergeOpcion[];
  directorio: DirectorioNegocio[];
  servicios: ServicioCatalogo[];
  baseUnits: ReservableUnit[];
  userLat: number;
  userLng: number;
}): ReservableUnit[] {
  const now = new Date().toISOString();
  return params.opciones.map((op, idx) => {
    const biz = params.directorio.find((d) => d.id === op.negocio_id);
    const matchedRichUnit = params.baseUnits.find((u) => {
      if (String(u.businessId) !== String(op.negocio_id)) return false;
      if (op.categoria === 'HOTEL' && u.type === 'hotel') return true;
      if (op.categoria === 'TURISMO' && (u.type === 'service' || u.type === 'bus')) return true;
      if (
        op.categoria === 'TRANSPORTE' &&
        op.tipo !== 'TAXI' &&
        (u.type === 'sprinter' || u.type === 'van' || u.type === 'bus')
      ) {
        return true;
      }
      return false;
    });

    if (matchedRichUnit && op.tipo !== 'TAXI') {
      return {
        ...matchedRichUnit,
        sourceOption: op,
      };
    }

    const [dLat, dLng] = SEARCH_PIN_OFFSETS[idx % SEARCH_PIN_OFFSETS.length];
    const baseLat = op.lat ?? biz?.lat ?? params.userLat;
    const baseLng = op.lng ?? biz?.lng ?? params.userLng;
    const hasCoords = Boolean(op.lat || biz?.lat);
    const lat = Number((baseLat + (hasCoords ? dLat * 0.12 : dLat)).toFixed(5));
    const lng = Number((baseLng + (hasCoords ? dLng * 0.12 : dLng)).toFixed(5));

    const textHint = `${op.negocio_nombre} ${op.titulo} ${op.modelo || ''} ${op.descripcion}`.toLowerCase();
    const inferredType: ReservableUnitType =
      op.categoria === 'HOTEL'
        ? 'hotel'
        : op.tipo === 'TAXI' || op.categoria === 'TRANSPORTE'
        ? textHint.includes('bus')
          ? 'bus'
          : textHint.includes('sprinter')
          ? 'sprinter'
          : 'van'
        : 'service';

    const bizServices = params.servicios.filter(
      (s) => s.negocio_id === op.negocio_id && (s.disponible ?? 1) === 1
    );
    const minServiceCentavos = bizServices.reduce(
      (min, s) => (min === 0 || s.precio_centavos < min ? s.precio_centavos : min),
      0
    );
    const effectiveCentavos = op.precio_centavos > 0 ? op.precio_centavos : minServiceCentavos;
    const priceFrom = effectiveCentavos > 0 ? Number((effectiveCentavos / 100).toFixed(2)) : 0;
    const isAvail = op.abierto_ahora !== false && op.disponible !== false;
    const inferredCapacity =
      inferredType === 'bus'
        ? Math.max(16, Math.min(44, op.total_productos || op.stock || 24))
        : inferredType === 'sprinter'
        ? Math.max(12, Math.min(20, op.total_productos || op.stock || 15))
        : inferredType === 'van'
        ? Math.max(6, Math.min(14, op.total_productos || op.stock || 9))
        : op.total_productos || op.stock || 12;

    const unit: ReservableUnit = {
      id: `srch-${op.negocio_id}-${op.unidad_id || op.servicio_id || idx}`,
      businessId: String(op.negocio_id),
      businessName: op.negocio_nombre,
      name: op.es_negocio
        ? op.negocio_nombre
        : op.tipo === 'TAXI'
        ? `${op.titulo} · ${op.negocio_nombre}`
        : `${op.titulo} · ${op.negocio_nombre}`,
      type: inferredType,
      model: op.modelo || op.oficio_especifico || RUBRO_LABELS[op.categoria],
      plate: op.placa,
      zone: op.zona || biz?.zona || 'Cusco',
      lat,
      lng,
      isAvailable: isAvail,
      unavailableReason: isAvail
        ? undefined
        : 'Establecimiento cerrado o unidad ocupada en este momento.',
      capacity: inferredCapacity,
      priceFrom,
      shiftLabel: op.horario || (isAvail ? 'Disponible ahora' : 'Cerrado'),
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: op.calificacion || 4.8,
      photoUrl: op.foto_url || bizServices[0]?.foto_url || null,
      sourceServiceId: op.servicio_id,
      rubro: op.categoria,
      sourceOption: op,
      subtitleBadge: RUBRO_LABELS[op.categoria],
      lastUpdated: now,
    };

    if (inferredType === 'hotel') {
      const hotelPrice = priceFrom > 0 ? priceFrom : 220;
      const meta = inferLodgingMeta(`${op.negocio_nombre} ${op.modelo || ''} ${op.descripcion || ''}`);
      unit.lodgingCategory = meta.lodgingCategory;
      unit.stars = meta.stars;
      unit.hasPool = meta.hasPool;
      const realRooms = buildRoomsFromHotelServicios(bizServices, isAvail, hotelPrice);
      const availRooms = realRooms.filter((r) => r.status === 'available');
      unit.priceFrom = availRooms.length > 0 ? Math.min(...availRooms.map((r) => r.price)) : hotelPrice;
      unit.rooms = realRooms;
    } else if (inferredType === 'sprinter' || inferredType === 'van' || inferredType === 'bus') {
      const seatPrice = priceFrom > 0 ? priceFrom : inferredType === 'bus' ? 35 : 28;
      unit.priceFrom = seatPrice;
      unit.fullVehiclePrice = Number((seatPrice * inferredCapacity * 0.85).toFixed(2));
      unit.seats = generateSeatsForVehicle(
        inferredType,
        inferredCapacity,
        seatPrice,
        isAvail ? [1] : [1, 2, 3]
      );
    } else {
      const slotPrice = priceFrom > 0 ? priceFrom : 65;
      unit.priceFrom = slotPrice;
      unit.serviceSlots = generateSlotsForService(slotPrice, isAvail ? [] : ['slot-0830', 'slot-1400']);
    }

    return unit;
  });
}

export function reservableUnitsToConciergeOpciones(
  units: ReservableUnit[],
  directorio: DirectorioNegocio[]
): ConciergeOpcion[] {
  return units.map((unit, idx) => {
    const bizIdNum = Number(unit.businessId) || idx + 1;
    const biz = directorio.find((d) => d.id === bizIdNum);
    const rubro =
      unit.rubro ||
      (unit.type === 'hotel'
        ? 'HOTEL'
        : unit.type === 'service' || unit.type === 'bus'
        ? 'TURISMO'
        : 'TRANSPORTE');
    return {
      tipo: 'CATALOGO',
      es_negocio: false,
      unidad_id: unit.sourceRouteId || idx + 100,
      servicio_id: unit.sourceServiceId || idx + 900,
      negocio_id: bizIdNum,
      negocio_nombre: unit.businessName || biz?.nombre || 'La Chuspa Cusco',
      categoria: rubro,
      titulo: unit.name,
      descripcion: unit.model
        ? `${unit.model}${unit.shiftLabel ? ` · ${unit.shiftLabel}` : ''}`
        : unit.zone || 'Reserva inmediata en Cusco',
      foto_url: unit.photoUrl || null,
      zona: unit.zone || biz?.zona || 'Cusco',
      lat: unit.lat,
      lng: unit.lng,
      abierto_ahora: unit.isAvailable,
      horario: unit.shiftLabel || 'Disponible hoy',
      placa: unit.plate,
      modelo: unit.model,
      calificacion: unit.rating || 4.9,
      eta_min: 10,
      stock: unit.capacity,
      precio_centavos: Math.round((unit.priceFrom || 45) * 100),
      mejor_precio: idx === 0,
      disponible: unit.isAvailable,
    };
  });
}
