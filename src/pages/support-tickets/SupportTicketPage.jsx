import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { LuArrowLeft, LuCheck, LuClock, LuFileText, LuHistory, LuInbox, LuPhone, LuRefreshCw, LuShieldAlert, LuShoppingBag, LuUserRound } from "react-icons/lu";
import { Button, Field, Modal, Select, Textarea } from "../../design-system";
import { Notice } from "../misc-kit";
import { DirectoryError, PageLoading } from "../directory-table/directoryTable";
import {
  useAssignSupportTicketMutation,
  useClearSupportTicketManualReviewMutation,
  useGetSupportTicketMetaQuery,
  useGetSupportTicketQuery,
  useSetSupportTicketCategoryMutation,
  useSetSupportTicketPriorityMutation,
  useSetSupportTicketStatusMutation,
  useSkipSupportTicketReplyMutation,
} from "../../store/services/api";
import useToaster from "../../components/ui/Toaster";
import { useAccess } from "../../utilities/useAccess";
import { getAccessTokenUserId } from "../../utilities/authStorage";
import { ManualReviewPill, PriorityPill, SafetyPill, StatusPill, TicketCard } from "./supportTicketUi";
import { PRIORITY_LABEL, STATUS_LABEL, categoryOptions, errorText, money, payloadOf, staffRaiserText, timeAgo, when } from "./supportTicketUtils";
import { KIND_LABEL, givenText, payerText, totalsText } from "./compensationForm";
import TicketConversation from "./TicketConversation";
import { NextStepBar, TheySeeCard, TimeSpentCard } from "./TicketProgress";
import TicketSidePanel from "./TicketSidePanel";
import shared from "./SupportTickets.module.css";
import styles from "./TicketPage.module.css";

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
  confirmed: "Said it is sorted",
  rated: "Rated the help",
  no_reply_needed: "No reply needed",
};

const CHANNEL_LABEL = { customer: "Customer tab", shop: "Shop tab", internal: "Internal note" };

function eventText(e) {
  const label = EVENT_LABEL[e.action] || e.action;
  const nice = (v) => STATUS_LABEL[v] || CHANNEL_LABEL[v] || v;
  let change = "";
  if (e.action === "rated") change = e.to ? `: ${e.to} of 5` : "";
  else if (e.action === "message") change = e.to ? ` · ${nice(e.to)}` : "";
  else if (e.from && e.to) change = `: ${nice(e.from)} → ${nice(e.to)}`;
  else if (e.to) change = `: ${nice(e.to)}`;
  return `${label}${change}`;
}

/** Resolve dialog: what was given on the ticket, before it is closed off. */
function ResolveCompensationSummary({ compensation }) {
  const items = compensation?.items || [];
  return (
    <div className={shared.resolveSummary}>
      <p className={shared.subhead} style={{ margin: 0 }}>Compensation given</p>
      {items.length ? (
        <ul className={shared.list}>
          {items.map((c) => (
            <li key={c.id}>
              <span>
                {KIND_LABEL[c.kind] || c.kind}
                <span className={shared.muted}> · {payerText(c, money)}</span>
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

function TicketHeader({ ticket, meta, myId, onRefresh, refreshing, onOpenOrder, onGoTo }) {
  const { success, error: showError } = useToaster();
  const { canCreate, canUpdate } = useAccess("supportTickets");
  const [skipReply, { isLoading: skipping }] = useSkipSupportTicketReplyMutation();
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
  const canAssignMe = canUpdate && myId && admins.some((a) => a.id === myId) && ticket.assignee?.id !== myId;
  const resolvedNoteHint =
    ticket.raisedBy === "shop"
      ? ticket.raisedByStaff?.isPrivate
        ? "Only the person who wrote the ticket sees this note, in the shop app."
        : "The shop sees this note as the answer in the shop app."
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

  const person = ticket.panel?.customer?.name || (ticket.raisedBy === "shop" ? ticket.panel?.shop?.shopName : null);
  const order = ticket.panel?.order;
  const done = ticket.status === "resolved" || ticket.status === "closed";

  return (
    <header className={styles.hero}>
      <div className={styles.heroTop}>
        <div className={styles.heroMain}>
          <div className={styles.heroTags}>
            <span className={styles.number}>{ticket.ticketNumber}</span>
            <StatusPill value={ticket.status} label={ticket.statusLabel} />
            <PriorityPill
              value={ticket.priority}
              label={`${PRIORITY_LABEL[ticket.priority] || ticket.priority} priority`}
            />
            {ticket.safety ? <SafetyPill /> : null}
            {ticket.manualReview ? <ManualReviewPill /> : null}
          </div>
          <h1 className={styles.title}>{ticket.subject}</h1>
          <ul className={styles.meta}>
            <li>
              <LuUserRound size={15} aria-hidden="true" />
              {person || "—"}
            </li>
            {order?.orderTrackId ? (
              <li>
                <LuShoppingBag size={15} aria-hidden="true" />
                <span>
                  Order{" "}
                  <button type="button" className={styles.link} onClick={() => onOpenOrder(order.bookingId)}>
                    {order.orderTrackId}
                  </button>
                </span>
              </li>
            ) : null}
            <li>
              <LuInbox size={15} aria-hidden="true" />
              From {ticket.sourceLabel || ticket.source}
            </li>
            <li title={when(ticket.createdAt)}>
              <LuClock size={15} aria-hidden="true" />
              Opened {timeAgo(ticket.createdAt).replace("Just now", "just now")}
            </li>
          </ul>
        </div>
        <div className={styles.heroButtons}>
          <Button variant="secondary" onClick={onRefresh} disabled={refreshing}>
            <LuRefreshCw size={16} aria-hidden="true" />
            {refreshing ? "Refreshing…" : "Refresh"}
          </Button>
          {done || !canUpdate ? null : (
            <Button onClick={() => changeStatus("resolved")} disabled={statusSaving}>
              <LuCheck size={17} aria-hidden="true" />
              Resolve ticket
            </Button>
          )}
        </div>
      </div>

      {ticket.safety && !done ? <SafetyBanner staff={ticket.raisedByStaff} /> : null}

      <NextStepBar
        ticket={ticket}
        canUpdate={canUpdate}
        canReply={canCreate}
        saving={skipping}
        onGoTo={onGoTo}
        onResolve={() => changeStatus("resolved")}
        onNoReply={() => run(() => skipReply({ id }).unwrap(), "Taken off the waiting list", "Could not update the ticket")}
      />

      <div className={styles.controls}>
        <div className={styles.control}>
          <div className={styles.controlLabel}>
            Assignee
            {canAssignMe ? (
              <button
                type="button"
                className={styles.link}
                disabled={assigning}
                onClick={() => changeAssignee(String(myId))}
              >
                Assign to me
              </button>
            ) : null}
          </div>
          <Select
            aria-label="Assignee"
            value={ticket.assignee ? String(ticket.assignee.id) : ""}
            onChange={changeAssignee}
            options={adminOptions}
            disabled={assigning || !canUpdate}
          />
        </div>
        <div className={styles.control}>
          <div className={styles.controlLabel}>Status</div>
          <Select
            aria-label="Status"
            value={ticket.status}
            onChange={changeStatus}
            options={statusOptions}
            disabled={statusSaving || !canUpdate}
          />
        </div>
        <div className={styles.control}>
          <div className={styles.controlLabel}>Priority</div>
          <Select
            aria-label="Priority"
            value={ticket.priority}
            onChange={(value) =>
              value !== ticket.priority &&
              run(() => setPriority({ id, priority: value }).unwrap(), "Priority changed", "Could not change the priority")
            }
            options={meta.priorities || []}
            disabled={prioritySaving || !canUpdate}
          />
        </div>
        <div className={styles.control}>
          <div className={styles.controlLabel}>Problem type</div>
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
            disabled={categorySaving || !canUpdate}
          />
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
    </header>
  );
}

function TicketDetails({ ticket }) {
  const facts = [
    { label: "Reply promised", value: ticket.promise },
    {
      label: "First reply",
      value: ticket.firstRespondedAt ? when(ticket.firstRespondedAt) : "Not yet",
      warn: !ticket.firstRespondedAt,
    },
    { label: "Contact by", value: CONTACT_LABEL[ticket.contactPreference] || ticket.contactPreference },
    { label: "Best time", value: ticket.contactTime },
    { label: "Guest email", value: ticket.guestEmail },
    {
      label: "Raised by",
      value:
        staffRaiserText(ticket.raisedByStaff?.name, ticket.raisedByStaff?.role) ||
        { customer: "Customer", shop: "Shop", admin: "Admin" }[ticket.raisedBy] ||
        ticket.raisedBy,
    },
    {
      label: "Their phone",
      value: ticket.raisedByStaff?.phone ? (
        <a href={`tel:${ticket.raisedByStaff.phone}`}>{ticket.raisedByStaff.phone}</a>
      ) : null,
    },
    {
      label: "Private",
      value: ticket.raisedByStaff?.isPrivate ? "The shop owner and managers cannot see this ticket." : null,
      wide: true,
      warn: true,
    },
    { label: "Opened", value: when(ticket.createdAt) },
    { label: "Shop asked", value: ticket.shopAskedAt ? when(ticket.shopAskedAt) : null },
    {
      label: "Shop reply due",
      value: ticket.status === "waiting_shop" && !ticket.shopAnsweredAt ? when(ticket.shopReplyBy) : null,
      warn: true,
    },
    { label: "Shop answered", value: ticket.shopAnsweredAt ? when(ticket.shopAnsweredAt) : null },
    { label: "Resolved", value: ticket.resolvedAt ? when(ticket.resolvedAt) : null },
    { label: "Closed", value: ticket.closedAt ? when(ticket.closedAt) : null },
    { label: "App version", value: ticket.appVersion },
    { label: "Resolution note", value: ticket.resolutionNote, wide: true },
    { label: "Device", value: ticket.deviceInfo, wide: true },
  ].filter((f) => f.value != null && f.value !== "");
  return (
    <TicketCard icon={LuFileText} title="Ticket details" extra={ticket.category?.groupLabel || null}>
      <dl className={styles.facts}>
        <div className={`${styles.fact} ${styles.factWide}`}>
          <dt>Reported problem</dt>
          <dd className={styles.factText}>{ticket.description || "No description"}</dd>
        </div>
        {facts.map((f) => (
          <div key={f.label} className={`${styles.fact} ${f.wide ? styles.factWide : ""}`.trim()}>
            <dt>{f.label}</dt>
            <dd className={f.warn ? styles.factWarn : undefined}>{f.value}</dd>
          </div>
        ))}
      </dl>
    </TicketCard>
  );
}

const ACTIVITY_SHORT = 8;

function AuditLog({ events }) {
  const [all, setAll] = useState(false);
  const list = Array.isArray(events) ? [...events].reverse() : [];
  const shown = all ? list : list.slice(0, ACTIVITY_SHORT);
  return (
    <TicketCard icon={LuHistory} title="Audit log" extra="Cannot be edited">
      {list.length ? (
        <ol className={styles.steps}>
          {shown.map((e) => (
            <li key={e.id} className={styles.step}>
              <span className={styles.dot} aria-hidden="true" />
              <div className={styles.stepText}>
                <span>
                  <strong>{e.actorName || (e.actorType === "system" ? "System" : e.actorType)}</strong>
                  {" · "}
                  {eventText(e)}
                  {e.note ? <span className={styles.muted}> · {e.note}</span> : null}
                </span>
                <time>{when(e.at)}</time>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <span className={styles.muted}>Nothing logged yet.</span>
      )}
      {list.length > ACTIVITY_SHORT ? (
        <button type="button" className={styles.more} onClick={() => setAll((v) => !v)}>
          {all ? "Show less" : `Show all ${list.length} actions`}
        </button>
      ) : null}
    </TicketCard>
  );
}

export default function SupportTicketPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { success, error: showError } = useToaster();
  const { canUpdate } = useAccess("supportTickets");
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
  // Asks the conversation to open a tab and put the cursor in its reply box.
  const [goTo, setGoTo] = useState(null);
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
          <LuArrowLeft size={16} aria-hidden="true" />
          Support tickets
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
    <div className={styles.page}>
      <button type="button" className={styles.back} onClick={back}>
        <LuArrowLeft size={16} aria-hidden="true" />
        Support tickets
      </button>

      {alsoViewing.length || ticket.manualReview ? (
        <div className={shared.notices} style={{ margin: 0 }}>
          {alsoViewing.length ? (
            <Notice tone="warning">
              Also viewing: <strong>{alsoViewing.join(", ")}</strong>. Check the conversation before you reply so you
              don't answer twice.
            </Notice>
          ) : null}
          {ticket.manualReview ? (
            <Notice tone="danger">
              <div className={shared.noticeRow}>
                <span>
                  <strong>Manual review:</strong> {ticket.manualReviewReason || "A supervisor should check this ticket."}
                </span>
                {canUpdate ? (
                  <Button size="sm" variant="secondary" onClick={() => setReviewOpen(true)}>
                    Clear manual review
                  </Button>
                ) : null}
              </div>
            </Notice>
          ) : null}
        </div>
      ) : null}

      <TicketHeader
        ticket={ticket}
        meta={meta}
        myId={myId}
        onRefresh={refetch}
        refreshing={isFetching}
        onOpenOrder={(bookingId) => navigate(`/orders/details/${bookingId}`)}
        onGoTo={(tab) => setGoTo({ tab })}
      />

      <div className={styles.layout}>
        <div className={styles.col}>
          <TicketConversation
            ticket={ticket}
            maxPhotos={meta.settings?.maxPhotos || 5}
            templates={meta.replyTemplates}
            goTo={goTo}
          />
          <TicketDetails ticket={ticket} />
          <AuditLog events={ticket.events} />
        </div>
        <div className={styles.col}>
          <TheySeeCard ticket={ticket} />
          <TimeSpentCard ticket={ticket} />
          <TicketSidePanel panel={ticket.panel || {}} ticket={ticket} />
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

/**
 * A driver or shop reported a danger to someone: say what to do first, with the
 * person's number one click away.
 */
function SafetyBanner({ staff }) {
  const who = staffRaiserText(staff?.name, staff?.role) || "the person who reported it";
  return (
    <div className={styles.safety} role="alert">
      <LuShieldAlert size={20} aria-hidden="true" className={styles.safetyIcon} />
      <div className={styles.safetyText}>
        <strong>Safety report: call {who} now.</strong>
        <span>
          Check they are safe and if anyone needs 999. Then move their jobs to someone else if they
          can&apos;t finish, and write what you did as an internal note.
        </span>
      </div>
      {staff?.phone ? (
        <a className={styles.safetyCall} href={`tel:${staff.phone}`}>
          <LuPhone size={16} aria-hidden="true" />
          Call {staff.phone}
        </a>
      ) : null}
    </div>
  );
}
