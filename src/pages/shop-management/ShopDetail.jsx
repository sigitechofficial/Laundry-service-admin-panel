import { useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Button,
  Field,
  Input,
  Modal,
  PageHeader,
  PhoneInput,
  Select,
  Table,
  Textarea,
} from "../../design-system";
import {
  MdOutlineLocationOn,
  MdOutlinePhone,
  MdMailOutline,
} from "../../shared/icons/index";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import RegistrationTab from "./registration/RegistrationTab";
import {
  useGetShopDetailsQuery,
  useGetAllEmployeesWithShopInfoQuery,
  useEditShopMutation,
  useGetShopReviewsQuery,
  useGetShopRevenueQuery,
} from "../../store/services/api";
import { Delay } from "../../components/shared/Loaders";
import LinphoneCallButton from "../../components/shared/LinphoneCallButton";
import useToaster from "../../components/ui/Toaster";
import DeleteShopModal from "./DeleteShopModal";
import dayjs from "dayjs";
import { DATE_TIME_FORMAT, formatDate, formatMoney, resolveCurrencySymbol } from "../../utilities/formatters";
import {
  formatPhoneWithCountryCode,
  normalizeTel,
  normalizeWhatsAppDigits,
  openTel,
  openWhatsApp,
} from "../../utilities/contactLinks";
import {
  DirectoryDotPill,
  DirectoryIdentity,
  DirectoryMetrics,
  DirectoryStatusPill,
  DirectoryTableWrap,
} from "../directory-table/directoryTable";
import { joinMeta } from "../directory-table/directoryTableUtils";
import { BlockUserButton, AnonymizeDeleteModal } from "../user-management/UserBlockActions";
import { isAccountBlocked } from "../../utilities/accountBlocked";
import ShopRoutingPolicyCard from "./ShopRoutingPolicyCard";
import ShopLiveOpsTab from "./ShopLiveOpsTab";
import ShopPrinterSettingsCard from "./ShopPrinterSettingsCard";
import ShopOnHoldReminderCard from "./ShopOnHoldReminderCard";
import ShopRevenueTab from "./ShopRevenueTab";
import { ShopAdminEarningsTab } from "./AdminEarnings";
import ShopReportTab from "./ShopReportTab";
import ShopCustomersTab from "./ShopCustomersTab";
import css from "./ShopDetail.module.css";
import { buildShopOrderFinanceColumns } from "./shopOrderFinanceColumns";
import { shopSettlementPath } from "../reports/reportUi";
import { buildShopReportModel, shopReportHtml } from "./shopReportDocument";
import { printHtmlDocument } from "../order-management/invoice/invoiceView";
import { useAccess } from "../../utilities/useAccess";
import { isEmployeePermissionSession } from "../../utilities/authStorage";

const CARD = {
  padding: 16,
  border: "1px solid #e6e9f0",
  borderRadius: 16,
  background: "#fff",
  boxShadow: "0 1px 2px rgba(16, 21, 31, 0.04)",
};

const FORM_GRID = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
  gap: 16,
};

const DAY_ORDER = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

const PAYOUT_OPTIONS = [
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Biweekly" },
  { value: "monthly", label: "Monthly" },
];

const COLLECTION_OPTIONS = [
  { value: "Driver Pickup", label: "Driver Pickup" },
  { value: "Customer Drop-off", label: "Customer Drop-off" },
  { value: "Both", label: "Both" },
];

const DELIVERY_OPTIONS = [
  { value: "Driver Delivery", label: "Driver Delivery" },
  { value: "Customer Collect", label: "Customer Collect" },
  { value: "Both", label: "Both" },
];

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "liveOps", label: "Live ops" },
  { value: "orders", label: "Orders" },
  { value: "customers", label: "Customers" },
  { value: "declined", label: "Rejected" },
  { value: "revenue", label: "Revenue" },
  { value: "adminEarnings", label: "Admin earnings" },
  { value: "report", label: "Report" },
  { value: "reviews", label: "Reviews" },
  { value: "staff", label: "Staff" },
  { value: "documents", label: "Documents" },
  { value: "registration", label: "Registration" },
  { value: "settings", label: "Settings" },
  { value: "services", label: "Services" },
];

// Canonical "pending" bucket — mirrors backend constants/bookingStatusIds.js
// (PENDING_EXCLUDED: Completed, On-Hold customer, Cancelled, On-Hold agent).
// Keep in sync with the shop-list pending count and admin order sidebar.
// Same list as the backend (constants/bookingStatusIds PENDING_EXCLUDED).
const PENDING_EXCLUDED_STATUS_IDS = [17, 18, 19, 21, 24];
const isPendingOrder = (order) =>
  !PENDING_EXCLUDED_STATUS_IDS.includes(Number(order?.bookingStatus?.id));

const toHourMinute = (value, fallback) => {
  if (!value || typeof value !== "string") return fallback;
  const [hh = "00", mm = "00"] = value.split(":");
  return `${hh.padStart(2, "0")}:${mm.padStart(2, "0")}`;
};

const buildOpeningHours = (workingHours = []) => {
  const byDay = new Map(
    (Array.isArray(workingHours) ? workingHours : []).map((item) => [
      String(item?.dayOfWeek || "").toLowerCase(),
      item,
    ])
  );

  return DAY_ORDER.map((day, index) => {
    const hit = byDay.get(day.toLowerCase());
    const enabled = Boolean(hit) && hit.status !== false;
    return {
      day,
      enabled,
      start: toHourMinute(hit?.openTime, index === 5 ? "09:00" : "08:00"),
      end: toHourMinute(hit?.closeTime, index === 5 ? "15:00" : "18:00"),
    };
  });
};

function Label({ children }) {
  return (
    <div
      style={{
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: "0.05em",
        textTransform: "uppercase",
        color: "var(--muted)",
        marginBottom: 6,
      }}
    >
      {children}
    </div>
  );
}


const metricIcon = (path) =>
  function MetricIcon() {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {path}
      </svg>
    );
  };
const IconStar = metricIcon(<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5Z" />);
const IconBag = metricIcon(<><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></>);
const IconHourglass = metricIcon(<><path d="M7 3h10M7 21h10" /><path d="M8 3c0 4 8 5 8 9s-8 5-8 9M16 3c0 4-8 5-8 9s8 5 8 9" /></>);
const IconPound = metricIcon(<path d="M17 19H7c2-1.5 2.5-3.5 2.2-6.5L9 8.5A3.5 3.5 0 0 1 15.6 7M7 12.5h7" />);
const IconCheck = metricIcon(<><circle cx="12" cy="12" r="9" /><path d="m8.5 12.2 2.4 2.4 4.6-5" /></>);

const statusDotClass = (statusId) => {
  const n = Number(statusId);
  if ([16, 17, 23].includes(n)) return css.dotSuccess;
  if ([19, 21, 15].includes(n)) return css.dotDanger;
  if ([18, 24, 22].includes(n)) return css.dotWarning;
  return css.dotInfo;
};

function Fact({ label, children, wide = false }) {
  const empty = children == null || children === "" || children === "—";
  return (
    <div className={`${css.fact} ${wide ? css.factWide : ""}`.trim()}>
      <dt className={css.factLabel}>{label}</dt>
      <dd className={`${css.factValue} ${empty ? css.factEmpty : ""}`.trim()}>{empty ? "Not set" : children}</dd>
    </div>
  );
}

/** Orders by where they are now. "Pending" uses the backend rule, so it matches the Pending card. */
const ORDER_STATUS_GROUPS = [
  { key: "completed", label: "Completed", ids: [17], className: "segSuccess" },
  { key: "open", label: "Pending", ids: null, className: "segInfo" },
  { key: "onHold", label: "On hold", ids: [18, 24], className: "segWarning" },
  { key: "cancelled", label: "Cancelled", ids: [19], className: "segMuted" },
  { key: "refunded", label: "Refunded", ids: [21], className: "segDanger" },
];

function groupOrdersByStatus(orders = []) {
  const counts = Object.fromEntries(ORDER_STATUS_GROUPS.map((g) => [g.key, 0]));
  for (const order of orders) {
    const id = Number(order?.bookingStatusId ?? order?.bookingStatus?.id);
    const group = ORDER_STATUS_GROUPS.find((g) => g.ids && g.ids.includes(id));
    counts[group ? group.key : "open"] += 1;
  }
  return counts;
}

const DAY_SHORT = {
  Monday: "Mon",
  Tuesday: "Tue",
  Wednesday: "Wed",
  Thursday: "Thu",
  Friday: "Fri",
  Saturday: "Sat",
  Sunday: "Sun",
};

/** Next to each other with the same hours → one row ("Mon – Sat"). */
function groupOpeningHours(rows = []) {
  const groups = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    const same =
      last &&
      last.enabled === Boolean(row.enabled) &&
      (!row.enabled || (last.start === row.start && last.end === row.end));
    if (same) {
      last.days.push(row.day);
    } else {
      groups.push({ days: [row.day], enabled: Boolean(row.enabled), start: row.start, end: row.end });
    }
  }
  return groups.map((g) => ({
    ...g,
    label:
      g.days.length === 1
        ? g.days[0]
        : `${DAY_SHORT[g.days[0]] || g.days[0]} – ${DAY_SHORT[g.days[g.days.length - 1]] || g.days[g.days.length - 1]}`,
  }));
}

/** Day name and HH:mm in the shop's own time zone (admins may be in another country). */
function shopClock(timeZone) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      weekday: "long",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const get = (type) => parts.find((p) => p.type === type)?.value || "";
    return { day: get("weekday"), time: `${get("hour")}:${get("minute")}` };
  } catch {
    return { day: dayjs().format("dddd"), time: dayjs().format("HH:mm") };
  }
}

function openStatus(rows, clock) {
  const today = rows.find((r) => r.day === clock.day);
  if (!today || !today.enabled) return { open: false, text: "Closed today" };
  if (clock.time < today.start) return { open: false, text: `Opens at ${today.start}` };
  if (clock.time >= today.end) return { open: false, text: `Closed · opened ${today.start} – ${today.end}` };
  return { open: true, text: `Open now · closes ${today.end}` };
}

function CardHead({ title, sub, action }) {
  return (
    <div className={css.cardHead}>
      <div>
        <h2 className={css.cardTitle}>{title}</h2>
        {sub ? <p className={css.cardSub}>{sub}</p> : null}
      </div>
      {action || null}
    </div>
  );
}

export default function ShopDetails() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get("tab");
    return TABS.some((x) => x.value === t) ? t : "overview";
  });
  const [orderFilter, setOrderFilter] = useState("all");

  const [controls, setControls] = useState({
    visible: true,
    acceptsOrders: true,
    featured: false,
    sameDay: false,
    emailNotifications: false,
    smsAlerts: false,
  });
  const [settingsForm, setSettingsForm] = useState({
    shopName: "",
    status: "active",
    email: "",
    phone: "",
    whatsapp: "",
    website: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    country: "",
    postcode: "",
    description: "",
  });
  const [deliverySettings, setDeliverySettings] = useState({
    collectionMethod: "Driver Pickup",
    deliveryMethod: "Driver Delivery",
    leadTimeHours: 24,
    maxActiveOrders: 50,
  });
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [anonymizeModal, setAnonymizeModal] = useState(false);
  const [adminNotes, setAdminNotes] = useState("");
  const [openingHours, setOpeningHours] = useState(buildOpeningHours());
  const [financeSettings, setFinanceSettings] = useState({
    commissionRate: "",
    payoutSchedule: "weekly",
    minOrderValue: "",
    cancellationFee: "",
  });
  const [isSavePanelFixed, setIsSavePanelFixed] = useState(false);
  const [savePanelMetrics, setSavePanelMetrics] = useState({
    width: 320,
    height: 0,
    left: 0,
  });
  const savePanelSlotRef = useRef(null);
  const savePanelRef = useRef(null);

  const { success, error } = useToaster();
  const { data: shopResponse, isLoading, isError, refetch } = useGetShopDetailsQuery(id, {
    skip: !id,
  });
  const { data: revenueSnapshot } = useGetShopRevenueQuery(
    { shopId: id, period: "all", page: 1, limit: 1 },
    { skip: !id }
  );
  const { data: employeesResponse } = useGetAllEmployeesWithShopInfoQuery();
  const [editShop, { isLoading: isSavingSettings }] = useEditShopMutation();
  const shopAccess = useAccess("shopManagement");
  const customerAccess = useAccess("customerManagement");
  // /updateLaundryShop and block/unblock are not open to staff accounts on the server.
  const isStaff = isEmployeePermissionSession();

  const shopPayload = shopResponse?.data;
  const shop =
    shopPayload &&
    typeof shopPayload === "object" &&
    !Array.isArray(shopPayload) &&
    (shopPayload.id != null || shopPayload.shopName)
      ? shopPayload
      : null;
  // `shop` is the bussinessInformation row; `shop.businessInfo` is the OWNER
  // users row (alias). So biz.id = owner user id (block/unblock/anonymize),
  // and shop.id = business id (reviews, settlement, reports).
  const biz = shop?.businessInfo;
  const businessInfoId = shop?.businessInfoId || shop?.id;
  const { data: shopReviewsResponse } = useGetShopReviewsQuery(
    { businessInfoId, limit: 20, page: 1 },
    { skip: !businessInfoId }
  );
  const shopReviewRows = useMemo(() => {
    const reviews = shopReviewsResponse?.data?.reviews;
    return Array.isArray(reviews) ? reviews : [];
  }, [shopReviewsResponse?.data?.reviews]);
  const shopRatingSummary = useMemo(() => {
    if (!shopReviewRows.length) {
      return { avg: 0, count: 0, histogram: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
    }
    const hist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    let n = 0;
    for (const r of shopReviewRows) {
      if (r.visibility && r.visibility !== "published") continue;
      const rating = Number(r.rating);
      if (rating >= 1 && rating <= 5) {
        hist[rating] += 1;
        sum += rating;
        n += 1;
      }
    }
    return {
      avg: n ? Math.round((sum / n) * 10) / 10 : 0,
      count: n,
      histogram: hist,
    };
  }, [shopReviewRows]);
  const addr = shop?.addressDb;
  const orders = useMemo(
    () => shop?.orders ?? shop?.bookingDetails ?? [],
    [shop?.bookingDetails, shop?.orders]
  );
  const shopCurrencySymbol = useMemo(
    () =>
      resolveCurrencySymbol(addr?.zone ?? shop?.zone ?? shop),
    [addr?.zone, shop]
  );
  const allEmployees = useMemo(
    () => employeesResponse?.data?.employees ?? [],
    [employeesResponse?.data?.employees]
  );

  const shopName = shop?.shopName || shop?.name || "Shop";
  const shopInitials = useMemo(() => {
    const parts = String(shopName || "")
      .split(" ")
      .filter(Boolean);
    return (parts[0]?.[0] || "S") + (parts[1]?.[0] || "H");
  }, [shopName]);

  const fullAddress = [
    addr?.streetAddress,
    addr?.district,
    addr?.province,
    addr?.city?.name,
    addr?.country?.name,
  ]
    .filter(Boolean)
    .join(", ");

  const totalRevenue = orders.reduce((sum, o) => {
    const statusId = Number(o?.bookingStatusId ?? o?.bookingStatus?.id);
    if (statusId === 19 || statusId === 21) return sum;
    const title = String(o?.bookingStatus?.title || "").toLowerCase();
    if (title.includes("cancel") || title.includes("refund")) return sum;
    const collected =
      statusId === 16 ||
      statusId === 17 ||
      title.includes("complete") ||
      title.includes("out for delivery");
    if (!collected) return sum;
    const gross = Number(o?.billingDetail?.total ?? o?.orderAmount ?? 0);
    const refunded = Number(o?.refunds?.totalRefunded ?? 0);
    return sum + Math.max(0, gross - refunded);
  }, 0);
  const completedOrders = orders.filter(
    (o) => Number(o?.bookingStatusId ?? o?.bookingStatus?.id) === 17
  ).length;
  const completionRate = orders.length
    ? Math.round((completedOrders / orders.length) * 100)
    : 0;

  const recentOrders = [...orders]
    .sort((a, b) => dayjs(b?.createdAt).valueOf() - dayjs(a?.createdAt).valueOf())
    .slice(0, 4);
  const allOrders = [...orders].sort(
    (a, b) => dayjs(b?.createdAt).valueOf() - dayjs(a?.createdAt).valueOf()
  );
  const pendingOrdersList = useMemo(
    () => allOrders.filter(isPendingOrder),
    [allOrders]
  );
  // Backend aggregate is the source of truth; fall back to the fetched list.
  const pendingOrdersCount =
    addr?.PendingBookingCount != null
      ? Number(addr.PendingBookingCount) || 0
      : pendingOrdersList.length;
  const visibleOrders =
    orderFilter === "pending" ? pendingOrdersList : allOrders;

  const shopServices = useMemo(() => {
    const rows = Array.isArray(biz?.agentServices) ? biz.agentServices : [];
    return rows
      .map((row, index) => {
        const svc = row?.service ?? {};
        return {
          sl: index + 1,
          junctionId: row?.id,
          serviceId: row?.serviceId ?? svc?.id,
          name: svc?.name || "—",
          description: svc?.description || "",
          turnaround:
            svc?.timeRequired != null && String(svc.timeRequired).trim() !== ""
              ? String(svc.timeRequired)
              : row?.serviceTimeRequired || "—",
          active: row?.status !== false && svc?.status !== false,
        };
      })
      .filter((row) => row.serviceId || row.name !== "—");
  }, [biz?.agentServices]);

  const shopStaff = useMemo(() => {
    const currentShopId = String(shop?.id ?? id ?? "");
    const detailStaffSource = Array.isArray(shop?.employees)
      ? shop.employees
      : Array.isArray(shop?.shopEmployees)
        ? shop.shopEmployees
        : [];

    const detailStaff = detailStaffSource.map((emp) => ({
      id: emp?.id,
      name: [emp?.firstName, emp?.lastName].filter(Boolean).join(" ") || emp?.name || "—",
      email: emp?.email || "—",
      phone: emp?.phoneNum || emp?.phone || "—",
      role: emp?.role?.name || emp?.role || "—",
      status: typeof emp?.status === "boolean" ? emp.status : true,
    }));

    if (detailStaff.length) return detailStaff;

    return allEmployees
      .filter((emp) => {
        const employeeShopId =
          emp?.shopInfo?.id ?? emp?.shopId ?? emp?.laundryShopId ?? emp?.shop?.id ?? null;
        return String(employeeShopId ?? "") === currentShopId;
      })
      .map((emp) => ({
        id: emp?.id,
        name: [emp?.firstName, emp?.lastName].filter(Boolean).join(" ") || "—",
        email: emp?.email || "—",
        phone: emp?.phoneNum ? `${emp?.countryCode || ""} ${emp.phoneNum}`.trim() : "—",
        role: emp?.role?.name || emp?.role || "—",
        status: Boolean(emp?.status),
      }));
  }, [allEmployees, id, shop?.employees, shop?.id, shop?.shopEmployees]);

  const monthlyData = useMemo(() => {
    const months = [];
    for (let i = 6; i >= 0; i -= 1) {
      const start = dayjs().subtract(i, "month").startOf("month");
      const end = start.endOf("month");
      const count = orders.filter((o) => {
        const d = dayjs(o?.createdAt);
        return (
          d.isValid() &&
          d.isAfter(start.subtract(1, "millisecond")) &&
          d.isBefore(end.add(1, "millisecond"))
        );
      }).length;
      months.push({
        label: start.format("MMM"),
        count,
      });
    }
    return months;
  }, [orders]);

  const maxMonth = Math.max(...monthlyData.map((m) => m.count), 1);

  useEffect(() => {
    if (!shop) return;
    setIsBlocked(isAccountBlocked(biz));
    setSettingsForm({
      shopName: shop?.shopName || shop?.name || "",
      status: shop?.status === false ? "inactive" : "active",
      email: biz?.email || shop?.email || "",
      phone: biz?.phoneNum || shop?.phone || shop?.phoneNum || "",
      whatsapp: biz?.phoneNum || shop?.phone || shop?.phoneNum || "",
      website: shop?.website || biz?.website || "",
      addressLine1: addr?.streetAddress || "",
      addressLine2: addr?.district || "",
      city: addr?.city?.name || "",
      country: addr?.country?.name || "",
      postcode: addr?.postalCode || addr?.postalcode || "",
      description: shop?.description || "",
    });
    setDeliverySettings((prev) => ({
      ...prev,
      collectionMethod: shop?.collectionMethod || prev.collectionMethod,
      deliveryMethod: shop?.deliveryMethod || prev.deliveryMethod,
      leadTimeHours: Number(shop?.leadTimeHours ?? prev.leadTimeHours),
      maxActiveOrders: Number(shop?.maxActiveOrders ?? prev.maxActiveOrders),
    }));
    setOpeningHours(buildOpeningHours(biz?.bussinessWorkingHours));
    setAdminNotes(shop?.adminNotes || "");
    setControls({
      visible: shop?.visible ?? true,
      acceptsOrders: shop?.acceptsOrders ?? true,
      featured: Boolean(shop?.featured),
      sameDay: Boolean(shop?.sameDay),
      emailNotifications: Boolean(shop?.emailNotifications),
      smsAlerts: Boolean(shop?.smsAlerts),
    });
    setFinanceSettings({
      commissionRate:
        shop?.commissionRate != null && shop?.commissionRate !== ""
          ? String(shop.commissionRate)
          : "",
      payoutSchedule: shop?.payoutSchedule || "weekly",
      minOrderValue:
        shop?.minOrderValue != null && shop?.minOrderValue !== ""
          ? String(shop.minOrderValue)
          : "",
      cancellationFee:
        shop?.cancellationFee != null && shop?.cancellationFee !== ""
          ? String(shop.cancellationFee)
          : "",
    });
  }, [
    addr?.city?.name,
    addr?.country?.name,
    addr?.district,
    addr?.postalCode,
    addr?.postalcode,
    addr?.streetAddress,
    biz?.bussinessWorkingHours,
    biz?.email,
    biz?.phoneNum,
    biz?.website,
    shop,
  ]);

  const handleSettingsChange = (key) => (event) => {
    setSettingsForm((prev) => ({ ...prev, [key]: event?.target?.value ?? event }));
  };
  const handleDeliverySettingsChange = (key) => (event) => {
    setDeliverySettings((prev) => ({ ...prev, [key]: event?.target?.value ?? event }));
  };
  const handleOpeningHourChange = (index, key, value) => {
    setOpeningHours((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [key]: value } : row))
    );
  };
  const handleFinanceSettingsChange = (key) => (event) => {
    setFinanceSettings((prev) => ({ ...prev, [key]: event?.target?.value ?? event }));
  };

  const handleSaveSettings = async () => {
    if (!shop?.id) return;
    try {
      const res = await editShop({
        id: shop.id,
        body: {
          shopName: settingsForm.shopName,
          email: settingsForm.email,
          phone: settingsForm.phone,
          address: [
            settingsForm.addressLine1,
            settingsForm.addressLine2,
            settingsForm.city,
            settingsForm.country,
            settingsForm.postcode,
          ]
            .filter(Boolean)
            .join(", "),
          website: settingsForm.website,
          description: settingsForm.description,
          adminNotes,
          collectionMethod: deliverySettings.collectionMethod,
          deliveryMethod: deliverySettings.deliveryMethod,
          leadTimeHours: Number(deliverySettings.leadTimeHours) || 0,
          maxActiveOrders: Number(deliverySettings.maxActiveOrders) || 0,
        },
      }).unwrap();
      if (res?.status === "1" || res?.status === 1) {
        success(res?.message ?? "Shop updated successfully");
        refetch();
      } else {
        error(res?.message ?? "Failed to update shop");
      }
    } catch (err) {
      error(
        err?.data?.message ??
          err?.data?.error ??
          err?.message ??
          "Failed to update shop"
      );
    }
  };

  const handleDiscardSettings = () => {
    if (!shop) return;
    setSettingsForm({
      shopName: shop?.shopName || shop?.name || "",
      status: shop?.status === false ? "inactive" : "active",
      email: biz?.email || shop?.email || "",
      phone: biz?.phoneNum || shop?.phone || shop?.phoneNum || "",
      whatsapp: biz?.phoneNum || shop?.phone || shop?.phoneNum || "",
      website: shop?.website || biz?.website || "",
      addressLine1: addr?.streetAddress || "",
      addressLine2: addr?.district || "",
      city: addr?.city?.name || "",
      country: addr?.country?.name || "",
      postcode: addr?.postalCode || addr?.postalcode || "",
      description: shop?.description || "",
    });
    setDeliverySettings({
      collectionMethod: shop?.collectionMethod || "Driver Pickup",
      deliveryMethod: shop?.deliveryMethod || "Driver Delivery",
      leadTimeHours: Number(shop?.leadTimeHours ?? 24),
      maxActiveOrders: Number(shop?.maxActiveOrders ?? 50),
    });
    setControls({
      visible: shop?.visible ?? true,
      acceptsOrders: shop?.acceptsOrders ?? true,
      featured: Boolean(shop?.featured),
      sameDay: Boolean(shop?.sameDay),
      emailNotifications: Boolean(shop?.emailNotifications),
      smsAlerts: Boolean(shop?.smsAlerts),
    });
    setOpeningHours(buildOpeningHours(biz?.bussinessWorkingHours));
    setFinanceSettings({
      commissionRate:
        shop?.commissionRate != null && shop?.commissionRate !== ""
          ? String(shop.commissionRate)
          : "",
      payoutSchedule: shop?.payoutSchedule || "weekly",
      minOrderValue:
        shop?.minOrderValue != null && shop?.minOrderValue !== ""
          ? String(shop.minOrderValue)
          : "",
      cancellationFee:
        shop?.cancellationFee != null && shop?.cancellationFee !== ""
          ? String(shop.cancellationFee)
          : "",
    });
    setAdminNotes(shop?.adminNotes || "");
  };

  useEffect(() => {
    if (activeTab !== "settings") {
      setIsSavePanelFixed(false);
      return;
    }

    const STICKY_BOTTOM_OFFSET = 24;
    const TOGGLE_HYSTERESIS = 14;
    let rafId = null;
    let ticking = false;

    const updateSavePanelPosition = () => {
      if (!savePanelSlotRef.current) return;

      const slotRect = savePanelSlotRef.current.getBoundingClientRect();
      const panelHeight = Math.round(savePanelRef.current?.offsetHeight || 0);
      const panelWidth = Math.round(savePanelSlotRef.current?.offsetWidth || 320);
      const panelLeft = Math.round(slotRect.left);
      const viewportBottomTarget = window.innerHeight - panelHeight - STICKY_BOTTOM_OFFSET;

      setSavePanelMetrics((prev) => {
        if (
          prev.width === panelWidth &&
          prev.height === panelHeight &&
          prev.left === panelLeft
        ) {
          return prev;
        }
        return { width: panelWidth, height: panelHeight, left: panelLeft };
      });

      setIsSavePanelFixed((prev) => {
        const shouldFix = prev
          ? slotRect.top > viewportBottomTarget - TOGGLE_HYSTERESIS
          : slotRect.top > viewportBottomTarget + TOGGLE_HYSTERESIS;
        return prev === shouldFix ? prev : shouldFix;
      });
    };

    const scheduleUpdate = () => {
      if (ticking) return;
      ticking = true;
      rafId = window.requestAnimationFrame(() => {
        updateSavePanelPosition();
        ticking = false;
      });
    };

    updateSavePanelPosition();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [activeTab]);

  const orderColumns = useMemo(
    () =>
      buildShopOrderFinanceColumns({
        symbol: shopCurrencySymbol,
        onOpenOrder: (row) => {
          if (row?.id) navigate(`/orders/details/${row.id}`);
        },
      }),
    [navigate, shopCurrencySymbol]
  );

  const shopWebsite = (() => {
    const raw = String(biz?.website || shop?.website || "").trim();
    if (!raw) return null;
    return {
      href: /^https?:\/\//i.test(raw) ? raw : `https://${raw}`,
      text: raw.replace(/^https?:\/\//i, "").replace(/\/$/, ""),
    };
  })();
  const ownerName =
    [biz?.firstName, biz?.lastName].filter(Boolean).join(" ") || "—";
  // Owner phone with its dial code ("+44 7…") so display, tel: and wa.me all
  // carry the international prefix (stored separately as users.countryCode).
  const shopPhoneRaw = formatPhoneWithCountryCode(
    biz?.countryCode || shop?.countryCode,
    biz?.phoneNum || shop?.phone || shop?.phoneNum || settingsForm.phone || ""
  );
  const shopTel = normalizeTel(shopPhoneRaw);
  const shopWhatsApp = normalizeWhatsAppDigits(shopPhoneRaw);
  const canCallShop = Boolean(shopTel || shopWhatsApp);
  const rawShopStatus = addr?.status ?? shop?.status;
  const hasShopStatus = rawShopStatus != null;
  const shopStatusActive = Boolean(rawShopStatus);
  const shopDocuments = Array.isArray(shop?.documents) ? shop.documents : [];
  const shopTimeZone =
    orders.find((o) => o?.operationalTimeZone)?.operationalTimeZone || "Europe/London";
  const clock = shopClock(shopTimeZone);
  const todayName = clock.day;
  const hourGroups = groupOpeningHours(openingHours);
  const openNow = openStatus(openingHours, clock);
  const statusCounts = groupOrdersByStatus(orders);
  const profileLine = [
    biz?.matchProfileOptions || shop?.matchProfileOptions,
    shop?.createdAt ? `Est. ${formatDate(shop.createdAt, "MMMM YYYY")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const reportModel = useMemo(
    () =>
      buildShopReportModel({
        shop: {
          name: shopName,
          id: shop?.id,
          owner: ownerName,
          address: fullAddress,
          phone: shopPhoneRaw || "—",
          email: biz?.email || shop?.email || "—",
          zone: addr?.zone?.name || revenueSnapshot?.data?.shop?.zoneName || "—",
          established: shop?.createdAt
            ? formatDate(shop.createdAt, "MMMM YYYY")
            : "—",
        },
        revenue: revenueSnapshot?.data || null,
        ratings: shopRatingSummary,
        currencySymbol: shopCurrencySymbol,
        ordersTotal: orders.length,
        pendingCount: pendingOrdersCount,
        completionRate,
      }),
    [
      shopName,
      shop,
      ownerName,
      fullAddress,
      shopPhoneRaw,
      biz,
      addr,
      revenueSnapshot,
      shopRatingSummary,
      shopCurrencySymbol,
      orders.length,
      pendingOrdersCount,
      completionRate,
    ]
  );

  const reportHtml = useMemo(() => shopReportHtml(reportModel), [reportModel]);

  const handleGenerateReport = () => {
    printHtmlDocument(reportHtml);
  };

  if (isLoading) return <Delay />;

  if (isError || !shop) {
    return (
      <div>
        <PageHeader
          title="Shop details"
          description="Shop profile, orders, revenue, staff, reviews, and settings"
        />
        <div style={{ textAlign: "center", padding: 28 }}>
          <p className="jd-lead" style={{ margin: "0 0 12px" }}>
            {isError ? "Could not load this shop." : "Shop not found."}
          </p>
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            <Button variant="secondary" onClick={() => navigate("/shop-management/shops")}>
              Back to shops
            </Button>
            {isError ? (
              <Button variant="secondary" onClick={() => refetch()}>
                Retry
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={shopName}
        description="Shop profile, orders, revenue, staff, reviews, and settings"
        actions={
          <>
            <Button
              variant="ghost"
              onClick={() => navigate("/shop-management/shops")}
            >
              ← Back to shops
            </Button>
            <Button
              variant="secondary"
              disabled={!canCallShop}
              onClick={() => setContactModalOpen(true)}
              title={canCallShop ? "Call or message this shop" : "No phone number on file"}
            >
              Call shop
            </Button>
            {shopSettlementPath(id) ? (
              <Button
                variant="secondary"
                onClick={() => navigate(shopSettlementPath(id))}
              >
                Cash settlement
              </Button>
            ) : null}
            <Button onClick={() => setActiveTab("settings")}>
              {isStaff && !shopAccess.canUpdate ? "View settings" : "Edit shop"}
            </Button>
            {isStaff ? null : (
              <BlockUserButton
                userId={biz?.id}
                userType="agent"
                isBlocked={isBlocked}
                onSuccess={(blocked) => {
                  setIsBlocked(blocked);
                  refetch();
                }}
              />
            )}
            {customerAccess.canDelete ? (
              <Button variant="danger" onClick={() => setAnonymizeModal(true)}>
                Delete &amp; Anonymize
              </Button>
            ) : null}
          </>
        }
      />

      <AnonymizeDeleteModal
        open={anonymizeModal}
        onClose={() => setAnonymizeModal(false)}
        userId={biz?.id}
        userType="agent"
        onSuccess={() => navigate("/shop-management/shops")}
      />

      <Modal
        open={contactModalOpen}
        title="Call shop"
        description={shopName}
        onClose={() => setContactModalOpen(false)}
        hideFooter
      >
        <div style={{ display: "grid", gap: 12 }}>
          <div
            style={{
              border: "1px solid var(--line)",
              borderRadius: 12,
              background: "var(--canvas)",
              padding: 12,
              color: "var(--ink-2)",
              fontWeight: 600,
            }}
          >
            {shopPhoneRaw || "No phone number"}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <Button
              variant="primary"
              disabled={!shopTel}
              onClick={() => {
                if (!openTel(shopTel)) return;
                setContactModalOpen(false);
              }}
            >
              Direct call
            </Button>
            <Button
              variant="secondary"
              disabled={!shopWhatsApp}
              onClick={() => {
                if (!openWhatsApp(shopWhatsApp)) return;
                setContactModalOpen(false);
              }}
            >
              WhatsApp
            </Button>
            <LinphoneCallButton
              phone={shopTel || shopWhatsApp}
              onAfterClick={() => setContactModalOpen(false)}
            />
            <Button variant="ghost" onClick={() => setContactModalOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      <div
        style={{
          ...CARD,
          display: "flex",
          flexWrap: "wrap",
          gap: 16,
          alignItems: "center",
          marginBottom: 22,
        }}
      >
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: 16,
            background: "var(--n-100, #EEF2FF)",
            color: "var(--brand, #00028B)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 28,
            fontWeight: 800,
          }}
        >
          {shopInitials}
        </div>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {hasShopStatus ? (
              <Badge tone={shopStatusActive ? "success" : "danger"}>
                {shopStatusActive ? "Active" : "Inactive"}
              </Badge>
            ) : null}
            <Badge tone="neutral">{`ID: ${shop?.id ?? "—"}`}</Badge>
          </div>
          {profileLine ? (
            <p className="jd-lead" style={{ margin: "8px 0 0" }}>
              {profileLine}
            </p>
          ) : null}
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 8 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <MdOutlineLocationOn size={14} /> {fullAddress || "Address not available"}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <MdOutlinePhone size={14} /> {shopPhoneRaw || "—"}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <MdMailOutline size={14} /> {biz?.email || "—"}
            </span>
          </div>
        </div>
      </div>

      <nav className={css.tabs} role="tablist" aria-label="Shop sections">
        {TABS.map((tab) => {
          const active = activeTab === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              className={`${css.tab} ${active ? css.tabActive : ""}`.trim()}
              onClick={() => setActiveTab(tab.value)}
            >
              {tab.label}
              {tab.value === "reviews" ? (
                <span className={css.tabCount}>{shopRatingSummary.count}</span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {activeTab === "overview" && (
        <DirectoryMetrics
          items={[
            {
              label: "Rating",
              value: shopRatingSummary.count > 0 ? shopRatingSummary.avg.toFixed(1) : "—",
              tone: "warning",
              icon: IconStar,
              hint: shopRatingSummary.count ? `${shopRatingSummary.count} reviews` : "No reviews yet",
            },
            { label: "Orders", value: orders.length, tone: "brand", icon: IconBag, hint: "All time" },
            { label: "Pending", value: pendingOrdersCount, tone: "warning", icon: IconHourglass, hint: "Not finished yet" },
            {
              label: "Revenue",
              value: formatMoney(
                revenueSnapshot?.data?.period?.grossRevenue ?? totalRevenue,
                shopCurrencySymbol
              ),
              tone: "navy",
              icon: IconPound,
              hint: revenueSnapshot?.data?.period
                ? `${revenueSnapshot.data.period.ordersCompleted || 0} collected · open Revenue for periods`
                : "Open Revenue for 7d / 30d / monthly",
            },
            { label: "Completion", value: `${completionRate}%`, tone: "success", icon: IconCheck, hint: `${completedOrders} of ${orders.length} completed` },
          ]}
        />
      )}

      {activeTab === "overview" && (

        <div className={css.overview}>
          <div className={css.column}>
            <section className={css.card}>
              <CardHead title="Shop information" />
              <div className={css.cardBody}>
                <p className={css.groupLabel}>Contact</p>
                <dl className={css.facts}>
                  <Fact label="Owner">{ownerName}</Fact>
                  <Fact label="Primary email">
                    {biz?.email ? <a className={css.link} href={`mailto:${biz.email}`}>{biz.email}</a> : null}
                  </Fact>
                  <Fact label="Phone">
                    {shopPhoneRaw ? (shopTel ? <a className={css.link} href={`tel:${shopTel}`}>{shopPhoneRaw}</a> : shopPhoneRaw) : null}
                  </Fact>
                  <Fact label="WhatsApp">
                    {shopWhatsApp ? (
                      <a className={css.link} href={`https://wa.me/${shopWhatsApp}`} target="_blank" rel="noreferrer">
                        {shopPhoneRaw}
                      </a>
                    ) : null}
                  </Fact>
                  <Fact label="Address" wide>{fullAddress}</Fact>
                </dl>
                <div className={css.groupDivider} />
                <p className={css.groupLabel}>Business</p>
                <dl className={css.facts}>
                  <Fact label="Website">
                    {shopWebsite ? (
                      <a className={css.link} href={shopWebsite.href} target="_blank" rel="noreferrer">
                        {shopWebsite.text}
                      </a>
                    ) : null}
                  </Fact>
                  <Fact label="Service radius">{shop?.serviceRadius}</Fact>
                  <Fact label="Turnaround time">{shop?.turnAroundTime}</Fact>
                  <Fact label="Min order value">
                    {shop?.minOrderValue != null && shop?.minOrderValue !== ""
                      ? formatMoney(shop.minOrderValue, shopCurrencySymbol)
                      : null}
                  </Fact>
                  <Fact label="Description" wide>{shop?.description}</Fact>
                </dl>
              </div>
            </section>

            <section className={css.card}>
              <CardHead title="Monthly orders" sub="Last 7 months" />
              <div className={css.cardBody}>
                <div className={css.bars} role="img" aria-label={monthlyData.map((m) => `${m.label}: ${m.count}`).join(", ")}>
                  {monthlyData.map((m, idx) => {
                    const current = idx === monthlyData.length - 1;
                    return (
                      <div key={`${m.label}-${idx}`} className={css.bar}>
                        <span className={css.barValue}>{m.count}</span>
                        <div className={css.barTrack}>
                          <div
                            className={`${css.barFill} ${current ? css.barFillCurrent : ""}`.trim()}
                            style={{ height: `${(m.count / maxMonth) * 100}%` }}
                          />
                        </div>
                        <span className={css.barLabel}>{m.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>

          <div className={css.column}>
            <section className={css.card}>
              <CardHead
                title="Opening hours"
                sub={`Shop time (${shopTimeZone.replace("_", " ")})`}
                action={
                  <span className={`${css.openPill} ${openNow.open ? css.openPillOn : ""}`.trim()}>
                    <span className={css.openDot} aria-hidden />
                    {openNow.text}
                  </span>
                }
              />
              <div className={css.cardBody}>
                <div className={css.hours}>
                  {hourGroups.map((row) => {
                    const isToday = row.days.includes(todayName);
                    return (
                      <div
                        key={row.days.join("-")}
                        className={`${css.hourRow} ${isToday ? css.hourToday : ""}`.trim()}
                        title={row.days.join(", ")}
                      >
                        <span className={css.hourDay}>
                          {row.label}
                          {isToday ? <span className={css.todayChip}>Today</span> : null}
                        </span>
                        {row.enabled ? (
                          <span className={css.hourTime}>{`${row.start} – ${row.end}`}</span>
                        ) : (
                          <span className={css.hourClosed}>Closed</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            <section className={css.card}>
              <CardHead title="Recent activity" />
              <div className={css.cardBody}>
                {recentOrders.length ? (
                  <ol className={css.feed}>
                    {recentOrders.map((order) => {
                      const status = order?.bookingStatus?.title || "Updated";
                      const when = formatDate(order?.createdAt, DATE_TIME_FORMAT);
                      return (
                        <li key={order.id || status} className={css.feedItem}>
                          <span className={`${css.feedDot} ${statusDotClass(order?.bookingStatusId)}`} aria-hidden />
                          <div>
                            <p className={css.feedTitle}>
                              <span className={css.feedOrder}>{`#${order.orderTrackId || order.id}`}</span>
                              {` · ${status}`}
                            </p>
                            <p className={css.feedWhen}>{when}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className={css.muted}>No recent order activity for this shop.</p>
                )}
              </div>
            </section>

            <section className={css.card}>
              <CardHead title="Orders by status" sub={`${orders.length} orders in total`} />
              <div className={css.cardBody}>
                {orders.length ? (
                  <>
                    <div className={css.statusBar} role="img" aria-label={ORDER_STATUS_GROUPS.map((g) => `${g.label}: ${statusCounts[g.key]}`).join(", ")}>
                      {ORDER_STATUS_GROUPS.filter((g) => statusCounts[g.key] > 0).map((g) => (
                        <span
                          key={g.key}
                          className={`${css.seg} ${css[g.className]}`}
                          style={{ flexGrow: statusCounts[g.key] }}
                        />
                      ))}
                    </div>
                    <ul className={css.statusList}>
                      {ORDER_STATUS_GROUPS.map((g) => {
                        const n = statusCounts[g.key];
                        const pct = Math.round((n / orders.length) * 100);
                        return (
                          <li key={g.key} className={css.statusRow}>
                            <span className={css.statusName}>
                              <span className={`${css.statusSwatch} ${css[g.className]}`} aria-hidden />
                              {g.label}
                            </span>
                            <span className={css.statusCount}>{n}</span>
                            <span className={css.statusPct}>{`${pct}%`}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                ) : (
                  <p className={css.muted}>No orders yet.</p>
                )}
              </div>
            </section>
          </div>

          <section className={`${css.card} ${css.wide}`}>
            <CardHead
              title="Recent orders"
              sub="The latest orders at this shop"
              action={
                <Button size="sm" variant="ghost" onClick={() => setActiveTab("orders")}>
                  View all orders
                </Button>
              }
            />
            <DirectoryTableWrap>
              <Table
                columns={orderColumns}
                rows={recentOrders}
                rowKey={(row) => row.id}
                empty="No orders found for this shop."
              />
            </DirectoryTableWrap>
          </section>
        </div>
      )}

      {activeTab === "liveOps" && (
        <ShopLiveOpsTab shopUserId={biz?.id} />
      )}

      {activeTab === "orders" && (
        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
              marginBottom: 16,
            }}
          >
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Button
                size="sm"
                variant={orderFilter === "all" ? "primary" : "secondary"}
                onClick={() => setOrderFilter("all")}
              >
                {`All (${allOrders.length})`}
              </Button>
              <Button
                size="sm"
                variant={orderFilter === "pending" ? "primary" : "secondary"}
                onClick={() => setOrderFilter("pending")}
              >
                {`Pending (${pendingOrdersCount})`}
              </Button>
            </div>
            <Badge tone="neutral">{`${visibleOrders.length} shown`}</Badge>
          </div>
          <p className="jd-lead" style={{ margin: "0 0 12px" }}>
            Collection and delivery windows, pickup/delivery timing, and the money
            split (gross, shop net, platform fee + commission) match the Revenue tab.
            Service fee is platform income, not shop net.
          </p>
          <DirectoryTableWrap>
            <Table
              columns={orderColumns}
              rows={visibleOrders}
              rowKey={(row) => row.id}
              empty={
                orderFilter === "pending"
                  ? "No pending orders for this shop."
                  : "No orders found for this shop."
              }
            />
          </DirectoryTableWrap>
        </div>
      )}

      {activeTab === "customers" && (
        <ShopCustomersTab shopId={id} currencySymbol={shopCurrencySymbol} />
      )}

      {activeTab === "declined" && (
        <div style={{ display: "grid", gap: 16 }}>
          <p className="jd-lead" style={{ margin: 0 }}>
            Rejection volume, rate, and reasons for this shop. Rate =
            declines ÷ (declines + orders this shop accepted).
          </p>

          {(() => {
            const stats = shop?.declineStats || {};
            const reasons = Array.isArray(stats.reasonBreakdown)
              ? stats.reasonBreakdown
              : [];
            const totalDeclines = Number(stats.totalDeclines) || 0;
            const acceptedCount = Number(stats.acceptedCount) || 0;
            const rejectionRate = Number(stats.rejectionRate) || 0;
            return (
              <>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                    gap: 12,
                  }}
                >
                  {[
                    { label: "Rejections", value: totalDeclines },
                    { label: "Accepted orders", value: acceptedCount },
                    {
                      label: "Rejection rate",
                      value: `${rejectionRate}%`,
                    },
                  ].map((m) => (
                    <div
                      key={m.label}
                      style={{
                        padding: 14,
                        border: "1px solid var(--line)",
                        borderRadius: 12,
                        background: "#fff",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--muted)",
                          marginBottom: 4,
                        }}
                      >
                        {m.label}
                      </div>
                      <div style={{ fontSize: 22, fontWeight: 700 }}>
                        {m.value}
                      </div>
                    </div>
                  ))}
                </div>

                {reasons.length > 0 ? (
                  <div
                    style={{
                      padding: 14,
                      border: "1px solid var(--line)",
                      borderRadius: 12,
                      background: "#fff",
                    }}
                  >
                    <strong style={{ fontSize: 14 }}>Rejection reasons</strong>
                    <div
                      style={{
                        marginTop: 12,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      {reasons.map((r) => {
                        const pct = totalDeclines
                          ? Math.round((r.count / totalDeclines) * 100)
                          : 0;
                        return (
                          <div key={r.key}>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                gap: 8,
                                fontSize: 13,
                                marginBottom: 4,
                              }}
                            >
                              <span>{r.label}</span>
                              <span style={{ color: "var(--muted)" }}>
                                {r.count} · {pct}%
                              </span>
                            </div>
                            <div
                              style={{
                                height: 6,
                                borderRadius: 999,
                                background: "var(--n-100, #eef1f6)",
                                overflow: "hidden",
                              }}
                            >
                              <div
                                style={{
                                  width: `${pct}%`,
                                  height: "100%",
                                  background: "#DC2626",
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </>
            );
          })()}

          <div>
            <strong style={{ fontSize: 14 }}>Recent rejections</strong>
            <p className="jd-lead" style={{ margin: "4px 0 12px" }}>
              Latest declines with the reason the shop gave.
            </p>
            {(shop?.declines || []).length === 0 ? (
              <div
                style={{
                  padding: 24,
                  textAlign: "center",
                  color: "var(--muted)",
                  border: "1px dashed var(--line)",
                  borderRadius: 12,
                }}
              >
                This shop has not declined any orders.
              </div>
            ) : (
              <div style={{ display: "grid", gap: 10 }}>
                {(shop?.declines || []).map((d) => (
                  <div
                    key={d.id}
                    style={{
                      border: "1px solid var(--line)",
                      borderRadius: 12,
                      padding: 14,
                      background: "#fff",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 12,
                        flexWrap: "wrap",
                        alignItems: "center",
                      }}
                    >
                      <div style={{ fontWeight: 700, color: "#0F172A" }}>
                        {d.orderTrackId
                          ? `Order #${d.orderTrackId}`
                          : `Booking #${d.bookingId}`}
                      </div>
                      <Badge tone="danger">Rejected</Badge>
                    </div>
                    <div
                      style={{
                        marginTop: 8,
                        padding: "8px 10px",
                        background: "#FEF2F2",
                        border: "1px solid #FECACA",
                        borderRadius: 8,
                        color: "#991B1B",
                        fontSize: 13,
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>Reason: </span>
                      {d.reason || "No reason provided"}
                    </div>
                    <div
                      style={{
                        marginTop: 8,
                        display: "flex",
                        gap: 16,
                        flexWrap: "wrap",
                        fontSize: 12,
                        color: "var(--muted)",
                      }}
                    >
                      {d.customerName ? (
                        <span>Customer: {d.customerName}</span>
                      ) : null}
                      {d.collectionDate ? (
                        <span>
                          Pickup: {dayjs(d.collectionDate).format("DD MMM YYYY")}
                        </span>
                      ) : null}
                      {d.deliveryDate ? (
                        <span>
                          Delivery: {dayjs(d.deliveryDate).format("DD MMM YYYY")}
                        </span>
                      ) : null}
                      <span>
                        Rejected:{" "}
                        {dayjs(d.createdAt).format("DD MMM YYYY, h:mm A")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "revenue" && (
        <ShopRevenueTab shopId={id} fallbackSymbol={shopCurrencySymbol} />
      )}

      {activeTab === "adminEarnings" && (
        <ShopAdminEarningsTab shopId={id} fallbackSymbol={shopCurrencySymbol} />
      )}

      {activeTab === "report" && (
        <ShopReportTab model={reportModel} onDownload={handleGenerateReport} />
      )}

      {activeTab === "registration" && <RegistrationTab agentId={biz?.id} shopId={id} />}

      {activeTab === "reviews" && (
        <div style={CARD}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
            <div>
              <strong>Customer reviews</strong>
              <p className="jd-lead" style={{ margin: "4px 0 0" }}>
                Per-order feedback for this shop
              </p>
            </div>
            <div>
              {shopRatingSummary.count > 0
                ? `${shopRatingSummary.avg.toFixed(1)} · ${shopRatingSummary.count} reviews`
                : "No reviews yet"}
            </div>
          </div>

          {shopRatingSummary.count > 0 ? (
            <div style={{ maxWidth: 420, marginBottom: 20 }}>
              {[5, 4, 3, 2, 1].map((star) => {
                const n = shopRatingSummary.histogram[star] || 0;
                const pct = shopRatingSummary.count
                  ? Math.round((n / shopRatingSummary.count) * 100)
                  : 0;
                return (
                  <div key={star} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                    <span style={{ width: 14 }}>{star}</span>
                    <div
                      style={{
                        flex: 1,
                        height: 6,
                        borderRadius: 999,
                        background: "var(--n-100)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          background: "var(--warning, #F59E0B)",
                        }}
                      />
                    </div>
                    <span style={{ width: 28, color: "var(--muted)" }}>{n}</span>
                  </div>
                );
              })}
            </div>
          ) : null}

          {shopReviewRows.length === 0 ? (
            <p className="jd-lead" style={{ margin: 0 }}>
              No customer reviews for this shop yet.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {shopReviewRows.map((r) => (
                <div key={r.id} style={{ ...CARD, boxShadow: "none" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <strong>Order {r.orderTrackId || r.bookingId}</strong>
                    <Badge tone="warning">{`${Number(r.rating) || 0} stars`}</Badge>
                  </div>
                  <p className="jd-lead" style={{ margin: "6px 0 0" }}>
                    {r.customer?.name || r.customerName || "Customer"}
                    {r.submittedAt ? ` · ${formatDate(r.submittedAt)}` : ""}
                  </p>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                    {(r.reasons || []).map((reason) => (
                      <Badge
                        key={`${r.id}-${reason.code}`}
                        tone={reason.sentiment === "positive" ? "success" : "danger"}
                      >
                        {reason.label || reason.code}
                      </Badge>
                    ))}
                  </div>
                  {r.comment ? <p style={{ margin: "8px 0 0" }}>{r.comment}</p> : null}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "staff" && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
            <strong>Staff</strong>
            <Badge tone="neutral">{`${shopStaff.length} total`}</Badge>
          </div>
          <DirectoryTableWrap>
            <Table
              columns={[
                {
                  key: "name",
                  header: "Staff",
                  render: (row) => (
                    <DirectoryIdentity
                      name={row.name}
                      meta={joinMeta(row.email, row.phone)}
                      id={row.id}
                      onClick={row.id ? () => navigate(`/shop-management/employees/${row.id}`) : undefined}
                      title="Open employee details"
                    />
                  ),
                },
                { key: "role", header: "Role" },
                {
                  key: "status",
                  header: "Status",
                  render: (row) => <DirectoryStatusPill active={row.status} />,
                },
              ]}
              rows={shopStaff}
              rowKey={(row, i) => row.id || `${row.email}-${i}`}
              empty="No staff found for this shop."
            />
          </DirectoryTableWrap>
        </div>
      )}

      {activeTab === "services" && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
            <strong>Services offered by this shop</strong>
            <Badge tone="neutral">
              {`${shopServices.length} service${shopServices.length === 1 ? "" : "s"}`}
            </Badge>
          </div>
          <DirectoryTableWrap>
            <Table
              columns={[
                {
                  key: "name",
                  header: "Service",
                  render: (row) => (
                    <DirectoryIdentity
                      name={row.name}
                      meta={row.description}
                      id={row.serviceId}
                    />
                  ),
                },
                { key: "turnaround", header: "Turnaround" },
                {
                  key: "status",
                  header: "Status",
                  render: (row) => <DirectoryStatusPill active={row.active} />,
                },
              ]}
              rows={shopServices}
              rowKey={(row) => row.junctionId ?? row.serviceId}
              empty="No services assigned to this shop yet."
            />
          </DirectoryTableWrap>
        </div>
      )}

      {activeTab === "documents" && (
        <div>
          <strong style={{ display: "block", marginBottom: 16 }}>Documents</strong>
          {shopDocuments.length ? (
            <DirectoryTableWrap>
              <Table
                columns={[
                  {
                    key: "name",
                    header: "Document",
                    render: (row) => (
                      <DirectoryIdentity name={row.name || "—"} meta={row.type} id={row.id} />
                    ),
                  },
                  {
                    key: "status",
                    header: "Status",
                    render: (row) => (
                      <DirectoryDotPill>{row.status || "—"}</DirectoryDotPill>
                    ),
                  },
                ]}
                rows={shopDocuments}
                rowKey={(row, i) => row.id || `${row.name}-${i}`}
                empty="No documents are on file for this shop."
              />
            </DirectoryTableWrap>
          ) : (
            <p className="jd-lead" style={{ margin: 0 }}>
              No documents are on file for this shop.
            </p>
          )}
        </div>
      )}

      {activeTab === "settings" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <fieldset disabled={isStaff} style={{ display: "contents" }}>
            <div style={CARD}>
              <strong>Profile</strong>
              <div style={{ ...FORM_GRID, marginTop: 16 }}>
                <Field label="Shop name" htmlFor="detail-shop-name">
                  <Input
                    id="detail-shop-name"
                    value={settingsForm.shopName}
                    onChange={handleSettingsChange("shopName")}
                  />
                </Field>
                <Field label="Status">
                  <Select
                    aria-label="Status"
                    value={settingsForm.status}
                    onChange={handleSettingsChange("status")}
                    options={STATUS_OPTIONS}
                  />
                </Field>
                <div style={{ gridColumn: "1 / -1" }}>
                  <Field label="Website" htmlFor="detail-website">
                    <Input
                      id="detail-website"
                      value={settingsForm.website}
                      onChange={handleSettingsChange("website")}
                    />
                  </Field>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <Field label="Description" htmlFor="detail-description">
                    <Textarea
                      id="detail-description"
                      rows={3}
                      value={settingsForm.description}
                      onChange={handleSettingsChange("description")}
                    />
                  </Field>
                </div>
              </div>
            </div>

            <div style={CARD}>
              <strong>Contact information</strong>
              <div style={{ ...FORM_GRID, marginTop: 16 }}>
                <Field label="Email address" htmlFor="detail-email">
                  <Input
                    id="detail-email"
                    value={settingsForm.email}
                    onChange={handleSettingsChange("email")}
                  />
                </Field>
                <Field label="Phone number" htmlFor="detail-phone">
                  <PhoneInput
                    id="detail-phone"
                    countryCode={biz?.countryCode || shop?.countryCode}
                    value={settingsForm.phone}
                    onChange={handleSettingsChange("phone")}
                  />
                </Field>
                <div style={{ gridColumn: "1 / -1" }}>
                  <Field label="WhatsApp" htmlFor="detail-whatsapp">
                    <PhoneInput
                      id="detail-whatsapp"
                      countryCode={biz?.countryCode || shop?.countryCode}
                      value={settingsForm.whatsapp}
                      onChange={handleSettingsChange("whatsapp")}
                    />
                  </Field>
                </div>
              </div>
            </div>

            <div style={CARD}>
              <strong>Address & location</strong>
              <div style={{ ...FORM_GRID, marginTop: 16 }}>
                <div style={{ gridColumn: "1 / -1" }}>
                  <Field label="Address line 1" htmlFor="detail-address-1">
                    <Input
                      id="detail-address-1"
                      value={settingsForm.addressLine1}
                      onChange={handleSettingsChange("addressLine1")}
                    />
                  </Field>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <Field label="Address line 2" htmlFor="detail-address-2">
                    <Input
                      id="detail-address-2"
                      value={settingsForm.addressLine2}
                      onChange={handleSettingsChange("addressLine2")}
                    />
                  </Field>
                </div>
                <Field label="City" htmlFor="detail-city">
                  <Input id="detail-city" value={settingsForm.city} onChange={handleSettingsChange("city")} />
                </Field>
                <Field label="Country" htmlFor="detail-country">
                  <Input
                    id="detail-country"
                    value={settingsForm.country}
                    onChange={handleSettingsChange("country")}
                  />
                </Field>
                <Field label="Postcode" htmlFor="detail-postcode">
                  <Input
                    id="detail-postcode"
                    value={settingsForm.postcode}
                    onChange={handleSettingsChange("postcode")}
                  />
                </Field>
              </div>
            </div>

            <div style={CARD}>
              <strong>Opening hours</strong>
              <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                {openingHours.map((row, index) => (
                  <div
                    key={row.day}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "140px 70px 1fr",
                      gap: 12,
                      alignItems: "center",
                    }}
                  >
                    <span>{row.day}</span>
                    <input
                      type="checkbox"
                      checked={row.enabled}
                      onChange={(e) =>
                        handleOpeningHourChange(index, "enabled", e.target.checked)
                      }
                      aria-label={`${row.day} open`}
                    />
                    {row.enabled ? (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 8 }}>
                        <Input
                          type="time"
                          value={row.start}
                          onChange={(e) =>
                            handleOpeningHourChange(index, "start", e.target.value)
                          }
                        />
                        <span style={{ color: "var(--muted)", alignSelf: "center" }}>to</span>
                        <Input
                          type="time"
                          value={row.end}
                          onChange={(e) =>
                            handleOpeningHourChange(index, "end", e.target.value)
                          }
                        />
                      </div>
                    ) : (
                      <span style={{ color: "var(--danger)" }}>Closed</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div style={CARD}>
              <strong>Finance & commission</strong>
              <div style={{ ...FORM_GRID, marginTop: 16 }}>
                <Field label="Commission rate (%)" htmlFor="detail-commission">
                  <Input
                    id="detail-commission"
                    value={financeSettings.commissionRate}
                    onChange={handleFinanceSettingsChange("commissionRate")}
                  />
                </Field>
                <Field label="Payout schedule">
                  <Select
                    aria-label="Payout schedule"
                    value={financeSettings.payoutSchedule}
                    onChange={handleFinanceSettingsChange("payoutSchedule")}
                    options={PAYOUT_OPTIONS}
                  />
                </Field>
                <Field label="Minimum order value" htmlFor="detail-min-order">
                  <Input
                    id="detail-min-order"
                    value={financeSettings.minOrderValue}
                    onChange={handleFinanceSettingsChange("minOrderValue")}
                  />
                </Field>
                <Field label="Cancellation fee" htmlFor="detail-cancel-fee">
                  <Input
                    id="detail-cancel-fee"
                    value={financeSettings.cancellationFee}
                    onChange={handleFinanceSettingsChange("cancellationFee")}
                  />
                </Field>
              </div>
            </div>

            </fieldset>
            <ShopRoutingPolicyCard shopUserId={biz?.id} />
            <ShopPrinterSettingsCard shopUserId={biz?.id} />
            <ShopOnHoldReminderCard businessId={businessInfoId} />
            {shopAccess.canDelete ? (
            <div style={{ ...CARD, borderColor: "var(--danger)" }}>
              <strong style={{ color: "var(--danger)" }}>Danger zone</strong>
              <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                  <div>
                    <div>Delete shop</div>
                    <p className="jd-lead" style={{ margin: "4px 0 0" }}>
                      Permanently removes this shop.
                    </p>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setDeleteModalOpen(true)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </div>
            ) : null}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <fieldset disabled={isStaff} style={{ display: "contents" }}>
            <div style={CARD}>
              <strong>Settings</strong>
              <div style={{ marginTop: 12 }}>
                {[
                  { key: "visible", title: "Shop visible", sub: "Shown on customer app" },
                  { key: "acceptsOrders", title: "Accepting orders", sub: "Allow new bookings" },
                  { key: "featured", title: "Featured shop", sub: "Highlighted in search" },
                  { key: "sameDay", title: "Same-day available", sub: "Show same-day badge" },
                  { key: "emailNotifications", title: "Email notifications", sub: "Send order updates" },
                  { key: "smsAlerts", title: "SMS alerts", sub: "Text message updates" },
                ].map((item) => (
                  <div
                    key={item.key}
                    style={{
                      padding: "10px 0",
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      borderBottom: "1px solid var(--line)",
                    }}
                  >
                    <div>
                      <div>{item.title}</div>
                      <p className="jd-lead" style={{ margin: "2px 0 0" }}>{item.sub}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(controls[item.key])}
                      onChange={(e) =>
                        setControls((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      aria-label={item.title}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div style={CARD}>
              <strong>Collection & delivery</strong>
              <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                <Field label="Collection method">
                  <Select
                    aria-label="Collection method"
                    value={deliverySettings.collectionMethod}
                    onChange={handleDeliverySettingsChange("collectionMethod")}
                    options={COLLECTION_OPTIONS}
                  />
                </Field>
                <Field label="Delivery method">
                  <Select
                    aria-label="Delivery method"
                    value={deliverySettings.deliveryMethod}
                    onChange={handleDeliverySettingsChange("deliveryMethod")}
                    options={DELIVERY_OPTIONS}
                  />
                </Field>
                <Field label="Default lead time (hours)" htmlFor="detail-lead-time">
                  <Input
                    id="detail-lead-time"
                    type="number"
                    value={deliverySettings.leadTimeHours}
                    onChange={handleDeliverySettingsChange("leadTimeHours")}
                  />
                </Field>
                <Field label="Max active orders" htmlFor="detail-max-orders">
                  <Input
                    id="detail-max-orders"
                    type="number"
                    value={deliverySettings.maxActiveOrders}
                    onChange={handleDeliverySettingsChange("maxActiveOrders")}
                  />
                </Field>
              </div>
            </div>

            <div style={CARD}>
              <strong>Admin notes</strong>
              <div style={{ marginTop: 16 }}>
                <Textarea
                  rows={4}
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                />
              </div>
            </div>

            <div style={CARD}>
              <strong>Change log</strong>
              <p className="jd-lead" style={{ margin: "12px 0 0" }}>
                No change history is available for this shop.
              </p>
            </div>

            </fieldset>
            {isStaff ? null : (
            <div ref={savePanelSlotRef}>
              {isSavePanelFixed && savePanelMetrics.height > 0 ? (
                <div style={{ height: `${savePanelMetrics.height}px` }} />
              ) : null}
              <div
                ref={savePanelRef}
                style={{
                  ...CARD,
                  position: isSavePanelFixed ? "fixed" : "static",
                  left: isSavePanelFixed ? `${savePanelMetrics.left}px` : "auto",
                  bottom: isSavePanelFixed ? 24 : "auto",
                  width: isSavePanelFixed ? `${savePanelMetrics.width}px` : "100%",
                  zIndex: isSavePanelFixed ? 1200 : 1,
                }}
              >
                <p className="jd-lead" style={{ margin: "0 0 8px" }}>
                  Ready to save your changes?
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <Button onClick={handleSaveSettings} disabled={isSavingSettings}>
                    {isSavingSettings ? "Saving..." : "Save all changes"}
                  </Button>
                  <Button variant="secondary" onClick={handleDiscardSettings}>
                    Discard
                  </Button>
                </div>
              </div>
            </div>
            )}
          </div>
        </div>
      )}

      <DeleteShopModal
        open={deleteModalOpen}
        shopData={{ id: shop?.id, name: shopName }}
        onClose={() => setDeleteModalOpen(false)}
        onShopDeleted={() => navigate("/shop-management/shops")}
      />
    </div>
  );
}
