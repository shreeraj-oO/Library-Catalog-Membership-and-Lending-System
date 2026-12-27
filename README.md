<div align="center">

# Library Catalog, Membership & Lending System

**A full-stack library operations platform for managing catalog titles, physical copy inventory, patron memberships, borrowing lifecycles, and title-level reservations.**

<p>
  <img src="https://img.shields.io/badge/Angular-DD0031?style=for-the-badge&logo=angular&logoColor=white" alt="Angular" />
  <img src="https://img.shields.io/badge/Spring_Boot-6DB33F?style=for-the-badge&logo=springboot&logoColor=white" alt="Spring Boot" />
  <img src="https://img.shields.io/badge/Java_21-ED8B00?style=for-the-badge&logo=openjdk&logoColor=white" alt="Java 21" />
  <img src="https://img.shields.io/badge/Spring_Data_JPA-6DB33F?style=for-the-badge&logo=spring&logoColor=white" alt="Spring Data JPA" />
  <img src="https://img.shields.io/badge/MySQL_8+-4479A1?style=for-the-badge&logo=mysql&logoColor=white" alt="MySQL 8+" />
</p>

<p>
  <a href="#core-features">Features</a> &nbsp;&bull;&nbsp;
  <a href="#system-architecture">Architecture</a> &nbsp;&bull;&nbsp;
  <a href="#database-design">Database</a> &nbsp;&bull;&nbsp;
  <a href="#api-overview">API</a> &nbsp;&bull;&nbsp;
  <a href="#repository-structure">Structure</a> &nbsp;&bull;&nbsp;
  <a href="#local-setup">Local Setup</a> &nbsp;&bull;&nbsp;
  <a href="#team-ownership-and-git-workflow">Team &amp; Git</a>
</p>

</div>

---

## Core Features

| Module | Capabilities |
| :--- | :--- |
| **Catalog Management** | Maintain book records (`ISBN`, title, author, publisher, category across 22 canonical genres, publication year) with unique ISBN enforcement, search, publisher/year-range filters, and ascending/descending sorting by year or copy count. |
| **Physical Inventory** | Track individual shelf copies per title via unique accession numbers, shelf locations, condition notes, availability state, shelf/condition filters, and ascending/descending sorting by book year or total copy count. |
| **Member Directory** | Register and manage library patrons with unique membership numbers and emails, join dates (exact, range, month, and day filtering), and account statuses. |
| **Lending Operations** | Issue physical copies to members with a 15-day default due date, extend active/overdue loans (`+7d` / `+15d` presets or custom date with derived `Extended (+Xd)` indicator), process returns (including damaged copies → `MAINTENANCE`), and sort by issue or due date (asc/desc). |
| **Title Reservations** | Allow patrons to reserve catalog titles with reservation and expiry dates, status/date-range filters, and ascending/descending sorting by reserved or expiry date. |
| **Multi-Tab Batch Entry** | Dedicated `/batch-add` workspace (used by all plural `+ Add` actions) to stage multiple **Books**, **Copies**, **Members**, **Loans**, or **Reservations** at once. Books feature debounced/blur-triggered **Open Library** metadata lookup with **Google Books** fallback, smart query parsing (`Title, Author`, `Title by Author`, `Title, genre`, `"Exact Title"`, or ISBN), relevance ranking, edition-agnostic DB duplicate checks, per-row copy counts, auto-suggested editable shelf locations, and an all-or-nothing conflict resolution modal before commit. |
| **CSV / ZIP Data Export** | Bottom-bar **Export** modal available on all workspace pages (hidden on `/overview`) exporting single-entity `.csv` or multi-entity `.zip` archives (`fflate`) with joined human-readable columns, scope selection (`All records` vs. `Current page filters`), per-entity filters and sorting, live row counts, UTF-8 BOM, and formula-injection escaping. |
| **Operational Dashboard** | Tree-ring overview (`/overview`) with live availability/loan stats, unified workspace navigation, form-level validation, and bulk multi-select deletion across all 5 entities. |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client ["Frontend — Angular 22 (localhost:4200)"]
        UI[Overview & Workspaces]
        Batch[Multi-Tab Batch Entry<br/>/batch-add]
        Export[CSV / ZIP Export Modal<br/>fflate]
        HTTP[HttpClient Service Layer]
        UI --> Batch & Export
        UI & Batch & Export --> HTTP
    end

    subgraph External ["External Metadata APIs (Client-Side)"]
        OL[Open Library Search API]
        GB[Google Books API Fallback]
    end

    subgraph Server ["Backend — Spring Boot 4.2 / Java 21 (localhost:8080)"]
        API[REST Controllers<br/>/api/books, /api/book-copies,<br/>/api/members, /api/loans, /api/reservations]
        Service[Service Layer &<br/>Lending Rules]
        JPA[Spring Data JPA / Hibernate<br/>ddl-auto=validate]
        API --> Service --> JPA
    end

    subgraph Data ["Database — MySQL 8+ (InnoDB / utf8mb4)"]
        DB[(library_db<br/>5 Normalized Tables<br/>FK + CHECK Constraints)]
    end

    Batch -->|Lookup Title / ISBN| OL
    OL -.->|0 hits / error| GB
    HTTP <-->|JSON over HTTP| API
    JPA <-->|JDBC| DB
```

### Tech Stack

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Frontend** | Angular 22 | Standalone components, Angular Router (lazy-loaded `/batch-add`), Angular Forms, `HttpClient`, Signals |
| **Export & Metadata** | `fflate`, Open Library, Google Books | Client-side CSV/ZIP bundling with formula-injection protection; zero-key book metadata lookup with fallback |
| **Backend** | Spring Boot 4.2 (Java 21) | RESTful API, Spring Data JPA, Hibernate 7 (`ddl-auto=validate`), CORS enabled for local dev |
| **Database** | MySQL 8.x (InnoDB) | `utf8mb4_unicode_ci`, `CHECK` constraints aligned with `@Enumerated(EnumType.STRING)` |
| **Testing & Tooling** | Vitest, JUnit, Python 3, Postman | Unit tests (`ng test`, `mvnw test`), portable one-command demo launcher (`start_demo.py`), API contract & Postman collection in `docs/` |

---

## Database Design

The `library_db` schema separates **catalog titles** (`books`) from **physical copies** (`book_copies`) so multiple copies of the same book can be shelved, maintained, and loaned independently, while reservations operate at the title level.

* **Referential Integrity:** All 5 foreign keys enforce `ON DELETE RESTRICT ON UPDATE CASCADE` to prevent accidental loss of active catalog, copy, or lending history.
* **Hibernate Alignment:** Status columns use `VARCHAR(20)` with explicit MySQL `CHECK` constraints so Hibernate's `ddl-auto=validate` matches Java `@Enumerated(EnumType.STRING)` cleanly.
* **Artifacts:** Full DDL, seed scripts, and the ER diagram are stored in [`database/`](database/).

```mermaid
erDiagram
    books ||--o{ book_copies : "has physical copies"
    book_copies ||--o{ loans : "borrowed in"
    members ||--o{ loans : "borrows"
    books ||--o{ reservations : "reserved as title"
    members ||--o{ reservations : "places"

    books {
        BIGINT book_id PK
        VARCHAR isbn UK
        VARCHAR title
        VARCHAR author_name
        VARCHAR publisher
        VARCHAR category
        INT publication_year
    }

    book_copies {
        BIGINT copy_id PK
        BIGINT book_id FK
        VARCHAR accession_number UK
        VARCHAR shelf_location
        VARCHAR copy_status
        VARCHAR condition_notes
    }

    members {
        BIGINT member_id PK
        VARCHAR membership_number UK
        VARCHAR full_name
        VARCHAR email UK
        VARCHAR phone
        DATE join_date
        VARCHAR member_status
    }

    loans {
        BIGINT loan_id PK
        VARCHAR loan_number UK
        BIGINT copy_id FK
        BIGINT member_id FK
        DATE issue_date
        DATE due_date
        DATE return_date
        VARCHAR loan_status
    }

    reservations {
        BIGINT reservation_id PK
        BIGINT book_id FK
        BIGINT member_id FK
        DATE reservation_date
        DATE expiry_date
        VARCHAR reservation_status
    }
```

### Entity Status Constraints

| Table | Column | Default | Allowed Values (`CHECK`) |
| :--- | :--- | :--- | :--- |
| `members` | `member_status` | `ACTIVE` | `ACTIVE`, `INACTIVE`, `SUSPENDED` |
| `book_copies` | `copy_status` | `AVAILABLE` | `AVAILABLE`, `ISSUED`, `MAINTENANCE` |
| `loans` | `loan_status` | `ACTIVE` | `ACTIVE`, `RETURNED`, `OVERDUE` |
| `reservations` | `reservation_status` | `ACTIVE` | `ACTIVE`, `FULFILLED`, `CANCELLED`, `EXPIRED` |

---

## API Overview

Base URL: `http://localhost:8080`

| Resource | Endpoint Prefix | Domain Scope |
| :--- | :--- | :--- |
| **Books** | `/api/books` | Catalog title records and ISBN metadata |
| **Book Copies** | `/api/book-copies` | Physical copy inventory, shelf locations, and copy availability |
| **Members** | `/api/members` | Patron registration, profile updates, and membership status |
| **Loans** | `/api/loans` | Copy issue, return processing, due dates, and lending rules |
| **Reservations** | `/api/reservations` | Title-level holds, expiry tracking, and fulfillment |

> [!NOTE]
> For exact request/response payloads, HTTP status codes, and field definitions, see **[docs/api-contract.md](docs/api-contract.md)** or import the Postman collection in [`docs/`](docs/).

---

## Repository Structure

```text
.
├── start_demo.py  # Portable stdlib-only launcher (MySQL + Spring Boot + Angular + browser)
├── backend/       # Spring Boot 4.2 REST API (Java 21, Spring Data JPA, MySQL)
│   └── src/main/resources/
│       └── application-local.properties.example   # Template for local DB credentials
├── frontend/      # Angular 22 UI (Router, Forms, HttpClient, Vitest)
│   └── src/app/
│       ├── core/
│       │   ├── models/library.models.ts           # Shared TypeScript interfaces & status enums
│       │   └── services/                          # REST services, book lookup, CSV/ZIP export
│       ├── features/
│       │   ├── home/                              # Tree-ring overview (/overview)
│       │   ├── books/                             # Catalogue workspace (/books)
│       │   ├── records/                           # Copies, Members, Loans (+ Extend), Reservations
│       │   ├── batch-add/                         # Lazy-loaded multi-tab batch entry (/batch-add)
│       │   └── sort-filters.spec.ts               # Unit tests for asc/desc sort filters
│       └── shared/components/export-modal.*       # Shared CSV/ZIP export modal (bottom nav)
├── database/      # MySQL InnoDB schema (schema.sql), sample data (sample-data.sql), and ER diagrams
└── docs/          # API contract (api-contract.md) and Postman collection
```

---

## Local Setup

### Prerequisites

Make sure the following tools are installed on your machine before starting:

* **Java 21 JDK** (Maven Wrapper `mvnw` is bundled in `backend/`)
* **Node.js & npm** (for Angular CLI and frontend dependencies)
* **MySQL Server 8.0+** (with MySQL Workbench or MySQL CLI)
* **Python 3** *(optional, only needed for the one-command `start_demo.py` launcher)*

---

### Quick Start (One Command — Recommended for Demos)

Once `library_db` and `backend/src/main/resources/application-local.properties` are configured (Steps 1–2 below), you can launch MySQL, Spring Boot, Angular, and open the browser with a single stdlib-only script:

```powershell
python start_demo.py
```

* Auto-reuses MySQL if port `3306` is already running; otherwise starts an installed MySQL Windows service or local `mysqld.exe`.
* Auto-detects `JAVA_HOME` if needed and runs `npm install` if `frontend/node_modules` is missing.
* Starts Spring Boot (`8080`) and Angular (`4200`) in parallel, opens `http://localhost:4200` when both respond `200 OK`, and stops all spawned processes cleanly on `Ctrl+C`.
* Optional flags: `--url http://localhost:4200/batch-add`, `--no-browser`, `--skip-mysql`, `--smoke-test`.

---

### Step 1: Initialize the Database (MySQL 8+)

Execute the two SQL scripts in order using **MySQL Workbench** or the **MySQL CLI**:

1. `database/schema.sql` — creates the `library_db` database, tables, indexes, foreign keys, and `CHECK` constraints.
2. `database/sample-data.sql` — populates initial catalog, copy, member, loan, and reservation records.

<details>
<summary>Run via MySQL CLI</summary>

```bash
mysql -u root -p < database/schema.sql
mysql -u root -p < database/sample-data.sql
```

</details>

---

### Step 2: Configure & Start the Backend (Spring Boot)

1. Copy the local properties template (the destination file is gitignored so credentials are never committed):
   ```powershell
   Copy-Item backend/src/main/resources/application-local.properties.example `
             backend/src/main/resources/application-local.properties
   ```
2. Open `backend/src/main/resources/application-local.properties` and enter your local MySQL **username** and **password**.
3. Start the Spring Boot server from `backend/`:
   ```powershell
   cd backend
   .\mvnw.cmd spring-boot:run
   ```

<details>
<summary>macOS / Linux commands</summary>

```bash
cp backend/src/main/resources/application-local.properties.example \
   backend/src/main/resources/application-local.properties

cd backend
./mvnw spring-boot:run
```

</details>

The REST API will start at **`http://localhost:8080`**.

---

### Step 3: Install & Start the Frontend (Angular)

From `frontend/`:

```powershell
cd frontend
npm.cmd install   # First-time setup only
npm.cmd start
```

<details>
<summary>macOS / Linux commands</summary>

```bash
cd frontend
npm install       # First-time setup only
npm start
```

</details>

The web application will be available at **`http://localhost:4200`**.

---

### Verification & Tests

Run frontend unit tests (Vitest — 22 tests across app rules, batch entry, metadata lookup, and sorting), production build, and backend tests:

```powershell
# Frontend unit tests & production build
cd frontend
npm.cmd test -- --watch=false
npm.cmd run build

# Backend tests (requires local MySQL running with library_db)
cd ../backend
.\mvnw.cmd test
```

---

### Troubleshooting

<details>
<summary>Common local setup issues and quick fixes</summary>

| Issue | Likely Cause | Fix |
| :--- | :--- | :--- |
| **Hibernate schema validation fails on startup** | Local `library_db` tables are missing or out of sync with `schema.sql` | Re-run `database/schema.sql` and `database/sample-data.sql` in MySQL 8+. |
| **MySQL Access Denied error** | Incorrect credentials in local config | Verify username and password inside `backend/src/main/resources/application-local.properties`. |
| **Port `8080` or `4200` already in use** | Another local process is bound to that port | Stop the conflicting process before running `spring-boot:run` or `npm start`. |
| **`.\mvnw.cmd` fails with Java version mismatch** | Active `JAVA_HOME` is not Java 21 | Run `java -version` to confirm JDK 21 is active on your `PATH`. |

</details>

---

## Team Ownership and Git Workflow

### Module Ownership

| Role | Assigned Scope |
| :--- | :--- |
| **Backend Dev 1** | `Book`, `BookCopy` (`/api/books`, `/api/book-copies`), `database/schema.sql` |
| **Backend Dev 2** | `Member`, `Loan`, `Reservation` (`/api/members`, `/api/loans`, `/api/reservations`) + lending rules |
| **Frontend Dev 1** | Dashboard, Book Catalogue, Book Copy Inventory |
| **Frontend Dev 2** | Member Registration/Profile, Issue/Return Screen, Reservations |

> [!TIP]
> Check **[docs/api-contract.md](docs/api-contract.md)** before modifying any request/response fields so backend and frontend branches stay aligned.