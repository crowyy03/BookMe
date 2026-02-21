import type { PrismaClient } from '@booking/db';

type PrismaLike = Pick<PrismaClient, 'idempotencyKey' | 'booking'>;
type BookingWithServices = Awaited<
  ReturnType<PrismaClient['booking']['findMany']>
>[number] & { bookingServices?: { serviceId: string }[] };

const PREFIX = 'create_booking:';

export function buildBookingIdempotencyKey(
  clientUserId: string,
  masterId: string,
  serviceIdOrIds: string | string[],
  startAt: Date
): string {
  const servicePart = Array.isArray(serviceIdOrIds)
    ? [...serviceIdOrIds].sort().join(',')
    : serviceIdOrIds;
  return `${PREFIX}${clientUserId}:${masterId}:${servicePart}:${startAt.getTime()}`;
}

export async function withIdempotency(
  prisma: Pick<PrismaClient, 'idempotencyKey'>,
  key: string,
  fn: () => Promise<{ bookingId: string }>
): Promise<{ bookingId: string; existing: boolean }> {
  const existing = await prisma.idempotencyKey.findUnique({ where: { key } });
  if (existing) {
    return { bookingId: '', existing: true };
  }
  const result = await fn();
  await prisma.idempotencyKey.create({ data: { key } });
  return { bookingId: result.bookingId, existing: false };
}

export async function findExistingBookingByKey(
  prisma: PrismaLike,
  key: string
): Promise<string | null> {
  if (!key.startsWith(PREFIX)) return null;
  const rest = key.slice(PREFIX.length);
  const lastColon = rest.lastIndexOf(':');
  if (lastColon === -1) return null;
  const startAtMs = rest.slice(lastColon + 1);
  const before = rest.slice(0, lastColon);
  const [clientUserId, masterId, servicePart] = before.split(':');
  if (!clientUserId || !masterId || !servicePart) return null;
  const startAt = new Date(Number(startAtMs));
  const serviceIds = servicePart.includes(',') ? servicePart.split(',') : [servicePart];
  const bookings = await prisma.booking.findMany({
    where: {
      clientUserId,
      masterId,
      startAt,
      status: { in: ['CREATED', 'RESCHEDULED'] },
    },
    include: { bookingServices: { orderBy: { order: 'asc' }, select: { serviceId: true } } },
    orderBy: { createdAt: 'desc' },
  });
  for (const b of bookings as BookingWithServices[]) {
    const bidServiceIds =
      b.bookingServices?.length ? b.bookingServices.map((bs) => bs.serviceId) : [b.serviceId];
    if (
      bidServiceIds.length === serviceIds.length &&
      [...bidServiceIds].sort().join(',') === [...serviceIds].sort().join(',')
    ) {
      return b.id;
    }
  }
  if (serviceIds.length === 1) {
    const b = await prisma.booking.findFirst({
      where: {
        clientUserId,
        masterId,
        serviceId: serviceIds[0],
        startAt,
        status: { in: ['CREATED', 'RESCHEDULED'] },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    return b?.id ?? null;
  }
  return null;
}
