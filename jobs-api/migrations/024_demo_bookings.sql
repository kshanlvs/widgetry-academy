-- Free demo class bookings, with a status for each stage of the funnel
-- and the time each follow-up message was sent.
CREATE TABLE IF NOT EXISTS demo_bookings (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name            VARCHAR(60)     NOT NULL,
  phone           VARCHAR(20)     NOT NULL,           -- digits only, with country code
  email           VARCHAR(190)    NULL,
  course          VARCHAR(40)     NOT NULL,
  preferred_time  VARCHAR(120)    NULL,
  background      VARCHAR(160)    NULL,
  status          ENUM('booked','attended','no_show','offered','enrolled','declined') NOT NULL DEFAULT 'booked',
  day0_at         TIMESTAMP       NULL,               -- follow-up sent the same day
  day1_at         TIMESTAMP       NULL,
  day3_at         TIMESTAMP       NULL,
  notes           VARCHAR(500)    NULL,
  uid             VARCHAR(128)    NULL,
  created_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY demo_status_created (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
