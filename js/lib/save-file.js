/* Saving an icon to disk as a .svg file.
 *
 * Three routes, tried in the order that hands each platform its own native
 * dialog:
 *
 *   1. showSaveFilePicker  -- Chromium on desktop. A real Explorer/Finder save
 *      dialog, pre-filled with the icon's name. Absent on iOS, so trying it
 *      first costs nothing there.
 *   2. navigator.share     -- iOS. The system share sheet, which is where
 *      "Save to Files" lives. Desktop Chromium also has this, which is why the
 *      picker is tried first: on a PC the user asked for Explorer, not a share
 *      sheet.
 *   3. <a download>        -- everything else. A plain browser download.
 *
 * All three need user activation, so nothing may be awaited before the first
 * call -- building the file is synchronous for that reason.
 */

const MIME = "image/svg+xml";

const isAbort = (error) =>
  !!error && (error.name === "AbortError" || error.name === "NotAllowedError");

async function viaSavePicker(filename, text) {
  const handle = await window.showSaveFilePicker({
    suggestedName: filename,
    types: [{ description: "SVG image", accept: { [MIME]: [".svg"] } }],
  });
  const stream = await handle.createWritable();
  await stream.write(new Blob([text], { type: MIME }));
  await stream.close();
}

async function viaShare(filename, text) {
  const file = new File([text], filename, { type: MIME });
  if (!navigator.canShare || !navigator.canShare({ files: [file] })) {
    return false;
  }
  await navigator.share({ files: [file], title: filename });
  return true;
}

function viaDownload(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking immediately can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/**
 * Save `text` as `<name>.svg`.
 * Resolves "saved", "canceled" (the user dismissed the dialog -- not an
 * error, and no further dialog should be opened), or "failed".
 */
export async function saveSvgFile(name, text) {
  const filename = name + ".svg";

  if (typeof window.showSaveFilePicker === "function") {
    try {
      await viaSavePicker(filename, text);
      return "saved";
    } catch (error) {
      if (isAbort(error)) return "canceled";
      // Some embedders expose the picker but reject it; keep going.
    }
  }

  try {
    if (await viaShare(filename, text)) return "saved";
  } catch (error) {
    if (isAbort(error)) return "canceled";
  }

  try {
    viaDownload(filename, text);
    return "saved";
  } catch (error) {
    return "failed";
  }
}
