import { Telegraf } from 'telegraf';

let bot: Telegraf | null = null;

export function initNotify(token: string): void {
  bot = new Telegraf(token);
}

export async function notifyMaster(telegramId: number, text: string): Promise<void> {
  if (!bot) return;
  try {
    await bot.telegram.sendMessage(telegramId, text);
  } catch (e) {
    console.error('Notify master error:', e);
  }
}
