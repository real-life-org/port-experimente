# Polling plans: can a device hide from counts which accounts are its own?

A small study, not a design and not a norm. A device polls its relationship accounts at the mediator by itself. Today
every run asks every account, so the operator counts the same number of polls for all accounts of one phone, and
[linking by these counts works](../wecken-zaehlung/README.md). Can another polling plan prevent that, and what does it
cost?

**Counts only.** The operator studied here sees how often each account was polled on each day, nothing finer. Exact
times and network addresses are a named limit. This study says nothing about them, and "not linked" below never means
that an operator who uses them could not link.

## The plans

| Plan | Rule |
|---|---|
| today | every run asks every account |
| A | every run asks a random part of the accounts, drawn anew per run and account |
| B | a fixed number of polls a day per account, due at the same times for all; a run makes every poll that is due, several at once if several are overdue |
| C | B and A together: the same fixed number, but each account's due times are its own, drawn anew every day |

**After an outage** (B, C): what is still open at midnight is dropped. After a week off, the first run makes only the
polls due since midnight. The other rule, making up all missed polls later, makes the totals over a long period equal
but hides nothing from daily counts: the operator reads the on-time polls back out of them exactly (`makeUpLater`,
`readBack`, tested). **Opening the app** counts as one more run of the plan, or asks all accounts on top.

## The phone

Assumptions, not measurements (`LIFE` in `device.ts`). Runs fall into quarter hours; each phone is granted a run in
30, 50, 70 or 90 % of them and opens the app 4 or 15 times a day on average. 40 % of phones are switched off every
night, from between 21:00 and 24:00 until between 6:00 and 8:15. Whole days off begin with chance 1.5 % a day and go
on with chance 50 % (about 3 % of days). A run leaves an account out with chance 2 %. One phone per person.

## The operator

It knows the plan, all rates and habits, and how the days off follow each other, and weighs every hidden course of the
days (`evidence` in `attack.ts`). It never sees the truth. Everything is an exact posterior; there is no sampler, so
nothing has to mix. The price is small worlds:

- *Small world*: 6 phones with 3 accounts each. The operator knows that everyone has three and weighs every split of
  the 18 accounts. Measured: whether its forced choice of a partner is right for an account, and how many true pairs
  it links at 0.95.
- *One partner among 299*: one account has exactly one partner among 299 others, the rest are on phones of their own.
  Measured: whether the forced choice hits it, and whether it is linked at 0.95. With more accounts per phone the
  operator would have more to go on.

**Fixed before any number was computed** (`finding` in `study.ts`), and per measure, not per row, because the measures
answer different questions: a weak hint can make the forced choice better than chance without making any pair certain.
100 worlds each; the band is three standard errors of the mean over the worlds, at least 3 points.

- *linked*: above chance by more than the band;
- *not linked*: even the upper end of the band is at most 5 points above chance (5 points, because below that a guess
  is wrong for almost every account the operator applies it to);
- *undetermined*: anything else, or a world without a basis.

Every statement holds for the time observed, 4 or 16 weeks.

## Checks

| Check | Mutation or counter-run |
|---|---|
| Counter-test: with today's plan the linking is found by all four measures | — |
| The operator's probabilities come true under every plan (mean of (q − y)² equals mean of q(1 − q)), for mixed phones and for phones that all run alike | an operator that believes in another plan, or in phones that are never off at night, is caught |
| The stated law of a day equals the drawn days, for every plan, with and without nights off | — |
| The subset sum equals every split written out; equal counts leave every pair at chance | — |
| What a phone can do never has chance 0, however rare: days made by hand and extreme draws, for every plan; tiny products and the capped openings | a cut-off for small chances, products without logarithms, and a rounded rest each turn it red |
| Any observation, impossible ones too, gives finite numbers or no verdict, up to `finding`; an account that is impossible alone makes its whole world so | without that check it turns red |
| Runs are counted by run, also with two in a quarter hour and several overdue polls in one run | counting quarter hours turns it red |
| Impossible counts leave no verdict; the three outcomes; one world without a basis makes the measure undetermined | `noBand` |
| Making up later is read back exactly | — |

Regenerate the tables with `ABRUF_REPORT=<part> pnpm exec vitest run tests/abruf-zeitplan-report.test.ts`: the parts
`cost` and `0` to `37` in any order or side by side, then `write`.

## Results: linking

<!-- plans:start -->
| plan | observed | small world: forced choice right (chance 12 %) | small world: true pairs linked at 0.95 | one partner among 299: forced choice right (chance 0.3 %) | one partner among 299: linked at 0.95 |
|---|---|---:|---:|---:|---:|
| today: every run asks every account | 4 weeks | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** |
| today: every run asks every account | 16 weeks | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** |
| A: each run asks a random half of the accounts | 4 weeks | 99 % ±3.0 **linked** | 96 % ±3.0 **linked** | 62 % ±14.6 **linked** | 33 % ±14.2 **linked** |
| A: each run asks a random half of the accounts | 16 weeks | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 99 % ±3.0 **linked** | 97 % ±5.1 **linked** |
| A: each run asks a random eighth of the accounts | 4 weeks | 86 % ±4.6 **linked** | 60 % ±8.1 **linked** | 36 % ±14.5 **linked** | 17 % ±11.3 **linked** |
| A: each run asks a random eighth of the accounts | 16 weeks | 100 % ±3.0 **linked** | 99 % ±3.0 **linked** | 83 % ±11.3 **linked** | 72 % ±13.5 **linked** |
| A: each run asks a random 32nd of the accounts | 4 weeks | 61 % ±5.4 **linked** | 17 % ±5.0 **linked** | 7.0 % ±7.7 **undetermined** | 0 % ±3.0 **not linked** |
| A: each run asks a random 32nd of the accounts | 16 weeks | 91 % ±4.3 **linked** | 71 % ±8.1 **linked** | 38 % ±14.6 **linked** | 10 % ±9.0 **linked** |
| B: 24 a day per account, same times for all | 4 weeks | 97 % ±3.0 **linked** | 96 % ±3.5 **linked** | 87 % ±9.8 **linked** | 86 % ±10.5 **linked** |
| B: 24 a day per account, same times for all | 16 weeks | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** |
| B: 8 a day per account, same times for all | 4 weeks | 86 % ±5.4 **linked** | 79 % ±7.0 **linked** | 63 % ±13.5 **linked** | 57 % ±14.9 **linked** |
| B: 8 a day per account, same times for all | 16 weeks | 99 % ±3.0 **linked** | 98 % ±3.0 **linked** | 95 % ±6.0 **linked** | 94 % ±7.2 **linked** |
| C: 24 a day per account, at its own random times | 4 weeks | 94 % ±3.0 **linked** | 78 % ±6.9 **linked** | 41 % ±14.6 **linked** | 22 % ±12.5 **linked** |
| C: 24 a day per account, at its own random times | 16 weeks | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 98 % ±4.2 **linked** | 94 % ±7.2 **linked** |
| C: 8 a day per account, at its own random times | 4 weeks | 77 % ±5.4 **linked** | 49 % ±7.6 **linked** | 29 % ±13.6 **linked** | 24 % ±12.9 **linked** |
| C: 8 a day per account, at its own random times | 16 weeks | 99 % ±3.0 **linked** | 98 % ±3.0 **linked** | 88 % ±9.9 **linked** | 78 % ±12.5 **linked** |
| C: 2 a day per account, at its own random times | 4 weeks | 65 % ±6.3 **linked** | 39 % ±6.9 **linked** | 26 % ±12.6 **linked** | 16 % ±11.1 **linked** |
| C: 2 a day per account, at its own random times | 16 weeks | 95 % ±3.0 **linked** | 90 % ±5.1 **linked** | 80 % ±11.9 **linked** | 63 % ±14.6 **linked** |
| A, an eighth, but opening the app asks all | 4 weeks | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 83 % ±11.3 **linked** | 71 % ±13.7 **linked** |
| A, an eighth, but opening the app asks all | 16 weeks | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** |
| C, 8 a day, but opening the app asks all | 4 weeks | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** |
| C, 8 a day, but opening the app asks all | 16 weeks | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** | 100 % ±3.0 **linked** |
<!-- plans:end -->

Reading:

These statements hold for the plans in the table, under the assumed rates and habits, and for nothing beyond them.

- **After 16 weeks** every plan in the table is above chance in all four measures, but not equally. Forced choice right
  in the small world (chance 12 %): 91 % under A with a 32nd, 95 to 100 % under the others. Among 299 (chance 0.3 %):
  38 % under A with a 32nd, 80 % under C with 2 a day, 83 to 100 % under the others. Linked at 0.95 among 299: 10 %
  under A with a 32nd, 63 to 100 % under the others. Under A with a 32nd most accounts are therefore not found in the
  crowd.
- **After 4 weeks** the forced choice in the small world is right for 61 to 100 %. The weakest signal is A with a 32nd, about 2 polls a
  day per account: 61 % in the small world, no pair linked among 299, the forced choice there undetermined. C with 8 a
  day: 77 % and 29 %. Today's plan: 100 % in every measure.
- C hides more than B at the same number of polls: with the same due times for all, a day cut short shortens every
  account of the phone by the same number.
- **Opening the app must not ask all accounts at once.** If it does, A and C are nearly back at today's plan: after 4
  weeks 100 % in the small world, among 299 83 % (A) and 100 % (C).

### Which shared cause gives the accounts away

<!-- lives:start -->
| plan | observed | small world: forced choice right (chance 12 %) | small world: true pairs linked at 0.95 | one partner among 299: forced choice right (chance 0.3 %) | one partner among 299: linked at 0.95 |
|---|---|---:|---:|---:|---:|
| A, an eighth: no whole days off | 4 weeks | 68 % ±5.8 **linked** | 26 % ±5.5 **linked** | 2.0 % ±4.2 **undetermined** | 0 % ±3.0 **not linked** |
| A, an eighth: no whole days off | 16 weeks | 86 % ±4.2 **linked** | 53 % ±7.8 **linked** | 11 % ±9.4 **linked** | 0 % ±3.0 **not linked** |
| A, an eighth: no nights off | 4 weeks | 84 % ±5.0 **linked** | 59 % ±7.9 **linked** | 31 % ±13.9 **linked** | 20 % ±12.1 **linked** |
| A, an eighth: no nights off | 16 weeks | 99 % ±3.0 **linked** | 98 % ±3.0 **linked** | 80 % ±12.1 **linked** | 78 % ±12.5 **linked** |
| A, an eighth: neither | 4 weeks | 67 % ±5.9 **linked** | 25 % ±4.7 **linked** | 6.0 % ±7.2 **undetermined** | 0 % ±3.0 **not linked** |
| A, an eighth: neither | 16 weeks | 81 % ±4.9 **linked** | 52 % ±7.7 **linked** | 10 % ±9.0 **linked** | 0 % ±3.0 **not linked** |
| A, an eighth: neither, and all phones alike | 4 weeks | 19 % ±3.3 **linked** | 0 % ±3.0 **not linked** | 2.0 % ±4.2 **undetermined** | 0 % ±3.0 **not linked** |
| A, an eighth: neither, and all phones alike | 16 weeks | 30 % ±4.8 **linked** | 0 % ±3.0 **not linked** | 1.0 % ±3.0 **not linked** | 0 % ±3.0 **not linked** |
| C, 8 a day: no whole days off | 4 weeks | 53 % ±5.5 **linked** | 5.5 % ±3.0 **linked** | 7.8 % ±7.7 **undetermined** | 0 % ±3.0 **not linked** |
| C, 8 a day: no whole days off | 16 weeks | 83 % ±4.6 **linked** | 43 % ±6.9 **linked** | 15 % ±10.8 **linked** | 0 % ±3.0 **not linked** |
| C, 8 a day: no nights off | 4 weeks | 68 % ±5.9 **linked** | 39 % ±6.0 **linked** | 26 % ±12.7 **linked** | 14 % ±10.5 **linked** |
| C, 8 a day: no nights off | 16 weeks | 98 % ±3.0 **linked** | 96 % ±3.3 **linked** | 84 % ±10.7 **linked** | 77 % ±12.7 **linked** |
| C, 8 a day: neither | 4 weeks | 35 % ±4.7 **linked** | 0.7 % ±3.0 **not linked** | 1.3 % ±3.0 **not linked** | 0 % ±3.0 **not linked** |
| C, 8 a day: neither | 16 weeks | 64 % ±5.6 **linked** | 21 % ±5.5 **linked** | 11 % ±9.1 **linked** | 0 % ±3.0 **not linked** |
| C, 8 a day: neither, and all phones alike | 4 weeks | 27 % ±4.1 **linked** | 0 % ±3.0 **not linked** | 0.3 % ±3.0 **not linked** | 0 % ±3.0 **not linked** |
| C, 8 a day: neither, and all phones alike | 16 weeks | 48 % ±5.3 **linked** | 0.6 % ±3.0 **not linked** | 8.0 % ±8.2 **undetermined** | 0 % ±3.0 **not linked** |
<!-- lives:end -->

Reading:

- **Whole days off are what singles out a partner in a crowd.** Without them no pair among 299 is linked at 0.95 under
  the two plans tried, not even after 16 weeks; with them 72 % (A) and 78 % (C) are. On such a day every account of the phone counts zero, and
  none of the plans here changes that: a phone that is off cannot poll. Nights off add less.
- **Even without any outage the small world is not hidden.** Under A each phone keeps its own level, because the system
  grants each a different share of runs; with all phones alike 30 % remain after 16 weeks (chance 12 %), from days with
  more or fewer runs. Under C 64 % remain, 48 % with all phones alike: where the last run of a day comes early, polls
  due after it are missing in all accounts.

## Results: cost

Delay runs from the arrival of a message at any minute, phone on or off, to the next poll of its account; outages are
in it for every plan, today's too. It does not depend on the number of accounts. Bytes per poll with nothing waiting,
not measured here: 883 with a valid token, 5351 with a full sign-in, plain HTTP without radio or TLS
([trust-protocol, `binding/README.md`](https://github.com/real-life-org/trust-protocol/blob/main/binding/README.md)).

<!-- cost:start -->
| plan | delay, median | delay, 95th percentile | within 15 min | within 60 min | polls per account and day | 10 accounts: polls / runs with a poll a day | 300 accounts: polls / runs with a poll a day | 300 accounts, MB a day: valid token / full sign-in each time |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| today: every run asks every account | 15 min | 7.9 h | 51 % | 79 % | 53.9 | 539 / 55 | 16175 / 55 | 14.3 / 86.5 |
| A: each run asks a random half of the accounts | 38 min | 8.8 h | 27 % | 63 % | 27.0 | 270 / 55 | 8090 / 55 | 7.1 / 43.3 |
| A: each run asks a random eighth of the accounts | 2.7 h | 17.4 h | 6.9 % | 24 % | 6.8 | 68 / 40 | 2026 / 55 | 1.8 / 10.8 |
| A: each run asks a random 32nd of the accounts | 10.7 h | 58.9 h | 1.6 % | 6.7 % | 1.7 | 17 / 15 | 504 / 55 | 0.45 / 2.7 |
| B: 24 a day per account, same times for all | 39 min | 8.1 h | 20 % | 72 % | 22.4 | 224 / 19 | 6728 / 19 | 5.9 / 36.0 |
| B: 8 a day per account, same times for all | 1.8 h | 9.3 h | 7.1 % | 29 % | 7.5 | 75 / 7 | 2251 / 7 | 2.0 / 12.0 |
| C: 24 a day per account, at its own random times | 60 min | 8.7 h | 16 % | 50 % | 22.5 | 225 / 47 | 6744 / 49 | 6.0 / 36.1 |
| C: 8 a day per account, at its own random times | 2.5 h | 11.6 h | 6.4 % | 24 % | 7.5 | 75 / 33 | 2247 / 49 | 2.0 / 12.0 |
| C: 2 a day per account, at its own random times | 7.7 h | 25.8 h | 2.0 % | 7.8 % | 1.9 | 19 / 13 | 562 / 49 | 0.50 / 3.0 |
| A, an eighth, but opening the app asks all | 78 min | 11.0 h | 14 % | 43 % | 15.0 | 150 / 43 | 4515 / 55 | 4.0 / 24.2 |
| C, 8 a day, but opening the app asks all | 73 min | 9.2 h | 14 % | 44 % | 16.9 | 169 / 40 | 5083 / 55 | 4.5 / 27.2 |
<!-- cost:end -->

Reading: fewer polls cost delay and save traffic. Today half of the messages are seen within about a quarter of an hour;
with 8 polls a day per account it takes about two hours, with 2 a day about eight. The plan with the weakest signal is
also the slowest, and after 16 weeks it still links: 91 % in the small world, 38 % among
299. Runs are counted one by one, also where two share a quarter hour.

## Limits

- Counts per day only. Exact times and network addresses are outside this study. An operator that counts in shorter
  windows sees at least as much as this one.
- An operator that keeps only totals over the whole time sees less than this one; that case is not computed.
- All rates and habits are assumptions, and the operator is told them exactly (worst case). How often real phones are
  off for a whole day matters most. The granted share of runs is constant per phone and takes one of four values.
- Small worlds: 3 accounts per phone, or 2 of one phone among 299. The number of people is the operator's obstacle; more
  accounts per phone help it.
- One phone per person. A second phone that keeps polling on a day off would hide that day from the counts; not
  studied. Neither is anyone else polling in the phone's place, or opening the app within the day's fixed number.
- Polls left out of a run are not drawn for B and C: the next run would make them up, so the day's count stays the same
  unless it was the last run. The delays of B and C are therefore slightly too low: 2 % of polls would come one run
  later, about half an hour, which is under a minute on average.
