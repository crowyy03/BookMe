import type { PrismaClient } from '@booking/db';

export interface TimeSlot {
  start: Date;
  end: Date;
  label: string;
}

function parseTime(t: string): number {
  const normalized = t.trim().replace('.', ':');
  const [h, m] = normalized.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function timeToDate(base: Date, minutes: number): Date {
  const d = new Date(base);
  d.setHours(0, 0, 0, 0);
  d.setMinutes(d.getMinutes() + minutes);
  return d;
}

function addMinutes(d: Date, min: number): Date {
  const out = new Date(d);
  out.setMinutes(out.getMinutes() + min);
  return out;
}

export async function getAvailableSlots(
  prisma: PrismaClient,
  masterId: string,
  serviceDurationMin: number,
  date: Date,
  excludeBookingId?: string
): Promise<TimeSlot[]> {
  const dayOfWeek = date.getDay();
  const dateStr = date.toISOString().slice(0, 10);

  const exception = await prisma.scheduleException.findUnique({
    where: {
      masterId_date: { masterId, date: new Date(dateStr) },
    },
  });
  if (exception?.isDayOff) return [];

  const rules = await prisma.scheduleRule.findMany({
    where: { masterId, dayOfWeek, isActive: true },
  });
  if (rules.length === 0) return [];

  let startMin: number;
  let endMin: number;
  let slotStep: number;
  let breakStart: number | null = null;
  let breakEnd: number | null = null;

  // Сетка слотов — как настроил мастер (шаг из расписания). Длительность услуги только для проверки
  // «влезает ли слот» и для отсечения пересечений с существующими записями.
  if (exception?.customStartTime != null && exception?.customEndTime != null) {
    startMin = parseTime(exception.customStartTime);
    endMin = parseTime(exception.customEndTime);
    const r = rules[0];
    slotStep = r.slotStepMin;
    if (r.breakStart && r.breakEnd) {
      breakStart = parseTime(r.breakStart);
      breakEnd = parseTime(r.breakEnd);
    }
  } else {
    const r = rules[0];
    startMin = parseTime(r.startTime);
    endMin = parseTime(r.endTime);
    slotStep = r.slotStepMin;
    if (r.breakStart && r.breakEnd) {
      breakStart = parseTime(r.breakStart);
      breakEnd = parseTime(r.breakEnd);
    }
  }

  const base = new Date(dateStr);
  const slots: TimeSlot[] = [];
  for (let t = startMin; t + serviceDurationMin <= endMin; t += slotStep) {
    if (breakStart != null && breakEnd != null && t < breakEnd && t + serviceDurationMin > breakStart) {
      continue;
    }
    const start = timeToDate(base, t);
    const end = addMinutes(start, serviceDurationMin);
    if (end.getTime() > timeToDate(base, endMin).getTime()) continue;
    slots.push({
      start,
      end,
      label: start.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
    });
  }

  const existingBookings = await prisma.booking.findMany({
    where: {
      masterId,
      startAt: { gte: timeToDate(base, startMin), lt: timeToDate(base, endMin) },
      status: { in: ['CREATED', 'RESCHEDULED'] },
      ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
    },
    select: { startAt: true, endAt: true },
  });

  return slots.filter((slot) => {
    return !existingBookings.some(
      (b) =>
        (slot.start.getTime() >= b.startAt.getTime() && slot.start.getTime() < b.endAt.getTime()) ||
        (slot.end.getTime() > b.startAt.getTime() && slot.end.getTime() <= b.endAt.getTime()) ||
        (slot.start.getTime() <= b.startAt.getTime() && slot.end.getTime() >= b.endAt.getTime())
    );
  });
}

export function formatSlotLabel(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(-2)}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${day}, ${time}`;
}
