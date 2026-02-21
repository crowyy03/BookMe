import { getPrisma } from '@booking/db';
import type { UserRole } from '@prisma/client';

const OWNER_ID = process.env.OWNER_TELEGRAM_ID?.trim();
const OWNER_CLAIM_SECRET = process.env.OWNER_CLAIM_SECRET?.trim();

export async function getOrCreateUser(telegramId: number, displayName?: string): Promise<{
  userId: string;
  role: UserRole;
  masterId: string | null;
}> {
  const prisma = getPrisma();
  const tid = BigInt(telegramId);
  let user = await prisma.user.findUnique({
    where: { telegramId: tid },
    include: { masterProfile: { select: { id: true } } },
  });
  if (user) {
    if (displayName && user.displayName !== displayName) {
      await prisma.user.update({
        where: { id: user.id },
        data: { displayName },
      });
    }
    return {
      userId: user.id,
      role: user.role,
      masterId: user.masterProfile?.id ?? null,
    };
  }
  const role = OWNER_ID && String(telegramId) === OWNER_ID ? 'OWNER' : 'CLIENT';
  user = await prisma.user.create({
    data: {
      telegramId: tid,
      role,
      displayName: displayName ?? null,
    },
    include: { masterProfile: { select: { id: true } } },
  });
  return {
    userId: user.id,
    role: user.role,
    masterId: user.masterProfile?.id ?? null,
  };
}

export async function claimOwner(telegramId: number, secret: string): Promise<boolean> {
  if (!OWNER_CLAIM_SECRET || secret !== OWNER_CLAIM_SECRET) return false;
  const prisma = getPrisma();
  const tid = BigInt(telegramId);
  await prisma.user.updateMany({
    where: { telegramId: tid },
    data: { role: 'OWNER' },
  });
  const u = await prisma.user.findUnique({ where: { telegramId: tid } });
  return u != null;
}

export function isAdminOrOwner(role: UserRole): boolean {
  return role === 'ADMIN' || role === 'OWNER';
}
