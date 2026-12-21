import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, emptyState } from './types';

const KEY = 'seguimiento-de-consumo:v1';

export async function loadState(): Promise<AppState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return emptyState;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      account: parsed.account ?? null,
      people: Array.isArray(parsed.people) ? parsed.people : [],
      consumptions: Array.isArray(parsed.consumptions) ? parsed.consumptions : [],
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
