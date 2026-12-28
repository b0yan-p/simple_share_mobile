import { Injectable, signal } from '@angular/core';

export type ToastStatus = 'success' | 'error' | 'warning' | 'info';
interface ToastItem {
  readonly id: number;
  readonly message: string;
  readonly status: ToastStatus;
  readonly durationMs?: number;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 0;
  private readonly active = signal<readonly ToastItem[]>([]);
  readonly items = this.active.asReadonly();

  show(status: ToastStatus, message: string, durationMs?: number): void {
    if (!message.trim()) return;
    // A fresh object restarts the animation even for identical messages.
    this.active.set([{ id: ++this.nextId, status, message: message.trim(), durationMs }]);
  }

  dismiss(item: ToastItem): void {
    if (this.active()[0] === item) this.active.set([]);
  }
}
