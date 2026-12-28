import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { ToastService, type ToastStatus } from './toast.service';

@Component({
  selector: 'app-stacked-toast',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stacked-toast.component.html',
  styleUrl: './stacked-toast.component.scss',
  host: {
    '[class.error]': "status() === 'error'",
    '[class.warning]': "status() === 'warning'",
    '[class.info]': "status() === 'info'",
    '[class.leaving]': 'leaving()',
  },
})
export class StackedToastComponent {
  // Change the reading time here. Entry and exit are separate.
  private readonly durationByStatus: Record<ToastStatus, number> = {
    success: 2000,
    error: 5000,
    warning: 5000,
    info: 3200,
  };

  readonly status = input.required<ToastStatus>();
  readonly message = input.required<string>();
  readonly durationMs = input<number>();
  readonly dismissed = output<void>();
  protected readonly leaving = signal(false);

  constructor() {
    effect((cleanup) => {
      const fallback = this.durationByStatus[this.status()];
      const duration = this.durationMs() ?? fallback;
      const hold = Number.isFinite(duration) && duration > 0 ? duration : fallback;
      const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      this.leaving.set(false);
      const exit = setTimeout(() => this.leaving.set(true), hold + (reduced ? 0 : 370));
      const done = setTimeout(() => this.dismissed.emit(), hold + (reduced ? 0 : 640));
      cleanup(() => {
        clearTimeout(exit);
        clearTimeout(done);
      });
    });
  }
}

@Component({
  selector: 'app-toast-host',
  imports: [StackedToastComponent],
  host: {
    '[style.--toast-viewport-offset.px]': 'viewportOffset()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="sr" role="status" aria-atomic="true">
      @for (item of toast.items(); track item.id) {
        <span>{{ item.message }}</span>
      }
    </span>
    @for (item of toast.items(); track item.id) {
      <app-stacked-toast
        aria-hidden="true"
        [status]="item.status"
        [message]="item.message"
        [durationMs]="item.durationMs"
        (dismissed)="toast.dismiss(item)"
      />
    }
  `,
  styles: `
    :host {
      position: fixed;
      z-index: var(--toast-z, 1000);
      inset-inline: 0;
      top: calc(
        var(--toast-top, 16px) +
          max(
            var(--ion-safe-area-top, env(safe-area-inset-top, 0px)),
            var(--toast-viewport-offset, 0px)
          )
      );
      display: flex;
      justify-content: center;
      pointer-events: none;
    }
    .sr {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  `,
})
export class ToastHostComponent {
  protected readonly toast = inject(ToastService);
  protected readonly viewportOffset = signal(0);

  constructor() {
    const viewport = globalThis.visualViewport;
    if (!viewport) return;

    const updateOffset = () => {
      this.viewportOffset.set(viewport.offsetTop);
    };

    updateOffset();
    viewport.addEventListener('resize', updateOffset);
    viewport.addEventListener('scroll', updateOffset);
    inject(DestroyRef).onDestroy(() => {
      viewport.removeEventListener('resize', updateOffset);
      viewport.removeEventListener('scroll', updateOffset);
    });
  }
}
