import { CatalogProduct, Consumption, newId } from './types';

/**
 * Lógica pura del catálogo de productos.
 *
 * El catálogo es un historial persistente: cada producto nuevo que se agrega
 * a una cuenta se registra una sola vez, con el último precio usado en
 * general y el último precio por establecimiento (cada establecimiento
 * maneja sus propios precios). El precio guardado solo es una sugerencia
 * editable al volver a seleccionar el producto.
 */

/** Nombre para mostrar: sin espacios extremos y con espacios colapsados. */
export function normalizeDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/** Clave de comparación: nombre normalizado sin distinguir mayúsculas. */
export function catalogKey(name: string): string {
  return normalizeDisplayName(name).toLocaleLowerCase('es-MX');
}

/** Clave de establecimiento para guardar precios por lugar. */
export function establishmentKey(name: string): string {
  return catalogKey(name);
}

/** Texto comparable para buscar: sin mayúsculas ni acentos. */
function searchKey(text: string): string {
  return catalogKey(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function findCatalogProduct(
  catalog: CatalogProduct[],
  name: string,
): CatalogProduct | undefined {
  const key = catalogKey(name);
  if (!key) return undefined;
  return catalog.find((p) => catalogKey(p.name) === key);
}

/**
 * Precio sugerido de un producto: el último usado en el establecimiento
 * indicado y, si ahí no se ha registrado, el último precio general.
 */
export function suggestedPrice(
  product: CatalogProduct,
  establishment?: string | null,
): number | null {
  if (establishment) {
    const byEstablishment =
      product.pricesByEstablishment[establishmentKey(establishment)];
    if (byEstablishment) return byEstablishment.price;
  }
  return product.lastPrice;
}

export interface CatalogSuggestion {
  product: CatalogProduct;
  price: number | null; // precio sugerido para el establecimiento actual
}

/** Coincidencias del autocompletado, primero las que empiezan con el texto. */
export function searchCatalog(
  catalog: CatalogProduct[],
  query: string,
  establishment?: string | null,
  limit = 5,
): CatalogSuggestion[] {
  const q = searchKey(query);
  if (!q) return [];
  return catalog
    .map((product) => ({ product, key: searchKey(product.name) }))
    .filter(({ key }) => key.includes(q))
    .sort((a, b) => {
      const aStarts = a.key.startsWith(q) ? 0 : 1;
      const bStarts = b.key.startsWith(q) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return a.product.name.localeCompare(b.product.name, 'es-MX');
    })
    .slice(0, limit)
    .map(({ product }) => ({
      product,
      price: suggestedPrice(product, establishment),
    }));
}

/**
 * Registra un producto en el catálogo o actualiza su precio sugerido.
 * Si ya existe (sin distinguir mayúsculas ni espacios) no se duplica y se
 * conserva el nombre ya registrado.
 */
export function upsertCatalogProduct(
  catalog: CatalogProduct[],
  input: {
    name: string;
    price: number;
    establishment?: string | null;
    now?: string;
  },
): CatalogProduct[] {
  const name = normalizeDisplayName(input.name);
  if (!name) return catalog;
  const now = input.now ?? new Date().toISOString();
  const existing = findCatalogProduct(catalog, name);

  const withPrice = (product: CatalogProduct): CatalogProduct => {
    const pricesByEstablishment = { ...product.pricesByEstablishment };
    if (input.establishment) {
      pricesByEstablishment[establishmentKey(input.establishment)] = {
        price: input.price,
        updatedAt: now,
      };
    }
    return {
      ...product,
      lastPrice: input.price,
      lastPriceAt: now,
      pricesByEstablishment,
      updatedAt: now,
    };
  };

  if (!existing) {
    const created = withPrice({
      id: newId(),
      name,
      lastPrice: null,
      lastPriceAt: null,
      pricesByEstablishment: {},
      createdAt: now,
      updatedAt: now,
    });
    return [...catalog, created];
  }
  return catalog.map((p) => (p.id === existing.id ? withPrice(p) : p));
}

/**
 * Siembra inicial del catálogo desde consumos ya registrados (migración de
 * datos guardados antes de que existiera el catálogo). Se procesan en orden
 * cronológico para que el precio sugerido sea el más reciente.
 */
export function seedCatalogFromConsumptions(
  consumptions: Consumption[],
  establishment?: string | null,
): CatalogProduct[] {
  const ordered = [...consumptions].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  let catalog: CatalogProduct[] = [];
  for (const c of ordered) {
    catalog = upsertCatalogProduct(catalog, {
      name: c.product,
      price: c.unitPrice,
      establishment,
      now: c.createdAt,
    });
  }
  return catalog;
}

function mergePrices(
  a: CatalogProduct['pricesByEstablishment'],
  b: CatalogProduct['pricesByEstablishment'],
): CatalogProduct['pricesByEstablishment'] {
  const merged = { ...a };
  for (const [key, value] of Object.entries(b)) {
    const current = merged[key];
    if (!current || value.updatedAt > current.updatedAt) merged[key] = value;
  }
  return merged;
}

function mostRecentPrice(
  a: CatalogProduct,
  b: CatalogProduct,
): { lastPrice: number | null; lastPriceAt: string | null } {
  if ((b.lastPriceAt ?? '') > (a.lastPriceAt ?? '')) {
    return { lastPrice: b.lastPrice, lastPriceAt: b.lastPriceAt };
  }
  return { lastPrice: a.lastPrice, lastPriceAt: a.lastPriceAt };
}

/**
 * Renombra un producto del catálogo y propaga el nuevo nombre a los
 * consumos existentes. Si el nuevo nombre ya existe en el catálogo, ambos
 * se fusionan en una sola entrada conservando el precio sugerido más
 * reciente (general y por establecimiento).
 */
export function renameCatalogProduct(
  catalog: CatalogProduct[],
  consumptions: Consumption[],
  productId: string,
  newName: string,
  now = new Date().toISOString(),
): { catalog: CatalogProduct[]; consumptions: Consumption[] } {
  const name = normalizeDisplayName(newName);
  const source = catalog.find((p) => p.id === productId);
  if (!source || !name) return { catalog, consumptions };

  const sourceKey = catalogKey(source.name);
  const targetKey = catalogKey(name);
  const target = catalog.find(
    (p) => p.id !== productId && catalogKey(p.name) === targetKey,
  );

  const renamedConsumptions = consumptions.map((c) =>
    catalogKey(c.product) === sourceKey || catalogKey(c.product) === targetKey
      ? { ...c, product: name }
      : c,
  );

  if (!target) {
    return {
      catalog: catalog.map((p) =>
        p.id === productId ? { ...p, name, updatedAt: now } : p,
      ),
      consumptions: renamedConsumptions,
    };
  }

  const merged: CatalogProduct = {
    ...target,
    name,
    ...mostRecentPrice(source, target),
    pricesByEstablishment: mergePrices(
      source.pricesByEstablishment,
      target.pricesByEstablishment,
    ),
    createdAt:
      source.createdAt < target.createdAt ? source.createdAt : target.createdAt,
    updatedAt: now,
  };
  return {
    catalog: catalog
      .filter((p) => p.id !== productId)
      .map((p) => (p.id === target.id ? merged : p)),
    consumptions: renamedConsumptions,
  };
}

/**
 * Al corregir el nombre del establecimiento abierto, sus precios sugeridos
 * se mueven a la nueva clave para no perder la sugerencia.
 */
export function renameEstablishmentPrices(
  catalog: CatalogProduct[],
  oldName: string,
  newName: string,
): CatalogProduct[] {
  const oldKey = establishmentKey(oldName);
  const newKey = establishmentKey(newName);
  if (!oldKey || !newKey || oldKey === newKey) return catalog;
  return catalog.map((product) => {
    const previous = product.pricesByEstablishment[oldKey];
    if (!previous) return product;
    const pricesByEstablishment = { ...product.pricesByEstablishment };
    delete pricesByEstablishment[oldKey];
    const current = pricesByEstablishment[newKey];
    if (!current || previous.updatedAt > current.updatedAt) {
      pricesByEstablishment[newKey] = previous;
    }
    return { ...product, pricesByEstablishment };
  });
}

/** Catálogo ordenado alfabéticamente para mostrarlo. */
export function sortedCatalog(catalog: CatalogProduct[]): CatalogProduct[] {
  return [...catalog].sort((a, b) => a.name.localeCompare(b.name, 'es-MX'));
}
