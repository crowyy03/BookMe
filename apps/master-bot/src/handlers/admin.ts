import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { getOrCreateUser, isAdminOrOwner } from '../auth.js';
import { getSetting, setSetting, getRetentionSettings } from '@booking/core';

export async function requireAdmin(ctx: Context): Promise<{ userId: string; role: string } | null> {
  const from = ctx.from;
  if (!from) return null;
  const { userId, role } = await getOrCreateUser(from.id, from.first_name);
  if (!isAdminOrOwner(role as 'OWNER' | 'ADMIN' | 'MASTER' | 'CLIENT')) {
    await ctx.reply('Доступ только для администратора.');
    return null;
  }
  return { userId, role };
}

export async function handleBranches(ctx: Context): Promise<void> {
  const auth = await requireAdmin(ctx);
  if (!auth) return;
  const prisma = getPrisma();
  const branches = await prisma.branch.findMany({ orderBy: { title: 'asc' } });
  if (branches.length === 0) {
    await ctx.reply('Нет филиалов. Создайте через БД или добавьте в таблицу branches.');
    return;
  }
  const lines = branches.map((b) => `${b.title}${b.address ? ` — ${b.address}` : ''} [${b.id.slice(-6)}]`);
  await ctx.reply('Филиалы:\n\n' + lines.join('\n'));
}

export async function handleMasters(ctx: Context): Promise<void> {
  const auth = await requireAdmin(ctx);
  if (!auth) return;
  const prisma = getPrisma();
  const masters = await prisma.master.findMany({
    include: { user: true, branch: true },
    orderBy: { publicName: 'asc' },
  });
  if (masters.length === 0) {
    await ctx.reply('Нет мастеров. Добавьте: привяжите пользователя (telegram_id) к мастеру в БД или через команду /add_master <telegram_id> <имя>.');
    return;
  }
  const lines = masters.map(
    (m) =>
      `${m.publicName} — @${m.user.telegramId}, ${m.isActive ? 'активен' : 'неактивен'}${m.branch ? `, ${m.branch.title}` : ''}`
  );
  await ctx.reply('Мастера:\n\n' + lines.join('\n'));
}

export async function handleServicesAdmin(ctx: Context): Promise<void> {
  const auth = await requireAdmin(ctx);
  if (!auth) return;
  const prisma = getPrisma();
  const services = await prisma.service.findMany({
    include: { master: true, branch: true },
    orderBy: { title: 'asc' },
  });
  const lines = services.map(
    (s) =>
      `${s.title} — ${s.durationMin} мин, ${s.price} ₽ (${s.scope})${s.master ? `, мастер: ${s.master.publicName}` : ''}${s.branch ? `, филиал: ${s.branch.title}` : ''}`
  );
  await ctx.reply('Услуги:\n\n' + (lines.length ? lines.join('\n') : 'Нет услуг.'));
}

export async function handleSettings(ctx: Context): Promise<void> {
  const auth = await requireAdmin(ctx);
  if (!auth) return;
  const prisma = getPrisma();
  const settings = await getRetentionSettings(prisma);
  await ctx.reply(
    `Настройки ретеншна:\n\n` +
      `Followup через (мин): ${settings.followupDelayMin}\n` +
      `N1 (дней): ${settings.n1Days}\n` +
      `N2 (дней): ${settings.n2Days}\n` +
      `M1 (дней): ${settings.m1Days}\n` +
      `M2 (дней): ${settings.m2Days}\n\n` +
      `Изменить можно через ENV или таблицу settings (ключи FOLLOWUP_DELAY_MIN, RETENTION_N1_DAYS и т.д.).`
  );
}

export async function handleCsvExport(ctx: Context): Promise<void> {
  const auth = await requireAdmin(ctx);
  if (!auth) return;
  const prisma = getPrisma();
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const bookings = await prisma.booking.findMany({
    where: { startAt: { gte: thirtyDaysAgo } },
    include: { service: true, master: true },
    orderBy: { startAt: 'asc' },
  });
  const header = 'Дата;Время;Услуга;Мастер;Статус';
  const rows = bookings.map(
    (b) =>
      `${b.startAt.toISOString().slice(0, 10)};${b.startAt.toTimeString().slice(0, 5)};${b.service.title};${b.master.publicName};${b.status}`
  );
  const csv = [header, ...rows].join('\n');
  await ctx.replyWithDocument(
    { source: Buffer.from(csv, 'utf-8'), filename: `bookings_${Date.now()}.csv` },
    { caption: 'Выгрузка записей за последние 30 дней' }
  );
}

export async function handleBackups(ctx: Context): Promise<void> {
  const auth = await requireAdmin(ctx);
  if (!auth) return;
  await ctx.reply(
    'Бэкапы выполняются воркером по расписанию. Последний бэкап смотрите в логах воркера или в папке BACKUP_DIR. Ручной запуск: добавьте задачу в очередь backups (воркер обработает).'
  );
}
