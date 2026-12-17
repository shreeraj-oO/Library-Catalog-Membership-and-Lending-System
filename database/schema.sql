-- Library Catalog, Membership and Lending System
-- MySQL 8.x InnoDB Schema (5 core entities)
-- Uses VARCHAR(20) + CHECK constraints for status columns so Hibernate ddl-auto=validate matches @Enumerated(EnumType.STRING).

CREATE DATABASE IF NOT EXISTS library_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE library_db;

-- 1. Book (Catalog titles)
CREATE TABLE IF NOT EXISTS books (
    book_id BIGINT NOT NULL AUTO_INCREMENT,
    isbn VARCHAR(20) NOT NULL,
    title VARCHAR(255) NOT NULL,
    author_name VARCHAR(200) NOT NULL,
    publisher VARCHAR(150) NOT NULL,
    category VARCHAR(100) NOT NULL,
    publication_year INT NOT NULL,
    PRIMARY KEY (book_id),
    CONSTRAINT uk_books_isbn UNIQUE (isbn)
) ENGINE=InnoDB;

-- 2. Member (Library patrons)
CREATE TABLE IF NOT EXISTS members (
    member_id BIGINT NOT NULL AUTO_INCREMENT,
    membership_number VARCHAR(30) NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    join_date DATE NOT NULL,
    member_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    PRIMARY KEY (member_id),
    CONSTRAINT uk_members_membership_number UNIQUE (membership_number),
    CONSTRAINT uk_members_email UNIQUE (email),
    CONSTRAINT chk_members_status CHECK (member_status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED'))
) ENGINE=InnoDB;

-- 3. BookCopy (Physical inventory copies of a Book)
CREATE TABLE IF NOT EXISTS book_copies (
    copy_id BIGINT NOT NULL AUTO_INCREMENT,
    book_id BIGINT NOT NULL,
    accession_number VARCHAR(40) NOT NULL,
    shelf_location VARCHAR(50) NOT NULL,
    copy_status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    condition_notes VARCHAR(255) NULL,
    PRIMARY KEY (copy_id),
    CONSTRAINT uk_book_copies_accession UNIQUE (accession_number),
    CONSTRAINT fk_book_copies_book
        FOREIGN KEY (book_id) REFERENCES books (book_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_book_copies_status CHECK (copy_status IN ('AVAILABLE', 'ISSUED', 'MAINTENANCE'))
) ENGINE=InnoDB;

-- 4. Loan (Borrowing transactions for a specific BookCopy and Member)
CREATE TABLE IF NOT EXISTS loans (
    loan_id BIGINT NOT NULL AUTO_INCREMENT,
    loan_number VARCHAR(40) NOT NULL,
    copy_id BIGINT NOT NULL,
    member_id BIGINT NOT NULL,
    issue_date DATE NOT NULL,
    due_date DATE NOT NULL,
    return_date DATE NULL,
    loan_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    PRIMARY KEY (loan_id),
    CONSTRAINT uk_loans_loan_number UNIQUE (loan_number),
    CONSTRAINT fk_loans_copy
        FOREIGN KEY (copy_id) REFERENCES book_copies (copy_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_loans_member
        FOREIGN KEY (member_id) REFERENCES members (member_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_loans_status CHECK (loan_status IN ('ACTIVE', 'RETURNED', 'OVERDUE'))
) ENGINE=InnoDB;

-- 5. Reservation (Title-level reservations when no copy is available)
CREATE TABLE IF NOT EXISTS reservations (
    reservation_id BIGINT NOT NULL AUTO_INCREMENT,
    book_id BIGINT NOT NULL,
    member_id BIGINT NOT NULL,
    reservation_date DATE NOT NULL,
    expiry_date DATE NOT NULL,
    reservation_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    PRIMARY KEY (reservation_id),
    CONSTRAINT fk_reservations_book
        FOREIGN KEY (book_id) REFERENCES books (book_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reservations_member
        FOREIGN KEY (member_id) REFERENCES members (member_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_reservations_status CHECK (reservation_status IN ('ACTIVE', 'FULFILLED', 'CANCELLED', 'EXPIRED'))
) ENGINE=InnoDB;
