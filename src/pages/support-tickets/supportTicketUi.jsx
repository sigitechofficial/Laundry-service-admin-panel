import { useState } from "react";
import { LuChevronDown, LuImageOff } from "react-icons/lu";
import { DirectoryDotPill } from "../directory-table/directoryTable";
import { PRIORITY_LABEL, PRIORITY_TONE, STATUS_LABEL, STATUS_TONE, mediaUrl } from "./supportTicketUtils";
import styles from "./TicketPage.module.css";

export function PriorityPill({ value, label }) {
  return (
    <DirectoryDotPill tone={PRIORITY_TONE[value] || "neutral"}>
      {label || PRIORITY_LABEL[value] || value || "—"}
    </DirectoryDotPill>
  );
}

export function StatusPill({ value, label }) {
  return (
    <DirectoryDotPill tone={STATUS_TONE[value] || "neutral"}>
      {label || STATUS_LABEL[value] || value || "—"}
    </DirectoryDotPill>
  );
}

/** A driver or shop reported a danger to someone (accident, injury, threat, theft). */
export function SafetyPill() {
  return <DirectoryDotPill tone="danger">Safety</DirectoryDotPill>;
}

export function ManualReviewPill() {
  return <DirectoryDotPill tone="danger">Manual review</DirectoryDotPill>;
}

/** Ticket page card. With `collapsible`, the heading opens and closes it. */
export function TicketCard({ icon: Icon, title, extra, collapsible = false, children }) {
  const [open, setOpen] = useState(true);
  const head = (
    <>
      {Icon ? (
        <span className={styles.cardIcon} aria-hidden="true">
          <Icon size={17} />
        </span>
      ) : null}
      <span className={styles.cardTitle}>{title}</span>
      {extra ? <span className={styles.cardExtra}>{extra}</span> : null}
    </>
  );
  return (
    <section className={styles.card}>
      <h2 style={{ margin: 0 }}>
        {collapsible ? (
          <button type="button" className={styles.cardToggle} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {head}
            <LuChevronDown size={18} className={`${styles.chev} ${open ? styles.chevOpen : ""}`.trim()} aria-hidden="true" />
          </button>
        ) : (
          <span className={styles.cardHead}>{head}</span>
        )}
      </h2>
      {open ? <div className={styles.cardBody}>{children}</div> : null}
    </section>
  );
}

/** Label / value rows; empty values are left out. */
export function Rows({ rows }) {
  const shown = rows.filter((r) => r && r.value != null && r.value !== "");
  if (!shown.length) return null;
  return (
    <dl className={styles.rows}>
      {shown.map((r) => (
        <div key={r.label} className={styles.row}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Photo that says so when the file cannot be loaded, instead of the browser's broken-image icon. */
export function TicketPhoto({ url, alt = "", lazy = false, goneClassName = "" }) {
  const [failedUrl, setFailedUrl] = useState(null);
  if (!url || failedUrl === url) {
    return (
      <span className={`${styles.photoGone} ${goneClassName}`.trim()}>
        <LuImageOff size={22} aria-hidden="true" />
        Photo not available
      </span>
    );
  }
  return <img src={mediaUrl(url)} alt={alt} loading={lazy ? "lazy" : undefined} onError={() => setFailedUrl(url)} />;
}
