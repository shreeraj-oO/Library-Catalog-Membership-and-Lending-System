import { Books } from './features/books/books';
import { Routes } from '@angular/router';
import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
  standalone: true,
  template: `
    <div class="page-heading">
      <p class="eyebrow">LIBRARY MANAGEMENT SYSTEM</p>
      <h1>{{ title }}</h1>
      <p class="page-description">{{ description }}</p>
    </div>

    @if (isOverview) {
      <div class="welcome-panel">
        <div>
          <p class="eyebrow">WELCOME BACK</p>
          <h2>Library at a glance</h2>
          <p>
            Manage your catalogue, book copies, memberships
            and lending activities from one place.
          </p>
        </div>
      </div>

      <div class="section-heading">
        <h2>Management modules</h2>
        <p>Select a module from the sidebar to get started.</p>
      </div>
    } @else {
      <div class="empty-section">
        <div class="empty-symbol">▤</div>
        <h2>{{ title }} page</h2>
        <p>This section is ready for implementation.</p>
      </div>
    }
  `
})
class LibraryPage {
  private route = inject(ActivatedRoute);

  title = this.route.snapshot.data['title'];
  description = this.route.snapshot.data['description'];
  isOverview = this.route.snapshot.data['overview'] ?? false;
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
      description: 'Manage physical copies and their availability.'
    }
  },
  {
    path: 'members',
    component: LibraryPage,
    data: {
      title: 'Members',
      description: 'Manage library membership records.'
    }
  },
  {
    path: 'loans',
    component: LibraryPage,
    data: {
      title: 'Loans',
      description: 'Manage book issues and returns.'
    }
  },
  {
    path: 'reservations',
    component: LibraryPage,
    data: {
      title: 'Reservations',
      description: 'Manage book reservations.'
    }
  },
  {
    path: '**',
    redirectTo: 'overview'
  }
];
