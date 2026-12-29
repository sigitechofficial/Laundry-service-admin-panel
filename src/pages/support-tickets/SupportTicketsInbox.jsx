import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button, PageHeader, Select, Table } from "../../design-system";
import {
  useGetSupportTicketMetaQuery,
  useGetSupportTicketsQuery,
} from "../../store/services/api";
import {
  DirectoryActionView,
  DirectoryActions,
  DirectoryClearButton,
  DirectoryError,
  DirectorySearch,
  DirectoryTableWrap,
  DirectoryToolSelect,
  DirectoryToolbar,
  DirectoryToolbarEnd,
  PageLoading,
} from "../directory-table/directoryTable";
import { ManualReviewPill, PriorityPill, SafetyPill, StatusPill } from "./supportTicketUi";
import { QUEUES, categoryOptions, payloadOf, staffRaiserText, timeAgo, when } from "./supportTicketUtils";
import { RAISED_BY_OPTIONS, raisedByQuery } from "./staffTicketFilters";
import NewTicketModal from "./NewTicketModal";
import SupportOverview from "./SupportOverview";
import { ClockPill } from "./TicketProgress";
import { useAccess } from "../../utilities/useAccess";
import styles from "./SupportTickets.module.css";

const PAGE_SIZE = 25;
const DEFAULT_QUEUE = "needs_reply";
/** Queues that turn red when they are not empty. */
const ALERT_QUEUES = ["overdue", "safety"];
const LAST_FROM = { admin: "Support", customer: "Customer", shop: "Shop" };
const FILTER_KEYS = ["priority", "category", "source", "status", "raisedBy"];

export default function SupportTicketsInbox() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const queue = QUEUES.some((q) => q.value === params.get("queue"))
    ? params.get("queue")
    : DEFAULT_QUEUE;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || ""]));
  const q = params.get("q") || "";
  const [search, setSearch] = useState(q);
  const [newOpen, setNewOpen] = useState(false);
  const { canCreate } = useAccess("supportTickets");
  const queuesRef = useRef(null);

  // On a phone the queue row scrolls sideways: keep the chosen queue in view.
  useEffect(() => {
    const el = queuesRef.current?.querySelector('[aria-selected="true"]');
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [queue]);

  // Filters live in the URL so Back from a ticket returns to the same list.
  const update = (patch, resetPage = true) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        Object.entries(patch).forEach(([k, v]) => {
          if (v === "" || v == null) next.delete(k);
          else next.set(k, String(v));
        });
        if (resetPage) next.delete("page");
        return next;
      },
      { replace: true }
    );
  };

  useEffect(() => {
    if (search.trim() === q) return undefined;
    const t = window.setTimeout(() => update({ q: search.trim() }), 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const queryArgs = useMemo(
    () => ({
      queue,
      page,
      limit: PAGE_SIZE,
      ...(q ? { q } : {}),
      ...Object.fromEntries(Object.entries(filters).filter(([k, v]) => v && k !== "raisedBy")),
      ...raisedByQuery(filters.raisedBy),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queue, page, q, filters.priority, filters.category, filters.source, filters.status, filters.raisedBy]
  );

  const { data, isLoading, isFetching, isError, refetch } = useGetSupportTicketsQuery(queryArgs, {
    pollingInterval: 60000,
    skipPollingIfUnfocused: true,
    refetchOnMountOrArgChange: true,
  });
  const { data: metaData } = useGetSupportTicketMetaQuery();

  const payload = payloadOf(data);
  const meta = payloadOf(metaData);
  const tickets = Array.isArray(payload.tickets) ? payload.tickets : [];
  const counts = payload.counts || {};
  const pagination = payload.pagination || { page: 1, totalPages: 1, total: 0 };

  const priorityOptions = [
    { value: "", label: "All priorities" },
    ...(meta.priorities || []),
  ];
  const sourceOptions = [{ value: "", label: "All sources" }, ...(meta.sources || [])];
  const statusOptions = [{ value: "", label: "All statuses" }, ...(meta.statuses || [])];
  const categoryOpts = [
    { value: "", label: "All problem types" },
    ...categoryOptions(meta.categories?.customer || []),
    ...categoryOptions(meta.categories?.shop || []),
  ];

  const hasFilters = FILTER_KEYS.some((k) => filters[k]) || q;
  const open = (id) => navigate(`/support-tickets/${id}`);

  const columns = [
    {
      key: "ticket",
      header: "Ticket",
      render: (row) => (
        <div className={styles.ticketCell}>
          {row.adminUnread > 0 ? (
            <span className={styles.unreadDot} title={`${row.adminUnread} unread`} aria-label="Unread" />
          ) : (
            <span className={styles.unreadSpacer} aria-hidden="true" />
          )}
          <button type="button" className={styles.ticketBtn} onClick={() => open(row.id)}>
            <span className={`${styles.ticketNo} ${row.adminUnread > 0 ? styles.bold : ""}`}>
              {row.ticketNumber}
            </span>
            <span className={styles.ticketSubject}>{row.subject}</span>
            {row.lastMessage ? (
              <span className={styles.ticketLast}>
                {LAST_FROM[row.lastMessage.from] || "Message"}: {row.lastMessage.text}
              </span>
            ) : null}
            {row.safety ? <SafetyPill /> : null}
            {row.manualReview ? <ManualReviewPill /> : null}
          </button>
        </div>
      ),
    },
    {
      key: "who",
      header: "Customer / shop",
      render: (row) => (
        <div className={styles.cellStack}>
          <span>{row.customer?.name || (row.raisedBy === "shop" ? staffRaiserText(row.raisedByName, row.raisedByRole) || "Raised by shop" : "—")}</span>
          {row.shopName ? <span className={styles.muted}>{row.shopName}</span> : null}
        </div>
      ),
    },
    {
      key: "order",
      header: "Order",
      render: (row) => row.orderTrackId || "—",
    },
    {
      key: "status",
      header: "Status and priority",
      render: (row) => (
        <div className={styles.cellStack}>
          <StatusPill value={row.status} label={row.statusLabel} />
          <PriorityPill value={row.priority} />
          <span className={styles.muted}>{row.sourceLabel}</span>
        </div>
      ),
    },
    {
      key: "waiting",
      header: "Reply due",
      render: (row) => (
        <div className={styles.cellStack}>
          {row.replyClock?.state && row.replyClock.state !== "none" ? (
            <ClockPill clock={row.replyClock} />
          ) : (
            <span>{row.confirmedAt ? "They said it is sorted" : "Nobody waiting"}</span>
          )}
          <span className={styles.muted} title={when(row.lastMessageAt)}>
            Last message {timeAgo(row.lastMessageAt)}
          </span>
        </div>
      ),
    },
    {
      key: "assignee",
      header: "Assignee",
      render: (row) => row.assignee?.name || <span className={styles.muted}>Unassigned</span>,
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <DirectoryActions>
          <DirectoryActionView title="Open ticket" onClick={() => open(row.id)} />
        </DirectoryActions>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Support tickets"
        description="Problems reported by customers and shops, and tickets logged from phone or email"
        actions={canCreate ? <Button onClick={() => setNewOpen(true)}>New ticket</Button> : null}
      />

      <SupportOverview
        onProblem={(code) => update({ queue: "all", category: code })}
      />

      <div ref={queuesRef} className={styles.queues} role="tablist" aria-label="Queues">
        {QUEUES.map((item) => {
          const on = item.value === queue;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={on}
              className={`${styles.queue} ${on ? styles.queueOn : ""} ${
                ALERT_QUEUES.includes(item.value) && counts[item.value] > 0 ? styles.queueAlert : ""
              }`.trim()}
              onClick={() => update({ queue: item.value })}
            >
              {item.label}
              <span className={styles.queueCount}>{counts[item.value] ?? "–"}</span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <PageLoading label="Loading tickets…" />
      ) : isError ? (
        <DirectoryError onRetry={refetch}>Could not load support tickets.</DirectoryError>
      ) : (
        <DirectoryTableWrap
          toolbar={
            <DirectoryToolbar>
              <DirectorySearch
                id="support-ticket-search"
                value={search}
                onChange={setSearch}
                placeholder="Ticket, order, name or phone"
              />
              <DirectoryToolSelect label="Priority">
                <Select
                  aria-label="Priority"
                  value={filters.priority}
                  onChange={(v) => update({ priority: v })}
                  options={priorityOptions}
                />
              </DirectoryToolSelect>
              <DirectoryToolSelect label="Problem type">
                <Select
                  aria-label="Problem type"
                  value={filters.category}
                  onChange={(v) => update({ category: v })}
                  options={categoryOpts}
                />
              </DirectoryToolSelect>
              <DirectoryToolSelect label="Raised by">
                <Select
                  aria-label="Raised by"
                  value={filters.raisedBy}
                  onChange={(v) => update({ raisedBy: v })}
                  options={RAISED_BY_OPTIONS}
                />
              </DirectoryToolSelect>
              <DirectoryToolSelect label="Source">
                <Select
                  aria-label="Source"
                  value={filters.source}
                  onChange={(v) => update({ source: v })}
                  options={sourceOptions}
                />
              </DirectoryToolSelect>
              <DirectoryToolSelect label="Status">
                <Select
                  aria-label="Status"
                  value={filters.status}
                  onChange={(v) => update({ status: v })}
                  options={statusOptions}
                />
              </DirectoryToolSelect>
              {hasFilters ? (
                <DirectoryToolbarEnd>
                  <DirectoryClearButton
                    onClick={() => {
                      setSearch("");
                      update({ q: "", priority: "", category: "", source: "", status: "", raisedBy: "" });
                    }}
                  />
                </DirectoryToolbarEnd>
              ) : null}
            </DirectoryToolbar>
          }
          footer={
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
              <p className="jd-lead" style={{ margin: 0 }}>
                Page {pagination.page} of {pagination.totalPages || 1} ({pagination.total || 0} total)
                {isFetching ? " · Updating…" : ""}
              </p>
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => update({ page: page - 1 }, false)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= (pagination.totalPages || 1)}
                onClick={() => update({ page: page + 1 }, false)}
              >
                Next
              </Button>
            </div>
          }
        >
          <Table
            columns={columns}
            rows={tickets}
            rowKey={(row) => row.id}
            empty={
              hasFilters
                ? "No tickets match these filters"
                : queue === "needs_reply" || queue === "overdue"
                  ? "All answered: nobody is waiting for support"
                  : "No tickets in this queue"
            }
          />
        </DirectoryTableWrap>
      )}

      <NewTicketModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        meta={meta}
        onCreated={(id) => {
          setNewOpen(false);
          open(id);
        }}
      />
    </div>
  );
}
