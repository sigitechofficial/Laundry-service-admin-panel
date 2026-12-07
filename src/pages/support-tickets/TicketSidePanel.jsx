import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Notice } from "../misc-kit";
import { formatBookingWindow } from "../../utilities/formatters";
import { StatusPill } from "./supportTicketUi";
import { day, money, mediaUrl, when } from "./supportTicketUtils";
import { PhotoViewer } from "./TicketConversation";
import styles from "./SupportTickets.module.css";

function Chevron() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function Section({ title, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={styles.section}>
      <button
        type="button"
        className={`${styles.sectionBtn} ${open ? styles.sectionOpen : ""}`.trim()}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {title}
        <Chevron />
      </button>
      {open ? <div className={styles.sectionBody}>{children}</div> : null}
    </section>
  );
}

function Dl({ rows }) {
  const shown = rows.filter((r) => r && r.value != null && r.value !== "");
  if (!shown.length) return null;
  return (
    <dl className={styles.dl}>
      {shown.map((r) => (
        <div key={r.label} className={styles.dlRow}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function TicketLinks({ tickets, onOpen }) {
  if (!tickets?.length) return <span className={styles.muted}>None</span>;
  return (
    <ul className={styles.list}>
      {tickets.map((t) => (
        <li key={t.id}>
          <span style={{ minWidth: 0 }}>
            <button type="button" className={styles.linkBtn} onClick={() => onOpen(t.id)}>
              {t.ticketNumber}
            </button>{" "}
            <span className={styles.muted}>{t.subject}</span>
          </span>
          <StatusPill value={t.status} />
        </li>
      ))}
    </ul>
  );
}

function slot(part) {
  if (!part?.date) return null;
  const bits = [formatBookingWindow(part.date, part.from, part.to)];
  if (part.completedAt) bits.push(`done ${when(part.completedAt)}`);
  if (part.driver) bits.push(part.driver);
  return bits.filter(Boolean).join(" · ");
}

function OrderSection({ order, onOpenTicket, onOpenOrder }) {
  const [viewer, setViewer] = useState(null);
  if (!order) {
    return (
      <Section title="Order">
        <span className={styles.muted}>No order on this ticket.</span>
      </Section>
    );
  }
  const proofs = (order.proofs || []).filter((p) => p.imgUpload);
  const proofPhotos = proofs.map((p, i) => ({
    id: i,
    url: p.imgUpload,
    name: `${p.deliveryType === "pickup" || p.deliveryType === "collection" ? "Collection" : "Delivery"} photo`,
  }));
  const refunds = order.refunds || [];
  const timeline = order.timeline || [];
  const lines = order.lines || [];
  return (
    <Section title="Order">
      {Number(order.refundedTotal) > 0 ? (
        <Notice tone="danger">
          <strong>Already refunded {money(order.refundedTotal, refunds[0]?.currency)}</strong> on this order.
        </Notice>
      ) : null}
      <Dl
        rows={[
          {
            label: "Order",
            value: (
              <button type="button" className={styles.linkBtn} onClick={() => onOpenOrder(order.bookingId)}>
                {order.orderTrackId}
              </button>
            ),
          },
          { label: "Status", value: order.status },
          { label: "Placed", value: when(order.createdAt) },
          { label: "Collection", value: slot(order.collection) },
          { label: "Delivery", value: slot(order.delivery) },
          { label: "Payment", value: order.paymentType },
          { label: "Invoice", value: order.invoiceStatus },
          { label: "Items", value: order.totalItems },
          { label: "Subtotal", value: money(order.subTotal) },
          { label: "Order total", value: money(order.orderAmount) },
        ]}
      />

      <p className={styles.subhead}>Invoice lines</p>
      {lines.length ? (
        <ul className={styles.list}>
          {lines.map((l) => (
            <li key={l.id}>
              <span>
                {l.name}
                <span className={styles.muted}> · {[l.service, l.category].filter(Boolean).join(" · ")}</span>
              </span>
              <span>× {l.qty}</span>
            </li>
          ))}
        </ul>
      ) : (
        <span className={styles.muted}>No lines</span>
      )}

      <p className={styles.subhead}>Refunds</p>
      {refunds.length ? (
        <ul className={styles.list}>
          {refunds.map((r, i) => (
            <li key={r.id || i}>
              <span>
                {when(r.createdAt)}
                <span className={styles.muted}>
                  {" "}
                  · {[r.mode, r.channel, r.status].filter(Boolean).join(" · ")}
                  {r.reason ? ` · ${r.reason}` : ""}
                </span>
              </span>
              <strong>{money(r.amount, r.currency)}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <span className={styles.muted}>No refunds</span>
      )}

      <p className={styles.subhead}>Timeline</p>
      {timeline.length ? (
        <ul className={styles.list}>
          {timeline.map((t, i) => (
            <li key={`${t.at}-${i}`}>
              <span>{t.status || "—"}</span>
              <span className={styles.muted}>{when(t.at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <span className={styles.muted}>No status history</span>
      )}

      <p className={styles.subhead}>Collection and delivery photos</p>
      {proofs.length ? (
        <div className={styles.proofs}>
          {proofs.map((p, i) => (
            <button
              key={`${p.imgUpload}-${i}`}
              type="button"
              className={styles.thumb}
              onClick={() => setViewer(i)}
              title={[p.deliveryType, p.note, when(p.createdAt)].filter(Boolean).join(" · ")}
              aria-label={`Open ${proofPhotos[i].name}`}
            >
              <img src={mediaUrl(p.imgUpload)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      ) : (
        <span className={styles.muted}>No photos</span>
      )}

      <p className={styles.subhead}>Other tickets on this order</p>
      <TicketLinks tickets={order.otherTickets} onOpen={onOpenTicket} />
      <PhotoViewer photos={proofPhotos} index={viewer} onClose={() => setViewer(null)} onIndex={setViewer} />
    </Section>
  );
}

function CustomerSection({ customer, onOpenTicket, onOpenCustomer }) {
  if (!customer) {
    return (
      <Section title="Customer">
        <span className={styles.muted}>No customer on this ticket.</span>
      </Section>
    );
  }
  const exclusions = customer.shopExclusions || [];
  return (
    <Section title="Customer">
      <Dl
        rows={[
          {
            label: "Name",
            value: (
              <button type="button" className={styles.linkBtn} onClick={() => onOpenCustomer(customer.id)}>
                {customer.name || `Customer ${customer.id}`}
              </button>
            ),
          },
          { label: "Email", value: customer.email },
          { label: "Phone", value: customer.phone },
          { label: "Customer since", value: day(customer.customerSince) },
          {
            label: "Orders",
            value: customer.orders
              ? `${customer.orders.total} placed · ${customer.orders.completed} completed`
              : null,
          },
          { label: "Total spend", value: customer.orders ? money(customer.orders.spend) : null },
          {
            label: "Refunds, last 90 days",
            value: customer.refundsLast90Days
              ? `${customer.refundsLast90Days.count} · ${money(customer.refundsLast90Days.amount)}`
              : null,
          },
          { label: "Credit, last 90 days", value: money(customer.creditLast90Days) },
        ]}
      />
      <p className={styles.subhead}>Shop exclusions</p>
      {exclusions.length ? (
        <ul className={styles.list}>
          {exclusions.map((x, i) => (
            <li key={`${x.shopName}-${i}`}>
              <span>
                {x.shopName}
                {x.reason ? <span className={styles.muted}> · {x.reason}</span> : null}
              </span>
              <span className={styles.muted}>{day(x.createdAt)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <span className={styles.muted}>None</span>
      )}
      <p className={styles.subhead}>Past tickets</p>
      <TicketLinks tickets={customer.pastTickets} onOpen={onOpenTicket} />
    </Section>
  );
}

function ShopSection({ shop }) {
  if (!shop) {
    return (
      <Section title="Shop">
        <span className={styles.muted}>No shop on this ticket.</span>
      </Section>
    );
  }
  const rating = shop.rating
    ? `${Number(shop.rating.average).toFixed(1)} / 5 (${shop.rating.count})`
    : "No ratings yet";
  return (
    <Section title="Shop">
      <Dl
        rows={[
          { label: "Shop", value: shop.shopName },
          { label: "Owner", value: shop.ownerName },
          { label: "Email", value: shop.email },
          { label: "Phone", value: shop.phone },
          { label: "Zone", value: shop.zone || "—" },
          { label: "Rating", value: rating },
          { label: "Delivered orders", value: shop.deliveredOrders },
          {
            label: "Tickets per 100 orders",
            value:
              shop.ticketsPer100Orders != null
                ? `${shop.ticketsPer100Orders} (${shop.ticketsTotal} tickets)`
                : null,
          },
          {
            label: "Average reply",
            value: shop.avgReplyHours != null ? `${shop.avgReplyHours} h` : "No replies yet",
          },
        ]}
      />
    </Section>
  );
}

export default function TicketSidePanel({ panel }) {
  const navigate = useNavigate();
  const openTicket = (id) => navigate(`/support-tickets/${id}`);
  return (
    <>
      <OrderSection
        order={panel.order}
        onOpenTicket={openTicket}
        onOpenOrder={(bookingId) => navigate(`/orders/details/${bookingId}`)}
      />
      <CustomerSection
        customer={panel.customer}
        onOpenTicket={openTicket}
        onOpenCustomer={(cid) => navigate(`/customer-management/details/${cid}`)}
      />
      <ShopSection shop={panel.shop} />
    </>
  );
}
