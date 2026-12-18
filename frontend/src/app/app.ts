import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  readonly isHome = computed(() => ['/', '/overview'].includes(this.url().split(/[?#]/)[0]));
  readonly ringSizes = Array.from({ length: 16 }, (_, index) => 22 + index * 4.8);
  readonly sections = [
    { path: '/overview', label: 'Overview' },
    { path: '/books', label: 'Catalogue' },
    { path: '/copies', label: 'Copies' },
    { path: '/members', label: 'Members' },
    { path: '/loans', label: 'Loans' },
    { path: '/reservations', label: 'Reservations' },
  ];
}
