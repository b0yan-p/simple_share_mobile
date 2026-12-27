import { describe, it, expect } from 'vitest';
import { installationId, validNotice, permission } from './push-policy';

describe('Push policy', () => {
  it('requires known destinations and valid resource identifiers', () => {
    const n = {
      version: '1',
      notificationId: installationId(),
      groupId: installationId(),
      account: installationId(),
      expenseId: installationId(),
      type: 'ExpenseCreated',
      destination: 'detail',
    };
    expect(validNotice(n)).toBe(true);
    expect(validNotice({ ...n, version: '2' })).toBe(false);
    expect(validNotice({ ...n, destination: 'https://example.com' })).toBe(false);
    expect(validNotice({ ...n, expenseId: '../settings' })).toBe(false);
    expect(validNotice({ ...n, destination: 'groups', expenseId: '' })).toBe(true);
  });
  it('never re-prompts after ambiguous denial and follows settings', () => {
    expect(permission('Not enabled', false)).toBe('Not enabled');
    expect(permission('Not enabled', true)).toBe('Disabled');
    expect(permission('Enabled', true)).toBe('Enabled');
    expect(permission('Disabled', false)).toBe('Disabled');
  });
});
