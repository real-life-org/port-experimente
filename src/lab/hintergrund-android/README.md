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
| 1 job started | an entry of the worker, and the situation seen by `adb` before it |
| 2 key readable | the seed of the account opened with a key of the Android keystore |
| 3 WebView runs JavaScript | a call from the bundled page, in a WebView without a window |
| 4 WebCrypto | a published SHA-256, and AES-GCM there and back |
| 5 signed in | a token from the mediator's challenge and answer, over HTTP |
| 6 known test message seen | the status counts what `/fetch` (`DoNotDelete`) names, and the message put there for this scene is among it |
| 7 notification posted | the system lists the run's notification and names a time (`getPostTime`) within the run |

`judge.ts` is the only place that says yes, no or undetermined, from the
entries alone. What has no entry is undetermined, "not run". "The job did not
start" is a no only if the driver watched for 60 s past the due time and saw
the situation hold throughout.

The keystore key asks for no confirmation and works while the device is
locked. That relaxation is wanted here, for test accounts only. Every scene
makes a new account with its own key, DID and sign-in, and its message comes
from a fresh sender. Keys, tokens and message texts are never written down.
The driver deletes the key at the end; the app has a button for it.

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
  `judge.ts` through the same table, which each must fail.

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
the driver makes the system believe it is unplugged (`dumpsys battery unplug`)
and resets that at the end. To do without it, connect `adb` over Wi-Fi.

## Results: emulator only

23 December 2026, Android 14 emulator (API 34, Google APIs, x86_64, WebView
113), mediator 0.66.0 on the same machine, one run of all scenes. **An
emulator shows that the sequence works. It does not show what a phone does**,
with its maker's power management, its radio and its WebView.

| Situation | Result | Job started after its due time |
|---|---|---|
| app in the background | all seven stages: yes | at once |
| process ended (`am kill`) | all seven stages: yes, in a new process | 31 s |
| device locked | all seven stages: yes | at once |
| swiped away from the recent apps | all seven stages: yes, in a new process | 31 s |
| Doze (forced), process ended, device locked | stage 1: no, watched for 70 s; the rest not run | - |
| maintenance window of Doze (forced), process ended, device locked | all seven stages: yes, in a new process | 9 s; the window was opened no earlier than 5 s after it |
| forced stop | stage 1: no, watched for 70 s; the rest not run | - |
| control: nothing deposited | fails at stage 6: the mailbox is empty | at once |
| control: key deleted | fails at stage 2: not readable | at once |

From start to notification a run took 1.1 to 2.0 s, most of it the sign-in.

Not shown: any phone; when a phone enters Doze by itself and how often it opens
a window; a periodic job; more than one account; battery; a mediator behind TLS;
the time before the first unlock after a restart, when the app's files are still
closed.
