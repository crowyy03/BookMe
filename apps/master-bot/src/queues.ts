import { Queue } from 'bullmq';
import IORedis from 'ioredis';

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });

export const retentionQueue = new Queue('retention', { connection });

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
