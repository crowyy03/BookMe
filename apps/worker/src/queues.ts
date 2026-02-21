import { Queue } from 'bullmq';
import { config } from './config.js';

export interface ReminderJobPayload {
  bookingId: string;
}

export interface RetentionJobPayload {
  retentionEventId: string;
}

export interface NotifyJobPayload {
  telegramId: number;
  text: string;
}

function getConnectionOptions(): {
  host: string;
  port: number;
  password?: string;
  maxRetriesPerRequest: null;
} {
  try {
    const u = new URL(config.redisUrl);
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

const connection = getConnectionOptions();

export const remindersQueue = new Queue<ReminderJobPayload>('reminders', {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { age: 86400 },
  },
});

export const retentionQueue = new Queue<RetentionJobPayload>('retention', {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 86400 },
  },
});

export const backupsQueue = new Queue<Record<string, never>>('backups', {
  connection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 5000 },
  },
});

export const notifyQueue = new Queue<NotifyJobPayload>('notify', {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { age: 3600 },
  },
});

export const confirmationTimeoutQueue = new Queue<ReminderJobPayload>('confirmation_timeout', {
  connection,
  defaultJobOptions: { attempts: 1, removeOnComplete: { age: 86400 } },
});

export const subscriptionReminderQueue = new Queue<Record<string, never>>('subscription_reminder', {
  connection,
  defaultJobOptions: { attempts: 2, removeOnComplete: { age: 3600 } },
});

export function getConnection(): typeof connection {
  return connection;
}
