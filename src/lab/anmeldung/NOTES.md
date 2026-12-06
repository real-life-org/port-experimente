# The demo's login service

A page a person logs into with the Web of Trust app: `https://anmeldung-demo.web-of-trust.de`. The service
has a DID of its own (did:webvh on its host) and signs its requests; the person is known to it by an
identifier the app keeps for this service (a did:vh log). The app's side is in `web-of-trust`
(`apps/wot-v3`, from #579 on); the protocol is the library's (`@real-life/trust-protocol` 0.40.0,
`./login-service`, README "The service's side of a login").

Nothing here checks a token, a log or a time. The service is the library's `createLoginService` plus
three things of its own:

- `keys.ts`: the service's signing keys, derived from one secret by number;
- `store-sqlite.ts`: the library's rows in one SQLite file (`node:sqlite`);
- `http.ts`, `page.ts`: the HTTP part and the page.

`service.ts` puts them together, `run.ts` reads the environment, `server.ts` and `init.ts` are the two
commands of the container.

## What a person sees

On a computer the page shows a QR code, on a phone one button that opens the app. The app names the
service by its host, which it verified from the service's DID log, and asks. After a confirmation the page
shows the name and the picture the person gave, and the identifier; it says that the identifier is a
trial, holds for this page only and lies in the app. Signing out ends the page's session; the identifier
stays in the app.

There is no wallet in the browser: the page needs the app.

## The HTTP part

| Route | |
|---|---|
| `GET /.well-known/did.jsonl` | the service's DID log (`didLog()`) |
| `GET /login/request/<id>` | the signed request of an open attempt (`requestObject`) |
| `POST /login/response` | the wallet's answer (`receiveForm`); status and body are the library's, sent as they are |
| `GET /` | the page |
| `POST /start` | begin an attempt (`start`); `geraet=gleich` for the same device |
| `GET /status[?vorgang=]` | the session's login; with `vorgang`, collect an admitted attempt (`collect`) |
| `GET /login/return?response_code=` | the way back from the app on the same device (`redeem`) |
| `POST /abbrechen` | give an attempt up (`forget`) |
| `POST /abmelden` | end the session |

What holds:

- **Every answer of a wallet's endpoint carries that endpoint's headers** (`loginResponseHeaders`), also a
  refusal, a body that is too long or too slow, and a fault. The headers are fixed before the body is
  read. The answer to the POST may be read by the origins of the app only (`WALLET_ORIGINS`: the web app,
  the Android shell, the iOS shell) and varies by `Origin`.
- **The body of the POST** is counted while it is read (`LOGIN_SERVICE_LIMITS.answerBytes`) and given up
  after the reading time; its media type must be `application/x-www-form-urlencoded`.
- **Answers are bounded in front of the library** (`ANSWER_LIMITS`): how many are checked at once, in all
  and from one address, and how many are taken in a minute from one address and in all. Who may read an
  answer says nothing about who may send one. A refusal reads no body and ends the connection. The
  address of a sender is the last entry of `X-Forwarded-For`: the service is reached through one proxy
  only (Caddy writes the peer it saw and takes no such header from a sender; the container publishes no
  port of its own).
- **A session is made only from a login the library handed out, and only in the browser that began the
  attempt.** `start` draws a secret, sets it as a cookie of that attempt (`__Host-v_<attempt>` for a QR
  code, `__Host-g_<attempt>` for the same device) and gives the library its hash as the attempt's
  binding. Every attempt has a cookie of its own, on both ways, so tabs and starts that overlap stand
  beside each other and no answer of one start touches the cookie of another. On the same device the way
  back carries only the code: the service offers it to the same-device attempts the browser holds a
  cookie for (the last sixteen), and the one it is for takes it; the others refuse it and use nothing
  up. The cookies of QR codes are never among them. A start on the same device leaves a browser with
  eight of these cookies at most: the ones in front (a browser sends the older first) are given up, at
  the service and in the browser, and an attempt of another tab of the same browser may be among them.
  This is no bound for starts that run at the same instant, which each see the cookies of before; the
  way back tries twice as many as a start leaves, so it takes nine such starts at once before an
  attempt is not tried. A way back that arrives in another browser makes no session, and the page says to
  go on in the browser that began. The code leaves the address with a redirect either way.
- **Every cookie has the `__Host-` prefix** (`Secure`, `Path=/`, no `Domain`): a browser takes it from
  this very host only, so another site under the same parent domain cannot plant a binding or a session.
  A cookie name that comes twice in a request is read as absent.
- **A cancellation that was reported** shows on the QR page ("Abbruch gemeldet") and ends nothing: the
  code stays good until it runs out. A new code does not give the one before up: a confirmation of it
  that was taken in time is still collected.
- The page says "signed out" only once the service answered so. Its exchanges have deadlines (a start and
  the first status ten seconds, a poll five): an answer that does not come is an error the page shows,
  and trying again begins with the session there may be. One start runs at a time.
- The page's own POSTs check `Origin`. The page sets everything of a login as text or as the source of
  an image, never as HTML, and loads nothing from elsewhere (`Content-Security-Policy`).
- Sessions live in memory (one hour): a restart ends them. One HTTP instance.

## The keys and the DID

The secret is a file with 64 hex digits (32 random bytes). Every key is HKDF-SHA-256 of it (no
salt, info `anmeldung-demo service key v1 <role> <n>`, role `update` or `auth`, n in decimal), 32 bytes,
the seed of an Ed25519 key. This derivation is fixed for the life of the service's DID.

`init` makes the store's file (exclusively: of two runs at once one makes it and the other is refused),
writes the first entry of the service's log into it and prints the DID. One file, one service. The DID
is the service's configuration from then on (`SERVICE_DID`). A start makes nothing and changes nothing
in the file on its way in (a file without the table is not a store): it opens only what the store
keeps and ends where there is no store, where it keeps no log of the DID configured, where the
DID does not live on `PUBLIC_ORIGIN`, or where the keys are not those of the log's head. Where `init`
fails after it made the file, the file is the operator's to remove before `init` runs again.

What the two commands print to stderr when they end is for the operator (a path, a database's word);
the secret's content is never in it.

**The store's file and the secret belong together and are backed up together.** The store is a SQLite
database in WAL mode: a copy of `login.sqlite` alone, taken while the service runs, may miss what is
still in `login.sqlite-wal`. Back it up with the service stopped (then the three files `login.sqlite`,
`-wal`, `-shm` as they lie), or with SQLite's own backup (`sqlite3 login.sqlite ".backup copy.sqlite"`). With the whole current
log and the secret the same DID opens again. Without them the service gets a new DID, and an app that
logged in before refuses the service under its host (it holds the old DID for it). What the store kept
about people (which head of whose identifier was admitted, a conflict it saw) does not come back from
the log and the secret.

**The bridge has a third file that belongs to them: `oidc-key.pem`** (beside the store in `DATA_DIR`),
the key its ID tokens are signed with. It is backed up and restored with the store and the secret.
Without it the bridge does not start; a new key made in its place (`bruecke-init` on a directory without
one) changes what `/jwks` serves, and a client can check no ID token signed with the old one (they live
five minutes). It is a private key, like the secret: whoever reads it can sign ID tokens in the bridge's
name. A copy is kept where only the operator reads it (encrypted, or on a medium of its own), and after
a restore the file is the service's user's alone again before the bridge starts (`chmod 600`, the owner
the one the container runs as), as `bruecke-init` made it. Where only the key is missing after a
restore, `bruecke-init` makes it: run it with the store and the secret restored and with `SERVICE_DID`
set to the DID that stands. It then opens the store as it is and makes nothing but the key. (Without
`SERVICE_DID` it would try to make the store and stop, because one is there.)

## The store

One file, WAL mode, `synchronous = FULL`. Every store is a connection of its own. A key is held as the
hex of its UTF-16 code units, so every text a caller may name is a row of its own, and a prefix is the
first code units of a key. A transaction is
`BEGIN IMMEDIATE`: the file's write lock is taken before a row is read, so two transactions never
overlap, whichever rows they name. The change runs once under the lock. The lock not had in time, or an
error before the commit: `failed`, nothing written. An error of the commit itself: `failed` where the
connection still holds the transaction (it is rolled back), `unknown` where it does not. Nothing is run a
second time by the store. A rollback that fails, and a commit whose end is not known, leave a connection
that may still hold the transaction: it is closed, and the next call opens a new one, so nothing
uncommitted is ever read. The connection is synchronous: while it waits for the lock (250 ms at most)
the process waits with it.

**What is gone from the store is gone from its files.** SQLite by itself only marks the pages of a
removed row free, and its write-ahead log keeps earlier versions of the pages it changed: a name or a
picture would stay readable in the files long after its row ran out. The store therefore writes zeros
over what is removed or written over (`secure_delete`), and after every sweep tries to write the log
back and cut it to nothing (a checkpoint). Once per start it tries to write the file anew as well, for
what was removed before the store did this.

What can be promised, step by step. A row that ran out is gone from the rows with the sweep that removed
it, for every read that begins after it. (A read transaction that another connection began before the
sweep keeps its earlier view until it ends, and still reads the row in it.) Its earlier bytes may still
stand in the write-ahead log until a checkpoint cuts the log: **what was removed is gone from the files
after the first sweep whose checkpoint succeeded.** For a file that was written before the store wrote
zeros (rows removed then were only marked free), one thing more must have come through before that
checkpoint: the rewrite of the file, once. The store tries both again at every sweep until each
succeeded. A connection that reads at the moment of a sweep (another process that looks at the store, a
backup that runs) holds the log, and it cannot be cut; the removed row then still stands in the log. The
next sweep tries again, every minute, also where it finds nothing to remove. The service's own
connection never reads across a sweep, so by itself every sweep comes through.

What a sweep cannot reach is what the file system or the disk keep of blocks they freed. A copy of the
files taken while a login is under way holds that login's rows.

## Running it

```sh
node scripts/build-anmeldung-server.mjs          # dist-anmeldung/server.mjs, init.mjs
export PUBLIC_ORIGIN=https://anmeldung-demo.example SECRET_FILE=./secret DATA_DIR=./data
deploy/anmeldung/make-secret.sh secret           # once; it never writes over a secret that is there
mkdir data                                       # secret and data are in .dockerignore
node dist-anmeldung/init.mjs                     # prints SERVICE_DID=did:webvh:…
SERVICE_DID=did:webvh:… node dist-anmeldung/server.mjs
```

The app reaches a service over https on the host in its DID only; locally the tests stand in for that
(below).

## On the server

The demo runs on the host `anton` under `~/apps/anmeldung-demo/` with `deploy/anmeldung/docker-compose.yml`:
the image `ghcr.io/real-life-org/anmeldung-demo:did`, behind Caddy, on the Docker network `net`, with the
volume `anmeldung-data` and the file `secret` beside the compose file. It was set up once:

1. the file `secret`, with `deploy/anmeldung/make-secret.sh` (run as root or as uid 1000 in the directory
   of the compose file): 64 hex digits from `/dev/urandom`, mode 400, owned by the container's user. The
   script ends where the file exists and never writes over it: another secret is another service, and
   the store does not open under it;
2. `docker compose run --rm --no-deps app node init.mjs`, and its line into `.env`;
3. `docker compose up -d`.

A new build is pulled by hand (`docker compose pull && docker compose up -d`); nothing updates the
container by itself. The volume and `secret` are backed up together (see "The keys and the DID").

The app speaks this form from web-of-trust#579 on. An app of the earlier form (3.3.1 and before) cannot
log in here, and one endpoint cannot serve both forms.

## The bridge

`bridge.ts`: the same login with the app, handed on as OpenID Connect to one client, an identity provider
that takes the bridge as a source (Authentik's OpenID Connect source is the one it is built against). The
bridge is a service of its own with a DID of its own: for the app, the bridge is the service a person
logs into, and the client gets the same identifier for the same person at every login. Which `sub` a
service behind the client sees is the client's matter.

```
browser ─▶ client ─▶ /authorize ─▶ the page (QR code / button) ─▶ the app confirms
browser ◀─ client ◀─ redirect with a code ◀─ the library handed a login out
          client ─▶ /token (code, its secret, the PKCE proof) ─▶ ID token and access token
          client ─▶ /userinfo (access token) ─▶ sub, name, preferred_username, picture
```

The login with the app is shared with the demo (`http.ts`: the wallet's exchanges, the attempts, their
binding to a browser); what a login is good for is a front of its own (`Front`): the demo makes a
session of it, the bridge a code for its client.

| Route | |
|---|---|
| `GET /.well-known/openid-configuration`, `GET /jwks` | discovery and the public key of the ID tokens |
| `GET`, `POST /authorize` | the client's request; then the page at `/?t=<transaction>` |
| `POST /token` | the code for an ID token and an access token (`client_secret_basic`, PKCE S256) |
| `GET`, `POST /userinfo` | the same claims, for the access token |
| `POST /abbrechen-anmeldung` | the person gives the request up: back to the client with `access_denied` |

What holds:

- **One request of the client is one transaction, and it ends once:** with the first login one of its
  attempts brings (the page renews its QR code, so there may be several), with the person giving it up,
  or with its time (ten minutes). The end and the code are written in one step; a later login of another
  attempt makes no second code.
- **A request names one of the client's registered addresses,** and everything that comes of it goes to
  that one and nowhere else: its code, a fault, its being given up. A client that is reached under
  several names (an identity provider with two host names makes its callback from the name it was
  called under) is registered with an address for each, up to eight; an address that is none of them,
  also one that only looks alike, stays at the bridge.
- **A code** is good for a minute and for one exchange: by the client with its secret, the
  `redirect_uri` the code was sent to (another registered one is refused and uses nothing up) and the
  PKCE proof. PKCE with S256 is
  required (Authentik's source has it off by default: it is switched on in the source's settings). What
  is wrong uses nothing up and ends nothing. A second exchange with the right proof is refused, and the
  access token of the first is good no more, for as long as it would have lived (a code and its access
  token are one row, so each of these is one step on that row); an ID token already handed out stays
  valid for its five minutes, and a session the client made is the client's.
- **A transaction and a code belong to the registration they were made under.** The store keeps the
  client's id and its addresses (as a set: their order says nothing) with a generation that goes up
  with every change of either, also when an address is added or taken away. The generation says which
  client and which addresses, not how they are kept: a store written by a bridge that knew one address
  is read as that set of one, keeps its generation, and its rows of requests and codes (which name no
  address) mean that one
  (`bridge/registration`), and every row carries the generation it was made under. After a change what
  was begun before makes no code and no token, at the old address or the new, also where the earlier
  registration is set again. A restart with nothing changed keeps the generation. A process that still
  runs while another one was started with another registration decides nothing any more: every step of
  the bridge reads the registration's row in its own transaction, and where that is not the one the
  process runs under, it begins no request and sends no answer to its former address, whatever the
  answer (the browser stays at the bridge), makes no code, exchanges none and sweeps nothing. The
  registration is written last in a start, once everything is checked and the bridge listens: a start
  that fails before that writes nothing. Two limits: where the store's answer to that last write is
  lost, the start fails although the registration may stand (start again); and the store's sweep is a
  step of its own, so a process that is replaced between its look at the registration and its sweep
  sweeps once more by its own clock (two processes on one store file share a clock).
- **A registered `redirect_uri`** is an https address without any `#`, written as a URL parser writes
  it itself: it is sent to browsers as it is written, so only the writing with one reading is taken. A
  host in capitals or outside ASCII (write the `xn--` form), the default port, a missing path, a space,
  or a backslash before the query are refused at the start, and the refusal says the writing that would
  be taken. What it carries in its query
  stays in every answer as it was registered, character for character (what an answer adds comes after
  it); it must carry none of the parameters an answer sets (`code`, `state`, `error`,
  `error_description`, `error_uri`, `iss`), and the bridge does not start with one that does.
- **What was seen run out stays run out.** A code whose time was over at an exchange with the right
  proof is removed; one seen so by the browser that asks to be led on again too; an access token seen
  after its time is ended in its row; a transaction seen after its time gets its end written. A clock
  that goes back brings none of them back. Seeing and writing are one transaction: where the store
  fails, the answer is a fault (500) and not "run out". (What nobody asked for while it was run out was
  not seen.)
- **The number of requests begun is bounded** (`BRIDGE_LIMIT`, 2000 per window of ten minutes unless
  told otherwise): a request makes a row, so the bound stands where the row is made. The windows are
  fixed, one after the other, so across the edge of two up to twice the limit may be open at once. The
  client is told `temporarily_unavailable`.
- **`sub` is the person's DID** as the library handed it out, in the ID token and at `/userinfo` alike
  (Authentik asks `/userinfo` first). The bridge gives no identifier of its own. `name` and `picture` go
  along where the person gave them. `preferred_username` is a proposal for the client's account
  (`usernameOf`): the name in a plain form with a piece of the identifier (ten hex digits of its hash),
  or a neutral one, so that the client need not ask and two people of one name seldom collide. A
  collision is the client's to settle; an account is found by `sub`, never by this name. Nothing else is
  given: no e-mail address, no group, whatever the scope asks.
- **Two scopes are known, `openid` and `profile`, and a client gets those of them it asks for.**
  `openid` is required and gives `sub`. `name`, `preferred_username` and `picture` are given with
  `profile` only, in the ID token and at `/userinfo` alike. The token answer says the scope that was
  granted. (Authentik's source asks for `email openid profile`.)
- **A request that is not the registered client's stays at the bridge.** Every other fault of a request
  goes back to the registered address with `error` and the request's `state`, a fault of the store while
  the request is begun among them (`server_error`). Where the store cannot say whether the address is
  still the registered one, the fault stays at the bridge (503).
- **Not there, and said so:** no `auth_time` (the library does not hand out when a login was admitted),
  so `max_age` and `prompt=login` are refused; `prompt=none` is `login_required`; there is no session at
  the bridge, every login goes through the app once. `nonce` is taken where it is sent and not required.
- **What the bridge keeps, and for how long:** rows of a transaction, a code and an access token in the
  service's store (codes and tokens as hashes), each with its end: minutes. While a login is under way
  these rows and the library's hold the person's identifier, and the name and picture the person gave.
  They are swept once when the start is complete and every minute from then on (sweeping begins at one
  place, after the registration is written: a start that fails has removed nothing), and what is gone from the store goes from its files too; when, is said under "The store".
- **What stays about a person is one thing:** the identifier, with the head of its log, in the library's
  rows. Without it a key change would lock nobody out: whoever held an old key could show the log as it
  was before the change, and the bridge could not tell. So the store holds a list of the identifiers that
  ever logged in. Not there: a way to take this from the bridge's hands (the head attested by witnesses
  and shown by the wallet, as did:webvh knows them).
- **No record of a request.** The bridge writes no access log: no identifier, no address, no time of its
  own. Every ten minutes in which anything happened it writes one line of counts by kind (`COUNT_EVERY_MS`:
  logins that made a code, requests begun, and every refusal of its own endpoints by endpoint and error:
  a refusal is counted at the one place it is answered), to stdout. An operator sees that
  logins come through or fail and which kind of refusal there was, not who or from where. The addresses
  of senders are held in memory only, for the bounds on answers.
- The ID tokens are signed with RS256 under a key of the bridge's own (`oidc-key.pem` beside the store,
  made once by `bruecke-init`, complete or not at all), apart from the keys of the service's DID. The
  JWKS holds this one key: a change of the key with an overlap (the old one still served while tokens
  signed with it live) is not built.
- The client's secret is taken as it is sent in the Basic header, and form-encoded as RFC 6749 says.

On the QR way the address that leads on to the client comes in an answer to the page's poll. If that
answer gets lost, the next poll of the browser that began the request is led on again: the code is
replaced by a new one in one step (the first is good no more, and the new one has the first one's time),
as long as it is neither exchanged nor run out. After that the page can only say that the login ended,
and the person begins anew at the client. For this the transaction's cookie is not cleared with the
answer that leads on (it runs out with the transaction's time): a browser that got the head of that
answer and not its body asks again as it is. Only the page's own asking is led on: a request that
another site makes the browser send (`Sec-Fetch-Site` other than `same-origin`) is not, so nobody else
can use a code up.

A code and an access token are written `<transaction>.<random>`: each names the one row of its
transaction, so the bridge reads nothing ahead of a step to find it, and askings that overlap (a page
loaded again while the poll of the page before is under way) are all led on: the code of the one that
came last is the good one.

An attempt is linked to its request in one step with the look whether the request is still open. Where
it was given up or ran out while the library made the attempt, no link goes to the browser, the attempt
is given up, and the page is told that the login is over.

A login is taken out of the library (which hands it out once) only by the process of the registration
that stands; a replaced one answers a poll with "pending" and a way back with 503, and uses nothing up.
The look and the taking are two steps (the library's is its own).

If the store fails after the library handed a login out, that attempt cannot be taken again, and the
request is as it was (or, where the answer of the store was lost, has its code already). The browser is
not told that the login ended. The page asks by the login's name whenever it has no attempt to wait
for (at its beginning, and before it shows a new code): where the code was written after all it is led
on, else the QR page shows a new code, and on the same device (where the browser is sent off the address
with the code to the page of its request) the person begins again.

The names of the schemes `Basic` and `Bearer` are taken in any case.

Running it: the environment of the demo, and `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET_FILE` (at least 32
characters), `OIDC_REDIRECT_URI` (one address, or several apart by blanks), optionally `BRIDGE_NAME`
(the name the page shows). `node
bruecke-init.mjs` once, then `node bruecke.mjs`. The image holds both beside the demo's commands.

Run by hand against a real Authentik (2026.8.7 in containers, last on 6 December 2026), in Chromium with TLS in
front of both and the library's wallet: an OpenID Connect source with the endpoints given one by one,
`pkce: S256`, `authorization_code_auth_method: basic_auth`, `user_matching_mode: identifier` and the
default source flows. Authentik sent `client_id`, the registered `redirect_uri`, `state`, the S256
challenge and the scope `email openid profile`. The first login made an account without asking (user name
as `usernameOf` proposed it, the name as given, the source connection's identifier the person's DID); the
second login of the same person landed in the same account through the authentication flow; a person who
gave no name got the neutral user name, again without a question. What an account from a source may do
in Authentik afterwards (its default sends such a user to "permission denied" at the user interface) is
Authentik's configuration. Not run: Authentik's discovery of the endpoints from the well-known address
(it needs the bridge under its real https name), and the app on a phone.

## Tests

- `tests/anmeldung-store.test.ts`: the store against the library's `loginStoreContract` on connections of
  their own to one file, and against the database itself: a lock another connection holds, a commit that
  ends in each of the three ways (seen from a second connection), a rollback that fails, a change that
  throws, the sweep's prefix.
- `tests/anmeldung-bruecke.test.ts`: the bridge over real HTTP, with a client that does what an OpenID
  Connect source does, browsers with their cookies and the library's wallet: both ways; one request with
  two confirmed attempts; a code exchanged once and only rightly; requests that are not the client's; a
  transaction and its browser; the three times, each at its last millisecond; discovery and the key; the
  scopes; an answer that leads on and is lost, whole or after its head; a store that fails at a request,
  after a login was handed out (written or not) and where something is seen run out; a clock that goes
  back after a code, a token or a request was seen run out; a registration changed and set again; a
  second process with another registration beside the first.
- `tests/anmeldung-dienst.test.ts`: the service over real HTTP on 127.0.0.1. The library's own wallet
  (`createHolder` with `login`, its `limitedTransport`) logs in on both ways; the service calls itself
  `https://dienst.example`, and only the `fetch` handed to the wallet's transport lays that origin on the
  listener. Browsers with their cookies: the one that began collects, another gets nothing; a way back
  in another browser; a second start on the same device; a cancellation; giving up; a cookie planted
  beside the right one. The headers of every
  answer of a wallet's endpoint; the bounds; a body that does not come (a raw socket); a fault of the
  store; a restart (the same DID, the same log, the same identifier for the same person); the starts
  that must fail and make nothing; two inits at once; the keys.

The page's script has tests of its own (`tests/anmeldung-seite.test.ts`: the script as it is against a
document of stubs, a `fetch` whose answers the test holds, and the test's clock; among them a tap sent
twice, a code that cannot be renewed, answers that do not come). Beside them the page was run by hand in
Chromium against the service behind TLS (both ways with the library's wallet, a cancellation, signing out, the way back in another
browser, the `__Host-` cookies as the browser takes them). On the public host, with the app on a phone: the
QR way (5 December 2026, a debug build of the app at web-of-trust#579). Not tested: the same device on a
phone (the hand-over to the app and back).
