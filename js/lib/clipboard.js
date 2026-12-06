/* Clipboard writes with a fallback for non-secure origins.
 *
 * navigator.clipboard exists only in a secure context -- HTTPS, or localhost.
 * The live site is HTTPS so it takes the fast path, but testing from a phone
 * against a PC's LAN address (http://192.168.x.x:8000) is not secure, and there
 * the modern API is simply absent. The textarea + execCommand route still works
 * in that case, so copying behaves the same in testing and in production. */

const FALLBACK_ID = "copy-fallback";

async function viaClipboardApi(text) {
  if (!navigator.clipboard || !window.isSecureContext) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    return false;
  }
}

function viaExecCommand(text) {
  const field = document.getElementById(FALLBACK_ID);
  if (!field) return false;

  // iOS ignores execCommand on a readonly or offscreen-hidden field, so the
  // textarea is in the layout at 1x1 with zero opacity rather than display:none.
  field.value = text;
  field.removeAttribute("aria-hidden");

  const selection = document.getSelection();
  const previous = selection && selection.rangeCount > 0
    ? selection.getRangeAt(0)
    : null;
  const previousFocus = document.activeElement;

  let ok = false;
  try {
    field.focus({ preventScroll: true });
    field.setSelectionRange(0, text.length);
    ok = document.execCommand("copy");
  } catch (error) {
    ok = false;
  }

  field.value = "";
  field.setAttribute("aria-hidden", "true");
  field.blur();

  if (previousFocus && previousFocus !== field && previousFocus.isConnected &&
      typeof previousFocus.focus === "function") {
    previousFocus.focus({ preventScroll: true });
  }

  if (previous && selection) {
    selection.removeAllRanges();
    selection.addRange(previous);
  }

  return ok;
}

/** Copy text, trying the modern API first. Returns true on success. */
export async function copyText(text) {
  if (await viaClipboardApi(text)) return true;
  return viaExecCommand(text);
}
