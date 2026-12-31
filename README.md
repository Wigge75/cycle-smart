# Cycle Smart

[Deutsch](README.de.md)

Free app for indoor cycling with a smart trainer, for the Mac and as a beta for the iPad. It controls the resistance to follow a workout (ERG mode), saves every ride on your own device and creates FIT files to upload to training platforms. No account, no subscription, no server.

**[Download for Mac](https://github.com/Wigge75/cycle-smart/releases/latest)** (Apple silicon, macOS 14 or later), see [Installing](#installing).

**[Open on the iPad](https://wigge75.github.io/cycle-smart/app/)** (beta, in the Bluefy app), see [On the iPad](#on-the-ipad-beta).

**Status:** usable, but young. This is a hobby project without support.

## What the app can do

- **Ride:** follow a workout or ride freely at a power you choose. You can change the intensity while riding.
- **Remote:** change intensity or target power with a Zwift Click v2 on the handlebar, see [Zwift Click](#zwift-click).
- **Voice control:** “power up”, “power down”, “pause” and “resume”, can be turned on in the profile. Your Mac recognizes the commands itself. Not yet tested while riding with a fan and music.
- **Workouts:** 15 examples are included. Load your own as MRC files, whole folders at once if you like. You can delete them again, one by one or everything a filter shows. Mark favorites with a star and show only those.
- **Safely saved:** every second goes straight to disk. You can continue, save or discard an interrupted ride, and delete a finished one later.
- **Calendar:** planned rides for the next two weeks from intervals.icu, using your own API key.
- **Upload:** send rides to intervals.icu with a button or automatically, matched to the planned workout. Uploading is tested with the real intervals.icu, matching to the planned workout so far only with a simulated one.
- **Other platforms:** save a ride as a FIT file and import it by hand, for example into Garmin Connect or Strava. intervals.icu does not pass rides on to them.
- **Profiles:** several people on one Mac, each with their own FTP, zones and chest strap.
- **Export and import:** all profiles, workouts and rides in one file, as a backup or for another Mac.
- **English and German:** follows the language of your Mac, can be changed in the profile.
- **Demo mode:** try everything without a trainer, under “Devices”.

## Devices

Tested with a Wahoo KICKR CORE 2 and a Garmin HRM-Dual chest strap, so far in one short workout of 6 minutes:

- The resistance follows the target power, also when you change the intensity.
- The ride pauses when you stop pedalling and resumes when you start again.
- After pulling the trainer's power plug, the app reconnects and the ride goes on as soon as you pedal.
- The FIT file imports into Garmin Connect, and planned workouts from intervals.icu appear.

Only tested with simulated devices so far: continuing a ride after the app was closed or crashed. Other trainers that support the Bluetooth standard FTMS may work but have not been tested.

### Zwift Click

You do not need one to ride. Only the **right** clicker of the Zwift Click v2 works, the one with A, B, Y, Z and plus. According to other projects, the left one regularly has to be unlocked by Zwift. When searching, the app warns you if a clicker identifies as the left one.

- **Setting up:** search for the clicker under “Devices” and press one of its buttons to wake it up.
- **Buttons:** A goes up, Z goes down, both can be changed. One press changes 1 % in a workout and 5 W in a free ride. Holding counts once.
- **Sleep:** it falls asleep about a minute after the last press, and your ride continues as normal. To wake it up, hold a button for about 4 seconds.
- **Keep awake (experimental):** if you turn this on, the app restarts it during a ride after 45 seconds without a press. It is then gone for a few seconds. The command is not officially documented, so this is off by default.

**Tested so far:** checked with a real Zwift Click v2 in a short test: searching including the warning about the left clicker, buttons, falling asleep, waking up and keeping it awake. A long ride with it is still to come.

## Installing

You need a Mac with an Apple chip (M1 or later) and macOS 14 or later.

1. Download the `.dmg` file from the [latest release](https://github.com/Wigge75/cycle-smart/releases/latest) and open it.
2. Drag “Cycle Smart” onto “Applications” and open it from there. macOS blocks it the first time, click “Done”.
3. Open System Settings, “Privacy & Security”, scroll down to “Security” and click “Open Anyway”.
4. Create a profile, search for your trainer under “Devices” and allow Bluetooth. Close other apps such as Zwift or Wahoo first.

macOS warns you because Apple only checks apps from developers with a paid account, and this project does not have one. For an update, quit the app and replace it with the new version. Your data is kept, but you may have to allow the app again.

## On the iPad (beta)

The iPad version runs as a web page. Safari and Chrome on the iPad do not support Bluetooth, so you need the free browser [Bluefy](https://apps.apple.com/app/id1492822055), which is not part of this project.

1. Install Bluefy and allow Bluetooth when it asks.
2. Open `https://wigge75.github.io/cycle-smart/app/` in Bluefy and create a profile.
3. Close other apps such as Zwift or Wahoo. Pedal briefly to wake up the trainer, tap “Connect” under “Devices” and choose it from the list. You have to do this once each time you open the page.
4. Keep the page visible while riding. If you switch apps or lock the iPad, the ride pauses.

**Export your data regularly.** Profiles, workouts and rides are only stored in Bluefy on this iPad. iOS can delete that storage, and there is no copy anywhere else. Under “Profile”, “Export data” saves everything in one file, for example to iCloud Drive. The Mac app can import it too.

**Good to know:** you need internet to open the page. Voice control is only available on the Mac. If you keep the clicker awake, Bluefy shows a message about the disconnection at each restart. The app cannot prevent this. The key for intervals.icu is stored unencrypted in the browser, where other pages under `wigge75.github.io` could technically read it. GitHub hosts the page and sees your IP address, as with any website.

**Tested so far:** on an iPad with Bluefy, a Wahoo KICKR CORE 2, a chest strap and a Zwift Click v2, only in short rides. A long ride is still to come.

## Build it yourself

You also need Xcode and Node.js 24 or later. Install the dependencies once:

```bash
npm install
```

Build the app and put it in “Applications”, also for every update. The app must be closed:

```bash
npm run mac-app-installieren
```

## Good to know

- **Keys while riding:** space to pause and resume. Arrow up and down change by 1 % or 5 W, with shift by 5 % or 20 W.
- **Speed and distance** are calculated from power: flat road, your weight plus a 10 kg bike.
- **Your data** on the Mac stays in `~/Library/Application Support/Cycle Smart`, see [file format](docs/speicherformat.md) (German). The app only goes online if you connect intervals.icu, and then only there. It uploads rides only if you press the button or turn on automatic upload. The key is stored unencrypted in `schluessel.json`, readable only by your Mac user, and is not part of the export.

## Development

| Command | Purpose |
|---|---|
| `npm run prototyp` | Interface in the browser, everything simulated, with time lapse |
| `npm test` | Tests |
| `npm run typecheck` | Type check |
| `npm run mac-app-selbsttest` | Builds the Mac app and operates it with simulated devices |
| `npm run ipad-seite` | Builds the iPad page into `build/seite`, GitHub publishes it with every release |
| `npm run mac-app-dmg` | Builds the DMG for a release, version from `package.json` |

| Folder | Contents |
|---|---|
| [apps/mac](apps/mac/Sources/main.swift) | Mac app in Swift: window, Bluetooth, files |
| [apps/web](apps/web/src/App.tsx) | Interface and ride control |
| [packages/core](packages/core/src/index.ts) | Workouts, ride logic, metrics, FIT file |
| [packages/bluetooth](packages/bluetooth/src/types.ts) | Trainer, chest strap and clicker, reconnecting, simulator |

Code comments are in German. Interface texts are written in German in the code, with the English versions in [en.ts](apps/web/src/app/en.ts). The type check and tests report any that are missing.

## License

[MIT](LICENSE) for the code of this project. Bundled packages keep their own licenses: React (MIT) and the Hanken Grotesk font (OFL 1.1), see [license texts](apps/web/public/THIRD-PARTY-LICENSES.txt). FIT files are written by the project's own code. Cycle Smart is not affiliated with or endorsed by Zwift, Wahoo, Garmin or intervals.icu.
