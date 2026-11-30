-- 005_profile_content.sql
--
-- Backing store for GET/PATCH /portfolio/profile (issue #74): the single block of
-- content the landing page renders.
--
-- WHY ONE ROW, NOT A SETTINGS TABLE: there is exactly one landing page, so the
-- natural shape is one row. The CHECK on the primary key enforces that at the
-- database level rather than by convention, so a second row cannot be inserted
-- by hand, by a future migration, or by a bug in the API. That means PATCH can
-- always address the row by a literal id and never needs an id from a caller.
--
-- WHY resume AND contact ARE jsonb AND THE REST ARE COLUMNS: the scalars are
-- read and written individually and benefit from types and length limits; the
-- two nested objects are only ever read and written whole and nothing queries
-- inside them. Promoting either to its own table would buy constraints on
-- fields no query filters on, and cost a join on the hottest read on the site.
-- If something ever needs to query inside them (ordering contact links by
-- clicks, say), that is the migration that should split them out.
--
-- NOT NULL DEFAULT '{}' on both, so application code never has to distinguish
-- "no resume" from "resume is null" - it reads an object either way.
--
-- techStack is deliberately NOT here. It is its own resource with its own CRUD
-- (issue #73) and will get its own table and its own migration; /profile will read
-- from it once that exists. Modelling it as a jsonb blob on this row now would
-- have to be unpicked then.

CREATE TABLE IF NOT EXISTS portfolio.profile (
    id         TEXT PRIMARY KEY DEFAULT 'profile' CHECK (id = 'profile'),
    banner     TEXT,
    tagline    TEXT,
    greeting   TEXT,
    summary    TEXT,
    status     TEXT,
    cheek      TEXT,
    resume     JSONB       NOT NULL DEFAULT '{}'::jsonb,
    contact    JSONB       NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed the singleton so PATCH /portfolio/profile is an UPDATE from the first
-- request and never has to upsert. Every content column is left NULL: an
-- empty landing page is honest about not being filled in yet, where seeded
-- placeholder copy ("Hi, I'm...") could reach production looking deliberate.
--
-- ON CONFLICT DO NOTHING, so re-running this never overwrites content you have
-- since edited - the same rule 002 follows.
INSERT INTO portfolio.profile (id) VALUES ('profile')
ON CONFLICT (id) DO NOTHING;
