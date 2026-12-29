-- Whether a career's Manager makes his Club's trades himself (ADR-033 amendment,
-- #167). The application applies it to the Season's state each time it reads it,
-- so a career stored before starts with it too; a setting hands trades back to
-- the assistant.
alter table public.careers add column manages_trades boolean not null default true;
