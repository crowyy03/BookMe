import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { confirmVisit, declineVisit } from '@booking/core';
import { getOrCreateUser } from '../auth.js';

const PREFIX = 'rem';

export function isReminderCallback(data: string): boolean {
  return data.startsWith(PREFIX + ':');
}

export async function handleReminderCallback(ctx: Context): Promise<boolean> {
  const cb = ctx.callbackQuery;
  if (!cb || !('data' in cb) || typeof cb.data !== 'string' || !isReminderCallback(cb.data)) return false;
  const parts = cb.data.slice((PREFIX + ':').length).split(':');
  const [action, bookingId] = parts;
  if (!bookingId || !action) return false;
  const from = ctx.from;
  if (!from) return false;

  const prisma = getPrisma();
  const { userId } = await getOrCreateUser(from.id, from.first_name);
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, clientUserId: userId },
    include: { master: { include: { user: true } } },
  });
  if (!booking) {
    await ctx.answerCbQuery('Запись не найдена');
    return true;
  }

  if (action === 'yes') {
    await confirmVisit(prisma, bookingId);
    if (booking.master?.user) {
      const { addNotifyJob } = await import('../queues.js');
      await addNotifyJob(Number(booking.master.user.telegramId), 'Клиент подтвердил визит.');
    }
    await ctx.answerCbQuery();
    await ctx.reply('Спасибо, ждём вас!');
    return true;
  }
  if (action === 'no') {
    await declineVisit(prisma, bookingId);
    if (booking.master?.user) {
      const { addNotifyJob } = await import('../queues.js');
      await addNotifyJob(Number(booking.master.user.telegramId), 'Клиент отменил визит (не приду).');
    }
    await ctx.answerCbQuery();
    await ctx.reply('Запись отменена. Вы можете записаться снова в любое время.');
    return true;
  }
  return false;
}
