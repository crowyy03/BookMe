import type { Context } from 'telegraf';
import { getOrCreateUser, registerAsMaster, isAdminOrOwner, isOwner } from '../auth.js';
import { masterBotMainMenu } from '@booking/ui';
import { setAwaitingMasterName, isAwaitingMasterName, clearAwaitingMasterName } from '../master-registration.js';
import { config } from '../config.js';

const DEFAULT_WORD = 'назад';

/** Слово для регистрации мастера — сравнение без учёта регистра (принимаются «Назад», «назад», «НАЗАД» и т.д.) */
export function isMasterRegisterWord(text: string): boolean {
  const normalized = (text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) return false;
  const configured = (config.masterRegisterWord || DEFAULT_WORD).trim().toLowerCase();
  return normalized === configured || normalized === DEFAULT_WORD;
}

function getMessageText(ctx: Context): string {
  const msg = ctx.message ?? (ctx as unknown as { update?: { message?: { text?: string } } }).update?.message;
  if (msg && typeof msg === 'object' && 'text' in msg && typeof (msg as { text: string }).text === 'string')
    return (msg as { text: string }).text;
  return '';
}

/** Handle user sending the magic word (e.g. "назад") */
export async function handleMasterRegisterWord(ctx: Context): Promise<boolean> {
  const from = ctx.from;
  const text = getMessageText(ctx);
  if (!from || !isMasterRegisterWord(text)) return false;

  try {
    const { role, masterId } = await getOrCreateUser(from.id, from.first_name);

    if (role === 'MASTER' || role === 'ADMIN' || role === 'OWNER' || masterId) {
      await ctx.reply('Вы уже зарегистрированы как мастер.', masterBotMainMenu(isAdminOrOwner(role), isOwner(role)));
      return true;
    }

    setAwaitingMasterName(from.id);
    await ctx.reply(
      'Регистрация мастера. Введите имя, которое будут видеть клиенты при записи (например: «Алексей» или «Мастер Ваня»):'
    );
    return true;
  } catch (e) {
    console.error('Master register error:', e);
    await ctx.reply('Произошла ошибка. Попробуйте ещё раз или напишите /start.').catch(() => {});
    return true;
  }
}

/** Handle next message after magic word — treat as public name and create Master */
export async function handleMasterNameInput(ctx: Context): Promise<boolean> {
  const from = ctx.from;
  const text = ctx.message && 'text' in ctx.message ? ctx.message.text : '';
  if (!from || !isAwaitingMasterName(from.id)) return false;

  clearAwaitingMasterName(from.id);
  const result = await registerAsMaster(from.id, text || from.first_name || 'Мастер');
  if (!result) {
    await ctx.reply('Ошибка регистрации. Попробуйте снова.');
    return true;
  }
  await ctx.reply(
    'Готово. Вы зарегистрированы как мастер. Настройте услуги и расписание в меню, затем получите ссылку для записи («🔗 Моя ссылка для записи») и отправляйте её клиентам.',
    masterBotMainMenu(false, false)
  );
  return true;
}
