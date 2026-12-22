-- 007_add_techstack_table.sql

CREATE TABLE portfolio.techstack (
    id               VARCHAR     PRIMARY KEY,
    name             TEXT        NOT NULL,
    summary          TEXT,
    link             TEXT,
    category         TEXT,
    icon             TEXT,
    employers        TEXT[]      NOT NULL DEFAULT '{}',
    projects         TEXT[]      NOT NULL DEFAULT '{}',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX techstack_category_idx
    ON portfolio.techstack (category);