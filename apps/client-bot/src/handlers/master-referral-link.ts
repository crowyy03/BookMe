import type { Context } from 'telegraf';
import { getOrCreateUser } from '../auth.js';
import { getOrCreateReferralLink } from '@booking/core';
import { getPrisma } from '@booking/db';
import { config } from '../config.js';

export async function handleMyReferralLink(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) {
    await ctx.reply('У вас нет профиля мастера. Напишите слово «' + config.masterRegisterWord + '» для регистрации.');
    return;
  }
  const prisma = getPrisma();
  const master = await prisma.master.findUnique({ where: { id: masterId } });
  if (!master?.isActive) {
    await ctx.reply('Профиль мастера неактивен.');
    return;
  }
  const { code } = await getOrCreateReferralLink(prisma, masterId);
  const username = config.botUsername || 'YourBot';
  const link = `https://t.me/${username.replace('@', '')}?start=ref_${code}`;
  await ctx.reply(`Ваша ссылка для записи клиентов:\n\n${link}\n\nОтправьте её клиенту — запись будет к вам.`);
}
