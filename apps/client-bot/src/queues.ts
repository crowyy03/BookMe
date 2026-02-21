import { Queue } from 'bullmq';

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
function getConnection(): { host: string; port: number; password?: string; maxRetriesPerRequest: null } {
  try {
    const u = new URL(redisUrl);
    const opts: { host: string; port: number; password?: string; maxRetriesPerRequest: null } = {
      host: u.hostname,
      port: parseInt(u.port || '6379', 10),
      maxRetriesPerRequest: null,
    };
    if (u.password) opts.password = u.password;
    return opts;
  } catch {
    return { host: 'localhost', port: 6379, maxRetriesPerRequest: null };
  }
}

export const remindersQueue = new Queue('reminders', { connection: getConnection() });
export const notifyQueue = new Queue('notify', { connection: getConnection() });
export const retentionQueue = new Queue('retention', { connection: getConnection() });

const reminderHoursBefore = (parseInt(process.env.REMINDER_HOURS_BEFORE ?? '3', 10) || 3) * 60 * 60 * 1000;

export async function addReminderJob(bookingId: string, startAt: Date): Promise<void> {
  const runAt = startAt.getTime() - reminderHoursBefore;
  const delay = Math.max(0, runAt - Date.now());
  await remindersQueue.add('reminder', { bookingId }, { delay, jobId: `rem-${bookingId}` });
}

export async function addNotifyJob(telegramId: number, text: string): Promise<void> {
  await notifyQueue.add('notify', { telegramId, text });
}

export async function addRetentionJobsForBooking(bookingId: string): Promise<void> {
  const { getPrisma } = await import('@booking/db');
  const prisma = getPrisma();
  const events = await prisma.retentionEvent.findMany({
    where: { bookingId, status: 'PLANNED' },
    select: { id: true, plannedAt: true },
  });
  for (const e of events) {
    const delay = Math.max(0, e.plannedAt.getTime() - Date.now());
    await retentionQueue.add('retention', { retentionEventId: e.id }, { delay, jobId: e.id });
  }
}
