// Platform helpers: one save routine that works on desktop, web, Android, iOS and HarmonyOS.
export const isNative = () => !!(window as any).Capacitor?.isNativePlatform?.();
export const isElectron = () => /Electron/i.test(navigator.userAgent);
export const isHarmony = () => /OpenHarmony|HarmonyOS|ArkWeb/i.test(navigator.userAgent);

export function platformName(): string {
  if (isElectron()) return /Mac/.test(navigator.userAgent) ? 'macOS' : /Windows/.test(navigator.userAgent) ? 'Windows' : 'Linux';
  if (isHarmony()) return 'HarmonyOS';
  if (isNative()) return (window as any).Capacitor.getPlatform() === 'ios' ? 'iOS' : 'Android';
  return 'Web';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export async function saveBlob(blob: Blob, filename: string): Promise<string> {
  const hook = (window as any).__cxmSaveHook;
  if (hook) {
    hook(blob, filename);
    return `Saved ${filename}`;
  }
  if (isNative()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    // write in chunks so long 4K videos do not exhaust WebView memory
    const write = async (directory: any, path: string) => {
      const CHUNK = 3 * 1024 * 1024; // multiple of 3 keeps base64 chunks aligned
      for (let i = 0; i < Math.max(1, blob.size); i += CHUNK) {
        const data = await blobToBase64(blob.slice(i, i + CHUNK));
        if (i === 0) await Filesystem.writeFile({ path, data, directory, recursive: true });
        else await Filesystem.appendFile({ path, data, directory });
      }
      return (await Filesystem.getUri({ path, directory })).uri;
    };
    let uri: string;
    let where = `Documents/Codexus Motion/${filename}`;
    try {
      uri = await write(Directory.Documents, `Codexus Motion/${filename}`);
    } catch {
      uri = await write(Directory.Cache, filename);
      where = 'the share sheet';
    }
    try {
      await Share.share({ title: filename, url: uri, dialogTitle: 'Save or share your video' });
    } catch {
      /* user closed the share sheet */
    }
    return `Saved to ${where}`;
  }
  const harmony = (window as any).codexusHarmony;
  if (harmony?.saveFile) {
    const data = await blobToBase64(blob);
    return harmony.saveFile(filename, data);
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return `Downloaded ${filename}`;
}
