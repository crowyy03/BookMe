import type { Job } from 'bullmq';
import { getPrisma } from '@booking/db';
import type { ReminderJobPayload } from '../queues.js';
import { notifyQueue } from '../queues.js';

export async function processConfirmationTimeout(job: Job<ReminderJobPayload>): Promise<void> {
  const { bookingId } = job.data;
  const prisma = getPrisma();
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { master: { include: { user: true } } },
  });
  if (!booking || booking.confirmationStatus !== 'WAITING') return;
  await prisma.booking.update({
    where: { id: bookingId },
    data: { confirmationStatus: 'NO_RESPONSE' },
  });
  if (booking.master?.user) {
    await notifyQueue.add('notify', {
      telegramId: Number(booking.master.user.telegramId),
      text: 'Клиент не ответил на подтверждение визита (NO_RESPONSE).',
    });
  }
}
