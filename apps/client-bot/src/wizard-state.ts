export type WizardStep =
  | 'branch'
  | 'master'
  | 'service'
  | 'date'
  | 'time'
  | 'confirm'
  | null;

export interface BookingWizardState {
  step: WizardStep;
  branchId: string | null;
  masterId: string | null;
  /** Одна или несколько услуг; слот и длительность — по сумме */
  serviceIds: string[];
  date: string | null;
  startAt: Date | null;
  endAt: Date | null;
}

const store = new Map<string, BookingWizardState>();

export function getWizardState(telegramId: string | number): BookingWizardState | undefined {
  return store.get(String(telegramId));
}

export function setWizardState(telegramId: string | number, state: Partial<BookingWizardState>): void {
  const key = String(telegramId);
  const current = store.get(key) ?? {
    step: null,
    branchId: null,
    masterId: null,
    serviceIds: [],
    date: null,
    startAt: null,
    endAt: null,
  };
  store.set(key, { ...current, ...state });
}

export function clearWizardState(telegramId: string | number): void {
  store.delete(String(telegramId));
}
