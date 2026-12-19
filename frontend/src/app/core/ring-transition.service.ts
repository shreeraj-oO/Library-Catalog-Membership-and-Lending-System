import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

export type TransitionPhase =
  | 'idle'
  | 'zooming-in'
  | 'entering-page'
  | 'zooming-out'
  | 'returning-home';

@Injectable({ providedIn: 'root' })
export class RingTransitionService implements OnDestroy {
  private readonly router = inject(Router);
  readonly phase = signal<TransitionPhase>('idle');

  private busy = false;
  private timers: number[] = [];

  ngOnDestroy(): void {
    this.clearTimers();
  }

  private isHomeUrl(url: string): boolean {
    const clean = url.split(/[?#]/)[0];
    return clean === '/' || clean === '/overview' || clean === '';
  }

  private prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  private clearTimers(): void {
    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers = [];
  }

  /**
   * Intercepts in-app link clicks so transitions between Overview and secondary
   * pages zoom cleanly into/out of the exact center dot of the tree rings.
   */
  navigate(targetPath: string, event?: MouseEvent): void {
    if (event) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
    }

    const currentFull = this.router.url;
    const current = currentFull.split(/[?#]/)[0];
    const target = targetPath.split(/[?#]/)[0];
    if (currentFull === targetPath || (this.isHomeUrl(current) && this.isHomeUrl(target))) {
      return;
    }

    if (this.busy) return;

    const fromHome = this.isHomeUrl(current);
    const toHome = this.isHomeUrl(target);

    if ((!fromHome && !toHome) || this.prefersReducedMotion()) {
      void this.router.navigateByUrl(targetPath);
      return;
    }

    this.clearTimers();
    this.busy = true;

    const runSequence = (outPhase: TransitionPhase, outMs: number, inPhase: TransitionPhase) => {
      this.phase.set(outPhase);
      this.timers.push(
        window.setTimeout(async () => {
          try {
            await this.router.navigateByUrl(targetPath);
            this.phase.set(inPhase);
            this.timers.push(
              window.setTimeout(() => {
                this.phase.set('idle');
                this.busy = false;
              }, 390),
            );
          } catch {
            this.phase.set('idle');
            this.busy = false;
          }
        }, outMs),
      );
    };

    if (fromHome && !toHome) {
      runSequence('zooming-in', 430, 'entering-page');
      return;
    }

    runSequence('zooming-out', 270, 'returning-home');
  }
}
