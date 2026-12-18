import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink, Routes } from '@angular/router';
import { Books } from './features/books/books';

@Component({
  standalone: true,
  imports: [RouterLink],
  styleUrl: './library-page.css',
  template: `
    @if (isOverview) {
      <section class="opening-chapter">
        <div class="chapter-overline"><span>COLLECTION INDEX</span><i></i><b>01 / 06</b></div>
        <div class="opening-layout">
          <div class="opening-copy">
            <p class="opening-kicker">THE READING ROOM</p>
            <h1>Collection<br /><em>index</em></h1>
            <a class="enter-collection" routerLink="/books">
              <span>OPEN CATALOGUE</span><b>↗</b>
            </a>
            <div class="opening-facts">
              <span>FOUNDED <b>1958</b></span>
              <span>CHAPTERS <b>01—06</b></span>
            </div>
          </div>
          <div class="opening-art" aria-hidden="true">
            <div class="art-orbit orbit-one"></div>
            <div class="art-orbit orbit-two"></div>
            <div class="art-orbit orbit-three"></div>
            <div class="art-core"><span>READING ROOM</span><b>1958</b></div>
          </div>
        </div>
        <div class="opening-foot"><span>1958 — 2026</span></div>
      </section>
    } @else {
      <section class="chapter-page">
        <div class="chapter-overline">
          <span>{{ sectionLabel }}</span><i></i><b>{{ sectionNumber }} / 06</b>
        </div>
        <div class="chapter-page-layout">
          <div class="chapter-page-copy">
            <p class="opening-kicker">THE READING ROOM</p>
            <h1>{{ title }}</h1>
            <div class="chapter-empty">
              <span class="chapter-empty-mark">{{ sectionNumber }}</span>
              <strong>{{ title }} records</strong>
            </div>
          </div>
          <div class="chapter-page-art" aria-hidden="true">
            <div class="chapter-ring ring-large"></div>
            <div class="chapter-ring ring-mid"></div>
            <div class="chapter-ring ring-small"></div>
            <span>{{ sectionNumber }}</span>
          </div>
        </div>
      </section>
    }
  `,
})
class LibraryPage {
  private route = inject(ActivatedRoute);

  title = this.route.snapshot.data['title'];
  isOverview = this.route.snapshot.data['overview'] ?? false;
  sectionLabel = this.route.snapshot.data['label'] ?? this.title.toUpperCase();
  sectionNumber = this.route.snapshot.data['number'] ?? '01';
}

export const routes: Routes = [
  { path: '', redirectTo: 'overview', pathMatch: 'full' },
  {
    path: 'overview',
    component: LibraryPage,
    data: { title: 'Overview', overview: true },
  },
  { path: 'books', component: Books },
  {
    path: 'copies',
    component: LibraryPage,
    data: { title: 'Book copies', label: 'THE SHELVES', number: '03' },
  },
  {
    path: 'members',
    component: LibraryPage,
    data: { title: 'Members', label: 'OUR READERS', number: '04' },
  },
  {
    path: 'loans',
    component: LibraryPage,
    data: { title: 'Loans', label: 'IN CIRCULATION', number: '05' },
  },
  {
    path: 'reservations',
    component: LibraryPage,
    data: { title: 'Reservations', label: 'WAITING LIST', number: '06' },
  },
  { path: '**', redirectTo: 'overview' },
];
