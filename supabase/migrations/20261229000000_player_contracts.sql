-- A Player's contract as the Season ended, part of the record (ADR-029
-- amendment, #165): cap hit as a share of the cap, Seasons left, kind and status
-- on expiry. Null for a Player without one, and in Seasons stored before, whose
-- contracts were not kept.
alter table public.player_seasons add column contract jsonb;
