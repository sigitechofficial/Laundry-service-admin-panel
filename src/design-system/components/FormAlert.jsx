import { forwardRef } from "react";

/**
 * Inline message inside a form or modal: why a save did not go through.
 * Stays next to the fields (unlike a toast) until the person changes something.
 */
const FormAlert = forwardRef(function FormAlert(
  { title = "Could not save", children, tone = "danger", onDismiss },
  ref
) {
  if (!children) return null;
  return (
    <div ref={ref} className={`jd-form-alert jd-form-alert--${tone}`} role="alert" aria-live="assertive">
      <span className="jd-form-alert__icon" aria-hidden>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v5M12 16h.01" />
        </svg>
      </span>
      <div className="jd-form-alert__body">
        <p className="jd-form-alert__title">{title}</p>
        <p className="jd-form-alert__text">{children}</p>
      </div>
      {onDismiss ? (
        <button type="button" className="jd-form-alert__close" onClick={onDismiss} aria-label="Dismiss">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      ) : null}
    </div>
  );
});

export default FormAlert;
