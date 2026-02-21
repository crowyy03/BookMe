function env(name: string, def = ''): string {
  return process.env[name] ?? def;
}

export const config = {
  /** Main bot token (single bot for clients and masters) */
  botToken: env('BOT_TOKEN') || env('CLIENT_BOT_TOKEN'),
  /** Bot username for referral links (e.g. t.me/BOT_USERNAME?start=ref_xxx) */
  botUsername: env('BOT_USERNAME') || env('CLIENT_BOT_USERNAME'),
  /** Word that registers user as master when sent (default "назад") */
  masterRegisterWord: (env('MASTER_REGISTER_WORD') || 'назад').trim().toLowerCase(),
  databaseUrl: env('DATABASE_URL'),
  redisUrl: env('REDIS_URL', 'redis://localhost:6379'),
  defaultSlotStepMin: parseInt(env('DEFAULT_SLOT_STEP_MIN', '15'), 10) || 15,
  reminderHoursBefore: parseInt(env('REMINDER_HOURS_BEFORE', '3'), 10) || 3,
  confirmationMinCreatedHours: parseInt(env('CONFIRMATION_MIN_CREATED_HOURS', '6'), 10) || 6,
} as const;
