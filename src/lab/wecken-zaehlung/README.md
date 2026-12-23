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
  Binomial(deposits of its accounts, wake chance) plus Poisson(unseen redemptions). Gibbs steps, swaps, annealed
  burn-in, four chains pooled. On small worlds it agrees with `posteriorWake` within 0.08 per pair (checked).
- Large worlds, polling: posterior sampling over groupings (Dirichlet-process mixture): accounts of one device
  share a mean count and differ only by left-out polls.

**Three states**, decided in one place (`claimOf`). Each verdict states its basis. *Certain* (exact enumeration,
every fitting assignment counted): a pair is linked at 1, excluded at 0. *Probable* (the exact posterior or a
sampler): linked from 0.95, never excluded, because a pair a sampler never drew together is not shown to be apart.
*None* (nothing fits the counts, or the enumeration is over its limit): every pair undetermined, with the reason.
Otherwise a pair is *undetermined*. The attacker also makes a forced choice: for each account, the one partner it
thinks most likely.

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

Numbers, not passed or failed. Each row gives its number of seeds, how many of them gave no verdict (left out of the
means), and the attacker's method and budget (chains × sweeps), so a smaller run shows as such. Regenerate with
`ZAEHLUNG_REPORT=1 pnpm exec vitest run tests/wecken-zaehlung-report.test.ts`.

Each cell: against the truth, and in brackets against the reference. "—" means the share has no basis (nothing to
divide by, e.g. no pair called linked, so no share of wrong links); it is never written as 0 %. "[k of m]" means only
k of the m seeds with a verdict could give that share, and the mean is over those k. Where the two agree, the counts carried nothing
the attacker could use.

### Wake tokens: deposits per account against redemptions per wake target

<!-- wake:start -->
| variant | seeds (undetermined) | attacker | accounts | linked, right | linked, wrong | excluded, wrong | accounts covered | forced choice right |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| default: 40 people, about 8 accounts each (uneven), one count per account and target over 4 weeks | 8 (0) | sampler 4×600 | 321 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 4 % (5 %) |
| the same, counted per week (4 windows) | 8 (0) | sampler 4×600 | 317 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 5 % (4 %) |
| every human act finds a token (supply 1) | 8 (0) | sampler 4×600 | 332 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 4 % (4 %) |
| nothing unseen: no abuse, no contacts at other mediators | 8 (0) | sampler 4×600 | 409 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 4 % (4 %) |
| closed: every deposit wakes, nothing unseen (1) | 8 (0) | sampler 4×600 | 443 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 5 % (4 %) |
| closed, per week (1) | 8 (0) | sampler 4×600 | 425 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 4 % (4 %) |
| 2 accounts each | 8 (0) | sampler 4×600 | 64 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 1.0 % (1 %) |
| 5 people | 8 (0) | sampler 4×600 | 40 | 0.0 % (0 %) | 0 % (100 %) [1 of 8] | 0 % (0 %) | 0.5 % (0.5 %) | 25 % (26 %) |
| 2 people with 2 accounts, closed (exact) | 40 (0) | exact posterior | 4 | 69 % (24 %) | 0 % (64 %) [33 of 40] | 0 % (0 %) | 69 % (69 %) | 86 % (33 %) |
| 2 people with 2 accounts, default rates (exact) | 40 (0) | exact posterior | 3 | 0 % (0 %) [32 of 40] | — | 0 % (0 %) [32 of 40] | 0 % (0 %) [39 of 40] | 54 % (41 %) [32 of 40] |
| 160 people | 2 (0) | sampler 2×300 | 1261 | 0 % (0 %) | — | 0 % (0 %) | 0 % (0 %) | 1.0 % (2 %) |
| wrong variant: the token names the relationship handle | 8 (0) | sampler 4×600 | 321 | 51 % (2 %) | 0 % (96 %) | 0 % (0 %) | 70 % (70 %) | 72 % (4 %) |
<!-- wake:end -->

Reading:

- Under the assumed rates (most contacts quiet, half of the post technical, some contacts without a token, a few
  unseen redemptions) the attacker links **nothing**: no pair reaches 0.95, and the forced choice is at the reference
  (4 % against 5 %). The same holds per week, with every human act waking, and with nothing unseen.
- Counts link only in very small closed worlds: two people with two accounts each, every deposit waking, nothing
  unseen: 69 % of true pairs linked with none wrong, forced choice 86 % against 33 %. With the default rates the same
  small world gives no link (forced choice 54 % against 41 %, over the 32 of 40 seeds in which some account still has
  a partner after contacts at other mediators are removed).
- (1) Where every deposit wakes and nothing is unseen the counts must match exactly, and the sampler's chains can stick
  in one of several exact fits; the pooled weights of those fits are rough. Read these rows as "no signal the sampler
  can find", not as calibrated numbers.
- 160 people ran with fewer seeds and a smaller budget (2 seeds, 2 × 300 sweeps), as the row says.
- The wrong variant (token names the relationship handle) links the accounts that redeemed: 51 % of true pairs with
  none wrong, forced choice 72 % against 4 %; the rest are accounts that never redeemed. With every
  human act waking and busier contacts (`checkLeak`) it is above 90 %.

### Polling by the device: polls per account

<!-- poll:start -->
| variant | seeds (undetermined) | attacker | accounts | linked, right | linked, wrong | excluded, wrong | accounts covered | forced choice right |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| default: polls on opening the app, 40 people, about 8 accounts each, 28 days, 2 % of polls left out | 6 (0) | sampler 4×300 | 440 | 20 % (0.9 %) | 12 % (96 %) | 0 % (0 %) | 23 % (23 %) | 84 % (4 %) |
| periodic background runs (as many as the OS grants) plus opening | 6 (0) | sampler 4×300 | 441 | 25 % (1 %) | 16 % (96 %) | 0 % (0 %) | 41 % (41 %) | 88 % (4 %) |
| 0.1 % of polls left out | 6 (0) | sampler 4×300 | 440 | 89 % (4 %) | 7 % (96 %) | 0 % (0 %) | 92 % (92 %) | 95 % (5 %) |
| 10 % of polls left out | 6 (0) | sampler 4×300 | 440 | 7 % (0.4 %) | 5 % (80 %) | 0 % (0 %) | 6 % (6 %) | 67 % (4 %) |
| periodic, 10 % left out | 6 (0) | sampler 4×300 | 441 | 6 % (0.3 %) | 10 % (96 %) | 0 % (0 %) | 10 % (10 %) | 76 % (4 %) |
| nobody has a second device | 6 (0) | sampler 4×300 | 423 | 14 % (0.7 %) | 5 % (96 %) | 0 % (0 %) | 18 % (18 %) | 78 % (4 %) |
| 2 accounts each | 6 (0) | sampler 4×300 | 80 | 3 % (0 %) | 0 % (100 %) [5 of 6] | 0 % (0 %) | 3 % (3 %) | 69 % (1 %) |
| 10 people | 6 (0) | sampler 4×300 | 122 | 67 % (12 %) | 1 % (83 %) | 0 % (0 %) | 74 % (74 %) | 96 % (17 %) |
| 160 people | 2 (0) | sampler 4×150 | 1720 | 5 % (0.0 %) | 0 % (99 %) | 0 % (0 %) | 4 % (4 %) | 56 % (1 %) |
<!-- poll:end -->

Reading:

- Polling **does** link. With polls on opening the app and 2 % of polls left out per account, the forced choice finds
  a true partner for 84 % of accounts against 4 % by chance; 20 % of true pairs are linked with 0.95 or more, of these
  links 12 % wrong (the sampler is overconfident where two people's counts lie close).
- It gets stronger the fewer polls are left out (0.1 %: 89 % of pairs linked, forced choice 95 %) and the fewer people
  share the mediator (10 people: 96 %). It weakens, but stays far above chance, with many partial aborts (10 %: 67 %)
  and with many people (160: 56 % against 1 %; 2 seeds, smaller budget).
- Periodic background runs do not hide it: the OS grants each device a different share, so devices still differ.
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

- A finite bench is no proof of unlinkability. That this attacker finds nothing in the wake counts does not show
  that no attacker can; a better estimator, more periods, or more knowledge may find more. Where it does find
  something (polling, the wrong variant, small closed worlds), that is a lower bound.
- All rates are assumptions of this study, not measurements. The attacker is told the true rates (worst case).
- Only counts. Times, addresses, sizes, order and session reuse are out of scope here; they are a named limit of
  their own and link far more directly.
- The two observations are studied apart. In a real system a wake is followed by polls, and the operator who runs
  both sees both; their combination is not studied.
- The polling model assumes a device polls all its accounts in every run, as the app does today.
- Counting per week uses coarse time; whether that still counts as "counts only" is not decided here.
