import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Field, Modal, Select, Textarea } from "../../design-system";
import { Notice } from "../misc-kit";
import {
  DirectoryDotPill,
  DirectoryError,
  DirectoryFormCard,
  DirectoryPanel,
  PageLoading,
} from "../directory-table/directoryTable";
import {
  useAssignSupportTicketMutation,
  useClearSupportTicketManualReviewMutation,
  useGetSupportTicketMetaQuery,
  useGetSupportTicketQuery,
  useSetSupportTicketCategoryMutation,
  useSetSupportTicketPriorityMutation,
  useSetSupportTicketStatusMutation,
} from "../../store/services/api";
import useToaster from "../../components/ui/Toaster";
import { getAccessTokenUserId } from "../../utilities/authStorage";
import { ManualReviewPill, PriorityPill, StatusPill } from "./supportTicketUi";
import { STATUS_LABEL, categoryOptions, errorText, money, payloadOf, when } from "./supportTicketUtils";
import { KIND_LABEL, givenText, payerText, totalsText } from "./compensationForm";
import TicketConversation from "./TicketConversation";
import TicketSidePanel from "./TicketSidePanel";
import styles from "./SupportTickets.module.css";

const CONTACT_LABEL = { app: "In the app", email: "Email", phone: "Phone call" };

const EVENT_LABEL = {
  created: "Ticket created",
  assigned: "Assigned",
  status: "Status changed",
  priority: "Priority changed",
  category: "Problem type changed",
  message: "Message",
  shop_asked: "Asked the shop",
  manual_review: "Marked for manual review",
  manual_review_cleared: "Manual review cleared",
  shop_answered: "Shop answered",
  reopened: "Reopened",
  compensation: "Compensation given",
};

const CHANNEL_LABEL = { customer: "Customer tab", shop: "Shop tab", internal: "Internal note" };

function eventText(e) {
  const label = EVENT_LABEL[e.action] || e.action;
  const nice = (v) => STATUS_LABEL[v] || CHANNEL_LABEL[v] || v;
  let change = "";
  if (e.action === "message") change = e.to ? ` · ${nice(e.to)}` : "";
  else if (e.from && e.to) change = `: ${nice(e.from)} → ${nice(e.to)}`;
  else if (e.to) change = `: ${nice(e.to)}`;
  return `${label}${change}`;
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

/** Resolve dialog: what was given on the ticket, before it is closed off. */
function ResolveCompensationSummary({ compensation }) {
  const items = compensation?.items || [];
  return (
    <div className={styles.resolveSummary}>
      <p className={styles.subhead} style={{ margin: 0 }}>Compensation given</p>
      {items.length ? (
        <ul className={styles.list}>
          {items.map((c) => (
            <li key={c.id}>
              <span>
                {KIND_LABEL[c.kind] || c.kind}
                <span className={styles.muted}> · {payerText(c, money)}</span>
              </span>
              <strong>{givenText(c, money)}</strong>
            </li>
          ))}
        </ul>
      ) : null}
      <strong>{totalsText(compensation?.totals, money)}</strong>
    </div>
  );
}

function TicketActions({ ticket, meta, myId }) {
  const { success, error: showError } = useToaster();
  const [assign, { isLoading: assigning }] = useAssignSupportTicketMutation();
  const [setStatus, { isLoading: statusSaving }] = useSetSupportTicketStatusMutation();
  const [setPriority, { isLoading: prioritySaving }] = useSetSupportTicketPriorityMutation();
  const [setCategory, { isLoading: categorySaving }] = useSetSupportTicketCategoryMutation();
  const [resolveOpen, setResolveOpen] = useState(false);
  const [note, setNote] = useState("");
  const [noteTried, setNoteTried] = useState(false);

  const id = String(ticket.id);
  const admins = meta.admins || [];
  const adminOptions = [
    { value: "", label: "Unassigned" },
    ...admins.map((a) => ({ value: String(a.id), label: a.name })),
  ];
  // Keep a current assignee who is no longer on the admin list visible.
  if (ticket.assignee && !admins.some((a) => a.id === ticket.assignee.id)) {
    adminOptions.push({ value: String(ticket.assignee.id), label: ticket.assignee.name });
  }
  const statusOptions = (meta.statuses || []).filter(
    (s) =>
      s.value !== "new" &&
      !(s.value === "waiting_shop" && !ticket.panel?.shop) &&
      !(s.value === "waiting_customer" && !ticket.panel?.customer)
  );
  if (ticket.status === "new") statusOptions.unshift({ value: "new", label: "New" });
  const audience = ticket.raisedBy === "shop" ? "shop" : "customer";
  const catOptions = categoryOptions(meta.categories?.[audience] || []);
  const canAssignMe = myId && admins.some((a) => a.id === myId) && ticket.assignee?.id !== myId;
  const resolvedNoteHint =
    ticket.raisedBy === "shop"
      ? "The shop sees this note as the answer in the shop app."
      : "The customer sees this note in the app and by email.";

  const run = async (fn, okMessage, failMessage) => {
    try {
      await fn();
      success(okMessage);
      return true;
    } catch (err) {
      showError(errorText(err, failMessage));
      return false;
    }
  };

  const changeAssignee = (value) =>
    run(
      () => assign({ id, assigneeId: value ? Number(value) : null }).unwrap(),
      value ? "Ticket assigned" : "Ticket unassigned",
      "Could not assign the ticket"
    );

  const changeStatus = (value) => {
    if (value === ticket.status) return;
    if (value === "resolved") {
      setNote("");
      setNoteTried(false);
      setResolveOpen(true);
      return;
    }
    run(
      () => setStatus({ id, status: value }).unwrap(),
      `Status: ${STATUS_LABEL[value] || value}`,
      "Could not change the status"
    );
  };

  const resolve = async () => {
    setNoteTried(true);
    if (note.trim().length < 5 || statusSaving) return;
    const ok = await run(
      () => setStatus({ id, status: "resolved", note: note.trim() }).unwrap(),
      "Ticket resolved",
      "Could not resolve the ticket"
    );
    if (ok) setResolveOpen(false);
  };

  return (
    <DirectoryFormCard title="Actions">
      <div className={styles.actionsGrid}>
        <div className={styles.assignRow}>
          <Field label="Assignee">
            <Select
              aria-label="Assignee"
              value={ticket.assignee ? String(ticket.assignee.id) : ""}
              onChange={changeAssignee}
              options={adminOptions}
              disabled={assigning}
            />
          </Field>
          {canAssignMe ? (
            <Button variant="secondary" disabled={assigning} onClick={() => changeAssignee(String(myId))}>
              Assign to me
            </Button>
          ) : null}
        </div>
        <Field label="Status">
          <Select
            aria-label="Status"
            value={ticket.status}
            onChange={changeStatus}
            options={statusOptions}
            disabled={statusSaving}
          />
        </Field>
        <Field label="Priority">
          <Select
            aria-label="Priority"
            value={ticket.priority}
            onChange={(value) =>
              value !== ticket.priority &&
              run(() => setPriority({ id, priority: value }).unwrap(), "Priority changed", "Could not change the priority")
            }
            options={meta.priorities || []}
            disabled={prioritySaving}
          />
        </Field>
        <div className={styles.wide}>
        <Field label="Problem type">
          <Select
            aria-label="Problem type"
            value={ticket.category?.code || ""}
            onChange={(value) =>
              value !== ticket.category?.code &&
              run(
                () => setCategory({ id, categoryCode: value }).unwrap(),
                "Problem type changed",
                "Could not change the problem type"
              )
            }
            options={catOptions}
            disabled={categorySaving}
          />
        </Field>
        </div>
      </div>

      <Modal
        open={resolveOpen}
        title="Resolve ticket"
        description={resolvedNoteHint}
        onClose={() => setResolveOpen(false)}
        primaryLabel={statusSaving ? "Resolving…" : "Resolve"}
        onPrimary={resolve}
        primaryDisabled={statusSaving}
        closeOnBackdrop={false}
      >
        <ResolveCompensationSummary compensation={ticket.compensation} />
        <Field
          label="Resolution note"
          hint="Say what was done, in plain words. Required."
          error={noteTried && note.trim().length < 5 ? "Write what was done (at least 5 characters)" : undefined}
        >
          <Textarea id="resolve-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
      </Modal>
    </DirectoryFormCard>
  );
}

function TicketDetails({ ticket }) {
  const items = Array.isArray(ticket.items) ? ticket.items : [];
  return (
    <DirectoryFormCard title="Reported problem" hint={ticket.category?.groupLabel || undefined}>
      <p className={styles.description}>{ticket.description || "No description"}</p>
      {items.length ? (
        <>
          <p className={styles.subhead}>Items ticked</p>
          <ul className={styles.itemList}>
            {items.map((it) => (
              <li key={`${it.id}-${it.name}`}>
                {it.name}
                {it.service ? ` (${it.service})` : ""}
                {it.qty ? ` × ${it.qty}` : ""}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <Dl
        rows={[
          { label: "Raised by", value: { customer: "Customer", shop: "Shop", admin: "Admin" }[ticket.raisedBy] || ticket.raisedBy },
          { label: "Contact by", value: CONTACT_LABEL[ticket.contactPreference] || ticket.contactPreference },
          { label: "Best time", value: ticket.contactTime },
          { label: "Reply promised", value: ticket.promise },
          { label: "Opened", value: when(ticket.createdAt) },
          { label: "First reply", value: ticket.firstRespondedAt ? when(ticket.firstRespondedAt) : "Not yet" },
          { label: "Shop asked", value: ticket.shopAskedAt ? when(ticket.shopAskedAt) : null },
          { label: "Shop reply due", value: ticket.status === "waiting_shop" && !ticket.shopAnsweredAt ? when(ticket.shopReplyBy) : null },
          { label: "Shop answered", value: ticket.shopAnsweredAt ? when(ticket.shopAnsweredAt) : null },
          { label: "Resolved", value: ticket.resolvedAt ? when(ticket.resolvedAt) : null },
          { label: "Resolution note", value: ticket.resolutionNote },
          { label: "Closed", value: ticket.closedAt ? when(ticket.closedAt) : null },
          { label: "App version", value: ticket.appVersion },
          { label: "Device", value: ticket.deviceInfo },
        ]}
      />
    </DirectoryFormCard>
  );
}

function AuditLog({ events }) {
  const list = Array.isArray(events) ? [...events].reverse() : [];
  return (
    <DirectoryFormCard title="Audit log" hint="Every action on this ticket. It cannot be edited." flush>
      {list.length ? (
        <ul className={styles.events}>
          {list.map((e) => (
            <li key={e.id} className={styles.event}>
              <span className={styles.eventAt}>{when(e.at)}</span>
              <span>
                <strong>{e.actorName || (e.actorType === "system" ? "System" : e.actorType)}</strong>
                {" · "}
                {eventText(e)}
                {e.note ? <span className={styles.muted}> · {e.note}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.tabHint} style={{ paddingBottom: 16 }}>
          Nothing logged yet.
        </p>
      )}
    </DirectoryFormCard>
  );
}

export default function SupportTicketPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { success, error: showError } = useToaster();
  const ticketId = String(id);
  // Refetch now and then: new replies, fresh photo links (they expire after 15 minutes)
  // and who else is viewing.
  const { data, isLoading, isError, error, refetch, isFetching } = useGetSupportTicketQuery(ticketId, {
    pollingInterval: 120000,
    skipPollingIfUnfocused: true,
    refetchOnMountOrArgChange: true,
  });
  const { data: metaData } = useGetSupportTicketMetaQuery();
  const [clearReview, { isLoading: clearing }] = useClearSupportTicketManualReviewMutation();
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
  const myId = useMemo(() => getAccessTokenUserId(), []);

  const ticket = payloadOf(data);
  const meta = payloadOf(metaData);

  const back = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate("/support-tickets");
  };

  if (isLoading) return <PageLoading label="Loading ticket…" />;
  if (isError || !ticket?.id) {
    return (
      <div>
        <button type="button" className={styles.back} onClick={() => navigate("/support-tickets")}>
          ← Support tickets
        </button>
        <DirectoryError onRetry={refetch}>
          {errorText(error, "Could not load this ticket.")}
        </DirectoryError>
      </div>
    );
  }

  const alsoViewing = Array.isArray(ticket.alsoViewing) ? ticket.alsoViewing : [];

  const submitClearReview = async () => {
    try {
      await clearReview({ id: ticketId, note: reviewNote.trim() }).unwrap();
      success("Manual review cleared");
      setReviewOpen(false);
      setReviewNote("");
    } catch (err) {
      showError(errorText(err, "Could not clear manual review"));
    }
  };

  return (
    <div>
      <button type="button" className={styles.back} onClick={back}>
        ← Support tickets
      </button>

      <div className={styles.head}>
        <div style={{ minWidth: 0 }}>
          <h1 className={styles.headTitle}>
            {ticket.ticketNumber} · {ticket.subject}
          </h1>
          <p className={styles.headSub}>
            {ticket.panel?.customer?.name || (ticket.raisedBy === "shop" ? ticket.panel?.shop?.shopName : null) || "—"}
            {ticket.panel?.order?.orderTrackId ? ` · Order ${ticket.panel.order.orderTrackId}` : ""}
            {ticket.assignee ? ` · Assigned to ${ticket.assignee.name}` : " · Unassigned"}
          </p>
          <div className={styles.pills}>
            <PriorityPill value={ticket.priority} />
            <StatusPill value={ticket.status} label={ticket.statusLabel} />
            <DirectoryDotPill tone="neutral">{ticket.sourceLabel || ticket.source}</DirectoryDotPill>
            {ticket.manualReview ? <ManualReviewPill /> : null}
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={refetch} disabled={isFetching}>
          {isFetching ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      {alsoViewing.length || ticket.manualReview ? (
        <div className={styles.notices}>
          {alsoViewing.length ? (
            <Notice tone="warning">
              Also viewing: <strong>{alsoViewing.join(", ")}</strong>. Check the conversation before you reply so you
              don't answer twice.
            </Notice>
          ) : null}
          {ticket.manualReview ? (
            <Notice tone="danger">
              <div className={styles.noticeRow}>
                <span>
                  <strong>Manual review:</strong> {ticket.manualReviewReason || "A supervisor should check this ticket."}
                </span>
                <Button size="sm" variant="secondary" onClick={() => setReviewOpen(true)}>
                  Clear manual review
                </Button>
              </div>
            </Notice>
          ) : null}
        </div>
      ) : null}

      <div className={styles.layout}>
        <div className={styles.col}>
          <TicketActions ticket={ticket} meta={meta} myId={myId} />
          <TicketDetails ticket={ticket} />
          <TicketConversation ticket={ticket} maxPhotos={meta.settings?.maxPhotos || 5} />
          <AuditLog events={ticket.events} />
        </div>
        <div className={styles.col}>
          <DirectoryPanel>
            <TicketSidePanel panel={ticket.panel || {}} ticket={ticket} />
          </DirectoryPanel>
        </div>
      </div>

      <Modal
        open={reviewOpen}
        title="Clear manual review"
        description="Removes the Manual review flag. The reason stays in the audit log."
        onClose={() => setReviewOpen(false)}
        primaryLabel={clearing ? "Clearing…" : "Clear manual review"}
        onPrimary={submitClearReview}
        primaryDisabled={clearing}
      >
        <Field label="Note (optional)" hint="Why it is fine to go ahead, for the audit log">
          <Textarea id="clear-review-note" rows={3} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} maxLength={500} />
        </Field>
      </Modal>
    </div>
  );
}
