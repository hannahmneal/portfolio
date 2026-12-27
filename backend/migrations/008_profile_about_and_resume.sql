-- 008_profile_about_and_resume.sql
--
-- Three changes, all of them in service of issue #148 (/profile also serves the
-- About page):
--
--   1. profile.about        — the About page's body copy.
--   2. portfolio.resume_file      — the resume PDF itself, stored as bytes.
--   3. portfolio.resume_downloads — the per-day, per-caller download ledger.

-- ---------------------------------------------------------------------------
-- 1. about
--
-- A column, not another key in the `resume` or `contact` jsonb, for the reason
-- 005 gives: scalars that are read and written on their own get a column, and
-- only objects that are always read and written whole get jsonb.
-- ---------------------------------------------------------------------------
ALTER TABLE portfolio.profile ADD COLUMN about TEXT;

-- ---------------------------------------------------------------------------
-- 2. resume_file
--
-- WHY THE BYTES LIVE IN POSTGRES AND NOT IN A BUCKET: a resume is one file of a
-- few hundred kilobytes that changes a few times a year, against Neon's 1 GB
-- free-tier allowance. Object storage would add a provider, a credential and a
-- binding, and the download counter below would still have to live here —
-- so the bucket would buy a second place for one file's state to go stale.
-- If this ever grows into real asset hosting (images, several documents), that
-- is the migration that moves it out.
--
-- A singleton, enforced by the same CHECK pattern as `profile` and `site`: there
-- is one resume, so an upload is always an UPSERT against a known id and never
-- has to decide which row it meant.
--
-- sha256 is stored so the download route can serve a strong ETag. A resume is
-- re-downloaded by the same visitor more often than it changes, and the hash
-- turns those into 304s that never leave the database.
-- ---------------------------------------------------------------------------
CREATE TABLE portfolio.resume_file (
    id           TEXT PRIMARY KEY DEFAULT 'resume' CHECK (id = 'resume'),
    filename     TEXT        NOT NULL,
    content_type TEXT        NOT NULL DEFAULT 'application/pdf',
    bytes        BYTEA       NOT NULL,
    byte_size    INTEGER     NOT NULL,
    sha256       TEXT        NOT NULL,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Deliberately NOT seeded. An empty table means "no resume uploaded yet", which
-- the API reports honestly as `resume.available: false`; a seeded row with zero
-- bytes would be a valid-looking PDF that downloads to nothing.

-- ---------------------------------------------------------------------------
-- 3. resume_downloads
--
-- One row per (day, caller), counting attempts. The cap is enforced by an
-- INSERT ... ON CONFLICT DO UPDATE that returns the new count, so the read and
-- the increment are one statement and two simultaneous requests cannot both
-- read "3" and both be allowed through.
--
-- `client_key` is an IPv6-subnet-normalised client address, the same key the
-- rate limiters bucket by — never an email, a name or anything else a visitor
-- supplies. Rows older than a week are of no use to anyone, hence `prune()` in
-- the model; they are kept that long only so "is anything scraping this?" has
-- an answer.
--
-- `day` is a DATE in UTC, not a rolling 24-hour window. A rolling window needs
-- a row per download rather than a counter, and the difference to a visitor is
-- nil — the point is to stop a scraper, not to meter a product.
-- ---------------------------------------------------------------------------
CREATE TABLE portfolio.resume_downloads (
    day        DATE        NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
    client_key TEXT        NOT NULL,
    count      INTEGER     NOT NULL DEFAULT 0,
    last_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (day, client_key)
);

CREATE INDEX resume_downloads_day_idx ON portfolio.resume_downloads (day);
