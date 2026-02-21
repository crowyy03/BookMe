import type { PrismaClient } from '@booking/db';
import type { RetentionStep } from '@prisma/client';
import { getRetentionSettings } from './settings.js';

const STEP_ORDER: RetentionStep[] = ['FOLLOWUP_1', 'N1', 'N2', 'M1', 'M2'];

export function getNextStep(current: RetentionStep): RetentionStep | null {
  const i = STEP_ORDER.indexOf(current);
  return i >= 0 && i < STEP_ORDER.length - 1 ? STEP_ORDER[i + 1]! : null;
}

export function getPlannedAtForStep(
  doneAt: Date,
  step: RetentionStep,
  settings: { followupDelayMin: number; n1Days: number; n2Days: number; m1Days: number; m2Days: number }
): Date {
  const d = new Date(doneAt);
  switch (step) {
    case 'FOLLOWUP_1':
      d.setMinutes(d.getMinutes() + settings.followupDelayMin);
      return d;
    case 'N1':
      d.setDate(d.getDate() + settings.n1Days);
      return d;
    case 'N2':
      d.setDate(d.getDate() + settings.n2Days);
      return d;
    case 'M1':
      d.setDate(d.getDate() + settings.m1Days);
      return d;
    case 'M2':
      d.setDate(d.getDate() + settings.m2Days);
      return d;
    default:
      return d;
  }
}

export async function scheduleRetentionChain(
  prisma: PrismaClient,
  bookingId: string,
  doneAt: Date,
  envOverrides?: Parameters<typeof getRetentionSettings>[1]
): Promise<void> {
  const settings = await getRetentionSettings(prisma, envOverrides);
  let step: RetentionStep | null = 'FOLLOWUP_1';
  while (step) {
    const plannedAt = getPlannedAtForStep(doneAt, step, settings);
    await prisma.retentionEvent.create({
      data: { bookingId, step, plannedAt },
    });
    step = getNextStep(step);
  }
}
