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
| **Catalog Management** | Maintain book records (`ISBN`, title, author, publisher, category, publication year) with unique ISBN enforcement. |
| **Physical Inventory** | Track individual shelf copies per title via unique accession numbers, shelf locations, condition notes, and availability state. |
| **Member Directory** | Register and manage library patrons with unique membership numbers and emails, join dates, and account statuses. |
| **Lending Operations** | Issue specific physical copies to members, track due and return dates, and manage active, returned, and overdue loan states. |
| **Title Reservations** | Allow patrons to reserve catalog titles when no physical copies are available, complete with reservation and expiry dates. |
| **Operational Dashboard** | Unified Angular interface tying together catalog browsing, copy inventory, patron profiles, issue/return workflows, and reservations. |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client ["Frontend — Angular (localhost:4200)"]
        UI[Dashboard & Views]
        Forms[Angular Forms]
        Router[Angular Router]
        HTTP[HttpClient Service Layer]
        UI --> Forms & Router
        Router --> HTTP
    end

    subgraph Server ["Backend — Spring Boot / Java 21 (localhost:8080)"]
        API[REST Controllers<br/>/api/books, /api/book-copies,<br/>/api/members, /api/loans, /api/reservations]
        Service[Service Layer &<br/>Lending Rules]
        JPA[Spring Data JPA / Hibernate<br/>ddl-auto=validate]
        API --> Service --> JPA
    end

    subgraph Data ["Database — MySQL 8+ (InnoDB / utf8mb4)"]
        DB[(library_db<br/>5 Normalized Tables<br/>FK + CHECK Constraints)]
    end

    HTTP <-->|JSON over HTTP| API
    JPA <-->|JDBC| DB
```

### Tech Stack

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Frontend** | Angular | Angular Router, Angular Forms, `HttpClient` |
| **Backend** | Spring Boot (Java 21) | RESTful API, Spring Data JPA, Hibernate (`ddl-auto=validate`) |
| **Database** | MySQL 8.x (InnoDB) | `utf8mb4_unicode_ci`, `CHECK` constraints aligned with `@Enumerated(EnumType.STRING)` |
| **API Tooling** | Markdown & Postman | Shared contract in `docs/api-contract.md` and Postman collection in `docs/` |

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
├── backend/       # Spring Boot REST API (Java 21, Spring Data JPA, MySQL)
│   └── src/main/resources/
│       └── application-local.properties.example   # Template for local DB credentials
├── frontend/      # Angular UI (Router, Forms, HttpClient)
├── database/      # MySQL InnoDB schema (schema.sql), sample data (sample-data.sql), and ER diagram
└── docs/          # API contract (api-contract.md) and Postman collection
```

---

## Local Setup

### Prerequisites

Make sure the following tools are installed on your machine before starting:

* **Java 21 JDK** (Maven Wrapper `mvnw` is bundled in `backend/`)
* **Node.js & npm** (for Angular CLI and frontend dependencies)
* **MySQL Server 8.0+** (with MySQL Workbench or MySQL CLI)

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