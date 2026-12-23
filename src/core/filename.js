// Names and paths of files, as text: nothing here touches the disk, and a path may be Windows' or a Mac's.

/** `s` as a file name: what no file name may hold left out, and the end dots and spaces Windows drops. */
export function fileName(s) {
  return String(s ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().replace(/[. ]+$/, '');
}

/** The last part of a path: the file, with its extension. */
export const baseName = (path) => path.replace(/^.*[\\/]/, '');

/** A screenplay's name: its file's, without .stet. */
export const stetName = (path) => baseName(path).replace(/\.stet$/i, '');

/** The folder a path is in. */
export const folderOf = (path) => path.replace(/[\\/][^\\/]*$/, '');
