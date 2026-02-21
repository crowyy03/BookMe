import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { getOrCreateUser } from '../auth.js';
import { revenuePeriodButtons } from '@booking/ui';

const PREFIX = 'rev';

export async function handleRevenue(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) {
    await ctx.reply('Нет профиля мастера.');
    return;
  }
  await ctx.reply('Выберите период:', revenuePeriodButtons(PREFIX));
}

export function isRevenueCallback(data: string): boolean {
  return data.startsWith(PREFIX + ':');
}

export async function handleRevenueCallback(ctx: Context): Promise<boolean> {
  const cb = ctx.callbackQuery;
  if (!cb || !('data' in cb) || typeof cb.data !== 'string' || !isRevenueCallback(cb.data))
    return false;
  const from = ctx.from;
  if (!from) return false;

  const period = cb.data.slice((PREFIX + ':').length);
  if (!['day', 'week', 'month', 'all'].includes(period)) return false;

  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) {
    await ctx.answerCbQuery('Нет профиля мастера');
    return true;
  }

  const prisma = getPrisma();
  const now = new Date();
  let start: Date;
  let label: string;
  switch (period) {
    case 'day':
      start = new Date(now);
      start.setHours(0, 0, 0, 0);
      label = 'за день';
      break;
    case 'week':
      start = new Date(now);
      const day = start.getDay();
      const diff = day === 0 ? 6 : day - 1;
      start.setDate(start.getDate() - diff);
      start.setHours(0, 0, 0, 0);
      label = 'за эту неделю';
      break;
    case 'month':
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      label = 'за месяц';
      break;
    default:
      start = new Date(0);
      label = 'за всё время';
  }

  const bookings = await prisma.booking.findMany({
    where: {
      masterId,
      status: 'DONE',
      startAt: { gte: start },
    },
    include: {
      bookingServices: { include: { service: true } },
      service: true,
    },
  });

  let total = 0;
  let count = 0;
  for (const b of bookings) {
    count += 1;
    if (b.bookingServices?.length) {
      total += b.bookingServices.reduce((s, bs) => s + bs.service.price, 0);
    } else {
      total += b.service.price;
    }
  }

  await ctx.answerCbQuery();
  await ctx.reply(`Выручка ${label}: ${total} ₽ (визитов: ${count}).`);
  return true;
}
