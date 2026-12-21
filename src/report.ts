import { formatDateTime, formatMoney, formatPercent } from './format';
import { AppState, Consumption, Person } from './types';

/** Opciones rápidas de propina que ofrece el popup del reporte. */
export const TIP_PERCENT_OPTIONS = [5, 10, 15] as const;

/** Porcentaje preseleccionado la primera vez que se pide el reporte. */
export const DEFAULT_TIP_PERCENT = 10;

export interface PersonSummary {
  person: Person;
  items: Consumption[];
  total: number;
  proportion: number; // % sobre el total general
  tip: number; // propina proporcional según el porcentaje elegido
  totalWithTip: number;
}

export interface Summary {
  people: PersonSummary[]; // ordenadas de mayor a menor consumo
  grandTotal: number;
  /** Porcentaje de propina elegido; 0 = sin propina. */
  tipPercent: number;
  suggestedTip: number; // tipPercent% del total general
  totalWithTip: number;
  peopleCount: number;
  equalShare: number; // total / personas
  equalShareWithTip: number; // total con propina / personas
}

export function consumptionSubtotal(c: Consumption): number {
  return c.unitPrice * c.quantity;
}

export function personTotal(state: AppState, personId: string): number {
  return state.consumptions
    .filter((c) => c.personId === personId)
    .reduce((sum, c) => sum + consumptionSubtotal(c), 0);
}

/** «10%», «12.5%» — sin decimales innecesarios. */
export function formatTipPercent(tipPercent: number): string {
  const rounded = Math.round(tipPercent * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(2).replace(/0$/, '')}%`;
}

/**
 * Lógica pura de cálculo del resumen/corte. No modifica el estado.
 * `tipPercent` es el porcentaje elegido en el popup (0 = sin propina).
 */
export function buildSummary(state: AppState, tipPercent = 0): Summary {
  const tipRate = Math.max(0, tipPercent) / 100;
  const grandTotal = state.consumptions.reduce(
    (sum, c) => sum + consumptionSubtotal(c),
    0,
  );
  const people: PersonSummary[] = state.people
    .map((person) => {
      const items = state.consumptions
        .filter((c) => c.personId === person.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const total = items.reduce((sum, c) => sum + consumptionSubtotal(c), 0);
      const tip = total * tipRate;
      return {
        person,
        items,
        total,
        proportion: grandTotal > 0 ? (total / grandTotal) * 100 : 0,
        tip,
        totalWithTip: total + tip,
      };
    })
    .sort((a, b) => b.total - a.total);

  const suggestedTip = grandTotal * tipRate;
  const totalWithTip = grandTotal + suggestedTip;
  const peopleCount = state.people.length;
  return {
    people,
    grandTotal,
    tipPercent: Math.max(0, tipPercent),
    suggestedTip,
    totalWithTip,
    peopleCount,
    equalShare: peopleCount > 0 ? grandTotal / peopleCount : 0,
    equalShareWithTip: peopleCount > 0 ? totalWithTip / peopleCount : 0,
  };
}

/** Segmento de corte: propina (si se eligió) y división en partes iguales. */
export function cutLines(summary: Summary): string[] {
  const lines = [`Total: ${formatMoney(summary.grandTotal)}`];
  if (summary.tipPercent > 0) {
    lines.push(
      `Propina sugerida (${formatTipPercent(summary.tipPercent)}): ${formatMoney(summary.suggestedTip)}`,
    );
    lines.push(`Total con propina: ${formatMoney(summary.totalWithTip)}`);
  } else {
    lines.push('Propina: Sin propina');
  }
  if (summary.peopleCount > 0) {
    lines.push(
      summary.tipPercent > 0
        ? `Dividido entre ${summary.peopleCount} persona(s) en partes iguales: ${formatMoney(summary.equalShare)} por persona (${formatMoney(summary.equalShareWithTip)} con propina)`
        : `Dividido entre ${summary.peopleCount} persona(s) en partes iguales: ${formatMoney(summary.equalShare)} por persona`,
    );
  } else {
    lines.push('Sin personas registradas para dividir.');
  }
  return lines;
}

/** Reporte completo en texto plano (para copiar o enviar por correo). */
export function buildReportText(state: AppState, tipPercent = 0): string {
  const summary = buildSummary(state, tipPercent);
  const lines: string[] = ['Reporte de consumos'];
  if (state.account) {
    lines.push(`Establecimiento: ${state.account.establishment}`);
    lines.push(`Cuenta creada el ${formatDateTime(state.account.createdAt)}`);
  }
  lines.push('');

  if (summary.people.length === 0) {
    lines.push('Sin personas registradas.');
  }
  for (const p of summary.people) {
    lines.push(
      `${p.person.name}: ${formatMoney(p.total)} (${formatPercent(p.proportion)} del total)`,
    );
    for (const item of p.items) {
      lines.push(
        `  - ${item.product} x${item.quantity} a ${formatMoney(item.unitPrice)} = ${formatMoney(consumptionSubtotal(item))}`,
      );
    }
    if (summary.tipPercent > 0) {
      lines.push(
        `  Propina proporcional (${formatTipPercent(summary.tipPercent)}): ${formatMoney(p.tip)}`,
      );
      lines.push(`  Total con propina: ${formatMoney(p.totalWithTip)}`);
    }
    lines.push('');
  }

  lines.push('Corte');
  lines.push(...cutLines(summary));
  return lines.join('\n');
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Valida una lista de correos separados por coma. Vacío = válido (opcional). */
export function parseEmails(text: string): { emails: string[]; valid: boolean } {
  const emails = text
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
  return { emails, valid: emails.every((e) => EMAIL_RE.test(e)) };
}
