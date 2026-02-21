function env(name: string, def = ''): string {
  return process.env[name] ?? def;
}

export const config = {
  botToken: env('MASTER_BOT_TOKEN'),
  clientBotUsername: env('CLIENT_BOT_USERNAME'),
  databaseUrl: env('DATABASE_URL'),
} as const;
