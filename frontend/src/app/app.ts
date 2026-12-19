import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { RingTransitionService } from './core/ring-transition.service';

interface NavSection {
  path: string;
  label: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  readonly transition = inject(RingTransitionService);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  readonly isHome = computed(() => ['/', '/overview'].includes(this.url().split(/[?#]/)[0]));

  private readonly homeSections: NavSection[] = [
    { path: '/copies', label: 'Copies' },
    { path: '/members', label: 'Members' },
    { path: '/loans', label: 'Loans' },
    { path: '/reservations', label: 'Reservations' },
  ];

  private readonly workspaceSections: NavSection[] = [
    { path: '/books', label: 'Catalogue' },
    ...this.homeSections,
  ];

  readonly visibleSections = computed(() =>
    this.isHome() ? this.homeSections : this.workspaceSections,
  );

  constructor() {
    effect(() => {
      const home = this.isHome();
      this.document.documentElement.classList.toggle('home-theme', home);
      this.document.body.classList.toggle('home-theme', home);
    });
  }

  onNavClick(path: string, event: MouseEvent): void {
    this.transition.navigate(path, event);
  }
}
