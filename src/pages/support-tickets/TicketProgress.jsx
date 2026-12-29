import { LuArrowRight, LuCheck, LuEye, LuHourglass, LuStar } from "react-icons/lu";
import { Button } from "../../design-system";
import { DirectoryDotPill } from "../directory-table/directoryTable";
import { TicketCard } from "./supportTicketUi";
import { when } from "./supportTicketUtils";
import { CLOCK_TONE, clockText, duration, timeShares } from "./progressText";
import styles from "./TicketProgress.module.css";

const TONE_CLASS = { danger: styles.danger, warning: styles.warning, done: styles.done };
const TAB_BUTTON = { customer: "Write to the customer", shop: "Write to the shop" };

/** "Late by 2 h" / "Reply within 3 h". Nothing when nobody is waiting for support. */
export function ClockPill({ clock }) {
  const text = clockText(clock);
  return text ? <DirectoryDotPill tone={CLOCK_TONE[clock.state]}>{text}</DirectoryDotPill> : null;
}

/** The one thing to do now, with the button that takes you there. */
export function NextStepBar({ ticket, canUpdate, canReply, saving, onGoTo, onResolve, onNoReply }) {
  const step = ticket.nextStep;
  if (!step) return null;
  const waiting = ticket.replyClock?.state && ticket.replyClock.state !== "none";
  return (
    <div className={`${styles.next} ${TONE_CLASS[step.tone] || ""}`.trim()}>
      <span className={styles.nextIcon} aria-hidden="true">
        {step.tone === "done" ? <LuCheck size={18} /> : <LuArrowRight size={18} />}
      </span>
      <div className={styles.nextText}>
        <span className={styles.eyebrow}>Next step</span>
        <strong>{step.title}</strong>
        <span>{step.detail}</span>
      </div>
      <div className={styles.nextSide}>
        <ClockPill clock={ticket.replyClock} />
        {canReply && step.tab ? (
          <Button size="sm" onClick={() => onGoTo(step.tab)}>
            {step.tab === "shop" && ticket.raisedByStaff?.role === "driver" ? "Write to the driver" : TAB_BUTTON[step.tab]}
          </Button>
        ) : null}
        {canUpdate && step.key === "finish" ? (
          <Button size="sm" onClick={onResolve}>
            Resolve ticket
          </Button>
        ) : null}
        {canUpdate && waiting && step.key === "reply" ? (
          <Button size="sm" variant="secondary" onClick={onNoReply} disabled={saving} title="Use this when their last message was only a thank you">
            No reply needed
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function Stars({ value }) {
  return (
    <span className={styles.stars} role="img" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <LuStar key={n} size={16} className={n <= value ? styles.starOn : styles.starOff} aria-hidden="true" />
      ))}
    </span>
  );
}

/** Exactly what the person who raised the ticket reads on their phone, and their rating. */
export function TheySeeCard({ ticket }) {
  const seen = ticket.theySee;
  if (!seen) return null;
  const who = ticket.raisedBy === "shop" ? (ticket.raisedByStaff?.role === "driver" ? "driver" : "shop") : "customer";
  return (
    <TicketCard icon={LuEye} title={`What the ${who} sees`}>
      <div className={styles.seen}>
        <strong>{seen.title}</strong>
        <span>{seen.detail}</span>
      </div>
      <ol className={styles.track}>
        {(seen.steps || []).map((s) => (
          <li key={s.key} className={styles[s.state] || ""}>
            <span className={styles.trackDot} aria-hidden="true">
              {s.state === "done" ? <LuCheck size={12} /> : null}
            </span>
            <span className={styles.trackLabel}>{s.label}</span>
            <time>{s.at ? when(s.at) : s.state === "done" ? "" : "Not yet"}</time>
          </li>
        ))}
      </ol>
      {ticket.rating ? (
        <div className={styles.rating}>
          <Stars value={ticket.rating} />
          {ticket.ratingComment ? <span>“{ticket.ratingComment}”</span> : null}
        </div>
      ) : null}
    </TicketCard>
  );
}

/** Who has held the ticket, and for how long. */
export function TimeSpentCard({ ticket }) {
  const parts = timeShares(ticket.timeSpent);
  if (!parts.length) return null;
  const open = !["resolved", "closed"].includes(ticket.status);
  return (
    <TicketCard icon={LuHourglass} title={open ? "Time so far" : "Time it took"} extra={duration(ticket.timeSpent.total)}>
      <div className={styles.bar} aria-hidden="true">
        {parts.map((p) => (
          <span key={p.key} className={styles[p.key]} style={{ width: `${p.percent}%` }} />
        ))}
      </div>
      <ul className={styles.legend}>
        {parts.map((p) => (
          <li key={p.key}>
            <span className={`${styles.swatch} ${styles[p.key]}`} aria-hidden="true" />
            <span>{p.label}</span>
            <strong>{duration(p.ms)}</strong>
          </li>
        ))}
      </ul>
    </TicketCard>
  );
}
