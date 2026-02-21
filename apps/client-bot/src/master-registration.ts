/** When set, next text message from this user is treated as master public name */
const awaitingMasterName = new Map<number, boolean>();

export function setAwaitingMasterName(telegramId: number): void {
  awaitingMasterName.set(telegramId, true);
}

export function isAwaitingMasterName(telegramId: number): boolean {
  return awaitingMasterName.get(telegramId) ?? false;
}

export function clearAwaitingMasterName(telegramId: number): void {
  awaitingMasterName.delete(telegramId);
}
