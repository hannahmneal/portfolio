-- 006_site_content.sql

CREATE TABLE portfolio.site (
    id         TEXT PRIMARY KEY DEFAULT 'site' CHECK (id = 'site'),
    status     TEXT,
    cheek      TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO portfolio.site (id) VALUES ('site');

UPDATE portfolio.site s
   SET status = p.status,
       cheek  = p.cheek
  FROM portfolio.profile p
 WHERE s.id = 'site' AND p.id = 'profile';

ALTER TABLE portfolio.profile DROP COLUMN status;
ALTER TABLE portfolio.profile DROP COLUMN cheek;
