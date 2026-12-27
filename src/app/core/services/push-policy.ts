export type Notice = Record<
  'notificationId' | 'account' | 'version' | 'groupId' | 'expenseId' | 'destination' | 'type',
  string
>;
const guid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function validNotice(n: Notice) {
  return (
    n.version === '1' &&
    guid.test(n.notificationId) &&
    guid.test(n.account) &&
    guid.test(n.groupId) &&
    ['detail', 'balance', 'expenses', 'groups', 'members'].includes(n.destination) &&
    (n.destination !== 'detail' || guid.test(n.expenseId))
  );
}

export function permission<T extends string>(state: T, decided: boolean) {
  return state === 'Not enabled' && decided ? 'Disabled' : state;
}
export function installationId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (v, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + v.toString(16).padStart(2, '0'),
  ).join('');
}
