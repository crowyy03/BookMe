import { Worker } from 'bullmq';
import { getConnection, retentionQueue, backupsQueue, subscriptionReminderQueue } from './queues.js';
import { processReminder } from './processors/reminders.js';
import { processRetention } from './processors/retention.js';
import { processBackup } from './processors/backups.js';
import { processNotify } from './processors/notify.js';
import { processConfirmationTimeout } from './processors/confirmation-timeout.js';
import { processSubscriptionReminder } from './processors/subscription-reminder.js';
import { scheduleReminderJobs } from './scheduler.js';
import { config } from './config.js';

const connection = getConnection();

const reminderWorker = new Worker('reminders', processReminder, { connection, concurrency: 5 });
const retentionWorker = new Worker('retention', processRetention, { connection, concurrency: 5 });
const backupWorker = new Worker('backups', processBackup, { connection, concurrency: 1 });
const notifyWorker = new Worker('notify', processNotify, { connection, concurrency: 10 });
const confirmationTimeoutWorker = new Worker(
  'confirmation_timeout',
  processConfirmationTimeout,
  { connection, concurrency: 5 }
);
const subscriptionReminderWorker = new Worker(
  'subscription_reminder',
  processSubscriptionReminder,
  { connection, concurrency: 1 }
);

reminderWorker.on('failed', (job, err) => console.error('Reminder job failed', job?.id, err));
retentionWorker.on('failed', (job, err) => console.error('Retention job failed', job?.id, err));
backupWorker.on('failed', (job, err) => console.error('Backup job failed', job?.id, err));
notifyWorker.on('failed', (job, err) => console.error('Notify job failed', job?.id, err));
confirmationTimeoutWorker.on('failed', (job, err) => console.error('Confirmation timeout failed', job?.id, err));
subscriptionReminderWorker.on('failed', (job, err) => console.error('Subscription reminder failed', job?.id, err));

function scheduleSubscriptionReminders(): void {
  const hour = Math.max(0, Math.min(23, config.subscriptionReminderHour));
  const cron = `0 ${hour} * * *`;
  subscriptionReminderQueue.add('daily', {}, { repeat: { pattern: cron } }).catch((e: unknown) => console.error('Subscription reminder schedule', e));
}

async function scheduleRetentionJobs(): Promise<void> {
  const { getPrisma } = await import('@booking/db');
  const prisma = getPrisma();
  const events = await prisma.retentionEvent.findMany({
    where: { status: 'PLANNED', plannedAt: { gt: new Date() } },
    select: { id: true, plannedAt: true },
  });
  for (const e of events) {
    const delay = Math.max(0, e.plannedAt.getTime() - Date.now());
    await retentionQueue.add('retention', { retentionEventId: e.id }, { delay, jobId: e.id });
  }
}

function scheduleBackups(): void {
  backupsQueue.add('daily', {}, { repeat: { pattern: '0 2 * * *' } }).catch((e: unknown) => console.error('Backup schedule', e));
}

void scheduleReminderJobs().then(() => console.log('Reminder jobs scheduled'));
void scheduleRetentionJobs().then(() => console.log('Retention jobs scheduled'));
scheduleBackups();
scheduleSubscriptionReminders();

console.log('Worker started');

process.once('SIGINT', async () => {
  await Promise.all([
    reminderWorker.close(),
    retentionWorker.close(),
    backupWorker.close(),
    notifyWorker.close(),
    confirmationTimeoutWorker.close(),
    subscriptionReminderWorker.close(),
  ]);
  process.exit(0);
});
