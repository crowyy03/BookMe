import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import {
  parseRefCode,
  resolveRefCode,
  setClientCurrentMaster,
} from '@booking/core';
import { getOrCreateUser, isAdminOrOwner, isOwner } from '../auth.js';
import { mainClientMenu, masterBotMainMenu } from '@booking/ui';

export async function handleStart(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const payload =
    typeof (ctx as unknown as { startPayload?: string }).startPayload === 'string'
      ? (ctx as unknown as { startPayload: string }).startPayload
      : '';
  const { userId, role } = await getOrCreateUser(from.id, from.first_name);

  const prisma = getPrisma();
  const refCode = parseRefCode(payload);
  if (refCode) {
    const resolved = await resolveRefCode(prisma, refCode);
    if (resolved) {
      await setClientCurrentMaster(prisma, userId, resolved.masterId);
      const master = await prisma.master.findUnique({
        where: { id: resolved.masterId },
        select: { publicName: true },
      });
      const masterName = master?.publicName ?? 'мастер';
      await ctx.reply(
        `Вы перешли по ссылке мастера ${masterName}.\n\n` +
          `Запись будет к нему: нажмите «📅 Записаться», выберите услугу, дату и удобное время. Мастера в меню выбирать не нужно.\n\n` +
          WELCOME_CLIENT,
        mainClientMenu()
      );
      return;
    }
  }

  if (role === 'MASTER' || role === 'ADMIN' || role === 'OWNER') {
    await ctx.reply(
      'Добро пожаловать! ' + WELCOME_MASTER,
      masterBotMainMenu(isAdminOrOwner(role), isOwner(role))
    );
    return;
  }

  await ctx.reply(WELCOME_CLIENT + '\n\nДобро пожаловать! Выберите действие:', mainClientMenu());
}

/** Онбординг только для клиента — без упоминания регистрации мастера */
const WELCOME_CLIENT = [
  '📌 В этом боте можно записаться к мастеру на стрижку, укладку и другие услуги.',
  '',
  '• «📅 Записаться» — выбрать услугу (можно несколько), дату и время. Бот покажет только свободные слоты.',
  '• «🗓 Мои записи» — посмотреть ближайшие визиты, перенести или отменить запись.',
  '',
  'Пример: нажали «Записаться» → выбрали мастера и «Стрижка» → выбрали дату → выбрали время → подтвердили. Готово.',
].join('\n');

const WELCOME_MASTER = [
  'Вы в панели мастера. Кратко:',
  '• «📋 Мои записи» — кто записан на сегодня, неделю или на дату.',
  '• «✅ Отметить визит» — клиент пришёл / не пришёл.',
  '• «🧾 Мои услуги» — добавить или изменить услуги (название, длительность, цена).',
  '• «⏰ Моё расписание» — рабочие часы по дням, перерыв, шаг слотов.',
  '• «🔗 Моя ссылка для записи» — ссылка для клиентов (отправьте её — запись будет к вам).',
  '• «💰 Выручка» — за день, неделю, месяц или всё время.',
].join('\n');
