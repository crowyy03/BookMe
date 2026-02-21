import { Markup } from 'telegraf';

const BACK = '◀️ Назад';
const CANCEL = '❌ Отмена';

export function backButton(callbackData: string) {
  return Markup.button.callback(BACK, callbackData);
}

export function mainClientMenu() {
  return Markup.keyboard([
    ['📅 Записаться'],
    ['🗓 Мои записи'],
  ])
    .resize()
    .persistent();
}

export function cancelRow(callbackData: string) {
  return Markup.inlineKeyboard([Markup.button.callback(CANCEL, callbackData)]);
}

export function branchButtons(
  branches: { id: string; title: string }[],
  prefix: string
): ReturnType<typeof Markup.inlineKeyboard> {
  const rows = branches.map((b) => [Markup.button.callback(b.title, `${prefix}:${b.id}`)]);
  rows.push([backButton(`${prefix}:back`)]);
  return Markup.inlineKeyboard(rows);
}

export function masterButtons(
  masters: { id: string; publicName: string }[],
  prefix: string
): ReturnType<typeof Markup.inlineKeyboard> {
  const rows = masters.map((m) => [Markup.button.callback(m.publicName, `${prefix}:${m.id}`)]);
  rows.push([backButton(`${prefix}:back`)]);
  return Markup.inlineKeyboard(rows);
}

export function serviceButtons(
  services: { id: string; title: string; durationMin: number; price: number }[],
  prefix: string,
  formatDuration: (min: number) => string,
  formatPrice: (price: number) => string
): ReturnType<typeof Markup.inlineKeyboard> {
  const rows = services.map((s) => [
    Markup.button.callback(
      `${s.title} — ${formatDuration(s.durationMin)}, ${formatPrice(s.price)}`,
      `${prefix}:${s.id}`
    ),
  ]);
  rows.push([backButton(`${prefix}:back`)]);
  return Markup.inlineKeyboard(rows);
}

/** Мультивыбор услуг: галочка у выбранных, кнопка «Готово» */
export function serviceMultiSelectButtons(
  services: { id: string; title: string; durationMin: number; price: number }[],
  selectedIds: string[],
  prefix: string,
  formatDuration: (min: number) => string,
  formatPrice: (price: number) => string
): ReturnType<typeof Markup.inlineKeyboard> {
  const totalMin = services
    .filter((s) => selectedIds.includes(s.id))
    .reduce((sum, s) => sum + s.durationMin, 0);
  const rows = services.map((s) => [
    Markup.button.callback(
      (selectedIds.includes(s.id) ? '✓ ' : '') + `${s.title} — ${formatDuration(s.durationMin)}, ${formatPrice(s.price)}`,
      `${prefix}:${s.id}`
    ),
  ]);
  rows.push([
    Markup.button.callback(
      `Готово (${selectedIds.length} услуг, ${totalMin} мин)`,
      `${prefix}:done`
    ),
  ]);
  rows.push([backButton(`${prefix}:back`)]);
  return Markup.inlineKeyboard(rows);
}

export function dateButtons(dates: { date: Date; label: string }[], prefix: string) {
  const chunk = (arr: { date: Date; label: string }[], n: number) => {
    const out: { date: Date; label: string }[][] = [];
    for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
    return out;
  };
  const dateStr = (d: Date) => d.toISOString().slice(0, 10);
  const rows = chunk(dates, 3).map((group) =>
    group.map(({ date, label }) => Markup.button.callback(label, `${prefix}:${dateStr(date)}`))
  );
  rows.push([backButton(`${prefix}:back`)]);
  return Markup.inlineKeyboard(rows);
}

export function slotButtons(
  slots: { start: Date; label: string }[],
  prefix: string,
  formatSlotKey: (d: Date) => string
) {
  const chunk = <T>(arr: T[], n: number): T[][] => {
    const out: T[][] = [];
    for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
    return out;
  };
  const rows = chunk(slots, 3).map((group) =>
    group.map((s) => Markup.button.callback(s.label, `${prefix}:${formatSlotKey(s.start)}`))
  );
  rows.push([backButton(`${prefix}:back`)]);
  return Markup.inlineKeyboard(rows);
}

export function confirmBookingButtons(prefix: string) {
  return Markup.inlineKeyboard([
    [Markup.button.callback('✅ Подтвердить запись', `${prefix}:confirm`)],
    [backButton(`${prefix}:back`)],
  ]);
}

export function reminderConfirmButtons(bookingId: string, prefix: string) {
  return Markup.inlineKeyboard([
    [Markup.button.callback('✅ Подтверждаю', `${prefix}:yes:${bookingId}`)],
    [Markup.button.callback('❌ Не приду', `${prefix}:no:${bookingId}`)],
  ]);
}

export function myBookingsButtons(
  bookings: { id: string; startAt: Date; label: string }[],
  prefix: string
) {
  const rows: ReturnType<typeof Markup.button.callback>[][] = [];
  for (const b of bookings) {
    rows.push([Markup.button.callback(`📌 ${b.label}`, `${prefix}:info:${b.id}`)]);
    rows.push([
      Markup.button.callback('🔄 Перенести', `${prefix}:reschedule:${b.id}`),
      Markup.button.callback('❌ Отменить', `${prefix}:cancel:${b.id}`),
    ]);
  }
  return Markup.inlineKeyboard(rows);
}

/** Клавиатура только «Отмена» — в режиме редактирования/визарда, без лишних кнопок */
export function cancelOnlyKeyboard() {
  return Markup.keyboard([[CANCEL]]).resize().oneTime();
}

/** Кнопки выбора периода записей мастера */
export function masterBookingsPeriodButtons(prefix: string): ReturnType<typeof Markup.inlineKeyboard> {
  return Markup.inlineKeyboard([
    [Markup.button.callback('На сегодня', `${prefix}:today`)],
    [Markup.button.callback('На неделю', `${prefix}:week`)],
    [Markup.button.callback('Указать дату', `${prefix}:date`)],
  ]);
}

export function masterBotMainMenu(isAdminOrOwner: boolean, isOwner = false) {
  const base = [
    ['📋 Мои записи'],
    ['✅ Отметить визит'],
    ['🧾 Мои услуги'],
    ['⏰ Моё расписание'],
    ['🔗 Моя ссылка для записи'],
    ['💰 Выручка'],
  ];
  if (isAdminOrOwner) {
    base.push(
      ['🏢 Филиалы'],
      ['👤 Мастера'],
      ['🧾 Услуги'],
      ['⚙️ Настройки'],
      ['📤 Выгрузка CSV'],
      ['💾 Бэкапы']
    );
  }
  if (isOwner) {
    base.push(
      ['💳 Плата мастеров'],
      ['📊 Смета за месяц'],
      ['🗑 Удалить мастера']
    );
  }
  return Markup.keyboard(base).resize().persistent();
}

export function markVisitButtons(bookingId: string, prefix: string) {
  return Markup.inlineKeyboard([
    [Markup.button.callback('✅ Пришёл (DONE)', `${prefix}:done:${bookingId}`)],
    [Markup.button.callback('🚫 Не пришёл (NO_SHOW)', `${prefix}:noshow:${bookingId}`)],
  ]);
}

/** Кнопки для мастера: список услуг + добавить / изменить / скрыть */
export function masterServiceListButtons(
  services: { id: string; title: string; isActive: boolean }[],
  prefix: string
): ReturnType<typeof Markup.inlineKeyboard> {
  const rows: ReturnType<typeof Markup.button.callback>[][] = services.map((s) => [
    Markup.button.callback(
      (s.isActive ? '✅ ' : '🙈 ') + s.title.slice(0, 30),
      `${prefix}:edit:${s.id}`
    ),
    Markup.button.callback(s.isActive ? 'Скрыть' : 'Показать', `${prefix}:toggle:${s.id}`),
  ]);
  rows.push([Markup.button.callback('➕ Добавить услугу', `${prefix}:add`)]);
  return Markup.inlineKeyboard(rows);
}

/** Кнопки выбора периода выручки */
export function revenuePeriodButtons(prefix: string): ReturnType<typeof Markup.inlineKeyboard> {
  return Markup.inlineKeyboard([
    [Markup.button.callback('За день', `${prefix}:day`)],
    [Markup.button.callback('За неделю', `${prefix}:week`)],
    [Markup.button.callback('За месяц', `${prefix}:month`)],
    [Markup.button.callback('За всё время', `${prefix}:all`)],
  ]);
}

const DAYS_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

/** Кнопки расписания: все дни, по дням недели, исключение на дату */
export function scheduleDayButtons(prefix: string, showAllDays: boolean): ReturnType<typeof Markup.inlineKeyboard> {
  const rows: ReturnType<typeof Markup.button.callback>[][] = [];
  if (showAllDays) {
    rows.push([Markup.button.callback('📅 Все дни (Пн–Сб) одинаково', `${prefix}:all`)]);
  }
  rows.push(
    DAYS_SHORT.slice(1, 6).map((label, i) =>
      Markup.button.callback(label, `${prefix}:day:${i + 1}`)
    )
  );
  rows.push([
    Markup.button.callback(DAYS_SHORT[6], `${prefix}:day:6`),
    Markup.button.callback(DAYS_SHORT[0], `${prefix}:day:0`),
  ]);
  rows.push([Markup.button.callback('📌 Исключение на дату', `${prefix}:exception`)]);
  return Markup.inlineKeyboard(rows);
}
