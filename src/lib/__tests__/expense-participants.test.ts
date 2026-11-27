import { describe, expect, it } from 'vitest';
import { removeParticipantsFromExpenses } from '../expense-participants';
import type { Expense } from '../types';

const base = { meetingId: 'm', createdAt: new Date(), description: '식사' };
const equal = (id: string, paidById: string, splitAmongIds: string[]): Expense =>
  ({ ...base, id, totalAmount: 30000, paidById, splitType: 'equally', splitAmongIds });
const custom = (id: string, paidById: string, customSplits: { friendId: string; amount: number }[]): Expense =>
  ({ ...base, id, totalAmount: customSplits.reduce((sum, split) => sum + split.amount, 0), paidById, splitType: 'custom', customSplits });

describe('removeParticipantsFromExpenses', () => {
  it('drops the removed person from equal splits and leaves other expenses alone', () => {
    const result = removeParticipantsFromExpenses([equal('a', 'p1', ['p1', 'p2', 'p3']), equal('b', 'p1', ['p1', 'p2'])], new Set(['p3']));
    expect(result).toEqual({ success: true, updates: [{ id: 'a', updates: { splitAmongIds: ['p1', 'p2'] } }] });
  });

  it('spreads a removed custom share over the rest and keeps the total', () => {
    const result = removeParticipantsFromExpenses([custom('a', 'p1', [{ friendId: 'p1', amount: 10000 }, { friendId: 'p2', amount: 10000 }, { friendId: 'p3', amount: 10001 }])], new Set(['p3']));
    if (!result.success) throw new Error(result.error);
    const splits = result.updates[0].updates.customSplits!;
    expect(splits.map(split => split.friendId)).toEqual(['p1', 'p2']);
    expect(splits.reduce((sum, split) => sum + split.amount, 0)).toBe(30001);
  });

  it('refuses when the removed person paid', () => {
    const result = removeParticipantsFromExpenses([equal('a', 'p3', ['p1', 'p3'])], new Set(['p3']), () => '홍길동');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain('홍길동');
  });

  it('refuses when nobody would be left to share the expense', () => {
    expect(removeParticipantsFromExpenses([equal('a', 'p1', ['p3'])], new Set(['p3'])).success).toBe(false);
  });
});
