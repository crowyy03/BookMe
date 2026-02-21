/** Состояние визарда «мастер добавляет/редактирует услугу» */
export interface MasterServiceWizardState {
  step: 'title' | 'duration' | 'price' | null;
  editingServiceId: string | null;
  title: string | null;
  durationMin: number | null;
  price: number | null;
}

const store = new Map<string, MasterServiceWizardState>();

export function getMasterServiceState(telegramId: string | number): MasterServiceWizardState | undefined {
  return store.get(String(telegramId));
}

export function setMasterServiceState(
  telegramId: string | number,
  state: Partial<MasterServiceWizardState>
): void {
  const key = String(telegramId);
  const current = store.get(key) ?? {
    step: null,
    editingServiceId: null,
    title: null,
    durationMin: null,
    price: null,
  };
  store.set(key, { ...current, ...state });
}

export function clearMasterServiceState(telegramId: string | number): void {
  store.delete(String(telegramId));
}
