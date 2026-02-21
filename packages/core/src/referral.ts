import type { PrismaClient } from '@booking/db';
import { randomBytes } from 'node:crypto';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

function base62Encode(bytes: Buffer): string {
  let n = 0;
  for (let i = 0; i < bytes.length; i++) n = n * 256 + bytes[i];
  let s = '';
  while (n > 0) {
    s = BASE62[n % 62] + s;
    n = Math.floor(n / 62);
  }
  return s || BASE62[0];
}

function generateId14(): string {
  const bytes = randomBytes(9);
  let s = base62Encode(bytes);
  while (s.length < 14) s = BASE62[Math.floor(Math.random() * 62)] + s;
  return s.slice(0, 14);
}

export const REF_PREFIX = 'ref_';

export function parseRefCode(startPayload: string): string | null {
  if (!startPayload.startsWith(REF_PREFIX)) return null;
  const code = startPayload.slice(REF_PREFIX.length).trim();
  return code.length >= 12 && code.length <= 16 ? code : null;
}

export function generateRefCode(): string {
  return generateId14();
}

export async function resolveRefCode(
  prisma: PrismaClient,
  code: string
): Promise<{ masterId: string } | null> {
  const link = await prisma.referralLink.findFirst({
    where: { code, isActive: true },
    include: { master: { select: { id: true, isActive: true } } },
  });
  if (!link?.master?.isActive) return null;
  await prisma.referralLink.update({
    where: { id: link.id },
    data: {
      lastUsedAt: new Date(),
      usageCount: { increment: 1 },
    },
  });
  return { masterId: link.master.id };
}

export async function setClientCurrentMaster(
  prisma: PrismaClient,
  clientUserId: string,
  masterId: string
): Promise<void> {
  await prisma.clientContext.upsert({
    where: { clientUserId },
    create: { clientUserId, currentMasterId: masterId },
    update: { currentMasterId: masterId },
  });
}

export async function getClientCurrentMaster(
  prisma: PrismaClient,
  clientUserId: string
): Promise<string | null> {
  const ctx = await prisma.clientContext.findUnique({
    where: { clientUserId },
    select: { currentMasterId: true },
  });
  return ctx?.currentMasterId ?? null;
}

export async function clearClientCurrentMaster(
  prisma: PrismaClient,
  clientUserId: string
): Promise<void> {
  await prisma.clientContext.updateMany({
    where: { clientUserId },
    data: { currentMasterId: null },
  });
}

export async function getOrCreateReferralLink(
  prisma: PrismaClient,
  masterId: string
): Promise<{ code: string }> {
  const existing = await prisma.referralLink.findFirst({
    where: { masterId, isActive: true },
    select: { code: true },
  });
  if (existing) return { code: existing.code };
  const code = generateRefCode();
  await prisma.referralLink.create({
    data: { code, masterId },
  });
  return { code };
}
