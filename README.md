# Library Catalog, Membership and Lending System

Full-stack library operations system built with **Angular**, **Spring Boot**, and **MySQL**.

## Repository Structure

```text
├── backend/       # Spring Boot REST API (Java 21, Spring Data JPA, MySQL)
├── frontend/      # Angular UI (Router, Forms, HttpClient)
├── database/      # MySQL InnoDB schema, sample data, and ER diagram
└── docs/          # API contract and Postman collection
```

## Team Ownership & Git Workflow

- **Never push directly to `main`.** Always create a feature branch and open a Pull Request.
- **Pull `main` before merging/pushing** so conflicts stay small.
- **Module split:**
  - **Backend Dev 1:** `Book`, `BookCopy` (`/api/books`, `/api/book-copies`), `database/schema.sql`
  - **Backend Dev 2:** `Member`, `Loan`, `Reservation` (`/api/members`, `/api/loans`, `/api/reservations`) + lending rules
  - **Frontend Dev 1:** Dashboard, Book Catalogue, Book Copy Inventory
  - **Frontend Dev 2:** Member Registration/Profile, Issue/Return Screen, Reservations

See [docs/api-contract.md](docs/api-contract.md) for the agreed JSON fields and endpoints.

---

## Local Setup

### 1. Database (MySQL 8+)
Run the scripts in MySQL Workbench or the MySQL CLI:
1. `database/schema.sql`
2. `database/sample-data.sql`

### 2. Backend (Spring Boot)
1. Copy `backend/src/main/resources/application-local.properties.example` to `backend/src/main/resources/application-local.properties` (this file is gitignored).
2. Set your local MySQL username and password in `application-local.properties`.
3. Run the server from `backend/`:
   ```powershell
   .\mvnw.cmd spring-boot:run
   ```
   API runs at `http://localhost:8080`.

### 3. Frontend (Angular)
1. From `frontend/`, install dependencies (first time only):
   ```powershell
   npm.cmd install
   ```
2. Start the Angular dev server:
   ```powershell
   npm.cmd start
   ```
   UI runs at `http://localhost:4200`.
