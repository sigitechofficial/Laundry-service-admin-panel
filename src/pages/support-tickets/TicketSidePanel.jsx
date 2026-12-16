import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LuGift, LuShoppingBag, LuStore, LuUserRound } from "react-icons/lu";
import { Notice } from "../misc-kit";
import { formatBookingWindow } from "../../utilities/formatters";
import { Button } from "../../design-system";
import { DirectoryDotPill } from "../directory-table/directoryTable";
import { Rows, StatusPill, TicketCard, TicketPhoto } from "./supportTicketUi";
import { capital, day, money, when } from "./supportTicketUtils";
import { KIND_LABEL, RECIPIENT_LABEL, couponDetails, givenText, payerText, totalsText } from "./compensationForm";
import { PhotoViewer } from "./TicketConversation";
import GiveCompensationModal from "./GiveCompensationModal";
import styles from "./TicketPage.module.css";

/** Titled part of a card. With nothing to list, the heading says so on one line. */
function Block({ title, empty, children }) {
  return (
    <div className={styles.block}>
      <h3 className={styles.blockHead}>
        {title}
        {empty ? <span>{empty}</span> : null}
      </h3>
      {empty ? null : children}
    </div>
  );
}

const TICKETS_SHORT = 4;

function TicketLinks({ title, tickets, onOpen }) {
  const [all, setAll] = useState(false);
  const list = tickets || [];
  return (
    <Block title={title} empty={list.length ? null : "None"}>
      <ul className={styles.list}>
        {(all ? list : list.slice(0, TICKETS_SHORT)).map((t) => (
          <li key={t.id}>
            <span>
              <button type="button" className={styles.link} onClick={() => onOpen(t.id)}>
                {t.ticketNumber}
              </button>{" "}
              <span className={styles.muted}>{t.subject}</span>
            </span>
            <StatusPill value={t.status} />
          </li>
        ))}
      </ul>
      {list.length > TICKETS_SHORT ? (
        <button type="button" className={styles.more} onClick={() => setAll((v) => !v)}>
          {all ? "Show less" : `Show all ${list.length} tickets`}
        </button>
      ) : null}
    </Block>
  );
}

/**
 * Collection or delivery: status chip (worked out on the server in the order's time zone),
 * when it should have happened and when it was done, by whom.
 */
function TimingBlock({ title, part }) {
  const t = part?.timing;
  const shouldBe = t?.shouldBe || (part?.date ? formatBookingWindow(part.date, part.from, part.to) : null);
  const doneAt = part?.completedAt ? t?.doneAtLabel || when(part.completedAt) : null;
  return (
    <div className={styles.leg}>
      <div className={styles.legHead}>
        {title}
        <DirectoryDotPill tone={t?.tone || "neutral"}>{t?.label || (part?.completedAt ? "Done" : part?.date ? "Pending" : "Not scheduled")}</DirectoryDotPill>
      </div>
      {shouldBe ? (
        <div className={styles.legLine}>
          <span>Should be</span>
          <span>{shouldBe}</span>
        </div>
      ) : null}
      {doneAt ? (
        <div className={styles.legLine}>
          <span>Done at</span>
          <span>{[doneAt, part.driver].filter(Boolean).join(" · ")}</span>
        </div>
      ) : shouldBe ? (
        <div className={styles.legLine}>
          <span>Not done yet</span>
        </div>
      ) : null}
    </div>
  );
}

function CompensationSection({ ticket, onGive }) {
  const items = ticket?.compensation?.items || [];
  const totals = ticket?.compensation?.totals;
  const closed = ticket?.status === "closed";
  return (
    <TicketCard icon={LuGift} title="Compensation" collapsible>
      {items.length ? (
        <ul className={styles.list}>
          {items.map((c) => (
            <li key={c.id} style={{ display: "block" }}><div className={styles.compItem}>
              <div className={styles.compHead}>
                <strong>{KIND_LABEL[c.kind] || c.kind}</strong>
                <strong>{givenText(c, money)}</strong>
              </div>
              <div className={styles.muted}>
                To {RECIPIENT_LABEL[c.recipientType]?.toLowerCase() || c.recipientType}
                {c.recipientName ? ` ${c.recipientName}` : ""} · Paid by: {payerText(c, money)}
              </div>
              {c.kind === "coupon" ? <div className={styles.muted}>{couponDetails(c, money)}</div> : null}
              {c.kind === "coupon" && Number(c.couponShopCostSoFar) > 0 ? (
                <div className={styles.muted}>Shop charged so far: {money(c.couponShopCostSoFar, c.currency)}</div>
              ) : null}
              {c.balancing && String(c.kind).startsWith("refund_") ? (
                <div className={styles.muted}>
                  Refund took {money(c.refundServiceShopCost, c.currency)} commission;{" "}
                  {c.balancing.type === "debit" ? "extra" : "given back"} {money(c.balancing.amount, c.currency)} to match the split
                </div>
              ) : null}
              <div className={styles.muted}>
                {when(c.createdAt)} · {c.adminName || "Admin"}
              </div>
              {c.note ? <div className={styles.compNote}>{c.note}</div> : null}
              {c.status !== "done" ? (
                <DirectoryDotPill tone="danger">{c.status === "partial" ? `Partly done: ${c.error || ""}` : c.status}</DirectoryDotPill>
              ) : null}
            </div></li>
          ))}
        </ul>
      ) : (
        <span className={styles.muted}>Nothing given on this ticket yet.</span>
      )}
      {items.length ? <strong style={{ fontSize: 13.5 }}>{totalsText(totals, money)}</strong> : null}
      <div>
        <Button size="sm" variant="secondary" onClick={onGive} disabled={closed}>
          Give compensation
        </Button>
        {closed ? <span className={styles.muted}> Reopen the ticket first.</span> : null}
      </div>
    </TicketCard>
  );
}

/** Steps of the order; the same status logged twice in one minute shows once. */
function timelineSteps(timeline = []) {
  return timeline.filter((t, i) => i === 0 || t.status !== timeline[i - 1].status || when(t.at) !== when(timeline[i - 1].at));
}

function OrderSection({ order, onOpenTicket, onOpenOrder }) {
  const [viewer, setViewer] = useState(null);
  if (!order) {
    return (
      <TicketCard icon={LuShoppingBag} title="Order" collapsible>
        <span className={styles.muted}>No order on this ticket.</span>
      </TicketCard>
    );
  }
  const proofs = (order.proofs || []).filter((p) => p.imgUpload);
  const proofPhotos = proofs.map((p, i) => ({
    id: i,
    url: p.imgUpload,
    name: `${p.deliveryType === "pickup" || p.deliveryType === "collection" ? "Collection" : "Delivery"} photo`,
  }));
  const refunds = order.refunds || [];
  const timeline = timelineSteps(order.timeline || []);
  const lines = order.lines || [];
  return (
    <TicketCard icon={LuShoppingBag} title="Order" collapsible>
      {Number(order.refundedTotal) > 0 ? (
        <Notice tone="danger">
          <strong>Already refunded {money(order.refundedTotal, refunds[0]?.currency)}</strong> on this order.
        </Notice>
      ) : null}
      <div className={styles.orderHead}>
        <div>
          <button type="button" className={`${styles.link} ${styles.orderNo}`} onClick={() => onOpenOrder(order.bookingId)}>
            {order.orderTrackId}
          </button>
          <div className={styles.muted}>Placed {when(order.createdAt)}</div>
        </div>
        <div className={styles.orderTotal}>
          <strong>{money(order.orderAmount)}</strong>
          <span className={styles.muted}>Order total</span>
        </div>
      </div>

      <Rows
        rows={[
          { label: "Status", value: order.status },
          { label: "Payment", value: capital(order.paymentType) },
          { label: "Invoice", value: capital(order.invoiceStatus) },
          { label: "Items", value: order.totalItems },
          { label: "Subtotal", value: money(order.subTotal) },
        ]}
      />

      <div className={styles.legs}>
        <TimingBlock title="Collection" part={order.collection} />
        <TimingBlock title="Delivery" part={order.delivery} />
      </div>

      <Block title="Invoice lines" empty={lines.length ? null : "None"}>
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
      </Block>

      <Block title="Refunds" empty={refunds.length ? null : "None"}>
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
      </Block>

      <Block title="Timeline" empty={timeline.length ? null : "No status history"}>
        <ol className={styles.steps}>
          {timeline.map((t, i) => (
            <li key={`${t.at}-${i}`} className={styles.step}>
              <span className={`${styles.dot} ${i === timeline.length - 1 ? styles.dotOn : ""}`.trim()} aria-hidden="true" />
              <div className={styles.stepText}>
                <span>{t.status || "—"}</span>
                <time>{when(t.at)}</time>
              </div>
            </li>
          ))}
        </ol>
      </Block>

      <Block title="Collection and delivery photos" empty={proofs.length ? null : "None"}>
        <div className={styles.photos}>
          {proofs.map((p, i) => (
            <button
              key={`${p.imgUpload}-${i}`}
              type="button"
              className={`${styles.photo} ${styles.photoSmall}`}
              onClick={() => setViewer(i)}
              title={[p.deliveryType, p.note, when(p.createdAt)].filter(Boolean).join(" · ")}
              aria-label={`Open ${proofPhotos[i].name}`}
            >
              <TicketPhoto url={p.imgUpload} lazy />
            </button>
          ))}
        </div>
      </Block>

      <TicketLinks title="Other tickets on this order" tickets={order.otherTickets} onOpen={onOpenTicket} />
      <PhotoViewer photos={proofPhotos} index={viewer} onClose={() => setViewer(null)} onIndex={setViewer} />
    </TicketCard>
  );
}

const mail = (v) => (v ? <a className={styles.link} href={`mailto:${v}`}>{v}</a> : null);
const tel = (v) => (v ? <a className={styles.link} href={`tel:${String(v).replace(/\s/g, "")}`}>{v}</a> : null);

function CustomerSection({ customer, onOpenTicket, onOpenCustomer }) {
  if (!customer) {
    return (
      <TicketCard icon={LuUserRound} title="Customer" collapsible>
        <span className={styles.muted}>No customer on this ticket.</span>
      </TicketCard>
    );
  }
  const exclusions = customer.shopExclusions || [];
  const refunds = customer.refundsLast90Days;
  return (
    <TicketCard icon={LuUserRound} title="Customer" collapsible>
      <Rows
        rows={[
          {
            label: "Name",
            value: (
              <button type="button" className={styles.link} onClick={() => onOpenCustomer(customer.id)}>
                {customer.name || `Customer ${customer.id}`}
              </button>
            ),
          },
          { label: "Email", value: mail(customer.email) },
          { label: "Phone", value: tel(customer.phone) },
          { label: "Customer since", value: day(customer.customerSince) },
          { label: "Credit, 90 days", value: money(customer.creditLast90Days) },
        ]}
      />
      {customer.orders ? (
        <div className={styles.stats}>
          <div className={styles.stat}>
            <strong>{customer.orders.total}</strong>
            <span>Orders placed, {customer.orders.completed} completed</span>
          </div>
          <div className={styles.stat}>
            <strong>{money(customer.orders.spend)}</strong>
            <span>Total spend</span>
          </div>
          <div className={styles.stat}>
            <strong>{refunds ? money(refunds.amount) : "—"}</strong>
            <span>{refunds ? `${refunds.count} refund${Number(refunds.count) === 1 ? "" : "s"} in 90 days` : "Refunds in 90 days"}</span>
          </div>
        </div>
      ) : null}
      <Block title="Shop exclusions" empty={exclusions.length ? null : "None"}>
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
      </Block>
      <TicketLinks title="Past tickets" tickets={customer.pastTickets} onOpen={onOpenTicket} />
    </TicketCard>
  );
}

function ShopSection({ shop }) {
  if (!shop) {
    return (
      <TicketCard icon={LuStore} title="Shop" collapsible>
        <span className={styles.muted}>No shop on this ticket.</span>
      </TicketCard>
    );
  }
  const rating = shop.rating
    ? `${Number(shop.rating.average).toFixed(1)} / 5 (${shop.rating.count})`
    : "No ratings yet";
  return (
    <TicketCard icon={LuStore} title="Shop" collapsible>
      <Rows
        rows={[
          { label: "Shop", value: shop.shopName },
          { label: "Owner", value: shop.ownerName },
          { label: "Email", value: mail(shop.email) },
          { label: "Phone", value: tel(shop.phone) },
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
    </TicketCard>
  );
}

export default function TicketSidePanel({ panel, ticket }) {
  const navigate = useNavigate();
  const [giveOpen, setGiveOpen] = useState(false);
  const openTicket = (id) => navigate(`/support-tickets/${id}`);
  return (
    <>
      <OrderSection
        order={panel.order}
        onOpenTicket={openTicket}
        onOpenOrder={(bookingId) => navigate(`/orders/details/${bookingId}`)}
      />
      {ticket ? (
        <>
          <CompensationSection ticket={ticket} onGive={() => setGiveOpen(true)} />
          <GiveCompensationModal open={giveOpen} ticketId={String(ticket.id)} onClose={() => setGiveOpen(false)} />
        </>
      ) : null}
      <CustomerSection
        customer={panel.customer}
        onOpenTicket={openTicket}
        onOpenCustomer={(cid) => navigate(`/customer-management/details/${cid}`)}
      />
      <ShopSection shop={panel.shop} />
    </>
  );
}
