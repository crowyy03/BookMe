import type { PrismaClient } from '@booking/db';
import {
  buildBookingIdempotencyKey,
  findExistingBookingByKey,
  withIdempotency,
} from './idempotency.js';
import type { TimeSlot } from './slots.js';
import { getAvailableSlots } from './slots.js';

type PrismaLike = Pick<PrismaClient, 'booking' | 'bookingService' | 'service'>;

export class BookingOverlapError extends Error {
  constructor() {
    super('Выбранное время занято. Выберите другой слот.');
    this.name = 'BookingOverlapError';
  }
}

async function checkNoOverlap(
  prisma: PrismaLike,
  masterId: string,
  startAt: Date,
  endAt: Date,
  excludeBookingId?: string
): Promise<void> {
  const overlapping = await prisma.booking.findFirst({
    where: {
      masterId,
      status: { in: ['CREATED', 'RESCHEDULED'] },
      ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
      OR: [
        {
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
      ],
    },
  });
  if (overlapping) throw new BookingOverlapError();
}

export async function createBooking(
  prisma: PrismaClient,
  params: {
    clientUserId: string;
    masterId: string;
    branchId: string | null;
    /** Одна услуга (как раньше) или несколько — длительность и слот считаются по сумме */
    serviceIds: string[];
    startAt: Date;
    idempotencyKey?: string;
  }
): Promise<{ bookingId: string; existing: boolean }> {
  const serviceIds = params.serviceIds;
  if (serviceIds.length === 0) throw new Error('createBooking: serviceIds required');
  const key =
    params.idempotencyKey ??
    buildBookingIdempotencyKey(
      params.clientUserId,
      params.masterId,
      serviceIds,
      params.startAt
    );

  const existingId = await findExistingBookingByKey(prisma, key);
  if (existingId) return { bookingId: existingId, existing: true };

  const services = await prisma.service.findMany({
    where: { id: { in: serviceIds } },
    select: { id: true, durationMin: true },
  });
  if (services.length !== serviceIds.length) {
    throw new Error('Одна или несколько услуг недоступны. Обновите выбор и попробуйте снова.');
  }
  const totalMin = services.reduce((sum, s) => sum + s.durationMin, 0);
  const endAt = new Date(params.startAt.getTime() + totalMin * 60 * 1000);

  return prisma.$transaction(async (tx) => {
    await checkNoOverlap(tx, params.masterId, params.startAt, endAt);
    const result = await withIdempotency(
      tx,
      key,
      async () => {
        const booking = await tx.booking.create({
          data: {
            clientUserId: params.clientUserId,
            masterId: params.masterId,
            branchId: params.branchId,
            serviceId: serviceIds[0]!,
            startAt: params.startAt,
            endAt,
          },
          select: { id: true },
        });
        await tx.bookingService.createMany({
          data: serviceIds.map((serviceId, order) => ({
            bookingId: booking.id,
            serviceId,
            order,
          })),
        });
        return { bookingId: booking.id };
      }
    );
    return result;
  });
}

export async function rescheduleBooking(
  prisma: PrismaClient,
  bookingId: string,
  newStartAt: Date,
  newEndAt: Date
): Promise<void> {
  const booking = await prisma.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: { masterId: true, status: true },
  });
  if (booking.status !== 'CREATED' && booking.status !== 'RESCHEDULED') {
    throw new Error('Запись нельзя перенести');
  }
  await prisma.$transaction(async (tx) => {
    await checkNoOverlap(tx, booking.masterId, newStartAt, newEndAt, bookingId);
    await tx.booking.update({
      where: { id: bookingId },
      data: { startAt: newStartAt, endAt: newEndAt, status: 'RESCHEDULED' },
    });
  });
}

export async function cancelByClient(prisma: PrismaClient, bookingId: string): Promise<void> {
  await prisma.booking.update({
    where: { id: bookingId },
    data: { status: 'CANCELLED_BY_CLIENT' },
  });
}

export async function confirmVisit(prisma: PrismaClient, bookingId: string): Promise<void> {
  await prisma.booking.update({
    where: { id: bookingId },
    data: { confirmationStatus: 'CONFIRMED' },
  });
}

export async function declineVisit(prisma: PrismaClient, bookingId: string): Promise<void> {
  await prisma.booking.update({
    where: { id: bookingId },
    data: { confirmationStatus: 'DECLINED', status: 'CANCELLED_BY_CLIENT' },
  });
}

export async function markDone(prisma: PrismaClient, bookingId: string): Promise<void> {
  await prisma.booking.update({
    where: { id: bookingId },
    data: { status: 'DONE' },
  });
}

export async function markNoShow(prisma: PrismaClient, bookingId: string): Promise<void> {
  await prisma.booking.update({
    where: { id: bookingId },
    data: { status: 'NO_SHOW' },
  });
}

export async function getSlotsForReschedule(
  prisma: PrismaClient,
  masterId: string,
  serviceDurationMin: number,
  date: Date,
  excludeBookingId: string
): Promise<TimeSlot[]> {
  return getAvailableSlots(prisma, masterId, serviceDurationMin, date, excludeBookingId);
}
