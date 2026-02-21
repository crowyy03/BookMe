import type { PrismaClient } from '@booking/db';

const DEFAULTS: Record<string, string> = {
  FOLLOWUP_DELAY_MIN: '60',
  RETENTION_N1_DAYS: '7',
  RETENTION_N2_DAYS: '21',
  RETENTION_M1_DAYS: '35',
  RETENTION_M2_DAYS: '60',
  DEFAULT_SLOT_STEP_MIN: '15',
  REMINDER_HOURS_BEFORE: '3',
  CONFIRMATION_MIN_CREATED_HOURS: '6',
};

export async function getSetting(
  prisma: PrismaClient,
  key: string,
  envOverride?: string
): Promise<string> {
  if (envOverride !== undefined && envOverride !== '') return envOverride;
  const row = await prisma.settings.findUnique({ where: { key }, select: { value: true } });
  if (row) return row.value;
  return DEFAULTS[key] ?? '';
}

export async function setSetting(prisma: PrismaClient, key: string, value: string): Promise<void> {
  await prisma.settings.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

export async function getRetentionSettings(
  prisma: PrismaClient,
  env: {
    FOLLOWUP_DELAY_MIN?: string;
    RETENTION_N1_DAYS?: string;
    RETENTION_N2_DAYS?: string;
    RETENTION_M1_DAYS?: string;
    RETENTION_M2_DAYS?: string;
  } = {}
): Promise<{
  followupDelayMin: number;
  n1Days: number;
  n2Days: number;
  m1Days: number;
  m2Days: number;
}> {
  const [followupDelayMin, n1, n2, m1, m2] = await Promise.all([
    getSetting(prisma, 'FOLLOWUP_DELAY_MIN', env.FOLLOWUP_DELAY_MIN),
    getSetting(prisma, 'RETENTION_N1_DAYS', env.RETENTION_N1_DAYS),
    getSetting(prisma, 'RETENTION_N2_DAYS', env.RETENTION_N2_DAYS),
    getSetting(prisma, 'RETENTION_M1_DAYS', env.RETENTION_M1_DAYS),
    getSetting(prisma, 'RETENTION_M2_DAYS', env.RETENTION_M2_DAYS),
  ]);
  return {
    followupDelayMin: Math.max(30, parseInt(followupDelayMin, 10) || 60),
    n1Days: Math.max(1, parseInt(n1, 10) || 7),
    n2Days: Math.max(1, parseInt(n2, 10) || 21),
    m1Days: Math.max(1, parseInt(m1, 10) || 35),
    m2Days: Math.max(1, parseInt(m2, 10) || 60),
  };
}
