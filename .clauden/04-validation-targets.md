# 04 - Validation Targets

Phase 0 ends when the suite in `packages/sim/test/realism/` is green. Not when
the engine feels right (R-03). This document is the definition of done.

The targets over one Season are asserted in `packages/sim/test/realism/`, and
those over a run of Seasons (Phase 2) in `packages/sim/test/longrun/`. Both
read Seasons simulated once per run of the suite and cached by the source they
came from, so a test of the same Seasons does not play them again.

## Method

The reference Competition is the real NHL 2026-27 alignment - 32 Clubs, 4
divisions of 8, and the 84-game schedule key (ADR-006) - populated with
Rosters of a controlled talent spread. Using the real structure means the
figures below are directly comparable to published league statistics instead
of needing to be rescaled from a made-up league size.

Simulate 10,000 Fixtures from fixed seeds, fold the event streams into
statistics, assert each figure falls inside its band. One full Season is 1,344
Fixtures, so a multi-Season run is the natural sample for the Season-length
targets in Tier 2.

Determinism (FR-02) means these tests are stable: a failure is a real
regression, never flake.

## Tier 1 - Aggregate rates

Reference point is the NHL 2025-26 season, which ran at about 3.3 goals for
per Club per Fixture.

Figures below are **measured**, not estimated: they are the mean across all 32
Clubs from the NHL 2025-26 regular season, pulled from
`api.nhle.com/stats/rest/en/team/summary`, `.../team/powerplay`,
`.../goalie/summary` and `api-web.nhle.com/v1/standings/`. Two internal checks
confirm the pull: league goals for per game equals goals against per game to
three decimals (3.081 / 3.082), and shots for equals shots against (27.83 /
27.83), which must hold for a whole league and would not if the sample were
partial.

| Metric | Target | Band | Source |
| --- | --- | --- | --- |
| Goals per Fixture, both Clubs | 6.16 | ±0.30 | measured, 2025-26 |
| Shots on goal per Club per Fixture | 27.8 | ±2.0 | measured, 2025-26 |
| Shooting percentage | 11.1% | ±1.0 pp | measured, 2025-26 |
| League save percentage | 0.889 | ±0.008 | measured, 2025-26 |
| Power-play success | 21.1% | ±2.5 pp | measured, 2025-26 |
| Penalty-kill success | 78.9% | ±2.5 pp | measured, 2025-26 |
| Faceoff win rate, league-wide | 50.0% | ±0.5 pp | measured; a pure sanity check |
| Mean Club points, 84 Fixtures | 94 | ±3 | measured (0.562 points percentage), scaled |
| Penalties committed per Club per Fixture | 2.88 | ±0.15 | **derived** - see below |
| Power-play goals per Club per Fixture | 0.61 | ±0.06 | measured, 2025-26 |
| Power-play time per Club per Fixture | 285 s | ±20 s | measured, 2025-26 |
| Mean duration of one power play | 99 s | ±8 s | derived; a 120 s minor cut short by goals |
| Home win rate | 50.5% | ±1.5 pp | measured, 2025-26 |

### Penalties are derived, not estimated

A penalty committed by one Club is a power-play opportunity for the other, so
the league penalty rate is exactly the league power-play opportunity rate.
`api.nhle.com/stats/rest/en/team/powerplay` exposes `ppOpportunities`, which
gives **2.88 per Club per Fixture**.

The derivation closes on itself, which is what makes it trustworthy:

```
penalties against per Fixture  x  conversion  =  power-play goals per Fixture
            2.879              x   0.2111     =        0.608
                                      measured:        0.608
```

This is better than a wide tolerance band would have been. A wide band does
not make a guessed centre correct - it only makes the test unable to detect
that the centre is wrong. Three linked figures that must agree with each other
constrain the engine far harder than one loose figure: an engine can hit 2.88
penalties by accident, but hitting 2.88 penalties *and* 0.61 power-play goals
*and* 285 seconds of power-play time means the penalty rate, the conversion
rate and the early-termination behaviour are all right at once.

Power-play time carries information nothing else does. If penalties were
served in full, 2.88 minors would give 345 seconds. The measured 285 means
power plays end early often enough to lose a full minute per Fixture, which
only happens if goals are scored on them at a realistic rate and at realistic
moments.

### Club-to-club spread is a separate target

The figures above are league means and are tightly determined. How much Clubs
*differ* from each other is a different question and needs its own assertion,
or the engine could hit every league mean while making all 32 Clubs identical.

| Metric | Target | Band |
| --- | --- | --- |
| SD across Clubs of penalties per Fixture | 0.22 | ±0.10 |
| Lowest Club's penalties per Fixture | 2.40 | ±0.15 |
| Highest Club's penalties per Fixture | 3.24 | ±0.15 |
| SD across Clubs of home win rate | 10.6 pp | ±4 pp |

The two penalty extremes began as one range row with no band. An extreme of a
single Season is unstable, and a row with no band could not be asserted, so
each now carries the band of the league mean and is tested on the mean over
the suite's Seasons. A single Season may fall outside it.

An earlier draft of this document used 6.5 goals, 30 shots and a 0.900 save
percentage, taken from a summary page rather than measured. All three were
wrong, and the save percentage band excluded the real value entirely. The
lesson is recorded here rather than quietly corrected: a plausible-looking
reference figure is not a measured one.

## Tier 2 - Distribution (the real gate)

Tier 1 is easy. A naive engine that flips a coin weighted by Club rating
passes most of it. What it fails is Tier 2, and Tier 2 is what separates a
simulation from a random number generator (R-01).

Season-length figures are scaled to the **84-Fixture** 2026-27 season (ADR-006)
by multiplying the measured 82-game figure by 84/82.

Every row is now measured from the NHL 2025-26 season. Sample sizes: 940
Skaters appeared, 612 played 40 or more Fixtures, 615 were forwards, 66
Goalies appeared in 20 or more.

| Metric | Target | Band | Why it matters |
| --- | --- | --- | --- |
| League scoring leader, points | 141 | ±25 | A star must separate from the field. Measured: 138. |
| Fifth-highest scorer, points | 106 | ±20 | Guards against one freak outlier standing in for a real top tier. Measured: 103. |
| Median Skater with 40+ Fixtures, points | 30 | ±6 | The middle must not be dragged up toward the stars. Measured: 29 (rank 306 of 612). |
| Forward tier-1 to tier-4 points ratio | 4.4 | ±0.8 | Ice time and quality must compound. Measured: 71.8 against 16.3. |
| Top-10 goalscorers' share of league goals | 5.7% | ±1.5 pp | Guards against both a flat and a hyper-concentrated distribution. Measured: 460 of 8,085. |
| Most goals in a Season | 54 | ±8 | A share alone cannot see goals running high. Measured: 53. |
| Tenth-most goals in a Season | 43 | ±5 | Measured: 42. |
| Skaters with 40+ goals | 15 | ±6 | Measured: 15. |
| Top-10 scorers by points, assists per goal | 1.75 | ±0.35 | The best Players must create as well as finish. Measured: 1.75. |
| Defencemen's share of goals | 15.2% | ±2.5 pp | Measured: 1,226 of 8,086. |
| Defencemen's share of assists | 31.3% | ±3 pp | Measured. |
| Defencemen's share of shots on goal | 27.6% | ±3 pp | Measured. |
| Goalie save percentage spread (p90 − p10) | 0.0335 | ±0.010 | Goalies must be differentiable, which is how the position earns its separate model. |
| Median goalie save percentage | 0.895 | ±0.008 | Measured over the same 66-Goalie sample. |
| Best Club points, 84 Fixtures | 124 | ±14 | Talent must translate to standings. Measured: 0.738 points percentage. |
| Worst Club points, 84 Fixtures | 59 | ±14 | And so must its absence. Measured: 0.354. |
| Standings points spread, best − worst | 65 | ±18 | Guards against a league where everyone finishes .500. |

### Ice time, and the decomposition of the point gap

| Metric | Target | Band | Notes |
| --- | --- | --- | --- |
| Forward tier-1 ice time per Fixture | 19:34 | ±1:00 | Measured; tier defined by ice-time rank 1-96 |
| Forward tier-4 ice time per Fixture | 12:03 | ±1:00 | Measured; ice-time rank 289-384 |
| Tier-1 to tier-4 ice-time ratio | 1.62 | ±0.12 | Measured |
| Tier-1 to tier-4 points-per-minute ratio | 2.71 | ±0.50 | Derived: point ratio over ice-time ratio |

These four rows exist to make a Tier 2 failure diagnosable. The 4.40 point
ratio is a product of two independent things, and only one of them is
deployment:

```
4.40 points  =  1.62 ice time  x  2.71 points per minute
```

If the ice-time rows pass and the points-per-minute row fails, unit selection
is correct and the shot model is too flat. If ice time fails, the problem is
in the Shift loop. Without this split, a red Tier 2 implicates every parameter
at once.

**The gap must not be closed with ice time.** Deployment is measured and worth
1.62x, no more. An engine that reaches 4.40 by playing its top Line 26 minutes
has the right number from the wrong mechanism, and a Manager reading a box
score will see it immediately.

### Rest

Measured from the NHL 2025-26 schedule and results, 2,592 Club-Fixtures (ADR-010).
Each cost compares a back-to-back with a two-day gap. They are small against
the noise of one Season, about ±0.10 goals, which sets the bands.

| Metric | Target | Band | Notes |
| --- | --- | --- | --- |
| Share of gaps that are back-to-backs | 16.6% | ±2.0 pp | Measured |
| Back-to-backs per Club, 84 Fixtures | 13.7 | ±1.5 | Measured 13.4, scaled |
| Goals for lost on a back-to-back | 0.20 | ±0.15 | Measured: 3.17 against 2.97 |
| Goals against added on a back-to-back | 0.05 | ±0.15 | Measured: 3.12 against 3.17 |
| Win rate lost on a back-to-back | 4.7 pp | ±3 pp | Measured: 50.5% against 45.8% |

### Goalie starts

Measured from the game log of every Goalie, 2,624 starts (ADR-011). The Goalie
rows above count 66 Goalies with 20 or more appearances. By starts it is 61,
which is what the engine counts, since it has no relief appearances yet.

| Metric | Target | Band | Notes |
| --- | --- | --- | --- |
| Goalies with 20+ starts | 61 | ±8 | Measured |
| Most-used Goalie out-saves the rest | 0.0065 | ±0.005 | Measured: 0.8985 against 0.8920 |
| Most-used Goalie, share of starts | 59.0% | ±5 pp | Measured, injuries included |

### Injuries

A proxy, since no injury record is public: Club Fixtures missed by 393 regular
Skaters, 2025-26 (ADR-012). The engine figure uses the Skaters of the regular
Lineups with 15 or more minutes a Fixture.

| Metric | Target | Band | Notes |
| --- | --- | --- | --- |
| Fixtures missed by regular Skaters | 12.8% | ±3 pp | Measured proxy |
| Absences per Club per Fixture | 0.46 | ±0.08 | Measured proxy, for 18 dressed |

### How the tier ratio is defined

The ratio row does **not** compare Lineup assignments. Published statistics
carry no line information, so the metric is defined on league-wide rank tiers
instead:

- Tier 1: forwards ranked 1-96 by points - 32 Clubs times 3 forwards
- Tier 4: forwards ranked 289-384 - the fourth-line band
- The ratio is the mean points of tier 1 over the mean points of tier 4

Ranks cover every forward who appeared, spares included, because the measured
ranks cover all 615 forwards of the league. The test first ranked only the 384
forwards of the regular Lineups, which put tier 4 at the very bottom of the
sample and overstated the ratio by about 0.2 (#15). No band moved.

The test must compute it exactly this way. A league-wide rank tier is not the
same thing as a real first Line: the best 96 forwards cluster on good Clubs, so
tier 1 sits above the average actual first Line and tier 4 below the average
actual fourth Line. That makes the proxy overstate the gap relative to a true
per-Club comparison - which is harmless as long as the engine is measured by
the same definition, and misleading if anyone reads 4.4 as "a first Line
outscores a fourth Line four to one".

The ratio is scale-invariant, so it needs no 82-to-84 adjustment.

### Band widths

The Club-record bands are wider than the measurement precision would suggest,
deliberately: best and worst are the extremes of a single Season, and an
extreme is the least stable statistic there is. Anchoring a tolerance tightly
to one Season's outlier would turn normal variance into a test failure. The
median rows get tighter bands for the opposite reason - a median over hundreds
of players is stable.

### Two more estimates that were wrong

The tier ratio was estimated at 3.0 ±0.8 before measurement. The real figure
is 4.4, outside that band. This one mattered: real hockey concentrates scoring
*more* than the estimate assumed, so calibrating toward 3.0 would have
produced exactly the flat distribution that R-01 warns about - while the test
reported success.

The top-10 share was estimated at 8% ±3 and measured 5.7%, scraping inside the
band by 0.7 pp.

Counting the three Tier 1 errors, five of the estimated reference figures in
the first draft of this document were wrong, and two of them had bands that
excluded the true value. The estimates were not careless - they were
plausible, and that is the problem. Measured or marked, never assumed.

Points use the NHL scheme: 2 for a win, 1 for an overtime or shootout loss, 0
for a regulation loss. The targets above are only comparable to real standings
under that scheme, which is why OQ #1 resolved to it.

### Calibration result

Issue #15, over 16 Seasons (seeds 1 to 16). The suite asserts seeds 1 to 8.

| Metric | Target | Band | Engine |
| --- | --- | --- | --- |
| League scoring leader, points | 141 | ±25 | 117.8 |
| Fifth-highest scorer, points | 106 | ±20 | 103.3 |
| Median Skater with 40+ Fixtures, points | 30 | ±6 | 27.1 |
| Forward tier-1 to tier-4 points ratio | 4.4 | ±0.8 | 4.86 |
| Forward tier-1 to tier-4 points-per-minute ratio | 2.71 | ±0.50 | 3.16 |
| Top-10 goalscorers' share of league goals | 5.7% | ±1.5 pp | 6.74% |
| Most-used Goalie out-saves the rest | 0.0065 | ±0.005 | 0.0103 |

What moved: the third and fourth Lines rose 0.05 and 0.10 in ability, assists
lean on the best passers on the ice, the backup Goalie slot rose from 0.82 to
0.83, and `ATTEMPT_BASE` fell from 0.36 to 0.355 to hold the goal rate.

**The leader and the points-per-minute ratio pull against each other, and the
room between them is narrow.** Stronger assist concentration lifts the leader
and widens the ratio. Seeds 9 to 16 alone put the leader below its band at about
115 with an assist exponent of 1.75, the suite's seeds above it, and the mean of
all 16 at 116.3, so 2 was chosen to centre both rows. Passing on seeds 1 to 8 is
not a margin.

**The top of the league is still too even.** The leader over the fifth-highest
scorer is 1.12 against a measured 1.34. No row asserts this. More generational
Players, a larger bonus or a larger first power-play share did not move it, and
a stronger shooter draw lifts all first-Line forwards together and breaks the
top-10 share. A single outlying star needs its own mechanism.

### Second calibration: who scores

Issue #74, after a play test found goal totals too high at the top. Scoring was
right for the league and wrong by Player. Over 16 Seasons (seeds 1 to 16), against
NHL 2025-26 scaled to 84 Fixtures:

| Figure | NHL | Before | Engine |
| --- | --- | --- | --- |
| Most goals | 54 | 63 | 53 |
| Tenth-most goals | 43 | 51 | 42 |
| Skaters with 50+ goals | 2 | 11.5 | 2 |
| Skaters with 40+ goals | 15 | 38 | 16 |
| Skaters with 30+ goals | 45 | 80 | 57 |
| Top-10 by points, goals | 41 | 53 | 42 |
| Top-10 by points, assists | 72 | 53 | 69 |
| Scoring leader, points | 141 | 119 | 124 |
| Defencemen's share of shots on goal | 27.6% | 17.8% | 27.3% |
| Defencemen's share of goals | 15.2% | 8.8% | 14.3% |
| Defencemen's share of assists | 31.3% | about 40% | 31.0% |
| Defencemen's share of points | 25.3% | 29.1% | 24.8% |
| Top-10 goalscorers' share | 5.7% | 6.72% | 5.51% |
| Forward tier-1 to tier-4 points ratio | 4.4 | 4.86 | 4.79 |
| Points-per-minute ratio | 2.71 | 3.16 | 3.11 |

The top scorers' shooting percentage was already right, at 17.8% against 17.3%.
They had too many shots because defencemen took too few, so forwards took them
instead. The top-10 share stayed inside its band throughout, which is why seven
rows were added.

What moved: the defenceman shooter weight rose from 0.5 to 0.9, the shooter draw
became the square root of the attributes divided by `passing` to the power 0.75,
the assist exponent rose from 2 to 4 with defencemen at half weight, and
`DANGER_BASE` rose from `logit(0.1255)` to `logit(0.145)` to hold the goal rate.
Seeds 9 to 16 agree with seeds 1 to 8.

**Assists are now too flat through the middle.** The 50th Skater by assists has 53
against a measured 44, and the best 84 against 92. A higher exponent lifts the top
and the middle together, and widens the tier ratio. No row asserts this.

**Too many Skaters still reach 30 goals,** 57 against 45. No row asserts this:
it needs the talent below the top Lines looked at, not a band.

## Phase 0.5 gate - the real season, simulated

The tiers above test the engine on generated Rosters. This gate tests the
attribute estimator (ADR-021): ten Seasons on the estimated NHL 2025-26 Rosters
(`packages/estimate/data/`) against what really happened that season.
`pnpm sim:validate` prints the full comparison;
`packages/estimate/test/validation.test.ts` holds the gate.

| Assertion | Gate | Measured |
| --- | --- | --- |
| Rank correlation of Club points, simulated mean against real | ≥ 0.6 | 0.72 |
| Of the real top 20 point scorers, in the simulated top 30 | ≥ 10 | 15 |
| Rank correlation of save percentage, Goalies with 40 or more real Fixtures | ≥ 0.4 | 0.85 |

**Why these thresholds.** One real season is one sample: luck over 82 Fixtures
alone keeps the correlation between true strength and points near 0.8, so a
perfect estimator would not reach 1. The thresholds ask for the right Clubs
roughly in the right places and the right Players near the top, not for the real
champion. The attributes are estimated from the same season they are compared
with, which flatters the result; the question is whether the estimator can
reproduce the season it read, not whether it predicts the next one.

**Calibration.** The first estimate measured 0.17, 5 and 0.27. What moved it is in
the ADR-021 amendment: the anchor of a Player's level, production in
`offPositioning`, the power play in `passing` and `offPositioning`, Goalie
attributes by percentile, and less shot speed in `shooting`. That reached 0.67,
13 and 0.88 with the engine unchanged. The naive Lineup then learned to use second
positions and to rank by level (#81), which put Kaprizov on Minnesota's first Line
beside Boldy and moved the gate to the figures above. A red row here means
calibrating the estimator, as for the tiers above.

**Still visible in the comparison.** Simulated scoring is flatter than real:
McDavid leads with 100 points against a real 138, the engine's known flat top
(Tier 2). Kaprizov still scores 65 against 89. A few forwards score far more than
they did, Hagel (89 against 74) and Holloway (77 against 51) among them.

## Phase 2 gate - ten Seasons in a row

A ten-Season run must produce a plausible league history: no runaway dynasty, no
collapse into uniformity, careers that read like careers. These are the
measured targets, from `07-league-over-time.md` (NHL 2015-16 to 2025-26), each
with a band as for Tier 1 and Tier 2. They run on a generated league and on the
NHL 2025-26 roster file, and Tier 1 and Tier 2 must hold in the tenth Season as
well as the first. A red row means calibrating development, departures or the
draft (ADR-022 to ADR-024), not widening the band.

The generated league is run from eight seeds, 1 to 8, as the Tier 1 and Tier 2
suites pool eight Seasons: how good one league's Goalies happen to be moves its
scoring by more than a band. Tier 1 and Tier 2 are asserted on the eight tenth
Seasons pooled, as on the eight first, and every table below on the eight runs
pooled. The roster file is one run, asserted on its own
(`test/longrun/` in `@ahm/sim` and in `@ahm/estimate`).

**Reported until the Phase 3 gate (#133, ADR-036 amendment):** with the farm
every target reported since #130 is asserted again but these, each a hair
outside, which the author chose on 2026-11-23 to report: the share of Players
aged 23 or younger (0.356 on the generated leagues, 0.363 on the roster file)
and the share of round 2 who play 200 Fixtures (0.226 and 0.219); on the roster
file alone round 3 (0.086) and the bottom eight staying bottom eight (0.361);
in the tenth Season the penalties per Club (3.04 against 3.03), the Skaters
with 40 goals or more (7.1 against 9) and the back-to-back's cost in win rate,
which waits on #109. A draft has its luck: a late pick or an undrafted Player
can break out. With trades (#138) late picks change Clubs, and the author chose
on 2026-11-26 to report rounds 3 and 4 as well. With every integer power
taken by multiplying, so that Windows and CI agree (#140, #143), they are
0.087 and 0.061 on the generated leagues, against 0.199 and 0.165 ±0.1, and
round 4 is 0.063 on the roster file. The roster file's table is a little
steadier than the league's, and the author chose on 2026-11-26 to report two
of its rows: the correlation of Club points in consecutive Seasons (0.641
before #143, now in its band, against 0.51 ±0.12) and the top 8 staying top 8
(0.611 against 0.46 ±0.12). One run, and a Club in the top 8 may still fall. Since #160 the draft rows, the young and the
roster file's bottom 8 are asserted again, but round 1 on the roster file (see
"After the draft" below).

Six Tier 1 and Tier 2 targets are reported in the tenth Season, not asserted
(#90). They stay asserted in the first.

| Target | Tenth Season | Asserted again |
| --- | --- | --- |
| A back-to-back costs 0.20 ±0.15 goals for | 0.042 | when #109 is done |
| Highest Club penalties per Fixture, 3.24 ±0.15 | 3.44 | at the Phase 3 gate |
| Lowest Club penalties per Fixture, 2.40 ±0.15 | 2.59 | at the Phase 3 gate |
| League scoring leader, 141 ±25 points | 114 | at the Phase 3 gate |
| Forward tier-1 to tier-4 points-per-minute ratio, 2.71 ±0.50 | 3.23 | at the Phase 3 gate |
| Standings spread, best minus worst, 65 ±18 | 46 | at the Phase 3 gate |

- **The back-to-back is weak in every Season.** Over Seasons 1 to 10 the cost
  averages about 0.04 goals, and the first Season passes by noise. This is
  fatigue in the engine, not the long run: a stronger fatigue brings it into
  band but lowers shots and goals everywhere, so it needs fitting together
  with them (#109).
- **Penalties, the scoring leader and the ratio come from deeper Rosters.**
  Over ten Seasons Clubs replace their weakest Players with prospects, so the
  fourth Line and the extras are better than in the generated league the
  engine is fitted on. The level of the league's Skaters rises from about 11.0
  to 12.6, most of it after 28. Without contracts nothing pushes back.
- **The standings spread is the convergence** of the table targets below: the
  same Seasons whose spread of points falls from about 18 to about 13.

All five are asserted with the table targets, at the Phase 3 gate (below).

### The age of the league, in the tenth Season

| Assertion | Measured | Band | Note |
| --- | --- | --- | --- |
| Mean age, weighted by Fixtures | 27.0 | ±0.7 | Ranged 26.4-27.6 over the decade |
| Players aged 31 or more | 18% | ±5 pp | Ranged 15.4-24.2% |
| Players aged 23 or younger | 30% | ±5 pp | Ranged 25.7-34.6% |
| Oldest Player | 39-45 | at least 38 | |

The same targets hold for a newly generated league (#84,
`test/realism/age-profile.test.ts`). The generator draws a Player's age from the
measured ages of NHL Players at his depth: the three ice-time thirds of
Players with 20 or more Fixtures for the slots that dress, and Players with
fewer for the spares and call-ups (`generate/nhl-age-profile.ts`, written by
`pnpm sim:measure --ages`). Over three seeds it measures a mean of 26.4-26.8,
16-19% aged 31 or more, 28-34% aged 23 or younger, and an oldest of 40-42. The
mean sits low in its band: development has to carry it, not fall from it.

### Leaving the league, per Season, Players with 20 or more Fixtures

| Age | Measured | Band |
| --- | --- | --- |
| 23 or younger | 4.4% | ±3 pp |
| 24-27 | 7.3% | ±3 pp |
| 28-30 | 7.4% | ±3 pp |
| 31-33 | 13.0% | ±4 pp |
| 34-36 | 23.0% | ±6 pp |
| 37 or older | 43% | ±12 pp |

| Ice time in his group | Measured | Band |
| --- | --- | --- |
| Top third | 1.3% | ±2 pp |
| Middle third | 5.3% | ±3 pp |
| Bottom third | 20.1% | ±6 pp |

### The draft, its first four classes, read in Season 10

| Round | 200 or more Fixtures, measured | Band | Median Seasons to debut, measured | Band |
| --- | --- | --- | --- | --- |
| 1 | 74.9% | ±12 pp | 1 | ±1 |
| 2 | 38.5% | ±12 pp | 3 | ±1 |
| 3 | 19.9% | ±10 pp | 3 | ±1 |
| 4 | 16.5% | ±10 pp | 3 | ±1 |

The first draft is held before Season 2, so the first four classes are those of
Seasons 2 to 5 (ADR-028). Seasons to debut are the first Season a prospect
plays in less the year of his draft, as measured: 0 is the Season right after
it. The class of Season 5 has six Seasons to reach 200 Fixtures; the measured
classes had eight to sixteen. The run may come in slightly low on round 1 for
that reason, and the band allows it.

### The table, across the ten Seasons

| Assertion | Measured | Band | What it guards |
| --- | --- | --- | --- |
| Correlation of Club point shares, consecutive Seasons | 0.51 | ±0.12 | Neither frozen nor random |
| Top 8 still top 8 the next Season | 46% | ±12 pp | |
| Bottom 8 still bottom 8 the next Season | 51% | ±12 pp | |

Three more targets are measured and reported in Phase 2 but asserted at the
Phase 3 gate (#90):

| Target | Measured | Band | What it guards |
| --- | --- | --- | --- |
| Longest run of any Club in the top 8 | 7 in 11 seasons | at most 9 of 10 | No runaway dynasty |
| Clubs that finished first | 9 in 11 seasons | at least 5 of 10 | No runaway dynasty |
| Standard deviation of points over 84 Fixtures, tenth Season | 16.1 | ±3 | No collapse into uniformity |

In Phase 2 nothing keeps a Club strong or weak but its Roster: there are no
contracts, no trades, no cap and no Manager with a plan. A ten-Season run
converges: the spread of points falls from about 18 in the first Season to
about 13 in the tenth, and with it the share of runs in which one Club stays on
top or few Clubs finish first moves to the edge of its bound. Widening Club
strength in the generator only moves the start. What holds differences between
Clubs in the NHL arrives in Phase 3, and so does the assertion.

### The shape of careers

Development is calibrated so that, Season after Season, the level of a generated
league by age keeps the shape the author chose in ADR-026, built on the measured
curves in `07-league-over-time.md`: physical attributes growing to 29, skill to
29 and reading the game to 32, a Skater's level holding from about 28 to 30, and
decline accelerating after 31. This departs from the measured league, whose level
peaks at 26-27, on purpose (ADR-026).

The assertion is on development alone (#90): a generated league aged ten
Seasons without anyone leaving, every Skater a regular. The mean change of a
Skater's level at each age, added up from 18, gives the level of a career by
age, and its mean over each band is asserted (`test/develop.test.ts`):

| Assertion | Band |
| --- | --- |
| Rises from 22-24 to 25-27, and from 25-27 to 28-30 | |
| 31-33 against 28-30 | within ±0.3 |
| 34-36 below 31-33 | |

The level of the Skaters on the Rosters of a tenth Season is reported, not
asserted. It carries who stayed as well as how they developed: Players leave
by their role (ADR-027), so those still playing at 31 and beyond are the good
ones, and the Rosters' level keeps rising with age even where every career
declines. The 2025-26 roster file, estimated from real Players, falls slightly after
28.

## Phase 3 gate - ten Seasons of roster movement

Ten Seasons in which every Club is run by the assistant must leave wage
inflation and talent distribution inside defined bounds, and hold what Phase 2
could not: without contracts a run converged (see the Phase 2 gate). The runs
are those of the Phase 2 gate, eight generated leagues from seeds 1 to 8 and the
NHL 2025-26 roster file, now with contracts, the cap, free agency, trades,
budgets and scouting (ADR-030 to ADR-035). Every target of the Phase 2 gate
still holds.

Each target is marked by where its figure comes from:

- **measured**: in `07-league-over-time.md`, the Phase 3 rows by #122 from public NHL
  endpoints and CapWages pages;
- **rule**: a rule of the CBA or of ADR-031, not a measurement;
- **estimate**: no public figure exists, so the band is a design bound, set by
  the author, and moves only by his decision.

### Deferred from the Phase 2 gate

| Target | Band | Source |
| --- | --- | --- |
| Longest run of any Club in the top 8 | at most 9 of 10 | measured: 7 in 11 seasons |
| Clubs that finished first | at least 5 of 10 | measured: 9 in 11 seasons |
| Standard deviation of points over 84 Fixtures, tenth Season | 16.1 ±3 | measured |
| Highest Club penalties per Fixture, tenth Season | 3.24 ±0.15 | measured |
| Lowest Club penalties per Fixture, tenth Season | 2.40 ±0.15 | measured |
| League scoring leader, tenth Season | 141 ±25 | measured |
| Forward tier-1 to tier-4 points-per-minute ratio, tenth Season | 2.71 ±0.50 | measured |
| Standings spread, best minus worst, tenth Season | 65 ±18 | measured |

The leaving tables of the Phase 2 gate, by age and by ice-time third, stay as
they are. They were met by a fitted chance of going unsigned (ADR-027); now they
have to follow from who is offered a contract (ADR-032).

### Wages do not inflate

Money is a share of the cap (ADR-030), so inflation is a rise in the share paid
to the same role. Measured in `07-league-over-time.md` (#122), 2025-26, as the
mean share of each third of role, the mean of its tenths:

| Group | Top third | Middle third | Bottom third |
| --- | --- | --- | --- |
| Forwards | 6.73% | 3.17% | 1.61% |
| Defencemen | 6.82% | 3.61% | 1.63% |
| Goalies | 6.52% | 3.16% | 2.50% |

| Target | Band | Source |
| --- | --- | --- |
| Mean cap share of each third of role, each group, Season 1 | the real share above, ±20% | measured |
| The same, Season 10 against Season 1 | ±15% | estimate |
| League payroll as a share of the cap, Seasons 1 and 10 | 95% ±3 pp | measured: 93.9% in 2024-25, 96.0% in 2025-26 |
| Regulars at the league minimum | 9% ±5 pp | measured: 9.9% and 8.4% |
| Highest cap hit in the league | at most the maximum share, 20% | rule |

The rows are thirds, not tenths. A tenth of a group is 25 to 50 Players, seven
for Goalies, and the real league's own tenths moved by up to 35% from 2024-25
to 2025-26, its thirds by up to 13%, while the cap rose by 8.5% and contracts
fixed in dollars lost share. In a run the cap is constant, so the Season 10
band of ±15% is a design bound; it is about the real league's change in a
year.

### Talent stays spread between Clubs

| Target | Band | Source |
| --- | --- | --- |
| Standard deviation of Club payrolls against the cap | 8 pp ±3 pp | measured: 9.6 pp and 6.8 pp |
| Highest Club payroll | 109% ±5 pp of the cap | measured: 111.8% and 105.8%, above the cap through injury relief |
| Lowest Club payroll | at or above the floor, 73.9% | rule; measured 63.7% and 79.3% in copies taken before the season's end |
| Standard deviation of Club strength, the mean level of each Club's dressed Lineup, Season 10 against Season 1 | within ±20% | estimate |

The standard deviation of points (16.1 ±3, above) is the measured guard on the
same thing in results; Club strength guards it in the Rosters, where a run
converges first.

With budgets (ADR-034, #145) the long run asserts two payroll rows of Season 10:
the league payroll and the standard deviation of Club payrolls (#147). It
reports the other three, as the author chose on 2026-12-03. The highest Club
payroll sits at the edge of its band. The first Season and the lowest Club
payroll are left for calibration in item 9. Over the eight generated leagues,
as a Season ends:

| Row | Season 1 | Season 10 |
| --- | --- | --- |
| League payroll | 85.2% | 94.2% |
| Standard deviation of Club payrolls | 11.4 pp | 6.2 pp |
| Highest Club payroll | 107.6% | 104.0% |
| Lowest Club payroll, mean of the runs | 64.2% | 78.2%, 68.7% in one run |

Before budgets the first Season was 85.8% and the tenth 96.0%, 8.3 pp, 112.7%,
with one run's lowest at 70.2%. The first Season is low because of how a
generated league opens, and a Club can fall below the floor after the Season
starts, when the floor no longer raises it. Budgets cause neither.

### Players move as in the real league

| Target | Band | Source |
| --- | --- | --- |
| Players with 20 or more Fixtures who play for another Club the next Season | 19.9% ±5 pp | measured |
| Players with 20 or more Fixtures who play for more than one Club in a Season | 9.6% ±3 pp | measured |
| Moves during a Season in the 14 days before the deadline | 48.5% ±15 pp | measured |
| A Club's Skater ice time played by Skaters who played for it the Season before | 77.1% ±8 pp | measured |
| Mean term of standard contracts at signing, by third of the role the Season before | 4.8, 2.7 and 1.8 years, ±1 year | measured |
| Restricted regulars re-signed by their Club | 70% ±10 pp | measured: 74.6% and 66.0% |
| Unrestricted regulars re-signed by their Club | 47% ±10 pp | measured: 50.0% and 43.1% |

Re-signing is read from the next season's pages: a Player traded between the
copy of his Club and his new contract counts as another Club, and 9-17% of
regulars had no contract yet when the next pages were copied.

The first four are folded from each Season's transfers, trades and waiver
claims (`movement()` in `stats/league.ts`), and reported in the long run from
#138 until the gate, with scouting and budgets. With trades the eight generated
runs give 13.9%, 3.9%, 34.1% and 77.4%.

### Scouting is honest

Internal consistency, as Tier 4: these are properties of the mechanism, not
measurements of the league.

| Assertion |
| --- |
| The truth lies inside a Club's range for at least 80% of the attributes it shows, whatever the Player's confidence. |
| The range of a Player who plays in the league narrows Season by Season for every Club. |
| The range of `potential` for a Player under 23 is never narrower than development can still move it (ADR-028). |
| Two Clubs that have scouted a Player differently see different estimates. |
| No assistant decision changes when the true attributes of a Player change and every Club's estimate is held fixed (ADR-035). |

All five are asserted in `test/scout.test.ts` (#154). The range shows 1.25
spreads each side, as the author chose on 2026-12-04. At one spread the truth
fell inside it for 76% of the attributes of a Player nobody had watched. The
fifth assertion holds every estimate fixed and moves Players' true attributes
far enough to change the league's talent as well. It caught the trade price
ranking a level against the league's true levels; that price now ranks it
against the league as the deciding Club sees it.

### The gate as measured (#154)

Every row of the gate is read by `test/support/gate3.ts` and reported until
calibration (items 9b to 9e) brings it into its band. Before calibration:

| Row | Band | Eight generated leagues | 2025-26 roster file |
| --- | --- | --- | --- |
| Longest run in the top 8, worst run | at most 9 | 10 | 8 |
| Clubs that finished first, fewest in a run | at least 5 | 5 | 8 |
| Standard deviation of points, Season 10 | 16.1 ±3 | 15.0 | 17.2 |
| Forwards, top / middle / bottom third, Season 1 | 6.73 / 3.17 / 1.61% ±20% | 5.27 / 2.58 / 2.17% | 5.64 / 2.87 / 2.32% |
| Defencemen, top / middle / bottom third, Season 1 | 6.82 / 3.61 / 1.63% ±20% | 5.79 / 2.58 / 1.99% | 5.75 / 2.91 / 2.53% |
| Goalies, top / middle / bottom third, Season 1 | 6.52 / 3.16 / 2.50% ±20% | 4.01 / 3.53 / 2.51% | 5.05 / 4.05 / 2.58% |
| Season 10 against Season 1, the nine thirds | ±15% | -2.7% to +21.4% | -33.5% to +6.7% |
| Regulars at the minimum, Seasons 1 and 10 | 9% ±5 pp | 11.5%, 13.6% | 10.9%, 12.9% |
| Highest cap hit | at most 20% | 9.5% | 14.3% |
| Club strength SD, Season 10 against Season 1 | ±20% | ×0.63 | ×0.70 |
| Term at signing, top / middle / bottom third | 4.8 / 2.7 / 1.8 ±1 | 4.51 / 2.81 / 1.60 | 4.58 / 2.88 / 1.63 |
| Restricted regulars re-signed | 70% ±10 pp | 61.0% | 58.1% |
| Unrestricted regulars re-signed | 47% ±10 pp | 46.2% | 42.4% |

A third of role is read as #122 measured it: regulars with 20 or more Fixtures,
Skaters by ice time per Fixture, Goalies by Fixtures, with their cap hits as the
Season ends. A contract signed between Seasons is one a Player did not hold as
the Season before ended, or that replaced one in its last Season. Club strength
is the mean level of a Club's 12 best forwards, 6 best defencemen and best
Goalie as the Season ends.

**After money (#156).** The floor binds during a Season (ADR-031 amendment).
New contracts are priced on a curve stretched above its mean, and a league's
opening contracts by role (ADR-030 amendment). "Lowest Club payroll" is read on
the Averaged Club Salary of Season 10. Over the eight generated leagues:

| Row | Before | After |
| --- | --- | --- |
| League payroll, Season 1 / Season 10 | 85.3% / 94.4% | 92.9% / 97.0% |
| Lowest Club payroll, Season 10 | 65.8% | 78.2% |
| Forwards, top / middle / bottom third, Season 1 | 5.27 / 2.58 / 2.17% | 6.28 / 2.62 / 2.12% |
| Defencemen, top / middle / bottom third, Season 1 | 5.79 / 2.58 / 1.99% | 6.82 / 2.73 / 1.84% |
| Goalies, top / middle / bottom third, Season 1 | 4.01 / 3.53 / 2.51% | 4.68 / 3.72 / 3.04% |
| Season 10 against Season 1, the nine thirds | -2.7% to +21.4% | -6.4% to +13.6% |
| Regulars at the minimum, Seasons 1 and 10 | 11.5%, 13.6% | 12.4%, 15.9% |
| Club strength SD, Season 10 against Season 1 | ×0.63 | ×0.59 |
| Restricted / unrestricted regulars re-signed | 61.0 / 46.2% | 53.8 / 40.6% |

The roster file keeps its real contracts in Season 1. Its lowest Averaged Club
Salary in Season 10 is 79.3%.

**After the market (#158).** The market leaves more places to the league's own
free agents, and their asks fall faster (ADR-032 amendment). Moves gather before
the deadline (ADR-033 amendment). Over the eight generated leagues:

| Row | Band | Before | After |
| --- | --- | --- | --- |
| Leaving, aged 23 or younger / 24-27 / 28-30 | 0.044 / 0.073 / 0.074 ±0.03 | 0.110 / 0.139 / 0.138 | 0.070 / 0.087 / 0.085 |
| Leaving, aged 31-33 / 34-36 | 0.13 ±0.04 / 0.23 ±0.06 | 0.186 / 0.302 | 0.121 / 0.211 |
| Leaving, top / middle third of ice time | 0.013 ±0.02 / 0.053 ±0.03 | 0.092 / 0.114 | 0.041 / 0.090 |
| Restricted / unrestricted regulars re-signed | 70% / 47% ±10 pp | 53.8 / 40.6% | 59.4 / 47.2% |
| Regulars at the minimum, Season 10 | 9% ±5 pp | 15.9% | 14.6% |
| More than one Club in a Season | 9.6% ±3 pp | 3.9% | 4.0% |
| Moves in the 14 days before the deadline | 48.5% ±15 pp | 32.6% | 45.2% |
| Another Club the next Season | 19.9% ±5 pp | 15.5% | 16.7% |
| Lowest Averaged Club Salary, Season 10 | at or above 73.9% | 78.2% | 74.5% |

Leaving by age is asserted again on both kinds of league. On the roster file the
top and middle thirds are 0.047 and 0.110.

Still outside, all reported:

- **The market, left as the author chose on 2026-12-11:**
  - leaving in the top and middle thirds. A good Player let go finds no place
    before the market closes.
  - the share at the minimum in Season 10, 14.7% after the draft below, 0.7 pp
    above its band;
  - more than one Club in a Season, which needs trades paid with Players.
- **Wages in Season 1:** the middle third of defencemen (2.72% against at least
  2.89%), the bottom third of forwards and the top third of Goalies. They come
  from the opening contracts, which the market does not move. The top third of
  Goalies also rises 20% to Season 10.
- **9e:**
  - Club strength;
  - the longest run in the top 8, 10 in one run;
  - the fewest Clubs that finished first, 4 in one run.

**After the draft (#160).** The assistant keeps a Player whose contract ran out
while he is 25 or younger, not 23: a pick's entry-level contract runs out before
he is a regular, and he was let go while still growing. The outside pool is
weaker and fewer regulars are kept, so the bottom of a Roster still leaves
(ADR-032 amendment). Over the eight generated leagues:

| Row | Band | Before | After |
| --- | --- | --- | --- |
| Rounds 1 / 2, 200 Fixtures or more | 0.749 / 0.385 ±0.12 | 0.629 / 0.216 | 0.683 / 0.294 |
| Rounds 3 / 4 | 0.199 / 0.165 ±0.1 | 0.110 / 0.056 | 0.154 / 0.101 |
| Aged 23 or younger, Season 10 | 30% ±5 pp | 34.0% | 33.8% |
| Mean age, Season 10 | 27.0 ±0.7 | 27.56 | 27.27 |
| Leaving, aged 24-27 | 0.073 ±0.03 | 0.087 | 0.100 |
| Leaving, bottom third | 0.201 ±0.06 | 0.169 | 0.144 |
| Restricted regulars re-signed | 70% ±10 pp | 59.4% | 68.5% |
| Another Club the next Season | 19.9% ±5 pp | 16.7% | 14.7% |

Every round of the draft is asserted again on the generated leagues. On the
roster file the share aged 23 or younger (33.5%), rounds 2 to 4 (0.328 / 0.148 /
0.117) and the bottom 8 staying bottom 8 (0.597) are asserted again; round 1
(0.617), the correlation of the table (0.658) and the top 8 staying top 8 (0.597)
stay reported. Restricted re-signing is in its band on both.

Newly outside, reported: another Club the next Season, 0.2 pp below its band. A
restricted Player kept no longer changes Club through the market; in the NHL he
changes Club by trade, as with more than one Club in a Season.

**The gate asserted (#162).** Item 9 ends here. Every row of the Phase 3 gate,
and every row of the Phase 2 gate and Tier 1 and Tier 2 in the tenth Season, is
asserted but those listed below, which the author chose on 2026-12-15 to report.
Newly asserted: the moves before the deadline (44.4%) and the continuity of a
Club (76.9%); every payroll row, the Season 1 league payroll (92.9%) among them;
in the tenth Season the penalties per Club (3.01), the forward tier ratio, the
starters' save gap and the standings spread; Club strength (x0.88 and x0.83),
the spread of points, the terms at signing, re-signing and the highest cap hit.

Reported, on the eight generated leagues:

| Row | Band | Measured | Why |
| --- | --- | --- | --- |
| Highest / lowest Club penalties, Season 10 | 3.24 / 2.40 ±0.15 | 3.41 / 2.65 | the league grows deeper (below) |
| League scoring leader, Season 10 | 141 ±25 | 110.5 | the league grows deeper |
| Skaters with 40 goals or more, Season 10 | 15 ±6 | 8.5 | the league grows deeper |
| Longest run of a Club in the top 8 | at most 9 | 10, in 2 runs of 8 | one lever tried |
| Clubs that finished first | at least 5 | 4, in 2 runs of 8 | one lever tried |
| Leaving, top / middle third of ice time | 0.013 ±0.02 / 0.053 ±0.03 | 0.049 / 0.093 | the market (#158) |
| Another Club the next Season / more than one in a Season | 19.9% ±5 / 9.6% ±3 pp | 14.7% / 4.1% | trades paid with Players are few |
| Regulars at the minimum, Season 10 | 9% ±5 pp | 14.7% | the market (#158) |
| Forwards bottom / defence middle / Goalies top third, Season 1 | ±20% of 1.61 / 3.61 / 6.52% | 2.14 / 2.71 / 4.62% | opening contracts (#156) |
| Goalies top / middle third, Season 10 against Season 1 | ±15% | +22.4% / +17.2% | the league grows deeper |
| A back-to-back's cost | 0.20 ±0.15 goals, 4.7 ±3 pp | 0.015, 0.5 pp | #109 |

On the roster file, one run, also reported: round 1 of the draft (0.617), the
correlation of the table (0.658) and the top 8 staying top 8 (0.597); the top
and middle thirds leaving (0.045 / 0.107); the share at the minimum (15.6%); the
forwards' and defencemen's bottom thirds and the Goalies' top third in Season 1,
which are the file's real contracts ranked by the simulation's roles; and five
thirds from Season 1 to Season 10 (defence top +19.4%, bottom -29.5%, Goalies
+24.9%, +27.1%, -18.1%), as the market replaces the real contracts.

**The league grows deeper.** The generated league is not in equilibrium with
development. A regular grows 5.9 levels from 18 to 28-30 by development alone,
while the generator, which draws ability by Lineup slot and not by age, has only
2.6 between those ages. With selection the veterans of Season 10 are near 15,
against 11.3 in Season 1, and the Players who dress are 2.1 levels stronger. The
stars sit near the ceiling of 20 (the top 10 scorers 18.7 in Season 1, 19.3 in
Season 10) and stand out less, so the scoring leader and the 40-goal scorers
fall; Fixtures carry more shots (54.3 against 51.9), and with them penalties. No
calibration lever moved the level of Season 10 by more than 0.2: the spread of
the ice-time curve (4.5), growth ending at 28 and 30, `POTENTIAL_DRIFT` 0.75,
`YOUNG_DEVELOPMENT_NOISE` 3, `SCOUTING.scale` 60. A first Season in
equilibrium with development is its own task (#163), with an ADR, and asserts
these rows again.

**The table rows** fail in two runs of eight, at the edge. Fewer contenders
buying at the deadline (`TRADE.buy` 0.8) held the Clubs finishing first but
not the longest run, and broke the bottom third leaving and round 2 on the
roster file, so they are reported.

## Tier 3 - Tactics are not placebos

Each dial must have a measurable, directionally correct effect. Method: hold
Rosters and seeds fixed, vary one dial, compare aggregates.

| Assertion |
| --- |
| Raising `aggression` from 25 to 75 increases both shots for and shots against, and increases penalties taken. |
| Raising `shotVolume` from 25 to 75 increases shot count and decreases mean shot `danger`. |
| Raising `shiftLength` from 25 to 75 reduces end-of-Fixture fatigue across the Roster. |
| `matchup: 'exploit'` increases first-Line point production relative to `none`. |
| `matchup: 'shutdown'` reduces opposition first-Line point production relative to `none`. |
| `exploit` and `shutdown` raise end-of-Fixture fatigue relative to `none` (ADR-013). |
| Raising `shiftLength` from 25 to 75 under `exploit` reduces the first Line's ice time (ADR-013). |
| A Club fielding its best Lineup beats the same Club fielding its worst Lineup over 1,000 Fixtures at a rate above 65%. |

## Tier 4 - Internal consistency

Cheap, and they catch the bugs that erode trust (D-03).

| Assertion |
| --- |
| Goals derived from the stream equal the count of `goal` events. |
| Every `goal` event is preceded by a `shot` event with `result: 'goal'` at the same clock. |
| Every `save` event corresponds to a `shot` with `result: 'save'`. |
| Shots on goal equal goals plus saves. Blocks and misses are excluded. |
| Sum of per-Player points equals the goal count plus the assist count, with no orphan credits. |
| Power-play time derived from `powerplay_start` / `powerplay_end` pairs equals the time one Club had more Skaters on the ice than the other, not counting an extra attacker for a pulled Goalie (ADR-009). |
| No `powerplay_start` without a matching `powerplay_end`. |
| Clock is monotonically non-decreasing across the stream. |
| No Player appears in two units in the same `shift_change`. |
| Replaying any Fixture from its stored seed reproduces the stream exactly. |

## The farm tier - one Season with farm games (#135)

Whether the affiliates play their games is a choice of the run (ADR-036). The
realism and long-run tiers run without them; the `farm` tier (`pnpm test:farm`)
runs the realism suites of a Season, Tier 1, Tier 2, rest, the age profile,
standings and Tier 4, on first Seasons whose affiliates play, against the same
bands. The tactics suites play no Season and are left out. It is not part of the
Definition of Done: it runs on request and weekly in CI (`farm.yml`), and before
a change to the farm or to call-ups is merged.

The affiliates' league has no measured target. The engine is fitted to the NHL,
and the AHL is not measured, so the tier prints what the affiliates produce
(goals per affiliate a Fixture, the leading scorer, the share of the farm's ice
time under NHL contract) and asserts only that every farm Fixture is played and
folded. Whether AHL figures may be measured, and from which source, is a
question of its terms of use, the author's to answer.

A block of ten Seasons with farm games, against the Phase 2 and Phase 3 gates,
is a later issue.

## Failure protocol

A red band means calibrate engine parameters, not loosen the band. Bands move
only when a reference figure is shown to be wrong, and a band change is
recorded as a change to this document with a note saying why.
