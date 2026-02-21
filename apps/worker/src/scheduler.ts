import { getPrisma } from '@booking/db';
import { remindersQueue } from './queues.js';
import { config } from './config.js';

export async function scheduleReminderJobs(): Promise<void> {
  const prisma = getPrisma();
  const from = new Date();
  const to = new Date(from.getTime() + 7 * 24 * 60 * 60 * 1000);
  const bookings = await prisma.booking.findMany({
    where: {
      startAt: { gte: from, lte: to },
      status: { in: ['CREATED', 'RESCHEDULED'] },
    },
    select: { id: true, startAt: true },
  });
  const reminderAt = config.reminderHoursBefore * 60 * 60 * 1000;
  for (const b of bookings) {
    const runAt = b.startAt.getTime() - reminderAt;
    if (runAt <= Date.now()) continue;
    const delay = runAt - Date.now();
    await remindersQueue.add('reminder', { bookingId: b.id }, { delay, jobId: `rem-${b.id}` });
  }
}

export async function addReminderForBooking(bookingId: string, startAt: Date): Promise<void> {
  const reminderAt = config.reminderHoursBefore * 60 * 60 * 1000;
  const runAt = startAt.getTime() - reminderAt;
  const delay = Math.max(0, runAt - Date.now());
  await remindersQueue.add('reminder', { bookingId }, { delay, jobId: `rem-${bookingId}` });
}
