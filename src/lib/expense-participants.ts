import type { Expense } from './types';
import { allocateWon } from './settlement-money';

export type ExpenseParticipantUpdate = {
  id: string;
  updates: Pick<Expense, 'splitAmongIds' | 'customSplits'>;
};

export type RemoveParticipantsResult =
  | { success: true; updates: ExpenseParticipantUpdate[] }
  | { success: false; error: string };

/**
 * Takes people removed from a meeting out of its expenses.
 * - Equal splits: the removed person is dropped, so the rest share the same total.
 * - Custom splits: the removed person's amount is spread over the remaining people
 *   in proportion to their current amounts, keeping the expense total unchanged.
 * A removed payer, or an expense that would have nobody left, cannot be fixed
 * automatically and is reported instead.
 */
export function removeParticipantsFromExpenses(
  expenses: readonly Expense[],
  removedRefs: ReadonlySet<string>,
  nameOf: (ref: string) => string = ref => ref,
): RemoveParticipantsResult {
  if (!removedRefs.size) return { success: true, updates: [] };
  const updates: ExpenseParticipantUpdate[] = [];
  for (const expense of expenses) {
    const label = `'${expense.description}'`;
    if (removedRefs.has(expense.paidById)) {
      return { success: false, error: `${nameOf(expense.paidById)}님이 결제한 지출 ${label}이 있어 제거할 수 없습니다. 지출의 결제자를 먼저 바꿔주세요.` };
    }
    const splitAmongIds = expense.splitAmongIds || [];
    const customSplits = expense.customSplits || [];
    const touchesEqual = splitAmongIds.some(id => removedRefs.has(id));
    const touchesCustom = customSplits.some(split => removedRefs.has(split.friendId));
    if (!touchesEqual && !touchesCustom) continue;

    const next: ExpenseParticipantUpdate['updates'] = {};
    if (touchesEqual) next.splitAmongIds = splitAmongIds.filter(id => !removedRefs.has(id));
    if (touchesCustom) {
      const remaining = customSplits.filter(split => !removedRefs.has(split.friendId));
      if (remaining.length) {
        const total = customSplits.reduce((sum, split) => sum + split.amount, 0);
        const allocation = allocateWon(total, Object.fromEntries(remaining.map(split => [split.friendId, split.amount])));
        next.customSplits = remaining.map(split => ({ friendId: split.friendId, amount: allocation[split.friendId] ?? 0 }));
      } else {
        next.customSplits = [];
      }
    }
    const activeIds = expense.splitType === 'custom' ? next.customSplits ?? customSplits : next.splitAmongIds ?? splitAmongIds;
    if (!activeIds.length) {
      return { success: false, error: `지출 ${label}에 남는 분배 대상이 없습니다. 해당 지출을 먼저 수정하거나 삭제해주세요.` };
    }
    updates.push({ id: expense.id, updates: next });
  }
  return { success: true, updates };
}
