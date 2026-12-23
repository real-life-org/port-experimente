# Several mediators: what does spreading a person's accounts hide?

A small study, not a design and not a norm. A person has one account per relationship. If all of them are at one
mediator, its operator can [link them by the number of polls](../abruf-zeitplan/README.md) alone. If they are spread over
several operators, each sees only a part. How much does that help, and against what?

**Short answer.** Spreading limits how many contacts of one person an operator can put together: with `k` operators
about one `k`-th. It does not stop the linking inside that part. And with few operators it does not protect the contact
graph as a whole: with 40 contacts, one of 3 operators still joins practically everybody into one net, three times
as many people as if each person stayed with one operator.

## Assumptions

- **The operator links all accounts of one phone that it hosts, without error, and links nothing it does not host.**
  The first half is the worst case; for today's polling, every measure of the polling study came out at 100 % after 4
  weeks, in its small worlds. Exact times and network addresses would lead to the same half: they add nothing here.
- It sees which account writes to which when it hosts both, so it knows a relationship *from both ends* and can go from
  one person's bundle to the other's.
- **Not in the model: sending.** If a phone delivers directly to the contact's mediator, that operator sees the sending
  account, the time and the network address of the phone, also if it hosts none of the phone's accounts. It could then
  link several sending accounts of one phone. In that case it learns more than the
  numbers below say. They cover it fully only if the person's own mediator passes messages on. Delivering as a guest at
  the contact's mediator has been tried, passing on between two mediators has not been measured
  ([trust-protocol, `binding/README.md`](https://github.com/real-life-org/trust-protocol/blob/main/binding/README.md)).
- Operators are independent: they do not exchange records, unless the row says so. Two brands on one hosting provider
  are not independent.
- 2000 people, all with about the same number of contacts, one phone each. Contacts are drawn by lot, or half of them
  are a circle in which everyone knows everyone. Both are assumptions, not measured networks.

## What is computed

- *Pairs linked*: the share of all pairs of a person's accounts that the operator links; exact formula.
- *Accounts held*: of a person of whom it holds any account, how many, on average.
- *Seen from both ends*: the share of all relationships with both accounts at this operator.
- *Largest set joined*: the largest group of people the operator can connect to one net through relationships seen from
  both ends, as a share of all people. Mean of 20 worlds, with the smallest and largest.

The view is that of one operator (or of two together, where the row says so); in the last row, of the largest one.

Regenerate with `SPREAD_REPORT=1 pnpm exec vitest run tests/mediator-verteilung-report.test.ts`.

### 10 contacts

<!-- n10:start -->
| setting | pairs of a person's accounts linked | accounts held of a person it knows | relationships seen from both ends | largest set of people joined: contacts by lot | largest set of people joined: circles |
|---|---:|---:|---:|---:|---:|
| one operator for everybody | 100 % | 10.0 | 100 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
| 3 operators, each person at one of them | 33 % | 10.0 | 11 % | 33 % (31 % to 34 %) | 33 % (30 % to 34 %) |
| 2 operators, accounts spread evenly | 22 % | 5.0 | 25 % | 95 % (94 % to 96 %) | 95 % (94 % to 96 %) |
| 3 operators, accounts spread evenly | 8.9 % | 3.3 | 11 % | 2.3 % (1.4 % to 5.5 %) | 1.7 % (1.1 % to 2.7 %) |
| 5 operators, accounts spread evenly | 2.2 % | 2.0 | 4.0 % | 0.3 % (0.2 % to 0.4 %) | 0.3 % (0.2 % to 0.3 %) |
| 10 operators, accounts spread evenly | 0 % | 1.0 | 1.0 % | 0.1 % (0.1 % to 0.1 %) | 0.1 % (0.1 % to 0.1 %) |
| 20 operators, accounts spread evenly | 0 % | 1.0 | 0.3 % | 0.1 % (0.1 % to 0.1 %) | 0.1 % (0.1 % to 0.1 %) |
| 5 operators, spread evenly, 2 of them put their records together | 13 % | 4.0 | 16 % | 55 % (46 % to 64 %) | 44 % (25 % to 53 %) |
| 10 operators, spread evenly, 2 of them put their records together | 2.2 % | 2.0 | 4.0 % | 0.3 % (0.2 % to 0.4 %) | 0.3 % (0.2 % to 0.4 %) |
| 5 operators, spread by lot, the largest gets 60 % | 36 % | 6.0 | 36 % | 99 % (98 % to 99 %) | 99 % (98 % to 99 %) |
<!-- n10:end -->

### 40 contacts

<!-- n40:start -->
| setting | pairs of a person's accounts linked | accounts held of a person it knows | relationships seen from both ends | largest set of people joined: contacts by lot | largest set of people joined: circles |
|---|---:|---:|---:|---:|---:|
| one operator for everybody | 100 % | 39.6 | 100 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
| 3 operators, each person at one of them | 33 % | 39.6 | 11 % | 34 % (33 % to 36 %) | 34 % (33 % to 36 %) |
| 2 operators, accounts spread evenly | 24 % | 19.8 | 25 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
| 3 operators, accounts spread evenly | 11 % | 13.2 | 11 % | 100 % (99 % to 100 %) | 99 % (99 % to 100 %) |
| 5 operators, accounts spread evenly | 3.6 % | 7.9 | 4.0 % | 61 % (55 % to 65 %) | 60 % (57 % to 65 %) |
| 10 operators, accounts spread evenly | 0.8 % | 4.0 | 1.0 % | 0.4 % (0.3 % to 0.5 %) | 0.4 % (0.3 % to 0.6 %) |
| 20 operators, accounts spread evenly | 0.1 % | 2.0 | 0.3 % | 0.2 % (0.1 % to 0.2 %) | 0.2 % (0.1 % to 0.2 %) |
| 5 operators, spread evenly, 2 of them put their records together | 15 % | 15.8 | 16 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
| 10 operators, spread evenly, 2 of them put their records together | 3.6 % | 7.9 | 4.0 % | 62 % (58 % to 67 %) | 60 % (54 % to 64 %) |
| 5 operators, spread by lot, the largest gets 60 % | 36 % | 23.8 | 36 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
<!-- n40:end -->

### 300 contacts

<!-- n300:start -->
| setting | pairs of a person's accounts linked | accounts held of a person it knows | relationships seen from both ends | largest set of people joined: contacts by lot | largest set of people joined: circles |
|---|---:|---:|---:|---:|---:|
| one operator for everybody | 100 % | 278.6 | 100 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
| 3 operators, each person at one of them | 33 % | 278.5 | 11 % | 33 % (31 % to 35 %) | 33 % (31 % to 35 %) |
| 2 operators, accounts spread evenly | 25 % | 139.3 | 25 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
| 3 operators, accounts spread evenly | 11 % | 92.9 | 11 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
| 5 operators, accounts spread evenly | 3.9 % | 55.7 | 4.0 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
| 10 operators, accounts spread evenly | 1.0 % | 27.9 | 1.0 % | 93 % (92 % to 94 %) | 93 % (92 % to 95 %) |
| 20 operators, accounts spread evenly | 0.2 % | 13.9 | 0.3 % | 1.2 % (0.6 % to 2.1 %) | 1.0 % (0.7 % to 1.6 %) |
| 5 operators, spread evenly, 2 of them put their records together | 16 % | 111.4 | 16 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
| 10 operators, spread evenly, 2 of them put their records together | 3.9 % | 55.7 | 4.0 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
| 5 operators, spread by lot, the largest gets 60 % | 36 % | 167.1 | 36 % | 100 % (100 % to 100 %) | 100 % (100 % to 100 %) |
<!-- n300:end -->

## Checks

| Check | How |
|---|---|
| The formula for the pairs | equals every assignment written out, for up to 7 accounts and 4 operators, each way of spreading and each number of operators that pool; also with unequal shares |
| The drawn worlds | have the share of pairs the formula states, in every setting of the tables |
| Known ends | one operator, or all together, link everything; with one operator per account no pair is linked |
| The largest set | equals a search written out by hand, in 200 small worlds |
| Settings without a meaning | are refused |

## Reading

- **Per person, spreading helps in proportion.** With 40 contacts and one operator, 40 are linked; with 3 operators each
  holds about 13 together, with 5 about 8, with 10 about 4. Only with one operator per contact is nothing linked.
- **For the network as a whole, a few operators are worse than one per person.** If everyone stays at one of 3 operators,
  each joins a third of the people, those who chose it. If everyone spreads over 3, each operator holds something of
  everybody, and with 40 or 300 contacts it joins 99 to 100 % of the people, each with fewer of their contacts.
- **The net falls apart only beyond about the square root of the number of contacts.** With 10 contacts, 3 operators
  are at the edge (2 %); with 40, 5 operators still leave 60 % and 10 leave under 1 %; with 300, 10 leave 93 % and 20
  about 1 %. This is what one expects where a bundle keeps on average less than one relationship seen from both ends
  (contacts / operators squared).
- **It depends on independence and on even shares.** Two of 10 operators that pool see what one of 5 sees. If one
  operator gets 60 % of the accounts, five operators hide little: 36 % of the pairs, and practically everybody joined.
- Circles or contacts by lot make little difference here.

## Limits

- Cost is not computed. Every account signs in on its own already today, so spreading adds no sign-ins; it adds
  connections to more hosts. Each relationship then depends on its own mediator being up, and the chance that at least
  one of a person's mediators is down grows with their number.
- An operator's guesses across operators, from messages sent or from public addresses, are not studied. Neither are
  groups, a second phone, and a relationship that changes its mediator, which shows its history to both.
- Whether that many independent operators would exist is not a question a computation can answer.
