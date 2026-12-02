import { inject, Injectable } from '@angular/core';
import { from, map, Observable } from 'rxjs';
import { PendingExpense } from 'src/app/core/models/simpleshare-db.types';
import { SimpleShareIdbService } from 'src/app/core/services/simpleshare-idb.service';
import { ExpenseListItemDetails } from '../models/expense-list-item.model';

export { PendingExpense } from 'src/app/core/models/simpleshare-db.types';

@Injectable({
  providedIn: 'root',
})
export class ExpenseIdbService {
  private readonly idb = inject(SimpleShareIdbService);
  private readonly expensesStore = 'expenses';
  private readonly pendingExpensesStore = 'pending_expenses';

  saveExpenses(
    groupId: string,
    totalCount: number,
    items: ExpenseListItemDetails[],
  ): Observable<void> {
    return from(
      this.idb.db.put(
        this.expensesStore,
        { items, totalCount, cachedAt: new Date().toISOString() },
        groupId,
      ),
    ).pipe(map(() => void 0));
  }

  getExpenses(
    groupId: string,
  ): Observable<{ items: ExpenseListItemDetails[]; totalCount: number } | null> {
    return from(this.idb.db.get(this.expensesStore, groupId)).pipe(
      map((entry) => (entry ? { items: entry.items, totalCount: entry.totalCount } : null)),
    );
  }

  deleteExpenses(groupId: string): Observable<void> {
    return from(this.idb.db.delete(this.expensesStore, groupId));
  }

  savePendingExpense(expense: PendingExpense): Observable<void> {
    return from(this.saveOwnedPending(expense));
  }

  private async saveOwnedPending(expense: PendingExpense): Promise<void> {
    if (expense.userId !== this.idb.userId) throw new Error('Pending expense owner mismatch');
    const db = this.idb.db;
    const tx = db.transaction(
      ['pending_expenses', 'group_members', 'group_overview'],
      'readwrite',
    );
    const store = tx.objectStore('pending_expenses');
    const previous = await store.get(expense.tempId);
    if (previous && (previous.userId !== expense.userId || previous.attempted)) {
      await tx.done;
      throw new Error('This expense may already have been sent. Retry syncing before editing.');
    }
    const members =
      previous?.members ?? (await tx.objectStore('group_members').get(expense.groupId));
    const group =
      previous?.group ?? (await tx.objectStore('group_overview').get(expense.groupId));
    await store.put({
      ...expense,
      createdAt: previous?.createdAt ?? expense.createdAt,
      members,
      group,
    });
    await tx.done;
  }

  markAttempted(tempId: string): Observable<PendingExpense> {
    const db = this.idb.db;
    const owner = this.idb.userId;
    return from(
      (async () => {
        const tx = db.transaction('pending_expenses', 'readwrite');
        const item = await tx.store.get(tempId);
        if (!item || item.userId !== owner) throw new Error('Pending expense unavailable');
        await tx.store.put({ ...item, attempted: true });
        await tx.done;
        return item;
      })(),
    );
  }

  recordPendingError(tempId: string, lastError: string, rejected = false): Observable<void> {
    return from(this.updatePendingError(tempId, lastError, rejected));
  }

  private async updatePendingError(
    tempId: string,
    lastError: string,
    rejected: boolean,
  ): Promise<void> {
    const tx = this.idb.db.transaction(this.pendingExpensesStore, 'readwrite');
    const pending = await tx.store.get(tempId);
    if (pending && pending.userId === this.idb.userId)
      await tx.store.put({
        ...pending,
        lastError,
        attempted: rejected ? false : pending.attempted,
      });
    await tx.done;
  }

  getPendingExpenses(): Observable<PendingExpense[]> {
    const owner = this.idb.userId;
    return from(this.idb.db.getAll(this.pendingExpensesStore)).pipe(
      map((items) => items.filter((item) => item.userId === owner)),
    );
  }

  getPendingExpense(tempId: string): Observable<PendingExpense | undefined> {
    const owner = this.idb.userId;
    return from(this.idb.db.get(this.pendingExpensesStore, tempId)).pipe(
      map((item) => (item?.userId === owner ? item : undefined)),
    );
  }

  deletePendingExpense(tempId: string): Observable<void> {
    return from(this.idb.db.delete(this.pendingExpensesStore, tempId));
  }
}
