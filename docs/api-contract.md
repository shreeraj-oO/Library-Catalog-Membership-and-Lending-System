# API Contract — Library Catalog, Membership and Lending System

Base URL (local dev): `http://localhost:8080`
Content-Type: `application/json`

> **Team Rule:** Both backend and frontend must follow these exact endpoint paths and JSON field names so both teams can build independently without breaking integration.

---

## 1. Books (`/api/books`) — Owner: Backend Dev 1 / Frontend Dev 1

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/books` | List/search books (optional query params: `?q=`, `?category=`) |
| `GET` | `/api/books/{id}` | Get book by ID |
| `POST` | `/api/books` | Create a new book |
| `PUT` | `/api/books/{id}` | Update book details |
| `DELETE` | `/api/books/{id}` | Delete book (reject with `422` if copies or reservations exist) |

**JSON Shape:**
```json
{
  "bookId": 1,
  "isbn": "978-0132350884",
  "title": "Clean Code",
  "authorName": "Robert C. Martin",
  "publisher": "Prentice Hall",
  "category": "Software Engineering",
  "publicationYear": 2008
}
```

---

## 2. Book Copies (`/api/book-copies`) — Owner: Backend Dev 1 / Frontend Dev 1

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/book-copies` | List all copies (optional `?bookId=`, `?status=`) |
| `GET` | `/api/book-copies/{id}` | Get copy by ID |
| `POST` | `/api/book-copies` | Add a physical copy for a book (rejects `copyStatus: "ISSUED"` on creation with `422`) |
| `PUT` | `/api/book-copies/{id}` | Update shelf location, status, or condition notes (blocks leaving `ISSUED` while an open loan exists) |
| `DELETE` | `/api/book-copies/{id}` | Delete copy (reject with `422` if active or historical loans exist) |

**Status Enum (`copyStatus`):** `AVAILABLE` | `ISSUED` | `MAINTENANCE`

**JSON Shape:**
```json
{
  "copyId": 1,
  "bookId": 1,
  "accessionNumber": "ACC-1001",
  "shelfLocation": "CS-A1",
  "copyStatus": "AVAILABLE",
  "conditionNotes": "Good condition"
}
```

---

## 3. Members (`/api/members`) — Owner: Backend Dev 2 / Frontend Dev 2

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/members` | List/search members (optional `?q=`, `?status=`) |
| `GET` | `/api/members/{id}` | Get member profile by ID |
| `POST` | `/api/members` | Register a new member |
| `PUT` | `/api/members/{id}` | Update member details or status |
| `DELETE` | `/api/members/{id}` | Delete member (reject with `422` if active/historical loans or reservations exist — deactivate via `PUT` instead) |

**Status Enum (`memberStatus`):** `ACTIVE` | `INACTIVE` | `SUSPENDED`

**JSON Shape:**
```json
{
  "memberId": 1,
  "membershipNumber": "MEM-2026-001",
  "fullName": "Aarav Sharma",
  "email": "aarav.sharma@example.com",
  "phone": "9876543210",
  "joinDate": "2026-01-10",
  "memberStatus": "ACTIVE"
}
```

---

## 4. Loans (`/api/loans`) — Owner: Backend Dev 2 / Frontend Dev 2

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/loans` | List loans (optional `?status=`, `?memberId=`) |
| `GET` | `/api/loans/{id}` | Get loan by ID |
| `POST` | `/api/loans` | Issue a copy (`AVAILABLE` copy + `ACTIVE` member only; sets copy to `ISSUED`) |
| `PUT` | `/api/loans/{id}` | Update loan / process return (sets `returnDate`, updates copy to `AVAILABLE` or `MAINTENANCE` if `"damaged": true`; blocks reopening `RETURNED` loans) |
| `DELETE` | `/api/loans/{id}` | Delete loan (only `RETURNED` loans permitted; otherwise `422`) |

**Status Enum (`loanStatus`):** `ACTIVE` | `RETURNED` | `OVERDUE`

**JSON Shape:**
```json
{
  "loanId": 1,
  "loanNumber": "LN-2026-001",
  "copyId": 1,
  "memberId": 1,
  "issueDate": "2026-12-01",
  "dueDate": "2026-12-15",
  "returnDate": null,
  "loanStatus": "ACTIVE"
}
```

---

## 5. Reservations (`/api/reservations`) — Owner: Backend Dev 2 / Frontend Dev 2

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/reservations` | List reservations (optional `?bookId=`, `?memberId=`, `?status=`) |
| `GET` | `/api/reservations/{id}` | Get reservation by ID |
| `POST` | `/api/reservations` | Create reservation (reject duplicate active reservation for same member + title) |
| `PUT` | `/api/reservations/{id}` | Update dates/status (`ACTIVE`, `FULFILLED`, `CANCELLED`, `EXPIRED`; blocks duplicate `ACTIVE` reservation for same member + title) |
| `DELETE` | `/api/reservations/{id}` | Cancel/remove reservation |

**Status Enum (`reservationStatus`):** `ACTIVE` | `FULFILLED` | `CANCELLED` | `EXPIRED`

**JSON Shape:**
```json
{
  "reservationId": 1,
  "bookId": 1,
  "memberId": 2,
  "reservationDate": "2026-12-10",
  "expiryDate": "2026-12-17",
  "reservationStatus": "ACTIVE"
}
```

---

## 6. Standard Error Response
All errors return JSON in the same shape:
```json
{
  "timestamp": "2026-12-19T12:00:00Z",
  "status": 422,
  "error": "Unprocessable Content",
  "message": "Copy is not available for loan: ACC-1001"
}
```

| Status | Meaning |
| :--- | :--- |
| `400` | Validation error (`@NotBlank`, `@NotNull`, `@Size`, `@Min`/`@Max`, `@Email`), malformed JSON, or invalid query/path param type |
| `404` | Resource not found (`ResourceNotFoundException`) |
| `409` | Duplicate unique value / active reservation (`DuplicateResourceException`) or database constraint violation (`DataIntegrityViolationException`) |
| `422` | Business rule violation (`BusinessRuleException` — e.g., issuing an unavailable copy or inactive member, invalid date order, deleting referenced records, creating a copy as `ISSUED`, reopening a returned loan) |
| `500` | Unexpected server error |
