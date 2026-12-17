-- Demo touches for npm run record:hospital, applied to the throwaway hms_demo database after HMS's own
-- schema.sql and seed.sql. Never run it against a real database.

-- The seed is dated June 2026; move its dates so today's views have something in them.
DO $$
DECLARE r record; shift int := current_date - date '2026-06-30';
BEGIN
  FOR r IN SELECT c.table_name, c.column_name, c.data_type FROM information_schema.columns c
           JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema AND t.table_type = 'BASE TABLE'
           WHERE c.table_schema = 'public' AND c.data_type IN ('date', 'timestamp without time zone', 'timestamp with time zone')
             AND c.column_name NOT IN ('created_at', 'updated_at', 'applied_at', 'password_changed_at', 'last_login', 'locked_until', 'date_of_birth', 'dob', 'hire_date', 'expiry_date', 'manufacture_date')
             AND c.table_name NOT ILIKE '%migration%'
  LOOP
    EXECUTE format('UPDATE %I SET %I = %I + %s WHERE %I IS NOT NULL', r.table_name, r.column_name, r.column_name,
                   CASE WHEN r.data_type = 'date' THEN shift::text ELSE quote_literal(shift || ' days') || '::interval' END, r.column_name);
  END LOOP;
END $$;

UPDATE users SET first_name = 'Mary', last_name = 'Wanjiku' WHERE email = 'admin@hms.local';

-- Specimens for the seeded lab tests, so Specimen Tracking is not empty.
INSERT INTO lab_specimens (id, lab_test_id, barcode, specimen_type, status, specimen_condition, volume_ml, storage_location, collected_by, collected_at, rejection_reason) VALUES
('spc-001', 'lab-001', 'SPC-260412', 'Whole blood (EDTA)', 'COMPLETED', 'Good', 4, 'Haematology rack A', 'Nurse Grace Akinyi', now() - interval '3 days', NULL),
('spc-002', 'lab-002', 'SPC-260418', 'Serum', 'COMPLETED', 'Good', 5, 'Chemistry fridge 2', 'Nurse Grace Akinyi', now() - interval '2 days', NULL),
('spc-003', 'lab-004', 'SPC-260431', 'Cerebrospinal fluid', 'PROCESSING', 'Good', 2, 'Microbiology bench 1', 'Dr. Raj Patel', now() - interval '5 hours', NULL),
('spc-004', 'lab-003', 'SPC-260437', 'Whole blood (EDTA)', 'IN_TRANSIT', 'Good', 3, NULL, 'Nurse Peter Mwangi', now() - interval '40 minutes', NULL),
('spc-005', 'lab-003', 'SPC-260429', 'Whole blood (EDTA)', 'REJECTED', 'Haemolysed', 3, NULL, 'Nurse Peter Mwangi', now() - interval '2 hours', 'Sample haemolysed in transit; recollected');
UPDATE lab_tests SET status = 'COLLECTED' WHERE id = 'lab-003';
