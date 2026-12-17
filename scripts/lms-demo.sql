-- Demo library for the Library Management System screenshot, loaded into a throwaway lms_demo database after the
-- LMS's own migrations and database/seed/001_seed_data.sql. Never run it against a real database.

INSERT INTO categories (name) SELECT v FROM (VALUES ('African literature'), ('Science'), ('History'), ('Children'), ('Business')) AS t(v)
 WHERE NOT EXISTS (SELECT 1 FROM categories c WHERE c.name = t.v);

INSERT INTO authors (name) SELECT v FROM (VALUES
  ('Chimamanda Ngozi Adichie'), ('Wole Soyinka'), ('Margaret Ogola'), ('Meja Mwangi'), ('Grace Ogot'), ('Binyavanga Wainaina'),
  ('Wangari Maathai'), ('Yaa Gyasi'), ('Stephen Hawking'), ('Yuval Noah Harari'), ('Carl Sagan'), ('Jane Austen'),
  ('George Orwell'), ('Roald Dahl'), ('Malcolm Gladwell'), ('Barack Obama'), ('Nelson Mandela'), ('Tsitsi Dangarembga')) AS t(v)
 WHERE NOT EXISTS (SELECT 1 FROM authors a WHERE a.name = t.v);

INSERT INTO books (isbn, title, category_id, published_year, price)
SELECT t.isbn, t.title, (SELECT min(id) FROM categories WHERE name = t.category), t.year, t.price
  FROM (VALUES
    ('9780007200283', 'Half of a Yellow Sun', 'African literature', 2006, 1400),
    ('9780307455925', 'Americanah', 'African literature', 2013, 1500),
    ('9780143039471', 'The Lion and the Jewel', 'African literature', 1963, 600),
    ('9789966882055', 'The River and the Source', 'African literature', 1994, 900),
    ('9789966250359', 'Going Down River Road', 'African literature', 1976, 850),
    ('9789966253282', 'The Promised Land', 'African literature', 1966, 800),
    ('9781555977221', 'One Day I Will Write About This Place', 'African literature', 2011, 1300),
    ('9780307263483', 'Unbowed', 'History', 2006, 1200),
    ('9781101947135', 'Homegoing', 'African literature', 2016, 1450),
    ('9780553380163', 'A Brief History of Time', 'Science', 1988, 1100),
    ('9780062316097', 'Sapiens', 'History', 2011, 1600),
    ('9780345539434', 'Cosmos', 'Science', 1980, 1250),
    ('9780141439518', 'Pride and Prejudice', 'Classics', 1813, 500),
    ('9780451524935', '1984', 'Classics', 1949, 650),
    ('9780142410387', 'Matilda', 'Children', 1988, 700),
    ('9780142410318', 'Charlie and the Chocolate Factory', 'Children', 1964, 700),
    ('9780316017930', 'Outliers', 'Business', 2008, 1300),
    ('9781524763169', 'A Promised Land', 'History', 2020, 2200),
    ('9780316548182', 'Long Walk to Freedom', 'History', 1994, 1500),
    ('9781555975661', 'Nervous Conditions', 'African literature', 1988, 950)
  ) AS t(isbn, title, category, year, price)
ON CONFLICT DO NOTHING;

INSERT INTO book_authors (book_id, author_id)
SELECT b.id, (SELECT min(id) FROM authors WHERE name = t.author)
  FROM (VALUES
    ('9780007200283', 'Chimamanda Ngozi Adichie'), ('9780307455925', 'Chimamanda Ngozi Adichie'), ('9780143039471', 'Wole Soyinka'),
    ('9789966882055', 'Margaret Ogola'), ('9789966250359', 'Meja Mwangi'), ('9789966253282', 'Grace Ogot'),
    ('9781555977221', 'Binyavanga Wainaina'), ('9780307263483', 'Wangari Maathai'), ('9781101947135', 'Yaa Gyasi'),
    ('9780553380163', 'Stephen Hawking'), ('9780062316097', 'Yuval Noah Harari'), ('9780345539434', 'Carl Sagan'),
    ('9780141439518', 'Jane Austen'), ('9780451524935', 'George Orwell'), ('9780142410387', 'Roald Dahl'),
    ('9780142410318', 'Roald Dahl'), ('9780316017930', 'Malcolm Gladwell'), ('9781524763169', 'Barack Obama'),
    ('9780316548182', 'Nelson Mandela'), ('9781555975661', 'Tsitsi Dangarembga')
  ) AS t(isbn, author)
  JOIN books b ON b.isbn = t.isbn
ON CONFLICT DO NOTHING;

-- Two or three copies of every title.
INSERT INTO copies (book_id, barcode, branch_id, acquired_at)
SELECT b.id, 'LIB-' || lpad(b.id::text, 4, '0') || '-' || n, (SELECT min(id) FROM branches), now() - (b.id * 9 || ' days')::interval
  FROM books b CROSS JOIN generate_series(1, 3) AS n
 WHERE n <= 2 + (b.id % 2)
   AND NOT EXISTS (SELECT 1 FROM copies c WHERE c.book_id = b.id AND c.barcode = 'LIB-' || lpad(b.id::text, 4, '0') || '-' || n);

INSERT INTO members (full_name, email, phone, membership_type_id, status, joined_at, expires_at)
SELECT t.name, lower(replace(t.name, ' ', '.')) || '@example.com', t.phone, (SELECT min(id) FROM membership_types), 'ACTIVE',
       now() - (t.months || ' months')::interval, now() + interval '1 year'
  FROM (VALUES
    ('Amina Wanjiru', '0711000101', 14), ('Brian Otieno', '0711000102', 11), ('Cynthia Achieng', '0711000103', 9), ('Daniel Kamau', '0711000104', 8),
    ('Esther Njeri', '0711000105', 7), ('Faith Mutua', '0711000106', 6), ('George Mwangi', '0711000107', 6), ('Hannah Chebet', '0711000108', 5),
    ('Isaac Kiprotich', '0711000109', 4), ('Joy Wambui', '0711000110', 4), ('Kevin Omondi', '0711000111', 3), ('Lucy Akinyi', '0711000112', 3),
    ('Mark Mutiso', '0711000113', 2), ('Nancy Moraa', '0711000114', 2), ('Oscar Kimani', '0711000115', 1), ('Purity Nyambura', '0711000116', 1)
  ) AS t(name, phone, months)
 WHERE NOT EXISTS (SELECT 1 FROM members m WHERE m.full_name = t.name);
UPDATE members SET member_no = 'MEM-' || LPAD(id::text, 6, '0') WHERE member_no IS NULL;

-- A month of returned loans, then today's: some on time, a few overdue.
INSERT INTO loans (copy_id, member_id, issued_by, issued_at, due_at, returned_at, status)
SELECT c.id, m.id, (SELECT min(id) FROM users), now() - ((30 - g) || ' days')::interval - interval '3 hours',
       now() - ((30 - g) || ' days')::interval + interval '14 days', now() - ((30 - g) || ' days')::interval + ((2 + g % 9) || ' days')::interval, 'RETURNED'
  FROM generate_series(1, 26) AS g
  JOIN LATERAL (SELECT id FROM copies ORDER BY id OFFSET (g * 7) % (SELECT count(*) FROM copies) LIMIT 1) c ON true
  JOIN LATERAL (SELECT id FROM members ORDER BY id OFFSET g % (SELECT count(*) FROM members) LIMIT 1) m ON true
 WHERE NOT EXISTS (SELECT 1 FROM loans WHERE status = 'RETURNED');

WITH pick AS (
  SELECT c.id AS copy_id, row_number() OVER (ORDER BY c.id) AS n
    FROM copies c WHERE c.status = 'AVAILABLE' AND c.barcode LIKE 'LIB-%-1'
)
INSERT INTO loans (copy_id, member_id, issued_by, issued_at, due_at, status)
SELECT p.copy_id, m.id, (SELECT min(id) FROM users),
       now() - ((p.n * 2) || ' days')::interval,
       now() - ((p.n * 2) || ' days')::interval + interval '14 days', 'ACTIVE'
  FROM pick p
  JOIN LATERAL (SELECT id FROM members ORDER BY id OFFSET (p.n * 3) % (SELECT count(*) FROM members) LIMIT 1) m ON true
 WHERE p.n <= 12 AND NOT EXISTS (SELECT 1 FROM loans WHERE status = 'ACTIVE');
UPDATE copies SET status = 'LOANED' WHERE id IN (SELECT copy_id FROM loans WHERE status = 'ACTIVE');

-- Fines for late returns, some paid at the desk.
INSERT INTO fines (member_id, loan_id, amount, paid_amount, reason, status, created_at)
SELECT l.member_id, l.id, 20 * (1 + l.id % 6), CASE WHEN l.id % 3 = 0 THEN 20 * (1 + l.id % 6) ELSE 0 END, 'OVERDUE',
       CASE WHEN l.id % 3 = 0 THEN 'PAID' ELSE 'UNPAID' END, l.issued_at + interval '16 days'
  FROM loans l
 WHERE l.id % 4 = 0 AND NOT EXISTS (SELECT 1 FROM fines);

-- Cash taken at the desk for the paid fines, and a named librarian instead of "Administrator".
INSERT INTO payments (fine_id, amount, method, reference, status, received_by, created_at)
SELECT f.id, f.paid_amount, 'CASH', 'DESK-' || f.id, 'COMPLETED', (SELECT min(id) FROM users), f.created_at + interval '2 days'
  FROM fines f
 WHERE f.status = 'PAID' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.fine_id = f.id);
UPDATE users SET full_name = 'Grace Njoroge' WHERE full_name = 'Administrator';
