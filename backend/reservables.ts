import type { DatabaseSync } from 'node:sqlite';

export type ReservableUnitType = 'sprinter' | 'van' | 'bus' | 'hotel' | 'service';
export type ReservableItemStatus = 'available' | 'occupied' | 'selected';
export type ReservableShiftKey = 'all' | 'madrugada' | 'manana' | 'tarde' | 'noche';
export type ReservableDateKey = 'today' | 'tomorrow' | 'in_2_days';

export interface SeatItem {
  id: string;
  label: string;
  status: ReservableItemStatus;
  price: number;
  seatNumber?: number;
  zone?: 'copilot' | 'window' | 'aisle' | 'rear';
}

export interface RoomItem {
  id: string;
  label: string;
  status: ReservableItemStatus;
  price: number;
  roomType?: 'Estándar' | 'Doble' | 'Matrimonial' | 'Suite';
  capacityGuests?: number;
  floorLabel?: string;
  amenities?: string[];
}

export interface ServiceSlotItem {
  id: string;
  label: string;
  status: ReservableItemStatus;
  price: number;
  timeWindow?: string;
  spotsRemaining?: number;
  shift?: Exclude<ReservableShiftKey, 'all'>;
}

export interface ReservableUnit {
  id: string;
  businessId: string;
  name: string;
  type: ReservableUnitType;
  lat: number;
  lng: number;
  isAvailable: boolean;
  capacity: number;
  priceFrom: number;
  lastUpdated: string;
  businessName?: string;
  model?: string;
  plate?: string;
  zone?: string;
  shift?: Exclude<ReservableShiftKey, 'all'>;
  shiftLabel?: string;
  availableDates?: ReservableDateKey[];
  unavailableReason?: string;
  rating?: number;
  fullVehiclePrice?: number;
  sourceRouteId?: number;
  sourceServiceId?: number;
  rubro?: 'TRANSPORTE' | 'TURISMO' | 'HOTEL';
  seats?: SeatItem[];
  rooms?: RoomItem[];
  serviceSlots?: ServiceSlotItem[];
}

export function generateSeats(
  unitType: 'sprinter' | 'van' | 'bus',
  capacity: number,
  seatPriceSoles: number,
  occupiedNumbers: number[] = []
): SeatItem[] {
  const count = Math.max(6, Math.min(44, capacity));
  const occ = new Set(occupiedNumbers);
  const seats: SeatItem[] = [];
  for (let i = 1; i <= count; i++) {
    let zone: SeatItem['zone'] = 'window';
    let label = `Asiento #${i} · Ventana`;
    if (i === 1) {
      zone = 'copilot';
      label = 'Asiento 1 · Copiloto Panorámico';
    } else if (unitType === 'bus') {
      const pos = (i - 1) % 4;
      const isWin = pos === 1 || pos === 0;
      zone = isWin ? 'window' : 'aisle';
      label = `Asiento #${i} · ${isWin ? 'Ventana' : 'Pasillo'}`;
    } else if (i > count - 4 && count >= 11) {
      zone = 'rear';
      label = `Asiento #${i} · Fila Trasera`;
    } else {
      const mod = (i - 1) % 3;
      zone = mod === 2 ? 'aisle' : 'window';
      label = `Asiento #${i} · ${zone === 'window' ? 'Ventana' : 'Pasillo'}`;
    }
    seats.push({
      id: `seat-${i}`,
      label,
      status: occ.has(i) ? 'occupied' : 'available',
      price: Number((seatPriceSoles + (i === 1 ? 5 : 0)).toFixed(2)),
      seatNumber: i,
      zone,
    });
  }
  return seats;
}

export function generateRooms(basePriceSoles: number, occupiedIds: string[] = []): RoomItem[] {
  const occ = new Set(occupiedIds);
  const defs: Array<{
    id: string;
    label: string;
    roomType: RoomItem['roomType'];
    factor: number;
    capacityGuests: number;
    floorLabel: string;
    amenities: string[];
  }> = [
    {
      id: 'room-101',
      label: 'Hab. 101 · Estándar Patio Inca',
      roomType: 'Estándar',
      factor: 1,
      capacityGuests: 2,
      floorLabel: 'Piso 1',
      amenities: ['Wi-Fi', 'Oxígeno O2', 'Desayuno'],
    },
    {
      id: 'room-102',
      label: 'Hab. 102 · Doble Twin Sacsayhuamán',
      roomType: 'Doble',
      factor: 1.18,
      capacityGuests: 2,
      floorLabel: 'Piso 1',
      amenities: ['2 Camas', 'Calefacción', 'Desayuno'],
    },
    {
      id: 'room-201',
      label: 'Hab. 201 · Matrimonial Balcón Imperial',
      roomType: 'Matrimonial',
      factor: 1.32,
      capacityGuests: 2,
      floorLabel: 'Piso 2',
      amenities: ['Cama King', 'Vista Ciudad', 'Mate de Coca'],
    },
    {
      id: 'room-202',
      label: 'Hab. 202 · Doble Familiar Vista Montaña',
      roomType: 'Doble',
      factor: 1.45,
      capacityGuests: 4,
      floorLabel: 'Piso 2',
      amenities: ['2 Queen', 'Late Check-out', 'Desayuno'],
    },
    {
      id: 'room-301',
      label: 'Suite 301 · Suite Panorámica Luxury Andina',
      roomType: 'Suite',
      factor: 1.85,
      capacityGuests: 3,
      floorLabel: 'Piso 3',
      amenities: ['Jacuzzi', 'Terraza Privada', 'Transfer VIP'],
    },
  ];
  return defs.map((r) => ({
    id: r.id,
    label: r.label,
    roomType: r.roomType,
    capacityGuests: r.capacityGuests,
    floorLabel: r.floorLabel,
    amenities: r.amenities,
    status: occ.has(r.id) ? 'occupied' : 'available',
    price: Number((basePriceSoles * r.factor).toFixed(2)),
  }));
}

export interface ServerStarterCatalogItem {
  nombre: string;
  descripcion: string;
  precio_centavos: number;
  duracion_min: number;
  stock: number;
  unidad_medida: string;
  atributos?: Record<string, string>;
}

export function buildServerBetaStarterCatalogForRubro(
  rubro: string,
  oficioEspecifico?: string
): ServerStarterCatalogItem[] {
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

function inferServerRoomType(label: string, attrs?: Record<string, string> | null): RoomItem['roomType'] {
  const hint = `${attrs?.tipo_habitacion || ''} ${label}`.toLowerCase();
  if (/suite|vip|panoram|jacuzzi|lujo|claustro/.test(hint)) return 'Suite';
  if (/matrimonial|king|queen/.test(hint)) return 'Matrimonial';
  if (/doble|twin|familiar|2 camas/.test(hint)) return 'Doble';
  return 'Estándar';
}

export function buildServerRoomsFromServicios(
  servicios: Array<{
    id: number;
    nombre: string;
    descripcion?: string;
    precio_centavos: number;
    stock?: number;
    disponible?: number;
    atributos_json?: string | null;
    atributos?: Record<string, string> | null;
  }>,
  businessOnline: boolean,
  basePriceFallback = 220,
  existingRooms: RoomItem[] = []
): RoomItem[] {
  const active = servicios.filter((s) => (s.disponible ?? 1) !== 0);
  if (active.length === 0) {
    return generateRooms(basePriceFallback, businessOnline ? [] : ['room-101', 'room-102']);
  }
  const existingMap = new Map(existingRooms.map((r) => [r.id, r]));
  const usedIds = new Set<string>();
  return active.map((s, idx) => {
    let attrs: Record<string, string> | null = s.atributos || null;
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
    const rType = inferServerRoomType(s.nombre, attrs);
    const isOut = !businessOnline || (s.stock ?? 1) <= 0 || prevRoom?.status === 'occupied';
    const price = Math.max(10, Number(((s.precio_centavos || basePriceFallback * 100) / 100).toFixed(2)));
    return {
      id,
      label: s.nombre,
      roomType: rType,
      capacityGuests: rType === 'Suite' ? 3 : rType === 'Doble' ? 2 : 2,
      floorLabel: codeMatch ? `Piso ${codeMatch[1][0]}` : 'Disponible',
      amenities: [
        'Wi-Fi Fibra',
        attrs?.desayuno && /no|opcional/i.test(attrs.desayuno) ? 'Alojamiento Cusco' : 'Desayuno incluido',
        /ox[ií]geno|\bo2\b/i.test(`${s.nombre} ${s.descripcion || ''}`) ? 'Oxígeno O2' : 'Agua caliente 24h',
      ],
      status: isOut ? 'occupied' : 'available',
      price,
    };
  });
}

export function generateSlots(basePriceSoles: number, occupiedIds: string[] = []): ServiceSlotItem[] {
  const occ = new Set(occupiedIds);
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
    spotsRemaining: occ.has(t.id) ? 0 : t.spotsRemaining,
    status: occ.has(t.id) ? 'occupied' : 'available',
    price: Number((basePriceSoles * t.factor).toFixed(2)),
  }));
}

export function buildServerSeedReservables(): ReservableUnit[] {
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
      seats: generateSeats('sprinter', 16, 65, [2, 3, 7]),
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
      seats: generateSeats('van', 11, 55, [4, 5]),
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
      seats: generateSeats('van', 10, 45, [1, 8]),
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
      seats: generateSeats(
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
      seats: generateSeats('bus', 28, 95, [2, 3, 6, 7, 13, 14, 19]),
    },
    {
      id: 'unit-hotel-nazarenas-6',
      businessId: '5',
      businessName: 'Palacio Nazarenas Boutique',
      name: 'Palacio Nazarenas Luxury Suites',
      type: 'hotel',
      model: 'Hotel 5★ Oxigenado · Centro Histórico',
      zone: 'Plaza Nazarenas 223 · Cusco',
      lat: -13.5149,
      lng: -71.9768,
      isAvailable: true,
      capacity: 14,
      priceFrom: 320,
      shift: 'tarde',
      shiftLabel: 'Check-in 14:00 · Disponible Hoy',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: 4.97,
      rubro: 'HOTEL',
      lastUpdated: now,
      rooms: generateRooms(320, ['room-202']),
    },
    {
      id: 'unit-hotel-valle-7',
      businessId: '6',
      businessName: 'Tambo San Blas Boutique',
      name: 'Hotel Boutique Qorikancha Garden',
      type: 'hotel',
      model: 'Hotel 4★ · Jardines & Spa',
      zone: 'Av. El Sol 620 · Cusco',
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
      rooms: generateRooms(240, ['room-101', 'room-102', 'room-201', 'room-202', 'room-301']),
    },
    {
      id: 'unit-hotel-urubamba-8',
      businessId: '7',
      businessName: 'Casona Sacred Valley Lodge',
      name: 'Casona Urubamba & Valle Sagrado Resort',
      type: 'hotel',
      model: 'Lodge Campestre · 22 km de Plaza Cusco',
      zone: 'Valle Sagrado · Urubamba',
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
      rooms: generateRooms(290, ['room-102']),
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
      serviceSlots: generateSlots(85, ['slot-noche']),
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
      serviceSlots: generateSlots(120, ['slot-madrugada']),
    },
  ];
}

export function ensureReservablesTable(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS reservables_unidades (
      id TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  const existing = db.prepare('SELECT COUNT(*) AS c FROM reservables_unidades').get() as {
    c: number;
  };
  if ((existing?.c || 0) === 0) {
    const seed = buildServerSeedReservables();
    const stmt = db.prepare(
      'INSERT OR IGNORE INTO reservables_unidades (id, payload_json, updated_at) VALUES (?, ?, ?)'
    );
    for (const unit of seed) {
      stmt.run(unit.id, JSON.stringify(unit), unit.lastUpdated);
    }
  }
}

export function listReservablesFromDb(db: DatabaseSync): ReservableUnit[] {
  ensureReservablesTable(db);
  const rows = db
    .prepare('SELECT payload_json FROM reservables_unidades')
    .all() as Array<{ payload_json: string }>;
  const list: ReservableUnit[] = [];
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.payload_json) as ReservableUnit;
      if (parsed && parsed.id) list.push(parsed);
    } catch {
      // skip malformed row
    }
  }
  return list;
}

export function saveReservableToDb(db: DatabaseSync, unit: ReservableUnit): void {
  ensureReservablesTable(db);
  db.prepare(
    `
      INSERT INTO reservables_unidades (id, payload_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        payload_json = excluded.payload_json,
        updated_at = excluded.updated_at
    `
  ).run(unit.id, JSON.stringify(unit), unit.lastUpdated);
}

export function mergeDirectoryAndRoutesIntoServerReservables(db: DatabaseSync): ReservableUnit[] {
  const baseList = listReservablesFromDb(db);
  const map = new Map<string, ReservableUnit>();
  baseList.forEach((u) => map.set(u.id, u));

  const rutas = db
    .prepare(
      `
      SELECT a.id, a.negocio_id, a.unidad, a.ruta, a.salida_at, a.precio_centavos, a.total_asientos,
             n.nombre AS negocio_nombre, n.zona, n.lat, n.lng, n.calificacion
      FROM asientos_servicios a
      JOIN negocios n ON n.id = a.negocio_id
      WHERE n.activo = 1
    `
    )
    .all() as Array<{
    id: number;
    negocio_id: number;
    unidad: string;
    ruta: string;
    salida_at: string;
    precio_centavos: number;
    total_asientos: number;
    negocio_nombre: string;
    zona: string;
    lat: number;
    lng: number;
    calificacion: number;
  }>;

  const occStmt = db.prepare(
    "SELECT asiento_numero FROM reservas_citas WHERE asiento_servicio_id = ? AND estado != 'CANCELADO'"
  );

  for (const route of rutas) {
    const id = `route-${route.id}`;
    if (map.has(id)) continue;
    const low = `${route.unidad} ${route.ruta}`.toLowerCase();
    const vehicleType: 'sprinter' | 'van' | 'bus' = low.includes('bus')
      ? 'bus'
      : low.includes('staria') || low.includes('h1') || low.includes('minivan')
      ? 'van'
      : 'sprinter';
    const priceSoles = Math.max(15, Number(((route.precio_centavos || 6500) / 100).toFixed(2)));
    const occupied = (occStmt.all(route.id) as Array<{ asiento_numero: number }>).map(
      (x) => x.asiento_numero
    );
    const cap = Math.max(10, route.total_asientos || 16);
    const seats = generateSeats(vehicleType, cap, priceSoles, occupied);
    const freeCount = seats.filter((s) => s.status === 'available').length;
    map.set(id, {
      id,
      businessId: String(route.negocio_id),
      businessName: route.negocio_nombre || 'Operador La Chuspa',
      name: route.ruta,
      type: vehicleType,
      model: route.unidad,
      zone: route.zona || 'Centro Cusco',
      lat: route.lat ?? -13.5189,
      lng: route.lng ?? -71.9765,
      isAvailable: freeCount > 0,
      unavailableReason: freeCount === 0 ? 'Todos los asientos ocupados en esta salida.' : undefined,
      capacity: cap,
      priceFrom: priceSoles,
      fullVehiclePrice: Number((priceSoles * cap * 0.82).toFixed(2)),
      shift: low.includes('04:') || low.includes('05:') ? 'madrugada' : low.includes('mañana') ? 'manana' : 'tarde',
      shiftLabel: route.salida_at,
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: route.calificacion || 4.9,
      rubro: 'TRANSPORTE',
      sourceRouteId: route.id,
      lastUpdated: new Date().toISOString(),
      seats,
    });
  }

  const hoteles = db
    .prepare(
      `
      SELECT id, nombre, descripcion, zona, lat, lng, en_linea, calificacion
      FROM negocios
      WHERE activo = 1 AND rubro = 'HOTEL'
    `
    )
    .all() as Array<{
    id: number;
    nombre: string;
    descripcion: string;
    zona: string;
    lat: number;
    lng: number;
    en_linea: number;
    calificacion: number;
  }>;

  const svcStmt = db.prepare(
    'SELECT id, nombre, descripcion, precio_centavos, stock, disponible, atributos_json FROM servicios_catalogo WHERE negocio_id = ? AND disponible = 1 ORDER BY precio_centavos ASC'
  );

  for (const hotelBiz of hoteles) {
    const svcs = svcStmt.all(hotelBiz.id) as Array<{
      id: number;
      nombre: string;
      descripcion: string;
      precio_centavos: number;
      stock: number;
      disponible: number;
      atributos_json: string | null;
    }>;
    const minCentavos = svcs.reduce(
      (min, s) => (s.precio_centavos > 0 && (min === 0 || s.precio_centavos < min) ? s.precio_centavos : min),
      svcs.length > 0 ? 0 : 22000
    );
    const basePrice = Math.max(80, Number(((minCentavos || 22000) / 100).toFixed(2)));
    const existingUnit = Array.from(map.values()).find(
      (u) => u.type === 'hotel' && u.businessId === String(hotelBiz.id)
    );
    if (existingUnit) {
      if (svcs.length > 0) {
        const syncedRooms = buildServerRoomsFromServicios(
          svcs,
          hotelBiz.en_linea === 1,
          basePrice,
          existingUnit.rooms || []
        );
        const minRoomPrice = syncedRooms.reduce(
          (m, r) => (r.price > 0 && (m === 0 || r.price < m) ? r.price : m),
          basePrice
        );
        map.set(existingUnit.id, {
          ...existingUnit,
          businessName: hotelBiz.nombre,
          name: hotelBiz.nombre,
          zone: hotelBiz.zona,
          lat: hotelBiz.lat,
          lng: hotelBiz.lng,
          isAvailable: hotelBiz.en_linea === 1 && syncedRooms.some((r) => r.status === 'available'),
          unavailableReason:
            hotelBiz.en_linea === 1 ? undefined : 'Establecimiento temporalmente sin habitaciones en línea.',
          priceFrom: minRoomPrice,
          sourceServiceId: svcs[0]?.id ?? existingUnit.sourceServiceId,
          rooms: syncedRooms,
        });
      }
      continue;
    }

    const rooms = buildServerRoomsFromServicios(svcs, hotelBiz.en_linea === 1, basePrice);
    const id = `dir-hotel-${hotelBiz.id}`;
    map.set(id, {
      id,
      businessId: String(hotelBiz.id),
      businessName: hotelBiz.nombre,
      name: hotelBiz.nombre,
      type: 'hotel',
      model: hotelBiz.descripcion || 'Alojamiento Verificado Cusco',
      zone: hotelBiz.zona,
      lat: hotelBiz.lat,
      lng: hotelBiz.lng,
      isAvailable: hotelBiz.en_linea === 1 && rooms.some((r) => r.status === 'available'),
      unavailableReason:
        hotelBiz.en_linea === 1 ? undefined : 'Establecimiento temporalmente sin habitaciones en línea.',
      capacity: Math.max(4, rooms.length * 3),
      priceFrom: rooms.reduce((m, r) => (r.price > 0 && (m === 0 || r.price < m) ? r.price : m), basePrice),
      shift: 'tarde',
      shiftLabel: 'Check-in 14:00',
      availableDates: ['today', 'tomorrow', 'in_2_days'],
      rating: hotelBiz.calificacion || 4.85,
      rubro: 'HOTEL',
      sourceServiceId: svcs[0]?.id,
      lastUpdated: new Date().toISOString(),
      rooms,
    });
  }

  return Array.from(map.values());
}
