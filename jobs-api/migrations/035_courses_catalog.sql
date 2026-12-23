-- The course catalog: one row per course, so a new course needs no code change.
-- course_key is the stable key stored on batches, enrolments, certificates and demo bookings
-- (existing courses keep the keys they already have). slug is the course's page name and links it
-- to its payment record (workshops.slug) when it is a short course.
-- Nothing existing is changed: this only adds a table and fills it with the three current courses.
CREATE TABLE IF NOT EXISTS courses (
  id                 INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  course_key         VARCHAR(40)   NOT NULL,
  slug               VARCHAR(60)   NOT NULL,
  kind               ENUM('flagship','workshop','listing') NOT NULL DEFAULT 'workshop',
  title              VARCHAR(140)  NOT NULL,
  short_title        VARCHAR(80)   NOT NULL,           -- the name on lists, emails and certificates
  certificate_title  VARCHAR(160)  NOT NULL,           -- the heading printed on the PDF
  tagline            VARCHAR(300)  NULL,
  outcome            VARCHAR(400)  NULL,
  meta_line          VARCHAR(200)  NULL,
  badge              VARCHAR(60)   NULL,
  price_note         VARCHAR(120)  NULL,
  tags               TEXT          NULL,               -- JSON array of strings
  syllabus           MEDIUMTEXT    NULL,               -- JSON array of {t, d}
  faq                MEDIUMTEXT    NULL,               -- JSON array of {q, a}
  mentor_name        VARCHAR(120)  NULL,
  mentor_line        VARCHAR(200)  NULL,
  mentor_photo       VARCHAR(300)  NULL,
  cta_label          VARCHAR(60)   NULL,
  brochure           VARCHAR(300)  NULL,
  status             ENUM('open','soon','hidden') NOT NULL DEFAULT 'open',
  show_on_site       TINYINT(1)    NOT NULL DEFAULT 1,
  sort_order         INT           NOT NULL DEFAULT 100,
  runs_batches       TINYINT(1)    NOT NULL DEFAULT 1, -- taught in cohorts with attendance and certificates
  session_count      TINYINT UNSIGNED NOT NULL DEFAULT 10,
  session_min        INT UNSIGNED  NOT NULL DEFAULT 120,
  default_days       VARCHAR(40)   NOT NULL DEFAULT 'sat,sun',
  default_start_time CHAR(5)       NOT NULL DEFAULT '10:00',
  auto_assign        TINYINT(1)    NOT NULL DEFAULT 1, -- paid students are placed in an open batch on their own
  created_at         TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_courses_key (course_key),
  UNIQUE KEY uq_courses_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO courses
  (course_key, slug, kind, title, short_title, certificate_title, tagline, outcome, meta_line, badge, price_note, tags,
   mentor_name, mentor_line, mentor_photo, cta_label, brochure, status, sort_order, session_count, session_min, default_days)
VALUES
  ('flutter-10-days', 'flutter-in-10-days', 'flagship', 'Flutter in 10 Days', 'Flutter in 10 Days', 'Mobile App Development with Flutter',
   'Build your own mobile app for Android, from zero. No coding experience needed.',
   'your own installable Android app and a GitHub portfolio.',
   '10 live online sessions · Saturdays & Sundays · 2 hrs each', NULL, 'Full fee · or pay in 2 parts',
   '["Flutter","Dart","Firebase","APIs","GitHub"]',
   'Kishan Kumar Sharma', '5+ years · Senior Software Engineer, Relevance Lab', 'shots/mentor-square.jpg',
   'Reserve my seat', 'Widgetry-Academy-Flutter-Brochure.pdf', 'open', 1, 10, 120, 'sat,sun'),
  ('bloc-crash-course', 'bloc-crash-course', 'workshop', 'Bloc State Management Crash Course', 'Bloc Crash Course', 'Bloc Crash Course: State Management in Flutter',
   'Learn Bloc state management the way companies use it, in one weekend.',
   'a working shopping cart feature built with Bloc, with tests, on your GitHub.',
   '2 live sessions · one weekend · 5 hours', '★ New · Crash course', NULL,
   '["Bloc","Cubit","bloc_test","Clean architecture"]',
   'Kishan Kumar Sharma', '5+ years · Senior Software Engineer, Relevance Lab', 'shots/mentor-square.jpg',
   'See details & enrol', 'brochures/bloc-crash-course.pdf', 'open', 2, 2, 150, 'sat,sun'),
  ('flutter-clean-architecture', 'flutter-clean-architecture-course', 'workshop', 'Flutter, Bloc & Clean Architecture', 'Flutter, Bloc & Clean Architecture', 'Flutter, Bloc & Clean Architecture',
   'Dart OOP, clean architecture, Bloc and testing, learned by building a ball-by-ball cricket scorer app.',
   'a tested cricket scorer app on your GitHub that you can use in your own matches and explain in interviews.',
   '6 live sessions · 3 weekends · about 15 hours', '★ New · Intermediate', NULL,
   '["OOP","Clean architecture","Bloc","Testing","Cricket scorer"]',
   'Kishan Kumar Sharma', '5+ years · Senior Software Engineer, Relevance Lab', 'shots/mentor-square.jpg',
   'See details & enrol', 'brochures/flutter-clean-architecture-course.pdf', 'open', 3, 6, 150, 'sat,sun');

-- Any other short course already set up for payment joins the catalog too. It isn't listed on the homepage by this
-- (show_on_site = 0): that stays the admin's choice. IGNORE skips the courses added above.
INSERT IGNORE INTO courses (course_key, slug, kind, title, short_title, certificate_title, status, show_on_site, sort_order)
SELECT LEFT(slug, 40), slug, 'workshop', title, LEFT(title, 80), title, 'open', 0, 50 FROM workshops;
