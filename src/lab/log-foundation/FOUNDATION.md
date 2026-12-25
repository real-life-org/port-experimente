# One foundation under a log of several writers, two rule sets on it

A test bench. It fixes no format and changes nothing in the library.

## What it is for

A person's devices keep one log between them, and a group keeps one log
between its members. Both are the same kind of thing: entries with
predecessors that every replica holds and checks. This bench has the part
both share, once, and two small rule sets on top of it:

- **the foundation** (`graph.ts`): an entry names the heads its writer held;
  a replica accepts an entry when all its predecessors are there and holds
  it back otherwise; heads; one order that is the same on every replica.
  It orders and nothing else: it knows no member, no device and no right.
- **the exchange** (`exchange.ts`): say what you have, get what you lack, in
  pages; ask for exactly what a held entry waits for; ask for contents by
  their digest. It knows no member and no device. Entries go out through
  one place (`serve`), contents through another (`fetchContents`); at both
  the giver's rule set is asked whether this counterpart may have it, for
  every page and for every single content.
- **two rule sets** (`rules.ts`): the devices of a person, and a group of
  members. A rule set says what an accepted entry comes to. One log has one
  rule set, and its genesis says which.

## What it promises, and the run that shows it

Where a wrong run is named, the test builds it and it fails at that step.
Beyond these, 25 changes of the bench that make it wrong were tried one by
one against the tests, and 25 more of the boundary alone (a getter that
runs, a hidden member or a proxy that passes, an entry kept as it was
handed in, an id worked out of the value as it is, a device put into the
view by plain assignment, and others): 23 make a test fail; two read the
list of contents a second time after it was found plain, which changes
nothing that can be seen (order by id alone, a right by the place in the
order instead of by what stands before, a page that keeps a position, a
content taken without its digest being checked, a gate that is not asked,
and others): each makes at least one test fail.

| Promise | Shown by | The wrong run |
|---|---|---|
| The order of arrival decides nothing. Until the last predecessor of an entry is there, the entry is held and is in no order; then the same entries give the same heads and the same order. | every order of arrival of three entries, two of them written beside one another, checked after every arrival | — |
| The order puts an entry after all its ancestors: height first, then id. ("Ancestors first, then by id" cannot be met; the test finds three entries that show it.) | a chain of two and one entry beside it, with ids in the order that makes the circle | — |
| What is not an entry of this log in this form is refused and leaves nothing. | something without the fields of an entry, another log, a wrong id, no predecessor, too many, one twice, two in the wrong order, a changed genesis | — |
| An entry written after its writer saw more heads than an entry may name still comes after all of them: the heads are joined first. A join changes nothing by itself. | 33 devices admitted beside one another; a join; then an entry of the device whose admission was the 33rd head | the entry names the first 32 heads: it does not come after its writer's admission and has no effect |
| A replica catches up in pages of any whole size and ends with the same entries, heads and order. A page is a function of the replica and the request alone. Nothing held back is ever sent. | pages of 1, 2, 3, 7 and 50; every page asked of a replica rebuilt from its entries | — |
| A device gets every entry from any one other device, also entries a third wrote, unchanged. | C catches up from B and never talks to A | — |
| A page that does not arrive ends the round. A repair brings exactly what is missing. A lost repair, and the same entries again, do not heal; the next round does, and remembers nothing of the failure. | entries that arrive without their predecessors; a lost repair; a repair; a new round | — |
| The same heads do not mean the same holdings: a replica is whole only with nothing held back and with every content its entries name, each being what its name says. | three replicas, contents only at the first; a source that gives another text under a name; a held entry | — |
| A right is judged by what stands before an entry, never by where the order puts two entries that neither saw the other. | devices and group: an admission that stands lower in the order and is no ancestor gives no right; the same act with the admission before it is in effect | — |
| Of two settings of one thing written beside one another, the one of greater rank holds, the same on every replica and in every order of arrival. | a block and an unblock on two devices; the rank worked out in the test apart from the order | — |
| The founder key admits and removes and is no device. A device manages only if the founder key gave it that; it cannot pass it on. | a device never admitted; one without the right to manage; one that tries to pass it on; the founder key admitted and setting | — |
| What a device wrote before its removal is in effect; beside it, without effect (decided 24 Dec 2026), the same on every replica; after it, without effect. A removal written beside the removal of its writer stands, and is marked. | the three, told apart by which entry stands before which, on two replicas that took them in a different sequence; an admission and a removal a managing device wrote beside its own removal | — |
| The right to manage comes from the founder key alone. What a device's admission of another says neither gives it nor takes it. | an admission by a managing device after the founder key's and beside it | — |
| An admission that has another of the same device before it replaces that one. | the founder key gives a device the right to manage and takes it away again; an act before, between and after | — |
| Two admissions of one device beside one another never add up. What the device did with only the greater one before it stays. | an admission with and one without the right to manage; an act before and one after both are there | — |
| One log has one rule set: an entry of the other kind has no effect, and each rule set refuses to judge the other's log. | an admission in a group's log; a member added in a person's log | — |
| No entry and no content of a person's log leaves the circle of its admitted devices, on any way out: page, continuation, repair, content. A device that is removed gets nothing more from a replica that has the removal, also in the middle of an answer. | an admitted device; a stranger that has the genesis, a friend and the founder key; a removal between two pages | the exchange without the gate: a stranger gets every entry and a private text |
| A replica keeps its own copy of every entry, sealed: nothing done to an entry after it was written, handed in or served changes a replica, and an entry reached through the order or a view cannot be changed at all (a change throws), in a replica and in a copy of one. | an entry changed after writing and after handing in; a served page changed; the genesis; a held entry; a nested value reached through the order and through the settings | — |
| Whatever is handed in (a body, the list of contents, an entry, a genesis, a request) is read exactly once, into the bench's own form, and is plain data or refused. The check of the form, the id, what a replica keeps and what is handed back all work on that one copy and never look at what was handed in again. So either the writer refuses and its replica is as it was, contents included, or the entry is what was handed in, reaches a second replica under the same id, both see the same, and a second round sends nothing. | as a property over several hundred bodies made at random, on a group's log and on a person's by turns, plain ones and ones spoilt at the top or somewhere inside in 37 ways (undefined, not a number, a negative zero, a date, a function, a hole, an instance of a class, a getter, a hidden member, a hidden `toJSON`: the case that was found, a member named by a symbol, a list with a named member, a value that contains itself, any proxy, also one that changes nothing, a date or a map without its prototype, and others), with and without contents; one value at two places; values changed after they were handed in; entries and requests spoilt as a whole; the bound on nesting, the same for the writer and for the replica it hands to | a writer that writes the handed-in value down as it is and reads it again: it takes the hidden `toJSON`, undefined, a date, a hole. And four writers that are wrong about plain data: one leaves a content out, one writes under another kind, one another body, one an entry more |
| A name every object has is no entry: it is unknown like any other missing name. And a device or a field may be called so: it stands in the view and in reach like any other. | `toString`, `constructor`, `__proto__`, `hasOwnProperty` as a head, a predecessor and a content; a device `__proto__` that sets a field `__proto__` | — |
| The foundation orders and exchanges any log; it knows no rule. A log whose genesis names no rule set, or has not the form its rule set asks for, is not judged: the rule set refuses, and nothing is half done. | a group and a person without a founder, a log of a kind without a rule set: written, exchanged, equal on both replicas, and `judge` throws | — |
| An act that has not the form of its kind has no effect, and the rest of the log stays readable. | a setting without a field or without a value (null, false and 0 are values), an admission without a device or with a right that is none, a removal of nothing, a member without a name; a valid act after them, and the setting before them still standing | — |
| An answer during which the answerer takes something in is not taken for the whole. The answerer keeps nothing between pages, so an entry that comes to stand before the place the answer has got to is in no page; every page carries the answerer's heads, the round says that they changed (`moved`), and a new round is due. | a removal that reaches the giver after the first page: the round ends without a refusal and without a gap, says `moved`, the asker still has the removed device in reach; the new round brings exactly the one entry | — |
| Leaving a group is for good in this stand-in: a member added again after its leave is not added, the act is judged so, and its next act has no effect. | add, leave, add again by the founder, an act of the member | — |
| The same foundation and the same exchange carry a group. | add, add by the new member, leave; a late member catches up, with a lost page | — |

## Numbers

One run each on a laptop; no bound is fixed, and nothing but `order` and
`join` is measured. In particular taking entries in is not: a replica
copies every entry it takes, and what that costs is not in these numbers.

- Order of a chain, worked out in one pass over the entries without a set
  of ancestors per entry: 10,000 entries in about 0.02 s, 100,000 in about
  0.2 to 0.4 s.
- 1,000 entries beside one another, joined 32 at a time: about 0.03 s.
- The rule sets here are not measured and are not built for size: they
  work out the ancestors of an entry anew for every entry they judge.
- Lines of code in this bench, as the test counts and prints them
  (`lines of code`): foundation and exchange 235, rule sets 139, at the
  time of writing.
  That is a number about this bench and says nothing of what a library
  would share or save.

## Shown so that it is not mistaken for decided

Two managing devices that remove one another beside one another: both are
removed on every replica, nobody wins by height or id, nobody is in reach.
Under the decision that the main device couples and removes this does not
arise in the regular course (a device cannot pass the right to manage on).

## What it leaves out

- **The form of an entry.** No bytes, no signature. An id stands for a
  digest of the whole entry.
- **A replica that its holder changes by hand.** The boundary is what is
  handed to the bench. A replica is the bench's own state in the caller's
  hands; the tests change it by hand to build wrong runs.
- **Who wrote an entry.** The writer is a field. That a writer is who the
  field says is the signature's to show, and is not here.
- **Entries without effect are still there.** What was written beside the removal of its writer counts for
  nothing, and the rule set lists it (`fallen`): what such an entry carries may be another's (a friend's
  original, [RECEIVE.md](RECEIVE.md)), and what it says may be worth reading (a log the device opened,
  `log-many/RECOVER.md`). Only an entry that would count otherwise is listed: one of a writer that may not
  write, or without the form of its kind, is without effect for that reason. Why the rule set reads the log
  twice: whether a removal is in effect hangs on what stands before it alone, so the removals are known first,
  and all else is judged with them. That holds because the right to manage comes from the founder key alone and
  the founder key cannot be removed; the rule set checks that both readings have the same removals.
- **The rule works backwards.** An entry that counted on a device counts no more once the removal of its writer
  arrives beside it. Whatever a device did on such an entry has to be looked at again: what it shows is read
  anew from the log; a holder that ran it is started over ([ENCOUNTER.md](ENCOUNTER.md)); what went out to
  others (a release at the mediator, an acknowledgement, a document) stays out ([RECEIVE.md](RECEIVE.md)).
- **Questions that are not decided.** A removal and an admission of the same device
  beside one another (the removal holds here, whichever admission it
  meant). What stays of the acts of a device whose two admissions give
  different rights (here: what it did before both were there stays).
  A dispute about rights.
- **Bounds.** How many entries a replica holds back, for how long, from
  whom; the size of a page in bytes; how many heads a request names.
- **The carrier.** There is no mediator and no address. The gate says whom
  a replica answers, not how an answer gets there, and nothing here says
  what an operator sees.
- **Receiving from a friend** is its own bench on this foundation:
  [RECEIVE.md](RECEIVE.md). The rule set of devices has two kinds for it
  (`received`, `acked`); what they say is read there.
- **An encounter with real holders of the library** is its own bench:
  [ENCOUNTER.md](ENCOUNTER.md). The rule set of devices has two kinds for it
  (`act`, `took`).
- **What is kept for a later identifier of a relationship** is its own
  bench: [KEEPS.md](KEEPS.md). The rule set of devices has two kinds for it
  (`opened`, `heard`).
- **The library.** Nothing here is run against it. The group rule set is a
  stand-in, not the library's group log; the library's own group cases are
  not run on this foundation.
