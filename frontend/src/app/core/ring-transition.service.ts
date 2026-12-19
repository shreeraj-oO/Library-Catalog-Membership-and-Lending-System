import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

export type TransitionPhase =
  | 'idle'
  | 'zooming-in'
  | 'entering-page'
  | 'zooming-out'
  | 'returning-home';

@Injectable({ providedIn: 'root' })
export class RingTransitionService {
  private readonly router = inject(Router);
  readonly phase = signal<TransitionPhase>('idle');

  private busy = false;
  private timers: number[] = [];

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
      // Preserve middle-click, ctrl/cmd/shift-click new-tab behavior
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
    }

    const current = this.router.url.split(/[?#]/)[0];
    const target = targetPath.split(/[?#]/)[0];
    if (current === target || (this.isHomeUrl(current) && this.isHomeUrl(target))) {
      return;
    }

    if (this.busy) return;

    const fromHome = this.isHomeUrl(current);
    const toHome = this.isHomeUrl(target);

    // Direct tab switch between two secondary pages or reduced motion: instant navigate
    if ((!fromHome && !toHome) || this.prefersReducedMotion()) {
      void this.router.navigateByUrl(targetPath);
      return;
    }

    this.clearTimers();
    this.busy = true;

    if (fromHome && !toHome) {
      // Zoom smoothly into the pith center dot of the tree rings, then expand new page out
      this.phase.set('zooming-in');
      this.timers.push(
        window.setTimeout(async () => {
          await this.router.navigateByUrl(targetPath);
          this.phase.set('entering-page');
          this.timers.push(
            window.setTimeout(() => {
              this.phase.set('idle');
              this.busy = false;
            }, 390),
          );
        }, 430),
      );
      return;
    }

    // Fast zoom out converging the secondary page right back into the center dot of the tree rings
    this.phase.set('zooming-out');
    this.timers.push(
      window.setTimeout(async () => {
        await this.router.navigateByUrl(targetPath);
        this.phase.set('returning-home');
        this.timers.push(
          window.setTimeout(() => {
            this.phase.set('idle');
            this.busy = false;
          }, 390),
        );
      }, 270),
    );
  }
}
