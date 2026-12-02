import {
  RUBRO_LABELS,
  type ConciergeOpcion,
  type DirectorioNegocio,
  type Rubro,
} from '../types.ts';

export const ALPHABET_LETTERS = [
  'TODAS',
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'Ñ',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
] as const;

export type AlphabetLetter = (typeof ALPHABET_LETTERS)[number];

export interface AlphabetCategoryItem {
  id: string;
  label: string;
  letter: string;
  keywords: string[];
  rubroHint?: Rubro;
  starLevel?: number;
  enrolledCount: number;
}

interface TaxonomySeed {
  id: string;
  label: string;
  keywords: string[];
  rubroHint?: Rubro;
  starLevel?: number;
}

const CUSCO_CATEGORY_TAXONOMY: TaxonomySeed[] = [
  {
    id: 'cat-agencia-publicidad',
    label: 'Agencia de Publicidad',
    keywords: ['agencia de publicidad', 'publicidad', 'marketing', 'imprenta', 'anuncio'],
  },
  {
    id: 'cat-agencia-aventura',
    label: 'Agencia de Turismo de Aventura',
    keywords: ['turismo', 'aventura', 'trekking', 'salkantay', 'humantay', 'vinicunca', 'canotaje', 'cuatrimoto'],
    rubroHint: 'TURISMO',
  },
  {
    id: 'cat-agencia-vivencial',
    label: 'Agencia de Turismo Vivencial',
    keywords: ['vivencial', 'comunidad', 'valle sagrado', 'chinchero', 'pisac', 'turismo', 'artesania'],
    rubroHint: 'TURISMO',
  },
  {
    id: 'cat-agencia-viajes',
    label: 'Agencia de Viajes y Tours',
    keywords: ['agencia', 'tour', 'machu picchu', 'cusco', 'turismo', 'paquete', 'guia'],
    rubroHint: 'TURISMO',
  },
  {
    id: 'cat-albanil',
    label: 'Albañil & Construcción',
    keywords: ['albanil', 'construccion', 'obra', 'cemento', 'remodelacion'],
  },
  {
    id: 'cat-artesanias',
    label: 'Artesanías & Textiles',
    keywords: ['artesania', 'textil', 'alpaca', 'tejido', 'souvenir', 'san blas'],
  },
  {
    id: 'cat-barbero',
    label: 'Barbero & Estilista',
    keywords: ['barbero', 'barberia', 'peluqueria', 'estilista', 'corte'],
  },
  {
    id: 'cat-bodega',
    label: 'Bodega & Minimarket',
    keywords: ['bodega', 'minimarket', 'abarrotes', 'market', 'tienda'],
    rubroHint: 'RESTAURANTE',
  },
  {
    id: 'cat-botica',
    label: 'Botica & Farmacia',
    keywords: ['botica', 'farmacia', 'soroche', 'salud', 'medicina', 'oxigeno'],
    rubroHint: 'FARMACIA',
  },
  {
    id: 'cat-carpintero',
    label: 'Carpintero & Ebanista',
    keywords: ['carpintero', 'ebanista', 'madera', 'melamina', 'mueble'],
  },
  {
    id: 'cat-casa-cambio',
    label: 'Casa de Cambio',
    keywords: ['cambio', 'divisa', 'dolar', 'usd', 'eur', 'soles'],
    rubroHint: 'CASA_CAMBIO',
  },
  {
    id: 'cat-cerrajero',
    label: 'Cerrajero 24h',
    keywords: ['cerrajero', 'llave', 'cerradura', 'puerta'],
  },
  {
    id: 'cat-cevicheria',
    label: 'Cevichería & Pescados',
    keywords: ['ceviche', 'cevicheria', 'pescado', 'trucha', 'marisco'],
    rubroHint: 'RESTAURANTE',
  },
  {
    id: 'cat-delivery',
    label: 'Delivery & Mensajería',
    keywords: ['delivery', 'envio', 'mensajeria', 'courier', 'reparto'],
    rubroHint: 'TRANSPORTE',
  },
  {
    id: 'cat-electricista',
    label: 'Electricista Domiciliario',
    keywords: ['electricista', 'electricidad', 'cableado', 'tablero'],
  },
  {
    id: 'cat-ferreteria',
    label: 'Ferretería & Materiales',
    keywords: ['ferreteria', 'herramienta', 'clavo', 'tornillo', 'tubo', 'taladro'],
  },
  {
    id: 'cat-gasfitero',
    label: 'Gasfitero / Plomero',
    keywords: ['gasfitero', 'plomero', 'fontanero', 'tuberia', 'agua'],
  },
  {
    id: 'cat-gastronomia',
    label: 'Gastronomía Cusqueña',
    keywords: ['gastronomia', 'restaurante', 'comida', 'menu', 'almuerzo', 'cena', 'brasa'],
    rubroHint: 'RESTAURANTE',
  },
  {
    id: 'cat-hospedaje',
    label: 'Hospedaje & Hostal',
    keywords: ['hospedaje', 'hostal', 'alojamiento', 'backpacker', 'habitacion'],
    rubroHint: 'HOTEL',
  },
  {
    id: 'cat-hotel-1',
    label: 'Hotel *',
    keywords: ['hotel', '1 estrella', 'economico', 'habitacion', 'hospedaje'],
    rubroHint: 'HOTEL',
    starLevel: 1,
  },
  {
    id: 'cat-hotel-2',
    label: 'Hotel **',
    keywords: ['hotel', '2 estrellas', 'habitacion', 'hospedaje'],
    rubroHint: 'HOTEL',
    starLevel: 2,
  },
  {
    id: 'cat-hotel-3',
    label: 'Hotel ***',
    keywords: ['hotel', '3 estrellas', 'confort', 'suite', 'cusco'],
    rubroHint: 'HOTEL',
    starLevel: 3,
  },
  {
    id: 'cat-hotel-4',
    label: 'Hotel ****',
    keywords: ['hotel', '4 estrellas', 'boutique', 'suite', 'ejecutivo'],
    rubroHint: 'HOTEL',
    starLevel: 4,
  },
  {
    id: 'cat-hotel-5',
    label: 'Hotel *****',
    keywords: ['hotel', '5 estrellas', 'lujo', 'palacio', 'nazarenas', 'belmond', 'suites'],
    rubroHint: 'HOTEL',
    starLevel: 5,
  },
  {
    id: 'cat-jardinero',
    label: 'Jardinero & Paisajismo',
    keywords: ['jardinero', 'paisajismo', 'poda', 'planta'],
  },
  {
    id: 'cat-lavanderia',
    label: 'Lavandería Express',
    keywords: ['lavanderia', 'lavado', 'ropa', 'planchado'],
  },
  {
    id: 'cat-mecanico',
    label: 'Mecánico Automotriz',
    keywords: ['mecanico', 'taller', 'automotriz', 'auxilio', 'vehiculo'],
  },
  {
    id: 'cat-panaderia',
    label: 'Panadería & Pastelería',
    keywords: ['panaderia', 'pasteleria', 'pan', 'torta', 'cafe'],
    rubroHint: 'RESTAURANTE',
  },
  {
    id: 'cat-pintor',
    label: 'Pintor de Casas',
    keywords: ['pintor', 'pintura', 'fachada', 'acabado'],
  },
  {
    id: 'cat-restaurante',
    label: 'Restaurante & Carta',
    keywords: ['restaurante', 'menu', 'almuerzo', 'plato', 'chicha', 'cicciolina'],
    rubroHint: 'RESTAURANTE',
  },
  {
    id: 'cat-sastre',
    label: 'Sastre y Modista',
    keywords: ['sastre', 'modista', 'costura', 'confeccion', 'terno'],
  },
  {
    id: 'cat-taxi',
    label: 'Taxi / Movilidad VIP',
    keywords: ['taxi', 'movilidad', 'aeropuerto', 'chofer', 'sedan', 'suv', 'transporte'],
    rubroHint: 'TRANSPORTE',
  },
  {
    id: 'cat-turismo',
    label: 'Turismo & Paquetes Cusco',
    keywords: ['turismo', 'machu picchu', 'paquete', 'tour', 'guia', 'cusco'],
    rubroHint: 'TURISMO',
  },
  {
    id: 'cat-veterinaria',
    label: 'Veterinaria & Mascotas',
    keywords: ['veterinaria', 'mascota', 'perro', 'gato', 'clinica'],
  },
  {
    id: 'cat-zapatero',
    label: 'Zapatero & Cuero',
    keywords: ['zapatero', 'calzado', 'cuero', 'bota'],
  },
];

export function normalizeAlphaText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function extractAlphabetLetter(label: string): string {
  const trimmed = (label || '').trim();
  if (!trimmed) return 'A';
  const first = trimmed[0].toUpperCase();
  if (first === 'Ñ') return 'Ñ';
  const base = first
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return /^[A-Z]$/.test(base) ? base : 'A';
}

/**
 * Construye la lista alfabética A-Z de categorías de negocios inscritas + tipos por rubro/estrellas.
 */
export function buildAlphabetCategories(
  directorio: DirectorioNegocio[],
  opciones: ConciergeOpcion[]
): AlphabetCategoryItem[] {
  const map = new Map<string, AlphabetCategoryItem>();

  const countMatchingBusinesses = (
    keywords: string[],
    rubroHint?: Rubro
  ): number => {
    const matchedIds = new Set<number>();
    for (const biz of directorio) {
      const hay = normalizeAlphaText(
        `${biz.nombre} ${biz.descripcion} ${biz.tipo_negocio || ''} ${biz.oficio_especifico || ''} ${RUBRO_LABELS[biz.rubro]}`
      );
      if (
        (rubroHint && biz.rubro === rubroHint) ||
        keywords.some((kw) => hay.includes(normalizeAlphaText(kw)))
      ) {
        matchedIds.add(biz.id);
      }
    }
    for (const op of opciones) {
      const hay = normalizeAlphaText(
        `${op.negocio_nombre} ${op.titulo} ${op.descripcion} ${op.oficio_especifico || ''} ${RUBRO_LABELS[op.categoria]}`
      );
      if (
        (rubroHint && op.categoria === rubroHint) ||
        keywords.some((kw) => hay.includes(normalizeAlphaText(kw)))
      ) {
        matchedIds.add(op.negocio_id);
      }
    }
    return matchedIds.size;
  };

  // 1. Categorías y subtipos curados (A-Z, incluyendo Hotel *..***** y Agencias)
  for (const seed of CUSCO_CATEGORY_TAXONOMY) {
    const key = normalizeAlphaText(seed.label);
    map.set(key, {
      id: seed.id,
      label: seed.label,
      letter: extractAlphabetLetter(seed.label),
      keywords: seed.keywords,
      rubroHint: seed.rubroHint,
      starLevel: seed.starLevel,
      enrolledCount: countMatchingBusinesses(seed.keywords, seed.rubroHint),
    });
  }

  // 2. Categorías reales inscritas dinámicamente desde los comercios registrados en BD
  for (const biz of directorio) {
    const rawLabels = [
      biz.tipo_negocio,
      biz.oficio_especifico,
      RUBRO_LABELS[biz.rubro],
    ]
      .map((v) => (v || '').trim())
      .filter((v) => v.length >= 3 && !/^comercio multirubro$/i.test(v));

    for (const rawLabel of rawLabels) {
      const norm = normalizeAlphaText(rawLabel);
      if (!map.has(norm)) {
        const words = norm.split(/\s+/).filter((w) => w.length >= 3);
        map.set(norm, {
          id: `biz-cat-${norm.replace(/[^a-z0-9]+/g, '-')}`,
          label: rawLabel,
          letter: extractAlphabetLetter(rawLabel),
          keywords: [norm, ...words],
          rubroHint: biz.rubro,
          enrolledCount: countMatchingBusinesses([norm, ...words], biz.rubro),
        });
      }
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.label.localeCompare(b.label, 'es', { sensitivity: 'base' })
  );
}

/**
 * Filtra una tarjeta de negocio/servicio por la letra del abecedario (A-Z) y/o categoría específica seleccionada.
 */
export function matchesAlphabetFilter(params: {
  op: ConciergeOpcion;
  biz?: DirectorioNegocio;
  letter: AlphabetLetter;
  selectedCategory: AlphabetCategoryItem | null;
}): boolean {
  const { op, biz, letter, selectedCategory } = params;
  const hay = normalizeAlphaText(
    `${op.negocio_nombre} ${op.titulo} ${op.descripcion} ${biz?.tipo_negocio || ''} ${
      biz?.oficio_especifico || ''
    } ${op.oficio_especifico || ''} ${RUBRO_LABELS[op.categoria]}`
  );

  if (selectedCategory) {
    const matchesKeyword = selectedCategory.keywords.some((kw) =>
      hay.includes(normalizeAlphaText(kw))
    );
    const matchesRubro =
      Boolean(selectedCategory.rubroHint) && op.categoria === selectedCategory.rubroHint;

    if (selectedCategory.starLevel) {
      // Si busca Hotel *** / *****, prioriza hoteles con ese rango o todos los hoteles registrados si no indican estrellas explícitas
      if (!matchesRubro && !hay.includes('hotel')) return false;
      const starDigitMatch = hay.match(/\b([1-5])\s*estrella/);
      const starSymbolMatch = op.descripcion?.match(/(\*{1,5})/);
      const explicitStars = starDigitMatch
        ? Number(starDigitMatch[1])
        : starSymbolMatch
        ? starSymbolMatch[1].length
        : null;
      if (explicitStars !== null) {
        return explicitStars === selectedCategory.starLevel;
      }
      return true;
    }

    return matchesKeyword || matchesRubro;
  }

  if (letter === 'TODAS') return true;

  const targetLetter = letter === 'Ñ' ? 'ñ' : letter.toLowerCase();
  const categoryFields = [
    biz?.tipo_negocio || '',
    biz?.oficio_especifico || '',
    op.oficio_especifico || '',
    RUBRO_LABELS[op.categoria] || '',
    op.negocio_nombre || '',
    op.titulo || '',
  ];

  // Coincide si el rubro/categoría, nombre del negocio o alguna categoría de la letra aplica
  const startsWithLetter = categoryFields.some((f) => {
    const clean = normalizeAlphaText(f);
    if (!clean) return false;
    if (targetLetter === 'ñ') return clean.startsWith('ñ') || f.trim().toLowerCase().startsWith('ñ');
    return clean.startsWith(targetLetter);
  });

  if (startsWithLetter) return true;

  // Respaldo semántico: ej. 'H' también incluye rubro HOTEL ("Hotel..."), 'A' incluye TURISMO ("Agencia..."), 'B' incluye FARMACIA ("Botica...")
  if (letter === 'H' && op.categoria === 'HOTEL') return true;
  if (letter === 'A' && (op.categoria === 'TURISMO' || hay.includes('agencia'))) return true;
  if (letter === 'B' && op.categoria === 'FARMACIA') return true;
  if (letter === 'F' && (op.categoria === 'FARMACIA' || hay.includes('ferreteria'))) return true;
  if (letter === 'G' && (op.categoria === 'RESTAURANTE' || hay.includes('gastronomia'))) return true;
  if (letter === 'R' && op.categoria === 'RESTAURANTE') return true;
  if (letter === 'T' && (op.categoria === 'TRANSPORTE' || op.categoria === 'TURISMO')) return true;
  if (letter === 'C' && op.categoria === 'CASA_CAMBIO') return true;

  return false;
}
