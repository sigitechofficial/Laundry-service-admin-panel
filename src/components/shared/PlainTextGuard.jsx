import { useEffect, useRef } from "react";
import { useSnackbar } from "notistack";
import { cleanText, isGuardedField, PLAIN_TEXT_NOTICE } from "../../utilities/plainText";

/**
 * Keeps emoji and special symbols out of every admin text field and text area: typed, pasted,
 * dropped or picked from the emoji keyboard, they are removed as they arrive and a short notice
 * says why. Works with React-controlled fields: it runs before React reads the change, so the
 * form's state never holds them. The API refuses them too (utils/plainText.js).
 */
export default function PlainTextGuard() {
  const { enqueueSnackbar } = useSnackbar();
  const lastNotice = useRef(0);

  useEffect(() => {
    const notify = () => {
      const now = Date.now();
      if (now - lastNotice.current < 2500) return;
      lastNotice.current = now;
      enqueueSnackbar(PLAIN_TEXT_NOTICE, { variant: "warning", preventDuplicate: true });
    };

    /** Removes them in place. Returns true when something was removed. */
    const clean = (el) => {
      const caret = typeof el.selectionStart === "number" ? el.selectionStart : null;
      const next = cleanText(el.value, caret);
      if (!next.removed) return false;
      const proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      // The prototype setter, not el.value =, so React sees the cleaned value as the change.
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, next.value);
      if (next.caret != null) {
        try {
          el.setSelectionRange(next.caret, next.caret);
        } catch {
          // email / url inputs have no selection
        }
      }
      notify();
      return true;
    };

    const onInput = (e) => {
      const el = e.target;
      if (e.isComposing || !isGuardedField(el)) return;
      clean(el);
    };
    // Keyboards that compose (IME) finish here; tell React about the cleaned value.
    const onCompositionEnd = (e) => {
      const el = e.target;
      if (!isGuardedField(el)) return;
      if (clean(el)) el.dispatchEvent(new Event("input", { bubbles: true }));
    };

    document.addEventListener("input", onInput, true);
    document.addEventListener("compositionend", onCompositionEnd, true);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("compositionend", onCompositionEnd, true);
    };
  }, [enqueueSnackbar]);

  return null;
}
