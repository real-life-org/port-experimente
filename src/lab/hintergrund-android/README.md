# Background probe (Android)

A small native app that answers one question: can an Android device, in the
background, without the app open and with the device locked, look at the
mediator whether mail waits, and then show a notification?

It is a test instrument for test devices. It has its own package id and test
accounts, shares nothing with the Web of Trust app, has a debug build only,
and asks nothing but a local test mediator.

## What runs

A `WorkManager` job (one-time, with a delay, `NetworkType.CONNECTED`) goes through
seven stages. Each step writes an entry on the device when it has ended, with
both clocks, a random name of the process and what the system says at that
moment: locked, Doze, screen, app open.

| Stage | Shown by |
|---|---|
| 1 job started | an entry of the worker |
| 2 key readable | the seed of the account opened with a key of the Android keystore |
| 3 WebView runs JavaScript | a call from the bundled page, in a WebView without a window |
| 4 WebCrypto | a published SHA-256, and AES-GCM there and back |
| 5 signed in | a token from the mediator's challenge and answer, over HTTP |
| 6 known test message seen | the status counts what `/fetch` (`DoNotDelete`) names, and the message put there for this scene is among it |
| 7 notification posted | the system lists the run's notification and names a time (`getPostTime`) within the run |

`judge.ts` is the only place that says yes, no or undetermined, from the
entries alone. What has no entry is undetermined, "not run".

**The situation is shown, not assumed.** A loop in the device's shell reads the
state from outside, several times a second: Doze, lock, the app's process, the
recent apps, the open screen, the stopped state. A stage gets a yes or a no only
if the last sample before the start, every one during the run and the first one
after it show the situation, and the app's own entries agree. If a sample is
missing, differs, or more than 5 s pass without one, all seven stages are
undetermined.

- Process ended: the old process was seen, then none, and the run has a new one.
- Doze: `IDLE`. Maintenance window: `IDLE` before, `IDLE_MAINTENANCE` during
  the whole run.
- "The job did not start" needs ten minutes of watching past the due time with
  the situation shown throughout, three in Doze and after a forced stop, where
  the system holds jobs back. A maintenance window is too short for that, so
  there it is never said.

**The network is asked for, and its state written down.** At the start of the
job and at every change the app notes what the system says of its own network:
`open`, `blocked` (there is a network, but not for this app) or `none`. If no
answer of the mediator came in time and the network was reported blocked for the
whole of that step, the stage is a no with the reason `net-blocked`. That names
two observations made together; that the one caused the other is not shown. If
an answer had begun, if the network was blocked for a part of the step, or if
there was none, the stage stays undetermined and says so. What belongs to a step
goes by the order of the entries; `stopped` ends none.

A control counts as failed as it should only for the one reason it was made for:
nothing deposited, a status of 0 and an empty list; no key in the keystore; or
no answer at the sign-in while the network was reported blocked, for a job that
did not ask for it.

A scene that breaks off, such as one without an account, is undetermined with
its reason, and so is one whose log on the device cannot be read whole at its
end; the next one is played. The account is asked for once more after
a network error, and the report says so. The worker asks for no second try, but
WorkManager may start it again by itself, for instance when the network goes away
during the run. Only the first run is read, and the driver stops watching at the
end of a run: a result says nothing about what a later run would have done. The
log is written after every scene and at the end, also after an error or Ctrl+C.

The keystore key asks for no confirmation and works while the device is
locked. That relaxation is wanted here, for test accounts only. Every scene
makes a new account with its own key, DID and sign-in, and its message comes
from a fresh sender. Keys, tokens and message texts are never written down.
The driver deletes the key and uninstalls the app at the end; the app also has
a button that deletes the key.

## The week

The run above asks whether a look works at all. The week asks how it goes when nobody arranges anything: how often a
periodic job really looks, how long a message waits until the device tells of it, and what a look costs.

- **The job.** A `PeriodicWorkRequest` every 15 minutes, the shortest Android allows, with `NetworkType.CONNECTED`. It
  visits 10 accounts (up to 300), in a new order each time, four at once. Each has its own key, DID, sign-in and token; no
  token is kept. A visit asks for the status only and touches no message.
- **The notification.** Posted when an account has more waiting than was told before.
- **The button "Take the messages"** in the app fetches and releases them, as the recipient. Press it at times fixed
  beforehand, whether or not the app has told of something. Opening the app alone does nothing: another app could do that.
- **The messages.** `week/send.mjs` puts them into the mailboxes at times drawn before the start, on average one in two
  hours. What came due while it was not running is written down as missed. Every attempt is on disk before it is made; one
  that got no answer counts as not proven and is never made again.

`week/judge.ts` reads the two logs. Each message proven stored is *told* in the background, *opened* (found when the app
was opened and the button pressed), still *waiting*, or *undetermined*. A visit whose count does not fit the deposits
proves nothing. The mediator's clock orders deposits and visits: it names its second in every visit, and before and after
every deposit. The device adds the time since it started, which nobody can set. The device's wall clock and the sender's
are not used. A delay is given as the longest it can have been; the report says by how much it may have been shorter.

The reading claims little where little is known:

- *Told*, and after how long, is said only if a look since the same start of the phone lies before the deposit. All looks
  since then must fit the phone's counter; if one shows that the mediator's clock was set, no outcome and no delay is
  given for the whole week. A step of less than about two seconds can go unnoticed, and so can one that was taken back
  before the next look.
- What waited while the phone restarted is undetermined. Gaps between looks are not given across a restart.
- If taking the messages broke off, or its end is not in the log, what was there and not confirmed is undetermined.

In the shares and percentiles, what was opened first or still waits stays in the denominator; a percentile not
reached is called that. The ends of the app's process (swiped away, stopped, killed) are read from the system.

```sh
export MEDIATOR_DID=did:peer:2...
node src/lab/hintergrund-android/week/drive.mjs start --base <address for the device>   # prints the folder
node src/lab/hintergrund-android/week/send.mjs  <folder>    # for the whole week, on a machine that stays on
node src/lab/hintergrund-android/week/drive.mjs pull  <folder>    # a look in between; the week goes on
node src/lab/hintergrund-android/week/drive.mjs stop  <folder>    # the log, then keys and app are gone
```

Every week has a name of its own. It stands in `week.json` and in every entry of the app and the sender. `pull`, `stop`
and `judge` do nothing with a log that holds another week or other accounts, the app ends no week but the one named, and
no second week starts while one is running. The folder is made before the device is touched, so `stop` also cleans up after
a start that broke off. Without the folder, the button "Stop and delete the keys" ends a week.

The app is one package, so one driver at a time uses a device, `laptop.mjs` included, and neither installs nor removes
the app while a week is running on it. That, and that only one sender runs for a week, rests on locks of the operating
system (`flock`), which end with the process. They hold on one computer, not between two.

`--accounts`, `--hours` and `--mean` (minutes between two messages) change the plan. Away from the laptop the mediator
has to be reachable: a test mediator of its own over https, whose DID is a `did:peer:2` that names exactly that address.
`mediator.web-of-trust.de` is refused by name.

What the operator sees: the accounts of one device sign in within seconds, from one network address, and the WebView may
send them over one connection. That is the boundary named for the whole approach; the probe does not hide it.

## A pickup key of its own

In the scenes above and in the week the device holds the account's own key. In the scenes named `pickup-…` it holds none.
For each account it makes a key that is related to nothing else, and the account lets that key look: it signs a
`muxGrant` (`messaging/mux/grant/0.1`) with the scope `pickup` alone and a short life. The accounts' keys are on the laptop
(`owner.mjs`), which signs and takes back the grant, and receives the mail. In an app this is the unlocked app.

**One look:** the pickup key signs in, opens a `didcomm-mux` connection until the mediator says `ready` and `attached`,
asks for the account's status, asks for the delivery if something waits, and closes. An answer counts only if `ready` and
then `attached` came within the deadline, with the scope `pickup` alone and never another one, and the connection still carries the account when
the answer is there. Before that is asked, everything the connection has received is read, within the same deadline. What the
mediator has said and the device has not received yet, it cannot know. Without `attached` it asks all the same, because only the refusal shows that there is no grant. It never opens `tsp-mux`, never
acknowledges and never deletes. A page cannot set a header for a WebSocket; the mediator takes the token as the
subprotocol `bearer.<token>`. `didcomm` is offered as the second choice, and a mediator without multiplexing picks it.

**What the device says at the end** is one of three words: `mail`, `none`, `no-look`. Only `mail` posts a notification.
`none` needs a whole look: the count is zero; or every message counted is the mediator's own, each with a sender that could
be read, fewer than the 100 a delivery names at most, and a second count after it is the same. The second count is there
because the mediator also limits a delivery by its size and does not say what it left out.
An expired, revoked or missing grant, a mediator without multiplexing, a timeout and an answer that is not sound are all
`no-look`, with the reason in the step that ended the look. None of them is `none`, and none falls back to another key.

**Mail and the mediator's own messages.** The mediator tells an account that it has grants (`grantsPresent`) with a message
in the account's mailbox, and the status counts it. Every scene with a grant has such a message waiting. There are two ways to tell
it from mail:

| Way | Holds |
|---|---|
| the count, compared with what is left once the account has taken everything | only while the account takes everything after every sign-in. The mediator stores the message after the sign-in that follows a change of the grants, and the sign-in does not wait for it. An account that signs in and does not take it, here on purpose, leaves a count of 1 over 0, and nothing is there |
| the sender on the envelope, by `delivery-request` | in every scene here in which a delivery was answered. The sender stands in the clear, in the TSP envelope as in the DIDComm one (`skid`); what the mediator itself sent is no mail. An envelope that is not whole names no sender. No envelope is opened, so the device does not check the sender: who writes the mediator's DID on an envelope keeps it from being told |

The probe uses the second, and only if the count is not zero. It costs the transfer of the envelopes that wait, and the
mediator notes that they were handed over, which may shorten how long it keeps them (see the results).

`judge.ts` reads these scenes by the same seven stages. Stage 6 is a yes only if the accounts' side was shown
before the start (the grant as the mediator lists it, its end, the message of the mediator opened with the account's key,
the deposit), the entries are in the order of the steps, every answer came over a connection shown to carry the account,
and the device named exactly that deposit as mail, once. Each of the two ways above gets a yes, a no or an undetermined
of its own, against the deposit in the log. Where an entry or a field is missing that a yes rests on, it is undetermined;
the tests take out each one in turn, and name those that are not needed. A word that does not fit what the steps gave is a no. What
else a scene shows stands below the stages as claims of their own.

| Control | Has to fail at stage 6 with |
|---|---|
| `pickup-none`, `pickup-crossed` (the key of one account asks for the other), `pickup-expired`, `pickup-revoked` | the mediator's `session_mismatch` to the status request, while the connection stands and was not said to carry the account: `no-grant` |
| `pickup-no-mux` | the mediator picks `didcomm`: `no-mux` |
| `pickup-notice` | status and delivery name the mediator's message and nothing else, a second count is the same, and no notification |
| `pickup-count`: the device takes the mediator's messages for mail | the same answers, and yet the word `mail`; exactly one notification, the wrong one, has to be there |

`session_mismatch` does not say why. That a grant expired, was taken back or never was is known only to the account;
the device says for all of them that it cannot look.

**Two accounts (`pickup-two`, `pickup-crossed`)** have two keys on the device. Each goes through a WebView profile of
its own, which keeps its own connections. What follows is compared in `pickup-two` only, where the look is let in. The driver's `pass-on.mjs`, placed between the device
and the mediator, notes which DID is named on which connection, and `store.mjs` compares what the mediator has stored
for the two. Left out of that are the mediator's registers: the list of known DIDs, its own queue of what it sent, and the
lists of what expires in the same second. They name both accounts side by side; the log says which were left out, how
many, and which WebView profiles were used. DIDs are compared in memory: the app hands them to the driver, and neither
log has them.

```sh
# two local mediators: one with multiplexing (mux.yml), one without
export MEDIATOR_DID=did:peer:2... PLAIN_MEDIATOR_DID=did:peer:2...
export REDIS="docker exec mediator-test-mux-redis redis-cli"   # without it two claims stay undetermined
# port 7042 is the driver's own, and it passes on to the mediator
PROBE_PIN=1234 node src/lab/hintergrund-android/laptop.mjs run --device emulator-5554 \
  --base http://10.0.2.2:7042 --plain-base http://10.0.2.2:7037 pickup
```

## Files

- `owner.mjs`: the account's side of a pickup key. `store.mjs`: what the mediator has stored, from its Redis.

- `device.mjs`: one driver at a time, and none while a week is running.
- `week/`: `drive.mjs` (start, fetch, stop), `send.mjs`, `plan.ts`, `judge.ts`. `deposit.mjs`: one test message, for both.

- `judge.ts`: the reading of the logs. `sample.ts`: what adb's answers mean.
- `wire.ts`: sign-in, status, fetch; one place accepts answers, against one
  deadline, unpacking included. Used in the WebView, on the laptop and in
  the tests.
- `web/`, `build-web.mjs`: the page, bundled into the app's assets.
- `android/`: the Gradle project. `laptop.mjs`: the driver, `pass-on.mjs`: its
  way from the phone to the mediator.
- Tests: `tests/hintergrund-android-*.test.ts`, without a device. They take
  each kind of entry out of a complete log, and put altered copies of
  `judge.ts` through the same table, which each must fail. The driver runs
  against a stand-in for `adb` that fails on request.

## Running it

Needs JDK 17 or 21, the Android SDK (platform 36), `adb`, and the test mediator
of trust-protocol (`binding/README.md`, "A local test mediator").

```sh
export ANDROID_HOME=~/Android/Sdk
node src/lab/hintergrund-android/build-web.mjs
(cd src/lab/hintergrund-android/android && ./gradlew assembleDebug)

export MEDIATOR_DID=did:peer:2...            # from test-mediator/.env
# an emulator with a PIN set (adb shell locksettings set-pin 1234)
PROBE_PIN=1234 node src/lab/hintergrund-android/laptop.mjs run --base http://10.0.2.2:7037
# a phone in the same Wi-Fi: the laptop's own address there
node src/lab/hintergrund-android/laptop.mjs run --base http://192.168.x.y:7037
```

A run of all scenes takes about 25 minutes, more where jobs start late. Scenes
can be named: `background killed locked swiped doze window stopped`, and the
controls `no-mail`, `no-key` and `any-network`, which are made wrong on purpose
and must fail at stage 6, 2 and 5. `any-network` can only fail from Android 15
on, and not always there: see the phone below. The logs go to `runs/` (not committed); `laptop.mjs judge <file>` reads them
again.

**Reaching the mediator from a phone.** The mediator listens on the laptop's
loopback address only. If `--base` is an address of the laptop, the driver
passes connections from there on to it, for as long as it runs; whoever is in
that network can then reach the test mediator. A firewall on the laptop has to
let the port through. The app refuses a loopback address, so that `adb reverse`
cannot stand in for the phone's own network. The cable may stay in: for Doze
the driver makes the system believe it is unplugged.

**What the run changes on the device.** The simulated battery (`dumpsys battery
unplug`), forced Doze (`dumpsys deviceidle force-idle`), and the installed app
with its key. At the end, also after an error or Ctrl+C, the driver undoes all
three, asks the device whether they are undone, and prints the commands for what
is not. It prints them at the start too, in case it is killed:

```sh
adb shell dumpsys battery reset
adb shell dumpsys deviceidle unforce
adb uninstall org.reallife.lab.backgroundprobe
```

It never types a PIN into a phone; you unlock it, and swipe the app away, when
it asks.

## Why the job asks for the network

From Android 15 on the system keeps apps in the background from the network,
whatever version they target ([behavior changes](https://developer.android.com/about/versions/15/behavior-changes-all),
"Background network access restrictions"); the documentation points to
WorkManager. In the source (`android-15.0.0_r1` and `android-16.0.0_r1`,
`NetworkPolicyManager.isProcStateAllowedNetworkWhileBackground`) an app keeps
the network only while its process counts for more than `TOP_SLEEPING`, as it
does while the system runs a job of it.

WorkManager also starts due work by itself, inside a process that is still
alive. The system does not know of a job then, and the process stays in the
background. On an Android 16 emulator with the device locked:

| Job | Result |
|---|---|
| no constraint | starts on time in the living process, network blocked, no sign-in |
| `CONNECTED`, WorkManager 2.10.5 | the same: that version takes a blocked network for a connection |
| `CONNECTED`, WorkManager 2.11.2 | starts later, network open, all seven stages |

WorkManager has respected the block since 2.11.1
([release notes](https://developer.android.com/jetpack/androidx/releases/work#2.11.1)).
The first row is the control `any-network`; the second was a build of its own
for this comparison.

The job is not punctual. The alarm that ends its delay does not wake the device
(`TimeController`, `android-16.0.0_r1`), so it starts when something else does.

## Results

A result holds for the system named with it, and for no other. The report names
the Android version, the build and the package of the WebView. An emulator shows
that the sequence works. It does not show what a phone does, with its maker's
power management, its radio and its WebView.

### Android 16 emulator, 23 December 2026

API 36, Google APIs, x86_64, build BE2A.250530.026.F3, WebView
`com.google.android.webview` 133.0.6943.137, mediator 0.66.0 on the same
machine, one run of all scenes.

| Situation | Result | Job started after its due time |
|---|---|---|
| app in the background | all seven stages: yes | 22 s |
| process ended (`am kill`) | all seven stages: yes | 30 s |
| device locked | all seven stages: yes | 141 s |
| swiped away from the recent apps | all seven stages: yes | 37 s |
| Doze (forced), process ended, device locked | stage 1: no, watched for 191 s; the rest not run | - |
| maintenance window of Doze (forced), process ended, device locked | all seven stages: yes | 9 s; the window was opened no earlier than 5 s after it |
| forced stop | stage 1: no, watched for 190 s; the rest not run | - |
| control: nothing deposited | fails at stage 6: the mailbox is empty | 21 s |
| control: key deleted | fails at stage 2: there is no key | 21 s |
| control: locked, network not asked for | fails at stage 5: the network is blocked | at once |

From start to notification a run took 0.6 to 1.3 s.

### The week, a trial of 73 minutes on the emulator, 24 December 2026

The same emulator image and mediator, 10 accounts, one message in four minutes on average instead of one in two hours, no
charging, a PIN. The app was opened at the start and after 35 minutes; after that its process was ended (`am kill`).
Apart from the openings the device was locked. The app then still took the messages when it was opened, without the button,
and the clocks were compared in another way.

| | |
|---|---|
| messages stored | 24 |
| told in the background | 20, all within 30 minutes; 14 of the 24 within 15 |
| found when the app was opened | 4 |
| looks by the job | 5, each reached all 10 accounts; 17 minutes apart at the median, 23 at most |
| after the process was ended | the next look came 4 minutes later, in a new process |
| one look | 1 s at the median; 67 kB received and 85 kB sent on average |

A second trial of 28 minutes the same day, with the app and the reading as they are now: 17 messages, all told in the
background, 11 within 15 minutes and all within 30 (the longest 17), by two looks 19 minutes apart. No contradiction.

This shows that the parts work together and that the two logs agree. It says nothing about a phone, a night, Doze or
battery: the emulator never entered Doze, and it gives no figure for the charge used.

### Pixel 8 Pro with GrapheneOS, Android 17, 23 December 2026

API 37, build 2026121001, WebView `app.vanadium.webview` 159.0.8154.112.0: not a
maker's Android. Mediator 0.66.0 on a laptop in the same Wi-Fi. Three scenes,
one run each, the phone on the cable.

| Situation | Result | Job started after its due time |
|---|---|---|
| device locked | all seven stages: yes | 23 s |
| control: locked, network not asked for | did not fail: all seven stages passed | 0.2 s |
| swiped away from the recent apps | undetermined: the app was swiped away before the job was scheduled, not after | 188 s |

- **The control did not fail, so this run does not show that asking for the
  network is what makes the difference on this phone.** The job started with the
  network reported blocked, as on the emulator. 0.4 s later, before the sign-in,
  the network was reported open, and the look went through. In the earlier run
  below nothing got through; that it depends on timing is possible, not shown:
  that run had another version of WorkManager and no log to compare.
- In the swiped scene the app's entries say that every step was made, but they
  count for no situation. The phone had locked itself 2 s after the job was due;
  the job started in the second in which the phone was unlocked again. Whether
  the one caused the other is open.
- The account was made at the first try each time; the failure of the earlier
  run did not come back, and its cause stays open.

An earlier run that day broke off, with the probe as it was before (no
constraint, WorkManager 2.10.5, no log written). From the system's log: with the
app in the background and with the process ended the job reached the mediator,
83 s late in the second case. With the device locked it started on time, the
system had blocked the app's network, and nothing reached the mediator. After
that the app, opened again, made no account within 8 s.

### The week on a Pixel 8 Pro with GrapheneOS, 24 December 2026 to 1 January 2027

The phone and system of the section above, in everyday use, with no exemption from battery optimisation for the app. 10
accounts, one message in two hours on average over 168 hours, a test mediator 0.66.0 behind TLS on a server. The messages
were taken with the button on the third and the sixth day. The app went on looking for about a day after the last message.

| Messages | Stored | Told in the background | Undetermined | Until told: median | 95th percentile |
|---|---|---|---|---|---|
| all | 92 | 85 | 7 | 35 min | 5.9 h |
| stored by day | 65 | 61 | 4 | 17 min | 1.9 h |
| stored at night, 23 to 7 | 27 | 24 | 3 | 3.5 h | 7.5 h |

The reading classifies none as found only when the app was opened and none as still waiting; for the 7 undetermined
ones it says neither. The delays are those of the 85 told,
each the longest it can have been, by at most 7.1 s. 7 of the 85 were told within 5 minutes, 31 within 15, 56 within an
hour, 81 within 6 hours. The 7 undetermined ones were stored around the two restarts of the phone: no look since the restart
lies before them.

| Looks by the job | |
|---|---|
| number | 259: all accounts 247, a part 3, none 9; the system stopped 1 |
| from one to the next, median | 19 min by day, 23 min at night |
| longest | 10.7 h |
| over 4 hours | 8 times, 7 of them beginning between 22:00 and 5:00; two more gaps span a restart of the phone and are not counted |
| one look, median | 3 s; 1.5 s of processor time in the app's own process |
| traffic per look or opening, on average | 75 kB received, 75 kB sent |

- **By day the look mostly comes within the hour, at night it can stay away for most of the night.** The job asks for 15
  minutes, the shortest Android allows; the system decides. Why it held the job back is not recorded for each gap. Doze is
  the likely reason, not a shown one.
- **The charge used is not known.** The system gave no estimate for the app, and the traffic says nothing about it.
- One phone, one person's use, one week, and not a maker's Android.

### A pickup key, Android 16 emulator, 1 and 2 January 2027

The emulator image and WebView of the first section, two mediators 0.66.0 on the same machine, one of them with multiplexing on. All
fifteen scenes, and `locked` and `no-mail`, in one run with one build of the app. Two of them came out undetermined there and were
played once more, each alone, with the same build; their rows are from that: in `pickup-swiped` the three swipes did not
take the app away, and it stayed in front (the same in an earlier full run); `pickup-window` was broken off because the emulator
stayed locked.

| Situation | Result | Job started after its due time |
|---|---|---|
| app in the background | all seven stages: yes | 23 s |
| process ended | all seven stages: yes | 34 s |
| device locked | all seven stages: yes | 21 s |
| swiped away (played once more) | all seven stages: yes | 31 s |
| Doze (forced), process ended, locked | stage 1: no, watched for 190 s; the rest not run | - |
| maintenance window (forced), process ended, locked (played once more) | all seven stages: yes | 9 s |
| forced stop | stage 1: no, watched for 190 s; the rest not run | - |
| two accounts, each with its own key, locked | all seven stages: yes | 153 s |
| the seven controls, locked | each failed at stage 6 with the code it was made for | 21 s |
| with the account's own key: `locked`; `no-mail` | all seven stages: yes; failed at stage 6 as it should, the mailbox empty | 21 s |

After that run the look was made stricter twice: a mediator that attaches the account with the right scope, and then says another
one, is not relied on any more; and the connection is read after the last thing a step waits for. No scene here brings either
about; the tests do. Each time scenes were played again with the app built from it, in one run without a repeat, and came out
as in the table: first `pickup-background`, `pickup-locked`, `pickup-two`, `pickup-notice`, `pickup-count`, `pickup-revoked`,
`pickup-no-mux` and `locked`, then `pickup-locked`, `pickup-two`, `pickup-notice` and `pickup-no-mux`. The other scenes were not
played with the last build. The jobs started 0.2 to 140 s after the due time, and not the same scene by scene: the times are
single observations. The numbers below are from the first run; `pickup-two` gave the same later, with 26 records in place of 25.

- **In no scene named `pickup-…` did the device hold a key of the account**, and after every run of these that took place, what
  had been put there, the deposit, the mediator's message or both, was still in the mailbox of the account that was asked for. In the two scenes with a second
  account its mailbox was not looked at.
- **The count alone does not tell.** After the account had taken everything the count was 0. In the scenes with only the
  mediator's message it was 1, with nothing there. The envelopes named it as the mediator's in every scene in which a
  delivery was answered.
- **Handing over and keeping.** The expiry is read from the mediator's store before the start, and again after the run before the
  account asks for anything. With the setting of the production profile (`LIMIT_DELIVERED_EXPIRY_SECONDS=0`) it did not move.
  In a further run with 3600 it came forward by 601,136 s, from seven days to an hour after the handover. That it is the
  `delivery-request` was read step by step from the laptop, by hand and not in a log kept here: after the connection and after the status nothing had changed, after the
  delivery the message was noted as handed over, and with 3600 its expiry had moved. What another mediator has set cannot be
  read from its answers here.
- **Two accounts.** Outside the registers no DID, hash or UUID stood on both sides in the mediator's store (24 and 25
  records). Left out were four records that name both accounts: the list of known DIDs, two of the mediator's queue of what it
  sent, and one list of what expires in the same second. The operator can read from them what happened at about the same time. An
  earlier run, 21:03 UTC on 1 January, had counted four shared: its comparison left out the list of known DIDs alone. Which
  four they were was not written down; the queue and the lists of expiry, left out since, are records of that kind.
- **Connections.** None carried both keys: one connection was seen for the first key, three for the second. Each key had a WebView profile of its own. In two
  earlier runs with the profiles taken out it was the same, so it is not shown that the profiles are what keeps them apart in this sequence.
- The two keys are made known one after the other, and only one of them looks. Both come from one network address.

Not shown for a pickup key: a phone; a week; many accounts; battery; a connection through TLS; renewing a grant, and
what happens to one that is about to expire; a mediator that answers the connection without `ready`, except in the tests.

Not shown: a run of all scenes on a phone; a phone with a maker's Android; when a
phone enters Doze by itself and how often it opens a window; battery; more than
10 accounts on a phone; the time before the first unlock after a restart, when
the app's files are still closed.
