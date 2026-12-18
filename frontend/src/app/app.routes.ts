import { Books } from './features/books/books';
import { Routes, RouterLink } from '@angular/router';
import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
  standalone: true,
  imports: [RouterLink],
  styleUrl: './library-page.css',
  template: `
    @if (isOverview) {
      <section class="opening-chapter">
        <div class="chapter-overline"><span>THE READING ROOM</span><i></i><span>AN INDEX OF STORIES & READERS</span><b>01 / 06</b></div>
        <div class="opening-layout">
          <div class="opening-copy">
            <p class="opening-kicker">A LIBRARY IS ALWAYS BECOMING</p>
            <h1>Stories<br><em>in motion.</em></h1>
            <p class="opening-description">A home for books, for readers, for the space between a first page and a last. Find your next story in the collection.</p>
            <a class="enter-collection" routerLink="/books"><span>ENTER THE CATALOGUE</span><b>↗</b></a>
          </div>
          <div class="opening-art" aria-label="Concentric rings representing the living library collection">
            <div class="art-orbit orbit-one"></div><div class="art-orbit orbit-two"></div><div class="art-orbit orbit-three"></div>
            <div class="art-core"><span>LIBRARY</span><b>1958</b></div>
            <span class="art-label label-top">A GROWING COLLECTION</span><span class="art-label label-bottom">EVERY BOOK LEAVES A TRACE</span>
            <span class="art-coordinate">60° 23′ 10.6″ N</span>
          </div>
        </div>
        <div class="opening-foot"><span>SCROLL THROUGH THE INDEX</span><span>COLLECTION · MEMBERSHIP · LENDING</span><span>EST. 1958</span></div>
      </section>
    } @else {
      <section class="chapter-page">
        <div class="chapter-overline"><span>THE READING ROOM</span><i></i><span>{{ sectionLabel }}</span><b>{{ sectionNumber }} / 06</b></div>
        <div class="chapter-page-layout">
          <div class="chapter-page-copy">
            <p class="opening-kicker">A CHAPTER OF THE LIBRARY</p>
            <h1>{{ title }}</h1>
            <p class="opening-description">{{ description }}</p>
            <div class="chapter-empty"><span class="chapter-empty-mark">{{ sectionNumber }}</span><div><strong>{{ title }} records</strong><p>This part of the collection is ready to be explored.</p></div></div>
          </div>
          <div class="chapter-page-art" aria-hidden="true"><div class="chapter-ring ring-large"></div><div class="chapter-ring ring-mid"></div><div class="chapter-ring ring-small"></div><span>{{ sectionNumber }}</span></div>
        </div>
      </section>
    }
  `
})
class LibraryPage {
  private route = inject(ActivatedRoute);

  title = this.route.snapshot.data['title'];
  description = this.route.snapshot.data['description'];
  isOverview = this.route.snapshot.data['overview'] ?? false;
  sectionLabel = this.route.snapshot.data['label'] ?? this.title.toUpperCase();
  sectionNumber = this.route.snapshot.data['number'] ?? '01';
}

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'overview',
    pathMatch: 'full'
  },
  {
    path: 'overview',
    component: LibraryPage,
    data: {
      title: 'Overview',
      description: 'Your library management workspace.',
      overview: true
    }
  },
  {
  path: 'books',
  component: Books
},
  {
    path: 'copies',
    component: LibraryPage,
    data: {
      title: 'Book Copies',
      description: 'Follow every physical copy as it moves through the collection.',
      label: 'THE SHELVES', number: '03'
    }
  },
  {
    path: 'members',
    component: LibraryPage,
    data: {
      title: 'Members',
      description: 'The readers who give every story a life beyond its pages.',
      label: 'OUR READERS', number: '04'
    }
  },
  {
    path: 'loans',
    component: LibraryPage,
    data: {
      title: 'Loans',
      description: 'Books in motion, moving from one reader to the next.',
      label: 'IN CIRCULATION', number: '05'
    }
  },
  {
    path: 'reservations',
    component: LibraryPage,
    data: {
      title: 'Reservations',
      description: 'A place held in the reading journey, ready for its next chapter.',
      label: 'WAITING LIST', number: '06'
    }
  },
  {
    path: '**',
    redirectTo: 'overview'
  }
];
