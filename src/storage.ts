import AsyncStorage from '@react-native-async-storage/async-storage';
import { seedCatalogFromConsumptions } from './catalog';
import { AppState, CatalogProduct, emptyState } from './types';

const KEY = 'seguimiento-de-consumo:v1';

function sanitizeCatalog(value: unknown): CatalogProduct[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter(
    (p): p is CatalogProduct =>
      !!p &&
      typeof p === 'object' &&
      typeof (p as CatalogProduct).id === 'string' &&
      typeof (p as CatalogProduct).name === 'string',
  ).map((p) => ({
    ...p,
    lastPrice: typeof p.lastPrice === 'number' ? p.lastPrice : null,
    lastPriceAt: typeof p.lastPriceAt === 'string' ? p.lastPriceAt : null,
    pricesByEstablishment:
      p.pricesByEstablishment && typeof p.pricesByEstablishment === 'object'
        ? p.pricesByEstablishment
        : {},
    createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date(0).toISOString(),
    updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date(0).toISOString(),
  }));
}

export async function loadState(): Promise<AppState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return emptyState;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const account = parsed.account ?? null;
    const consumptions = Array.isArray(parsed.consumptions)
      ? parsed.consumptions
      : [];
    // Migración: datos guardados antes del catálogo no traen la clave; se
    // siembra desde los consumos existentes. Si la clave existe (aunque
    // esté vacía) se respeta tal cual.
    const catalog =
      sanitizeCatalog(parsed.catalog) ??
      seedCatalogFromConsumptions(consumptions, account?.establishment);
    return {
      account,
      people: Array.isArray(parsed.people) ? parsed.people : [],
      consumptions,
      catalog,
      lastEmail: typeof parsed.lastEmail === 'string' ? parsed.lastEmail : '',
    };
  } catch {
    return emptyState;
  }
}

export async function saveState(state: AppState): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Si el guardado falla, la app sigue funcionando en memoria.
  }
}
