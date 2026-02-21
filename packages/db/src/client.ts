import { PrismaClient } from '@prisma/client';

let prisma: PrismaClient | null = null;

export function getPrisma(): PrismaClient {
  if (!prisma) {
    prisma = new PrismaClient();
  }
  return prisma;
}

export function disconnectPrisma(): Promise<void> {
  if (prisma) {
    return prisma.$disconnect();
  }
  return Promise.resolve();
}
