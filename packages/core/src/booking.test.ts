import { PrismaClient } from '@booking/db';
import { createBooking, rescheduleBooking, BookingOverlapError } from './booking.js';
import { getAvailableSlots } from './slots.js';

const hasDb = !!process.env.DATABASE_URL;
const prisma = hasDb ? new PrismaClient() : null;

describe('booking (integration)', () => {
  let clientUserId: string;
  let masterId: string;
  let serviceId: string;
  let branchId: string | null = null;

  beforeAll(async () => {
    if (!prisma) return;
    const user = await prisma.user.upsert({
      where: { telegramId: BigInt(999900001) },
      create: { telegramId: BigInt(999900001), role: 'CLIENT' },
      update: {},
    });
    clientUserId = user.id;
    const branch = await prisma.branch.findFirst();
    if (branch) branchId = branch.id;
    let master = await prisma!.master.findFirst({ where: { isActive: true } });
    if (!master) {
      const masterUser = await prisma!.user.upsert({
        where: { telegramId: BigInt(999900002) },
        create: { telegramId: BigInt(999900002), role: 'MASTER' },
        update: {},
      });
      master = await prisma!.master.create({
        data: { userId: masterUser.id, publicName: 'Test Master', branchId },
      });
    }
    masterId = master.id;
    let service = await prisma!.service.findFirst({ where: { isActive: true } });
    if (!service) {
      service = await prisma!.service.create({
        data: {
          title: 'Test Service',
          durationMin: 30,
          price: 500,
          scope: 'MASTER',
          masterId,
        },
      });
    }
    serviceId = service.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.booking.deleteMany({ where: { clientUserId } });
    await prisma.idempotencyKey.deleteMany({ where: { key: { contains: '999900001' } } });
    await prisma.$disconnect();
  });

  it('createBooking is idempotent: second submit returns existing and does not create duplicate', async () => {
    if (!prisma) return;
    const startAt = new Date();
    startAt.setDate(startAt.getDate() + 1);
    startAt.setHours(14, 0, 0, 0);

    const first = await createBooking(prisma!, {
      clientUserId,
      masterId,
      branchId,
      serviceIds: [serviceId],
      startAt,
    });
    expect(first.existing).toBe(false);
    expect(first.bookingId).toBeTruthy();

    const second = await createBooking(prisma!, {
      clientUserId,
      masterId,
      branchId,
      serviceIds: [serviceId],
      startAt,
    });
    expect(second.existing).toBe(true);

    const count = await prisma!.booking.count({
      where: { clientUserId, masterId, serviceId, startAt },
    });
    expect(count).toBe(1);
  });

  it('slots: after creating booking, that slot is not available', async () => {
    if (!prisma) return;
    const date = new Date();
    date.setDate(date.getDate() + 2);
    date.setHours(0, 0, 0, 0);
    const service = await prisma!.service.findUniqueOrThrow({ where: { id: serviceId } });
    const slotsBefore = await getAvailableSlots(prisma!, masterId, service.durationMin, date);
    const startAt = slotsBefore[0]?.start;
    if (!startAt) return;
    await createBooking(prisma!, {
      clientUserId,
      masterId,
      branchId,
      serviceIds: [serviceId],
      startAt,
    });
    const slotsAfter = await getAvailableSlots(prisma!, masterId, service.durationMin, date);
    expect(slotsAfter.some((s) => s.start.getTime() === startAt.getTime())).toBe(false);
  });

  it('reschedule: does not allow overlapping time', async () => {
    if (!prisma) return;
    const date = new Date();
    date.setDate(date.getDate() + 3);
    date.setHours(0, 0, 0, 0);
    const service = await prisma!.service.findUniqueOrThrow({ where: { id: serviceId } });
    const slots = await getAvailableSlots(prisma!, masterId, service.durationMin, date);
    const startAt = slots[0]?.start;
    if (!startAt) return;
    const { bookingId } = await createBooking(prisma!, {
      clientUserId,
      masterId,
      branchId,
      serviceIds: [serviceId],
      startAt,
    });
    const endAt = new Date(startAt.getTime() + service.durationMin * 60 * 1000);
    await expect(
      rescheduleBooking(prisma!, bookingId, startAt, endAt)
    ).rejects.toThrow(BookingOverlapError);
  });
});
