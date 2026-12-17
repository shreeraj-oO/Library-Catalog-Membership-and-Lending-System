-- Sample seed data for testing Library Catalog, Membership and Lending System
USE library_db;

INSERT INTO books (isbn, title, author_name, publisher, category, publication_year) VALUES
('978-0132350884', 'Clean Code', 'Robert C. Martin', 'Prentice Hall', 'Software Engineering', 2008),
('978-0201633610', 'Design Patterns', 'Erich Gamma', 'Addison-Wesley', 'Software Engineering', 1994),
('978-0134685991', 'Effective Java', 'Joshua Bloch', 'Addison-Wesley', 'Programming', 2018);

INSERT INTO members (membership_number, full_name, email, phone, join_date, member_status) VALUES
('MEM-2026-001', 'Aarav Sharma', 'aarav.sharma@example.com', '9876543210', '2026-01-10', 'ACTIVE'),
('MEM-2026-002', 'Priya Nair', 'priya.nair@example.com', '9876543211', '2026-02-15', 'ACTIVE'),
('MEM-2026-003', 'Rohan Verma', 'rohan.verma@example.com', '9876543212', '2026-03-01', 'INACTIVE');

INSERT INTO book_copies (book_id, accession_number, shelf_location, copy_status, condition_notes) VALUES
(1, 'ACC-1001', 'CS-A1', 'ISSUED', 'Good condition'),
(1, 'ACC-1002', 'CS-A1', 'AVAILABLE', 'New copy'),
(2, 'ACC-1003', 'CS-B2', 'AVAILABLE', 'Minor cover wear'),
(3, 'ACC-1004', 'CS-A3', 'MAINTENANCE', 'Loose binding');

INSERT INTO loans (loan_number, copy_id, member_id, issue_date, due_date, return_date, loan_status) VALUES
('LN-2026-001', 1, 1, '2026-12-01', '2026-12-15', NULL, 'OVERDUE');

INSERT INTO reservations (book_id, member_id, reservation_date, expiry_date, reservation_status) VALUES
(1, 2, '2026-12-10', '2026-12-17', 'ACTIVE');
