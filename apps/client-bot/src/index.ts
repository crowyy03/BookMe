import { Telegraf } from 'telegraf';
import { config } from './config.js';
import { handleStart } from './handlers/start.js';
import { handleClaimOwner } from './handlers/claim-owner.js';
import { handleMasterRegisterWord, handleMasterNameInput } from './handlers/master-register.js';
import { handleBookStart, handleWizardCallback } from './handlers/wizard.js';
import { handleMyBookings, handleMyBookingsCallback } from './handlers/my-bookings.js';
import { handleReminderCallback, isReminderCallback } from './handlers/reminder.js';
import {
  handleMarkVisitCallback,
  isMarkVisitCallback,
} from './handlers/master-my-bookings.js';
import { handleMarkVisit } from './handlers/master-mark-visit.js';
import { handleMyReferralLink } from './handlers/master-referral-link.js';
import {
  handleMyServices,
  handleMasterServiceCallback,
  handleMasterServiceText,
  isMasterServiceCallback,
} from './handlers/master-services.js';
import {
  handleMySchedule,
  handleMasterScheduleCallback,
  handleMasterScheduleText,
  isMasterScheduleCallback,
} from './handlers/master-schedule.js';
import {
  handleRevenue,
  handleRevenueCallback,
  isRevenueCallback,
} from './handlers/master-revenue.js';
import {
  handleMyBookingsView,
  handleMasterBookingsViewCallback,
  handleMasterBookingsDateInput,
  isMasterBookingsViewCallback,
} from './handlers/master-bookings-view.js';
import {
  handleBranches,
  handleMasters,
  handleServicesAdmin,
  handleSettings,
  handleCsvExport,
  handleBackups,
} from './handlers/admin.js';
import {
  handleOwnerFee,
  handleOwnerFeeText,
  handleOwnerFeeCallback,
  handleOwnerReport,
  handleOwnerDeleteMaster,
  handleOwnerDeleteCallback,
  isOwnerFeeCallback,
  isOwnerDeleteCallback,
} from './handlers/owner.js';

if (!config.botToken) {
  console.error('BOT_TOKEN or CLIENT_BOT_TOKEN is required');
  process.exit(1);
}

const bot = new Telegraf(config.botToken);

bot.start(handleStart);
bot.command('claim_owner', handleClaimOwner);

// 1) Master registration and master service wizard; ввод даты для «Мои записи»; владелец — плата мастеру
bot.on('text', async (ctx, next) => {
  const handledBookingsDate = await handleMasterBookingsDateInput(ctx);
  if (handledBookingsDate) return;
  const handledOwnerFee = await handleOwnerFeeText(ctx);
  if (handledOwnerFee) return;
  const handledName = await handleMasterNameInput(ctx);
  if (handledName) return;
  const handledWord = await handleMasterRegisterWord(ctx);
  if (handledWord) return;
  const handledService = await handleMasterServiceText(ctx);
  if (handledService) return;
  const handledSchedule = await handleMasterScheduleText(ctx);
  if (handledSchedule) return;
  return next();
});

// Client menu
bot.hears('📅 Записаться', handleBookStart);
bot.hears('🗓 Мои записи', handleMyBookings);

// Master menu
bot.hears('📋 Мои записи', handleMyBookingsView);
bot.hears('✅ Отметить визит', handleMarkVisit);
bot.hears('🧾 Мои услуги', handleMyServices);
bot.hears('⏰ Моё расписание', handleMySchedule);
bot.hears('🔗 Моя ссылка для записи', handleMyReferralLink);
bot.hears('💰 Выручка', handleRevenue);
bot.hears('🏢 Филиалы', handleBranches);
bot.hears('👤 Мастера', handleMasters);
bot.hears('🧾 Услуги', handleServicesAdmin);
bot.hears('⚙️ Настройки', handleSettings);
bot.hears('📤 Выгрузка CSV', handleCsvExport);
bot.hears('💾 Бэкапы', handleBackups);
bot.hears('💳 Плата мастеров', handleOwnerFee);
bot.hears('📊 Смета за месяц', handleOwnerReport);
bot.hears('🗑 Удалить мастера', handleOwnerDeleteMaster);

bot.on('callback_query', async (ctx, next) => {
  const cbData = ctx.callbackQuery && 'data' in ctx.callbackQuery ? String(ctx.callbackQuery.data ?? '') : '';
  if (isReminderCallback(cbData)) {
    const handled = await handleReminderCallback(ctx);
    if (handled) return;
  }
  const handledMb = await handleMyBookingsCallback(ctx);
  if (handledMb) return;
  if (isMarkVisitCallback(cbData)) {
    const handled = await handleMarkVisitCallback(ctx);
    if (handled) return;
  }
  if (isMasterServiceCallback(cbData)) {
    const handled = await handleMasterServiceCallback(ctx);
    if (handled) return;
  }
  if (isMasterScheduleCallback(cbData)) {
    const handled = await handleMasterScheduleCallback(ctx);
    if (handled) return;
  }
  if (isRevenueCallback(cbData)) {
    const handled = await handleRevenueCallback(ctx);
    if (handled) return;
  }
  if (isMasterBookingsViewCallback(cbData)) {
    const handled = await handleMasterBookingsViewCallback(ctx);
    if (handled) return;
  }
  if (isOwnerFeeCallback(cbData)) {
    const handled = await handleOwnerFeeCallback(ctx);
    if (handled) return;
  }
  if (isOwnerDeleteCallback(cbData) || cbData.startsWith('odelc') || cbData === 'odelcancel') {
    const handled = await handleOwnerDeleteCallback(ctx);
    if (handled) return;
  }
  const wizardHandled = await handleWizardCallback(ctx);
  if (wizardHandled) return;
  return next();
});

bot.launch().catch((e) => {
  console.error('Bot launch error:', e);
  process.exit(1);
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
