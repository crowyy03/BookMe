import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { getOrCreateUser, isAdminOrOwner, isOwner } from '../auth.js';
import {
  getMasterServiceState,
  setMasterServiceState,
  clearMasterServiceState,
} from '../master-service-state.js';
import { masterServiceListButtons, cancelOnlyKeyboard, masterBotMainMenu } from '@booking/ui';

const PREFIX = 'msv';

export async function handleMyServices(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  const prisma = getPrisma();

  const services = await prisma.service.findMany({
    where: masterId ? { masterId, scope: 'MASTER' } : {},
    orderBy: { title: 'asc' },
  });

  if (masterId) {
    if (services.length === 0) {
      await ctx.reply(
        'У вас пока нет своих услуг. Добавьте первую:',
        masterServiceListButtons([], PREFIX)
      );
      return;
    }
    await ctx.reply(
      'Ваши услуги (нажмите «Изменить» или «Скрыть» / «Показать»):',
      masterServiceListButtons(
        services.map((s) => ({ id: s.id, title: s.title, isActive: s.isActive })),
        PREFIX
      )
    );
    return;
  }

  if (services.length === 0) {
    await ctx.reply('Нет услуг. Создайте через админ-меню или попросите мастера добавить свои.');
    return;
  }
  const lines = services.map(
    (s) => `${s.title} — ${s.durationMin} мин, ${s.price} ₽ [${s.id.slice(-6)}]`
  );
  await ctx.reply(`Услуги:\n\n${lines.join('\n')}`);
}

export function isMasterServiceCallback(data: string): boolean {
  return data.startsWith(PREFIX + ':');
}

export async function handleMasterServiceCallback(ctx: Context): Promise<boolean> {
  const cb = ctx.callbackQuery;
  if (!cb || !('data' in cb) || typeof cb.data !== 'string' || !isMasterServiceCallback(cb.data))
    return false;
  const from = ctx.from;
  if (!from) return false;

  const parts = cb.data.slice((PREFIX + ':').length).split(':');
  const [action, idOrEmpty] = parts;
  const prisma = getPrisma();
  const { role, masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId && !isAdminOrOwner(role)) {
    await ctx.answerCbQuery('Только мастер может управлять услугами');
    return true;
  }

  if (action === 'add') {
    await ctx.answerCbQuery();
    clearMasterServiceState(from.id);
    setMasterServiceState(from.id, { step: 'title', editingServiceId: null, title: null, durationMin: null, price: null });
    await ctx.reply('Введите название новой услуги:', cancelOnlyKeyboard());
    return true;
  }

  if (action === 'edit' && idOrEmpty) {
    const service = await prisma.service.findFirst({
      where: { id: idOrEmpty, masterId: masterId ?? undefined },
    });
    if (!service) {
      await ctx.answerCbQuery('Услуга не найдена');
      return true;
    }
    await ctx.answerCbQuery();
    setMasterServiceState(from.id, {
      step: 'title',
      editingServiceId: service.id,
      title: null,
      durationMin: null,
      price: null,
    });
    await ctx.reply(`Редактирование «${service.title}». Введите новое название (или «—» чтобы оставить):`, cancelOnlyKeyboard());
    return true;
  }

  if (action === 'toggle' && idOrEmpty) {
    const service = await prisma.service.findFirst({
      where: { id: idOrEmpty, masterId: masterId ?? undefined },
    });
    if (!service) {
      await ctx.answerCbQuery('Услуга не найдена');
      return true;
    }
    await prisma.service.update({
      where: { id: service.id },
      data: { isActive: !service.isActive },
    });
    await ctx.answerCbQuery(service.isActive ? 'Услуга скрыта' : 'Услуга снова отображается');
    const services = await prisma.service.findMany({
      where: { masterId },
      orderBy: { title: 'asc' },
    });
    await ctx.editMessageReplyMarkup({
      inline_keyboard: masterServiceListButtons(
        services.map((s) => ({ id: s.id, title: s.title, isActive: s.isActive })),
        PREFIX
      ).reply_markup.inline_keyboard,
    });
    return true;
  }

  return false;
}

const CANCEL_TEXT = '❌ Отмена';

/** Обработка ввода в визарде добавления/редактирования услуги */
export async function handleMasterServiceText(ctx: Context): Promise<boolean> {
  const from = ctx.from;
  if (!from) return false;
  const text = ctx.message && 'text' in ctx.message ? ctx.message.text?.trim() : '';
  if (text === undefined) return false;

  const state = getMasterServiceState(from.id);
  if (state?.step && text === CANCEL_TEXT) {
    clearMasterServiceState(from.id);
    const { role } = await getOrCreateUser(from.id, from.first_name);
    await ctx.reply('Отменено.', masterBotMainMenu(isAdminOrOwner(role), isOwner(role)));
    return true;
  }
  if (!state?.step) return false;

  const prisma = getPrisma();
  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) return false;

  if (state.step === 'title') {
    const title = text.trim();
    if (title === '—' && state.editingServiceId) {
      const service = await prisma.service.findUniqueOrThrow({
        where: { id: state.editingServiceId },
        select: { title: true },
      });
      setMasterServiceState(from.id, { title: service.title });
    } else {
      setMasterServiceState(from.id, { title });
    }
    setMasterServiceState(from.id, { step: 'duration' });
    await ctx.reply('Введите длительность услуги в минутах (число):', cancelOnlyKeyboard());
    return true;
  }

  if (state.step === 'duration') {
    const n = parseInt(text.trim(), 10);
    if (Number.isNaN(n) || n < 1 || n > 480) {
      await ctx.reply('Введите число от 1 до 480 (минут).');
      return true;
    }
    setMasterServiceState(from.id, { durationMin: n, step: 'price' });
    await ctx.reply('Введите цену в рублях (число):', cancelOnlyKeyboard());
    return true;
  }

  if (state.step === 'price') {
    const n = parseInt(text.trim(), 10);
    if (Number.isNaN(n) || n < 0) {
      await ctx.reply('Введите неотрицательное число (рубли).');
      return true;
    }
    const title = state.title ?? '';
    const durationMin = state.durationMin ?? 30;
    if (state.editingServiceId) {
      await prisma.service.update({
        where: { id: state.editingServiceId },
        data: {
          ...(title ? { title } : {}),
          durationMin,
          price: n,
        },
      });
      clearMasterServiceState(from.id);
      const { role } = await getOrCreateUser(from.id, from.first_name);
      await ctx.reply(`Услуга обновлена: ${title || '(название без изменений)'}, ${durationMin} мин, ${n} ₽.`, masterBotMainMenu(isAdminOrOwner(role), isOwner(role)));
    } else {
      if (!title) {
        await ctx.reply('Название не задано. Начните заново: «Мои услуги» → Добавить услугу.');
        clearMasterServiceState(from.id);
        return true;
      }
      await prisma.service.create({
        data: {
          title,
          durationMin,
          price: n,
          scope: 'MASTER',
          masterId,
        },
      });
      const { role } = await getOrCreateUser(from.id, from.first_name);
      await ctx.reply(`Услуга добавлена: ${title}, ${durationMin} мин, ${n} ₽.`, masterBotMainMenu(isAdminOrOwner(role), isOwner(role)));
    }
    clearMasterServiceState(from.id);
    return true;
  }

  return false;
}
