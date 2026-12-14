import { describe } from 'node:test';

/**
 * Security Rules Verification Matrix ("Dirty Dozen" Payloads)
 * Intended for validation against @firebase/rules-unit-testing when running the Firebase Emulator.
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated read on birthdays', path: 'birthdays/b1', auth: null, op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user birthday read', path: 'birthdays/b1', auth: 'userB', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Unscoped birthdays list query', path: 'birthdays', auth: 'userB', op: 'list', expected: 'PERMISSION_DENIED' },
  { name: 'Users collection enumeration', path: 'users', auth: 'userA', op: 'list', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user PII profile read', path: 'users/userA', auth: 'userB', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Identity spoofing on create', path: 'birthdays/b2', auth: 'userB', payload: { ownerId: 'userA' }, expected: 'PERMISSION_DENIED' },
  { name: 'Shadow ghost field injection', path: 'birthdays/b2', auth: 'userA', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Owner hijack on update', path: 'birthdays/b1', auth: 'userA', payload: { ownerId: 'userB' }, expected: 'PERMISSION_DENIED' },
  { name: 'Timestamp spoofing on update', path: 'birthdays/b1', auth: 'userA', payload: { updatedAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'Invalid path ID poisoning', path: 'birthdays/bad$id!', auth: 'userA', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Value poisoning (>1000 notes / month 13)', path: 'birthdays/b1', auth: 'userA', payload: { birthMonth: 13 }, expected: 'PERMISSION_DENIED' },
  { name: 'Unbounded or invalid schedule array', path: 'birthdays/b3', auth: 'userA', payload: { reminderSchedules: ['invalid_schedule'] }, expected: 'PERMISSION_DENIED' },
];

void describe;
