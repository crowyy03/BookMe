import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { getOrCreateUser } from '../auth.js';

const DAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

export async function handleMySchedule(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) {
    await ctx.reply('Нет профиля мастера.');
    return;
  }
  const prisma = getPrisma();
  const rules = await prisma.scheduleRule.findMany({
    where: { masterId },
    orderBy: { dayOfWeek: 'asc' },
  });
  if (rules.length === 0) {
    await ctx.reply(
      'Расписание не настроено. Обратитесь к администратору для настройки рабочих дней и времени.'
    );
    return;
  }
  const lines = rules.map(
    (r) =>
      `${DAYS[r.dayOfWeek] ?? r.dayOfWeek}: ${r.startTime}–${r.endTime}, шаг ${r.slotStepMin} мин${r.breakStart ? `, перерыв ${r.breakStart}–${r.breakEnd}` : ''}`
  );
  await ctx.reply(`Ваше расписание:\n\n${lines.join('\n')}\n\nИсключения и правки — в админ-меню.`);
}
