/** Состояние визарда «владелец выставляет плату мастеру» */
export interface OwnerFeeState {
  step: 'master' | 'amount' | 'date' | null;
  masterId: string | null;
  amount: number | null;
  subscriptionEndsAt: string | null; // YYYY-MM-DD
}

const store = new Map<string, OwnerFeeState>();

export function getOwnerFeeState(telegramId: string | number): OwnerFeeState | undefined {
  return store.get(String(telegramId));
}

export function setOwnerFeeState(telegramId: string | number, state: Partial<OwnerFeeState>): void {
  const key = String(telegramId);
  const current = store.get(key) ?? {
    step: null,
    masterId: null,
    amount: null,
    subscriptionEndsAt: null,
  };
  store.set(key, { ...current, ...state });
}

export function clearOwnerFeeState(telegramId: string | number): void {
  store.delete(String(telegramId));
}

export function parseSubscriptionDate(text: string): Date | null {
  const s = text.trim();
  if (s === '—' || s === '-' || s.toLowerCase() === 'нет') return null;
  const m = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?$/.exec(s);
  if (!m) return null;
  const day = parseInt(m[1], 10);
  const month = parseInt(m[2], 10) - 1;
  const year = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
  const y = year < 100 ? 2000 + year : year;
  const date = new Date(y, month, day);
  if (date.getDate() !== day || date.getMonth() !== month) return null;
  return date;
}

/** Конец текущего месяца */
export function getEndOfCurrentMonth(): Date {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return d;
}
