import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, PageHeader, Table } from "../../../design-system";
import { MdMailOutline, MdOutlinePhone, MdOutlineLocationOn } from "../../../shared/icons/index";
import {
  useGetShopEmployeeOverviewQuery,
  useGetAllEmployeesWithShopInfoQuery,
  useGetShopsDataQuery,
} from "../../../store/services/api";
import { Delay } from "../../../components/shared/Loaders";
import {
  DirectoryDotPill,
  DirectoryMetrics,
  DirectoryStatusPill,
  DirectoryTableWrap,
} from "../../directory-table/directoryTable";
import {
  DATE_TIME_FORMAT,
  formatBookingWindow,
  formatDate,
  formatMoney,
  joinMediaUrl,
} from "../../../utilities/formatters";
import { formatPhoneWithCountryCode, openTel, openWhatsApp } from "../../../utilities/contactLinks";
import AddEmployeeModal from "../../employee-management/employee-modals/AddEmployeeModal";
import DeleteEmployeeModal from "../../employee-management/employee-modals/DeleteEmployeeModal";
import shopCss from "../ShopDetail.module.css";
import css from "./ShopEmployeeDetail.module.css";
import {
  CAPABILITY_GROUPS,
  activityFeed,
  assignmentText,
  legLabel,
  orderStatusTone,
  ticketStatusLabel,
  ticketStatusTone,
} from "./employeeDetailUtils";

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
}

function CardHead({ title, sub, action }) {
  return (
    <div className={shopCss.cardHead}>
      <div>
        <h2 className={shopCss.cardTitle}>{title}</h2>
        {sub ? <p className={shopCss.cardSub}>{sub}</p> : null}
      </div>
      {action || null}
    </div>
  );
}

function Fact({ label, children, wide = false }) {
  const empty = children == null || children === "" || children === "—";
  return (
    <div className={`${shopCss.fact} ${wide ? shopCss.factWide : ""}`.trim()}>
      <dt className={shopCss.factLabel}>{label}</dt>
      <dd className={`${shopCss.factValue} ${empty ? shopCss.factEmpty : ""}`.trim()}>
        {empty ? "Not set" : children}
      </dd>
    </div>
  );
}

function OrderLink({ bookingId, orderTrackId }) {
  const navigate = useNavigate();
  if (!bookingId) return <span>—</span>;
  return (
    <button type="button" className={css.orderLink} onClick={() => navigate(`/orders/details/${bookingId}`)}>
      #{orderTrackId || bookingId}
    </button>
  );
}

function LegChips({ legs = [] }) {
  return (
    <span className={css.legs}>
      {legs.map((leg) => (
        <span key={leg} className={`${css.leg} ${leg === "delivery" ? css.legDelivery : css.legPickup}`}>
          {legLabel(leg)}
        </span>
      ))}
    </span>
  );
}

function StatusPill({ statusId, status }) {
  return <DirectoryDotPill tone={orderStatusTone(statusId)}>{status || `Status ${statusId}`}</DirectoryDotPill>;
}

const metricIcon = (path) =>
  function MetricIcon() {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {path}
      </svg>
    );
  };
const IconRoute = metricIcon(<><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" /></>);
const IconBox = metricIcon(<><path d="M4 8l8-4 8 4-8 4-8-4Z" /><path d="M4 8v8l8 4 8-4V8" /><path d="M12 12v8" /></>);
const IconTruck = metricIcon(<><path d="M3 6h11v10H3z" /><path d="M14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" /></>);
const IconAlert = metricIcon(<><path d="M12 4 2.8 19.5h18.4L12 4Z" /><path d="M12 10v4M12 17h.01" /></>);
const IconChat = metricIcon(<path d="M5 5h14v10H9l-4 4V5Z" />);
const IconList = metricIcon(<><path d="M8 6h12M8 12h12M8 18h12" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></>);

export default function ShopEmployeeDetailPage() {
  const navigate = useNavigate();
  const { employeeId } = useParams();
  const [activeTab, setActiveTab] = useState("overview");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data, isLoading, isFetching, isError, error, refetch } = useGetShopEmployeeOverviewQuery(employeeId, {
    skip: !employeeId,
    refetchOnMountOrArgChange: true,
  });
  const overview = data?.data;

  // Edit uses the same record shape as the list page.
  const { data: employeesResponse, refetch: refetchEmployees } = useGetAllEmployeesWithShopInfoQuery(undefined, {
    skip: !editOpen,
  });
  const fullEmployee = useMemo(
    () => (employeesResponse?.data?.employees || []).find((e) => String(e.id) === String(employeeId)) || null,
    [employeesResponse?.data?.employees, employeeId]
  );
  const { data: shopsResponse } = useGetShopsDataQuery(undefined, { skip: !editOpen });
  const shopOptions = useMemo(
    () =>
      (shopsResponse?.data?.AllShopsData || []).map((shop) => ({
        value: String(shop.id),
        label: shop.shopName || shop.name || shop.businessName || `Shop ${shop.id}`,
      })),
    [shopsResponse?.data?.AllShopsData]
  );

  const feed = useMemo(() => (overview ? activityFeed(overview).slice(0, 12) : []), [overview]);

  if (isLoading) return <Delay />;

  if (isError || !overview) {
    const notFound = error?.status === 404;
    return (
      <div>
        <PageHeader title="Employee details" description="Shop staff profile, jobs and history" />
        <div style={{ textAlign: "center", padding: 28 }}>
          <p className="jd-lead" style={{ margin: "0 0 12px" }}>
            {notFound ? "This employee was not found." : "Could not load this employee."}
          </p>
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            <Button variant="secondary" onClick={() => navigate("/shop-management/employees")}>
              Back to employees
            </Button>
            {!notFound ? <Button onClick={() => refetch()}>Retry</Button> : null}
          </div>
        </div>
      </div>
    );
  }

  const { employee, shop, vehicle, capabilities, stats } = overview;
  const phone = formatPhoneWithCountryCode(employee.countryCode, employee.phoneNum);
  const imageUrl = employee.image ? joinMediaUrl(employee.image) : "";
  const isManager = Boolean(employee.isManager);

  const TABS = [
    { value: "overview", label: "Overview" },
    { value: "active", label: "Active jobs", count: stats.activeJobs },
    ...(isManager ? [{ value: "shop", label: "Shop orders", count: stats.shopPendingOrders }] : []),
    { value: "completed", label: "Completed", count: overview.completedLegs.length },
    { value: "attempts", label: "Attempts", count: overview.attempts.length },
    { value: "assignments", label: "Assignments", count: overview.assignments.length },
    { value: "activity", label: "Status updates", count: overview.statusUpdates.length },
    { value: "tickets", label: "Tickets", count: overview.tickets.length },
  ];

  const orderColumns = (withLegs, dateKey = "next") => [
    {
      key: "order",
      header: "Order",
      render: (row) => (
        <div className={css.cellStack}>
          <OrderLink bookingId={row.bookingId} orderTrackId={row.orderTrackId} />
          <span className={css.cellMeta}>{[row.customerName, row.postcode].filter(Boolean).join(" · ") || "—"}</span>
        </div>
      ),
    },
    ...(withLegs ? [{ key: "legs", header: "Job", render: (row) => <LegChips legs={row.legs} /> }] : []),
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusPill statusId={row.statusId} status={row.status} />,
    },
    dateKey === "completed"
      ? {
          key: "when",
          header: "Done on",
          render: (row) => formatDate(row.completedAt, DATE_TIME_FORMAT),
        }
      : {
          key: "pickup",
          header: "Pickup",
          render: (row) => formatBookingWindow(row.collectionDate, row.collectionTimeFrom, row.collectionTimeTo),
        },
    ...(dateKey === "completed"
      ? []
      : [
          {
            key: "delivery",
            header: "Delivery",
            render: (row) => formatBookingWindow(row.deliveryDate, row.deliveryTimeFrom, row.deliveryTimeTo),
          },
        ]),
    {
      key: "amount",
      header: "Amount",
      align: "end",
      render: (row) => (
        <div className={css.cellStackEnd}>
          <span>{row.orderAmount != null ? formatMoney(row.orderAmount, "£") : "—"}</span>
          {row.paymentType ? <span className={css.cellMeta}>{row.paymentType === "cash" ? "Cash" : "Card"}</span> : null}
        </div>
      ),
    },
  ];

  const attemptColumns = [
    { key: "order", header: "Order", render: (row) => <OrderLink bookingId={row.bookingId} orderTrackId={row.orderTrackId} /> },
    { key: "leg", header: "Job", render: (row) => <LegChips legs={[row.leg]} /> },
    {
      key: "status",
      header: "Result",
      render: (row) => (
        <DirectoryDotPill tone={row.status === "failed" ? "danger" : row.status === "completed" ? "success" : "info"}>
          {row.status === "failed" ? "Failed" : row.status === "completed" ? "Done" : "Arrived"}
          {row.attemptNumber ? ` · try ${row.attemptNumber}` : ""}
        </DirectoryDotPill>
      ),
    },
    {
      key: "reason",
      header: "Reason / note",
      render: (row) =>
        row.failureReason || row.failureNote ? (
          <div className={css.cellStack}>
            <span>{row.failureReason || "—"}</span>
            {row.failureNote ? <span className={css.cellMeta}>{row.failureNote}</span> : null}
          </div>
        ) : (
          "—"
        ),
    },
    {
      key: "late",
      header: "Late",
      render: (row) => (row.lateMinutes > 0 ? <span className={css.late}>{row.lateMinutes} min</span> : "On time"),
    },
    {
      key: "fee",
      header: "Fee",
      align: "end",
      render: (row) =>
        row.fee > 0 ? (row.feeWaived ? `${formatMoney(row.fee, "£")} (waived)` : formatMoney(row.fee, "£")) : "—",
    },
    { key: "when", header: "When", render: (row) => formatDate(row.failedAt || row.completedAt || row.arrivedAt || row.createdAt, DATE_TIME_FORMAT) },
  ];

  const assignmentColumns = [
    { key: "order", header: "Order", render: (row) => <OrderLink bookingId={row.bookingId} orderTrackId={row.orderTrackId} /> },
    { key: "leg", header: "Job", render: (row) => (row.leg ? <LegChips legs={[row.leg]} /> : "—") },
    {
      key: "what",
      header: "What happened",
      render: (row) => (
        <div className={css.cellStack}>
          <span>{assignmentText(row)}</span>
          {row.reason || row.note ? (
            <span className={css.cellMeta}>{[row.reason, row.note].filter(Boolean).join(" · ")}</span>
          ) : null}
        </div>
      ),
    },
    { key: "by", header: "Done by", render: (row) => row.actorName || "—" },
    { key: "when", header: "When", render: (row) => formatDate(row.createdAt, DATE_TIME_FORMAT) },
  ];

  const statusColumns = [
    { key: "order", header: "Order", render: (row) => <OrderLink bookingId={row.bookingId} orderTrackId={row.orderTrackId} /> },
    { key: "status", header: "Moved order to", render: (row) => <StatusPill statusId={row.statusId} status={row.status} /> },
    { key: "when", header: "When", render: (row) => formatDate(row.createdAt, DATE_TIME_FORMAT) },
  ];

  const ticketColumns = [
    {
      key: "ticket",
      header: "Ticket",
      render: (row) => (
        <div className={css.cellStack}>
          <button type="button" className={css.orderLink} onClick={() => navigate(`/support-tickets/${row.id}`)}>
            {row.ticketNumber || `Ticket ${row.id}`}
          </button>
          <span className={css.cellMeta}>{row.subject || "—"}</span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <DirectoryDotPill tone={ticketStatusTone(row.status)}>{ticketStatusLabel(row.status)}</DirectoryDotPill>,
    },
    { key: "order", header: "Order", render: (row) => (row.bookingId ? <OrderLink bookingId={row.bookingId} orderTrackId={row.orderTrackId} /> : "—") },
    { key: "when", header: "Opened", render: (row) => formatDate(row.createdAt, DATE_TIME_FORMAT) },
    { key: "last", header: "Last message", render: (row) => formatDate(row.lastMessageAt, DATE_TIME_FORMAT) },
  ];

  const listFooter = (rows) =>
    rows.length >= (overview.listLimit || 100) ? (
      <span className={shopCss.muted}>Showing the latest {overview.listLimit || 100}.</span>
    ) : null;

  const nextJobs = overview.activeJobs.slice(0, 5);

  return (
    <div>
      <PageHeader
        title={employee.name}
        description="Shop staff profile, jobs and history"
        actions={
          <>
            <Button variant="ghost" onClick={() => navigate("/shop-management/employees")}>
              ← Back to employees
            </Button>
            {shop?.id ? (
              <Button variant="secondary" onClick={() => navigate(`/shop-management/details/${shop.id}`)}>
                Open shop
              </Button>
            ) : null}
            <Button onClick={() => setEditOpen(true)}>Edit employee</Button>
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              Delete
            </Button>
          </>
        }
      />

      <section className={css.hero}>
        <div className={css.avatar} aria-hidden="true">
          {imageUrl ? <img src={imageUrl} alt="" /> : initials(employee.name)}
        </div>
        <div className={css.heroMain}>
          <div className={css.heroBadges}>
            <DirectoryStatusPill active={employee.status} />
            <span className={css.roleChip}>{employee.roleName || "Shop staff"}</span>
            <span className={css.idChip}>ID {employee.id}</span>
            {isFetching ? <span className={css.idChip}>Updating…</span> : null}
          </div>
          <div className={css.heroLine}>
            {shop ? (
              <span>
                Works at <strong>{shop.name}</strong>
                {shop.ownerName ? ` · owner ${shop.ownerName}` : ""}
              </span>
            ) : (
              <span className={css.mutedText}>Not linked to a shop</span>
            )}
          </div>
          <div className={css.heroContacts}>
            <span><MdOutlinePhone size={14} /> {phone || "No phone"}</span>
            <span><MdMailOutline size={14} /> {employee.email || "No email"}</span>
            {shop?.address ? <span><MdOutlineLocationOn size={14} /> {shop.address}</span> : null}
          </div>
        </div>
        <div className={css.heroActions}>
          <Button variant="secondary" disabled={!phone} onClick={() => openTel(phone)}>
            Call
          </Button>
          <Button variant="secondary" disabled={!phone} onClick={() => openWhatsApp(phone)}>
            WhatsApp
          </Button>
        </div>
      </section>

      <nav className={shopCss.tabs} role="tablist" aria-label="Employee sections">
        {TABS.map((tab) => {
          const active = activeTab === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              className={`${shopCss.tab} ${active ? shopCss.tabActive : ""}`.trim()}
              onClick={() => setActiveTab(tab.value)}
            >
              {tab.label}
              {tab.count != null ? <span className={shopCss.tabCount}>{tab.count}</span> : null}
            </button>
          );
        })}
      </nav>

      {activeTab === "overview" && (
        <>
          <DirectoryMetrics
            items={[
              {
                label: "Active jobs",
                value: stats.activeJobs,
                tone: "brand",
                icon: IconRoute,
                hint: `${stats.activePickups} pickups · ${stats.activeDeliveries} deliveries`,
              },
              {
                label: "Pickups done",
                value: stats.pickupsDone,
                tone: "success",
                icon: IconBox,
                hint: `${stats.pickupsLast30Days} in the last 30 days`,
              },
              {
                label: "Deliveries done",
                value: stats.deliveriesDone,
                tone: "navy",
                icon: IconTruck,
                hint: `${stats.deliveriesLast30Days} in the last 30 days`,
              },
              {
                label: "Failed attempts",
                value: stats.failedAttempts,
                tone: stats.failedAttempts ? "danger" : "neutral",
                icon: IconAlert,
                hint: stats.lateArrivals
                  ? `${stats.lateArrivals} late · avg ${stats.averageLateMinutes} min`
                  : "No late arrivals",
              },
              isManager
                ? {
                    label: "Shop pending",
                    value: stats.shopPendingOrders,
                    tone: "warning",
                    icon: IconList,
                    hint: "Orders still open at the shop",
                  }
                : {
                    label: "Taken off jobs",
                    value: stats.takenOffJobs,
                    tone: "warning",
                    icon: IconList,
                    hint: "Unassigned or moved to someone else",
                  },
              {
                label: "Tickets",
                value: stats.ticketsRaised,
                tone: "neutral",
                icon: IconChat,
                hint: stats.openTickets ? `${stats.openTickets} still open` : "None open",
              },
            ]}
          />

          <div className={shopCss.overview}>
            <div className={shopCss.column}>
              <section className={shopCss.card}>
                <CardHead
                  title="Next jobs"
                  sub={stats.activeJobs ? `${stats.activeJobs} job${stats.activeJobs === 1 ? "" : "s"} waiting` : "Nothing assigned right now"}
                  action={
                    stats.activeJobs > nextJobs.length ? (
                      <Button variant="ghost" onClick={() => setActiveTab("active")}>
                        See all
                      </Button>
                    ) : null
                  }
                />
                {nextJobs.length ? (
                  <ul className={css.jobList}>
                    {nextJobs.map((job) => {
                      const isDelivery = job.legs.includes("delivery") && !job.legs.includes("pickup");
                      return (
                        <li key={job.bookingId} className={css.jobRow}>
                          <div className={css.jobMain}>
                            <div className={css.jobTop}>
                              <OrderLink bookingId={job.bookingId} orderTrackId={job.orderTrackId} />
                              <LegChips legs={job.legs} />
                            </div>
                            <p className={css.cellMeta}>
                              {[job.customerName, job.postcode].filter(Boolean).join(" · ") || "—"}
                            </p>
                          </div>
                          <div className={css.jobSide}>
                            <StatusPill statusId={job.statusId} status={job.status} />
                            <span className={css.cellMeta}>
                              {isDelivery
                                ? formatBookingWindow(job.deliveryDate, job.deliveryTimeFrom, job.deliveryTimeTo)
                                : formatBookingWindow(job.collectionDate, job.collectionTimeFrom, job.collectionTimeTo)}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className={shopCss.cardBody}>
                    <p className={shopCss.muted}>No pickups or deliveries are assigned to this employee.</p>
                  </div>
                )}
              </section>

              <section className={shopCss.card}>
                <CardHead title="Recent activity" sub="Jobs, attempts, assignments, status updates and tickets" />
                <div className={shopCss.cardBody}>
                  {feed.length ? (
                    <ul className={shopCss.feed}>
                      {feed.map((item) => (
                        <li key={item.key} className={shopCss.feedItem}>
                          <span className={`${shopCss.feedDot} ${shopCss[item.dot] || ""}`.trim()} aria-hidden="true" />
                          <div>
                            <p className={shopCss.feedTitle}>
                              {item.bookingId ? (
                                <>
                                  <OrderLink bookingId={item.bookingId} orderTrackId={item.orderTrackId} />{" "}
                                </>
                              ) : null}
                              {item.text}
                            </p>
                            <p className={shopCss.feedWhen}>{formatDate(item.at, DATE_TIME_FORMAT)}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={shopCss.muted}>No activity yet.</p>
                  )}
                </div>
              </section>
            </div>

            <div className={shopCss.column}>
              <section className={shopCss.card}>
                <CardHead title="Profile" />
                <div className={shopCss.cardBody}>
                  <dl className={shopCss.facts}>
                    <Fact label="First name">{employee.firstName}</Fact>
                    <Fact label="Last name">{employee.lastName}</Fact>
                    <Fact label="Phone">{phone}</Fact>
                    <Fact label="Email">{employee.email}</Fact>
                    <Fact label="Role">{employee.roleName}</Fact>
                    {employee.driverType ? <Fact label="Driver type">{employee.driverType}</Fact> : null}
                    <Fact label="Joined">{formatDate(employee.createdAt)}</Fact>
                    <Fact label="Last active">
                      {employee.lastActiveAt ? formatDate(employee.lastActiveAt, DATE_TIME_FORMAT) : null}
                    </Fact>
                  </dl>
                </div>
              </section>

              <section className={shopCss.card}>
                <CardHead
                  title="Shop"
                  action={
                    shop?.id ? (
                      <Button variant="ghost" onClick={() => navigate(`/shop-management/details/${shop.id}`)}>
                        Open
                      </Button>
                    ) : null
                  }
                />
                <div className={shopCss.cardBody}>
                  {shop ? (
                    <dl className={shopCss.facts}>
                      <Fact label="Shop name">{shop.name}</Fact>
                      <Fact label="Owner">{shop.ownerName}</Fact>
                      <Fact label="Owner phone">
                        {formatPhoneWithCountryCode(shop.ownerCountryCode, shop.ownerPhone) || null}
                      </Fact>
                      <Fact label="Owner email">{shop.ownerEmail}</Fact>
                      <Fact label="Address" wide>{shop.address}</Fact>
                    </dl>
                  ) : (
                    <p className={shopCss.muted}>This employee is not linked to a shop.</p>
                  )}
                </div>
              </section>

              {vehicle ? (
                <section className={shopCss.card}>
                  <CardHead title="Vehicle" />
                  <div className={shopCss.cardBody}>
                    <dl className={shopCss.facts}>
                      <Fact label="Type">{vehicle.type}</Fact>
                      <Fact label="Vehicle">{[vehicle.name, vehicle.model].filter(Boolean).join(" ")}</Fact>
                      <Fact label="Year">{vehicle.year}</Fact>
                      <Fact label="Colour">{vehicle.colour}</Fact>
                      <Fact label="Licence expires">{vehicle.licenceExpiry ? formatDate(vehicle.licenceExpiry) : null}</Fact>
                    </dl>
                  </div>
                </section>
              ) : null}

              {capabilities ? (
                <section className={shopCss.card}>
                  <CardHead title="What they can do in the app" sub="Role access plus any changes the shop owner made" />
                  <div className={shopCss.cardBody}>
                    {CAPABILITY_GROUPS.map((group) => (
                      <div key={group.label} className={css.capGroup}>
                        <p className={shopCss.groupLabel}>{group.label}</p>
                        <ul className={css.capList}>
                          {group.items.map((item) => {
                            const on = Boolean(capabilities[item.key]);
                            return (
                              <li key={item.key} className={`${css.cap} ${on ? css.capOn : css.capOff}`}>
                                <span className={css.capMark} aria-hidden="true">{on ? "✓" : "–"}</span>
                                {item.label}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        </>
      )}

      {activeTab === "active" && (
        <DirectoryTableWrap>
          <Table
            columns={orderColumns(true)}
            rows={overview.activeJobs}
            rowKey={(row) => row.bookingId}
            empty="No pickups or deliveries are assigned to this employee right now."
          />
        </DirectoryTableWrap>
      )}

      {activeTab === "shop" && isManager && (
        <DirectoryTableWrap footer={listFooter(overview.shopPendingOrders)}>
          <Table
            columns={orderColumns(false)}
            rows={overview.shopPendingOrders}
            rowKey={(row) => row.bookingId}
            empty="No open orders at this shop."
          />
        </DirectoryTableWrap>
      )}

      {activeTab === "completed" && (
        <DirectoryTableWrap footer={listFooter(overview.completedLegs)}>
          <Table
            columns={orderColumns(true, "completed")}
            rows={overview.completedLegs}
            rowKey={(row) => row.bookingId}
            empty="No finished pickups or deliveries yet."
          />
        </DirectoryTableWrap>
      )}

      {activeTab === "attempts" && (
        <DirectoryTableWrap footer={listFooter(overview.attempts)}>
          <Table columns={attemptColumns} rows={overview.attempts} rowKey={(row) => row.id} empty="No pickup or delivery attempts yet." />
        </DirectoryTableWrap>
      )}

      {activeTab === "assignments" && (
        <DirectoryTableWrap footer={listFooter(overview.assignments)}>
          <Table
            columns={assignmentColumns}
            rows={overview.assignments}
            rowKey={(row) => row.id}
            empty="No jobs were assigned, moved or taken off yet."
          />
        </DirectoryTableWrap>
      )}

      {activeTab === "activity" && (
        <DirectoryTableWrap footer={listFooter(overview.statusUpdates)}>
          <Table
            columns={statusColumns}
            rows={overview.statusUpdates}
            rowKey={(row) => row.id}
            empty="This employee has not changed any order status yet."
          />
        </DirectoryTableWrap>
      )}

      {activeTab === "tickets" && (
        <DirectoryTableWrap footer={listFooter(overview.tickets)}>
          <Table columns={ticketColumns} rows={overview.tickets} rowKey={(row) => row.id} empty="No tickets raised by this employee." />
        </DirectoryTableWrap>
      )}

      <AddEmployeeModal
        open={editOpen && Boolean(fullEmployee)}
        onClose={() => setEditOpen(false)}
        onSuccess={() => {
          setEditOpen(false);
          refetchEmployees();
          refetch();
        }}
        employee={fullEmployee}
        forShopEmployees
        shopOptions={shopOptions}
      />

      <DeleteEmployeeModal
        open={deleteOpen}
        employeeId={employee.id}
        onClose={() => setDeleteOpen(false)}
        onSuccess={() => {
          setDeleteOpen(false);
          navigate("/shop-management/employees");
        }}
        forShopEmployees
      />
    </div>
  );
}
