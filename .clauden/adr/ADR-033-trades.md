# ADR-033 - Trades at any time up to the deadline, with draft picks and retained salary

- **Status:** Accepted
- **Date:** 2026-11-12
- **Relates to:** D-04, D-08, D-10, ADR-014, ADR-016, ADR-024, ADR-028, ADR-030, ADR-031, ADR-032, ADR-035, issue #121

## Context

Players move between Clubs by trade as well as by free agency. The author chose
on 2026-11-12: trades during the Season and between Seasons, with the most of
them towards the deadline, and draft picks tradable.

In the NHL the deadline falls on the first Friday of March, about three
quarters into the regular season. Clubs out of the playoff race trade Players
whose contracts end that season to Clubs who want to strengthen for the
playoffs, usually for picks and prospects. Two rules make it work: a cap that
is charged by the day, so a Player acquired late costs what is left of the
season (ADR-031), and retention, a Club keeping up to 50% of a traded Player's
cap hit. Since 2026 the playoff cap counts the dressed Lineup at full cap hits,
so a deadline acquisition has to fit there too.

Trading with an AI is where manager games are most often broken: a human finds
the trades an AI accepts that it should not, and repeats them.

## Decision

**When.** Any day of the regular Season up to the deadline, and in any window
between Seasons (ADR-032). No trades from the deadline until the Season ends.
The deadline is data (D-10): a day of the regular Season, declared as a share of
its days, 0.75 for the NHL.

**What.** Any mix of:

- Players under contract, with up to the Competition's retention share of each
  one's cap hit kept by the Club trading him, on at most its limit of retained
  contracts at once (50% and 3 for the NHL). A contract retained once cannot be
  retained again.
- Prospects, whose rights move with them (ADR-024).
- Draft picks of the next three drafts. A pick keeps its place in the order of
  the Club that held it first (ADR-028); only who uses it changes. The Season
  state holds who owns each pick.

**Valid** when both Clubs stay under the cap as ADR-031 charges it and within
their wage budgets (ADR-034), and each Club's Roster, after the trade, fits its
shape. A Club left with a gap fills it from the free agents, or with a
generated fill at the minimum during a Season. A Club left above its shape names
whom it releases (ADR-031), or the assistant does.

**How, for every Club (D-04).** A trade is a proposal from one Club and an answer
from the other. Either Manager may declare its side: a proposal, or an answer to
one. Where a Club declares nothing, the assistant proposes and answers for it,
through the same functions. During a Season a trade is a move between two days,
as a Lineup change is (ADR-014); between Seasons it is part of a window.

**What the assistant wants.** It values a Player by what its own scouting sees
(ADR-035): his expected level over the contract, from development without its
noise (as ADR-028's amendment expects it), against his cap hit. A pick is valued
by what that place in the draft yields, from the class ladder. The weight of now
against later follows the Club's place in the race:

- a Club likely to make the playoffs weighs the rest of this Season;
- a Club likely to miss them weighs the Seasons after, so it sells Players whose
  contracts end and buys picks, prospects and young Players.

The chance of making the playoffs is read from the table: the points behind or
ahead of the last playoff place against the Fixtures left. No date is in the
rule. Trades bunch before the deadline because that is when both sides gain:
the race is clear, and a Player costs only the days left.

The assistant accepts a trade when its value gains by at least a margin, and
proposes trades that would gain both Clubs by their own views. It looks for
trades once a week of the Season and in each window between Seasons.

**Against exploitation.** Three things make a repeatable trade against the
assistant hard to find:

- it values by its own scouting, which a Manager does not see;
- it asks a margin;
- it values a Player against his price, so a Player traded and traded back is
  worth the same to it both times.

How often a human can find a trade the assistant should not make is a risk
(R-09), watched in the application rather than asserted.

**Draws.** Where the assistant must choose between equal trades, it draws from
the Club's stream for that day (D-08).

## Options considered

**Trades only between Seasons.** Simpler, but no deadline, which is half of what
makes the race late in a Season matter to a Club out of it.

**A trade window that opens on fixed days.** It would make bunching a rule. Daily
proration and the race make it a consequence instead.

**No picks in trades.** The deadline would have no currency: a Club selling a
Player whose contract ends wants the future, which is what a pick is.

**The assistant valuing by the truth.** Every AI Club would know who is good, a
Manager's scouting would be worth nothing against them, and D-04 would hold only
in form.

## Consequences

- The Season state gains contracts, dead money, the charge so far and who owns
  each pick; it stays plain JSON (ADR-014).
- When a Player in a Club's declared Lineup is traded, the Lineup answers as it
  does for an injury (FR-27), until the Manager changes it.
- The draft order (ADR-028) is unchanged; a traded pick is used by its owner.
- The number of trades a Season, and how many fall in the weeks before the
  deadline, are measured in #122 from the NHL's Club stints and reported in the
  long run.

## Amendment, 2026-11-26: trades before scouting (#138)

Item 6 of Phase 3. The author chose on 2026-11-26 what follows.

- **A Club's view is a seam.** Every valuation the assistant makes reads the
  Club's view of a Player. Until scouting (item 8, ADR-035) the view is the
  truth, the same for every Club; scouting replaces it with each Club's
  estimates without changing the trade rules. No human trades before the web's
  item 11, so the truth cannot be exploited meanwhile (R-09).
- **Budgets come with item 7.** Until then a trade is held to the cap and the 50
  contracts; the budget joins the rules of validity there.
- **One deadline.** The trade deadline is the farm's (ADR-036, CBA 13.12(j)):
  40 days before the last day of the NHL's regular Season, about 0.76 of its
  days. The share of 0.75 above gives way to it.
- **What a Player is worth to a Club** is, for each Season left on his contract,
  the fair price of the role he is expected to play, from his expected level
  (ADR-028 amendment) through the price curve of ADR-030, less his cap hit, less
  what the trading Club retains. A pick is worth the fair price of the level
  expected at that place of the class ladder, a prospect of the level expected of
  him, both in the Seasons after the next. A Club weighs the rest of this Season
  against later Seasons by its chance of the playoffs, a logistic of its points
  above or below the last playoff place against the Fixtures left. The slopes and
  weights are estimates, fitted on the share of moves before the deadline.
- **What the assistant looks for:** a Club out of the race offers Players whose
  contracts end; a Club in it looks for an upgrade at its weakest group. Its
  shapes are a Player for a Player, a Player for a pick and a Player for a
  prospect, with 50% retained when the buyer cannot otherwise fit him. Both Clubs
  must gain by a margin, an estimate. A Manager may declare any mix.
- **Retention** is kept as dead money is, by the Club that retained it, until the
  contract ends: at most 50% of a cap hit and 3 contracts at once, as cap rules
  (D-10), and a contract retained once is not retained again.
- **Between Seasons** the assistant trades twice, as the draft window opens,
  when the picks of that draft can be traded, and after the market closes; a
  Manager may trade in any window.
- **A proposal** to a Club that has declared no answer is answered by its
  assistant at once. Pending proposals between two Managers wait for Phase 4.
- **The movement targets** of the Phase 3 gate (another Club the next Season,
  more than one Club in a Season, moves in the 14 days before the deadline, and
  continuity) are reported in the long run from this item and asserted at the
  gate, with scouting and budgets. Without trades the generated runs give 7.6%
  for another Club the next Season, against 19.9% ±5, and 85.1% continuity,
  against 77.1% ±8.

## Amendment, 2026-11-26: trades as built (#138)

What #138 built, and what its calibration chose, with the author's approval of
2026-11-26.

- **Where it runs.** `trade/` values and searches; `season/` checks validity and
  applies. The assistant trades once a week during a Season, before waivers, up
  to the deadline, and in two rounds between Seasons: as the Season ends, when
  the next draft's picks can be traded, and after the market. A Club whose
  Manager trades himself (`managedTrades`) is never traded by the assistant,
  and answers a proposal only by his declaration.
- **Validity** adds to the decision: a Club must still be able to dress a
  Lineup, two Goalies among them, after a trade; picks are those of the next
  three drafts; and a retained share never takes a cap hit below the league
  minimum.
- **A pick traded** is held in `pickOwners`, keyed by draft, round and original
  Club, and the draft gives the pick to its owner, recording the Club it came
  from.
- **Every move is recorded** as a transfer, trades and waiver claims alike, with
  the day and the Fixtures the Player had played that Season. The movement
  targets are folded from the Season records (D-03).
- **Calibration** chose, each an estimate in `TRADE`:
  - no Goalie is traded during a Season: with them the busiest Goalie's share
    of starts fell to 52.8%, against 59% ±5;
  - the seller takes at least 0.4 of the gain the two Clubs share, as if more
    than one buyer wanted the Player: without it contenders bought stars for
    late picks, and the first Season's weakest Club fell to 42 points;
  - a seller asks more the further the deadline is, so moves gather before it;
  - an upgrade is worth something only to a Club in the race, weighted by its
    chance of the playoffs;
  - a seller has a chance below 0.25, a buyer above 0.65, at most 4 trades a
    week and 6 a window between Seasons;
  - the margin is 0.001 of the cap, small against R-09; it is weighed again
    with scouting, before a human trades in item 11.
- **Reported, not asserted,** until the Phase 3 gate: the movement targets
  (another Club the next Season 13.9%, more than one Club in a Season 3.9%,
  14 days before the deadline 34.1%, continuity 77.4%, on the eight generated
  runs), and the share of rounds 3 and 4 who play 200 Fixtures (0.096 and 0.056
  on the generated runs, 0.055 for round 4 on the roster file), which fall a
  hair below their bands now that late picks change Clubs.
- **The web** does not mark the Manager's Club as trading itself until item 11:
  its assistant trades for it, as it already moves its farm.

## Amendment, 2026-12-11: patience before the deadline (#158)

`TRADE.patience` rises from 0.05 to 0.15: a seller asks more the further the
deadline is. On the eight generated runs the share of moves in the 14 days
before it rises from 32.6% to 45.2%, against a measured 48.5% ±15 pp.

The share of regulars who play for more than one Club in a Season stays at 4.0%,
against 9.6% ±3 pp. It is reported, as the author chose on 2026-12-11. What would
add moves broke an asserted row:

- **`sell` 0.35 and `buy` 0.55** reached 5.6%. Talent moved to the Clubs in the
  race, and the correlation of points from Season to Season rose to 0.631,
  against 0.51 ±0.12.
- **`offeredYears` 3 and `perRound` 6** added a few moves. The most-used Goalie's
  share of the first Seasons fell to 52.9%, against 59% ±5.

Most trades pay for a Player with a pick, so a trade moves one regular. Doubling
the movers is a question of what a trade is paid with, outside the calibration
of item 9.

## Amendment, 2026-12-30: trades in the application (#167)

Item 11a gives a Manager the trades the web left to the assistant. The author
chose on 2026-12-29 and 2026-12-30:

- **The Manager makes his Club's trades.** A career's Club is always in
  `managedTrades`, so the assistant never trades it. `careers.manages_trades`,
  true by default, is applied to the state on every load; a settings page hands
  the trades back to the assistant (ADR-029 amendment).
- **What he sees of another Club.** Public facts only, until a Club's own view
  of item 12: age, position, statistics this Season and the last, his role in
  his Club ranked by ice time, his contract and what of it may be kept. Never an
  attribute, a level or a potential: the role is read from ice time, not from
  `roles()`, which reads levels. His own Players show as his Roster shows them.
- **When.** Any day of the regular Season before the deadline, made before the
  next day, and in the draft, re-signing and Roster windows between Seasons. The
  window after the market comes with 11b. A Manager may check a trade before
  proposing it: the rules it breaks, by name, and the payroll it leaves.
- **The answer.** The other Club's assistant answers at once. A refusal says
  only that it declined, and there is no limit on attempts.
- **Offers to the Manager** from the assistants are left to Phase 4.

### The assistant answers by the rules of its own trades (R-09)

The assistant accepted any trade proposed to it that gained it `margin`, while
its own search trades only as a seller or a buyer, with patience and its share.
A scratch probe of R-09 played a greedy Manager for one Club: every week until
the deadline, and in every window between Seasons, it listed every trade the
assistant would accept and made the best by its own Club's view, up to four. It
is compared with the same Club left to the assistant, over four seeds, from
fourth, sixteenth and twenty-eighth place in the first Season. Points over the
assistant in the second Season:

| Answer | 4th | 16th | 28th | Mean | Trades a year |
| --- | ---: | ---: | ---: | ---: | ---: |
| `margin`, as built | +29 | +65 | +61 | +51 | 68 |
| `margin` 0.02 for every Club | +21 | +37 | +62 | +40 | 67 |
| 0.05 to answer only | +1 | +38 | +25 | +21 | 48 |
| One trade a week, a seller's patience and share, 0.02 | +2 | +27 | +10 | +13 | 20 |
| Eight a year, a seller's patience and share, 0.02 | +11 | +22 | +6 | +13 | 8 |
| **The rules of its own search, 0.02** | **+1** | **+23** | **+18** | **+14** | **27** |

As built, a Manager who knew every Player's true value gained 17 to 69 points. With the rules of its own search the Club answering gains a median 0.02
of the cap by a trade, where as built it lost 0.018; with a limit of eight a year
and no roles it lost 0.08, since the Manager kept only the most lopsided trades.

The author chose the rules of its own search, without a limit, on 2026-12-30,
for realism: trades gather before the deadline as they do between assistants.
During a Season the assistant accepts only a trade moving Players one way, for a
payment. It gives a Player only as a seller (out of the race), only the Players
it offers (`offeredYears`, no Goalie), and asks what a seller asks (`patience`)
and its `share`; it takes Players only as a buyer (in the race). Between Seasons
any Club trades anyone. It always gains `TRADE.answer`, 0.02. No Club sells on a
Season's first days, so the probe's greedy Manager made no trade in the first
seven weeks, and its median trade fell 36 days before the deadline. The page
shows each Club's stance, read from the table, and which Players a seller
offers. The rules are the same code as the assistant's own search, and only a
proposal reads them, so runs with assistants only are unchanged.

### What the simulation gained

- `tradablePicksOf`, `tradePayroll`, `tradeMarketOf` and their counterparts
  between Seasons, and `setOffseasonManagesTrades`.
- A trade during a Season that leaves a Club with one active Goalie calls up its
  farm's best, within the trade: the engine refused a Lineup without two.
- In the re-signing and Roster windows a trade may leave a Club short of a
  Lineup if it leaves it no shorter: Clubs are short there before the market.
  Elsewhere the rule stands, and relaxing it everywhere changed runs.
- A trade between Seasons drops a side's declaration in an open window that no
  longer fits, as a re-signing or a release of a Player it no longer holds; the
  assistant's stands in its place, and the Manager is told.
- The trade context says whether it is read between Seasons: a Season's first
  day has the whole of it ahead, as between Seasons.

## Amendment, 2027-01-02: one round between Seasons, and trades after the market (#169)

The assistant was to trade in two rounds between Seasons, as the Season ends
and after the market. The second never traded: `startNextSeason` ran it once the
market had closed, and `offseasonTradeViolations` refused every trade in the
phase `closed`. Every calibration since #138 was made without it.

Turning it on, with trades closed only while the market's rounds are played,
measured over ten Seasons on 2027-01-01:

| Eight generated leagues | Without | With | Band |
| --- | ---: | ---: | --- |
| Another Club the next Season | 14.7% | 16.4% | ≥ 14.9% |
| More than one Club in a Season | 4.1% | 3.9% | 9.6% ±3 |
| Moves in the 14 days before the deadline | 44.4% | 47.7% | 48.5% ±15 |
| Fewest Clubs first, in any run | 4 | 5 | ≥ 5 |
| Players aged 23 or younger, Season 10 | in band | 35.04% | ≤ 35% |
| Leaving the league aged 24-27 | in band | 0.1046 | ≤ 0.103 |
| Forward bottom third's wage, Season 10 over Season 1 | in band | 0.825 | ≥ 0.85 |
| A starter out-saves the rest by | in band | 0.0126 | ≤ 0.0115 |

On the roster file six asserted rows left their bands: the spread of points in
the tenth Season (19.7), the middle and bottom thirds of forwards' wages and the
middle third of defencemen's, the share aged 23 or younger (36.8%) and leaving
at 24-27. Club strength spread out over ten Seasons (×1.04, against ×0.83
without it): trades after the market made strong Clubs stronger.

The author chose on 2027-01-02 to leave the assistant one round between
Seasons, as the Season ends, rather than refit the league or report those rows.
The call that never traded is removed, and runs with assistants only are
unchanged. Trades are closed while the market's rounds are played and open
once it has closed, until the next Season: a Manager may propose then, and the
other Club's assistant answers as in any window between Seasons. The assistant
itself does not search in that window.
