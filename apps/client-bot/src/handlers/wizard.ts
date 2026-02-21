import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import {
  getClientCurrentMaster,
  createBooking,
  getAvailableSlots,
  BookingOverlapError,
  buildBookingIdempotencyKey,
  findExistingBookingByKey,
} from '@booking/core';
import {
  formatDateTime,
  formatDuration,
  formatPrice,
  branchButtons,
  masterButtons,
  serviceMultiSelectButtons,
  dateButtons,
  slotButtons,
  confirmBookingButtons,
} from '@booking/ui';
import {
  getWizardState,
  setWizardState,
  clearWizardState,
  type BookingWizardState,
} from '../wizard-state.js';
import { getOrCreateUser } from '../auth.js';

const PREFIX = 'cb';

function getCb(data: string): string[] {
  return data.startsWith(PREFIX + ':') ? data.slice(PREFIX.length + 1).split(':') : [];
}

export async function handleBookStart(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { userId } = await getOrCreateUser(from.id, from.first_name);
  const prisma = getPrisma();
  const currentMasterId = await getClientCurrentMaster(prisma, userId);

  const branches = await prisma.branch.findMany({ orderBy: { title: 'asc' } });
  const masters = await prisma.master.findMany({
    where: { isActive: true },
    include: { branch: true },
    orderBy: { publicName: 'asc' },
  });

  if (masters.length === 0) {
    await ctx.reply('Пока нет доступных мастеров. Ваш мастер может зарегистрироваться позже»).');
    return;
  }

  if (branches.length > 1 && !currentMasterId) {
    setWizardState(from.id, { step: 'branch', branchId: null, masterId: null, serviceIds: [], date: null, startAt: null, endAt: null });
    await ctx.reply('Выберите филиал:', branchButtons(branches, `${PREFIX}:branch`));
    return;
  }
  if (masters.length > 1 && !currentMasterId) {
    setWizardState(from.id, { step: 'master', masterId: null, serviceIds: [], date: null, startAt: null, endAt: null });
    await ctx.reply('Выберите мастера:', masterButtons(masters, `${PREFIX}:master`));
    return;
  }
  if (masters.length === 1 && !currentMasterId) {
    setWizardState(from.id, { step: 'service', masterId: masters[0]!.id, serviceIds: [], date: null, startAt: null, endAt: null });
    await sendServiceStep(ctx, from.id, getWizardState(from.id)!, masters[0]!.publicName);
    return;
  } else if (currentMasterId) {
    const master = masters.find((m) => m.id === currentMasterId) ?? await prisma.master.findUnique({ where: { id: currentMasterId } });
    if (!master?.isActive) {
      await ctx.reply('Мастер недоступен. Выберите другого.');
      setWizardState(from.id, { step: 'master', masterId: null });
      const ms = await prisma.master.findMany({ where: { isActive: true } });
      await ctx.reply('Выберите мастера:', masterButtons(ms, `${PREFIX}:master`));
      return;
    }
    setWizardState(from.id, { step: 'service', masterId: currentMasterId, serviceIds: [], date: null, startAt: null, endAt: null });
    const state = getWizardState(from.id)!;
    await sendServiceStep(ctx, from.id, state, master.publicName);
    return;
  }
  const state = getWizardState(from.id);
  if (!state?.masterId) {
    await ctx.reply('Выберите мастера или перейдите по ссылке мастера для записи.');
    return;
  }
  await sendServiceStep(ctx, from.id, state);
}

async function sendServiceStep(
  ctx: Context,
  _telegramId: number,
  state: BookingWizardState,
  masterName?: string
): Promise<void> {
  const prisma = getPrisma();
  const masterId = state.masterId!;
  const master = await prisma.master.findUnique({ where: { id: masterId }, select: { branchId: true, publicName: true } });
  const branchId = master?.branchId ?? null;
  const services = await prisma.service.findMany({
    where: {
      isActive: true,
      OR: [
        { scope: 'MASTER', masterId },
        ...(branchId ? [{ scope: 'BRANCH' as const, branchId }] : []),
        { scope: 'GLOBAL' },
      ],
    },
    orderBy: { title: 'asc' },
  });
  if (services.length === 0) {
    await ctx.reply('Нет доступных услуг. Обратитесь к администратору.');
    return;
  }
  const prefix = masterName ? `Запись к мастеру ${masterName}. ` : '';
  await ctx.reply(
    prefix + 'Выберите одну или несколько услуг (нажимайте для добавления/снятия), затем «Готово»:',
    serviceMultiSelectButtons(services, state.serviceIds ?? [], `${PREFIX}:service`, formatDuration, formatPrice)
  );
}

async function sendDateStep(ctx: Context, _telegramId: number, _state: BookingWizardState): Promise<void> {
  const dates: { date: Date; label: string }[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 0; i < 14; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    const pad = (n: number) => String(n).padStart(2, '0');
    const label = i === 0 ? 'Сегодня' : i === 1 ? 'Завтра' : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
    dates.push({ date: d, label });
  }
  await ctx.reply('Выберите дату:', dateButtons(dates, `${PREFIX}:date`));
}

async function sendTimeStep(ctx: Context, telegramId: number, state: BookingWizardState): Promise<void> {
  const prisma = getPrisma();
  const serviceIds = state.serviceIds?.length ? state.serviceIds : [];
  if (serviceIds.length === 0) {
    await ctx.reply('Выберите хотя бы одну услугу.');
    await sendServiceStep(ctx, telegramId, state);
    return;
  }
  const services = await prisma.service.findMany({ where: { id: { in: serviceIds } }, select: { durationMin: true } });
  const totalMin = services.reduce((sum, s) => sum + s.durationMin, 0);
  const date = new Date(state.date!);
  const slots = await getAvailableSlots(prisma, state.masterId!, totalMin, date);
  if (slots.length === 0) {
    await ctx.reply('На эту дату нет свободных слотов. Выберите другую дату.');
    await sendDateStep(ctx, telegramId, state);
    return;
  }
  const formatSlotKey = (d: Date) => d.getTime().toString();
  await ctx.reply(
    'Выберите время:',
    slotButtons(slots, `${PREFIX}:time`, formatSlotKey)
  );
}

async function sendConfirmStep(ctx: Context, telegramId: number, state: BookingWizardState): Promise<void> {
  const prisma = getPrisma();
  const serviceIds = state.serviceIds?.length ? state.serviceIds : [];
  const [services, master, branch] = await Promise.all([
    prisma.service.findMany({ where: { id: { in: serviceIds } }, orderBy: { id: 'asc' } }),
    prisma.master.findUniqueOrThrow({ where: { id: state.masterId! }, include: { branch: true } }),
    state.branchId ? prisma.branch.findUnique({ where: { id: state.branchId } }) : null,
  ]);
  const totalMin = services.reduce((s, x) => s + x.durationMin, 0);
  const totalPrice = services.reduce((s, x) => s + x.price, 0);
  const serviceLines = services.map((s) => `${s.title} — ${formatDuration(s.durationMin)}, ${formatPrice(s.price)}`);
  const lines = [
    `Мастер: ${master.publicName}`,
    branch ? `Филиал: ${branch.title}` : '',
    `Услуги:\n${serviceLines.map((l) => `  • ${l}`).join('\n')}`,
    `Итого: ${formatDuration(totalMin)}, ${formatPrice(totalPrice)}`,
    `Дата и время: ${formatDateTime(state.startAt!)}`,
  ].filter(Boolean);
  setWizardState(telegramId, { step: 'confirm' });
  await ctx.reply(
    `Проверьте запись:\n\n${lines.join('\n')}`,
    confirmBookingButtons(`${PREFIX}:confirm`)
  );
}

export async function handleWizardCallback(ctx: Context): Promise<boolean> {
  const cb = ctx.callbackQuery;
  if (!cb || !('data' in cb) || typeof cb.data !== 'string') return false;
  const parts = getCb(cb.data);
  if (parts.length === 0) return false;
  const [step, ...rest] = parts;
  const from = ctx.from;
  if (!from) return false;

  const state = getWizardState(from.id);
  if (!state?.step) {
    await ctx.answerCbQuery();
    await ctx.reply('Сессия истекла. Начните запись заново: нажмите «Записаться».');
    return true;
  }

  if (rest[0] === 'back') {
    await ctx.answerCbQuery();
    await handleWizardBack(ctx, from.id, state, step);
    return true;
  }

  const prisma = getPrisma();
  const { userId } = await getOrCreateUser(from.id, from.first_name);

  switch (step) {
    case 'branch': {
      const branchId = rest[0]!;
      const masters = await prisma.master.findMany({
        where: { isActive: true, branchId },
        orderBy: { publicName: 'asc' },
      });
      if (masters.length === 0) {
        await ctx.answerCbQuery('В филиале нет мастеров');
        return true;
      }
      setWizardState(from.id, { step: 'master', branchId, masterId: null, serviceIds: [], date: null, startAt: null, endAt: null });
      await ctx.answerCbQuery();
      await ctx.reply('Выберите мастера:', masterButtons(masters, `${PREFIX}:master`));
      break;
    }
    case 'master': {
      const masterId = rest[0]!;
      setWizardState(from.id, { step: 'service', masterId, serviceIds: [], date: null, startAt: null, endAt: null });
      await ctx.answerCbQuery();
      await sendServiceStep(ctx, from.id, { ...state, masterId });
      break;
    }
    case 'service': {
      if (rest[0] === 'done') {
        const ids = state.serviceIds ?? [];
        if (ids.length === 0) {
          await ctx.answerCbQuery('Выберите хотя бы одну услугу');
          return true;
        }
        setWizardState(from.id, { step: 'date', date: null, startAt: null, endAt: null });
        await ctx.answerCbQuery();
        await sendDateStep(ctx, from.id, state);
        break;
      }
      const serviceId = rest[0]!;
      const currentIds = state.serviceIds ?? [];
      const newIds = currentIds.includes(serviceId)
        ? currentIds.filter((id) => id !== serviceId)
        : [...currentIds, serviceId];
      setWizardState(from.id, { serviceIds: newIds });
      await ctx.answerCbQuery();
      const master = await prisma.master.findUnique({ where: { id: state.masterId! }, select: { branchId: true } });
      const branchId = master?.branchId ?? state.branchId ?? null;
      const services = await prisma.service.findMany({
        where: {
          isActive: true,
          OR: [
            { scope: 'MASTER', masterId: state.masterId! },
            { scope: 'GLOBAL' },
            ...(branchId ? [{ scope: 'BRANCH' as const, branchId }] : []),
          ],
        },
        orderBy: { title: 'asc' },
      });
      try {
        const keyboard = serviceMultiSelectButtons(services, newIds, `${PREFIX}:service`, formatDuration, formatPrice);
        await ctx.editMessageReplyMarkup({ inline_keyboard: keyboard.reply_markup.inline_keyboard });
      } catch {
        await sendServiceStep(ctx, from.id, { ...state, serviceIds: newIds });
      }
      break;
    }
    case 'date': {
      const date = rest[0]!;
      setWizardState(from.id, { step: 'time', date, startAt: null, endAt: null });
      await ctx.answerCbQuery();
      await sendTimeStep(ctx, from.id, { ...state, date });
      break;
    }
    case 'time': {
      const startMs = parseInt(rest[0]!, 10);
      const startAt = new Date(startMs);
      const serviceIds = state.serviceIds ?? [];
      const services = await prisma.service.findMany({ where: { id: { in: serviceIds } }, select: { durationMin: true } });
      const totalMin = services.reduce((sum, s) => sum + s.durationMin, 0);
      const endAt = new Date(startAt.getTime() + totalMin * 60 * 1000);
      setWizardState(from.id, { step: 'confirm', startAt, endAt });
      await ctx.answerCbQuery();
      await sendConfirmStep(ctx, from.id, { ...state, startAt, endAt });
      break;
    }
    case 'confirm': {
      if (rest[0] !== 'confirm') break;
      await ctx.answerCbQuery();
      const serviceIds = state.serviceIds ?? [];
      if (serviceIds.length === 0) {
        await ctx.reply('Ошибка: не выбраны услуги. Начните запись заново.');
        return true;
      }
      const master = await prisma.master.findUnique({ where: { id: state.masterId! }, select: { branchId: true } });
      const key = buildBookingIdempotencyKey(userId, state.masterId!, serviceIds, state.startAt!);
      const existingId = await findExistingBookingByKey(prisma, key);
      if (existingId) {
        clearWizardState(from.id);
        await ctx.reply(`Запись уже создана. Номер: ${existingId.slice(-6)}. Проверьте «Мои записи».`);
        return true;
      }
      try {
        const { bookingId, existing } = await createBooking(prisma, {
          clientUserId: userId,
          masterId: state.masterId!,
          branchId: master?.branchId ?? state.branchId ?? null,
          serviceIds,
          startAt: state.startAt!,
          idempotencyKey: key,
        });
        clearWizardState(from.id);
        const serviceTitles = (await prisma.service.findMany({ where: { id: { in: serviceIds } }, select: { title: true } })).map((s) => s.title).join(', ');
        if (existing) {
          await ctx.reply(`Запись уже была создана. Проверьте «Мои записи».`);
        } else {
          const { addReminderJob, addNotifyJob } = await import('../queues.js');
          await addReminderJob(bookingId, state.startAt!);
          const masterUser = await prisma.master.findUnique({
            where: { id: state.masterId! },
            include: { user: true },
          });
          if (masterUser?.user) {
            await addNotifyJob(Number(masterUser.user.telegramId), `Новая запись: ${formatDateTime(state.startAt!)} — ${serviceTitles}.`);
          }
          await ctx.reply(`Запись создана. Номер: ${bookingId.slice(-6)}. Ждём вас ${formatDateTime(state.startAt!)}.`);
        }
      } catch (e) {
        console.error('Booking create error:', e);
        if (e instanceof BookingOverlapError) {
          await ctx.reply('Это время уже занято. Выберите другое.');
          await sendTimeStep(ctx, from.id, state);
        } else {
          const msg = e instanceof Error ? e.message : 'Ошибка при создании записи. Попробуйте снова.';
          await ctx.reply(`Ошибка: ${msg}. Попробуйте снова или начните запись заново.`);
        }
      }
      break;
    }
    default:
      await ctx.answerCbQuery();
      return true;
  }
  return true;
}

async function handleWizardBack(
  ctx: Context,
  telegramId: number,
  state: BookingWizardState,
  fromStep: string
): Promise<void> {
  const prisma = getPrisma();
  if (fromStep === 'branch' || state.step === 'branch') {
    clearWizardState(telegramId);
    await ctx.reply('Запись отменена. Нажмите «Записаться», чтобы начать снова.');
    return;
  }
  if (fromStep === 'master' || state.step === 'master') {
    const branches = await prisma.branch.findMany({ orderBy: { title: 'asc' } });
    setWizardState(telegramId, { step: 'branch', masterId: null, serviceIds: [], date: null, startAt: null, endAt: null });
    await ctx.reply('Выберите филиал:', branchButtons(branches, `${PREFIX}:branch`));
    return;
  }
  if (fromStep === 'service' || state.step === 'service') {
    const masters = await prisma.master.findMany({ where: { isActive: true }, orderBy: { publicName: 'asc' } });
    setWizardState(telegramId, { step: 'master', serviceIds: [], date: null, startAt: null, endAt: null });
    await ctx.reply('Выберите мастера:', masterButtons(masters, `${PREFIX}:master`));
    return;
  }
  if (fromStep === 'date' || state.step === 'date') {
    setWizardState(telegramId, { step: 'service', date: null, startAt: null, endAt: null });
    await sendServiceStep(ctx, telegramId, state);
    return;
  }
  if (fromStep === 'time' || state.step === 'time') {
    setWizardState(telegramId, { step: 'date', startAt: null, endAt: null });
    await sendDateStep(ctx, telegramId, state);
    return;
  }
  if (fromStep === 'confirm' || state.step === 'confirm') {
    setWizardState(telegramId, { step: 'time' });
    await sendTimeStep(ctx, telegramId, state);
  }
}
