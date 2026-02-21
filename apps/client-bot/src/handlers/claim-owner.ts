import type { Context } from 'telegraf';
import { getOrCreateUser } from '../auth.js';
import { claimOwner } from '../auth.js';

export async function handleClaimOwner(ctx: Context): Promise<void> {
  const text = ctx.message && 'text' in ctx.message ? ctx.message.text : '';
  const match = /^\/claim_owner\s+(.+)$/.exec(text?.trim() ?? '');
  if (!match) {
    await ctx.reply('Использование: /claim_owner <секрет>');
    return;
  }
  const from = ctx.from;
  if (!from) return;
  await getOrCreateUser(from.id, from.first_name);
  const ok = await claimOwner(from.id, match[1]!.trim());
  if (ok) await ctx.reply('Роль OWNER назначена.');
  else await ctx.reply('Неверный секрет или команда отключена.');
}
