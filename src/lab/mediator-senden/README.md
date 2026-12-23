# Sending to a contact's mediator: what does its operator learn?

A small study, not a design and not a norm. The study on [several mediators](../mediator-verteilung/README.md) left out
sending. If a contact uses another mediator, my messages have to get there: my phone delivers them itself, or my own
mediator passes them on. What does the contact's operator learn in each case? Can it link the sending accounts of one
phone, and how much of the contact graph does it know then?

**Short answer.** Both ways show the contact's operator the sending account, the receiving account and the time. Passing
on replaces the phone's network address by the address of the own mediator. That helps only if many people share that
mediator: a mediator of one's own is itself a mark that links everything it sends. And in a crowd, the numbers and times
of messages still link accounts that send often. Holding messages back slows this down but does not stop it: with five a day per contact
an hour changes little, and even with a whole day the operator finds 43 % of the partners after 16 weeks, though it is
sure of almost none. If the operator can link all senders, it joins 99 to 100 % of the people in every setting tried,
also with 20 operators.

## What each way shows the contact's operator

Read in the sources, not run: delivery between two mediators has not been tried here.

| The contact's operator sees | phone delivers itself | own mediator passes on | Basis |
|---|---|---|---|
| sending account (its DID) | yes | yes | the inner message names its sender in the clear; the last mediator hands it on as it is ([mediator 0.66, `inbound/tsp.rs`](https://github.com/affinidi/affinidi-messaging-mediator/blob/v0.66.0/crates/affinidi-messaging-mediator/src/messages/inbound/tsp.rs)) |
| receiving account | yes | yes | it hosts it |
| time of sending | yes | time of passing on | it receives the message; how much later that is than the sending: **undetermined**, not measured |
| network address of the phone | yes | no, that of the own mediator | one mediator posts to the other |
| content | no | no | sealed to the contact |

The own mediator learns the receiving account and mediator of each message when it passes it on. It hosts the sending accounts, so it
links those already. Our library serves one mediator per relationship today; neither way to a second one is built
([adapter profile](https://github.com/real-life-org/trust-protocol/blob/main/spec/adapter-vti-mediator.md), RLTP-VTI-7120).

## Linking by times and numbers

The operator does not look at network addresses, or sees only that of a mediator many people share. One sending account
has exactly one partner on the same phone among 299 (or 29) others; the rest are on phones of their own. The operator
counts the messages of each account per minute, hour or day, knows the habits exactly, and computes the exact posterior;
there is no sampler.

Assumptions, not measurements: a phone sends in 20 sessions a day, at random moments of 16 waking hours; in each session
every account sends one message with the same chance. Confirmations of receipt count as messages: a phone that fetches for all
accounts confirms for all of them together. *Messages to all* go to every contact at once, such as a changed profile.
*Collected* means that the own mediator holds messages back and passes them on once per hour or day, each as a message
of its own, so that their number stays visible.

Outcomes and band are those of the [polling study](../abruf-zeitplan/README.md), fixed there: *linked* is above chance
by more than three standard errors, *not linked* at most 5 points above chance even at the upper end, else
*undetermined*. 200 worlds each.

<!-- timing:start -->
| habit | messages arrive | others to choose from (chance) | 4 weeks: forced choice right | 4 weeks: linked at 0.95 | 16 weeks: forced choice right | 16 weeks: linked at 0.95 |
|---|---|---:|---:|---:|---:|---:|
| one message a week per contact | at once, counted by the minute | 299 (0.3 %) | 2.6 % ±3.3 **undetermined** | 0 % ±1.5 **not linked** | 8.0 % ±5.8 **linked** | 0 % ±1.5 **not linked** |
| one message a week per contact | collected for an hour | 299 (0.3 %) | 0.9 % ±1.7 **not linked** | 0 % ±1.5 **not linked** | 1.5 % ±2.6 **not linked** | 0 % ±1.5 **not linked** |
| one message a week per contact | collected for a day | 299 (0.3 %) | 0.5 % ±1.5 **not linked** | 0 % ±1.5 **not linked** | 0.5 % ±1.5 **not linked** | 0 % ±1.5 **not linked** |
| one a day | at once, counted by the minute | 299 (0.3 %) | 44 % ±10.4 **linked** | 15 % ±7.6 **linked** | 97 % ±3.9 **linked** | 91 % ±6.2 **linked** |
| one a day | collected for an hour | 299 (0.3 %) | 4.5 % ±4.4 **undetermined** | 0 % ±1.5 **not linked** | 20 % ±8.5 **linked** | 0 % ±1.5 **not linked** |
| one a day | collected for a day | 299 (0.3 %) | 1.0 % ±2.1 **not linked** | 0 % ±1.5 **not linked** | 0.5 % ±1.5 **not linked** | 0 % ±1.5 **not linked** |
| five a day | at once, counted by the minute | 299 (0.3 %) | 100 % ±1.5 **linked** | 100 % ±1.5 **linked** | 100 % ±1.5 **linked** | 100 % ±1.5 **linked** |
| five a day | collected for an hour | 299 (0.3 %) | 98 % ±3.3 **linked** | 90 % ±6.4 **linked** | 100 % ±1.5 **linked** | 100 % ±1.5 **linked** |
| five a day | collected for a day | 299 (0.3 %) | 5.0 % ±4.6 **linked** | 0 % ±1.5 **not linked** | 43 % ±10.5 **linked** | 1.0 % ±2.1 **not linked** |
| one a day, and one a week to all contacts at once | at once, counted by the minute | 299 (0.3 %) | 99 % ±2.1 **linked** | 95 % ±4.6 **linked** | 100 % ±1.5 **linked** | 100 % ±1.5 **linked** |
| one a day, and one a week to all contacts at once | collected for an hour | 299 (0.3 %) | 51 % ±10.6 **linked** | 8.5 % ±5.9 **linked** | 98 % ±3.0 **linked** | 95 % ±4.8 **linked** |
| one a day, and one a week to all contacts at once | collected for a day | 299 (0.3 %) | 3.0 % ±3.6 **undetermined** | 0 % ±1.5 **not linked** | 17 % ±8.0 **linked** | 0 % ±1.5 **not linked** |
| one a day | at once, counted by the minute | 29 (3.4 %) | 64 % ±10.0 **linked** | 37 % ±10.2 **linked** | 99 % ±2.6 **linked** | 95 % ±4.6 **linked** |
| one a day | collected for an hour | 29 (3.4 %) | 17 % ±7.9 **linked** | 0 % ±1.5 **not linked** | 49 % ±10.6 **linked** | 2.5 % ±3.3 **undetermined** |
| one a day | collected for a day | 29 (3.4 %) | 6.5 % ±5.2 **undetermined** | 0 % ±1.5 **not linked** | 6.5 % ±5.2 **undetermined** | 0 % ±1.5 **not linked** |
<!-- timing:end -->

Reading:

- **Counted by the minute, frequent senders are linked.** At one message a day per contact, 15 % are linked at 0.95 after
  4 weeks and 91 % after 16; at five a day all are. At one a week none is, though the forced choice is above chance after
  16 weeks (8 %).
- **One message a week to all contacts at once gives nearly everybody away**: 95 % after 4 weeks.
- **An hour of collecting slows this down, it does not stop it.** At five a day, 90 % are linked after 4 weeks and all
  after 16.
- **A day of collecting does not hide frequent senders either.** The number of messages per day still shows on which days
  a phone was busy: at five a day the forced choice is right for 43 % after 16 weeks, though hardly any pair is linked at
  0.95. At one a day nothing is found beyond chance among 299. The price would be messages about half a day late.
- With only 29 others to choose from, linking is easier: the crowd is made of the people whose mediator sends to this
  operator.

## The contact graph

This is a separate computation of the two ends, not a result of the table above: how often a partner is found does not say
how much of the net is joined in between. It takes every relationship as already used, so that each account has sent at
least once. 2000 people with 40 contacts by lot; the operator links the accounts it hosts of one phone (see the study on several mediators).
It knows a relationship if it hosts either account. Two ends: *senders apart*, it cannot link accounts that only send to
it; *senders linked*, it links all of one phone, as with the phone's own address or with a mediator of one's own. *Contacts put together*: the mean share of a person's contacts.

<!-- graph:start -->
| setting | people it hosts: contacts put together, senders apart | senders linked | people it does not host: senders apart | senders linked | largest set of people joined: senders apart | senders linked |
|---|---:|---:|---:|---:|---:|---:|
| 3 operators, each person at one of them | 100 % | 100 % | 2.5 % | 33 % | 33 % | 100 % |
| 10 operators, each person at one of them | 100 % | 100 % | 2.5 % | 10.0 % | 9.8 % | 99 % |
| 3 operators, accounts spread evenly | 33 % | 56 % | none | none | 100 % | 100 % |
| 10 operators, accounts spread evenly | 10.0 % | 19 % | none | none | 0.4 % | 100 % |
| 20 operators, accounts spread evenly | 5.0 % | 9.7 % | none | none | 0.2 % | 100 % |
| one operator has 90 % of the people, the others run their own | 100 % | 100 % | 2.5 % | 90 % | 90 % | 100 % |
| one operator has 10 % of the people, the others run their own | 100 % | 100 % | 2.5 % | 10.0 % | 9.8 % | 99 % |
<!-- graph:end -->

Reading:

- **With senders linked, spreading no longer protects the net, and a person only half as well.** With 10 operators each
  puts together 19 % of a person's contacts instead of 10 %, and joins practically everybody instead of 0.4 %.
- **The choice of one's own mediator does not decide alone.** Whoever runs a mediator of their own, while 90 % of the people are at one
  operator, shows that operator 90 % of their contacts through the messages sent there.
- The numbers with senders apart are those of the study on several mediators; they presuppose that no two senders are
  linked at all, which the table above supports only for rare messages, passed on through a mediator that many share.

## Checks

| Check | How |
|---|---|
| The law of a window | sums to 1 and matches the windows drawn day by day, by number of messages, for every habit and window of the table; numbers that differ speak against one phone |
| The operator's posterior | equals the product over all windows written out; its probabilities come true; those of an operator with a wrong belief about messages to all do not |
| Counter-test | many messages seen to the minute are linked; a partner from a phone of its own is found no more often than by chance |
| The contact graph | a chain by hand; exact shares in a large graph; linking senders never shows less |

Regenerate with `SENDING_REPORT=<part> pnpm exec vitest run tests/mediator-senden-report.test.ts`: the parts `graph` and
`0` to `14` in any order or side by side, then `write`.

## Limits

- **Phones are never off in this model.** Whole days off were the strongest signal in the polling study; they would make
  linking easier here too, most of all with collecting for a day. "Not linked" is therefore said for this model only.
- All phones have the same habit and send evenly over the waking hours. Phones that differ would be easier to link.
  Conversations, where an answer follows soon, are not modelled.
- Collecting is computed as fixed hours or days of the operator's clock, without the own mediator's own cost or delay.
- Hiding the network address by other means, dummy messages, passing on in packets that hide the number, sizes, groups, and two operators that pool are not studied.
- The operator is taken to keep all times; whether one does is not known to the people it serves.
