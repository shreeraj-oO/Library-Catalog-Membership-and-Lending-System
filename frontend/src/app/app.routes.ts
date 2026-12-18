import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink, Routes } from '@angular/router';
import { Books } from './features/books/books';

@Component({
  standalone: true,
  imports: [RouterLink],
  styleUrl: './library-page.css',
  template: `
    <section class="chapter-stage">
      <span class="stage-year stage-year-start">1958</span>
      <span class="stage-year stage-year-end">2026</span>
      <h1 class="stage-site-title">Library</h1>
      <div class="stage-index">{{ sectionNumber }} / 06 <i></i> {{ sectionLabel }}</div>
      @if (isOverview) {
        <a class="stage-feature-title" routerLink="/books">The Collection</a>
      } @else {
        <h2 class="stage-feature-title">{{ title }}</h2>
      }
    </section>
  `,
})
class LibraryPage {
  private route = inject(ActivatedRoute);

  title = this.route.snapshot.data['title'];
  isOverview = this.route.snapshot.data['overview'] ?? false;
  sectionLabel = this.route.snapshot.data['label'] ?? 'COLLECTION';
  sectionNumber = this.route.snapshot.data['number'] ?? '01';
}

export const routes: Routes = [
  { path: '', redirectTo: 'overview', pathMatch: 'full' },
  {
    path: 'overview',
    component: LibraryPage,
    data: { title: 'The Collection', overview: true },
  },
  { path: 'books', component: Books },
  {
    path: 'copies',
    component: LibraryPage,
    data: { title: 'Book Copies', label: 'THE SHELVES', number: '03' },
  },
  {
    path: 'members',
    component: LibraryPage,
    data: { title: 'Members', label: 'MEMBERSHIP', number: '04' },
  },
  {
    path: 'loans',
    component: LibraryPage,
    data: { title: 'Loans', label: 'IN CIRCULATION', number: '05' },
  },
  {
    path: 'reservations',
    component: LibraryPage,
    data: { title: 'Reservations', label: 'ON HOLD', number: '06' },
  },
  { path: '**', redirectTo: 'overview' },
];
