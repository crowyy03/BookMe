import type { Context } from 'telegraf';
import { Markup } from 'telegraf';
import { getPrisma } from '@booking/db';
import { getOrCreateUser, isOwner } from '../auth.js';
import {
  getOwnerFeeState,
  setOwnerFeeState,
  clearOwnerFeeState,
  parseSubscriptionDate,
  getEndOfCurrentMonth,
} from '../owner-state.js';
import { cancelOnlyKeyboard, masterBotMainMenu } from '@booking/ui';

const FEE_PREFIX = 'ofee';
const DEL_PREFIX = 'odel';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
function formatDate(d: Date): string {
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export async function requireOwner(ctx: Context): Promise<{ userId: string } | null> {
  const from = ctx.from;
  if (!from) return null;
  const { userId, role } = await getOrCreateUser(from.id, from.first_name);
  if (!isOwner(role as 'OWNER' | 'ADMIN' | 'MASTER' | 'CLIENT')) {
    await ctx.reply('Доступ только для владельца.');
    return null;
  }
  return { userId };
}

/** Плата мастеров: список с кнопкой «Установить плату» */
export async function handleOwnerFee(ctx: Context): Promise<void> {
  const auth = await requireOwner(ctx);
  if (!auth) return;
  const prisma = getPrisma();
  const masters = await prisma.master.findMany({
    where: { isActive: true },
    orderBy: { publicName: 'asc' },
  });
  if (masters.length === 0) {
    await ctx.reply('Нет активных мастеров.');
    return;
  }
  const rows = masters.map((m) => [
    Markup.button.callback(
      `${m.publicName}${m.monthlyFeeRub != null ? ` — ${m.monthlyFeeRub} ₽/мес` : ''}`,
      `${FEE_PREFIX}:${m.id}`
    ),
  ]);
  await ctx.reply('Выберите мастера, чтобы установить ежемесячную плату:', Markup.inlineKeyboard(rows));
}

export function isOwnerFeeCallback(data: string): boolean {
  return data.startsWith(FEE_PREFIX + ':');
}

export async function handleOwnerFeeCallback(ctx: Context): Promise<boolean> {
  const cb = ctx.callbackQuery;
  if (!cb || !('data' in cb) || typeof cb.data !== 'string' || !isOwnerFeeCallback(cb.data)) return false;
  const from = ctx.from;
  if (!from) return false;
  const auth = await requireOwner(ctx);
  if (!auth) {
    await ctx.answerCbQuery('Доступ только для владельца');
    return true;
  }
  await ctx.answerCbQuery();
  const masterId = cb.data.slice((FEE_PREFIX + ':').length);
  setOwnerFeeState(from.id, { step: 'amount', masterId, amount: null, subscriptionEndsAt: null });
  await ctx.reply('Введите сумму в рублях, которую мастер платит в месяц (число):', cancelOnlyKeyboard());
  return true;
}

const CANCEL_TEXT = '❌ Отмена';

export async function handleOwnerFeeText(ctx: Context): Promise<boolean> {
  const from = ctx.from;
  if (!from) return false;
  const msg = ctx.message && 'text' in ctx.message ? ctx.message.text : '';
  if (typeof msg !== 'string') return false;
  const state = getOwnerFeeState(from.id);
  if (!state?.step) return false;

  if (msg.trim() === CANCEL_TEXT) {
    clearOwnerFeeState(from.id);
    await ctx.reply('Отменено.');
    return true;
  }

  if (state.step === 'amount') {
    const n = parseInt(msg.trim(), 10);
    if (Number.isNaN(n) || n < 0) {
      await ctx.reply('Введите число (рубли в месяц), например 5000:');
      return true;
    }
    setOwnerFeeState(from.id, { amount: n, step: 'date' });
    const endDefault = formatDate(getEndOfCurrentMonth());
    await ctx.reply(
      `Плата ${n} ₽/мес сохранена. Введите дату окончания подписки (ДД.ММ.ГГГГ), до которой мастер оплатил, или «—» для конца текущего месяца (${endDefault}):`,
      cancelOnlyKeyboard()
    );
    return true;
  }

  if (state.step === 'date') {
    const prisma = getPrisma();
    const date = parseSubscriptionDate(msg);
    const subscriptionEndsAt = date ?? getEndOfCurrentMonth();
    await prisma.master.update({
      where: { id: state.masterId! },
      data: {
        monthlyFeeRub: state.amount ?? 0,
        subscriptionEndsAt,
      },
    });
    clearOwnerFeeState(from.id);
    const { role } = await getOrCreateUser(from.id, from.first_name);
    await ctx.reply(
      `Готово. Плата ${state.amount} ₽/мес, подписка до ${formatDate(subscriptionEndsAt)}.`,
      masterBotMainMenu(role === 'ADMIN' || role === 'OWNER', role === 'OWNER')
    );
    return true;
  }
  return false;
}

/** Смета за месяц: заработок по каждому мастеру и итого */
export async function handleOwnerReport(ctx: Context): Promise<void> {
  const auth = await requireOwner(ctx);
  if (!auth) return;
  const prisma = getPrisma();
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  const bookings = await prisma.booking.findMany({
    where: {
      status: 'DONE',
      startAt: { gte: startOfMonth, lte: endOfMonth },
    },
    include: {
      master: { select: { id: true, publicName: true } },
      service: { select: { price: true } },
      bookingServices: { include: { service: { select: { price: true } } } },
    },
  });

  const byMaster = new Map<string, { name: string; total: number }>();
  for (const b of bookings) {
    let sum = b.service.price;
    for (const bs of b.bookingServices) sum += bs.service.price;
    const cur = byMaster.get(b.masterId) ?? { name: b.master.publicName, total: 0 };
    cur.total += sum;
    byMaster.set(b.masterId, cur);
  }

  const lines = [`Смета за ${formatDate(startOfMonth)} – ${formatDate(endOfMonth)}`, ''];
  let grandTotal = 0;
  for (const [_, v] of byMaster) {
    lines.push(`${v.name}: ${v.total} ₽`);
    grandTotal += v.total;
  }
  lines.push('', `Итого: ${grandTotal} ₽`);
  await ctx.reply(lines.join('\n'));
}

/** Удалить мастера: список с кнопкой «Удалить» */
export async function handleOwnerDeleteMaster(ctx: Context): Promise<void> {
  const auth = await requireOwner(ctx);
  if (!auth) return;
  const prisma = getPrisma();
  const masters = await prisma.master.findMany({
    where: { isActive: true },
    orderBy: { publicName: 'asc' },
  });
  if (masters.length === 0) {
    await ctx.reply('Нет активных мастеров.');
    return;
  }
  const rows = masters.map((m) => [
    Markup.button.callback(`Удалить: ${m.publicName}`, `${DEL_PREFIX}:${m.id}`),
  ]);
  await ctx.reply('Выберите мастера для удаления (он будет деактивирован, записи сохранятся):', Markup.inlineKeyboard(rows));
}

export function isOwnerDeleteCallback(data: string): boolean {
  return data.startsWith(DEL_PREFIX + ':');
}

const DEL_CONFIRM_PREFIX = 'odelc';

export async function handleOwnerDeleteCallback(ctx: Context): Promise<boolean> {
  const cb = ctx.callbackQuery;
  if (!cb || !('data' in cb) || typeof cb.data !== 'string') return false;
  const from = ctx.from;
  if (!from) return false;
  const auth = await requireOwner(ctx);
  if (!auth) {
    await ctx.answerCbQuery('Доступ только для владельца');
    return true;
  }

  if (cb.data.startsWith(DEL_CONFIRM_PREFIX + ':')) {
    const masterId = cb.data.slice((DEL_CONFIRM_PREFIX + ':').length);
    const prisma = getPrisma();
    await prisma.master.update({
      where: { id: masterId },
      data: { isActive: false },
    });
    await ctx.answerCbQuery();
    await ctx.reply('Мастер деактивирован.');
    return true;
  }

  if (cb.data === 'odelcancel') {
    await ctx.answerCbQuery();
    await ctx.reply('Отменено.');
    return true;
  }

  if (!isOwnerDeleteCallback(cb.data)) return false;
  await ctx.answerCbQuery();
  const masterId = cb.data.slice((DEL_PREFIX + ':').length);
  const prisma = getPrisma();
  const master = await prisma.master.findUnique({
    where: { id: masterId },
    select: { publicName: true },
  });
  if (!master) {
    await ctx.reply('Мастер не найден.');
    return true;
  }
  await ctx.reply(
    `Деактивировать мастера «${master.publicName}»? Записи сохранятся, мастер не сможет входить в меню мастера.`,
    Markup.inlineKeyboard([
      [Markup.button.callback('Да, удалить', `${DEL_CONFIRM_PREFIX}:${masterId}`)],
      [Markup.button.callback('Отмена', 'odelcancel')],
    ])
  );
  return true;
}
