-- Demo data for npm run record:sms (adapted from SMS/backend/scripts/throwaway/02-seed.sql for the single-school build).
-- Loaded into the throwaway sms_demo database only; never run it against a real one.
DO $$
DECLARE
  owner_hash text;
  s1 uuid; s2 uuid; yr uuid; tm uuid;
  g1 uuid; g2 uuid; g3 uuid; st1 uuid; st2 uuid; st3 uuid;
  maths uuid; sci uuid; eng uuid;
  u_admin uuid; u_teacher uuid; u_parent uuid; u_student uuid; u_bursar uuid;
  stf uuid; guard uuid; learner uuid;
  p1 uuid; p2 uuid; p3 uuid; p4 uuid;
  r record; i int; d int; sid uuid; inv uuid; ex1 uuid; ex2 uuid; ex3 uuid; sess uuid; inv_total numeric; paid numeric; plan_a uuid; plan_b uuid;
  streams uuid[]; grades uuid[]; grade_of uuid; stream_of uuid; made int := 0;
BEGIN
  SELECT password_hash INTO owner_hash FROM users WHERE email = 'principal@demo.invalid';
  IF owner_hash IS NULL THEN RAISE EXCEPTION 'start the throwaway backend first so the owner exists'; END IF;

  UPDATE schools SET name = 'Riverside Academy', code = 'RVA-001', email = 'info@riverside.invalid' RETURNING id INTO s1;
  UPDATE users SET full_name = 'Grace Mwangi' WHERE email = 'principal@demo.invalid';
  INSERT INTO academic_years(school_id, name) VALUES (s1, '2026') RETURNING id INTO yr;
  INSERT INTO terms(school_id, academic_year_id, name, active) VALUES (s1, yr, 'Term 3', true) RETURNING id INTO tm;
  INSERT INTO grades(school_id, name, level) VALUES (s1, 'Grade 4', 4) RETURNING id INTO g1;
  INSERT INTO grades(school_id, name, level) VALUES (s1, 'Grade 5', 5) RETURNING id INTO g2;
  INSERT INTO grades(school_id, name, level) VALUES (s1, 'Grade 6', 6) RETURNING id INTO g3;
  INSERT INTO streams(school_id, grade_id, name) VALUES (s1, g1, 'East') RETURNING id INTO st1;
  INSERT INTO streams(school_id, grade_id, name) VALUES (s1, g2, 'East') RETURNING id INTO st2;
  INSERT INTO streams(school_id, grade_id, name) VALUES (s1, g3, 'East') RETURNING id INTO st3;
  INSERT INTO subjects(school_id, name, code) VALUES (s1, 'Mathematics', 'MATH') RETURNING id INTO maths;
  INSERT INTO subjects(school_id, name, code) VALUES (s1, 'Science', 'SCI') RETURNING id INTO sci;
  INSERT INTO subjects(school_id, name, code) VALUES (s1, 'English', 'ENG') RETURNING id INTO eng;
  grades := ARRAY[g1, g2, g3]; streams := ARRAY[st1, st2, st3];

  -- Logins (all share the owner's throwaway password hash)
  INSERT INTO users(school_id, email, password_hash, full_name, must_change_password) VALUES (s1, 'admin@riverside.invalid', owner_hash, 'Daniel Kiprop', false) RETURNING id INTO u_admin;
  INSERT INTO users(school_id, email, password_hash, full_name, must_change_password) VALUES (s1, 'teacher@riverside.invalid', owner_hash, 'Tom Odhiambo', false) RETURNING id INTO u_teacher;
  INSERT INTO users(school_id, email, password_hash, full_name, must_change_password) VALUES (s1, 'parent@riverside.invalid', owner_hash, 'Pauline Achieng', false) RETURNING id INTO u_parent;
  INSERT INTO users(school_id, email, password_hash, full_name, must_change_password) VALUES (s1, 'student@riverside.invalid', owner_hash, 'Sam Otieno', false) RETURNING id INTO u_student;
  INSERT INTO users(school_id, email, password_hash, full_name, must_change_password) VALUES (s1, 'bursar@riverside.invalid', owner_hash, 'Bella Njeri', false) RETURNING id INTO u_bursar;
  INSERT INTO user_roles(user_id, role_id) SELECT u_admin, id FROM roles WHERE name = 'ADMIN' AND school_id IS NULL;
  INSERT INTO user_roles(user_id, role_id) SELECT u_teacher, id FROM roles WHERE name = 'TEACHER' AND school_id IS NULL;
  INSERT INTO user_roles(user_id, role_id) SELECT u_parent, id FROM roles WHERE name = 'PARENT' AND school_id IS NULL;
  INSERT INTO user_roles(user_id, role_id) SELECT u_student, id FROM roles WHERE name = 'STUDENT' AND school_id IS NULL;
  INSERT INTO user_roles(user_id, role_id) SELECT u_bursar, id FROM roles WHERE name = 'BURSAR' AND school_id IS NULL;

  -- Staff
  INSERT INTO staff(school_id, staff_no, first_name, last_name, gender, staff_type, email, user_id, status) VALUES (s1, 'T-001', 'Tom', 'Odhiambo', 'MALE', 'TEACHING', 'teacher@riverside.invalid', u_teacher, 'ACTIVE') RETURNING id INTO stf;
  INSERT INTO staff(school_id, staff_no, first_name, last_name, gender, staff_type, status) VALUES (s1, 'T-002', 'Grace', 'Wanjiru', 'FEMALE', 'TEACHING', 'ACTIVE'), (s1, 'S-003', 'Peter', 'Otieno', 'MALE', 'NON_TEACHING', 'ACTIVE');
  INSERT INTO teacher_assignments(school_id, staff_id, subject_id, stream_id) VALUES (s1, stf, maths, st1), (s1, stf, maths, st2), (s1, stf, sci, st3);

  -- Timetable: Tom teaches every weekday
  INSERT INTO periods(school_id, name, start_time, end_time, sort_order) VALUES (s1, 'Period 1', '08:00', '08:40', 1) RETURNING id INTO p1;
  INSERT INTO periods(school_id, name, start_time, end_time, sort_order) VALUES (s1, 'Period 2', '08:40', '09:20', 2) RETURNING id INTO p2;
  INSERT INTO periods(school_id, name, start_time, end_time, sort_order) VALUES (s1, 'Period 3', '10:00', '10:40', 3) RETURNING id INTO p3;
  FOR d IN 1..7 LOOP
    INSERT INTO timetable_slots(school_id, stream_id, period_id, day_of_week, subject_id, staff_id) VALUES
      (s1, st1, p1, d, maths, stf), (s1, st2, p2, d, maths, stf), (s1, st3, p3, d, sci, stf), (s1, st1, p3, d, eng, NULL), (s1, st1, p2, d, sci, NULL);
  END LOOP;

  -- Learners: 36 across three grades, plus linked student/parent
  FOR i IN 1..36 LOOP
    grade_of := grades[1 + (i % 3)]; stream_of := streams[1 + (i % 3)];
    INSERT INTO students(school_id, admission_no, first_name, last_name, gender, status, current_grade_id, current_stream_id, created_at)
    VALUES (s1, 'ADM-' || lpad(i::text, 3, '0'), split_part((ARRAY['Amina Wanjiru','Brian Otieno','Cynthia Achieng','Daniel Kamau','Esther Njeri','Faith Mutua','George Mwangi','Hannah Chebet','Isaac Kiprotich','Joy Wambui','Kevin Omondi','Lucy Akinyi','Mark Mutiso','Nancy Moraa','Oscar Kimani','Purity Nyambura','Quincy Langat','Rose Atieno','Samuel Ndungu','Teresa Wairimu','Victor Ochieng','Winnie Jepkosgei','Xavier Mugo','Yvonne Kerubo','Zack Onyango','Agnes Muthoni','Benson Korir','Caroline Adhiambo','Dennis Maina','Eunice Wanjiku','Felix Ouma','Gladys Nekesa','Henry Kibet','Irene Nduta','James Wekesa','Ken Barasa'])[i], ' ', 1), split_part((ARRAY['Amina Wanjiru','Brian Otieno','Cynthia Achieng','Daniel Kamau','Esther Njeri','Faith Mutua','George Mwangi','Hannah Chebet','Isaac Kiprotich','Joy Wambui','Kevin Omondi','Lucy Akinyi','Mark Mutiso','Nancy Moraa','Oscar Kimani','Purity Nyambura','Quincy Langat','Rose Atieno','Samuel Ndungu','Teresa Wairimu','Victor Ochieng','Winnie Jepkosgei','Xavier Mugo','Yvonne Kerubo','Zack Onyango','Agnes Muthoni','Benson Korir','Caroline Adhiambo','Dennis Maina','Eunice Wanjiku','Felix Ouma','Gladys Nekesa','Henry Kibet','Irene Nduta','James Wekesa','Ken Barasa'])[i], ' ', 2), CASE WHEN i % 2 = 0 THEN 'FEMALE' ELSE 'MALE' END,
            CASE WHEN i = 36 THEN 'TRANSFERRED' ELSE 'ACTIVE' END, grade_of, stream_of, now() - ((36 - i) * interval '5 days'))
    RETURNING id INTO sid;
    IF i = 1 THEN
      UPDATE students SET user_id = u_student, first_name = 'Sam', last_name = 'Otieno' WHERE id = sid;
      learner := sid;
    END IF;
  END LOOP;
  INSERT INTO guardians(school_id, full_name, phone, email, relationship, user_id) VALUES (s1, 'Pauline Achieng', '0700000000', 'parent@riverside.invalid', 'MOTHER', u_parent) RETURNING id INTO guard;
  INSERT INTO student_guardians(student_id, guardian_id, is_primary) VALUES (learner, guard, true);
  INSERT INTO student_guardians(student_id, guardian_id, is_primary) SELECT id, guard, false FROM students WHERE admission_no = 'ADM-002';

  -- Fees: an invoice per active learner (older ones for some), payments, ledger, expenses
  i := 0;
  FOR r IN SELECT id FROM students WHERE school_id = s1 AND status = 'ACTIVE' ORDER BY admission_no LOOP
    i := i + 1;
    inv_total := 45000;
    paid := CASE WHEN i % 4 = 0 THEN 0 WHEN i % 4 = 1 THEN 45000 WHEN i % 4 = 2 THEN 20000 ELSE 30000 END;
    INSERT INTO invoices(school_id, student_id, term_id, grade_id, invoice_no, total, amount_paid, status, created_at)
    VALUES (s1, r.id, tm, grades[1 + (i % 3)], 'INV-' || lpad(i::text, 4, '0'), inv_total, paid,
            CASE WHEN paid = 0 THEN 'UNPAID' WHEN paid >= inv_total THEN 'PAID' ELSE 'PARTIAL' END, now() - ((i * 4) % 150) * interval '1 day')
    RETURNING id INTO inv;
    INSERT INTO student_ledger(school_id, student_id, entry_type, amount, reference_type, reference_id, description, created_at) VALUES (s1, r.id, 'DEBIT', inv_total, 'INVOICE', inv, 'Term fees', now() - ((i * 4) % 150) * interval '1 day');
    IF paid > 0 THEN
      INSERT INTO payments(school_id, student_id, invoice_id, amount, method, channel, status, receipt_no, created_at)
      VALUES (s1, r.id, inv, paid, CASE WHEN i % 3 = 0 THEN 'CASH' WHEN i % 3 = 1 THEN 'MPESA' ELSE 'BANK' END, NULL, 'COMPLETED', 'RCT-' || lpad(i::text, 4, '0'), now() - ((i * 3) % 120) * interval '1 day');
      INSERT INTO student_ledger(school_id, student_id, entry_type, amount, reference_type, reference_id, description) VALUES (s1, r.id, 'CREDIT', paid, 'PAYMENT', inv, 'Payment');
    END IF;
  END LOOP;
  -- Fees are also collected "today"
  INSERT INTO payments(school_id, student_id, amount, method, status, receipt_no) SELECT s1, id, 12000, 'MPESA', 'COMPLETED', 'RCT-TODAY' FROM students WHERE admission_no = 'ADM-004';
  INSERT INTO expenses(school_id, category, amount, description, paid_to, method, created_by, created_at) VALUES
    (s1, 'UTILITIES', 18500, 'Electricity', 'KPLC', 'BANK', u_admin, now() - interval '10 days'),
    (s1, 'UTILITIES', 9200, 'Water', 'City Water', 'BANK', u_admin, now() - interval '40 days'),
    (s1, 'SUPPLIES', 14300, 'Stationery', 'Office Plus', 'CASH', u_admin, now() - interval '20 days'),
    (s1, 'MAINTENANCE', 26000, 'Roof repair', 'Builders Ltd', 'BANK', u_admin, now() - interval '65 days'),
    (s1, 'SALARIES', 120000, 'Support staff', 'Payroll', 'BANK', u_admin, now() - interval '5 days');

  -- Attendance: a register per class for each of the last 30 days (weekdays), today included
  FOR d IN 0..29 LOOP
    CONTINUE WHEN extract(isodow FROM current_date - d) > 5;
    FOR i IN 1..3 LOOP
      INSERT INTO attendance_sessions(school_id, stream_id, session_date, type, status, opened_by)
      VALUES (s1, streams[i], current_date - d, 'ROLL_CALL', 'SUBMITTED', u_teacher) RETURNING id INTO sess;
      INSERT INTO attendance_records(school_id, session_id, student_id, status)
      SELECT s1, sess, id, CASE WHEN ((abs(hashtext(id::text || d::text)) % 100) < 8 + (d % 5)) THEN 'ABSENT' WHEN (abs(hashtext(id::text || d::text)) % 100) < 14 THEN 'LATE' ELSE 'PRESENT' END
      FROM students WHERE school_id = s1 AND current_stream_id = streams[i] AND status = 'ACTIVE';
    END LOOP;
  END LOOP;
  -- Tom has not taken the Grade 6 register today
  DELETE FROM attendance_records WHERE session_id IN (SELECT id FROM attendance_sessions WHERE stream_id = st3 AND session_date = current_date);
  DELETE FROM attendance_sessions WHERE stream_id = st3 AND session_date = current_date;

  -- Exams: three published, marks and result summaries
  INSERT INTO exams(school_id, term_id, name, type, max_marks, weight, status, created_at) VALUES (s1, tm, 'CAT 1', 'CAT', 100, 30, 'PUBLISHED', now() - interval '80 days') RETURNING id INTO ex1;
  INSERT INTO exams(school_id, term_id, name, type, max_marks, weight, status, created_at) VALUES (s1, tm, 'CAT 2', 'CAT', 100, 30, 'PUBLISHED', now() - interval '45 days') RETURNING id INTO ex2;
  INSERT INTO exams(school_id, term_id, name, type, max_marks, weight, status, created_at) VALUES (s1, tm, 'End of term', 'END_TERM', 100, 40, 'PUBLISHED', now() - interval '10 days') RETURNING id INTO ex3;
  FOR r IN SELECT id, current_stream_id FROM students WHERE school_id = s1 AND status = 'ACTIVE' LOOP
    FOR i IN 1..3 LOOP
      INSERT INTO marks(school_id, exam_id, subject_id, student_id, stream_id, score, grade)
      SELECT s1, e.id, sj.id, r.id, r.current_stream_id,
             LEAST(98, 38 + (abs(hashtext(r.id::text || e.id::text || sj.id::text)) % 45) + e.bump + CASE sj.name WHEN 'English' THEN 6 WHEN 'Science' THEN -4 ELSE 0 END), 'ME'
      FROM (VALUES (ex1, 0), (ex2, 4), (ex3, 9)) AS e(id, bump), (SELECT id, name FROM subjects WHERE school_id = s1) sj
      WHERE i = 1;
    END LOOP;
    INSERT INTO results_summary(school_id, exam_id, student_id, stream_id, total, average, grade)
    SELECT s1, m.exam_id, r.id, r.current_stream_id, sum(score), round(avg(score), 2), 'ME' FROM marks m WHERE m.student_id = r.id GROUP BY m.exam_id;
  END LOOP;

  -- Admissions pipeline
  FOR i IN 1..14 LOOP
    INSERT INTO applicants(school_id, application_no, first_name, last_name, gender, grade_id, guardian_name, guardian_email, status, source, created_at)
    VALUES (s1, 'APP-' || lpad(i::text, 3, '0'), (ARRAY['Mercy','Allan','Brenda','Collins','Diana','Eric','Fiona','Gideon','Ivy','Jacob','Kendi','Linus','Maureen','Nelson'])[i], (ARRAY['Wanyama','Cheruiyot','Auma','Gitau','Nyokabi','Rotich','Mwende','Okoth','Jeruto','Kariuki','Makena','Simiyu','Awino','Kipchumba'])[i], CASE WHEN i % 2 = 0 THEN 'FEMALE' ELSE 'MALE' END, g1, 'Parent of applicant ' || i, 'g' || i || '@riverside.invalid',
            (ARRAY['RECEIVED','RECEIVED','RECEIVED','UNDER_REVIEW','UNDER_REVIEW','INTERVIEW','INTERVIEW','OFFERED','OFFERED','ACCEPTED','ENROLLED','REJECTED','WITHDRAWN','RECEIVED'])[i], 'WEB', now() - (i * interval '3 days'));
  END LOOP;

  -- Coursework due soon
  INSERT INTO assignments(school_id, stream_id, subject_id, title, due_date, max_score, status, created_by) VALUES
    (s1, st1, maths, 'Fractions worksheet', current_date + 1, 20, 'PUBLISHED', u_teacher),
    (s1, st1, sci, 'Plant life diagram', current_date + 4, 30, 'PUBLISHED', u_teacher),
    (s1, st1, eng, 'Composition: my school', current_date + 9, 40, 'PUBLISHED', u_teacher);

END $$;
SELECT 'seeded: ' || (SELECT count(*) FROM students) || ' students, ' || (SELECT count(*) FROM invoices) || ' invoices, ' || (SELECT count(*) FROM attendance_records) || ' attendance marks' AS result;
