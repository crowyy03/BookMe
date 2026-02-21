import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { cancelByClient, rescheduleBooking, getSlotsForReschedule, BookingOverlapError } from '@booking/core';
import { formatDateTime, myBookingsButtons, dateButtons, slotButtons } from '@booking/ui';
import { getOrCreateUser } from '../auth.js';
import { setWizardState, clearWizardState } from '../wizard-state.js';

const PREFIX = 'mb';

function getCb(data: string): string[] {
  return data.startsWith(PREFIX + ':') ? data.slice(PREFIX.length + 1).split(':') : [];
}

export async function handleMyBookings(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { userId } = await getOrCreateUser(from.id, from.first_name);
  const prisma = getPrisma();
  const now = new Date();
  const bookings = await prisma.booking.findMany({
    where: {
      clientUserId: userId,
      startAt: { gte: now },
      status: { in: ['CREATED', 'RESCHEDULED'] },
    },
    include: { service: true, master: true, bookingServices: { orderBy: { order: 'asc' }, include: { service: true } } },
    orderBy: { startAt: 'asc' },
    take: 10,
  });
  if (bookings.length === 0) {
    await ctx.reply('У вас нет предстоящих записей.');
    return;
  }
  const items = bookings.map((b) => {
    const titles = b.bookingServices?.length
      ? b.bookingServices.map((bs) => bs.service.title).join(', ')
      : b.service.title;
    return {
      id: b.id,
      startAt: b.startAt,
      label: `${formatDateTime(b.startAt)} — ${titles}, ${b.master.publicName}`,
    };
  });
  await ctx.reply('Ваши записи:', myBookingsButtons(items, PREFIX));
}

export async function handleMyBookingsCallback(ctx: Context): Promise<boolean> {
  const cb = ctx.callbackQuery;
  if (!cb || !('data' in cb) || typeof cb.data !== 'string') return false;
  const parts = getCb(cb.data);
  if (parts.length < 2) return false;
  const [action, idOrMore, ...rest] = parts;
  const from = ctx.from;
  if (!from) return false;

  const prisma = getPrisma();
  const { userId } = await getOrCreateUser(from.id, from.first_name);

  if (action === 'cancel' && idOrMore) {
    const bookingId = idOrMore;
    const booking = await prisma.booking.findFirst({
      where: { id: bookingId, clientUserId: userId, status: { in: ['CREATED', 'RESCHEDULED'] } },
    });
    if (!booking) {
      await ctx.answerCbQuery('Запись не найдена');
      return true;
    }
    await cancelByClient(prisma, bookingId);
    const masterUser = await prisma.master.findUnique({
      where: { id: booking.masterId },
      include: { user: true },
    });
    if (masterUser?.user) {
      const { addNotifyJob } = await import('../queues.js');
      await addNotifyJob(Number(masterUser.user.telegramId), `Клиент отменил запись на ${formatDateTime(booking.startAt)}.`);
    }
    await ctx.answerCbQuery();
    await ctx.reply('Запись отменена.');
    return true;
  }

  if (action === 'reschedule' && idOrMore) {
    const bookingId = idOrMore;
    const booking = await prisma.booking.findFirst({
      where: { id: bookingId, clientUserId: userId, status: { in: ['CREATED', 'RESCHEDULED'] } },
      include: { service: true, bookingServices: { orderBy: { order: 'asc' }, include: { service: true } } },
    });
    if (!booking) {
      await ctx.answerCbQuery('Запись не найдена');
      return true;
    }
    const serviceIds = booking.bookingServices?.length
      ? booking.bookingServices.map((bs) => bs.serviceId)
      : [booking.serviceId];
    setWizardState(from.id, {
      step: 'date',
      masterId: booking.masterId,
      serviceIds,
      date: null,
      startAt: null,
      endAt: null,
      branchId: null,
    });
    const dates: { date: Date; label: string }[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = 0; i < 14; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      const pad = (n: number) => String(n).padStart(2, '0');
      dates.push({ date: d, label: i === 0 ? 'Сегодня' : i === 1 ? 'Завтра' : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}` });
    }
    setWizardState(from.id, { step: 'date', masterId: booking.masterId, serviceIds });
    await ctx.answerCbQuery();
    await ctx.reply('Выберите новую дату:', dateButtons(dates, `${PREFIX}:resdate:${bookingId}`));
    return true;
  }

  if (action === 'resdate' && idOrMore) {
    const bookingId = idOrMore;
    const dateStr = rest[0];
    if (!dateStr) return true;
    const booking = await prisma.booking.findFirst({
      where: { id: bookingId, clientUserId: userId },
      include: { service: true, bookingServices: { orderBy: { order: 'asc' }, include: { service: true } } },
    });
    if (!booking) {
      await ctx.answerCbQuery('Запись не найдена');
      return true;
    }
    if (dateStr === 'back') {
      clearWizardState(from.id);
      await ctx.answerCbQuery();
      await ctx.reply('Перенос отменён.');
      return true;
    }
    const totalMin = booking.bookingServices?.length
      ? booking.bookingServices.reduce((s, bs) => s + bs.service.durationMin, 0)
      : booking.service.durationMin;
    const date = new Date(dateStr);
    const slots = await getSlotsForReschedule(prisma, booking.masterId, totalMin, date, bookingId);
    const serviceIds = booking.bookingServices?.length
      ? booking.bookingServices.map((bs) => bs.serviceId)
      : [booking.serviceId];
    setWizardState(from.id, { step: 'time', date: dateStr, masterId: booking.masterId, serviceIds });
    await ctx.answerCbQuery();
    if (slots.length === 0) {
      await ctx.reply('На эту дату нет свободных слотов.');
      return true;
    }
    await ctx.reply(
      'Выберите время:',
      slotButtons(slots, `${PREFIX}:restime:${bookingId}`, (d) => d.getTime().toString())
    );
    return true;
  }

  if (action === 'restime' && idOrMore) {
    const bookingId = idOrMore;
    const startMs = rest[0];
    if (!startMs) return true;
    const booking = await prisma.booking.findFirst({
      where: { id: bookingId, clientUserId: userId },
      include: { service: true, bookingServices: { orderBy: { order: 'asc' }, include: { service: true } } },
    });
    if (!booking) {
      await ctx.answerCbQuery('Запись не найдена');
      return true;
    }
    const totalMin = booking.bookingServices?.length
      ? booking.bookingServices.reduce((s, bs) => s + bs.service.durationMin, 0)
      : booking.service.durationMin;
    const startAt = new Date(parseInt(startMs, 10));
    const endAt = new Date(startAt.getTime() + totalMin * 60 * 1000);
    try {
      await rescheduleBooking(prisma, bookingId, startAt, endAt);
      const masterUser = await prisma.master.findUnique({
        where: { id: booking.masterId },
        include: { user: true },
      });
      if (masterUser?.user) {
        const { addNotifyJob } = await import('../queues.js');
        await addNotifyJob(Number(masterUser.user.telegramId), `Клиент перенёс запись на ${formatDateTime(startAt)}.`);
      }
      clearWizardState(from.id);
      await ctx.answerCbQuery();
      await ctx.reply(`Запись перенесена на ${formatDateTime(startAt)}.`);
    } catch (e) {
      await ctx.answerCbQuery();
      if (e instanceof BookingOverlapError) {
        await ctx.reply('Это время занято. Выберите другое.');
      } else {
        await ctx.reply('Не удалось перенести запись.');
      }
    }
    return true;
  }

  return false;
}
