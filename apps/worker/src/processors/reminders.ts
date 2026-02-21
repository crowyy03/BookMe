import type { Job } from 'bullmq';
import { Telegraf } from 'telegraf';
import { getPrisma } from '@booking/db';
import { getReminderPayload } from '@booking/core';
import { formatDateTime, reminderConfirmButtons } from '@booking/ui';
import { config } from '../config.js';
import type { ReminderJobPayload } from '../queues.js';
import { confirmationTimeoutQueue } from '../queues.js';

const bot = config.botToken ? new Telegraf(config.botToken) : null;

export async function processReminder(job: Job<ReminderJobPayload>): Promise<void> {
  const { bookingId } = job.data;
  const prisma = getPrisma();
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { service: true, master: true, clientUser: true },
  });
  if (!booking || booking.status !== 'CREATED' && booking.status !== 'RESCHEDULED') {
    return;
  }

  const clientTelegramId = Number(booking.clientUser.telegramId);
  const decision = getReminderPayload(
    config.reminderHoursBefore,
    config.confirmationMinCreatedHours,
    booking.createdAt,
    booking.startAt
  );

  const text = `Напоминание: запись на ${formatDateTime(booking.startAt)} — ${booking.service.title}, ${booking.master.publicName}.`;

  if (!bot) {
    console.warn('BOT_TOKEN not set, skip reminder');
    return;
  }

  if (decision.requireConfirmation) {
    await prisma.booking.update({
      where: { id: bookingId },
      data: { confirmationStatus: 'WAITING' },
    });
    await bot.telegram.sendMessage(clientTelegramId, text, {
      reply_markup: { inline_keyboard: reminderConfirmButtons(bookingId, 'rem').reply_markup.inline_keyboard },
    });
    const delay = Math.max(0, booking.startAt.getTime() - Date.now());
    await confirmationTimeoutQueue.add('timeout', { bookingId }, { delay, jobId: `ct-${bookingId}` });
  } else {
    await bot.telegram.sendMessage(clientTelegramId, text);
  }
}
