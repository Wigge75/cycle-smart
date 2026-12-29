# Cycle Smart

[Deutsch](README.de.md)

Free Mac app for indoor cycling with a smart trainer. It controls the resistance to follow a workout (ERG mode), saves every ride on your own Mac and creates FIT files to upload to training platforms. No account, no subscription, no server.

**Status:** usable, but young. There is no ready-made download, you [build the app yourself](#build-it-yourself). This is a hobby project without support.

## What the app can do

- **Ride:** follow a workout or ride freely at a power you choose. You can change the intensity while riding.
- **Workouts:** 15 examples are included. Load your own as MRC files, whole folders at once if you like.
- **Safely saved:** every second goes straight to disk. You can continue, save or discard an interrupted ride.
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

## Build it yourself

You need a Mac with Apple silicon, macOS 14 or later, Xcode and Node.js 24 or later. Install the dependencies once:

```bash
npm install
```

Build the app and put it in “Applications”, also for every update. The app must be closed:

```bash
npm run mac-app-installieren
```

Then create a profile, search for your trainer under “Devices” and allow Bluetooth. Close other apps such as Zwift or Wahoo first.

## Good to know

- **Keys while riding:** space to pause and resume. Arrow up and down change by 1 % or 5 W, with shift by 5 % or 20 W.
- **Speed and distance** are calculated from power: flat road, your weight plus a 10 kg bike.
- **Your data** stays on your Mac in `~/Library/Application Support/Cycle Smart`, see [file format](docs/speicherformat.md) (German). The app only goes online if you connect intervals.icu, and then only there. It uploads rides only if you press the button or turn on automatic upload. The key is stored unencrypted in `schluessel.json`, readable only by your Mac user, and is not part of the export.

## Planned

- Windows, in the browser first

## Development

| Command | Purpose |
|---|---|
| `npm run prototyp` | Interface in the browser, everything simulated, with time lapse |
| `npm test` | Tests |
| `npm run typecheck` | Type check |
| `npm run mac-app-selbsttest` | Builds the Mac app and operates it with simulated devices |

| Folder | Contents |
|---|---|
| [apps/mac](apps/mac/Sources/main.swift) | Mac app in Swift: window, Bluetooth, files |
| [apps/web](apps/web/src/App.tsx) | Interface and ride control |
| [packages/core](packages/core/src/index.ts) | Workouts, ride logic, metrics, FIT file |
| [packages/bluetooth](packages/bluetooth/src/types.ts) | Trainer and chest strap, reconnecting, simulator |

Code comments are in German. Interface texts are written in German in the code, with the English versions in [en.ts](apps/web/src/app/en.ts). The type check and tests report any that are missing.

## License

[MIT](LICENSE) for the code of this project. Bundled packages keep their own licenses: React (MIT) and the Hanken Grotesk font (OFL 1.1), see [license texts](apps/web/public/THIRD-PARTY-LICENSES.txt). FIT files are written by the project's own code. Cycle Smart is not affiliated with Wahoo, Garmin or intervals.icu.
