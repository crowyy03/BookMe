import { Telegraf } from 'telegraf';
import { config } from './config.js';
import { initNotify } from './notify.js';
import { handleStart } from './handlers/start.js';
import { handleMyBookings, handleMarkVisitCallback, isMarkVisitCallback } from './handlers/my-bookings.js';
import { handleMarkVisit } from './handlers/mark-visit.js';
import { handleMyReferralLink } from './handlers/referral-link.js';
import { handleMyServices } from './handlers/services.js';
import { handleMySchedule } from './handlers/schedule.js';
import {
  handleBranches,
  handleMasters,
  handleServicesAdmin,
  handleSettings,
  handleCsvExport,
  handleBackups,
} from './handlers/admin.js';

if (!config.botToken) {
  console.error('MASTER_BOT_TOKEN is required');
  process.exit(1);
}

initNotify(config.botToken);

const bot = new Telegraf(config.botToken);

bot.start(handleStart);
bot.hears('📅 Мои записи', handleMyBookings);
bot.hears('✅ Отметить визит', handleMarkVisit);
bot.hears('🧾 Мои услуги', handleMyServices);
bot.hears('⏰ Моё расписание', handleMySchedule);
bot.hears('🔗 Моя ссылка для записи', handleMyReferralLink);
bot.hears('🏢 Филиалы', handleBranches);
bot.hears('👤 Мастера', handleMasters);
bot.hears('🧾 Услуги', handleServicesAdmin);
bot.hears('⚙️ Настройки', handleSettings);
bot.hears('📤 Выгрузка CSV', handleCsvExport);
bot.hears('💾 Бэкапы', handleBackups);

bot.on('callback_query', async (ctx, next) => {
  if (isMarkVisitCallback(ctx.callbackQuery?.data ?? '')) {
    const handled = await handleMarkVisitCallback(ctx);
    if (handled) return;
  }
  return next();
});

bot.launch().catch((e) => {
  console.error('Master bot launch error:', e);
  process.exit(1);
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
