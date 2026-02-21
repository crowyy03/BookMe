import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { formatDateTime, markVisitButtons } from '@booking/ui';
import { getOrCreateUser } from '../auth.js';
import { isAdminOrOwner } from '../auth.js';

const PREFIX = 'mv';

export async function handleMyBookings(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { userId, role, masterId } = await getOrCreateUser(from.id, from.first_name);
  const prisma = getPrisma();
  const isAdmin = isAdminOrOwner(role);

  const whereMaster = isAdmin ? {} : { masterId: masterId! };
  const now = new Date();
  const endOfTomorrow = new Date(now);
  endOfTomorrow.setDate(endOfTomorrow.getDate() + 2);
  endOfTomorrow.setHours(0, 0, 0, 0);

  const bookings = await prisma.booking.findMany({
    where: {
      ...whereMaster,
      startAt: { gte: now, lt: endOfTomorrow },
      status: { in: ['CREATED', 'RESCHEDULED'] },
    },
    include: { service: true, master: true },
    orderBy: { startAt: 'asc' },
  });

  if (bookings.length === 0) {
    await ctx.reply('Нет записей на сегодня/завтра.');
    return;
  }
  const lines = bookings.map(
    (b) =>
      `${formatDateTime(b.startAt)} — ${b.service.title}, мастер: ${b.master.publicName} [${b.id.slice(-6)}]`
  );
  await ctx.reply(`Записи на ближайшие дни:\n\n${lines.join('\n')}`);
}

export function isMarkVisitCallback(data: string): boolean {
  return data.startsWith(PREFIX + ':');
}

export async function handleMarkVisitCallback(ctx: Context): Promise<boolean> {
  const cb = ctx.callbackQuery;
  if (!cb || !('data' in cb) || typeof cb.data !== 'string' || !isMarkVisitCallback(cb.data))
    return false;
  const parts = cb.data.slice((PREFIX + ':').length).split(':');
  const [action, bookingId] = parts;
  if (!bookingId || !action) return false;
  const from = ctx.from;
  if (!from) return false;

  const prisma = getPrisma();
  const { role, masterId } = await getOrCreateUser(from.id, from.first_name);
  const isAdmin = isAdminOrOwner(role);
  const booking = await prisma.booking.findFirst({
    where: {
      id: bookingId,
      ...(isAdmin ? {} : { masterId: masterId! }),
      status: { in: ['CREATED', 'RESCHEDULED'] },
    },
    include: { service: true },
  });
  if (!booking) {
    await ctx.answerCbQuery('Запись не найдена');
    return true;
  }

  if (action === 'done') {
    const { markDone, scheduleRetentionChain } = await import('@booking/core');
    await markDone(prisma, bookingId);
    await scheduleRetentionChain(prisma, bookingId, new Date());
    const { addRetentionJobsForBooking } = await import('../queues.js');
    await addRetentionJobsForBooking(bookingId);
    await ctx.answerCbQuery();
    await ctx.reply('Отмечено: клиент пришёл (DONE). Ретеншн запущен.');
    return true;
  }
  if (action === 'noshow') {
    const { markNoShow } = await import('@booking/core');
    await markNoShow(prisma, bookingId);
    await ctx.answerCbQuery();
    await ctx.reply('Отмечено: не пришёл (NO_SHOW).');
    return true;
  }
  return false;
}
