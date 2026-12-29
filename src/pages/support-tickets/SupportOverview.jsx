import { useGetSupportTicketOverviewQuery } from "../../store/services/api";
import { payloadOf } from "./supportTicketUtils";
import { hoursText } from "./progressText";
import styles from "./TicketProgress.module.css";

function Tile({ label, value, note, bad = false }) {
  return (
    <div className={`${styles.tile} ${bad ? styles.tileBad : ""}`.trim()}>
      <span className={styles.tileLabel}>{label}</span>
      <strong>{value}</strong>
      <span>{note}</span>
    </div>
  );
}

/** How the last 30 days went, and what people report most. What waits now is on the tabs below. */
export default function SupportOverview({ onProblem }) {
  const { data } = useGetSupportTicketOverviewQuery(30, {
    pollingInterval: 120000,
    skipPollingIfUnfocused: true,
    refetchOnMountOrArgChange: true,
  });
  const o = payloadOf(data);
  if (!o?.now || !o.created) return null; // still loading, an older server, or nothing reported yet
  const top = o.topProblems || [];
  const inTime = o.repliedInTimePercent;
  return (
    <section aria-label="Last 30 days">
      <div className={styles.overview}>
        <Tile
          label="Answered in time"
          value={inTime == null ? "—" : `${inTime}%`}
          note={o.neverAnsweredLate ? `${o.neverAnsweredLate} still without any reply` : "Of the last 30 days"}
          bad={inTime != null && inTime < 80}
        />
        <Tile label="First reply" value={hoursText(o.firstReplyHours)} note="Average, last 30 days" />
        <Tile label="Time to solve" value={hoursText(o.solveHours)} note={`${o.solved} of ${o.created} solved, last 30 days`} />
        <Tile
          label="Rating"
          value={o.rating?.count ? `${Number(o.rating.average).toFixed(1)} / 5` : "—"}
          note={o.rating?.count ? `From ${o.rating.count} ${o.rating.count === 1 ? "person" : "people"}, last 30 days` : "No ratings yet"}
        />
      </div>
      {top.length ? (
        <div className={styles.problems}>
          <span>Reported most:</span>
          {top.map((p) => (
            <button key={p.code} type="button" className={styles.problem} onClick={() => onProblem(p.code)} title={`${p.open} still open`}>
              {p.label} <b>{p.count}</b>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
