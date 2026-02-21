export interface ReminderDecision {
  sendReminder: true;
  requireConfirmation: boolean;
}

export function shouldRequireConfirmation(
  reminderHoursBefore: number,
  confirmationMinCreatedHours: number,
  bookingCreatedAt: Date,
  visitStartAt: Date
): boolean {
  const reminderAt = new Date(visitStartAt);
  reminderAt.setHours(reminderAt.getHours() - reminderHoursBefore);
  const hoursSinceCreation = (reminderAt.getTime() - bookingCreatedAt.getTime()) / (60 * 60 * 1000);
  return hoursSinceCreation >= confirmationMinCreatedHours;
}

export function getReminderPayload(
  reminderHoursBefore: number,
  confirmationMinCreatedHours: number,
  bookingCreatedAt: Date,
  visitStartAt: Date
): ReminderDecision {
  return {
    sendReminder: true,
    requireConfirmation: shouldRequireConfirmation(
      reminderHoursBefore,
      confirmationMinCreatedHours,
      bookingCreatedAt,
      visitStartAt
    ),
  };
}
