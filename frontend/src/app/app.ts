import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  computed,
  effect,
  inject,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { RingTransitionService } from './core/ring-transition.service';
import { LibraryExportService } from './core/services/library-export.service';
import { ExportEntity } from './core/services/csv-export.service';
import { ExportEntityConfig, ExportModal } from './shared/components/export-modal';

interface NavSection {
  path: string;
  label: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ExportModal],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly libraryExportService = inject(LibraryExportService);
  readonly transition = inject(RingTransitionService);

  showExportModal = false;
  loadingExport = false;
  exportLoadError: string | null = null;
  exportConfigs: ExportEntityConfig[] = [];

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  readonly isHome = computed(() => ['/', '/overview'].includes(this.url().split(/[?#]/)[0]));

  readonly currentExportEntity = computed<ExportEntity>(() => {
    const path = this.url().split(/[?#]/)[0];
    if (path.startsWith('/copies')) return 'copies';
    if (path.startsWith('/members')) return 'members';
    if (path.startsWith('/loans')) return 'loans';
    if (path.startsWith('/reservations')) return 'reservations';
    return 'books';
  });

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
      if (home) {
        this.showExportModal = false;
      }
    });
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.showExportModal) {
      this.showExportModal = false;
      this.cdr.markForCheck();
    }
  }

  openExportModal(): void {
    this.loadingExport = true;
    this.exportLoadError = null;
    this.showExportModal = true;

    this.libraryExportService
      .loadAllConfigs()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (configs) => {
          this.exportConfigs = configs;
          this.loadingExport = false;
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          this.exportLoadError = err.message;
          this.loadingExport = false;
          this.cdr.markForCheck();
        },
      });
  }

  onNavClick(path: string, event: MouseEvent): void {
    this.transition.navigate(path, event);
  }
}
