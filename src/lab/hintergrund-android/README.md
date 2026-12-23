# Background probe (Android)

A small native app that answers one question: can an Android device, in the
background, without the app open and with the device locked, look at the
mediator whether mail waits, and then show a notification?

It is a test instrument for test devices. It has its own package id and test
accounts, shares nothing with the Web of Trust app, has a debug build only,
and asks nothing but a local test mediator.

## What runs

A `WorkManager` job (one-time, with a delay, no constraints) goes through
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
- "The job did not start" needs 60 s of watching past the due time with the
  situation shown throughout. A maintenance window is too short for that, so
  there it is never said.

A control counts as failed as it should only for the one reason it was made for:
nothing deposited, a status of 0 and an empty list; or no key in the keystore.

The keystore key asks for no confirmation and works while the device is
locked. That relaxation is wanted here, for test accounts only. Every scene
makes a new account with its own key, DID and sign-in, and its message comes
from a fresh sender. Keys, tokens and message texts are never written down.
The driver deletes the key and uninstalls the app at the end; the app also has
a button that deletes the key.

## Files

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

A run of all scenes takes about ten minutes. Scenes can be named: `background
killed locked swiped doze window stopped`, and the controls `no-mail` and
`no-key`, which are made wrong on purpose and must fail at stage 6 and 2. The
logs go to `runs/` (not committed); `laptop.mjs judge <file>` reads them again.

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

## Results: emulator only

23 December 2026, Android 14 emulator (API 34, Google APIs, x86_64, WebView
113), mediator 0.66.0 on the same machine, one run of all scenes. **An
emulator shows that the sequence works. It does not show what a phone does**,
with its maker's power management, its radio and its WebView.

| Situation | Result | Job started after its due time |
|---|---|---|
| app in the background | all seven stages: yes | at once |
| process ended (`am kill`) | all seven stages: yes | 31 s |
| device locked | all seven stages: yes | at once |
| swiped away from the recent apps | all seven stages: yes | 24 s |
| Doze (forced), process ended, device locked | stage 1: no, watched for 71 s; the rest not run | - |
| maintenance window of Doze (forced), process ended, device locked | all seven stages: yes | 9 s; the window was opened no earlier than 5 s after it |
| forced stop | stage 1: no, watched for 70 s; the rest not run | - |
| control: nothing deposited | fails at stage 6: the mailbox is empty | at once |
| control: key deleted | fails at stage 2: there is no key | at once |

From start to notification a run took 1.4 to 2.2 s, most of it the sign-in,
with 11 to 21 samples during it.

Not shown: any phone; when a phone enters Doze by itself and how often it opens
a window; a periodic job; more than one account; battery; a mediator behind TLS;
the time before the first unlock after a restart, when the app's files are still
closed.
