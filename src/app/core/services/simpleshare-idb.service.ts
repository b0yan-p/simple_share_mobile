import { inject, Injectable } from '@angular/core';
import { IDBPDatabase, openDB } from 'idb';
import { defer, from, Observable, Subject } from 'rxjs';
import { SimpleShareDB } from '../models/simpleshare-db.types';
import { TokenStorageService } from '../../auth/services/token-storage.service';

@Injectable({ providedIn: 'root' })
export class SimpleShareIdbService {
  private readonly session = inject(TokenStorageService);
  private connection?: IDBPDatabase<SimpleShareDB>;
  private owner?: string;
  private opening?: Promise<void>;
  readonly ended = new Subject<void>();
  blocked = false;

  get userId(): string {
    const id = this.session.user()?.id;
    if (this.blocked || !id || !this.session.isAuthenticated())
      throw new Error('Session unavailable');
    return id;
  }

  get db(): IDBPDatabase<SimpleShareDB> {
    if (!this.connection || this.owner !== this.userId)
      throw new Error('User database unavailable');
    return this.connection;
  }

  initialize(): Observable<void> {
    return defer(() => from(this.open()));
  }

  private async open(): Promise<void> {
    if (!this.session.isAuthenticated() || !this.session.user()?.id || this.blocked) return;
    if (this.opening) return this.opening;
    const owner = this.userId;
    if (this.connection && this.owner === owner) return;
    this.opening = (async () => {
      this.connection?.close();
      const db = await openDB<SimpleShareDB>(
        `simpleshare-user-${encodeURIComponent(owner)}`,
        1,
        {
          upgrade(db) {
            for (const name of [
              'expenses',
              'pending_expenses',
              'group_members',
              'groups',
              'group_overview',
            ] as const) {
              if (name === 'pending_expenses')
                db.createObjectStore(name, { keyPath: 'tempId' });
              else db.createObjectStore(name);
            }
          },
        },
      );
      if (this.blocked || this.session.user()?.id !== owner) {
        db.close();
        return;
      }
      this.connection = db;
      this.owner = owner;
    })();
    try {
      await this.opening;
    } finally {
      this.opening = undefined;
    }
  }

  async lockAndClearCache(): Promise<void> {
    this.blocked = true;
    this.ended.next();
    await this.opening;
    const db = this.connection;
    this.connection = undefined;
    if (!db) return;
    try {
      const tx = db.transaction(
        ['expenses', 'groups', 'group_members', 'group_overview'],
        'readwrite',
      );
      await Promise.all([...tx.objectStoreNames].map((name) => tx.objectStore(name).clear()));
      await tx.done;
    } finally {
      db.close();
    }
  }
}
