import type { Context } from 'telegraf';
import { getOrCreateUser } from '../auth.js';
import { isAdminOrOwner } from '../auth.js';
import { masterBotMainMenu } from '@booking/ui';

export async function handleStart(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { role } = await getOrCreateUser(from.id, from.first_name);
  const isAdmin = isAdminOrOwner(role);
  await ctx.reply(
    role === 'CLIENT' && !isAdmin
      ? 'У вас нет доступа к боту мастеров. Обратитесь к администратору.'
      : 'Добро пожаловать в панель мастера.',
    masterBotMainMenu(isAdmin)
  );
}
