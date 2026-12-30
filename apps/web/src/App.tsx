import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { JOURNAL_VERSION, Ride, summarize, type Journal, type RideSummary, type Workout } from '@cycling/core';
import { AppContext, finishedRide, navigate, restoreRide, SILENCE_MS, useMedia, usePath, type AppState, type FinishedRide } from './app/context.ts';
import { clock, connectAll, devices, simulator } from './app/devices.ts';
import { demo, intervals, keepAwake, ownWorkouts, stopsWhenHidden, store, sync, uploads } from './app/platform.ts';
import { loadProfiles, rememberedProfile, rememberProfile, riderOf, saveProfiles, type Profile } from './app/profiles.ts';
import { clockText } from './app/format.ts';
import { errorText, t } from './app/i18n.ts';
import { addProfile, addRides, takeProfile } from './app/merge.ts';
import { zusatz } from './app/zusatz.ts';
import { PrototypeBar } from './app/PrototypeBar.tsx';
import { RideController } from './fahrt/controller.ts';
import { RideScreen } from './fahrt/RideScreen.tsx';
import { Devices } from './seiten/Devices.tsx';
import { Library } from './seiten/Library.tsx';
import { OpenRide } from './seiten/OpenRide.tsx';
import { ProfileChoice } from './seiten/ProfileChoice.tsx';
import { ProfilePage } from './seiten/ProfilePage.tsx';
import { Rides } from './seiten/Rides.tsx';
import { Start } from './seiten/Start.tsx';
import { Summary } from './seiten/Summary.tsx';
import type { ArchiveContent, RideArchive } from './speicher/archive.ts';
import { log, logSince, onLog } from './speicher/protocol.ts';
import { importAll } from './speicher/transfer.ts';

const TITLES: Record<string, string> = { start: t('Start'), bibliothek: t('Bibliothek'), fahrten: t('Fahrten'), geraete: t('Geräte'), profil: t('Profil'), zusammenfassung: t('Zusammenfassung'), fahrt: t('Fahrt') };

/** Das Protokoll einer Fahrt beginnt mit dem Verbinden kurz davor. */
const LOG_BEFORE_MS = 15 * 60_000;
/** So oft holt die App den Kalender neu und gleicht ab. */
const REFRESH_EVERY_MS = 10 * 60_000;
const rideId = (at: number) => { const d = new Date(at - new Date(at).getTimezoneOffset() * 60_000); return `${d.toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '-')}_${Math.random().toString(36).slice(2, 5)}`; };

export function App({ archive, start }: { archive: RideArchive; start: { profiles: Profile[]; rides: ArchiveContent } }) {
  const [profiles, setProfiles] = useState(start.profiles);
  const [finished, setFinished] = useState<RideSummary[]>(start.rides.finished);
  const [open, setOpen] = useState<Journal[]>(start.rides.open);
  const [saveError, setSaveError] = useState<string | null>(null);
  const ending = useRef(false);
  const [profileId, setProfileId] = useState(rememberedProfile);
  const [active, setActive] = useState<RideController | null>(null);
  const [lastRide, setLastRide] = useState<FinishedRide | null>(null);
  const page = usePath().split('/')[0] || 'start';
  const profile = profiles.find((p) => p.id === profileId) ?? null;

  const deviceDark = useMedia('(prefers-color-scheme: dark)');
  const dark = profile && profile.theme !== 'geraet' ? profile.theme === 'dunkel' : deviceDark;
  useLayoutEffect(() => { document.documentElement.dataset.thema = dark ? 'dunkel' : 'hell'; }, [dark]);

  const choose = (p: Profile) => { setProfileId(p.id); navigate('start', true); };
  const createProfile = (p: Profile) => { const next = addProfile(profiles, p); setProfiles(next); saveProfiles(next); choose(p); };
  /** Danach gilt, was auf der Festplatte steht: Der Import ergänzt dort nur Fehlendes. */
  const importData = useCallback(async (file: File) => {
    const result = await importAll(store, new Uint8Array(await file.arrayBuffer())), next = await loadProfiles();
    await ownWorkouts.load(next.map((p) => p.id));
    setFinished((await archive.load()).finished); setProfiles(next);
    log(`Import: ${result.rides} Fahrten, ${result.workouts} Trainings, ${result.profiles} Profile`);
    return result;
  }, [archive]);
  const updateProfile = useCallback((changes: Partial<Profile>) => setProfiles((all) => {
    const next = all.map((p) => (p.id === profileId ? { ...p, ...changes, changedAt: Date.now() } : p));
    saveProfiles(next);
    return next;
  }), [profileId]);
  // Nach einem Neuladen geht es mit demselben Profil weiter. Ein neuer Tab fragt wieder.
  useEffect(() => { rememberProfile(profileId); if (profileId) connectAll(profileId); }, [profileId]);
  useEffect(() => { if (profile) simulator?.setRider(profile.ftp, profile.maxHeartRate); }, [profile]);

  const showFinished = useCallback((journal: Journal) => {
    setFinished((all) => [summarize(journal), ...all].sort((x, y) => y.startedAt - x.startedAt));
    setLastRide(finishedRide(journal));
    navigate('zusammenfassung', true);
    const { id, rider } = journal.head;
    if (uploads && intervals?.of(rider.id) && profiles.find((p) => p.id === rider.id)?.upload) uploads.send(id, rider.id).catch((e: unknown) => log(`Hochladen: ${errorText(e)}`));
  }, [profiles]);
  /** Erst wenn die Fahrt sicher gespeichert ist, verschwindet der Fahrbildschirm. */
  const end = useCallback(async (save: boolean) => {
    if (!active || ending.current) return;
    ending.current = true;
    try {
      if (save && active.ride.points.length) showFinished(await active.recorder!.finish(active.ride, clock.now()));
      else { await active.recorder!.discard(); navigate('start', true); }
      active.close();
      setActive(null); setSaveError(null);
    } catch (e) { log(`Beenden fehlgeschlagen: ${errorText(e)}`); setSaveError(errorText(e)); } finally { ending.current = false; }
  }, [active, showFinished]);

  const resume = (journal: Journal) => {
    const { rider } = journal.head;
    let owner = profiles.find((p) => p.id === rider.id);
    if (!owner) { owner = { ...rider, upload: false, theme: 'geraet' }; const next = [...profiles, owner]; setProfiles(next); saveProfiles(next); }
    log(`Fahrt nach ${clockText(journal.points.length)} fortgesetzt`);
    const ride = restoreRide(journal, owner.maxWatts, clock.now(), demo ? undefined : SILENCE_MS);
    setProfileId(owner.id);
    setOpen((all) => all.filter((j) => j !== journal));
    setActive(new RideController(ride, devices, clock.now, archive.resume(journal, logSince(0))));
    navigate('fahrt');
  };
  const finishOpen = async (journal: Journal) => {
    const done = await archive.finishOpen(journal, journal.points.at(-1)!.at);
    setOpen((all) => all.filter((j) => j !== journal));
    if (profiles.some((p) => p.id === done.head.rider.id)) setProfileId(done.head.rider.id);
    showFinished(done);
  };
  const discardOpen = async (journal: Journal) => { await archive.discard(journal.head.id); setOpen((all) => all.filter((j) => j !== journal)); };

  const forgetRides = useCallback((ids: string[]) => {
    setFinished((all) => all.filter((r) => !ids.includes(r.id)));
    setLastRide((r) => (r && ids.includes(r.summary.id) ? null : r));
  }, []);
  const removeRide = useCallback(async (ride: RideSummary) => {
    await sync?.beforeRemoveRide(ride);
    await archive.remove(ride.id);
    // Die Fahrt ist weg, auch wenn sich der Stand des Uploads nicht schreiben lässt
    await uploads?.remove(ride.id).catch((e: unknown) => log(`Hochladen: ${errorText(e)}`));
    navigate('fahrten', true);
    forgetRides([ride.id]);
  }, [archive, forgetRides]);

  // Takt der Fahrt. Wie oft er kommt, ist egal: Gerechnet wird nach der Uhr.
  useEffect(() => {
    if (!active) return;
    keepAwake(true);
    const timer = setInterval(active.tick, 250), stopLog = onLog((entry) => active.recorder?.log(entry));
    const seen = () => active.setVisible(!document.hidden);
    if (stopsWhenHidden) document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(timer); stopLog(); keepAwake(false); document.removeEventListener('visibilitychange', seen); };
  }, [active]);

  // Eine laufende Fahrt verlässt man nur über „Beenden“, nicht versehentlich mit der Zurück-Geste
  useEffect(() => {
    if (active && page !== 'fahrt') navigate('fahrt');
    else if (!active && (!TITLES[page] || page === 'fahrt' || (page === 'zusammenfassung' && !lastRide))) navigate('start', true);
  }, [active, page, lastRide]);
  // Kalender und wartende Uploads: beim Start, sobald das Netz wieder da ist und alle paar Minuten. Nie während einer Fahrt
  useEffect(() => {
    if (!intervals || active || !profileId) return;
    const refresh = () => { intervals!.refresh(profileId).catch((e: unknown) => log(`Kalender: ${errorText(e)}`)); uploads?.flush().catch((e: unknown) => log(`Hochladen: ${errorText(e)}`)); };
    refresh();
    const timer = setInterval(refresh, REFRESH_EVERY_MS);
    addEventListener('online', refresh);
    return () => { clearInterval(timer); removeEventListener('online', refresh); };
  }, [active, profileId]);
  useEffect(() => sync?.listen({
    profile: (sent, next) => setProfiles((all) => { const changed = takeProfile(all, sent, next); if (changed !== all) saveProfiles(changed); return changed; }),
    rides: (rides) => setFinished((all) => addRides(all, rides)),
    removedRides: forgetRides,
  }), [forgetRides]);
  const workoutVersion = useSyncExternalStore(ownWorkouts.subscribe, () => ownWorkouts.version);
  useEffect(() => {
    if (!sync || active) return;
    const run = () => sync!.run(profiles, finished);
    run();
    const timer = setInterval(run, REFRESH_EVERY_MS);
    addEventListener('online', run);
    return () => { clearInterval(timer); removeEventListener('online', run); };
  }, [active, finished, profiles, workoutVersion]);
  const title = active ? t('Fahrt') : profile ? TITLES[page] : t('Profil wählen');
  useEffect(() => { document.title = `${title ?? t('Start')} – ${zusatz.name}`; scrollTo(0, 0); }, [title]);

  const app = useMemo<AppState | null>(() => profile && {
    profile, updateProfile, importData, removeRide, dark, lastRide, rides: finished.filter((r) => r.riderId === profile.id),
    switchProfile: () => { setProfileId(null); setLastRide(null); navigate('start', true); },
    startRide: (workout: Workout | null, freeWatts?: number) => {
      const now = clock.now(), ride = new Ride({ workout, ftp: profile.ftp, maxWatts: profile.maxWatts, freeWatts, riderKg: profile.weight, silenceMs: demo ? undefined : SILENCE_MS }, now);
      const recorder = archive.record(() => ({
        version: JOURNAL_VERSION, id: rideId(ride.startedAt!), startedAt: ride.startedAt!, utcOffset: -new Date(ride.startedAt!).getTimezoneOffset(), app: __APP_VERSION__,
        rider: riderOf(profile), workout, trainer: devices.trainer.name, heartRateMonitor: devices.heartRate.state === 'connected' ? devices.heartRate.name : null,
      }), logSince(Date.now() - LOG_BEFORE_MS));
      if (simulator) simulator.pedalling = true;
      setSaveError(null);
      setActive(new RideController(ride, devices, clock.now, recorder));
      navigate('fahrt');
    },
  }, [profile, updateProfile, importData, removeRide, dark, lastRide, finished, archive]);

  return (
    <>
      {demo && <PrototypeBar page={active ? 'ride' : profile && page === 'geraete' ? 'devices' : 'other'} />}
      {!active && open[0] ? <OpenRide key={open[0].head.id} journal={open[0]} onResume={resume} onFinish={finishOpen} onDiscard={discardOpen} />
        : !app ? <ProfileChoice profiles={profiles} onChoose={choose} onCreate={demo ? undefined : createProfile} onImport={importData} /> : (
        <AppContext value={app}>
          {active ? <RideScreen controller={active} saveError={saveError} onSave={() => void end(true)} onDiscard={() => void end(false)} />
            : page === 'bibliothek' ? <Library />
            : page === 'fahrten' ? <Rides archive={archive} />
            : page === 'geraete' ? <Devices />
            : page === 'profil' ? <ProfilePage />
            : page === 'zusammenfassung' && lastRide ? <Summary ride={lastRide} />
            : <Start />}
        </AppContext>
      )}
    </>
  );
}
