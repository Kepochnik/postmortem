// Getting things out of the page: a picture onto the clipboard, a file into the downloads, and on a phone
// either of them into its share sheet.
export const pngOf = (cv: HTMLCanvasElement) => new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('no image'))), 'image/png'));

// Both say whether the browser let it happen.
export async function copyPicture(cv: HTMLCanvasElement): Promise<boolean> {
  try {
    // The promise form keeps Safari happy: the clipboard call stays inside the click.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngOf(cv) })]);
    return true;
  } catch {
    return false;
  }
}
export async function copyText(s: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(s);
    return true;
  } catch {
    return false;
  }
}

export function saveFile(name: string, body: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(body);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// The picture as a file. A phone keeps pictures from its share sheet, so there it opens that first; false
// when the visitor closed it.
export async function savePicture(cv: HTMLCanvasElement, name: string, text = ''): Promise<boolean> {
  const file = new File([await pngOf(cv)], name + '.png', { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], ...(text ? { text } : {}) });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  saveFile(file.name, file);
  return true;
}
