import type { Context } from 'telegraf';
import { getPrisma } from '@booking/db';
import { getOrCreateUser, isAdminOrOwner, isOwner } from '../auth.js';
import {
  getMasterScheduleState,
  setMasterScheduleState,
  clearMasterScheduleState,
  getScheduleExceptionState,
  setScheduleExceptionState,
  clearScheduleExceptionState,
  normalizeTime,
  parseDate,
} from '../master-schedule-state.js';
import { scheduleDayButtons, cancelOnlyKeyboard, masterBotMainMenu } from '@booking/ui';

const DAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const PREFIX = 'sch';

export async function handleMySchedule(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) {
    await ctx.reply('Нет профиля мастера.');
    return;
  }
  const prisma = getPrisma();
  const rules = await prisma.scheduleRule.findMany({
    where: { masterId },
    orderBy: { dayOfWeek: 'asc' },
  });
  const lines = rules.map(
    (r) =>
      `${DAYS[r.dayOfWeek] ?? r.dayOfWeek}: ${r.startTime}–${r.endTime}, шаг ${r.slotStepMin} мин${r.breakStart ? `, перерыв ${r.breakStart}–${r.breakEnd}` : ''}`
  );
  await ctx.reply(
    rules.length > 0
      ? `Ваше расписание:\n\n${lines.join('\n')}\n\nНастроить день или исключение:`
      : 'Расписание не настроено. Можно настроить все дни сразу или по одному:',
    scheduleDayButtons(PREFIX, rules.length === 0)
  );
}

export function isMasterScheduleCallback(data: string): boolean {
  return data.startsWith(PREFIX + ':');
}

const CANCEL_TEXT = '❌ Отмена';

/** Обычное тире с клавиатуры (-), длинное тире (—) или «нет» — перерыва нет */
function isNoBreakInput(t: string): boolean {
  const s = t.trim();
  return s === '-' || s === '—' || s === '–' || s.toLowerCase() === 'нет';
}

export async function handleMasterScheduleCallback(ctx: Context): Promise<boolean> {
  const cb = ctx.callbackQuery;
  if (!cb || !('data' in cb) || typeof cb.data !== 'string' || !isMasterScheduleCallback(cb.data))
    return false;
  const from = ctx.from;
  if (!from) return false;

  const parts = cb.data.slice((PREFIX + ':').length).split(':');
  const action = parts[0];
  const { masterId } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) {
    await ctx.answerCbQuery('Нет профиля мастера');
    return true;
  }

  if (action === 'all') {
    await ctx.answerCbQuery();
    clearMasterScheduleState(from.id);
    setMasterScheduleState(from.id, {
      step: 'start',
      dayOfWeek: 1,
      allDays: true,
      startTime: null,
      endTime: null,
      slotStepMin: null,
      breakStart: null,
      breakEnd: null,
    });
    await ctx.reply('Одинаковое расписание на все дни (Пн–Сб). Введите время начала, например 09:00 или 9.30:', cancelOnlyKeyboard());
    return true;
  }

  if (action === 'exception') {
    await ctx.answerCbQuery();
    clearScheduleExceptionState(from.id);
    setScheduleExceptionState(from.id, { step: 'date', date: null, isDayOff: null, customStart: null, customEnd: null });
    await ctx.reply('Введите дату (ДД.ММ или ДД.ММ.ГГГГ), например 25.12:', cancelOnlyKeyboard());
    return true;
  }

  if (action !== 'day' || parts[1] === undefined) return false;
  const dayOfWeek = parseInt(parts[1], 10);
  if (dayOfWeek < 0 || dayOfWeek > 6) return false;

  await ctx.answerCbQuery();
  clearMasterScheduleState(from.id);
  setMasterScheduleState(from.id, {
    step: 'start',
    dayOfWeek,
    allDays: false,
    startTime: null,
    endTime: null,
    slotStepMin: null,
    breakStart: null,
    breakEnd: null,
  });
  await ctx.reply(`День: ${DAYS[dayOfWeek]}. Введите время начала работы, например 09:00 или 9.30:`, cancelOnlyKeyboard());
  return true;
}

function saveScheduleRule(
  prisma: Awaited<ReturnType<typeof getPrisma>>,
  masterId: string,
  state: { dayOfWeek: number | null; allDays?: boolean; startTime: string | null; endTime: string | null; slotStepMin: number | null; breakStart: string | null; breakEnd: string | null },
  breakEndValue: string | null
): Promise<void> {
  const days = state.allDays ? [1, 2, 3, 4, 5, 6] : [state.dayOfWeek!];
  return Promise.all(
    days.map((dayOfWeek) =>
      prisma.scheduleRule.upsert({
        where: { masterId_dayOfWeek: { masterId, dayOfWeek } },
        create: {
          masterId,
          dayOfWeek,
          startTime: state.startTime!,
          endTime: state.endTime!,
          slotStepMin: state.slotStepMin!,
          breakStart: state.breakStart ?? null,
          breakEnd: breakEndValue ?? null,
        },
        update: {
          startTime: state.startTime!,
          endTime: state.endTime!,
          slotStepMin: state.slotStepMin!,
          breakStart: state.breakStart ?? null,
          breakEnd: breakEndValue ?? null,
        },
      })
    )
  ).then(() => undefined);
}

export async function handleMasterScheduleText(ctx: Context): Promise<boolean> {
  const from = ctx.from;
  if (!from) return false;
  const text = ctx.message && 'text' in ctx.message ? ctx.message.text?.trim() : '';
  if (text === undefined) return false;

  const prisma = getPrisma();
  const { masterId, role } = await getOrCreateUser(from.id, from.first_name);
  if (!masterId) return false;

  const exState = getScheduleExceptionState(from.id);
  if (exState?.step) {
    if (text === CANCEL_TEXT) {
      clearScheduleExceptionState(from.id);
      await ctx.reply('Отменено.', masterBotMainMenu(isAdminOrOwner(role), isOwner(role)));
      return true;
    }
    if (exState.step === 'date') {
      const date = parseDate(text);
      if (!date) {
        await ctx.reply('Введите дату в формате ДД.ММ или ДД.ММ.ГГГГ.', cancelOnlyKeyboard());
        return true;
      }
      setScheduleExceptionState(from.id, { date: date.toISOString().slice(0, 10), step: 'type' });
      await ctx.reply('Выходной в этот день или другое время? Напишите «выходной» или «время» (и тогда введите ЧЧ:ММ–ЧЧ:ММ):', cancelOnlyKeyboard());
      return true;
    }
    if (exState.step === 'type') {
      const lower = text.toLowerCase();
      if (lower === 'выходной' || lower === 'выходной день') {
        await prisma.scheduleException.upsert({
          where: {
            masterId_date: { masterId, date: new Date(exState.date!) },
          },
          create: { masterId, date: new Date(exState.date!), isDayOff: true },
          update: { isDayOff: true, customStartTime: null, customEndTime: null },
        });
        clearScheduleExceptionState(from.id);
        await ctx.reply(`Выходной на ${exState.date} сохранён.`, masterBotMainMenu(isAdminOrOwner(role), isOwner(role)));
        return true;
      }
      if (lower === 'время') {
        setScheduleExceptionState(from.id, { step: 'custom_start_end' });
        await ctx.reply('Введите время работы в формате начало–конец. Примеры: 10:00–14:00 или 9.30–18.00:', cancelOnlyKeyboard());
        return true;
      }
      const dashParts = text.split('-').map((s) => s.trim());
      if (dashParts.length === 2) {
        const start = normalizeTime(dashParts[0]);
        const end = normalizeTime(dashParts[1]);
        if (start && end) {
          await prisma.scheduleException.upsert({
            where: { masterId_date: { masterId, date: new Date(exState.date!) } },
            create: { masterId, date: new Date(exState.date!), isDayOff: false, customStartTime: start, customEndTime: end },
            update: { isDayOff: false, customStartTime: start, customEndTime: end },
          });
          clearScheduleExceptionState(from.id);
          await ctx.reply(`На ${exState.date} установлено время ${start}–${end}.`, masterBotMainMenu(isAdminOrOwner(role), isOwner(role)));
          return true;
        }
      }
      await ctx.reply('Напишите «выходной» или «время».', cancelOnlyKeyboard());
      return true;
    }
    if (exState.step === 'custom_start_end') {
      const [startRaw, endRaw] = text.split('-').map((s) => s.trim());
      const start = normalizeTime(startRaw);
      const end = normalizeTime(endRaw);
      if (!start || !end) {
        await ctx.reply('Введите время в формате начало–конец (можно с точкой или двоеточием: 9.30–18.00).');
        return true;
      }
      await prisma.scheduleException.upsert({
        where: { masterId_date: { masterId, date: new Date(exState.date!) } },
        create: { masterId, date: new Date(exState.date!), isDayOff: false, customStartTime: start, customEndTime: end },
        update: { isDayOff: false, customStartTime: start, customEndTime: end },
      });
      clearScheduleExceptionState(from.id);
      await ctx.reply(`На ${exState.date} установлено время ${start}–${end}.`, masterBotMainMenu(isAdminOrOwner(role), isOwner(role)));
      return true;
    }
  }

  const state = getMasterScheduleState(from.id);
  if (state?.step && text === CANCEL_TEXT) {
    clearMasterScheduleState(from.id);
    await ctx.reply('Отменено.', masterBotMainMenu(isAdminOrOwner(role), isOwner(role)));
    return true;
  }
  if (!state?.step) return false;

  if (state.step === 'start') {
    const startNorm = normalizeTime(text);
    if (!startNorm) {
      await ctx.reply('Введите время, например 09:00 или 9.30 (двоеточие или точка).', cancelOnlyKeyboard());
      return true;
    }
    setMasterScheduleState(from.id, { startTime: startNorm, step: 'end' });
    await ctx.reply('Введите время окончания работы, например 18:00 или 18.00:', cancelOnlyKeyboard());
    return true;
  }

  if (state.step === 'end') {
    const endNorm = normalizeTime(text);
    if (!endNorm) {
      await ctx.reply('Введите время в формате ЧЧ:ММ или ЧЧ.ММ.', cancelOnlyKeyboard());
      return true;
    }
    setMasterScheduleState(from.id, { endTime: endNorm, step: 'step' });
    await ctx.reply('Введите шаг слота в минутах: 15, 30 или 60 (клиенты будут видеть слоты через этот интервал):', cancelOnlyKeyboard());
    return true;
  }

  if (state.step === 'step') {
    const n = parseInt(text, 10);
    if (![15, 30, 60].includes(n)) {
      await ctx.reply('Укажите 15, 30 или 60.', cancelOnlyKeyboard());
      return true;
    }
    setMasterScheduleState(from.id, { slotStepMin: n, step: 'break_start' });
    await ctx.reply('Введите начало перерыва (например 13:00) или дефис/тире (-) если перерыва нет:', cancelOnlyKeyboard());
    return true;
  }

  if (state.step === 'break_start') {
    if (isNoBreakInput(text)) {
      await saveScheduleRule(prisma, masterId, state, null);
      clearMasterScheduleState(from.id);
      const label = state.allDays ? 'Пн–Сб' : DAYS[state.dayOfWeek!];
      await ctx.reply(`Расписание (${label}) сохранено: ${state.startTime}–${state.endTime}, шаг ${state.slotStepMin} мин.`, masterBotMainMenu(isAdminOrOwner(role), isOwner(role)));
      return true;
    }
    const breakStartNorm = normalizeTime(text);
    if (!breakStartNorm) {
      await ctx.reply('Введите время (ЧЧ:ММ или ЧЧ.ММ) или дефис (-) если перерыва нет.', cancelOnlyKeyboard());
      return true;
    }
    setMasterScheduleState(from.id, { breakStart: breakStartNorm, step: 'break_end' });
    await ctx.reply('Введите конец перерыва, например 14:00:', cancelOnlyKeyboard());
    return true;
  }

  if (state.step === 'break_end') {
    const breakEndNorm = normalizeTime(text);
    if (!breakEndNorm) {
      await ctx.reply('Введите время в формате ЧЧ:ММ или ЧЧ.ММ.', cancelOnlyKeyboard());
      return true;
    }
    await saveScheduleRule(prisma, masterId, state, breakEndNorm);
    clearMasterScheduleState(from.id);
    const label = state.allDays ? 'Пн–Сб' : DAYS[state.dayOfWeek!];
    const breakStr = state.breakStart ? `, перерыв ${state.breakStart}–${breakEndNorm}` : '';
    await ctx.reply(
      `Расписание (${label}) сохранено: ${state.startTime}–${state.endTime}, шаг ${state.slotStepMin} мин${breakStr}.`,
      masterBotMainMenu(isAdminOrOwner(role), isOwner(role))
    );
    return true;
  }

  return false;
}
