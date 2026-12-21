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

export interface AppState {
  account: Account | null;
  people: Person[];
  consumptions: Consumption[];
  lastEmail: string;
}

export const emptyState: AppState = {
  account: null,
  people: [],
  consumptions: [],
  lastEmail: '',
};

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
