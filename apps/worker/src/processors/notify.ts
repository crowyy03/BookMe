import type { Job } from 'bullmq';
import { Telegraf } from 'telegraf';
import { config } from '../config.js';
import type { NotifyJobPayload } from '../queues.js';

const bot = config.botToken ? new Telegraf(config.botToken) : null;

export async function processNotify(job: Job<NotifyJobPayload>): Promise<void> {
  const { telegramId, text } = job.data;
  if (!bot) {
    console.warn('BOT_TOKEN not set, skip notify');
    return;
  }
  await bot.telegram.sendMessage(telegramId, text);
}
