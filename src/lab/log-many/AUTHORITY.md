# A log gets a root key that does not come from its first secret

A model over the logs of `side.ts` (`authority.ts`, runs in `tests/log-authority.test.ts`). Keys are names; who
holds a key is said by the run. No signatures, no directory of its own: which logs a person's new directory
lists is handed to the reader.

The question: the root key of every log is made from a secret that lies on every device of the person. One day
the secret shall lie on no device. Can a log that began under the old secret get a root key that who has the old
secret cannot use, cannot undo and cannot rival? Each answer is `yes`, `no` or `undetermined` (`rid`, `hers`).

## How a change is read

One reading serves all three ways and every question (`authority`, `rootAt`, `hers`). The changes are the edges
of a graph over the keys. An edge counts only if, by the past of its own entry, a change in effect (or the
genesis) had made its writer root; nothing is judged by a set kept across the log. The roots are the keys an
edge leads to and none leads on from. So two branches that lead to one key give that key once, the order in
which entries arrive changes nothing (but under the rule that asks for it), and there is always a root. A run
over 300 logs written by chance holds these for every way.

The same change made more than once, by devices apart on different pasts (the same writer, the same key, the
same next), is one change: a rule picks it with all its entries, and one change that follows any of the entries
follows it, whether the devices met before that change was written or after. Two different changes that make
one key root are not read together: a key that handed on where it knew of one of them only is root still by the
other (a limit of *both stand*, held as a run).

**A circle.** "A key that was root does not come back" can be held for each entry by its own past only. Across
branches that did not know of each other, a key can hand on along one and be made root along another. On the
word of the root key three devices can so write `r → n → x → z`, `r → x → z → n` and `r → z → n → x`; each alone
ends at one key, together the changes follow each other in a circle that nothing leaves. Such a circle is read
as what it is: every key of it is root, none is rid of. A circle that a change leads out of is no end; the roots
are where the line out ends. So this way cannot only not get rid of the old secret: after devices met it may
have no single root. Where the genesis commits, a place is fitted by one key, and a circle needs two lines that
commit differently from one place; that is `contested` and said. Over 300 logs written by chance, a committed
log that is not contested has exactly one root.

## Three ways

| Way | Is the old secret rid of? |
|---|---|
| A change in the log on the word of the root key that stands (`root` {to}) | `no` under three rules, `undetermined` under the fourth; and where devices changed apart there may be no single root (a circle of keys, all of them root) |
| A change the genesis has committed to (the genesis names the digest of the next root key) | `yes`, if the next key comes from nothing the old secret gives; `no` if it does |
| The log goes on in a new log whose genesis names the old log and its heads | `yes` for a reader that has the person's new directory; `undetermined` for a reader with the logs alone, unless the old genesis committed to the next key (then `yes`) |

### A change on the word of the root key

With nobody writing beside it, it works under every rule: the new key is root, the old one no more; what the old
key writes after the change or beside it is not written by the root (`rootAt`).

Who has the old secret writes a change of its own, at any later time, on a state from before the owner's. The
two stand beside each other, and a rule has to say which counts:

- **both stand**: the other key is root beside the owner's, for good.
- **the first in the order of the log**: the other entry is written on the genesis, stands lower and has it. The
  owner's change is undone, whenever the other one arrives.
- **the last in the order**: the old secret writes on until its entry stands higher.
- **the first a replica took in**: every replica keeps to what reached it first, and no entry brings two
  replicas to say the same. A device that is handed a log in the log's order gets the lower entry first.

Only changes beside each other are weighed. A second change by the old key that has the first before it counts
under no rule: its writer had seen the key's place taken.

The log alone does not carry it: whatever the root key may write, who has it may write too, and nothing in the
log says which of two entries beside each other was written earlier.

### A change the genesis has committed to

The genesis names the digest of the next root key. Only an entry written with that key counts, and it commits to
the key after it. The key that stands has no say in what comes next. Who has the old secret writes with every key
it has, before the change, beside it and after it: nothing counts, on every replica and in whatever order the
entries arrive.

Two devices that make the same committed change apart (the same key, the same next commitment) make one change:
nothing is contested, and after one change that follows either entry only the next key is root.

Two limits:

- **The committed key must come from nothing the old secret gives.** If it is made from the same secret, who has
  the secret changes beside the owner and commits to a key of its own (the log is contested), or changes first.
- **A log whose genesis commits to nothing gets no commitment later.** A commitment written afterwards is a
  change on the word of the old root key.

### The log goes on in a new log

The new genesis is a `side` like any, with a root key of the new secret, and names the old log and the heads it
goes on from. All that stood up to these heads is carried, each entry with the id it has; nothing is written
again, and every reference to an entry holds. What is written in the old log afterwards is not carried, whoever
wrote it. In the new log no key of the old secret is root.

Who has the old secret can continue the log too. Which continuation is the person's:

- A reader that has her new directory (found with the new secret) knows: the one it lists.
- A reader with the logs alone does not: `undetermined` for every continuation written with the old root key,
  however many it has seen; `no` for one written with another key.
- If the old genesis committed to the next root key, the logs alone say it: the continuation written with that
  key is hers. (Her root key named in a genesis that another key wrote is not.)

Cost for a person with 300 logs of 40 entries: 301 entries (a genesis for each log and one for the directory),
none of the 12 000 entries written again.

## What follows

- A log that only the person's own devices read can leave the old secret behind by going on in a new log, with
  nothing in its first genesis that prepares it: the devices take the new directory's word.
- A log that anyone else reads cannot, unless its genesis commits to a next root key that no device holds. For
  such a log the commitment has to be in the genesis from the start. This is the next-key commitment of did:webvh
  (`nextKeyHashes`) and KERI (pre-rotation); see `../wechsel/NOTES.md` for what it does in a relationship.
- Until the change, the old root key is root in every way. Nothing here shortens that time.

## Not modelled

- How a device comes to trust the new directory, and what the person does for it.
- A reader whose replica of the old log is behind the heads says nothing (`carried` gives nothing); how it gets
  the rest is not looked at.
- `side.ts` does not read `root` entries: who may change the control keys after a change of the root is said by
  `rootAt`, not by `side`.
- Two changes by the committed key beside each other are named as contested and not settled.

## Falsified

38 changes to `authority.ts`, each turns at least one run red: a change counts though nothing made its writer
root before it; the digest is not compared; any key writes a committed change; a key that was root comes back;
the first, the last and the first taken in exchanged; both stand takes one; a change after another is weighed
like one beside it; the log is read once and not until nothing moves; a place is taken on every branch; a key
that handed on anywhere is no root; a circle of changes has no root; in a circle no entry is the root's; a
circle with a way out is an end; the same change made twice is followed entry by entry; any change to a key
is the same change; a rule picks an entry and not a change; a change of a key to itself counts; the writer of a continuation is
weighed by the old log as it stands now; an entry beside or after the change is the root's; the key of the genesis is
root for good; a contested log is not seen; `undetermined` read as `yes`; all of the old log is carried;
something is said without the heads; the directory's list is not asked; one continuation seen is hers; a
stranger's may be hers; the writer of a continuation is weighed by another way than the roots; a genesis without
heads is taken; two committed continuations are both hers; two replicas of one continuation are two; the
continuation names no heads.
