import type { Job } from 'bullmq';
import { Telegraf } from 'telegraf';
import { getPrisma } from '@booking/db';
import { config } from '../config.js';
import type { RetentionJobPayload } from '../queues.js';

const bot = config.botToken ? new Telegraf(config.botToken) : null;

export async function processRetention(job: Job<RetentionJobPayload>): Promise<void> {
  const { retentionEventId } = job.data;
  const prisma = getPrisma();
  const event = await prisma.retentionEvent.findUnique({
    where: { id: retentionEventId },
    include: { booking: { include: { clientUser: true, service: true, master: true } } },
  });
  if (!event || event.status !== 'PLANNED') return;

  const clientTelegramId = Number(event.booking.clientUser.telegramId);
  const text = `Спасибо, что были у нас! Напоминаем: вы были на услуге «${event.booking.service.title}» у ${event.booking.master.publicName}. Ждём снова!`;

  if (!bot) {
    console.warn('BOT_TOKEN not set, skip retention');
    return;
  }

  try {
    await bot.telegram.sendMessage(clientTelegramId, text);
    await prisma.retentionEvent.update({
      where: { id: retentionEventId },
      data: { sentAt: new Date(), status: 'SENT' },
    });
  } catch (e) {
    console.error('Retention send error:', e);
    throw e;
  }
}
