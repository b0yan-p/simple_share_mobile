import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  NgZone,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, timer } from 'rxjs';

const VIRTUAL_SIZE = 208;
const TILT = (-24 * Math.PI) / 180;
const PITCH = (12 * Math.PI) / 180;
const ROTATION_MS = 4200;
const SIN_TILT = Math.sin(TILT);
const COS_TILT = Math.cos(TILT);
const SIN_PITCH = Math.sin(PITCH);
const COS_PITCH = Math.cos(PITCH);

const points: ReadonlyArray<readonly [number, number, number]> = (() => {
  const result: Array<readonly [number, number, number]> = [];
  for (let latitude = -72; latitude <= 72; latitude += 18) {
    const lat = (latitude * Math.PI) / 180;
    const count = Math.max(4, Math.round(20 * Math.cos(lat)));
    for (let index = 0; index < count; index++) {
      const lon = (2 * Math.PI * (index + (((latitude + 72) / 18) % 2) * 0.5)) / count;
      result.push([Math.cos(lat), Math.sin(lat), lon]);
    }
  }
  return result;
})();

@Component({
  selector: 'app-orb-loader',
  standalone: true,
  template: `@if (visibleAfterDelay()) {
    <canvas #canvas aria-hidden="true"></canvas>
  }`,
  styles: `
    :host {
      display: block;
      width: var(--orb-size);
      height: var(--orb-size);
      margin-inline: auto;
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
      animation: orb-loader-appear 150ms ease-out both;
    }
    @keyframes orb-loader-appear {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      canvas {
        animation: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--orb-size.px]': 'size()' },
})
export class OrbLoaderComponent {
  readonly size = input(64);
  readonly color = input<string>();
  protected readonly visibleAfterDelay = toSignal(timer(200).pipe(map(() => true)), {
    initialValue: false,
  });

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly darkMode = matchMedia('(prefers-color-scheme: dark)');
  private context: CanvasRenderingContext2D | null = null;
  private observer: IntersectionObserver | null = null;
  private visible = true;
  private frameId: number | null = null;
  private startTime = 0;
  private particleColor = '#7865B5';

  constructor() {
    afterRenderEffect(() => {
      const canvas = this.canvas()?.nativeElement;
      const size = this.size();
      const override = this.color();
      if (!canvas) return;

      this.stop();
      const pixels = Math.max(1, Math.round(size * devicePixelRatio));
      canvas.width = pixels;
      canvas.height = pixels;
      this.context = canvas.getContext('2d');
      this.context?.setTransform(pixels / VIRTUAL_SIZE, 0, 0, pixels / VIRTUAL_SIZE, 0, 0);
      if (!this.observer) {
        this.observer = new IntersectionObserver(([entry]) => {
          this.visible = entry.isIntersecting;
          this.zone.runOutsideAngular(() => {
            this.stop();
            if (this.visible) this.start();
          });
        });
        this.observer.observe(canvas);
      }
      this.particleColor = override ?? (this.darkMode.matches ? '#AD9BE8' : '#7865B5');
      this.startTime = performance.now();
      this.zone.runOutsideAngular(() => this.start());
    });

    const updateMotion = () =>
      this.zone.runOutsideAngular(() => {
        this.stop();
        this.start();
      });
    this.reducedMotion.addEventListener('change', updateMotion);
    this.darkMode.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateMotion);
    this.destroyRef.onDestroy(() => {
      this.stop();
      this.observer?.disconnect();
      this.reducedMotion.removeEventListener('change', updateMotion);
      this.darkMode.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateMotion);
    });
  }

  private start(): void {
    if (!this.context || !this.visible) return;
    this.particleColor = this.color() ?? (this.darkMode.matches ? '#AD9BE8' : '#7865B5');
    if (document.hidden || this.reducedMotion.matches) {
      this.render(0);
      return;
    }
    this.frameId = requestAnimationFrame(this.drawFrame);
  }

  private readonly drawFrame = (now: number): void => {
    this.frameId = null;
    this.render(now - this.startTime);
    this.frameId = requestAnimationFrame(this.drawFrame);
  };

  private stop(): void {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
  }

  private render(elapsedMs: number): void {
    const ctx = this.context;
    if (!ctx) return;
    const angle = ((elapsedMs % ROTATION_MS) / ROTATION_MS) * Math.PI * 2;
    ctx.clearRect(0, 0, VIRTUAL_SIZE, VIRTUAL_SIZE);
    ctx.fillStyle = this.particleColor;

    for (const [cosLat, sinLat, lon] of points) {
      const rotatedLon = lon + angle;
      const x = cosLat * Math.sin(rotatedLon);
      const z = cosLat * Math.cos(rotatedLon);
      let y = sinLat * COS_PITCH - z * SIN_PITCH;
      const depth = sinLat * SIN_PITCH + z * COS_PITCH;
      if (depth <= 0) continue;

      const projectedX = x * COS_TILT - y * SIN_TILT;
      y = x * SIN_TILT + y * COS_TILT;
      const fade = Math.min(1, depth / 0.22);
      ctx.globalAlpha = fade * fade * (3 - 2 * fade) * (0.36 + 0.64 * depth);
      ctx.beginPath();
      ctx.arc(104 + 81 * projectedX, 104 - 81 * y, 2.18 + 2.4 * depth, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
