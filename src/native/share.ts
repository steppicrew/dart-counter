import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** Large files cross the bridge to Android in pieces: a recording can have 150 MB. */
const CHUNK_BYTES = 3 * 1024 * 1024;
const FOLDER = 'share';

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result as string;
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => { reject(new Error('unreadable file')); };
    reader.readAsDataURL(blob);
  });
}

/** Android's share menu, through a copy in the app's cache: a WebView can neither share nor download files. */
export async function shareNatively(file: File): Promise<'shared' | 'cancelled' | 'failed'> {
  const path = `${FOLDER}/${file.name}`;
  const directory = Directory.Cache;
  try {
    // The other app may still be reading the last file, so it is removed only now.
    await Filesystem.rmdir({ path: FOLDER, directory, recursive: true }).catch(() => undefined);
    await Filesystem.writeFile({ path, directory, data: '', recursive: true });
    for (let at = 0; at < file.size; at += CHUNK_BYTES) {
      await Filesystem.appendFile({ path, directory, data: await base64(file.slice(at, at + CHUNK_BYTES)) });
    }
    const { uri } = await Filesystem.getUri({ path, directory });
    await Share.share({ files: [uri] });
    return 'shared';
  } catch (e) {
    return e instanceof Error && /cancell?ed/i.test(e.message) ? 'cancelled' : 'failed';
  }
}
