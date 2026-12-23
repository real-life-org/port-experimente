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
| The operator's probabilities come true under every plan (mean of (q − y)² equals mean of q(1 − q)), for mixed phones and for phones that all run alike | an operator that believes in another plan, or in fewer days off, is caught |
| The stated law of a day equals the drawn days, for every plan, with and without nights off | — |
| The subset sum equals every split written out; equal counts leave every pair at chance | — |
| Impossible counts leave no verdict; the three outcomes; one world without a basis makes the measure undetermined | `noBand` |
| Making up later is read back exactly | — |

Regenerate the tables with `ABRUF_REPORT=<part> pnpm exec vitest run tests/abruf-zeitplan-report.test.ts`: the parts
`cost` and `0` to `37` in any order or side by side, then `write`.

## Results: linking

<!-- plans:start -->
<!-- plans:end -->

### Which shared cause gives the accounts away

<!-- lives:start -->
<!-- lives:end -->

## Results: cost

<!-- cost:start -->
<!-- cost:end -->
