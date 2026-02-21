/** Состояние визарда «мастер настраивает день расписания» */
export interface MasterScheduleWizardState {
  step: 'start' | 'end' | 'step' | 'break_start' | 'break_end' | null;
  dayOfWeek: number | null;
  startTime: string | null;
  endTime: string | null;
  slotStepMin: number | null;
  breakStart: string | null;
  breakEnd: string | null;
  /** true = применить одно и то же время ко всем дням Пн–Сб */
  allDays: boolean;
}

/** Состояние визарда «исключение на дату» (выходной или другое время) */
export interface ScheduleExceptionState {
  step: 'date' | 'type' | 'custom_start_end' | null;
  date: string | null;
  isDayOff: boolean | null;
  customStart: string | null;
  customEnd: string | null;
}

const store = new Map<string, MasterScheduleWizardState>();

export function getMasterScheduleState(telegramId: string | number): MasterScheduleWizardState | undefined {
  return store.get(String(telegramId));
}

export function setMasterScheduleState(
  telegramId: string | number,
  state: Partial<MasterScheduleWizardState>
): void {
  const key = String(telegramId);
  const current = store.get(key) ?? {
    step: null,
    dayOfWeek: null,
    startTime: null,
    endTime: null,
    slotStepMin: null,
    breakStart: null,
    breakEnd: null,
    allDays: false,
  };
  store.set(key, { ...current, ...state });
}

const exceptionStore = new Map<string, ScheduleExceptionState>();

export function getScheduleExceptionState(telegramId: string | number): ScheduleExceptionState | undefined {
  return exceptionStore.get(String(telegramId));
}

export function setScheduleExceptionState(telegramId: string | number, state: Partial<ScheduleExceptionState>): void {
  const key = String(telegramId);
  const current = exceptionStore.get(key) ?? {
    step: null,
    date: null,
    isDayOff: null,
    customStart: null,
    customEnd: null,
  };
  exceptionStore.set(key, { ...current, ...state });
}

export function clearScheduleExceptionState(telegramId: string | number): void {
  exceptionStore.delete(String(telegramId));
}

export function parseDate(d: string): Date | null {
  const s = d.trim();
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

export function clearMasterScheduleState(telegramId: string | number): void {
  store.delete(String(telegramId));
}

/** Принимает время в формате ЧЧ:ММ или ЧЧ.ММ. Возвращает нормализованное "ЧЧ:ММ" (с ведущим нулём) или null. */
export function normalizeTime(t: string): string | null {
  const s = t.trim().replace('.', ':');
  const m = /^([0-2]?[0-9]):([0-5][0-9])$/.exec(s);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  const hh = String(h).padStart(2, '0');
  const mm = String(min).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function isValidTime(t: string): boolean {
  return normalizeTime(t) !== null;
}
