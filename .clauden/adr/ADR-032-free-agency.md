# ADR-032 - Contracts expire, Clubs re-sign or let go, and free agents take one sealed offer

- **Status:** Accepted
- **Date:** 2026-11-12
- **Replaces:** the unsigned draw of ADR-027, which stood in for contracts
- **Amends:** ADR-023 and ADR-028 (a release moves a Player to free agency), ADR-028 (the windows between Seasons)
- **Relates to:** D-04, D-08, ADR-027, ADR-028, ADR-030, ADR-031, ADR-033, ADR-034, ADR-035, issue #121

## Context

ADR-027 sends a Player away as unsigned with a chance that falls steeply with
his role, fitted to the measured rates of leaving by ice-time third (1.3%, 5.3%
and 20.1%). The author pointed out why the real rates look so: a Player with a
small role seldom retires; his contract runs out and nobody signs him. That draw
was a stand-in until contracts exist.

The roadmap warns that an open bidding market inflates without fail. Escalating
bids push every price towards the most any Club can pay, and Clubs that can pay
most are the ones with room, which changes every Season.

The author chose on 2026-11-12:

- restricted free agency under 27, with a qualifying offer and no offer sheets;
- one sealed offer per Club within a band about the Player's ask, the Player
  choosing by money, role and Club;
- a free agent nobody signs leaves the league;
- a release becomes a buyout and a move to free agency.

## Decision

### The phase between Seasons gains two windows

The `Offseason` of ADR-028 becomes, in order:

1. **`endSeason`**: development, retirement (ADR-027, by age alone, unchanged),
   the draft order and the class. Every contract loses a year; those with none
   left expire.
2. **The draft window**, as ADR-028.
3. **The re-signing window.** Each Club declares, for each of its expiring
   Players, an offer or none. Where it declares nothing, the assistant decides.
4. **The Roster window**, as ADR-028, with releases now buyouts (ADR-031).
5. **The market window.** Each Club declares sealed offers to free agents, or the
   assistant makes them. The market resolves in rounds.
6. **`startNextSeason`**: the generated fill for any gap still open, the floor
   (ADR-031), and the new schedule.

Trades may be declared in any window (ADR-033). The simulation does not know who
is human, and when to close a window is the caller's policy (ADR-028).

### Re-signing

- **A restricted Player**, under 27 when his contract expires, stays if his Club
  makes him a qualifying offer at his ask (ADR-030), for a term his Club chooses
  within the rules. Without one he becomes unrestricted. Offer sheets from other
  Clubs are left out.
- **An unrestricted Player** accepts his Club's offer when it is at least his ask,
  unless he tests the market, a draw from his stream (D-08) whose rate is fitted
  to the measured share of Players who change Club between seasons (#122). A
  Player who tests the market goes to it with his Club's offer still standing,
  as an offer like any other.

### The market

**Who is in it**: unrestricted Players not re-signed, restricted ones without a
qualifying offer, bought-out Players, prospects whose rights expired (ADR-024),
and a pool of Players from outside the league, generated at the level of the
undrafted fill (ADR-027) and sized by the gaps the league has. The outside pool
replaces most of the fill: a Club now chooses whom it fills a gap with.

**An offer** names the Player, a cap hit between 0.9 and 1.25 times his ask, and
a term within the rules. A Club may make several, and each must fit its cap and
its wage budget (ADR-034) as if all its offers were accepted.

**The market resolves in rounds.** In each round every free agent with offers
takes the best one by his own measure:

- the money, as a share of his ask;
- the role he expects at that Club: his rank at his position among its Roster,
  by the public role of each (ADR-030);
- the Club's strength, its share of points last Season;
- a draw from his stream for the Season (D-08), so equal offers are not decided
  by Club id.

The weights are estimates, fitted in the long-run calibration. A Player's
measure reads his own ability and public facts, never a Club's scouting. Offers
not taken lapse; Clubs may make new ones in the next round, through the same
declare-or-assistant step. The market ends when a round has no offers.

**A free agent no Club signs leaves the league**, recorded as `unsigned`. A
Player with a small role has an ask near the minimum, but Clubs fill a gap with
the best Player they can see for it, so the weakest go unsigned. The rates of
leaving by ice-time third are no longer fitted: they follow from who is offered
a contract. If they miss their bands, the calibration moves how Clubs weigh age
and level against price, not a chance of leaving.

### Why prices stay put

- The ask is relative (ADR-030): it is the share paid to a role, not to what
  was paid last time.
- One sealed offer per Club per round, inside a band: no Club sees another's
  offer, so no offer is raised to beat one. The most any Player can be paid is
  1.25 times his ask.
- The cap and each Club's wage budget bound the total (ADR-031, ADR-034).

The Phase 3 gate asserts the result: the shares paid by rank stay inside their
bands over ten Seasons.

### Releases and departures

A release is a buyout (ADR-031): the Player goes to the market and leaves only
if nobody signs him. The departure reasons become `retired`, `unsigned` (in the
market and not signed) and `rights-expired` (an expired prospect no Club took);
`released` stays a move a Club makes, with its notice, not a way out of the
league.

### Every Club the same way (D-04)

The assistant's re-signing, buyouts and offers read the Club's own view of each
Player (ADR-035), its cap and its budget, and are the same function for every
Club. A Manager declares his own through the same calls.

## Options considered

**Every expiring Player unrestricted.** Simpler, but a Club could not keep the
young Players it drafted, and the draft lottery would help a weak Club for one
contract only. Restricted free agency holds talent where it was drafted, which
is a real source of differences between Clubs.

**Offer sheets for restricted Players,** with draft-pick compensation. Real but
rare, and it brings back bidding for the best young Players.

**Administered prices,** every free agent signing at his ask and choosing only by
role and Club. Inflation is impossible, but the market is flat: a Club cannot
pay more for a Player it values more.

**Open, escalating bids.** Inflates, as the roadmap warns.

**Normalising asks each summer** so the league spends a set share of the cap. Not
needed when the ask is relative, and it would hide a drift rather than prevent
it.

**A chance of leaving kept beside the market,** a Player going to Europe when his
best offer is low. A fallback if the market cannot meet the leaving targets; it
would be a parameter of the Player's measure, not a separate draw.

## Consequences

- ADR-027's unsigned draw and its fitted parameters go; retirement stays.
- The leaving targets of the Phase 2 gate, by age and by ice-time third, stay
  targets of the Phase 3 gate, now as a consequence of contracts.
- The undrafted fill of ADR-027 shrinks to the gaps the market leaves.
- A Manager's notices gain re-signings, qualifying offers, offers taken and
  lost, and buyouts.
- The `Offseason` grows two windows and a market state; ADR-014's plain-JSON
  rule holds.

## Amendment, 2026-11-12: the re-signing window before free agency (#127)

Item 3 of Phase 3 opens the re-signing window; the market of item 5 does not
exist yet. The author chose on 2026-11-12:

- **The window** is the phase `resign` between the draft and the Roster window.
  `endSeason` takes a Season off every contract; one at 0 has run out, and its
  Player stays on the Roster with the place his ask is priced from. A Club
  declares whom it re-signs and for how long (`setReSignings`); whoever it does
  not list is let go. `runReSigning` closes the window, the assistant deciding
  for every Club that declared nothing, by the same function for all (D-04).
  Violations are data: a Player whose contract has not run out, one named
  twice, a term outside 1 to the longest with his own Club.
- **The price is the ask.** A qualifying offer is the ask, and an unrestricted
  Player accepts the ask. An offer above it matters only against other Clubs,
  so it comes with the market, as does the draw by which an unrestricted Player
  tests it.
- **The assistant re-signs every expiring Player** at his ask and the term he
  draws. Whom to let go comes with the market and budgets. (From #129 it
  re-signs the best by level while they fit under the cap, ADR-031.)
- **A Player let go leaves the league as `unsigned`** until the market exists,
  and his place is a gap the Roster window and the fill close.
- **The unsigned draw of ADR-027 stays** until the market replaces it, so the
  leaving bands of the Phase 2 gate hold. Until then it may still take a Player
  whose contract runs on.
- **Notices** `reSigned` (with the term) and `letGo`. The web runs the
  assistant's re-signing after the draft until item 10 gives it a window.

Reported by `pnpm sim:season --seasons 10`, not asserted: in a generated league
the assistant keeps 81-96% of expiring restricted regulars and 80-86% of
unrestricted ones, against the measured 70% and 47% the Phase 3 gate asserts
once the market exists. Payrolls rise from 87% of the cap in Season 1 to 96% by
Season 5 as asks follow role, with the highest Club near 113%; the cap of item 4
bounds that.

## Amendment, 2026-11-13: the market as built (#130)

Item 5 of Phase 3. The market follows the decision above; what it took to make
it work, and the author's choices of 2026-11-13:

- **The windows.** `runRosterMoves` closes the Roster window and opens the
  market (phase `market`); `marketRound` resolves one round and `runMarket`
  all of them (phase `closed`). A Club declares its offers for the round with
  `setOffers`, or the assistant's (`proposedOffers`) stand: the same call for
  every Club (D-04). Violations are data: not a free agent, offered twice,
  outside the band, a term outside the rules (7 Seasons to the Club's own
  Player, 6 to another's), more offers than places in a group, over the cap, or
  a Roster that could no longer dress a Lineup.
- **Who is in it.** Those let go in the re-signing window; unrestricted Players
  testing the market, a draw at `testRate` (an estimate, 0.35), their Club's
  offer standing in the first round ahead of its other offers while its
  Roster has room; released Players after their buyout; prospects whose rights
  expired; and Players from outside the league, 1.5 times the league's open
  places, at their natural positions.
- **The outside pool** is generated at the age of a call-up and an ability up to
  0.4 above it, for Skaters; a Goalie at a call-up's depth is already an NHL
  Goalie and is not lifted. Weaker, it could not push out the bottom of a Roster
  as Players from Europe and the AHL do.
- **An ask falls 15% for every round its Player goes unsigned,** down to the
  minimum. The author chose it on 2026-11-13: without it a Player no Club can
  afford at his ask left the league, the top third of role among them.
- **The assistant** judges a Player a Season ahead (`expectedLevel`), as it
  does prospects. It re-signs the top four fifths of the league's regulars by
  role and Players up to 23, the best first while they fit (the author's choice
  of 2026-11-13; it re-signed every expiring Player before). In the market it
  offers, for each open place, the best free agent it can afford at the natural
  position the Club needs, its shortfalls to dress a Lineup first, at his ask.
- **A free agent rates an offer** by money against his ask, his role there,
  the Club's share of points and a draw (weights estimated, money 4, role 1,
  strength 0.5, draw 0.5). The best by level choose first.
- **Leaving.** A free agent from the league nobody signs leaves as `unsigned`,
  a former prospect as `rights-expired`; a Player from outside goes back. A
  release is a move with its notice, no longer a departure. The unsigned draw of
  ADR-027 is gone; the realism test of its chances goes with it, and leaving is
  asserted on the ten-Season runs of the Phase 2 gate.
- **Gaps the market leaves** take a generated fill at the natural positions the
  Club needs, its shortfalls to dress a Lineup first.

Fitted on eight generated leagues and the roster file: every leaving band by
age and by third of role is inside on the generated leagues. Until the farm
(ADR-036) a prospect takes a gap before he is ready (ADR-028 amendment), and the
targets that follows from are reported, not asserted: the share of Players aged 23 or younger, the leaving rate of those aged 23
or younger, and the median Seasons to a debut of rounds 2 to 4, on the
generated leagues and the roster file; on the roster file alone, the leaving
rates of the top and middle thirds of ice time and the share of round 4 who
play 200 Fixtures, each a hair outside; and in the tenth Season the penalties
per Club (3.04 against 3.03) and the Skaters with 40 goals or more (8.4 against
9).

## Amendment, 2026-12-11: the market refitted (#158)

After the stretched asks (ADR-030 amendment, #156) 9.2% of the top third of ice
time left the league each Season, against a measured 1.3%. Nine departures in
ten were Players whose contract ran out and whom nobody signed:

- **Their Club could not fit them.** At the stretched ask, under the cap and its
  budget, a Club let go about a third of its expiring regulars of the top third
  and two fifths of the middle third.
- **The market had no place left for them.** The outside pool was 1.5 times the
  gaps and lifted up to 0.4 above a call-up: as good as the league's own free
  agents, younger, and paid the minimum. It took the places in the first rounds,
  and the market closed after 6 to 9 rounds, with every good Player still unsigned
  shut out by `noRoom`, not by money.

The parameters, refitted in `MARKET` as the author approved on 2026-12-11:

| Parameter             | Before | After |
| --------------------- | ------ | ----- |
| `poolFactor`          | 1.5    | 0.85  |
| `poolLift`            | 0.4    | 0.3   |
| `askDecay`            | 0.85   | 0.6   |
| `reSign.regularShare` | 0.8    | 0.9   |

The levers pull against each other.

- A smaller pool, or more Players re-signed, ages the league and keeps the
  bottom third. At a pool of 0.75 and a lift of 0.2 the mean age of Season 10
  was 27.73, against at most 27.7.
- A faster fall of the ask puts more at the minimum. At 0.55 the share at the
  minimum in Season 10 was 16.6%.

These values hold every asserted row of the Phase 2 gate on both kinds of league.

**A floor under the falling ask was tried and rejected.** The ask would fall
only to 0.4 or 0.5 of the first one. It left more of the top third unsigned:
0.055 and 0.062 a Season, against 0.042 without it. A good Player needs a deep
fall to fit anywhere, and a floor keeps him out.

Over the eight generated leagues:

| Row                                         | Band                                    | Before                | After                 |
| ------------------------------------------- | --------------------------------------- | --------------------- | --------------------- |
| Leaving, aged 23 or younger / 24-27 / 28-30 | 0.044 / 0.073 / 0.074 ±0.03             | 0.110 / 0.139 / 0.138 | 0.070 / 0.087 / 0.085 |
| Leaving, aged 31-33 / 34-36                 | 0.13 ±0.04 / 0.23 ±0.06                 | 0.186 / 0.302         | 0.121 / 0.211         |
| Leaving, top / middle / bottom third        | 0.013 ±0.02 / 0.053 ±0.03 / 0.201 ±0.06 | 0.092 / 0.114 / 0.235 | 0.041 / 0.090 / 0.169 |
| Restricted / unrestricted re-signed         | 70% / 47% ±10 pp                        | 53.8 / 40.6%          | 59.4 / 47.2%          |
| Another Club the next Season                | 19.9% ±5 pp                             | 15.5%                 | 16.7%                 |
| At the minimum, Season 10                   | 9% ±5 pp                                | 15.9%                 | 14.6%                 |

Leaving by age is asserted again on the generated leagues and the roster file.
The top and middle thirds stay reported on both, as the author chose on
2026-12-11. So do restricted re-signing, 0.6 pp below its band, and the share at
the minimum, 0.6 pp above it. On the roster file the top and middle thirds are
0.047 and 0.110, and restricted and unrestricted re-signing 60.2% and 43.4%.

Moved, and left to item 9e:

- the longest run in the top 8 is 10 in one run, against at most 9;
- the fewest Clubs that finished first is 4 in one run, against at least 5.

## Amendment, 2026-12-15: a pick kept to 25 (#160)

After the market was refitted, the draft fell short of every round but round 3
in the Phase 2 gate: 0.629 / 0.216 / 0.110 / 0.056 of rounds 1 to 4 played 200
Fixtures, against 0.749 / 0.385 / 0.199 / 0.165. Of the picks of the classes of
Seasons 2 to 5, 23% of round 1 and 47-53% of rounds 2 to 4 left the league
unsigned, most of them 4 to 6 Seasons after their draft:

- **A pick's entry-level contract runs out at 22 to 24,** before he is a
  regular. Round 1 sits 1.08 below the median at his position two Seasons after
  the draft and 1.62 above it six Seasons after: he is still growing.
- **The assistant let him go.** It keeps a Player whose contract ran out only if
  he is a regular or young, and young ended at 23.
- **A better class does not help.** More room to grow for rounds 2 to 4 moved
  nothing: the picks were let go before they grew into it.

The parameters, refitted in `MARKET` as the author approved on 2026-12-15:

| Parameter             | Before | After |
| --------------------- | ------ | ----- |
| `reSign.youngUpTo`    | 23     | 25    |
| `poolLift`            | 0.3    | 0.2   |
| `reSign.regularShare` | 0.9    | 0.85  |

Kept to 25, the age by which the measured rounds have debuted, every round
reaches its band, and restricted re-signing reaches the 70% of the NHL, where a
Club keeps its restricted Players with a qualifying offer. Kept longer, they hold
places the bottom of a Roster would leave. A weaker outside pool gives those let
go a Club again, and keeping regulars to 0.85 of the league's lets the bottom
third leave.

Tried and rejected:

- `youngUpTo` 24 left round 2 at 0.257; 26 sent leaving at 28-30 out of its band.
- More unrestricted Players testing the market (`testRate` 0.5 and 0.65) sent
  more of them out of the league, and the young share above its band.
- A larger outside pool (`poolFactor` 1.0) left leaving at 24-27 at its edge.

Over the eight generated leagues:

| Row                                  | Band                                    | Before                        | After                         |
| ------------------------------------ | --------------------------------------- | ----------------------------- | ----------------------------- |
| Rounds 1 to 4, 200 Fixtures or more  | 0.749 / 0.385 ±0.12, 0.199 / 0.165 ±0.1 | 0.629 / 0.216 / 0.110 / 0.056 | 0.683 / 0.294 / 0.154 / 0.101 |
| Aged 23 or younger                   | 30% ±5 pp                               | 34.0%                         | 33.8%                         |
| Mean age, Season 10                  | 27.0 ±0.7                               | 27.56                         | 27.27                         |
| Leaving, aged 23 or younger / 24-27  | 0.044 / 0.073 ±0.03                     | 0.070 / 0.087                 | 0.036 / 0.100                 |
| Leaving, top / middle / bottom third | 0.013 ±0.02 / 0.053 ±0.03 / 0.201 ±0.06 | 0.041 / 0.090 / 0.169         | 0.049 / 0.093 / 0.144         |
| Restricted / unrestricted re-signed  | 70% / 47% ±10 pp                        | 59.4 / 47.2%                  | 68.5 / 44.0%                  |
| At the minimum, Season 10            | 9% ±5 pp                                | 14.6%                         | 14.7%                         |
| Another Club the next Season         | 19.9% ±5 pp                             | 16.7%                         | 14.7%                         |

Every round of the draft is asserted again on the generated leagues. On the
roster file the young, rounds 2 to 4 and the bottom 8 staying bottom 8 are
asserted again. Round 1 stays reported there, at 0.617 in one run, as do the
correlation of the table, 0.658, and the top 8 staying top 8, 0.597.

**Another Club the next Season** falls 0.2 pp below its band. A restricted
Player kept is one who no longer changes Club through the market; in the NHL he
changes Club by trade. It is reported with the other movement rows, which need
trades paid with Players (ADR-033).

## Amendment, 2026-12-29: the re-signing window in the application (#165)

Item 10 gives a Manager the re-signing window the web left to the assistant
since #127. The author chose on 2026-12-29:

- **The draft no longer closes it.** The draft room and leaving the draft to
  the assistant end with the phase `resign`. The Manager declares whom he keeps
  and for how long (`setReSignings`, refused with the rules named), and closes
  the window himself (`runReSigning`), which opens the Roster window. Declaring
  and closing are separate calls, as ADR-028 leaves closing to the caller, so
  that several Managers can declare before one window closes (Phase 4).
  Starting the next Season still closes a window left open, the Manager's
  declaration standing or the assistant's in its place.
- **What he decides.** Each Player whose contract ran out is kept at his ask
  for a term of 1 to the longest with his own Club, or let go. The term moves
  the price, since it decides whether the Player is restricted when it runs
  out. A restricted Player's re-signing is his qualifying offer. He is told an
  unrestricted Player may still test the market, with his offer standing in its
  first round. A price is never negotiated: an offer above the ask matters only
  against other Clubs, in the market of item 11.
- **What he sees.** For each Player, his place by role in the Season just
  played, his expired contract and the ask at every term; and the payroll the
  choice leaves for the Season ahead against the cap and the Club's budget
  (ADR-031, ADR-034), as the window counts it. The Roster window shows each
  release's buyout, and a payroll page the cap, the floor, the budget, the cap
  charged so far and projected over the regular Season, the Averaged Club
  Salary, dead money and what the Club has signed for each Season ahead. In the
  playoffs the Lineup shows what its dressed Players and dead money cost
  against the cap. Players are shown as the Roster shows them until the Club's
  own view of item 12.
- **What the assistant still does for him:** offers in the market, trades, the
  farm and waivers (item 11), the fill and the floor.
- **Notices.** A Player let go becomes a free agent, not a departure, and the
  notice says so. As the next Season starts the Club is told which of the
  Players it let go or released signed with another Club (`signedElsewhere`)
  or left the league unsigned.

## Amendment, 2027-01-02: the market in the application (#169)

Item 11b gives a Manager the market the web left to the assistant. The author
chose on 2026-12-29 and 2027-01-01:

- **He opens it.** The Roster window no longer waits for the next Season: the
  Manager closes it (`runRosterMoves`), his moves or the assistant's made, and
  the market opens. Starting the next Season still closes every window left
  open.
- **Round by round.** The page shows the round, every free agent and the
  Club's offers for it: its own if it declared them (`setOffers`), the
  assistant's otherwise, so a round can be resolved without changing anything.
  He resolves one round (`marketRound`) or leaves the rest to the assistant,
  whose offers then make every round until the market closes. After each round
  he is told what became of each offer: signed with his Club, with another, or
  still free. The league's signings so far are listed.
- **An offer** names a term up to the longest his Club may offer the Player,
  and a cap hit in steps of 5% of the ask for that term, from 90% to 125%,
  within the band and the league's minimum and maximum. The page shows the
  rules the offers break, by name, the places the Club has open in each group,
  and the payroll for the Season ahead with every offer taken, as the market
  counts it: a Player the assistant would put on the farm counts only above the
  buried allowance, so a cheap signing may lower it.
- **In the first round** a Club's offers to its own Players testing the market
  stand, whatever it declares; it may raise one, not withdraw it.
- **What he sees of a free agent.** Public facts only, until a Club's own view
  of item 12: age, position, where he comes from (a Club of the league, the
  Club whose prospect he was, or outside the league), last Season's statistics,
  his role then ranked by ice time in his Club, and what he asks for each term.
  Never an attribute, a level or a potential, and not his place by role, which
  `roles()` ranks by level for a Player who did not play.
- **Trades** wait while the market's rounds are played and open again once it
  has closed, until the next Season (ADR-033 amendment).

A Manager may offer up to 125% of an ask where the assistant offers the ask, and
money weighs most in how a free agent rates an offer: he will mostly sign whom
he wants. He pays for it with room under the cap and his budget, and chooses by
public facts. The author chose on 2027-01-01 not to probe it; R-09 records it,
watched in play.
