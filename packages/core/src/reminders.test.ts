import {
  shouldRequireConfirmation,
  getReminderPayload,
} from './reminders.js';

describe('reminders', () => {
  const reminderHoursBefore = 3;
  const confirmationMinCreatedHours = 6;

  it('requireConfirmation: true when booking created >= 6h before reminder time', () => {
    const visitStart = new Date('2025-02-22T15:00:00Z');
    const reminderAt = new Date(visitStart);
    reminderAt.setHours(reminderAt.getHours() - reminderHoursBefore);
    const bookingCreatedAt = new Date(reminderAt);
    bookingCreatedAt.setHours(bookingCreatedAt.getHours() - confirmationMinCreatedHours);
    expect(
      shouldRequireConfirmation(
        reminderHoursBefore,
        confirmationMinCreatedHours,
        bookingCreatedAt,
        visitStart
      )
    ).toBe(true);
  });

  it('requireConfirmation: false when booking created < 6h before reminder time', () => {
    const visitStart = new Date('2025-02-22T15:00:00Z');
    const reminderAt = new Date(visitStart);
    reminderAt.setHours(reminderAt.getHours() - reminderHoursBefore);
    const bookingCreatedAt = new Date(reminderAt);
    bookingCreatedAt.setHours(bookingCreatedAt.getHours() - 2);
    expect(
      shouldRequireConfirmation(
        reminderHoursBefore,
        confirmationMinCreatedHours,
        bookingCreatedAt,
        visitStart
      )
    ).toBe(false);
  });

  it('getReminderPayload returns requireConfirmation accordingly', () => {
    const visitStart = new Date('2025-02-22T15:00:00Z');
    const createdLongAgo = new Date('2025-02-22T05:00:00Z');
    const payload1 = getReminderPayload(
      reminderHoursBefore,
      confirmationMinCreatedHours,
      createdLongAgo,
      visitStart
    );
    expect(payload1.sendReminder).toBe(true);
    expect(payload1.requireConfirmation).toBe(true);

    const createdRecently = new Date('2025-02-22T11:30:00Z');
    const payload2 = getReminderPayload(
      reminderHoursBefore,
      confirmationMinCreatedHours,
      createdRecently,
      visitStart
    );
    expect(payload2.sendReminder).toBe(true);
    expect(payload2.requireConfirmation).toBe(false);
  });
});
