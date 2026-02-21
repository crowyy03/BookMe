import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { formatDateTime, masterBookingsPeriodButtons } from '@booking/ui';
import { getOrCreateUser } from '../auth.js';
import { parseDate } from '../master-schedule-state.js';

const PREFIX = 'mbv';

const bookingsDateStore = new Map<string, 'waiting'>();
export function getMasterBookingsDateState(telegramId: string | number): 'waiting' | undefined {
  return bookingsDateStore.get(String(telegramId));
}
export function setMasterBookingsDateState(telegramId: string | number, value: 'waiting'): void {
  bookingsDateStore.set(String(telegramId), value);
}
export function clearMasterBookingsDateState(telegramId: string | number): void {
  bookingsDateStore.delete(String(telegramId));
}

export async function handleMyBookingsView(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) {
    await ctx.reply('Нет профиля мастера.');
    return;
  }
  await ctx.reply('Просмотр записей. Выберите период:', masterBookingsPeriodButtons(PREFIX));
}

export function isMasterBookingsViewCallback(data: string): boolean {
  return data.startsWith(PREFIX + ':');
}

async function sendBookingsList(
  ctx: Context,
  masterId: string,
  start: Date,
  end: Date,
  periodLabel: string
): Promise<void> {
  const prisma = getPrisma();
  const bookings = await prisma.booking.findMany({
    where: {
      masterId,
      startAt: { gte: start, lt: end },
      status: { in: ['CREATED', 'RESCHEDULED', 'DONE', 'NO_SHOW'] },
    },
    include: {
      clientUser: { select: { displayName: true } },
      service: true,
      bookingServices: { orderBy: { order: 'asc' }, include: { service: true } },
    },
    orderBy: { startAt: 'asc' },
  });

  if (bookings.length === 0) {
    await ctx.reply(`Записей ${periodLabel} нет.`);
    return;
  }

  const lines = bookings.map((b) => {
    const clientName = b.clientUser.displayName ?? `id:${b.clientUserId.slice(-6)}`;
    const services = [b.service.title, ...b.bookingServices.map((bs) => bs.service.title)].join(', ');
    return `${formatDateTime(b.startAt)} — ${clientName}\n  ${services} (${b.status})`;
  });
  await ctx.reply(`Записи ${periodLabel}:\n\n${lines.join('\n\n')}`);
}

export async function handleMasterBookingsViewCallback(ctx: Context): Promise<boolean> {
  const cb = ctx.callbackQuery;
  if (!cb || !('data' in cb) || typeof cb.data !== 'string' || !isMasterBookingsViewCallback(cb.data))
    return false;
  const from = ctx.from;
  if (!from) return false;

  await ctx.answerCbQuery();

  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) {
    await ctx.reply('Нет профиля мастера.');
    return true;
  }

  const period = cb.data.slice((PREFIX + ':').length);
  const now = new Date();

  if (period === 'today') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    await sendBookingsList(ctx, masterId, start, end, 'на сегодня');
    return true;
  }

  if (period === 'week') {
    const start = new Date(now);
    const day = start.getDay();
    const diff = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - diff);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    await sendBookingsList(ctx, masterId, start, end, 'на неделю');
    return true;
  }

  if (period === 'date') {
    setMasterBookingsDateState(from.id, 'waiting');
    await ctx.reply('Введите дату в формате ДД.ММ или ДД.ММ.ГГ:');
    return true;
  }

  return false;
}

/** Обработка ввода даты для просмотра записей (вызывать из text handler). */
export async function handleMasterBookingsDateInput(ctx: Context): Promise<boolean> {
  const from = ctx.from;
  const msg = ctx.message;
  if (!from || !msg || !('text' in msg) || typeof msg.text !== 'string') return false;
  if (getMasterBookingsDateState(from.id) !== 'waiting') return false;

  const text = msg.text.trim();
  const date = parseDate(text);
  clearMasterBookingsDateState(from.id);

  if (!date) {
    await ctx.reply('Неверный формат даты. Используйте ДД.ММ или ДД.ММ.ГГ.');
    return true;
  }

  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) {
    await ctx.reply('Нет профиля мастера.');
    return true;
  }

  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  await sendBookingsList(ctx, masterId, start, end, `на ${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()}`);
  return true;
}
