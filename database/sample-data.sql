-- Sample seed data for Library Catalog, Membership and Lending System
-- Run database/schema.sql first on a fresh library_db so AUTO_INCREMENT IDs start at 1.
-- Counts: 18 books, 15 members, 32 book copies, 16 loans, 10 reservations.
-- Invariants:
--   * Strictly uses AVAILABLE / ISSUED / MAINTENANCE (matches schema.sql CHECK constraint).
--   * Every ISSUED copy matches exactly one ACTIVE or OVERDUE loan (10 total).
--   * Books 15 and 16 have 0 available copies (ideal for testing reservations).
--   * Books 17 and 18 have 0 copies and 0 reservations (ideal for testing book deletion).
--   * Members 11 (ACTIVE), 13 (INACTIVE), and 15 (SUSPENDED) have 0 loans/reservations.

USE library_db;

-- 1. Books (18 titles across Technology, Fiction, Science, History, Education)
INSERT INTO books (isbn, title, author_name, publisher, category, publication_year) VALUES
('978-0132350884', 'Clean Code', 'Robert C. Martin', 'Prentice Hall', 'Technology', 2008),
('978-0201633610', 'Design Patterns', 'Erich Gamma', 'Addison-Wesley', 'Technology', 1994),
('978-0134685991', 'Effective Java', 'Joshua Bloch', 'Addison-Wesley', 'Technology', 2018),
('978-0262033848', 'Introduction to Algorithms', 'Thomas H. Cormen', 'MIT Press', 'Technology', 2009),
('978-0135957059', 'The Pragmatic Programmer', 'David Thomas', 'Addison-Wesley', 'Technology', 2019),
('978-1449373320', 'Designing Data-Intensive Applications', 'Martin Kleppmann', 'O''Reilly Media', 'Technology', 2017),
('978-0141439518', 'Pride and Prejudice', 'Jane Austen', 'Penguin Classics', 'Fiction', 1813),
('978-0451524935', '1984', 'George Orwell', 'Signet Classics', 'Fiction', 1949),
('978-0441172719', 'Dune', 'Frank Herbert', 'Ace Books', 'Fiction', 1965),
('978-0061120084', 'To Kill a Mockingbird', 'Harper Lee', 'Harper Perennial', 'Fiction', 1960),
('978-0553380163', 'A Brief History of Time', 'Stephen Hawking', 'Bantam Books', 'Science', 1988),
('978-0345539434', 'Cosmos', 'Carl Sagan', 'Ballantine Books', 'Science', 1980),
('978-0198788607', 'The Selfish Gene', 'Richard Dawkins', 'Oxford University Press', 'Science', 2016),
('978-0062316097', 'Sapiens', 'Yuval Noah Harari', 'Harper', 'History', 2015),
('978-0393354324', 'Guns, Germs, and Steel', 'Jared Diamond', 'W. W. Norton', 'History', 2017),
('978-0674979857', 'Make It Stick', 'Peter C. Brown', 'Harvard University Press', 'Education', 2014),
('978-0307961594', 'The Silk Roads', 'Peter Frankopan', 'Vintage Books', 'History', 2015),
('978-0205309023', 'The Elements of Style', 'William Strunk Jr.', 'Pearson', 'Education', 1999);

-- 2. Members (15 patrons: 11 ACTIVE, 2 INACTIVE, 2 SUSPENDED)
INSERT INTO members (membership_number, full_name, email, phone, join_date, member_status) VALUES
('MEM-2026-001', 'Aarav Sharma', 'aarav.sharma@example.com', '9876543210', '2026-01-10', 'ACTIVE'),
('MEM-2026-002', 'Priya Nair', 'priya.nair@example.com', '9876543211', '2026-01-22', 'ACTIVE'),
('MEM-2026-003', 'Vikram Rao', 'vikram.rao@example.com', '9876543212', '2026-02-05', 'ACTIVE'),
('MEM-2026-004', 'Ananya Iyer', 'ananya.iyer@example.com', '9876543213', '2026-02-18', 'ACTIVE'),
('MEM-2026-005', 'Kabir Mehta', 'kabir.mehta@example.com', '9876543214', '2026-03-03', 'ACTIVE'),
('MEM-2026-006', 'Diya Kulkarni', 'diya.kulkarni@example.com', '9876543215', '2026-03-19', 'ACTIVE'),
('MEM-2026-007', 'Siddharth Joshi', 'siddharth.joshi@example.com', '9876543216', '2026-04-02', 'ACTIVE'),
('MEM-2026-008', 'Meera Krishnan', 'meera.krishnan@example.com', '9876543217', '2026-04-21', 'ACTIVE'),
('MEM-2026-009', 'Arjun Deshmukh', 'arjun.deshmukh@example.com', '9876543218', '2026-05-11', 'ACTIVE'),
('MEM-2026-010', 'Sneha Menon', 'sneha.menon@example.com', '9876543219', '2026-06-08', 'ACTIVE'),
('MEM-2026-011', 'Nikhil Patil', 'nikhil.patil@example.com', '9876543220', '2026-07-14', 'ACTIVE'),
('MEM-2026-012', 'Rohan Verma', 'rohan.verma@example.com', '9876543221', '2026-03-01', 'INACTIVE'),
('MEM-2026-013', 'Kavya Bhat', 'kavya.bhat@example.com', '9876543222', '2026-05-27', 'INACTIVE'),
('MEM-2026-014', 'Ishaan Gupta', 'ishaan.gupta@example.com', '9876543223', '2026-04-15', 'SUSPENDED'),
('MEM-2026-015', 'Tanvi Reddy', 'tanvi.reddy@example.com', '9876543224', '2026-08-09', 'SUSPENDED');

-- 3. Book Copies (32 copies: 18 AVAILABLE, 10 ISSUED, 4 MAINTENANCE)
-- Books 15 and 16 have 0 AVAILABLE copies; Books 17 and 18 have 0 copies.
INSERT INTO book_copies (book_id, accession_number, shelf_location, copy_status, condition_notes) VALUES
(1, 'ACC-1001', 'CS-A1', 'ISSUED', 'Good condition'),
(1, 'ACC-1002', 'CS-A1', 'AVAILABLE', 'New copy'),
(1, 'ACC-1003', 'CS-A1', 'AVAILABLE', 'Light pencil marks on margins'),
(2, 'ACC-1004', 'CS-B2', 'AVAILABLE', 'Minor cover wear'),
(2, 'ACC-1005', 'CS-B2', 'ISSUED', 'Good condition'),
(3, 'ACC-1006', 'CS-A3', 'MAINTENANCE', 'Loose binding'),
(3, 'ACC-1007', 'CS-A3', 'AVAILABLE', 'New copy'),
(4, 'ACC-1008', 'CS-C1', 'ISSUED', 'Hardcover, intact'),
(4, 'ACC-1009', 'CS-C1', 'AVAILABLE', 'Good condition'),
(5, 'ACC-1010', 'CS-A2', 'AVAILABLE', '20th anniversary edition'),
(5, 'ACC-1011', 'CS-A2', 'ISSUED', 'Good condition'),
(6, 'ACC-1012', 'CS-D1', 'AVAILABLE', 'Clean pages'),
(6, 'ACC-1013', 'CS-D1', 'AVAILABLE', 'New copy'),
(7, 'ACC-1014', 'FIC-A1', 'ISSUED', 'Good condition'),
(7, 'ACC-1015', 'FIC-A1', 'AVAILABLE', 'Paperback, slight crease'),
(8, 'ACC-1016', 'FIC-B2', 'AVAILABLE', 'Good condition'),
(8, 'ACC-1017', 'FIC-B2', 'MAINTENANCE', 'Water damage on back cover'),
(9, 'ACC-1018', 'FIC-C1', 'ISSUED', 'Good condition'),
(9, 'ACC-1019', 'FIC-C1', 'AVAILABLE', 'Like new'),
(10, 'ACC-1020', 'FIC-A3', 'AVAILABLE', 'Good condition'),
(10, 'ACC-1021', 'FIC-A3', 'AVAILABLE', 'Good condition'),
(11, 'ACC-1022', 'SCI-A1', 'ISSUED', 'Illustrated edition'),
(11, 'ACC-1023', 'SCI-A1', 'AVAILABLE', 'Good condition'),
(12, 'ACC-1024', 'SCI-A2', 'AVAILABLE', 'Good condition'),
(12, 'ACC-1025', 'SCI-A2', 'MAINTENANCE', 'Missing dust jacket, torn page 42'),
(13, 'ACC-1026', 'SCI-B1', 'AVAILABLE', '40th anniversary edition'),
(14, 'ACC-1027', 'HIS-A1', 'ISSUED', 'Good condition'),
(14, 'ACC-1028', 'HIS-A1', 'AVAILABLE', 'New copy'),
(15, 'ACC-1029', 'HIS-A2', 'ISSUED', 'Good condition'),
(15, 'ACC-1030', 'HIS-A2', 'MAINTENANCE', 'Spine needs regluing'),
(16, 'ACC-1031', 'EDU-A1', 'ISSUED', 'Good condition'),
(13, 'ACC-1032', 'SCI-B1', 'AVAILABLE', 'Good condition');

-- 4. Loans (16 loans: 6 ACTIVE, 4 OVERDUE, 6 RETURNED)
-- The 10 open loans (ACTIVE + OVERDUE) map 1-to-1 to the 10 ISSUED copies above.
INSERT INTO loans (loan_number, copy_id, member_id, issue_date, due_date, return_date, loan_status) VALUES
('LN-2026-001', 1, 1, '2026-12-01', '2026-12-15', NULL, 'OVERDUE'),
('LN-2026-002', 5, 2, '2026-12-12', '2026-12-26', NULL, 'ACTIVE'),
('LN-2026-003', 8, 3, '2026-12-11', '2026-12-25', NULL, 'ACTIVE'),
('LN-2026-004', 11, 4, '2026-11-28', '2026-12-12', NULL, 'OVERDUE'),
('LN-2026-005', 14, 5, '2026-12-13', '2026-12-27', NULL, 'ACTIVE'),
('LN-2026-006', 18, 6, '2026-12-15', '2026-12-29', NULL, 'ACTIVE'),
('LN-2026-007', 22, 7, '2026-11-25', '2026-12-09', NULL, 'OVERDUE'),
('LN-2026-008', 27, 8, '2026-12-16', '2026-12-30', NULL, 'ACTIVE'),
('LN-2026-009', 29, 9, '2026-12-17', '2026-12-31', NULL, 'ACTIVE'),
('LN-2026-010', 31, 10, '2026-11-30', '2026-12-14', NULL, 'OVERDUE'),
('LN-2026-011', 2, 1, '2026-10-05', '2026-10-19', '2026-10-17', 'RETURNED'),
('LN-2026-012', 4, 3, '2026-10-10', '2026-10-24', '2026-10-23', 'RETURNED'),
('LN-2026-013', 16, 5, '2026-11-01', '2026-11-15', '2026-11-18', 'RETURNED'),
('LN-2026-014', 20, 12, '2026-09-02', '2026-09-16', '2026-09-15', 'RETURNED'),
('LN-2026-015', 24, 14, '2026-10-12', '2026-10-26', '2026-11-05', 'RETURNED'),
('LN-2026-016', 17, 6, '2026-11-05', '2026-11-19', '2026-11-19', 'RETURNED');

-- 5. Reservations (10 reservations: 4 ACTIVE, 2 FULFILLED, 2 CANCELLED, 2 EXPIRED)
-- No duplicate ACTIVE (book_id, member_id) pairs; expiry_date >= reservation_date.
INSERT INTO reservations (book_id, member_id, reservation_date, expiry_date, reservation_status) VALUES
(1, 2, '2026-12-16', '2026-12-23', 'ACTIVE'),
(15, 1, '2026-12-17', '2026-12-24', 'ACTIVE'),
(15, 3, '2026-12-18', '2026-12-25', 'ACTIVE'),
(16, 4, '2026-12-18', '2026-12-25', 'ACTIVE'),
(4, 3, '2026-12-05', '2026-12-12', 'FULFILLED'),
(7, 5, '2026-12-06', '2026-12-13', 'FULFILLED'),
(2, 7, '2026-11-20', '2026-11-27', 'CANCELLED'),
(9, 8, '2026-11-22', '2026-11-29', 'CANCELLED'),
(5, 10, '2026-11-01', '2026-11-08', 'EXPIRED'),
(11, 12, '2026-10-15', '2026-10-22', 'EXPIRED');
