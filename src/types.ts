export interface Account {
  establishment: string;
  createdAt: string; // ISO
}

export interface Person {
  id: string;
  name: string;
  createdAt: string; // ISO
}

export interface Consumption {
  id: string;
  personId: string;
  product: string;
  unitPrice: number; // MXN
  quantity: number; // mínimo 1
  createdAt: string; // ISO
}

export interface CatalogPrice {
  price: number; // MXN
  updatedAt: string; // ISO
}

/**
 * Producto del catálogo/historial: se registra una sola vez conforme se
 * agrega a las cuentas y guarda el último precio como sugerencia editable,
 * en general y por establecimiento.
 */
export interface CatalogProduct {
  id: string;
  name: string;
  lastPrice: number | null;
  lastPriceAt: string | null; // ISO
  /** Último precio por establecimiento, con clave normalizada. */
  pricesByEstablishment: Record<string, CatalogPrice>;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface AppState {
  account: Account | null;
  people: Person[];
  consumptions: Consumption[];
  /** Catálogo persistente: sobrevive al reseteo y al cierre de cuenta. */
  catalog: CatalogProduct[];
  lastEmail: string;
}

export const emptyState: AppState = {
  account: null,
  people: [],
  consumptions: [],
  catalog: [],
  lastEmail: '',
};

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
