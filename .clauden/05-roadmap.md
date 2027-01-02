# 05 - Roadmap

Each phase has a gate. A gate is an objective condition, not a feeling.
Nothing from a later phase is built while an earlier gate is red (R-04).

## Phase 0 - Engine

No web application, no database, no authentication. `packages/sim` only.

1. Domain model and event schema
2. Deterministic RNG with per-Fixture forking
3. Shift loop and unit selection, including matchup policies
4. Possession resolution and shot outcomes
5. Penalties and special teams
6. Overtime and shootout
7. Statistics folds over the event stream
8. Season scheduling and standings
9. CLI: simulate a Season, print standings and scoring leaders
10. Realism suite
11. Calendar and fatigue carried between Fixtures (ADR-010)
12. Goalie rotation across a Season
13. Injuries and Roster replacement
14. Calibration

**Gate:** all four tiers in `04-validation-targets.md` are green.

Items 11-13 change how often Players appear and how good they are on the day,
so they land before calibration, which would otherwise have to run twice.

Tier 2 is the one that will take the time. Expect to iterate on unit strength
composition and ice-time distribution rather than on the shot model.

## Phase 1 - One Club, one Season, playable

Plays on generated Rosters. Adds `apps/web` (Nuxt) and Supabase. Schema is designed after Phase 0, when
the shape of the data the engine actually produces is known rather than
guessed.

- Authentication, Manager account, Club selection
- Roster and Player views
- Lineup editor: Lines, Pairings, special teams, Tactics
- Fixture list, play-by-play reader, box score
- Standings, scoring leaders
- Season advance, one day at a time from saved state (ADR-014)
- Playoffs, played as series after the regular Season
- Lineup changes at intermissions (ADR-016)
- AI Managers setting Lineups through the same API a human uses (D-04)

Architecture constraint carried from HermanTool: no client-to-database access.
All domain logic lives in Nitro server routes.

**Gate:** the author voluntarily plays 20 consecutive Fixtures because the
outcome is interesting - not while testing. If not, the problem is in the
engine or in the visibility of consequence, and it is fixed there. Adding
features is not the remedy.

**Gate result:** met on 2026-11-02. The author voluntarily played about 70
Fixtures of one Season, well past the 20 required.

## Phase 0.5 - Real roster import

A separate phase because it is a separate modelling project, not a ticket.
Runs after Phase 1. It was planned before Phase 1, and the author moved it on
2026-10-31: the game plays on generated Rosters, and D-05 means real ones can be
added later without touching the engine, so it should not delay the first
playable version.

- Roster file format, with import and export (ADR-003 amendment)
- Attribute estimator from public data (ADR-008): NHL EDGE tracking for
  `speed`, `shooting`, `stamina`; published rates for `faceoffs` and
  `discipline`; deployment-adjusted performance statistics for the inferable
  group; generated values, honestly marked, for the rest. The method is
  ADR-021: real Players ranked within position onto the generator's
  distribution, ice time as the anchor of a Player's level
- Provenance and confidence populated per attribute, per Player
- Generated Players for everyone outside the tracked population - prospects,
  minor leagues, juniors, Europe. The entry draft in Phase 2 reuses this for its
  draft classes.
- `potential` fixed and defined before the roster file freezes its meaning. The
  generator maps it linearly while attributes use a convex curve, so across 8
  seeds 21% of Players sit below their own best attribute, and 71% of those aged
  30 or more sit at least 1.5 above their mean attribute.
- `potential` estimated for real Players too, since Phase 2 development reads
  it, and age taken from the date of birth

**Why it comes after Phase 0, and not before.** The engine is calibrated
against distributions, and a generator gives exact control over the
distribution it is fed. Feed real estimated attributes into an unvalidated
engine and a wrong result has two possible causes - a bad engine or bad
ratings - with no way to tell them apart. Two unknowns, one equation.

**The payoff.** Once the engine is trusted,
importing real Rosters becomes the test for the estimator: import the real
NHL, simulate the Season, and check whether the standings and the scoring race
resemble what actually happened. That validation loop only exists in this
order. It is not caution about sequencing - it is the only sequence in which
either piece can be verified at all.

**Gate:** a simulated Season from imported real Rosters produces standings and
a scoring leaderboard recognisably close to the real Season, and every
attribute carries a source and a confidence rather than an unmarked guess.

**Gate result:** met on 2026-11-03 in #18, as measured thresholds in
`04-validation-targets.md`. Over ten Seasons on the estimated 2025-26 Rosters,
Club points rank at 0.67 against the real table, 13 of the real top 20 scorers
finish in the simulated top 30, and Goalies' save percentage ranks at 0.88;
after the naive Lineup learned second positions (#81), 0.72, 15 and 0.85.
Every attribute carries a source and a confidence.

## Phase 2 - Multiple Seasons

This is where it becomes a manager rather than a season simulator. Runs after
the Phase 0.5 gate, which the author confirmed on 2026-11-02.

The simulation comes first, up to the gate, and the web application after it:

1. Measured targets and ADRs for the choices below
2. A realistic age profile in the generator
3. Moving from one Season to the next
4. Season history and Player career records
5. Ageing and development against `potential`
6. Retirement and leaving the league
7. Entry draft
8. Long-run realism suite and calibration
9. Web: continuing a career across Seasons
10. Web: draft and notices
11. Web: Season history and Player careers

Choices made by the author on 2026-11-02, each to be recorded in an ADR under
item 1:

- **Development** follows age curves by attribute group, capped by `potential`,
  with a small bonus for ice time played. It changes attributes directly, so
  imported Rosters develop the same way as generated ones.
- **Leaving the league** depends on age, level and pressure on the Roster. A
  Club keeps its shape, and the weakest at a position leave when new Players
  arrive. An assistant coach decides by default, and a Manager can overrule it.
- **The draft** gives a Club the rights to a prospect, who develops off the
  Roster and joins when ready. Undrafted Players fill remaining gaps. The number
  of rounds, 4 to begin with, and the lottery are data (D-10). A Manager makes
  their own picks through the call an AI Manager uses (D-04).
- **Form across a Season** waits until after the gate, as its own task. It
  changes play, so it would move Tier 2 during the long-run calibration.

**Gate:** a ten-Season run produces a plausible league history - no runaway
dynasty, no collapse into uniformity, career arcs that read like careers. Item 1
turns this into measured targets, and Tier 1 and Tier 2 must hold in late
Seasons as well as the first. Done in #83: the targets are the Phase 2 gate in
`04-validation-targets.md`, measured in `07-league-over-time.md`, and the choices
are ADR-022 (development), ADR-023 (leaving) and ADR-024 (draft). On 2026-11-03
the author added: a prospect is ready when his level reaches the weakest at his
position on the Club, rights last 4 seasons, and each attribute group follows
its own measured curve.

Item 3 is done in #85: `nextSeason` moves a run from one Season to the next
(ADR-014 amendment), and `pnpm sim:season --seasons <n>` plays several in a row.
Before it, absences became return dates (#97, ADR-012 amendment), so that a
summer heals as a Season's days do.

Item 4 is done in #86: a finished Season is a record kept beside the state
(ADR-025), from which a Club's history and a Player's career are read;
`--club` and `--player` print them.

Item 5 is done in #87: between Seasons `develop` moves every Player's attributes
along the curve of each group, and a developed value loses confidence and counts
its Seasons of ageing (ADR-022). On 2026-11-06 the author moved growth later
(ADR-026): speed grows to 29, skill to 29, reading the game to 32, Goalies
included, and `potential` caps the level rather than each attribute. The spread
of each measure across the league, the noise and the ice-time bonus are
estimates in `src/develop/`, sized by the long-run calibration in item 8, which
also builds a backtest on real Players from 2021-22 to 2025-26.

Item 6 is done in #88: between Seasons a Player retires by age, or goes
unsigned when his role was small, and each Club fills its gaps with undrafted
Players (ADR-027). Unsigned stands in for contracts until Phase 3. Release,
where the weakest leaves when a prospect arrives and a Manager can overrule the
assistant, moved to the draft in #89, together with the phase between Seasons
in which Managers decide.

Item 7 is done in #89: between Seasons there is a phase of its own, the
`Offseason`, with a draft window and a Roster window in which any Manager
declares picks, call-ups and releases, and the assistant decides what is left
undeclared (ADR-028). The draft format and the NHL lottery are data. A class is
laid out on fixed ladders of level and room, and until 23 a Player's development
draw is larger and his `potential` moves with it, which is what makes a round
uncertain. A prospect joins when he reaches the weakest at his natural position,
who is then released. The draft table of the gate holds on three generated
leagues and on the 2025-26 roster file. The mean age of the tenth Season falls
from 29.6 to about 27.2, but with too many Players aged 31 or more and 23 or
younger; item 8 sets the age profile.

Item 8 is done in #90: eight generated leagues and the 2025-26 roster file each
play ten Seasons, and the gate in `04-validation-targets.md` asserts the age of
the league, who leaves by age and role, what each draft round yields and how the
table moves, with Tier 1 and Tier 2 on the tenth Seasons as on the first. A
league opens with the prospects of its last four drafts, the assistant releases
and calls up by the level it expects next Season, and a Player with a large role
retires later (ADR-027, ADR-028 amendments). Without contracts a run converges,
so the table targets and five tenth-Season Tier 1 and Tier 2 targets are
reported and asserted at the Phase 3 gate. The back-to-back cost waits for the
engine's fatigue (#109). The shape of careers is asserted on development alone
(ADR-026 amendment), and the backtest on real Players is #108.

**Gate result:** met, confirmed by the author on 2026-11-11, with the targets
above reported rather than asserted.

Item 9 is done in #91: the application keeps a career, a row per Season, and
each finished Season's record split between the Season's row and a row per
Player, with the Players' names beside them (ADR-029). A Manager closes a
Season with its champion and starts the next; until item 10 the assistant makes
every pick and move between them. A Season stored before becomes the first of a
career.

## Phase 3 - Roster movement

Deferred this far deliberately: a transfer economy is the hardest thing in the
genre to balance, and an open bidding market inflates without fail.

The simulation comes first, up to the gate, and the web application after it:

1. Measured targets and ADRs for the choices below
2. Contracts in the domain and the roster file
3. Asking price, term and re-signing
4. The cap, its floor, injury relief and buyouts
5. Free agency
5a. The farm and waivers, call-ups during the Season, and the daily cap
5b. The farm's games
6. Trades, during the Season up to the deadline and between Seasons
7. Club budgets
8. Scouting, and every Club deciding on its own view
9. Long-run realism suite and calibration
10. Web: contracts, the cap and re-signing
11. Web: the market, trades, the farm and waivers
12. Web: scouting, and ranges in a generated league

Choices made by the author on 2026-11-12, each recorded in an ADR under item 1
(#121):

- **A contract's price** follows the Player's public role, his rank by ice time
  as ADR-027 ranks it, with his age and status, as a share of the cap. Money is
  held as a share and shown in the league's currency; a share does not drift.
  Term follows the measured distribution by age. ADR-030.
- **The cap** is hard, with a floor, charged by the day through the regular
  Season. A Player on long-term injury does not count while he is out. In the
  playoffs the dressed Lineup plus dead money must fit under the full cap, as
  in the NHL from 2026. A release is a buyout. The rules are data. ADR-031.
- **Free agency** replaces the unsigned draw of ADR-027. A Player under 27 is
  restricted, kept by a qualifying offer. Free agents take one sealed offer per
  Club a round, within a band about the ask, choosing by money, role and Club.
  A free agent nobody signs leaves the league. ADR-032.
- **Trades** happen any day up to the deadline and in every window between
  Seasons, with draft picks of the next three drafts and retained salary. The
  assistant buys and sells by its place in the race and its cap, for every
  Club alike. ADR-033.
- **A Club's budget** is its wage limit, between the floor and the cap, as data,
  with no revenue. Scouting capacity is equal for every Club. ADR-034.
- **The farm** (ADR-036, decided on 2026-11-13): every Club has an active
  Roster of at most 23 and a farm, at most 50 contracts in all, as in the NHL. A
  Player without an exemption goes down through waivers, where any Club may
  claim him, the lowest in the table first. Call-ups during the Season for
  injury and form, a cap that counts the farm only above the buried allowance,
  and the daily charge and long-term injury relief come with it. The farm plays
  its own schedule; whether a run plays it is a choice of the run, and the
  realism and long-run tiers do not, while a tier of its own plays a block.
- **Scouting** gives each Club its own estimate of every Player, narrowing with
  Fixtures seen and assignments. Every decision a Club makes, AI or human,
  reads its own view; the engine reads the truth. ADR-035.

Item 1 is split: the ADRs and the gate in #121, the measurements of player
movement and contracts in #122 (`pnpm sim:measure --movement --contracts`).
Contracts are measured from CapWages Club pages, cached outside git, with only
the derived tables committed.

Item 1 is done in #121 and #122: the ADRs, and the measurements in
`07-league-over-time.md` behind the gate in `04-validation-targets.md`. Contracts
are read for 2024-25 and 2025-26 from copies of the pages kept by the Internet
Archive, and for 2026-27 from the live pages. The bands of wage inflation are
set on thirds of role rather than tenths: the real league's tenths move by up to
35% in a year.

Item 2 is done in #125: every Player on a Roster holds a contract (ADR-030
amendment), priced at opening from the measured curve in
`generate/nhl-cap-shares.ts` and renewed at the ask between Seasons until item
3. The roster file is at version 2 (ADR-020 amendment), and the 2025-26 file
carries the real contracts of 894 of its 928 Players.

Item 3 is done in #127: a contract that runs out is priced by the Player's
role and waits on a re-signing window between the draft and the Roster window,
with terms drawn from the measured terms by role and age (ADR-030 and ADR-032
amendments). The assistant re-signs everyone until the market of item 5.

Item 4 is done in #129: the cap binds between Seasons on the payroll for the
Season ahead, the floor as every Season starts, a release is a buyout, and the
playoff Lineup must fit under the cap (ADR-031 amendment). The daily charge and
long-term injury relief move to item 6, where moves during a Season first read
them.

Item 5 is done in #130: a market after the Roster window, with an outside pool,
offers within a band, asks that fall while unsigned, and rounds; the unsigned
draw of ADR-027 is gone (ADR-032 amendment). The calibration found that without
a farm a declining veteran blocks a place and a prospect has nowhere to grow,
which led to the farm (ADR-036, items 5a and 5b), where the daily charge and
long-term injury relief now go. Until 5a the Phase 2 targets of age and debut
are reported, not asserted.

Item 5a is done in #133: every Club has an active Roster of 23 and a farm, with
call-ups for injuries, Injured Reserve, waivers during a Season and at camp, the
exemption tables of the CBA, the cap charged by the day with long-term injury
relief, the deadline's call-ups, and prospects who sign to a loan in the junior
leagues or Europe until 20 and to the farm after (ADR-036 amendment). The CBA
was checked; the memorandum of 2025 changed the deadline's call-ups to five.
`SWAP.gap` is back to 0, and the Phase 2 targets reported since #130 are
asserted again but a few a hair outside, reported until the Phase 3 gate.

Item 5b is done in #135: the affiliates play a 72-Fixture league of their own as
data, mirroring the alignment, with the same engine on streams of their own,
filled by Players on minor-league contracts, as a choice of the run (ADR-036
amendment). With farm games a farm regular is one who dressed for half of his
affiliate's Fixtures, form is a fold over the last Fixtures, and the assistant
swaps forwards and defencemen for form; a Player sent down plays a farm Fixture
before a recall. A run without farm games is unchanged, result for result, and
`Player.form`, read by nothing, is gone. The `farm` tier runs the realism suites
on Seasons with farm games, weekly in CI; ten Seasons of it are a later issue.

Item 6 is done in #138: the assistant trades Players, prospects and picks of the
next three drafts, with retained salary, once a week up to the deadline and in
two rounds between Seasons, valuing through a Club's view, which is the truth
until scouting (ADR-033 amendments). Every move is recorded as a transfer, and
the movement targets are folded from the records, reported in the long run until
the gate, with the share of rounds 3 and 4 who become regulars.

Item 7 is done in #145: every Club has a budget, a share of the cap between the
floor and the cap, which every move of the regular Season and between Seasons
respects, refused as over the budget when it stays under the cap (ADR-034
amendment). A generated league draws budgets from its seed; the 2025-26 roster
file carries each Club's real payroll. The payroll targets are reported in the
long run until the author decides to assert them.

Item 8 is split in two. 8a is done in #149: every Club has its own view of every
Player, an estimate about the truth that narrows with the league Fixtures it
sees and with its 12 assignments a scouting year. The view is held in the
`scout/` module, and the scouting state carries counts only (ADR-035 amendment).
Nothing reads the view yet, so runs are unchanged. 8b is done in #151: every
assistant decision now reads the deciding Club's view, while the engine and a
free agent's own choice read the truth. The leaving, first-round draft and
starters' save-gap rows it moved in the long run, and the back-to-back rows of the first Seasons, are
reported with their numbers until item 9 and #109 (ADR-035 amendment).

Item 9 is split, as the author chose on 2026-12-04:
- 9a is the gate as measurement.
- 9b to 9e calibrate by mechanism: money, the market and leaving, the draft,
  and the tenth Season.
- Then the gate asserts every row.

9a is done in #154. Every Phase 3 gate row is read and reported, and the
baseline is in `04-validation-targets.md`. "Scouting is honest" is asserted:
- the range widened to 1.25 spreads;
- the trade price no longer reads the league's true levels.

#109 (fatigue) and the fractional `**` of the engine (D-01) come after item 9.

9b is done in #156:
- The floor binds during the regular Season, on the Averaged Club Salary charged
  day by day, as CBA §50.5(c)(i) has it (ADR-031 amendment).
- The ask curve is stretched above its mean, and a league opens with contracts
  priced by role (ADR-030 amendment).
- The first Season's payroll rises from 85% to 93%, and the lowest Club in
  Season 10 from 65.8% to 78.2%.
- The middle thirds, the minimum, re-signing and the leaving rows they move go to
  9c.

9c is done in #158: the outside pool is smaller and weaker, asks fall faster
unsigned, and moves gather before the deadline (ADR-032 and ADR-033 amendments).
Leaving by age is asserted again; the top and middle thirds stay reported.

9d is done in #160: the assistant keeps a Player whose contract ran out while he
is 25 or younger, not 23, so a pick is no longer let go as his entry-level
contract runs out (ADR-032 amendment). Every round of the draft is asserted
again, and restricted re-signing reaches its band. The same change fixes a
Player traded away with no spare to replace him, who stayed in his old Club's
Lineup for the rest of the Season.

9e is done in #162, and with it item 9: the Phase 3 gate asserts every row but
those the author chose on 2026-12-15 to report (`04-validation-targets.md`).
Four rows of the tenth Season (penalties, the scoring leader, the 40-goal
scorers) come from a generated league that is not in equilibrium with
development, which calibration does not move; a first Season in equilibrium is
its own task, #163, with an ADR.

#163 was closed on 2026-12-29: the author accepts the league's drift over ten
Seasons, and revisits it only if play suffers.

Item 10 is done in #165. Between the draft and the Roster window a Manager now
keeps or lets go each Player whose contract ran out, at his ask for the term he
chooses, and closes the window himself (ADR-032 amendment). Contracts show on
the Roster and in a Player's career, the Roster window shows each buyout, a
payroll page shows the cap, the floor, the budget, dead money and what is signed
for the Seasons ahead, and the Lineup shows the playoff cap. A record keeps each
Player's contract, stored in `player_seasons` (ADR-025 and ADR-029 amendments).
The market, trades, the farm and waivers stay with the assistant until item 11.

Item 11 is split in three: 11a trades, 11b the market, 11c the farm and
waivers. 11a is done in #167. A Manager makes his Club's trades on a trade page,
any day before the deadline and in the draft, re-signing and Roster windows,
and a setting hands them back to the assistant (ADR-029 amendment). Of another
Club's Players he sees public facts only. The other Club's assistant answers at
once, by the rules of its own trades, so trades gather before the deadline; the
R-09 probe behind that choice is in the ADR-033 amendment. Offers from the
assistants to a Manager are left to Phase 4.

11b is done in #169. A Manager closes the Roster window himself and plays the
market round by round on a market page: his offers, prefilled with the
assistant's, in steps of 5% of the ask, the payroll they leave, and what became
of each; or he leaves the rest to the assistant (ADR-032 amendment). Trades open
again once the market has closed. The assistant's own trade round after the
market, which had never traded, is removed rather than refitted (ADR-033
amendment).

**Gate:** ten simulated Seasons of AI-only roster movement, on eight generated
leagues and the 2025-26 roster file, leave wage inflation and talent
distribution inside defined bounds, and the table targets deferred from the
Phase 2 gate hold: no Club in the top 8 more than 9 of 10 Seasons, at least 5
Clubs finishing first, and a spread of points of 16.1 ±3 in the tenth Season.
So do the tenth Season's highest and lowest Club penalties, scoring leader,
forward tier-1 to tier-4 points-per-minute ratio and standings spread, and the
leaving targets by age and by ice-time third, now a consequence of contracts.
The bounds are in `04-validation-targets.md`.

## Phase 4 - Other Managers

- Seasonal cohort leagues, six to eight weeks, not a persistent world
- Inactive Manager handling
- Fixture scheduling in real time

Given D-04, this is substantially a configuration change plus lobby and
scheduling work.

**Gate:** a cohort completes a full Season with at least eight human Managers
and no manual intervention.

## What is deliberately absent

Rink visualisation, a real-time server, mobile applications, club finances
beyond wages, stadium management, merchandising, board confidence, press
conferences. Each is a legitimate feature of the genre and none of them makes
a bad engine good.

Item 10 is done in #92: between Seasons a Manager drafts in a draft room, a
pick at a time, and sees his prospects as ranges by position group; he may
replace the assistant's call-ups and releases, and moves that break the rules
are refused with the rules named. Notices tell him who retired, went unsigned,
lost rights, was drafted, called up, released or joined (ADR-028, ADR-029
amendments).

Item 11 is done in #93: the application shows a Club's history Season by
Season, any past Season with its final table, leaders and draft, and the career
of any Player the career has known, read through the folds of item 4 (ADR-025
amendment). With it, every item of Phase 2 is done.
