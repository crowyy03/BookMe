import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { formatDateTime, markVisitButtons } from '@booking/ui';
import { getOrCreateUser } from '../auth.js';
import { isAdminOrOwner } from '../auth.js';

export async function handleMarkVisit(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { role, masterId } = await getOrCreateUser(from.id, from.first_name);
  const prisma = getPrisma();
  const isAdmin = isAdminOrOwner(role);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const bookings = await prisma.booking.findMany({
    where: {
      ...(isAdmin ? {} : { masterId: masterId! }),
      startAt: { gte: today, lt: tomorrow },
      status: { in: ['CREATED', 'RESCHEDULED'] },
    },
    include: { service: true },
    orderBy: { startAt: 'asc' },
  });

  if (bookings.length === 0) {
    await ctx.reply('Нет записей на сегодня для отметки.');
    return;
  }
  for (const b of bookings) {
    await ctx.reply(
      `${formatDateTime(b.startAt)} — ${b.service.title}`,
      markVisitButtons(b.id, 'mv')
    );
  }
}
