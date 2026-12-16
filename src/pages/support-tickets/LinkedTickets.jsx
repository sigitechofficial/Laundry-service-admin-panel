import { Link } from "react-router-dom";
import { LuTicket } from "react-icons/lu";
import { useGetSupportTicketsQuery } from "../../store/services/api";
import { StatusPill, TicketCard } from "./supportTicketUi";
import { payloadOf, staffRaiserText, timeAgo } from "./supportTicketUtils";
import styles from "./TicketPage.module.css";

const LIMIT = 50;

/**
 * Support tickets of one order or one customer, in every status. `hideEmpty` leaves the
 * card out when there are none (and when this admin may not see tickets).
 */
export default function LinkedTickets({ bookingId, customerId, hideEmpty = false }) {
  const { data, isLoading, isError } = useGetSupportTicketsQuery(
    { queue: "any", limit: LIMIT, ...(bookingId ? { bookingId } : { customerId }) },
    { skip: !bookingId && !customerId, refetchOnMountOrArgChange: true }
  );
  const tickets = payloadOf(data).tickets || [];
  const total = payloadOf(data).pagination?.total || tickets.length;
  if (hideEmpty && !tickets.length) return null;
  return (
    <TicketCard icon={LuTicket} title="Support tickets" extra={tickets.length ? String(total) : null}>
      {tickets.length ? (
        <ul className={styles.list}>
          {tickets.map((t) => (
            <li key={t.id}>
              <span>
                <Link to={`/support-tickets/${t.id}`} className={styles.link}>
                  {t.ticketNumber}
                </Link>{" "}
                {t.subject}
                <span className={styles.muted} style={{ display: "block" }}>
                  {[
                    !bookingId && t.orderTrackId ? `Order ${t.orderTrackId}` : null,
                    t.raisedBy === "shop" ? `From ${staffRaiserText(t.raisedByName, t.raisedByRole) || "the shop"}` : null,
                    t.assignee?.name || "Unassigned",
                    `Last activity ${timeAgo(t.lastMessageAt).replace("Just now", "just now")}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <StatusPill value={t.status} label={t.statusLabel} />
            </li>
          ))}
        </ul>
      ) : (
        <span className={styles.muted}>
          {isLoading ? "Loading…" : isError ? "Could not load the tickets." : "No support tickets."}
        </span>
      )}
      {total > tickets.length ? <span className={styles.muted}>Showing the latest {tickets.length}.</span> : null}
    </TicketCard>
  );
}
