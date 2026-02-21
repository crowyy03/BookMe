import type { Job } from 'bullmq';
import { Telegraf } from 'telegraf';
import { getPrisma } from '@booking/db';
import { config } from '../config.js';
import { notifyQueue } from '../queues.js';

const bot = config.botToken ? new Telegraf(config.botToken) : null;

function formatDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export async function processSubscriptionReminder(_job: Job<Record<string, never>>): Promise<void> {
  const prisma = getPrisma();
  const days = config.subscriptionReminderDaysBefore;
  const targetDate = new Date();
  targetDate.setDate(targetDate.getDate() + days);
  targetDate.setHours(0, 0, 0, 0);

  const startOfDay = new Date(targetDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(targetDate);
  endOfDay.setHours(23, 59, 59, 999);

  const masters = await prisma.master.findMany({
    where: {
      isActive: true,
      monthlyFeeRub: { not: null },
      subscriptionEndsAt: { gte: startOfDay, lte: endOfDay },
    },
    include: { user: { select: { telegramId: true } } },
  });

  const dateStr = formatDate(targetDate);
  const text =
    days === 1
      ? `Напоминание: ваша подписка заканчивается завтра (${dateStr}). Продлите оплату у владельца.`
      : `Напоминание: ваша подписка заканчивается через ${days} дн. (${dateStr}). Продлите оплату у владельца.`;

  for (const m of masters) {
    const telegramId = Number(m.user.telegramId);
    if (bot) {
      try {
        await bot.telegram.sendMessage(telegramId, text);
      } catch (e) {
        console.error('Subscription reminder send failed', m.id, e);
      }
    } else {
      await notifyQueue.add('notify', { telegramId, text });
    }
  }
}
