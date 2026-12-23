# Linking by counts, and rights per contact

A small study, not a design and not a norm. It answers two questions about one-time wake tokens, and runs the first
one for polling by the device as well. It builds no gateway service and no library type.

## Why

Under study is a way to wake a phone without a relationship handle: each person has one wake target at a push gateway;
contacts hold single-use tokens for it and redeem one after they deposit a message at the person's mediator. The
protocol gives the gateway no relationship, no contact and no account.

The principle this has to keep: an operator of a service cannot tell, from what the protocol gives it, which
relationships belong to the same person. What it can infer from network addresses and times is a named limit, not a
breach. What was open is whether mere counts over a period are enough. An operator that runs both the mediator and the
gateway can count deposits per relationship account and redemptions per wake target, with every time stamp and
address thrown away. In closed toy worlds that already links accounts (deposits 1, 1, 3, 3 against redemptions 2, 6
leave one assignment). Whether it does under realistic conditions was not known.

The same can happen without any gateway: a device polls all of its accounts in each run, so the mediator counts about
the same number of polls for every account of one device (polls 7, 7, 11, 11 leave one of three pairings).

1. **Linking by counts.** How well does a shared operator link accounts to the same person from counts alone, for wake
   tokens and for polling?
2. **Rights per contact.** How many different valid wake rights does a contact actually hold, given the numbering
   `n = HMAC(k, "nr" ‖ b ‖ day ‖ i)`, at most s = 3 per relationship and day?

## Part 1: the model

| File | Role |
|---|---|
| `rng.ts` | seeded random source and distributions |
| `world.ts` | the world generator: truth and observation, handed out separately; account and target labels shuffled |
| `attack.ts` | the attacker: gets the observation and declared rates, never the truth |
| `oracle.ts` | the oracle: gets the truth only from the generator and judges the attacker's verdict against it and against the reference |
| `study.ts` | parameters, runs over seeds, the tables below |
| `checks.ts` | the checks (a) to (d) and part 2 |

**The world.** P people, each with k relationship accounts (fixed or uneven, lognormal around 8, at most 60). Each
account gets a deposit rate (lognormal, median one a week: most contacts quiet, a few busy).

- *Wake tokens.* Over four weeks, per account: deposits (Poisson); of these a share are human acts that may wake (the
  rest is technical post such as receipts); a human act redeems a token only if the contact holds one (supply). Rare
  redemptions with no deposit (abuse), and contacts whose mailbox sits at another mediator: the gateway sees their
  redemptions, the shared mediator not their deposits. The operator counts every redemption; a gateway that checks
  for double spends holds that count anyway, so throttling of calls hides nothing from it (`merge` models an
  operator that keeps only calls).
- *Polling.* Over 28 days, per device: runs on opening the app (lognormal around 8 a day), or periodic background
  runs as often as the OS grants (a device-specific share of 96 a day) plus the opens. Some runs fail as a whole;
  in a good run each account is left out with a small chance (partial abort). Some people have a second device that
  polls the same accounts.
- *Reference.* The same verdict judged against a random relabelling of the truth with the same group sizes. An
  attacker that learned nothing scores the same against both.

**What the operator sees.** Only counts: deposits per account and redemptions per wake target (optionally per week),
or polls per account. No times, no addresses, no sizes, no order.

**The attacker** is told the true rates of the world (worst case) and computes, for every pair of accounts, its
probability that both belong to the same person.

- Small worlds: exact. `enumerateWake` counts assignments of accounts to targets that fit the counts (no target with
  more redemptions than its accounts had deposits, up to a stated number from an unseen source); `enumeratePoll`
  counts groupings into devices of known sizes with equal counts; `posteriorWake` weighs every assignment by the
  likelihood of the model below.
- Large worlds, wake: posterior sampling over assignments of accounts to targets; each target's count is
  Binomial(deposits of its accounts, wake chance) plus Poisson(unseen redemptions). Gibbs steps and swaps, four chains
  of equal weight. Where the model rules states out (closed worlds), replica exchange over a ladder of penalties helps
  the search; only draws that are possible under the declared model are counted (`WakeTally`), and a chain without
  one leaves no verdict. On small worlds it agrees with `posteriorWake` within 0.08 per pair (checked).
- Large worlds, polling: posterior sampling over groupings (Dirichlet-process mixture): accounts of one device
  share a mean count and differ only by left-out polls.

**Three states**, decided in one place (`claimOf`). Each verdict states its basis. *Certain* (exact enumeration,
every fitting assignment counted): a pair is linked at 1, excluded at 0. *Probable* (the exact posterior or a
sampler): linked from 0.95, never excluded, because a pair a sampler never drew together is not shown to be apart.
*None* (nothing fits the counts, or the enumeration is over its limit): every pair undetermined, with the reason.
Otherwise a pair is *undetermined*. The attacker also makes a forced choice: for each account, the one partner it
thinks most likely.

**The mixing check**, a fixed condition for every sampled row. In each world the attacker runs three times: twice from
its own start with different random numbers, once with its chains begun at the true assignment. Chains that mixed have
forgotten where they began, so the third run must score like the first two. The bound comes from the two like runs
alone: s is the spread of one run, m the number of worlds, and the bound is 3 · s · √(1.5 / m), three standard errors
of the gap. A bound above 5 points settles nothing. Two quantities must pass, the forced choice and the share of
linked pairs; if either fails, the whole row is undetermined. The run begun at the truth never enters a result. Two
notes: a first look at two closed worlds came before this rule was fixed, so for those rows it was not set blind; and
with 2 to 8 worlds the spread is itself roughly known, so a borderline failure is weak evidence. A pass means
agreement within this check and no more: it compares means over worlds, so opposite gaps in two worlds can cancel, and
the bound is an estimate, not a hard limit on the gap.

**What the oracle reports**, each against the truth and, in brackets, against the reference:

- *linked, right*: share of the truly linked pairs the attacker called linked;
- *linked, wrong*: share of the pairs called linked that are not;
- *excluded, wrong*: share of the truly linked pairs the attacker called excluded (only certain verdicts can exclude);
- *accounts covered*: share of accounts with at least one pair called linked;
- *forced choice right*: share of accounts (with a true partner) whose chosen partner is a true one. This is the
  plainest measure of how much the counts carry; chance is about (k − 1) / (number of accounts − 1).

### Checks

| | Check | Holds |
|---|---|---|
| (a) | The worked examples: 1,1,3,3 against 2,6 → 1 of 16; 1,1,3,3 against 4,4 → 4; 2,2,2,2 against 4,4 → 6; 1,1,4,4 against 2,7 → 1, with one unseen redemption allowed → 5; 1,1,4,4 against 1,1 → 14; polls 7,7,11,11 → 1 of 3 pairings (the equal pairs), 7,7,7,7 → 3 | `checkExamples` |
| (b) | Deliberately wrong variant: the token carries a per-contact serial that is the relationship's handle at the mediator. Linked nearly completely (at least 90 % of true pairs, at most 2 % of links wrong, forced choice at least 80 points above the reference) | `checkLeak` |
| (c) | All counts equal (wake and polling): forced choice within 10 points of the reference, no true pair linked | `checkEqual` |
| (d) | A mutant attacker that sees the truth, and a mutant oracle that takes the attacker's guesses as the truth: each turns (c) red | `tests/wecken-zaehlung-mutations.test.ts` |
| | The wake sampler agrees with the exact posterior on small worlds | `checkSampler` |
| | Only possible draws are counted: an impossible one changes neither counts nor pairs; no possible draw, or a chain without one, gives no verdict; on small closed worlds the counted draws follow the exact posterior. Mutation `countImpossible` turns it red | `checkDraws` |
| | A row whose chains remember their start (forced choice or linked pairs), or whose check has no basis or is too coarse, is undetermined. Tested with chains that never move. Mutation `ignoreStart` turns it red | `checkMixing` |
| | Evidence missing gives undetermined: no assignment fits (1,1 against 5,5; polls 1,2,30,40), over the enumeration limit, a pair the sampler never drew together. Mutations `zeroIsExcluded` and `sampledIsCertain` turn it red | `checkUndetermined` |
| | Part 2 without the gateway key: every count is undetermined, never 0. Mutation `unopenedIsRefused` turns it red | `checkRightsWithoutKey` |

## Part 2: the model

`rights.ts`. A wake target (z, generation, key k); tokens `v ‖ z ‖ gen ‖ week ‖ n ‖ mac`, fixed length, with
`n = HMAC(k, "nr" ‖ b ‖ day ‖ i)` (or random numbers, the counter-run) and `mac = HMAC(k, …)`; valid to the end of the
week two weeks after the week of issue. Each token is sealed to the gateway with a fresh ephemeral X25519 key, HKDF and
AES-256-GCM (the shape of HPKE base mode; what matters is that every sealing is fresh).

The oracle opens what the contact holds with the gateway's private key and checks version, generation and mac as the
gateway would. It keeps, per issue step and per day, the **set** of numbers it opened; the checks compare these sets
exactly (equal for parallel issue and resends, disjoint for other days, other `b` and random numbers, what the
contact holds equal to their union). Counts in the table are the sizes of these sets. Without the gateway key it
cannot open anything, and every set is undetermined, not empty. The bound it compares with is the sketch's promise: s times the
days with issuance to this contact whose tokens are still valid. It never asks the issuer what it issued.

Cases: two devices issue on the same day; the same rights are sent again; traffic on the next day and every day for
three weeks; two separate encounters under different relationship secrets b, later merged; a device with an older
state (has not seen the merge; still on the old key generation).

**Can the contact tell a resend from new rights?** No. Every sealing is fresh, so the six sealed tokens of a resend are
six different byte strings, and the contact cannot read the number or the expiry inside. It holds six where the
gateway accepts three. Checked in `checkRights`.

## Results

Numbers, not passed or failed. Each row gives its number of seeds, how many of them gave no verdict (with the reason),
the attacker's method and budget (chains × sweeps), how many of its draws were possible under the model, and the
mixing check in percent. Regenerate with
`ZAEHLUNG_REPORT=all pnpm exec vitest run tests/wecken-zaehlung-report.test.ts` (hours), or in parts side by side:
first `frame`, then `weeks`, `wake0` to `wake11`, `poll0` to `poll8`.

Each cell: against the truth, and in brackets against the reference. "—" means the share has no basis (nothing to
divide by, e.g. no pair called linked, so no share of wrong links); it is never written as 0 %. "[k of m]" means only
k of the m seeds with a verdict could give that share, and the mean is over those k. Where the two agree, the counts carried nothing
the attacker could use.

### Wake tokens: deposits per account against redemptions per wake target

<!-- wake:start -->
| variant | seeds (undetermined) | attacker | possible draws | mixing check, own / true start (bound): forced choice; linked, right | accounts | linked, right | linked, wrong | excluded, wrong | accounts covered | forced choice right |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| default: 40 people, about 8 accounts each (uneven), one count per account and target over 4 weeks | 8 (0) | sampler 4×600 | 6400 of 6400 | 4.5 / 4.3 (±1.4); 0.0 / 0.0 (±0.0) | 321 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 4 % (5 %) |
| the same, counted per week (4 windows) | 8 (0) | sampler 4×600 | 6400 of 6400 | 3.9 / 4.4 (±2.1); 0.0 / 0.0 (±0.0) | 317 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 5 % (4 %) |
| every human act finds a token (supply 1) | 8 (0) | sampler 4×600 | 6400 of 6400 | 3.9 / 3.4 (±1.7); 0.0 / 0.0 (±0.0) | 332 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 4 % (4 %) |
| nothing unseen: no abuse, no contacts at other mediators | 8 (0) | sampler 4×600 | 6400 of 6400 | 3.7 / 4.4 (±0.7); 0.0 / 0.0 (±0.0) | 409 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 3 % (4 %) |
| closed: every deposit wakes, nothing unseen (1) | 4 (4: chains do not mix (forced choice)) | sampler 4×6000 | 29806 of 32000 | 4.1 / 7.3 (±0.5); 0.0 / 0.0 (±0.0) | 435 | — | — | — | — | — |
| closed, per week (1) | 2 (2: chains do not mix (forced choice); chains do not mix (linked pairs)) | sampler 4×3000 | 6169 of 8000 | 4.1 / 41.7 (±1.4); 0.0 / 0.7 (±0.0) | 461 | — | — | — | — | — |
| 2 accounts each | 8 (0) | sampler 4×600 | 6400 of 6400 | 1.4 / 0.4 (±2.2); 0.0 / 0.0 (±0.0) | 64 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 1.0 % (1 %) |
| 5 people | 64 (64: chains do not mix (linked pairs)) | sampler 4×600 | 51200 of 51200 | 29.0 / 29.0 (±2.6); 0.1 / 0.1 (±0.0) | 45 | — | — | — | — | — |
| 2 people with 2 accounts, closed (exact) | 40 (0) | exact posterior | exact | not needed | 4 | 69 % (24 %) | 0 % (64 %) [33 of 40] | 0 % (0 %) | 69 % (69 %) | 86 % (33 %) |
| 2 people with 2 accounts, default rates (exact) | 40 (0) | exact posterior | exact | not needed | 3 | 0 % (0 %) [32 of 40] | — | 0 % (0 %) [32 of 40] | 0 % (0 %) [39 of 40] | 54 % (41 %) [32 of 40] |
| 160 people | 2 (0) | sampler 2×300 | 400 of 400 | 1.0 / 1.2 (±0.5); 0.0 / 0.0 (±0.0) | 1261 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 1.0 % (2 %) |
| wrong variant: the token names the relationship handle | 8 (0) | sampler 4×600 | 6400 of 6400 | 72.1 / 72.0 (±0.5); 51.3 / 51.3 (±0.0) | 321 | 51 % (2 %) | 0 % (96 %) | 0 % (0 %) | 70 % (70 %) | 72 % (4 %) |
<!-- wake:end -->

Reading. Every statement holds for the observation time it names:

- **Usual rates, 4 weeks, 40 people: practically no linkage found.** Most contacts quiet, half of the post technical,
  some contacts without a token, a few unseen redemptions. No pair reaches 0.95, the forced choice is at the reference
  (4 % against 5 %), and the mixing check passes. The same holds counted per week, with every human act waking, with
  nothing unseen, with 2 accounts each, and with 160 people (2 seeds, smaller budget).
- **5 people, usual rates, 4 weeks: undetermined.** The forced choice agrees between the starts (29 %), the very small
  share of linked pairs does not.
- **Closed worlds with 40 people (1): undetermined.** Every deposit wakes and nothing is unseen, so sums must match
  exactly and almost every assignment is impossible. Chains find possible assignments, but not the ones near the
  truth, and do not travel between them: begun at the truth they score higher (per week 42 % against 4 %). An
  operator with a better search may link here; this study cannot say how much. An earlier version counted
  impossible draws in these rows: its penalty for impossible states was flat, with no direction towards possible ones,
  and its chains froze between them.
- Very small closed worlds do link (exact): two people with two accounts each, 4 weeks: 69 % of true pairs linked with
  none wrong, forced choice 86 % against 33 %. With the default rates the same small world gives no link (54 % against
  41 %, over the 32 of 40 seeds in which some account still has a partner after contacts at other mediators are
  removed).
- The wrong variant (token names the relationship handle) links the accounts that redeemed: 51 % of true pairs with
  none wrong, forced choice 72 % against 4 %; the rest are accounts that never redeemed. With every
  human act waking and busier contacts (`checkLeak`) it is above 90 %.

### Longer observation, small worlds, exact

Four weeks is a choice, not a limit on the operator. In worlds small enough to weigh every assignment (3 people with 3
accounts each, 60 seeds) no sampler and no mixing check is needed.

<!-- weeks:start -->
| 3 people with 3 accounts each, exact posterior | weeks observed | count windows | linked, right | linked, wrong | forced choice right |
|---|---:|---:|---:|---:|---:|
| usual rates, counted per week | 1 | 1 | 0 % (0 %) | — | 24 % (25 %) |
| usual rates, counted per week | 2 | 2 | 0 % (0 %) | 100 % (100 %) [1 of 60] | 30 % (24 %) |
| usual rates, counted per week | 4 | 4 | 2 % (2 %) | 50 % (63 %) [8 of 60] | 33 % (28 %) |
| usual rates, counted per week | 8 | 8 | 2 % (0.8 %) | 14 % (57 %) [7 of 60] | 41 % (24 %) |
| usual rates, counted per week | 16 | 16 | 11 % (4 %) | 18 % (74 %) [30 of 60] | 61 % (29 %) |
| usual rates, counted per week | 32 | 32 | 15 % (5 %) | 22 % (76 %) [40 of 60] | 61 % (33 %) |
| usual rates, one count for the whole time | 2 | 1 | 1.0 % (0 %) | 0 % (100 %) [2 of 60] | 28 % (24 %) |
| usual rates, one count for the whole time | 4 | 1 | 0.9 % (0.6 %) [59 of 60] | 0 % (33 %) [3 of 60] | 30 % (26 %) [59 of 60] |
| usual rates, one count for the whole time | 8 | 1 | 0.4 % (0.3 %) | 60 % (80 %) [5 of 60] | 31 % (25 %) |
| usual rates, one count for the whole time | 16 | 1 | 4 % (4 %) | 67 % (70 %) [6 of 60] | 33 % (26 %) |
| usual rates, one count for the whole time | 32 | 1 | 2 % (2 %) [59 of 60] | 70 % (80 %) [9 of 60] | 28 % (33 %) [59 of 60] |
| usual rates, nothing unseen, counted per week | 1 | 1 | 0.2 % (0.2 %) | 0 % (0 %) [1 of 60] | 33 % (24 %) |
| usual rates, nothing unseen, counted per week | 2 | 2 | 0.6 % (0 %) | 0 % (100 %) [3 of 60] | 32 % (26 %) |
| usual rates, nothing unseen, counted per week | 4 | 4 | 0.4 % (0.2 %) | 0 % (50 %) [2 of 60] | 41 % (27 %) |
| usual rates, nothing unseen, counted per week | 8 | 8 | 5 % (2 %) | 0 % (69 %) [20 of 60] | 61 % (27 %) |
| usual rates, nothing unseen, counted per week | 16 | 16 | 22 % (6 %) | 0 % (69 %) [47 of 60] | 76 % (23 %) |
| usual rates, nothing unseen, counted per week | 32 | 32 | 52 % (15 %) | 0 % (75 %) [59 of 60] | 89 % (30 %) |
| usual rates, nothing unseen, one count for the whole time | 2 | 1 | 0.2 % (0.2 %) | 0 % (0 %) [1 of 60] | 30 % (24 %) |
| usual rates, nothing unseen, one count for the whole time | 4 | 1 | 0.4 % (0 %) | 0 % (100 %) [2 of 60] | 30 % (25 %) |
| usual rates, nothing unseen, one count for the whole time | 8 | 1 | 0.2 % (0 %) | 0 % (100 %) [1 of 60] | 32 % (23 %) |
| usual rates, nothing unseen, one count for the whole time | 16 | 1 | 0.6 % (0 %) | 0 % (100 %) [3 of 60] | 35 % (24 %) |
| usual rates, nothing unseen, one count for the whole time | 32 | 1 | 1 % (0.4 %) | 0 % (73 %) [5 of 60] | 38 % (25 %) |
| closed, counted per week | 1 | 1 | 6 % (3 %) | 0 % (55 %) [24 of 60] | 43 % (26 %) |
| closed, counted per week | 2 | 2 | 26 % (8 %) | 0 % (70 %) [47 of 60] | 63 % (29 %) |
| closed, counted per week | 4 | 4 | 71 % (18 %) | 0 % (73 %) | 86 % (27 %) |
| closed, counted per week | 8 | 8 | 91 % (20 %) | 0 % (78 %) | 97 % (22 %) |
| closed, counted per week | 16 | 16 | 98 % (26 %) | 0 % (74 %) | 100 % (26 %) |
| closed, counted per week | 32 | 32 | 99 % (23 %) | 0 % (77 %) | 100 % (23 %) |
| closed, one count for the whole time | 2 | 1 | 8 % (2 %) | 0 % (79 %) [28 of 60] | 50 % (25 %) |
| closed, one count for the whole time | 4 | 1 | 14 % (4 %) | 0 % (76 %) [32 of 60] | 61 % (27 %) |
| closed, one count for the whole time | 8 | 1 | 26 % (6 %) | 0 % (79 %) [40 of 60] | 71 % (24 %) |
| closed, one count for the whole time | 16 | 1 | 51 % (14 %) | 0 % (71 %) [53 of 60] | 84 % (27 %) |
| closed, one count for the whole time | 32 | 1 | 72 % (17 %) | 0 % (77 %) [58 of 60] | 92 % (25 %) |
<!-- weeks:end -->

Reading:

- **Counting week by week, a longer observation links more, at usual rates too.** Forced choice: 33 % after 4 weeks
  (reference 28 %), 41 % after 8 (24 %), 61 % after 16 (29 %) and after 32 (33 %). With nothing unseen it reaches 89 %
  after 32 weeks, in closed worlds 86 % after 4.
- One count for the whole time gains nothing at usual rates (28 % against 33 % after 32 weeks); in closed worlds it
  does (92 %).
- What this means for 40 people over months is not computed. The 4-week rows above must not be extended to it.

### Polling by the device: polls per account

<!-- poll:start -->
| variant | seeds (undetermined) | attacker | possible draws | mixing check, own / true start (bound): forced choice; linked, right | accounts | linked, right | linked, wrong | excluded, wrong | accounts covered | forced choice right |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| default: polls on opening the app, 40 people, about 8 accounts each, 28 days, 2 % of polls left out | 6 (6: mixing not settled, the check is too coarse (linked pairs)) | sampler 4×300 | 4800 of 4800 | 84.2 / 82.9 (±3.2); 19.3 / 21.7 (±9.6) | 440 | — | — | — | — | — |
| periodic background runs (as many as the OS grants) plus opening | 6 (6: mixing not settled, the check is too coarse (linked pairs)) | sampler 4×300 | 4800 of 4800 | 87.8 / 87.9 (±1.5); 27.8 / 24.9 (±7.4) | 441 | — | — | — | — | — |
| 0.1 % of polls left out | 6 (6: mixing not settled, the check is too coarse (linked pairs)) | sampler 4×300 | 4800 of 4800 | 94.6 / 95.6 (±1.6); 90.5 / 93.0 (±5.3) | 440 | — | — | — | — | — |
| 10 % of polls left out | 6 (6: mixing not settled, the check is too coarse (linked pairs)) | sampler 4×300 | 4800 of 4800 | 66.9 / 66.0 (±2.1); 6.6 / 6.7 (±11.7) | 440 | — | — | — | — | — |
| periodic, 10 % left out | 6 (0) | sampler 4×300 | 4800 of 4800 | 76.6 / 77.3 (±2.8); 4.7 / 3.2 (±4.0) | 441 | 6 % (0.3 %) | 10 % (96 %) | 0 % (0 %) | 10 % (10 %) | 76 % (4 %) |
| nobody has a second device | 6 (6: mixing not settled, the check is too coarse (linked pairs)) | sampler 4×300 | 4800 of 4800 | 77.2 / 76.6 (±2.1); 14.8 / 16.0 (±15.0) | 423 | — | — | — | — | — |
| 2 accounts each | 6 (6: mixing not settled, the check is too coarse (forced choice)) | sampler 4×300 | 4800 of 4800 | 69.0 / 69.2 (±5.0); 2.7 / 2.5 (±1.1) | 80 | — | — | — | — | — |
| 10 people | 6 (6: mixing not settled, the check is too coarse (linked pairs)) | sampler 4×300 | 4800 of 4800 | 96.7 / 96.2 (±1.6); 68.1 / 69.2 (±16.8) | 122 | — | — | — | — | — |
| 160 people | 2 (0) | sampler 4×150 | 800 of 800 | 54.9 / 55.2 (±2.8); 4.7 / 4.9 (±0.9) | 1720 | 5 % (0.0 %) | 0 % (99 %) | 0 % (0 %) | 4 % (4 %) | 56 % (1 %) |
<!-- poll:end -->

Reading. Two things must be kept apart here:

- **The forced choice is a score this attacker reached without the truth.** Whoever runs it on such counts gets that
  many partners right, whether or not its chains cover the whole posterior; as a lower bound on linkability it needs no
  mixing. Over 28 days, by run from the attacker's own start: 84 % with polls on opening the app and 2 % left out, 88 %
  with periodic background runs, 95 % with 0.1 % left out, 67 % with 10 % left out, 97 % with 10 people; chance is
  about 4 % with 40 people. In these five rows the forced choice also agrees between the starts, within the bound.
- **The share of pairs linked at 0.95 is not settled in those rows.** It varies so much from run to run (bounds of 5 to
  17 points) that the check cannot judge it, so by the fixed rule the whole row is undetermined. For 2 accounts each
  the forced choice itself (69 %) misses the 5-point limit narrowly.
- The rows that pass in full: periodic with 10 % left out (76 % against 4 %), and 160 people (56 % against 1 %; 2 seeds,
  smaller budget).
- So polling **does** link. Periodic background runs do not hide it: the OS grants each device a different share, so
  devices still differ. It weakens with many partial aborts and with many people.
- The share of polls left out is an assumption here; the measurement of polling on real phones will give it.

### Rights per contact

<!-- rights:start -->
| case | deterministic numbers: distinct valid rights (bound) | random numbers: distinct valid rights (bound) | sealed tokens the contact holds, all different bytes |
|---|---:|---:|---:|
| one device, one day: the plain case | 3 (3) | 3 (3) | 3 |
| two devices, same day: E1 and E2 issue independently for the same relationship | 3 (3) | 6 (3) **over by 3** | 6 |
| sent again: E1 issues and sends the same rights a second time (restart before the note of the send) | 3 (3) | 6 (3) **over by 3** | 6 |
| next day: traffic on two days in a row | 6 (6) | 6 (6) | 6 |
| traffic every day, three weeks: how far the supply grows with daily traffic under weekly expiry | 63 (63) | 63 (63) | 63 |
| two encounters, merged: E1 and E2 met K separately (b1, b2), both issue, then the encounters are merged and both issue under b1 | 9 (6) **over by 3** | 12 (6) **over by 6** | 12 |
| stale device after a merge: E2 has not seen the merge and keeps issuing under b2 | 12 (6) **over by 6** | 12 (6) **over by 6** | 12 |
| stale device after a key renewal: E renews k on day 1; E2 still issues with the old generation | 3 (3), 3 refused (generation) | 3 (3) | 9 |

s = 3 tokens per relationship and day of issue; valid to the end of the week two weeks after the week of issue.
<!-- rights:end -->

Reading:

- Deterministic numbers do what they should within one relationship secret b: two devices on the same day, a resend,
  and a device on an old key generation (refused by the gateway) all stay at 3.
- The bound itself is large: with traffic every day, weekly expiry lets a contact hold up to 21 days of tokens, 63
  rights at once.
- Two encounters under different b, merged later, go over the bound (9 against 6), and a device that has not seen the
  merge keeps issuing under its b (12 against 6). The numbering cannot fix this; the bound depends on the devices
  agreeing on one relationship.
- Random numbers go over the bound with every second device and every resend (counter-run).
- The contact cannot tell a resend from new rights: it holds 6 different byte strings where the gateway accepts 3
  numbers; after a key renewal it holds 9, of which only 3 are valid, and cannot tell which.

## Limits

- A finite bench is no proof of unlinkability. That this attacker finds nothing in the wake counts of 4 weeks does not
  show that no attacker can; a better estimator, more periods, or more knowledge may find more. Where it does find
  something (polling, the wrong variant, small closed worlds), that is a lower bound.
- All rates are assumptions of this study, not measurements. The attacker is told the true rates (worst case).
- Only counts. Times, addresses, sizes, order and session reuse are out of scope here; they are a named limit of
  their own and link far more directly.
- The two observations are studied apart. In a real system a wake is followed by polls, and the operator who runs
  both sees both; their combination is not studied.
- The polling model assumes a device polls all its accounts in every run, as the app does today.
- A passed mixing check is no proof that the chains mixed, nor that the sampler is right; the sampler is compared with
  the exact posterior only in small worlds.
- Counting per week uses coarse time; whether that still counts as "counts only" is not decided here.
