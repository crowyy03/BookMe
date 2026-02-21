import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { getOrCreateUser } from '../auth.js';
import { isAdminOrOwner } from '../auth.js';
import { Markup } from 'telegraf';

export async function handleMyServices(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { role, masterId } = await getOrCreateUser(from.id, from.first_name);
  const prisma = getPrisma();
  const isAdmin = isAdminOrOwner(role);

  const where = isAdmin
    ? { isActive: true }
    : { masterId, isActive: true };
  const services = await prisma.service.findMany({
    where,
    orderBy: { title: 'asc' },
  });

  if (services.length === 0) {
    await ctx.reply('Нет услуг. Создайте услугу через админ-меню или обратитесь к владельцу.');
    return;
  }
  const lines = services.map(
    (s) => `${s.title} — ${s.durationMin} мин, ${s.price} ₽ [${s.id.slice(-6)}]`
  );
  await ctx.reply(`Ваши услуги:\n\n${lines.join('\n')}\n\nРедактирование — в админ-меню «Услуги».`);
}
