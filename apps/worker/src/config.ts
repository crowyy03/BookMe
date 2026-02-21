function env(name: string, def = ''): string {
  return process.env[name] ?? def;
}

export const config = {
  redisUrl: env('REDIS_URL', 'redis://localhost:6379'),
  /** Single bot token (reminders to clients + notifications to masters) */
  botToken: env('BOT_TOKEN') || env('CLIENT_BOT_TOKEN'),
  databaseUrl: env('DATABASE_URL'),
  reminderHoursBefore: parseInt(env('REMINDER_HOURS_BEFORE', '3'), 10) || 3,
  confirmationMinCreatedHours: parseInt(env('CONFIRMATION_MIN_CREATED_HOURS', '6'), 10) || 6,
  backupDir: env('BACKUP_DIR', '/backups'),
  backupRetentionDays: parseInt(env('BACKUP_RETENTION_DAYS', '14'), 10) || 14,
  /** За сколько дней до окончания подписки напоминать мастеру об оплате */
  subscriptionReminderDaysBefore: parseInt(env('SUBSCRIPTION_REMINDER_DAYS_BEFORE', '2'), 10) || 2,
  /** Час дня (0–23), в который отправлять напоминание об оплате подписки */
  subscriptionReminderHour: parseInt(env('SUBSCRIPTION_REMINDER_HOUR', '10'), 10),
} as const;
