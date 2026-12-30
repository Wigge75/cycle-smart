// Dateien über das Teilen-Menü sichern. Nötig auf iPad und iPhone: In Bluefy kommt ein Download nicht an, Teilen schon.
interface Sharing { canShare?: (data: { files: File[] }) => boolean; share?: (data: { files: File[] }) => Promise<void> }

/** Das Menü geht nur kurz nach einem Tipp auf. Hat das Vorbereiten zu lange gedauert, braucht es einen zweiten. */
export class NeedsTap extends Error { constructor() { super('Tippe noch einmal, um die Datei zu sichern'); } }

/** `null`: Dieser Browser kann keine Dateien teilen. `false`: Menü geschlossen, ohne etwas zu wählen. */
export async function shareFile(browser: Sharing, name: string, bytes: Uint8Array): Promise<boolean | null> {
  const files = [new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'application/octet-stream' })];
  if (!browser.share || !browser.canShare?.({ files })) return null;
  try { await browser.share({ files }); return true; } catch (e) {
    const { name: kind } = e as Error;
    if (kind === 'AbortError') return false;
    if (kind === 'NotAllowedError') throw new NeedsTap();
    throw e;
  }
}
