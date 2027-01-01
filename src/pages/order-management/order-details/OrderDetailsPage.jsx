import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, Button, Modal, PageHeader, Select } from "../../../design-system";
import dayjs from "dayjs";
import { Delay } from "../../../components/shared/Loaders";
import { billTotals, afterRefunds, orderMoneySplit } from "../../../shared/orderMoney";
import LinphoneCallButton from "../../../components/shared/LinphoneCallButton";
import {
  formatUserPhone,
  openTel,
  openWhatsApp,
} from "../../../utilities/contactLinks";
import {
  TbChevronLeft,
  TbChevronRight,
  TbFileDescription,
  MdOutlineStore,
} from "../../../shared/icons/index";
import {
  useGetOrderForEditQuery,
  useGetOrderItemsSheetQuery,
  useGetAllOrderStatusesQuery,
  useLazyInvoiceCreationQuery,
  useGetServiceComparisonQuery,
  useGetShopReviewByBookingQuery,
  useEditOrderMutation,
  useUpdateOrderRecurringPlanMutation,
} from "../../../store/services/api";
import {
  formatDate,
  formatMoney,
  joinMediaUrl,
  resolveDisplayCurrency,
} from "../../../utilities/formatters";
import ServiceBadgePill from "../../../components/shared/ServiceBadgePill";
import OnHoldItemsList from "./OnHoldItemsList";
import ReturnedItemsBreakdown from "./ReturnedItemsBreakdown";
import { piecesLabel } from "../../../shared/addOnPieces";
import OnHoldReminderBar from "./OnHoldReminderBar";
import {
  INVOICE_PHASE,
  invoicePhaseLabel,
  invoiceNotReadyReason,
  isInvoiceIssued,
  resolveInvoicePhase,
} from "../../../shared/invoiceLifecycle";
import useToaster from "../../../components/ui/Toaster";
import { useAccess } from "../../../utilities/useAccess";
import {
  mergeInvoiceDetailsFromResponse,
  resolveLaundryAdded,
  resolveOrderSubtotal,
  resolveServicesSubtotal,
  splitAdminTips,
} from "../../../utilities/invoiceTotals";
import AssignOrderModal from "../order-modals/AssignOrderModal";
import { customerShopStat } from "../returningCustomerStat";
import OrderAssignActionButton from "../order-modals/OrderAssignActionButton";
import { canAdminAssignOrReassignFromBooking } from "../../../shared/adminAssignGate";
import { canEditOrderFromBooking } from "../../../shared/orderEditStatusGate";
import InvoiceDetailModal from "../invoice/InvoiceDetailModal";
import IssueRefundModal from "./IssueRefundModal";
import AutomaticRefundsCard from "./AutomaticRefundsCard";
import LinkedTickets from "../../support-tickets/LinkedTickets";
import CashCollectedConfirm from "../CashCollectedConfirm";
import { cashConfirmForStatus } from "../cashCollectedRule";
import RefundFaultChoice from "../RefundFaultChoice";
import { faultForStatus } from "../refundFaultRule";
import OrderPromotionsCard from "./OrderPromotionsCard";
import RecurringSeriesPanel from "./RecurringSeriesPanel";
import CustomerBill from "./CustomerBill";
import CancelledBillContext from "./CancelledBillContext";
import OrderUnpaidFeesCard from "./OrderUnpaidFeesCard";
import LiveTrackingCard from "../live-tracking/LiveTrackingCard";
import OrderStorageFeeCard from "./OrderStorageFeeCard";
import OrderStripeFees from "./OrderStripeFees";
import PrintTagsToShopButton from "./PrintTagsToShopButton";
import ChangePaymentMethodModal from "./ChangePaymentMethodModal";
import {
  buildInvoiceView,
  invoicePrintHtml,
  printHtmlDocument,
} from "../invoice/invoiceView";
import {
  customerDetailsPath,
  resolvePaymentMethodLabel,
  resolveShopBusinessInfoId,
  shopDetailsPath,
} from "../orderListUtils";
import {
  OdCard,
  OdEmptyInvoice,
  OdInvoiceTotal,
  OdMetaRow,
  OdMoreCategories,
  OdSectionTitle,
  OdStatCell,
  OdTimeline,
} from "./OrderDetailsChrome";
import styles from "./orderDetails.module.css";

const statusStyleMap = {
  completed: { bg: "#D1FAE5", color: "#065F46", label: "Completed" },
  pending: { bg: "#FEF3C7", color: "#92400E", label: "Pending" },
  cancelled: { bg: "#FEE2E2", color: "#991B1B", label: "Cancelled" },
  refunded: { bg: "#E0E7FF", color: "#3730A3", label: "Refunded" },
  hold: { bg: "#FEF3C7", color: "#92400E", label: "On Hold" },
};

const CARD = {
  borderRadius: 16,
  border: "1px solid #e6e9f0",
  boxShadow: "0 1px 2px rgba(16, 21, 31, 0.04)",
  overflow: "hidden",
  background: "#fff",
};

const SECTION_HEAD = {
  padding: "14px 20px",
  borderBottom: "1px solid var(--line)",
  background: "var(--surface)",
};

function StarRating({ value = 0 }) {
  const filled = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
  return (
    <span
      aria-label={`${filled} out of 5 stars`}
      style={{ letterSpacing: 2, fontSize: 16, lineHeight: 1 }}
    >
      <span style={{ color: "var(--warning)" }}>{"★".repeat(filled)}</span>
      <span style={{ color: "var(--n-300)" }}>{"★".repeat(5 - filled)}</span>
    </span>
  );
}

// Bump this when the intended default-open state changes — it invalidates
// any "0"/"1" a viewer's browser already remembered under the old key, so
// everyone sees the new defaults once instead of getting stuck on a stale
// collapsed state from before this behavior existed.
const COLLAPSIBLE_STORAGE_VERSION = "v3";

const SECTION_ICONS = {
  customer: { tone: ["#E0ECFF", "#2563EB"], d: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" },
  shop: { tone: ["#EDE9FE", "#7C3AED"], d: "M3 9l1.5-5h15L21 9 M3 9v11h18V9 M3 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3 M9 20v-5h6v5" },
  recurring: { tone: ["#D1FAE5", "#059669"], d: "M17 2l4 4-4 4 M3 11V9a3 3 0 0 1 3-3h15 M7 22l-4-4 4-4 M21 13v2a3 3 0 0 1-3 3H3" },
  review: { tone: ["#FEF3C7", "#D97706"], d: "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.9L12 17.8 5.8 21.1 7 14.2 2 9.3l6.9-1z" },
  address: { tone: ["#DBEAFE", "#2563EB"], d: "M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" },
  drivers: { tone: ["#FFEDD5", "#EA580C"], d: "M1 6h13v10H1z M14 9h4l3 3v4h-7z M5.5 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z M17.5 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" },
  attempts: { tone: ["#FEE2E2", "#DC2626"], d: "M12 9v4 M12 17h.01 M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" },
  declines: { tone: ["#FEE2E2", "#DC2626"], d: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M15 9l-6 6 M9 9l6 6" },
  onhold: { tone: ["#FEF3C7", "#D97706"], d: "M10 4H6v16h4z M18 4h-4v16h4z" },
  payment: { tone: ["#D1FAE5", "#047857"], d: "M2 5h20v14H2z M2 10h20 M6 15h4" },
  activity: { tone: ["#E2E8F0", "#475569"], d: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 6v6l4 2" },
};

function CollapsibleCard({ title, dotColor, storageKey, defaultOpen = false, startOpen = false, icon, summary, classic = false, plainRows = false, children }) {
  const storageId = `od-sec-${COLLAPSIBLE_STORAGE_VERSION}-${storageKey}`;
  const [open, setOpen] = useState(() => {
    if (startOpen) return true;
    try {
      const v = localStorage.getItem(storageId);
      return v === null ? defaultOpen : v === "1";
    } catch {
      return defaultOpen;
    }
  });
  const toggle = () =>
    setOpen((o) => {
      const next = !o;
      try {
        localStorage.setItem(storageId, next ? "1" : "0");
      } catch {
        /* ignore storage errors */
      }
      return next;
    });

  if (!classic) {
    const ic = SECTION_ICONS[icon] || SECTION_ICONS.activity;
    return (
      <div className={styles.railCard}>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className={`${styles.railHead} ${open ? styles.railHeadOpen : ""}`}
        >
          <span className={styles.railIcon} style={{ background: ic.tone[0], color: ic.tone[1] }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={ic.d} />
            </svg>
          </span>
          <span className={styles.railTitleWrap}>
            <span className={styles.railTitle}>{title}</span>
            {!open && summary ? <span className={styles.railSummary}>{summary}</span> : null}
          </span>
          <span className={`${styles.railChevron} ${open ? styles.railChevronOpen : ""}`}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </span>
        </button>
        {open ? <div className={plainRows ? styles.railBodyMoney : styles.railBody}>{children}</div> : null}
      </div>
    );
  }

  return (
    <div style={CARD}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "14px 20px",
          background: "var(--surface)",
          border: "none",
          borderBottom: open ? "1px solid var(--line)" : "none",
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {dotColor ? (
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: dotColor }} />
          ) : null}
          <span
            style={{
              color: "var(--muted)",
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            {title}
          </span>
        </span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          style={{
            color: "#94A3B8",
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 150ms ease",
          }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open ? <div>{children}</div> : null}
    </div>
  );
}

function statusBadgeTone(status) {
  const normalized = String(status || "").toLowerCase();
  if (normalized.includes("complete")) return "success";
  if (normalized.includes("refund")) return "brand";
  if (normalized.includes("cancel")) return "danger";
  if (normalized.includes("pending") || normalized.includes("hold")) return "warning";
  return "neutral";
}

function paymentBadgeTone(status) {
  const normalized = String(status || "pending").toLowerCase();
  if (normalized === "paid") return "success";
  if (normalized === "failed") return "danger";
  return "warning";
}

function getPaymentStatusBadge(status) {
  const normalized = String(status || "pending").toLowerCase();
  if (normalized === "paid") {
    return { bg: "#D1FAE5", color: "#065F46", label: "Paid" };
  }
  if (normalized === "failed") {
    return { bg: "#FEE2E2", color: "#991B1B", label: "Failed" };
  }
  return { bg: "#FEF3C7", color: "#92400E", label: "Pending" };
}

function formatPaymentType(value) {
  const normalized = String(value || "card").toLowerCase();
  return normalized === "cash" ? "Cash" : "Card";
}

function getStatusBadge(status) {
  const normalized = String(status || "").toLowerCase();
  if (normalized.includes("complete")) return statusStyleMap.completed;
  if (normalized.includes("refund")) return statusStyleMap.refunded;
  if (normalized.includes("pending")) return statusStyleMap.pending;
  if (normalized.includes("cancel")) return statusStyleMap.cancelled;
  if (normalized.includes("hold")) return statusStyleMap.hold;
  return { bg: "#E5E7EB", color: "#374151", label: status || "Unknown" };
}

/** Normalize a DB TIME value ("09:00:00") to a clean "HH:mm" clock label. */
function toSlotTime(value) {
  if (value == null || value === "") return "";
  const str = String(value).trim();
  const hm = str.match(/^(\d{1,2}):(\d{2})/);
  if (hm) return `${hm[1].padStart(2, "0")}:${hm[2]}`;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format("HH:mm") : str;
}

function formatDateTime(date, timeFrom, timeTo, fallback = "N/A") {
  if (!date) return fallback;
  const formattedDate = formatDate(date, "ddd DD MMM");
  const from = toSlotTime(timeFrom);
  const to = toSlotTime(timeTo);
  if (from && to) return `${formattedDate}, ${from} - ${to}`;
  if (from) return `${formattedDate}, ${from}`;
  return formattedDate || fallback;
}

/**
 * Actual event timestamp (proof capture, completion). Only formats a real
 * datetime — never falls back to a date-only field, which would fabricate a
 * midnight time and make every row look identical.
 */
function formatEventTimestamp(value, fallback = "Not captured") {
  if (value == null || value === "") return fallback;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format("ddd DD MMM · HH:mm") : fallback;
}

/** Prefer subcategory (e.g. 3kg / 5kg) over bare category name. */
function formatAgentInvoiceItemName(row) {
  const repairLabel = (Array.isArray(row?.repairItems) ? row.repairItems : [])
    .map((r) => r?.garmentName)
    .filter(Boolean)
    .join(", ");
  if (repairLabel) return repairLabel;

  const sub = row?.subCategory;
  const base =
    String(sub?.name || row?.category?.name || "").trim() || "Item";
  const kg = Number(sub?.weightKg);
  if (Number.isFinite(kg) && kg > 0 && !/\d+\s*kg/i.test(base)) {
    return `${base} (${kg}kg)`;
  }
  return base;
}

/** Flat CSS add-ons, or line-split add-ons when the agent used serviceLines. */
function collectInvoiceAddOns(row) {
  const fromLines = (Array.isArray(row?.serviceLines) ? row.serviceLines : [])
    .flatMap((line) => (Array.isArray(line?.addOns) ? line.addOns : []));
  if (fromLines.length > 0) return fromLines;
  return Array.isArray(row?.addOns) ? row.addOns : [];
}

function normalizeInvoiceAddOn(ad) {
  const quantity = Number(ad?.items ?? ad?.quantity ?? 1) || 1;
  const unitPrice = Number(ad?.price ?? ad?.addOnService?.price ?? 0) || 0;
  const instructions = String(ad?.instructions || ad?.instruction || "").trim();
  return {
    ...ad,
    quantity,
    price: unitPrice,
    name: ad?.addOnService?.name || ad?.name || "Add-on",
    // Which pieces of the line it is on (newer shop app), e.g. "piece 1".
    piecesLabel: piecesLabel(ad?.pieces),
    instructions: instructions || null,
  };
}

/**
 * Expand agent invoice CSS rows that use serviceLines into one display row
 * per line so "1x with add-on" and "1x without" never collapse into Qty:N.
 */
function expandAgentInvoiceServices(services) {
  const list = Array.isArray(services) ? services : [];
  const out = [];
  list.forEach((svc) => {
    const lines = (Array.isArray(svc?.serviceLines) ? svc.serviceLines : []).filter(
      (l) => Number(l?.items) > 0
    );
    if (lines.length > 1) {
      lines.forEach((line, lineIdx) => {
        out.push({
          ...svc,
          id: `${svc?.id ?? "svc"}-line-${lineIdx}`,
          items: Number(line?.items) || 0,
          addOns: Array.isArray(line?.addOns) ? line.addOns : [],
        });
      });
      return;
    }
    if (lines.length === 1) {
      out.push({
        ...svc,
        items: Number(lines[0]?.items) || Number(svc?.items) || 0,
        addOns: Array.isArray(lines[0]?.addOns)
          ? lines[0].addOns
          : Array.isArray(svc?.addOns)
            ? svc.addOns
            : [],
      });
      return;
    }
    out.push(svc);
  });
  return out;
}

function formatAddress(address) {
  if (!address) return "N/A";
  const parts = [address.streetAddress, address.district, address.province].filter(
    Boolean
  );
  return parts.join(", ") || "N/A";
}

function toNumber(value, fallback = 0) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Where an uncollected cancellation fee now stands in the Customer Fees ledger. */
function cancellationUnpaidFeeNote(fromThisOrder) {
  const fee = (Array.isArray(fromThisOrder) ? fromThisOrder : []).find(
    (f) => f?.feeType === "cancellation"
  );
  if (!fee) return "See Customer Fees for this customer.";
  if (fee.status === "collected") {
    return `It has since been collected ${fee.collectedVia === "cash" ? "in cash" : "by card"}${
      fee.collectedOrderTrackId ? ` with order #${fee.collectedOrderTrackId}` : ""
    } (Customer Fees: Collected).`;
  }
  if (fee.status === "waived") return "It was later waived by admin (Customer Fees: Waived).";
  return "It is in Customer Fees as unpaid and will be added to the customer's next bill.";
}

export default function OrderDetailsPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const orderId = Number(id);
  const { error: showError, success } = useToaster();
  const { canCreate, canUpdate } = useAccess("orderManagement");

  const { data: orderResponse, isLoading, refetch: refetchOrder } =
    useGetOrderForEditQuery(orderId, {
    skip: !orderId,
  });
  const { data: statusesResponse } = useGetAllOrderStatusesQuery();
  const [fetchInvoice, { isFetching: isFetchingInvoice }] = useLazyInvoiceCreationQuery();
  const [editOrder, { isLoading: isUpdatingStatus }] = useEditOrderMutation();
  const [updateRecurringPlan, { isLoading: isUpdatingRecurring }] =
    useUpdateOrderRecurringPlanMutation();
  const [selectedStatusId, setSelectedStatusId] = useState("");
  const [cashCollected, setCashCollected] = useState(false);
  const [faultBy, setFaultBy] = useState("");
  const orderData = orderResponse?.data;
  const shopName =
    orderData?.laundryShop?.bussinessInformations?.[0]?.shopName ||
    orderData?.laundryShop?.shopName ||
    orderData?.laundryShop?.name ||
    "";
  const bookingId = orderData?.id || orderId;

  const { data: shopReviewResponse } = useGetShopReviewByBookingQuery(bookingId, {
    skip: !bookingId,
  });
  const shopReview = shopReviewResponse?.data || null;

  const { data: orderItemsResponse, isLoading: isLoadingItems } =
    useGetOrderItemsSheetQuery(bookingId, {
      skip: !bookingId,
    });

  const { data: comparisonResponse, isLoading: isLoadingComparison } =
    useGetServiceComparisonQuery(bookingId, {
      skip: !bookingId,
    });
  const comparisonData = comparisonResponse?.data;

  const orderItemsData = orderItemsResponse?.data;
  const statusBadge = getStatusBadge(orderData?.bookingStatus?.title);
  // On-hold items. While the order is on hold (or an item still waits for the
  // customer / shop), the card moves up under Shop and starts open.
  const onHoldItems = Array.isArray(orderData?.onHoldItems) ? orderData.onHoldItems : [];
  const onHoldActive =
    onHoldItems.length > 0 &&
    (/hold/i.test(String(orderData?.bookingStatus?.title || "")) ||
      onHoldItems.some((i) => !i.resolvedAt && !i.handledByShop));
  const onHoldCard = (
    <CollapsibleCard
      title={`On-hold items (${onHoldItems.length})`}
      storageKey="onhold"
      icon="onhold"
      summary="Items waiting on a decision"
      defaultOpen
      startOpen={onHoldActive}
    >
      <div style={{ padding: 20 }}>
        <OnHoldReminderBar orderId={orderData?.id || id} />
        <OnHoldItemsList
          items={onHoldItems}
          onChanged={refetchOrder}
          currencySymbol={resolveDisplayCurrency(orderData).symbol}
          bookingId={orderData?.id || id}
          canAdd={Boolean(orderData?.onHoldCanAdd)}
        />
      </div>
    </CollapsibleCard>
  );
  const orderStatusOptions = useMemo(() => {
    const list = Array.isArray(statusesResponse?.data)
      ? statusesResponse.data
      : [];
    // Stage DB has many duplicate status rows; keep lowest id per title.
    const sorted = [...list].sort(
      (a, b) => Number(a?.id ?? 0) - Number(b?.id ?? 0)
    );
    const seen = new Set();
    const unique = [];
    for (const option of sorted) {
      const key = String(option?.title ?? "")
        .trim()
        .toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      unique.push(option);
    }
    const currentId = orderData?.bookingStatusId;
    if (
      currentId != null &&
      !unique.some((o) => Number(o.id) === Number(currentId))
    ) {
      const current =
        list.find((o) => Number(o.id) === Number(currentId)) ||
        (orderData?.bookingStatus
          ? {
              id: currentId,
              title: orderData.bookingStatus.title,
            }
          : null);
      if (current) unique.unshift(current);
    }
    return unique;
  }, [
    statusesResponse?.data,
    orderData?.bookingStatusId,
    orderData?.bookingStatus,
  ]);

  useEffect(() => {
    if (
      orderData?.bookingStatusId !== undefined &&
      orderData?.bookingStatusId !== null
    ) {
      setSelectedStatusId(String(orderData.bookingStatusId));
      return;
    }
    setSelectedStatusId("");
  }, [orderData?.bookingStatusId, orderId]);

  const statusDirty =
    selectedStatusId !== "" &&
    String(orderData?.bookingStatusId ?? "") !== selectedStatusId;
  // Delivered / Completed on a cash order with money still due needs the cash confirmed.
  const cashConfirm = statusDirty
    ? cashConfirmForStatus(orderData, selectedStatusId)
    : { required: false };
  const cashConfirmMissing = cashConfirm.required && !cashCollected;
  // Cancelling a paid card order: whose fault decides who pays Stripe's fee.
  const cancelFault = faultForStatus(orderData, selectedStatusId);
  const faultMissing = cancelFault.required && !faultBy;

  const handleUpdateStatus = async () => {
    if (!orderId || !selectedStatusId) return;
    if (!statusDirty) {
      showError("Select a different status to update.");
      return;
    }
    if (cashConfirmMissing) {
      showError("Tick \"Cash collected from the customer\" before marking this cash order delivered.");
      return;
    }
    if (faultMissing) {
      showError("Choose whose fault the cancellation is first.");
      return;
    }
    try {
      const response = await editOrder({
        orderId,
        body: {
          bookingStatusId: Number(selectedStatusId),
          ...(cashConfirm.required && cashCollected ? { cashCollected: true } : {}),
          ...(cancelFault.required ? { faultBy } : {}),
        },
      }).unwrap();
      if (response?.status === "1" || response?.status === 1) {
        success(response?.message || "Order status updated.");
        await refetchOrder();
      } else {
        showError(response?.message || "Failed to update order status.");
      }
    } catch (err) {
      showError(
        err?.data?.message || err?.message || "Failed to update order status."
      );
    }
  };

  const canShowAdminAssign = useMemo(() => {
    return canAdminAssignOrReassignFromBooking(orderData);
  }, [orderData]);

  const selectedServiceGroups = useMemo(() => {
    const rows = Array.isArray(orderData?.customerSelectedServices)
      ? orderData.customerSelectedServices.filter((it) => {
          // Skip deactivated lines — an edited invoice marks removed lines
          // status:false; counting them inflates item/qty totals (e.g. 9 vs 5).
          if (it?.status === false) return false;
          if (Number(it?.items) > 0) return true;
          // Agent used serviceLines (multi-line add-on flow) — items may be 0 on the parent row.
          if (
            Array.isArray(it?.serviceLines) &&
            it.serviceLines.some((l) => Number(l?.items) > 0)
          )
            return true;
          if (Array.isArray(it?.repairItems) && it.repairItems.length > 0)
            return true;
          return false;
        })
      : [];
    const map = {};
    rows.forEach((it) => {
      const sid = String(it?.serviceId || "other");
      if (!map[sid]) {
        map[sid] = {
          serviceId: sid,
          serviceName: it?.service?.name || "Service",
          badgeText: String(it?.service?.badgeText ?? "").trim() || null,
          items: [],
        };
      }
      const repairItems = Array.isArray(it?.repairItems) ? it.repairItems : [];
      const serviceLines = Array.isArray(it?.serviceLines)
        ? it.serviceLines.filter((l) => Number(l?.items) > 0)
        : [];
      const unitPrice = Number(it?.categoryPrice || it?.subCategory?.price || 0);
      const baseItem = {
        serviceName: it?.service?.name || map[sid].serviceName || "Service",
        itemName: formatAgentInvoiceItemName(it),
        categoryName: it?.category?.name || "",
        subCategoryName: it?.subCategory?.name || "",
        weightKg: it?.subCategory?.weightKg ?? null,
        unitPrice,
        unitLabel: Number(it?.subCategory?.weightKg) > 0 ? "/ load" : "/ piece",
        serviceImage: it?.service?.image || "",
        preferences: Array.isArray(it?.selectedServicePreferences)
          ? it.selectedServicePreferences
              .map((p) => p?.preferenceValue?.value)
              .filter(Boolean)
          : [],
        repairItems,
        instruction: it?.serviceInstruction || "",
      };

      // When agent used serviceLines (multi-line add-on flow), split into one
      // display row per line so "1x with add-on" and "1x without" stay separate.
      if (serviceLines.length > 1) {
        serviceLines.forEach((line, lineIdx) => {
          const lineAddOns = Array.isArray(line?.addOns) ? line.addOns : [];
          map[sid].items.push({
            ...baseItem,
            id: `${it?.id}-line-${lineIdx}`,
            qty: Number(line?.items) || 0,
            addOns: lineAddOns.map(normalizeInvoiceAddOn),
          });
        });
      } else {
        // Single line or flat row — one display entry as before.
        const flatQty = (() => {
          const flat = Number(it?.items);
          if (flat > 0) return flat;
          const fromLines = serviceLines.reduce((s, l) => s + (Number(l?.items) || 0), 0);
          if (fromLines > 0) return fromLines;
          return repairItems.reduce((sum, r) => sum + (Number(r?.quantity) || 1), 0) || 0;
        })();
        const singleLineAddOns =
          serviceLines.length === 1 && Array.isArray(serviceLines[0]?.addOns)
            ? serviceLines[0].addOns
            : null;
        map[sid].items.push({
          ...baseItem,
          id: it?.id,
          qty: flatQty,
          addOns: (singleLineAddOns ?? collectInvoiceAddOns(it)).map(normalizeInvoiceAddOn),
        });
      }
    });
    return Object.values(map);
  }, [orderData?.customerSelectedServices]);

  const proofEntries = Array.isArray(orderData?.proofOfDeliveries)
    ? orderData.proofOfDeliveries
    : [];
  const pickupProofs = proofEntries.filter((p) => {
    const type = String(p?.deliveryType || "")
      .replace(/[\s_-]/g, "")
      .toLowerCase();
    return type === "pickup";
  });
  const deliveryProofs = proofEntries.filter((p) => {
    const type = String(p?.deliveryType || "")
      .replace(/[\s_-]/g, "")
      .toLowerCase();
    return type === "delivery" || type === "dropoff";
  });

  // "Collect from Outside" pickup location photos from the customer app (older apps send none).
  const collectionImages = Array.isArray(orderData?.collectionImages)
    ? orderData.collectionImages.filter((img) => img?.imageUrl)
    : [];
  const isCollectFromOutside =
    String(orderData?.driverInstructionOptions || "").trim() === "Collect from Outside";

  const pickupItemsCount = pickupProofs.reduce(
    (sum, proof) => sum + Number(proof?.noOfItems || 0),
    0
  );
  const deliveryItemsCount = deliveryProofs.reduce(
    (sum, proof) => sum + Number(proof?.noOfItems || 0),
    0
  );
  const pickupBagsCount = pickupProofs.reduce(
    (sum, proof) => sum + Number(proof?.noOfBags || 0),
    0
  );
  const deliveryBagsCount = deliveryProofs.reduce(
    (sum, proof) => sum + Number(proof?.noOfBags || 0),
    0
  );
  // Customer-declared bags/items (from booking, preserved even after agent creates invoice).
  const customerDeclaredBags = Number(orderData?.totalBags || orderData?.noOfBags || 0);
  // Always use customer-declared total as fallback (same pattern as bags).
  const customerDeclaredItems = Number(orderData?.totalItems || 0);
  // Total items on the agent invoice (sum of every service line qty). Populated
  // once the agent creates/updates the invoice — this is what should drive the
  // Delivery count when the agent didn't record a separate delivery-proof count.
  const invoiceGenerated = isInvoiceIssued(orderData);
  const invoicePhase = resolveInvoicePhase(orderData);
  const [invoiceNotReady, setInvoiceNotReady] = useState(null);
  const invoiceItemsTotal = selectedServiceGroups.reduce(
    (sum, group) =>
      sum +
      group.items.reduce((itemSum, item) => itemSum + (Number(item?.qty) || 0), 0),
    0
  );
  // Status 13+ = Out for Delivery / reached / failed / delivered.
  // Until then the order is still in collection/facility — do not mirror pickup
  // counts into the Delivery card (misleading while driver is only collecting).
  const bookingStatusIdNum = Number(
    orderData?.bookingStatusId ?? orderData?.bookingStatus?.id
  );
  const showDeliveryCounts =
    Number.isFinite(bookingStatusIdNum) && bookingStatusIdNum >= 13;

  // Collection "Items counted": prefer the agent's pickup-proof count; when the
  // agent hasn't counted yet, fall back to what the customer declared at
  // booking so the card shows a real estimate instead of a misleading 0.
  const pickupItemsDisplayCount =
    pickupItemsCount > 0 ? pickupItemsCount : customerDeclaredItems;
  // Collection "Bags": same fallback chain as items.
  const pickupBagsDisplayCount =
    pickupBagsCount > 0 ? pickupBagsCount : customerDeclaredBags;
  // Delivery counts only once the delivery leg has started (status ≥ 13).
  const deliveryItemsDisplayCount = !showDeliveryCounts
    ? null
    : deliveryItemsCount > 0
      ? deliveryItemsCount
      : invoiceGenerated && invoiceItemsTotal > 0
        ? invoiceItemsTotal
        : customerDeclaredItems;
  const deliveryBagsDisplayCount = !showDeliveryCounts
    ? null
    : deliveryBagsCount > 0
      ? deliveryBagsCount
      : pickupBagsCount > 0
        ? pickupBagsCount
        : customerDeclaredBags;

  const addOnsTotalAmount = useMemo(() => {
    return selectedServiceGroups.reduce(
      (sum, svc) =>
        sum +
        svc.items.reduce(
          (itemSum, item) =>
            itemSum +
            (item.addOns || []).reduce(
              (addOnSum, ad) =>
                addOnSum + (Number(ad?.quantity || 1) * Number(ad?.price || 0)),
              0
            ),
          0
        ),
      0
    );
  }, [selectedServiceGroups]);
  const servicesSubtotalAmount = useMemo(() => {
    if (
      orderItemsData?.servicesSubtotal != null ||
      orderItemsData?.totalAmount != null
    ) {
      return resolveServicesSubtotal(orderItemsData);
    }
    const servicesOnly = selectedServiceGroups.reduce(
      (sum, svc) =>
        sum +
        svc.items.reduce(
          (itemSum, item) =>
            itemSum +
            Number(item.qty ?? item.quantity ?? item.items ?? 0) *
              Number(item.unitPrice ?? item.categoryPrice ?? item.price ?? 0),
          0
        ),
      0
    );
    return parseFloat((servicesOnly + addOnsTotalAmount).toFixed(2));
  }, [orderItemsData, selectedServiceGroups, addOnsTotalAmount]);
  const minimumOrderFeeAmount = toNumber(
    orderData?.billingDetail?.upfrontAmount ?? 0
  );
  const serviceChargeAmount = toNumber(orderData?.billingDetail?.serviceCharge ?? 0);
  const deliveryFeeAmount = toNumber(orderData?.deliveryFee ?? 0);
  const { bookingTip: tipAmount, extraTip: extraTipAmount } = splitAdminTips(orderData);
  const orderSubtotalAmount = toNumber(
    resolveOrderSubtotal(orderData, {
      servicesSubtotal: servicesSubtotalAmount,
      serviceCharge: serviceChargeAmount,
      minimumOrderFee: minimumOrderFeeAmount,
      tip: tipAmount,
    })
  );
  // What the order costs after its promotion discount. The payment summary's totalOrderAmount is
  // before the discount (the discount is listed on its own), so it is taken off here; the stored
  // invoice total is already after it.
  const summaryOrder = orderData?.paymentSummary?.orderSummary;
  // The customer bill's total (minimum order top-up included) when the backend sends it.
  const orderBillTotals = billTotals(orderData?.paymentSummary);
  const totalAmount = orderBillTotals
    ? orderBillTotals.afterDiscount
    : summaryOrder?.totalOrderAmount != null
    ? Math.max(0, toNumber(summaryOrder.totalOrderAmount) - toNumber(summaryOrder.discount))
    : toNumber(
      orderData?.billingDetail?.total ??
        orderData?.orderAmount ??
        orderSubtotalAmount
    );
  const [selectedItemsServiceId, setSelectedItemsServiceId] = useState("");
  const [selectedItemsCategoryKey, setSelectedItemsCategoryKey] = useState("all");
  const [invoiceModal, setInvoiceModal] = useState({
    open: false,
    format: "receipt",
    previewOpen: false,
  });
  const [invoiceDetails, setInvoiceDetails] = useState(null);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [paymentMethodModalOpen, setPaymentMethodModalOpen] = useState(false);
  const [customerCompareExpanded, setCustomerCompareExpanded] = useState(false);
  // null | "customer" | "shop" — which party's contact modal is open.
  const [contactModal, setContactModal] = useState(null);
  const [collectionPhotoPreview, setCollectionPhotoPreview] = useState(null);
  const selectedItemsServiceIdResolved =
    selectedItemsServiceId || selectedServiceGroups?.[0]?.serviceId || "";
  const customerPhone = formatUserPhone(orderData?.customer);
  const normalizedCustomerTel = String(customerPhone).replace(/[^+\d]/g, "");
  const normalizedCustomerWhatsApp = normalizedCustomerTel.replace(/\D/g, "");
  const canCallCustomer = Boolean(normalizedCustomerTel);
  const customerFullName =
    [orderData?.customer?.firstName, orderData?.customer?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() || "Customer";

  // Shop identity + agent contact — powers the "Call shop" action and the
  // richer Shop card (address, zone, agent) on Order Details.
  const shopBusinessInfo = orderData?.laundryShop?.bussinessInformations?.[0] || null;
  const shopAgent = shopBusinessInfo?.businessInfo || null;
  const shopBusinessInfoId = resolveShopBusinessInfoId(orderData);
  const shopAgentName =
    [shopAgent?.firstName, shopAgent?.lastName].filter(Boolean).join(" ").trim() || "";
  const shopEmail = shopAgent?.email || "";
  const shopPhone = formatUserPhone(shopAgent);
  const normalizedShopTel = String(shopPhone).replace(/[^+\d]/g, "");
  const normalizedShopWhatsApp = normalizedShopTel.replace(/\D/g, "");
  const canCallShop = Boolean(normalizedShopTel);
  const shopAddress = [
    orderData?.laundryShop?.streetAddress,
    orderData?.laundryShop?.district,
    orderData?.laundryShop?.province,
    orderData?.laundryShop?.postalcode,
  ]
    .filter(Boolean)
    .join(", ");
  const shopZoneName = orderData?.zoneName || orderData?.zone?.name || "";
  const shopServicesOffered = shopBusinessInfo?.matchProfileOptions || "";
  const shopPayoutConnected = Boolean(shopBusinessInfo?.isConnectAccountConnected);
  const shopAgentActive = shopAgent?.status !== false;
  const shopApprovalStatus = String(shopAgent?.agentApprovalStatus || "").toLowerCase();
  const shopApprovalLabel = shopApprovalStatus
    ? shopApprovalStatus.charAt(0).toUpperCase() + shopApprovalStatus.slice(1)
    : "";
  const shopApprovalTone =
    shopApprovalStatus === "approved"
      ? "success"
      : shopApprovalStatus === "rejected"
        ? "danger"
        : "warning";

  // Whichever contact modal is currently open — keeps the tel:/WhatsApp
  // handlers and the Modal markup shared between customer and shop.
  const activeContact =
    contactModal === "shop"
      ? {
          title: "Contact shop",
          name: shopAgentName || shopName || "Shop",
          phone: shopPhone,
          tel: normalizedShopTel,
          whatsapp: normalizedShopWhatsApp,
        }
      : contactModal === "customer"
        ? {
            title: "Contact customer",
            name: customerFullName,
            phone: customerPhone,
            tel: normalizedCustomerTel,
            whatsapp: normalizedCustomerWhatsApp,
          }
        : null;
  const isRecurringAutoCreated = orderData?.isRecurringAutoCreated === true;
  const recurringSourceBookingId = orderData?.recurringSourceBookingId || null;
  const recurringNextBookingId = orderData?.recurringNextBookingId || null;
  const recurringCycleDate = orderData?.recurringCycleDate || null;
  const recurringPlan = orderData?.recurringPlan || null;
  const hasRecurringPlan =
    String(orderData?.frequency || "")
      .trim()
      .toLowerCase() !== "just once" ||
    isRecurringAutoCreated ||
    Boolean(recurringPlan);

  const handleRecurringPlanAction = async (action, paymentType) => {
    if (!orderId) return;
    const labels = {
      pause: "pause",
      resume: "resume",
      cancel: "turn off",
    };
    if (action === "cancel") {
      const ok = window.confirm(
        "Turn off this customer's recurring service? No further orders will be auto-created. Existing orders are not cancelled."
      );
      if (!ok) return;
    }
    try {
      const res = await updateRecurringPlan({
        orderId,
        body: paymentType ? { action, paymentType } : { action },
      }).unwrap();
      success(res?.message || `Recurring service ${labels[action] || "updated"}`);
      refetchOrder();
    } catch (err) {
      showError(
        err?.data?.message ||
          err?.message ||
          `Failed to ${labels[action] || "update"} recurring service`
      );
    }
  };

  useEffect(() => {
    if (!selectedServiceGroups.length) {
      setSelectedItemsServiceId("");
      return;
    }
    if (!selectedServiceGroups.some((s) => s.serviceId === selectedItemsServiceIdResolved)) {
      setSelectedItemsServiceId(selectedServiceGroups[0].serviceId);
    }
  }, [selectedServiceGroups, selectedItemsServiceIdResolved]);

  useEffect(() => {
    setSelectedItemsCategoryKey("all");
  }, [selectedItemsServiceIdResolved]);

  const selectedServiceData = useMemo(
    () => selectedServiceGroups.find((s) => s.serviceId === selectedItemsServiceIdResolved) || null,
    [selectedItemsServiceIdResolved, selectedServiceGroups]
  );
  const categoryTabsForSelectedService = useMemo(() => {
    const seen = new Set();
    const out = [];
    (selectedServiceData?.items || []).forEach((it) => {
      const key = (it.categoryName || "Items").trim();
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ key, label: key });
      }
    });
    return out;
  }, [selectedServiceData]);
  const visibleOrderItems = useMemo(() => {
    const list = selectedServiceData?.items || [];
    if (selectedItemsCategoryKey === "all") return list;
    return list.filter((it) => (it.categoryName || "Items").trim() === selectedItemsCategoryKey);
  }, [selectedItemsCategoryKey, selectedServiceData]);

  const orderTotal = totalAmount.toFixed(2);
  const paymentSummary = orderData?.paymentSummary;
  // Earlier unpaid fees collected with this bill: they belong to another order's shop.
  const billCollectedFees = (
    Array.isArray(orderData?.outstandingFees?.onThisBill) ? orderData.outstandingFees.onThisBill : []
  ).filter(
    (fee) => fee?.status === "collected" && Number(fee?.sourceBookingId) !== Number(orderData?.id)
  );
  // This order's own fees that were collected: credited to this order's shop.
  const ownCollectedFees = (
    Array.isArray(orderData?.outstandingFees?.fromThisOrder) ? orderData.outstandingFees.fromThisOrder : []
  ).filter((fee) => fee?.status === "collected" && fee?.sourceShopId != null);
  // The order moved on: some of these fees belong to the shop that had it before.
  const feesOfEarlierShop = ownCollectedFees.some(
    (fee) => orderData?.laundryShopId != null && Number(fee.sourceShopId) !== Number(orderData.laundryShopId)
  );
  // The shop's part of those fees that a refund gave back to the customer.
  const ownFeesGivenBack = toNumber(orderData?.outstandingFees?.totals?.shopShareGivenBack);
  const refundSummary = orderData?.refundSummary || orderData?.refunds || null;
  const totalRefunded = toNumber(
    refundSummary?.totalRefunded ?? orderData?.refunds?.totalRefunded
  );
  const hasRefund = Boolean(refundSummary?.hasRefund) || totalRefunded > 0.009;
  const isFullyRefunded = Boolean(
    refundSummary?.isFullyRefunded ||
      String(orderData?.bookingStatus?.title || "")
        .toLowerCase()
        .includes("refund")
  );
  const refundableNow =
    refundSummary?.refundableNow != null
      ? toNumber(refundSummary.refundableNow)
      : null;
  const canIssueMoreRefund =
    refundableNow == null ? true : refundableNow > 0.02 || Number(refundSummary?.creditOnlyRefund) > 0;
  const servicesAddedAmount = resolveLaundryAdded(
    paymentSummary,
    servicesSubtotalAmount
  );
  const paidAtBookingAmount = toNumber(
    paymentSummary?.bill?.cancelled?.paidAtBooking ?? paymentSummary?.paidAtBooking?.totalPaid
  );
  // Customer credit pays first at booking; only the rest is on the card.
  const creditAtBookingAmount = toNumber(paymentSummary?.paidAtBooking?.creditUsed);
  const cardAtBookingAmount = Math.max(0, paidAtBookingAmount - creditAtBookingAmount);
  const bookingSplitText =
    creditAtBookingAmount > 0
      ? `${formatMoney(creditAtBookingAmount, resolveDisplayCurrency(paymentSummary ?? orderData).symbol)} credit + ${formatMoney(cardAtBookingAmount, resolveDisplayCurrency(paymentSummary ?? orderData).symbol)} card`
      : null;
  // Cancelled order: what the customer paid, got back and was charged (null on older backends).
  const cancelledMoney = paymentSummary?.bill?.cancelled ?? null;
  // A fee kept from the booking payment is not a second payment.
  const balanceCollectedAmount = toNumber(
    cancelledMoney ? cancelledMoney.paidOnItsOwn : paymentSummary?.paidLater?.totalPaid
  );
  const paymentWaitingAdmin =
    orderData?.paymentDeliveryGate === "waiting_admin" ||
    paymentSummary?.paymentWaitingAdmin === true;
  const paymentStatusBadge = getPaymentStatusBadge(
    paymentSummary?.billingPaymentStatus ?? orderData?.billingDetail?.paymentStatus
  );
  const paymentCurrencySymbol = resolveDisplayCurrency(
    paymentSummary ?? orderData
  ).symbol;
  const invoiceTotalHint =
    invoicePhase === INVOICE_PHASE.DRAFT
      ? "Draft — not finalized"
      : invoicePhase === INVOICE_PHASE.PENDING
        ? paidAtBookingAmount > 0
          ? bookingSplitText
            ? `At booking: ${bookingSplitText}`
            : `${formatMoney(paidAtBookingAmount, paymentCurrencySymbol)} held at booking`
          : minimumOrderFeeAmount > 0
            ? `Min. ${formatMoney(minimumOrderFeeAmount, paymentCurrencySymbol)}`
            : "Total after services are invoiced"
        : null;
  const commercialTerms = orderData?.commercialTerms;
  const appliedRatesLabel = (() => {
    if (!commercialTerms) return null;
    if (!commercialTerms.locked) return "Live zone — not accepted yet";
    if (commercialTerms.source === "assigned") return "Frozen when admin assigned shop";
    if (commercialTerms.source === "backfill") return "Frozen on accepted order";
    return "Frozen when shop accepted";
  })();
  const amountDueNow = Number(
    paymentSummary?.amountDueNow ??
      (String(orderData?.billingDetail?.paymentStatus || "").toLowerCase() === "paid"
        ? 0
        : totalAmount)
  );

  // Effective balance-collection method + whether admin can convert it.
  const bookedPaymentType = String(
    paymentSummary?.paymentType ?? orderData?.paymentType ?? "card"
  ).toLowerCase();
  const effectivePaymentMethod = String(
    paymentSummary?.balancePaymentMethod ??
      orderData?.balancePaymentMethod ??
      bookedPaymentType
  ).toLowerCase();
  const balanceAlreadyByCard =
    String(orderData?.balanceCollectedVia || "").toLowerCase() === "card";
  const billingPaid =
    String(
      paymentSummary?.billingPaymentStatus ?? orderData?.billingDetail?.paymentStatus ?? ""
    ).toLowerCase() === "paid";
  // Available while there is still a balance to collect and it wasn't already
  // taken by card. (Cash→card is offered but the modal blocks pure-cash bookings.)
  const canChangePaymentMethod =
    invoiceGenerated && amountDueNow > 0.02 && !(billingPaid) && !balanceAlreadyByCard;
  const paymentMethodDisplay = resolvePaymentMethodLabel({
    paymentType: bookedPaymentType,
    balanceCollectedVia: orderData?.balanceCollectedVia,
    balancePaymentMethod: paymentSummary?.balancePaymentMethod ?? orderData?.balancePaymentMethod,
  });
  const paymentMethodEvents = orderData?.paymentMethodEvents || [];
  const shopAssignmentEvents = orderData?.shopAssignmentEvents || [];
  const shopAssignmentTrack = orderData?.shopAssignmentTrack || null;
  const earningsBreakdown = useMemo(() => {
    const agentCommissionPercent = toNumber(commercialTerms?.agentCommissionPercent);
    const platformCommissionPercent = toNumber(
      commercialTerms?.platformCommissionPercent,
      Math.max(0, 100 - agentCommissionPercent)
    );

    const commissionBase = toNumber(
      commercialTerms?.commissionBaseAmount ??
        paymentSummary?.orderSummary?.effectiveLaundry ??
        paymentSummary?.orderSummary?.laundrySubtotal ??
        servicesAddedAmount
    );
    const agentLaundryShare = toNumber(
      commercialTerms?.agentCommissionAmount ??
        (commissionBase * agentCommissionPercent) / 100
    );
    const platformLaundryShare = toNumber(
      commercialTerms?.platformCommissionAmount ??
        Math.max(0, commissionBase - agentLaundryShare)
    );
    // The shop's part of the promotion discount (Runtime checks → Promotions): already
    // moved from the shop's share to the platform's in the amounts above.
    const promotionShopShare = toNumber(commercialTerms?.promotionShopShare ?? 0);
    const driverTip = toNumber(
      paymentSummary?.orderSummary?.driverTip ?? tipAmount
    );
    const serviceFeeRevenue = toNumber(
      commercialTerms?.serviceCharge ??
        paymentSummary?.orderSummary?.serviceFee ??
        serviceChargeAmount
    );

    const agentTotal = toNumber(
      commercialTerms?.agentEarningWithTip ??
        agentLaundryShare + driverTip
    );
    const split = orderMoneySplit({
      totals: orderBillTotals,
      paymentType: paymentSummary?.paymentType ?? orderData?.paymentType,
      fallbackGross: toNumber(paymentSummary?.orderSummary?.totalOrderAmount ?? totalAmount),
      discount: toNumber(
        paymentSummary?.orderSummary?.discount ??
          orderData?.billingDetail?.discount ??
          0
      ),
      totalRefunded: toNumber(totalRefunded),
      otherRefunded:
        refundSummary?.otherRefunded != null ? toNumber(refundSummary.otherRefunded) : null,
      platformLaundryShare,
      serviceFee: serviceFeeRevenue,
      revenueRampStep: commercialTerms?.revenueRampStep ?? null,
    });
    const {
      adminTotal,
      platformMinimumTopUp,
      discountOffPlatform,
      customerGross,
      discount,
      offBillRefunded,
      repricedRefunded,
      customerNet,
    } = split;
    const refunded = toNumber(totalRefunded);
    const cancelled = Number(orderData?.bookingStatusId) === 19;
    const kept = afterRefunds({
      shopTotal: agentTotal,
      adminTotal,
      takenFrom: refundSummary?.takenFrom,
      // The "fully refunded" flag also means "nothing more to refund": the refunds decide.
      fullyRefunded:
        Number(orderData?.bookingStatusId) === 21 ||
        (!refundSummary?.takenFrom && Boolean(refundSummary?.isFullyRefunded)),
      cancelled,
    });
    const billingStatus = String(
      paymentSummary?.billingPaymentStatus ??
        orderData?.billingDetail?.paymentStatus ??
        "pending"
    ).toLowerCase();

    return {
      agentCommissionPercent,
      platformCommissionPercent,
      commissionBase,
      agentLaundryShare,
      platformLaundryShare,
      promotionShopShare,
      driverTip,
      serviceFeeRevenue,
      agentTotal,
      adminTotal,
      platformMinimumTopUp,
      discountOffPlatform,
      customerGross,
      discount,
      refunded,
      offBillRefunded,
      repricedRefunded,
      customerNet,
      ...kept,
      cancelled,
      projected: !cancelled && billingStatus !== "paid",
    };
  }, [
    commercialTerms,
    paymentSummary,
    servicesAddedAmount,
    tipAmount,
    serviceChargeAmount,
    totalAmount,
    orderBillTotals,
    refundSummary,
    orderData?.paymentType,
    orderData?.bookingStatusId,
    orderData?.billingDetail?.discount,
    orderData?.billingDetail?.paymentStatus,
    totalRefunded,
  ]);
  const invoiceView = useMemo(
    () => buildInvoiceView(invoiceDetails, shopName),
    [invoiceDetails, shopName]
  );

  const handleOpenInvoiceModal = async () => {
    // Only the shop creates the invoice; until it saves a draft or a final
    // one, say why there is nothing to show instead of an empty invoice.
    if (!isInvoiceIssued(orderData)) {
      setInvoiceNotReady(invoiceNotReadyReason(orderData));
      return;
    }
    try {
      const response = await fetchInvoice(Number(bookingId)).unwrap();
      const details = mergeInvoiceDetailsFromResponse(response?.data);
      if (!details) {
        showError("Invoice details not found.");
        return;
      }
      setInvoiceDetails({
        ...details,
        couponRedemption:
          details.couponRedemption || orderData?.couponRedemption || null,
      });
      setInvoiceModal({ open: true, format: "receipt", previewOpen: false });
    } catch (err) {
      showError(err?.data?.message || "Failed to fetch invoice details.");
    }
  };

  const handleCloseInvoiceModal = () => {
    setInvoiceModal((prev) => ({ ...prev, open: false, previewOpen: false }));
  };

  const handlePrintInvoice = () => {
    if (!invoiceView) return;
    printHtmlDocument(invoicePrintHtml(invoiceView, invoiceModal.format));
  };

  const openContactModal = () => {
    if (!canCallCustomer) return;
    setContactModal("customer");
  };

  const openShopContactModal = () => {
    if (!canCallShop) return;
    setContactModal("shop");
  };

  const handleDirectCall = () => {
    if (!openTel(activeContact?.tel)) return;
    setContactModal(null);
  };

  const handleWhatsAppCall = () => {
    if (!openWhatsApp(activeContact?.whatsapp)) return;
    setContactModal(null);
  };

  const pickupPrimaryProof = pickupProofs[0] || {};
  const deliveryPrimaryProof = deliveryProofs[0] || {};
  const pickupProofTime = formatEventTimestamp(
    pickupPrimaryProof?.createdAt ||
      pickupPrimaryProof?.created_at ||
      orderData?.pickupCompletedAt
  );
  const deliveryProofTime = formatEventTimestamp(
    deliveryPrimaryProof?.createdAt ||
      deliveryPrimaryProof?.created_at ||
      orderData?.deliveryCompletedAt
  );

  const shopOwnerUserId =
    orderData?.shopOwnerUserId ?? orderData?.laundryShop?.userId ?? null;
  const formatStaffLabel = (user, assigneeId, shopHeldFlag) => {
    const id =
      assigneeId != null
        ? Number(assigneeId)
        : user?.id != null
          ? Number(user.id)
          : null;
    const ownerId = shopOwnerUserId != null ? Number(shopOwnerUserId) : null;
    if (
      shopHeldFlag === true ||
      id == null ||
      (ownerId != null && id === ownerId)
    ) {
      return "Shop owner";
    }
    if (!user) return "Unassigned";
    const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
    return name || "Assigned staff";
  };
  const personName = (u) => {
    if (!u) return null;
    const n = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
    return n || null;
  };

  const pickupDriverLabel = formatStaffLabel(
    orderData?.driver,
    orderData?.driverId,
    orderData?.isPickupShopHeld
  );
  const deliveryDriverLabel = formatStaffLabel(
    orderData?.deliveryDriver,
    orderData?.deliveryDriverId,
    orderData?.isDeliveryShopHeld
  );
  const pickupCompletedByLabel =
    orderData?.pickupCompletedByName ||
    personName(orderData?.pickupCompletedBy) ||
    null;
  const deliveryCompletedByLabel =
    orderData?.deliveryCompletedByName ||
    personName(orderData?.deliveryCompletedBy) ||
    null;

  const attemptRows = Array.isArray(orderData?.attempts) ? orderData.attempts : [];

  const formatAttemptFeeLabel = (attempt) => {
    const feeSymbol = resolveDisplayCurrency(attempt).symbol;
    if (attempt?.feeCharged) {
      return `Charged ${formatMoney(attempt?.feeAmount, feeSymbol, attempt?.feeCurrency)}`;
    }
    if (attempt?.feeWaived && attempt?.feeWaiveReason) {
      return `No fee · ${attempt.feeWaiveReason}`;
    }
    return "No fee";
  };

  const attemptActivityRows = attemptRows
    .filter((a) => String(a.status || "").toLowerCase() === "failed")
    .map((a) => {
      const type = String(a.attemptType || "attempt");
      const reason = a.failureReasonLabel || a.failureReason || "Reason not recorded";
      return {
        text: `${type} failed · ${reason} · ${formatAttemptFeeLabel(a)}`,
        time: formatDate(a.failedAt || a.updatedAt, "ddd DD MMM · HH:mm"),
        tone: "error",
      };
    });

  const assignmentActivityRows = (orderData?.assignmentEvents || []).map((ev) => {
    const action = String(ev.action || "").toLowerCase();
    const leg = String(ev.assignmentType || "leg");
    const source = ev.source ? ` (${ev.source})` : "";
    const from = personName(ev.fromUser);
    const to = personName(ev.toUser);
    let text = `${action || "event"} · ${leg}${source}`;
    if (action === "complete") {
      text = `${leg} completed by ${to || from || "staff"}${source}`;
    } else if (ev.source === "attempt_failed") {
      text = `${leg} failed — ${from || "the driver"} taken off, back with the shop until the customer picks a new time`;
    } else if (ev.source === "customer_moved") {
      text = `Customer changed the ${leg} time — ${from || "the driver"} taken off, back with the shop to assign again`;
    } else if (action === "unassign" || ev.source === "self_return") {
      text = `${from || "Staff"} returned ${leg} to shop owner${source}`;
    } else if (to) {
      text = `${leg} ${action || "assigned"} → ${to}${source}`;
    }
    return {
      text,
      time: formatDate(ev.createdAt, "ddd DD MMM · HH:mm"),
      tone: action === "complete" ? "completed" : "system",
    };
  });

  const paymentMethodActivityRows = paymentMethodEvents.map((ev) => {
    const from = String(ev.fromMethod || "").toLowerCase();
    const to = String(ev.toMethod || "").toLowerCase();
    const who = personName(ev.actedByUser);
    const reason = ev.reasonText || ev.reasonCode || "";
    const parts = [
      `Payment method ${from ? `${from} → ` : ""}${to || "changed"}`,
      reason,
      ev.note ? `“${ev.note}”` : "",
      who ? `by ${who}` : "",
    ].filter(Boolean);
    return {
      text: parts.join(" · "),
      time: formatDate(ev.createdAt, "ddd DD MMM · HH:mm"),
      tone: "system",
    };
  });

  const shopAssignmentActivityRows = shopAssignmentEvents.map((ev) => {
    const who = personName(ev.actedByUser);
    const source =
      ev.source === "agent_accept"
        ? "shop accept"
        : ev.source === "admin"
          ? "admin"
          : ev.source || "system";
    const fromName = ev.fromShopName;
    const toName = ev.toShopName || `Shop #${ev.toShopId}`;
    const text = fromName
      ? `Shop reassigned · ${fromName} → ${toName} (${source}${who ? ` · ${who}` : ""})`
      : `Shop assigned · ${toName} (${source}${who ? ` · ${who}` : ""})`;
    return {
      text,
      time: formatDate(ev.createdAt, "ddd DD MMM · HH:mm"),
      tone: fromName ? "system" : "completed",
    };
  });

  const activityRows = [
    ...attemptActivityRows,
    ...paymentMethodActivityRows,
    ...shopAssignmentActivityRows,
    ...assignmentActivityRows,
    {
      text: `Order ${statusBadge.label.toLowerCase()}`,
      time: orderData?.deliveryCompletedAt
        ? formatEventTimestamp(orderData.deliveryCompletedAt)
        : formatDateTime(
            orderData?.deliveryDate,
            orderData?.deliveryTimeFrom,
            orderData?.deliveryTimeTo
          ),
      tone: String(statusBadge.label || "").toLowerCase().includes("complete")
        ? "completed"
        : "system",
    },
    {
      text: `Items collected (${pickupItemsCount || 0})`,
      time: orderData?.pickupCompletedAt
        ? formatEventTimestamp(orderData.pickupCompletedAt)
        : formatDateTime(
            orderData?.collectionDate,
            orderData?.collectionTimeFrom,
            orderData?.collectionTimeTo
          ),
      tone: pickupItemsCount > 0 ? "completed" : "system",
    },
    {
      text: "Order placed",
      time: dayjs(orderData?.created_at || orderData?.createdAt).isValid()
        ? dayjs(orderData?.created_at || orderData?.createdAt).format(
            "ddd DD MMM · HH:mm"
          )
        : `Order #${orderData?.orderTrackId || orderData?.id}`,
      tone: "neutral",
    },
  ];

  if (isLoading) return <Delay />;

  if (!orderData) {
    return (
      <div>
        <PageHeader
          title="Order Details"
          description="No order data available"
          actions={
            <Button variant="secondary" onClick={() => navigate(-1)}>
              <TbChevronLeft size={18} />
              Back
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <>
    <div className={styles.page}>
      <PageHeader
        title={`Order #${orderData.orderTrackId || orderData.id}`}
        description="Order Management / Order details"
        actions={
          <>
            <Button
              variant="secondary"
              disabled={!orderId || orderId <= 1}
              onClick={() => navigate(`/orders/details/${orderId - 1}`)}
              aria-label="Previous order"
            >
              <TbChevronLeft size={18} />
            </Button>
            <Button
              variant="secondary"
              disabled={!orderId}
              onClick={() => navigate(`/orders/details/${orderId + 1}`)}
              aria-label="Next order"
            >
              <TbChevronRight size={18} />
            </Button>
            <Button
              variant="secondary"
              onClick={handleOpenInvoiceModal}
              disabled={isFetchingInvoice || !orderData}
            >
              {isFetchingInvoice ? "Loading..." : "View / Print Invoice"}
            </Button>
            {shopOwnerUserId ? <PrintTagsToShopButton bookingId={bookingId} /> : null}
            {canShowAdminAssign ? (
              <OrderAssignActionButton
                booking={orderData}
                size="medium"
                onClick={() => setAssignModalOpen(true)}
              />
            ) : null}
            {canCreate ? (
              <Button
                variant="secondary"
                onClick={() => setRefundModalOpen(true)}
                disabled={!canIssueMoreRefund}
                title={
                  canIssueMoreRefund
                    ? "Issue a customer refund"
                    : "Nothing left to refund on this order"
                }
              >
                {hasRefund && !canIssueMoreRefund
                  ? "Fully refunded"
                  : hasRefund
                    ? "Issue another refund"
                    : "Issue refund"}
              </Button>
            ) : null}
            {canUpdate ? (
              <Button onClick={() => navigate(`/orders/edit/${orderId}`)}>
                Edit Order
              </Button>
            ) : null}
          </>
        }
      />
      <div className={styles.grid}>
        <div className={styles.stack}>
          <OdCard>
            <div className={styles.toolbar}>
              <Badge tone={statusBadgeTone(orderData?.bookingStatus?.title)}>
                {statusBadge.label}
              </Badge>
              <span className={styles.freqPill}>
                {orderData.frequency || "Just Once"}
              </span>
              {paymentWaitingAdmin ? (
                <button
                  type="button"
                  onClick={() => navigate("/orders/payment-failures")}
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer" }}
                >
                  <Badge tone="danger">Payment hold — admin action</Badge>
                </button>
              ) : null}
              {hasRefund ? (
                <Badge tone="brand">
                  {isFullyRefunded ? "Refunded" : "Partial refund"}
                  {totalRefunded > 0
                    ? ` · ${formatMoney(totalRefunded, paymentCurrencySymbol)}`
                    : ""}
                </Badge>
              ) : null}
              {invoicePhase === INVOICE_PHASE.PENDING ||
              invoicePhase === INVOICE_PHASE.DRAFT ? (
                <Badge
                  tone={invoicePhase === INVOICE_PHASE.DRAFT ? "brand" : "warning"}
                >
                  Invoice {invoicePhaseLabel(invoicePhase).toLowerCase()}
                </Badge>
              ) : null}
              <div className={styles.toolbarActions}>
                <Select
                  value={selectedStatusId}
                  onChange={(value) => {
                    setCashCollected(false);
                    setFaultBy("");
                    setSelectedStatusId(String(value));
                  }}
                  disabled={!canUpdate || isUpdatingStatus || !orderStatusOptions.length}
                  placeholder="No status available"
                  options={orderStatusOptions.map((option) => ({
                    value: String(option.id),
                    label: option.title,
                  }))}
                />
                {canUpdate ? (
                  <Button
                    onClick={handleUpdateStatus}
                    disabled={
                      isUpdatingStatus || !statusDirty || !selectedStatusId || cashConfirmMissing || faultMissing
                    }
                    title={
                      cashConfirmMissing
                        ? "Tick \"Cash collected from the customer\" first"
                        : faultMissing
                          ? "Choose whose fault it is first"
                          : undefined
                    }
                  >
                    {isUpdatingStatus ? "Updating..." : "Update"}
                  </Button>
                ) : null}
                <OdInvoiceTotal
                  phase={invoicePhase}
                  amountLabel={formatMoney(totalAmount, paymentCurrencySymbol)}
                  hint={invoiceTotalHint}
                />
              </div>
            </div>
            {cashConfirm.required ? (
              <div style={{ marginTop: 12 }}>
                <CashCollectedConfirm
                  confirm={cashConfirm}
                  checked={cashCollected}
                  onChange={setCashCollected}
                  disabled={isUpdatingStatus}
                />
              </div>
            ) : null}
            {cancelFault.required ? (
              <div style={{ padding: "4px 20px 20px" }}>
                <RefundFaultChoice
                  fault={cancelFault}
                  value={faultBy}
                  onChange={setFaultBy}
                  symbol={paymentCurrencySymbol}
                  disabled={isUpdatingStatus}
                />
              </div>
            ) : null}
          </OdCard>

          <LiveTrackingCard
            key={bookingId}
            bookingId={bookingId}
            bookingStatusId={orderData?.bookingStatusId}
          />

          {/* Cancellation fee and whether it was collected. "Owed" = it could not be taken
              (card declined, no saved card, cash order) and still has to be collected. */}
          {orderData?.cancellationFee && Number(orderData.cancellationFee.feeAmount) > 0 ? (
            <OdCard>
              <div style={{ padding: 16 }}>
                <p style={{ margin: 0, fontWeight: 700, color: orderData.cancellationFee.feeStatus === "owed" ? "#B45309" : "#0F172A" }}>
                  Cancellation fee {formatMoney(orderData.cancellationFee.feeAmount, paymentCurrencySymbol)}
                  {orderData.cancellationFee.feeStatus === "owed" ? " — not collected" : ""}
                </p>
                <p style={{ margin: "6px 0 0", color: "var(--muted)", fontSize: 14 }}>
                  {{
                    charged: "Charged to the customer's card.",
                    retained: "Kept from what the customer paid at booking.",
                    owed: `${formatMoney(orderData.cancellationFee.feeOwed, paymentCurrencySymbol)} is still owed by the customer${orderData.cancellationFee.feeError ? ` (${orderData.cancellationFee.feeError})` : ""}.`,
                  }[orderData.cancellationFee.feeStatus] || ""}
                  {orderData.cancellationFee.feeStatus === "owed"
                    ? ` ${cancellationUnpaidFeeNote(orderData?.outstandingFees?.fromThisOrder)}`
                    : ""}
                </p>
              </div>
            </OdCard>
          ) : null}

          <OrderStorageFeeCard
            storageFee={paymentSummary?.storageFee}
            formatTotal={(amount) => formatMoney(amount, paymentCurrencySymbol)}
          />

          <OrderUnpaidFeesCard
            outstandingFees={orderData?.outstandingFees}
            formatTotal={(amount) => formatMoney(amount, paymentCurrencySymbol)}
            thisShopName={shopName}
            onChanged={refetchOrder}
          />

          <AutomaticRefundsCard bookingId={bookingId} onChanged={refetchOrder} />

          <LinkedTickets bookingId={bookingId} hideEmpty />

          {hasRefund ? (
            <OdCard>
              <div style={{ padding: 16 }}>
                <p style={{ margin: 0, fontWeight: 700, color: "#3730A3" }}>
                  {isFullyRefunded ? "Refund issued" : "Partial refund issued"}
                </p>
                <p style={{ margin: "6px 0 0", color: "#4338CA", fontSize: 14 }}>
                  {formatMoney(totalRefunded, paymentCurrencySymbol)} returned to the customer
                  {refundSummary?.latestChannel
                    ? ` via ${String(refundSummary.latestChannel)}`
                    : ""}
                  {refundSummary?.count > 1
                    ? ` · ${refundSummary.count} refunds`
                    : ""}
                  .
                </p>
                {refundSummary?.latestReason ||
                orderData?.refunds?.latest?.reason ? (
                  <p style={{ margin: "8px 0 0", fontSize: 13, color: "#4B5563" }}>
                    Reason:{" "}
                    {refundSummary?.latestReason ||
                      orderData?.refunds?.latest?.reason}
                  </p>
                ) : null}
                {Array.isArray(orderData?.refunds?.history) &&
                orderData.refunds.history.length > 1 ? (
                  <ul
                    style={{
                      margin: "10px 0 0",
                      paddingLeft: 18,
                      color: "#4B5563",
                      fontSize: 13,
                    }}
                  >
                    {orderData.refunds.history.map((item) => (
                      <li key={item.id}>
                        {formatMoney(item.amount, paymentCurrencySymbol)}
                        {item.reason ? ` — ${item.reason}` : ""}
                        {item.createdAt
                          ? ` · ${formatDate(item.createdAt, "DD MMM YYYY · HH:mm")}`
                          : ""}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </OdCard>
          ) : null}

          <OdCard>
            <OdSectionTitle>Collection & Delivery</OdSectionTitle>
            <div className="grid grid-cols-1 md:grid-cols-2" style={{ background: "#FCFDFE" }}>
              <div style={{ padding: 20, borderRight: "1px solid #E4E7EC", borderBottom: "none" }}>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <TbFileDescription size={16} color="#2563EB" />
                    <p style={{ margin: 0,  color: "#2563EB", fontWeight: 700, fontSize: 12, letterSpacing: "0.05em" }}>
                      COLLECTION
                    </p>
                  </div>
                  <div style={{ paddingLeft: 8.8, paddingRight: 8.8, paddingTop: 2.8, paddingBottom: 2.8, borderRadius: "999px", background: "#EFF6FF", border: "1px solid #BFDBFE" }}>
                    <p style={{ margin: 0, fontSize: 12, color: "#1D4ED8", fontWeight: 700 }}>
                      Pickup Window
                    </p>
                  </div>
                </div>
                <p style={{ margin: 0, fontFamily: "Switzer", fontWeight: 700, fontSize: 20, color: "#0F172A", lineHeight: 1.2 }}>
                  {toSlotTime(orderData.collectionTimeFrom) || "N/A"} -{" "}
                  {toSlotTime(orderData.collectionTimeTo) || "N/A"}
                </p>
                <p style={{ margin: 0, color: "var(--muted)",  fontSize: 12, marginTop: 4 }}>
                  {orderData.collectionDate
                    ? formatDate(orderData.collectionDate, "ddd DD MMM YYYY")
                    : "N/A"}
                </p>
                <div className={styles.proofGrid}>
                  <OdStatCell label="Items counted" value={pickupItemsDisplayCount || 0} warnZero />
                  <OdStatCell label="Bags" value={pickupBagsDisplayCount || 0} warnZero />
                </div>
                <div>
                  {pickupProofs.some((p) => p.note) && (
                    <div
                      style={{ marginTop: 8, padding: 9, background: "var(--warning-bg)", border: "1px solid #FDE68A", borderRadius: "var(--r-md)" }}
                    >
                      <p style={{ margin: 0, color: "#92400E",  fontSize: 11 }}>
                        Note: {pickupProofs.find((p) => p.note)?.note}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ padding: 20 }}>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <MdOutlineStore size={16} color="#059669" />
                    <p style={{ margin: 0,  color: "#059669", fontWeight: 700, fontSize: 12, letterSpacing: "0.05em" }}>
                      DELIVERY
                    </p>
                  </div>
                  <div style={{ paddingLeft: 8.8, paddingRight: 8.8, paddingTop: 2.8, paddingBottom: 2.8, borderRadius: "999px", background: "#ECFDF5", border: "1px solid #A7F3D0" }}>
                    <p style={{ margin: 0, fontSize: 12, color: "#047857", fontWeight: 700 }}>
                      Drop-off Window
                    </p>
                  </div>
                </div>
                <p style={{ margin: 0, fontFamily: "Switzer", fontWeight: 700, fontSize: 20, color: "#0F172A", lineHeight: 1.2 }}>
                  {toSlotTime(orderData.deliveryTimeFrom) || "N/A"} -{" "}
                  {toSlotTime(orderData.deliveryTimeTo) || "N/A"}
                </p>
                <p style={{ margin: 0, color: "var(--muted)",  fontSize: 12, marginTop: 4 }}>
                  {orderData.deliveryDate
                    ? formatDate(orderData.deliveryDate, "ddd DD MMM YYYY")
                    : "N/A"}
                </p>
                {showDeliveryCounts ? (
                  <div className={styles.proofGrid}>
                    <OdStatCell
                      label="Items counted"
                      value={deliveryItemsDisplayCount || 0}
                      warnZero
                    />
                    <OdStatCell
                      label="Bags"
                      value={deliveryBagsDisplayCount || 0}
                      warnZero
                    />
                  </div>
                ) : (
                  <p
                    style={{
                      margin: "12px 0 0",
                      fontSize: 12,
                      color: "var(--muted)",
                      lineHeight: 1.4,
                    }}
                  >
                    Items &amp; bags appear here once the order is out for delivery.
                  </p>
                )}
                <div>
                  {showDeliveryCounts &&
                    pickupItemsCount > 0 &&
                    deliveryItemsDisplayCount > 0 &&
                    pickupItemsCount > deliveryItemsDisplayCount && (
                    <div
                      style={{ marginTop: 8, padding: 9, background: "var(--danger-bg)", border: "1px solid #FECACA", borderRadius: "var(--r-md)" }}
                    >
                      <p style={{ margin: 0, color: "#B91C1C",  fontSize: 11 }}>
                        Delivery item count is lower than pickup count.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </OdCard>

          <div style={CARD}>
            <div className="flex items-center justify-between" style={{ ...SECTION_HEAD }}>
              <div className="flex items-center gap-1.5">
                <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#A78BFA" }} />
                <p style={{ margin: 0, color: "var(--muted)",  fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                  Proof of Collection & Delivery
                </p>
              </div>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: 12 }}>
                {orderData.collectionDate
                  ? formatDate(orderData.collectionDate, "ddd DD MMM")
                  : "N/A"}{" "}
                -{" "}
                {orderData.deliveryDate
                  ? formatDate(orderData.deliveryDate, "ddd DD MMM")
                  : "N/A"}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2">
              <div style={{ padding: 20, borderRight: "1px solid #E4E7EC", borderBottom: "none" }}>
                <p style={{ margin: 0,  color: "#2563EB", fontWeight: 700, fontSize: 12 }}>
                  PROOF OF PICKUP
                </p>
                <div className="grid grid-cols-3 gap-2 mt-2">
                  {pickupProofs.length ? (
                    pickupProofs.slice(0, 3).map((proof, idx) => (
                      <div key={proof.id || idx} className="aspect-square rounded-md overflow-hidden bg-[#F3F4F6]">
                        <img
                          src={joinMediaUrl(proof.imgUpload)}
                          alt={`pickup-${idx}`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ))
                  ) : (
                    <div
                      style={{ padding: 14,
                        gridColumn: "1 / -1",
                        textAlign: "left",
                        background: "var(--canvas)",
                        border: "1px dashed var(--line)",
                        borderRadius: "var(--r-lg)", }}
                    >
                      <p style={{ margin: 0, color: "var(--muted)",  fontSize: 11 }}>
                        No images attached
                      </p>
                    </div>
                  )}
                </div>
                <div className="space-y-0" style={{ marginTop: 16 }}>
                  <div className="flex items-center justify-between py-2" style={{ borderTop: "1px solid #F1F5F9" }}>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>Items Collected</p>
                    <p style={{ margin: 0, fontSize: 11, color: "#334155", fontWeight: 600 }}>
                      {pickupItemsDisplayCount || 0} items
                    </p>
                  </div>
                  <div className="flex items-center justify-between py-2" style={{ borderTop: "1px solid #F1F5F9" }}>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>Driver Signature</p>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B", fontStyle: "italic" }}>Not captured</p>
                  </div>
                  <div className="flex items-center justify-between py-2" style={{ borderTop: "1px solid #F1F5F9" }}>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>Customer Signature</p>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B", fontStyle: "italic" }}>Not captured</p>
                  </div>
                  <div className="flex items-center justify-between py-2" style={{ borderTop: "1px solid #F1F5F9" }}>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>Timestamp</p>
                    <p style={{ margin: 0, fontSize: 11, color: "#334155", fontWeight: 500 }}>{pickupProofTime}</p>
                  </div>
                </div>
                {pickupProofs.some((p) => p.note) && (
                  <div
                    style={{ marginTop: 12,
                      padding: 11,
                      background: "var(--warning-bg)",
                      border: "1px solid #FDE68A",
                      borderRadius: "var(--r-md)", }}
                  >
                    <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: "#D97706", textTransform: "uppercase", marginBottom: 4.8 }}>
                      Driver Note
                    </p>
                    <p style={{ margin: 0, fontSize: 13, color: "#334155" }}>
                      {pickupProofs.find((p) => p.note)?.note}
                    </p>
                  </div>
                )}
              </div>

              <div style={{ padding: 20 }}>
                <p style={{ margin: 0,  color: "#059669", fontWeight: 700, fontSize: 12 }}>
                  PROOF OF DELIVERY
                </p>
                <div className="grid grid-cols-3 gap-2 mt-2">
                  {deliveryProofs.length ? (
                    deliveryProofs.slice(0, 3).map((proof, idx) => (
                      <div key={proof.id || idx} className="aspect-square rounded-md overflow-hidden bg-[#F3F4F6]">
                        <img
                          src={joinMediaUrl(proof.imgUpload)}
                          alt={`delivery-${idx}`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ))
                  ) : (
                    <div
                      style={{ padding: 14,
                        gridColumn: "1 / -1",
                        textAlign: "left",
                        background: "var(--canvas)",
                        border: "1px dashed var(--line)",
                        borderRadius: "var(--r-lg)", }}
                    >
                      <p style={{ margin: 0, color: "var(--muted)",  fontSize: 11 }}>
                        No images available
                      </p>
                    </div>
                  )}
                </div>
                <div className="space-y-0" style={{ marginTop: 16 }}>
                  <div className="flex items-center justify-between py-2" style={{ borderTop: "1px solid #F1F5F9" }}>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>Items Delivered</p>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 11,
                        color: showDeliveryCounts
                          ? deliveryItemsDisplayCount > 0
                            ? "#334155"
                            : "#EF4444"
                          : "#94A3B8",
                        fontWeight: 600,
                      }}
                    >
                      {showDeliveryCounts
                        ? `${deliveryItemsDisplayCount || 0} items`
                        : "Pending delivery"}
                    </p>
                  </div>
                  <div className="flex items-center justify-between py-2" style={{ borderTop: "1px solid #F1F5F9" }}>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>Driver Signature</p>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B", fontStyle: "italic" }}>Not captured</p>
                  </div>
                  <div className="flex items-center justify-between py-2" style={{ borderTop: "1px solid #F1F5F9" }}>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>Customer Signature</p>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B", fontStyle: "italic" }}>Not captured</p>
                  </div>
                  <div className="flex items-center justify-between py-2" style={{ borderTop: "1px solid #F1F5F9" }}>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>Timestamp</p>
                    <p style={{ margin: 0, fontSize: 11, color: "#334155", fontWeight: 500 }}>{deliveryProofTime}</p>
                  </div>
                </div>
                {showDeliveryCounts && deliveryItemsCount > 0 && pickupItemsCount > deliveryItemsCount && (
                  <div
                    style={{ marginTop: 12,
                      padding: 11,
                      background: "var(--danger-bg)",
                      border: "1px solid #FECACA",
                      borderRadius: "var(--r-md)", }}
                  >
                    <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: "#EF4444", textTransform: "uppercase", marginBottom: 4.8 }}>
                      Alert
                    </p>
                    <p style={{ margin: 0, fontSize: 11, color: "#475569", lineHeight: 1.4 }}>
                      {deliveryItemsCount || 0} items recorded at delivery. Possible mismatch with
                      pickup count of {pickupItemsCount || 0}.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div style={CARD}>
            <div className="flex items-center justify-between" style={{ ...SECTION_HEAD }}>
              <div className="flex items-center gap-1.5">
                <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#34D399" }} />
                <p style={{ margin: 0, color: "var(--muted)",  fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                  Order Items
                </p>
              </div>
              <div style={{ paddingLeft: 11.2, paddingRight: 11.2, minHeight: 30, borderRadius: "6px", background: "#ECFDF3", border: "1px solid #86EFAC", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                <p style={{ margin: 0, color: "#15803D",  fontWeight: 700, fontSize: 11, lineHeight: 1.1, display: "flex", alignItems: "center" }}>
                  {selectedServiceGroups.length || 0} service(s)
                </p>
                <p style={{ margin: 0, color: "#15803D", fontWeight: 700, fontSize: 11, lineHeight: 1.1 }}>
                  {formatMoney(servicesAddedAmount, paymentCurrencySymbol)}
                </p>
              </div>
            </div>

            <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              {!selectedServiceGroups.length ? (
                <p style={{ margin: 0, color: "var(--muted)",  fontSize: 15, paddingTop: 4.8, paddingBottom: 4.8 }}>
                  {isLoadingItems ? "Loading items..." : "No selected order items available"}
                </p>
              ) : (
                <>
                  <div>
                    <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: "#64748B", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>
                      Select service
                    </p>
                    <div style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 4 }}>
                      {selectedServiceGroups.map((serviceGroup) => {
                        const active = String(serviceGroup.serviceId) === String(selectedItemsServiceIdResolved);
                        const imgUrl =
                          serviceGroup.items?.[0]?.serviceImage
                            ? joinMediaUrl(serviceGroup.items[0].serviceImage)
                            : "";
                        const initial = (serviceGroup.serviceName || "?").trim().charAt(0).toUpperCase();
                        return (
                          <button key={`svc-chip-${serviceGroup.serviceId}`} type="button" onClick={() => setSelectedItemsServiceId(serviceGroup.serviceId)} style={{ flex: "0 0 auto",
                              minWidth: 92,
                              maxWidth: 112,
                              paddingLeft: 10, paddingRight: 10,
                              paddingTop: 10, paddingBottom: 10,
                              borderRadius: "12px",
                              border: "none",
                              background: active ? "#EFF6FF" : "#F8FAFC",
                              cursor: "pointer", }}>
                            <div style={{ width: 48, height: 48, marginLeft: "auto", marginRight: "auto", marginBottom: 8, borderRadius: "10px", overflow: "hidden", background: "#EEF2FF", border: "1px solid #E2E8F0", display: "flex", alignItems: "center", justifyContent: "center" }}>
                              {imgUrl ? (
                                <img src={imgUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                              ) : (
                                <p style={{ margin: 0, fontSize: 15, color: "#64748B" }}>{initial}</p>
                              )}
                            </div>
                            <p style={{ margin: 0, fontSize: 12, fontWeight: 600, lineHeight: 1.25, color: active ? "#2563EB" : "#64748B" }}>
                              {serviceGroup.serviceName}
                            </p>
                            {serviceGroup.badgeText ? (
                              <div style={{ marginTop: 4, display: "flex", justifyContent: "center" }}>
                                <ServiceBadgePill label={serviceGroup.badgeText} size={10} />
                              </div>
                            ) : null}
                            <p style={{ margin: 0, marginTop: 2.8, fontSize: 11, color: "#475569" }}>
                              {serviceGroup.items.reduce((sum, item) => sum + (item.qty || 0), 0)} item(s)
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: "#64748B", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>
                      Category
                    </p>
                    <div style={{ display: "flex", gap: 18, overflowX: "auto", borderBottom: "1px solid #E5E7EB" }}>
                      <button type="button" onClick={() => setSelectedItemsCategoryKey("all")} style={{ paddingBottom: 8.8,
                          border: "none",
                          background: "transparent",
                          fontWeight: 700,
                          fontSize: 14,
                          color: selectedItemsCategoryKey === "all" ? "#2563EB" : "#64748B",
                          borderBottom: "2px solid",
                          borderBottomColor: selectedItemsCategoryKey === "all" ? "#2563EB" : "transparent",
                          marginBottom: "-1px",
                          cursor: "pointer", }}>
                        All
                      </button>
                      {categoryTabsForSelectedService.map((tab) => (
                        <button key={`cat-tab-${tab.key}`} type="button" onClick={() => setSelectedItemsCategoryKey(tab.key)} style={{ paddingBottom: 8.8,
                            border: "none",
                            background: "transparent",
                            whiteSpace: "nowrap",
                            fontWeight: 700,
                            fontSize: 14,
                            color: selectedItemsCategoryKey === tab.key ? "#2563EB" : "#64748B",
                            borderBottom: "2px solid",
                            borderBottomColor: selectedItemsCategoryKey === tab.key ? "#2563EB" : "transparent",
                            marginBottom: "-1px",
                            cursor: "pointer", }}>
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
                    <div style={{ width: 4, height: 22, background: "#2563EB", borderRadius: 4 }} />
                    <p style={{ margin: 0, fontWeight: 700, fontSize: 16, color: "#0F172A" }}>
                      {selectedItemsCategoryKey === "all" ? "Items" : selectedItemsCategoryKey}
                    </p>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 9.6 }}>
                    {visibleOrderItems.map((item) => {
                      const lineTotal = (item.qty || 0) * (item.unitPrice || 0);

                      // Flat customer booking row — no subCategory, zero price, no invoice lines.
                      // Show as a compact customer-notes card (like the agent app — no qty×price row).
                      const isCustomerNotesRow =
                        item.unitPrice === 0 &&
                        item.itemName === "Item" &&
                        (item.addOns || []).length === 0 &&
                        (item.repairItems || []).length === 0;

                      if (isCustomerNotesRow) {
                        const hasPrefs = (item.preferences || []).length > 0;
                        const hasNote = (item.instruction || "").trim().length > 0;
                        if (!hasPrefs && !hasNote) return null;
                        return (
                          <div key={`item-${item.id}`} style={{ border: "1px solid #DBEAFE", borderRadius: "12px", padding: "10px 14px", background: "#F0F7FF" }}>
                            <p style={{ margin: 0, marginBottom: 4, fontSize: 11, fontWeight: 700, color: "#2563EB", letterSpacing: 0.3, textTransform: "uppercase" }}>
                              Customer Preferences
                            </p>
                            {hasPrefs && (
                              <p style={{ margin: 0, fontSize: 12, color: "#334155", lineHeight: 1.5 }}>
                                {item.preferences.join(" · ")}
                              </p>
                            )}
                            {hasNote && (
                              <p style={{ margin: 0, marginTop: hasPrefs ? 4 : 0, fontSize: 12, color: "#475569", fontStyle: "italic" }}>
                                Note: {item.instruction}
                              </p>
                            )}
                          </div>
                        );
                      }

                      // Normal priced item row — matches agent app format.
                      const itemLabel = item.itemName && item.itemName !== "Item"
                        ? `${item.serviceName} - ${item.itemName}`
                        : item.serviceName;
                      return (
                        <div key={`item-${item.id}`} style={{ border: "1px solid #E5E7EB", borderRadius: "12px", padding: "12px 14px", background: "#fff" }}>

                          {/* Main row: qty label + price total */}
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600, color: "#0F172A", lineHeight: 1.4 }}>
                                {item.qty}x {itemLabel}
                              </p>
                              {item.unitPrice > 0 && (
                                <p style={{ margin: 0, marginTop: 2, fontSize: 12, color: "#64748B" }}>
                                  {formatMoney(item.unitPrice, paymentCurrencySymbol)} × {item.qty}
                                </p>
                              )}
                            </div>
                            <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "#0F172A", whiteSpace: "nowrap" }}>
                              {item.unitPrice > 0
                                ? formatMoney(lineTotal, paymentCurrencySymbol)
                                : <span style={{ color: "#94A3B8", fontWeight: 500, fontSize: 12 }}>—</span>}
                            </p>
                          </div>

                          {/* Add-ons */}
                          {(item.addOns || []).length > 0 && (
                            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                              {(item.addOns || []).map((ad, idx) => {
                                const adQty = Number(ad?.quantity || 1);
                                const adPrice = Number(ad?.price || 0);
                                const adTotal = adQty * adPrice;
                                return (
                                  <div key={`addon-${item.id}-${idx}`}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                                      <p style={{ margin: 0, fontSize: 13, color: "#0F172A", fontWeight: 500 }}>
                                        + {ad?.name || "Add-on"}
                                        {ad?.piecesLabel ? (
                                          <span style={{ color: "#64748B", fontWeight: 400 }}> · {ad.piecesLabel}</span>
                                        ) : null}
                                      </p>
                                      {adPrice > 0 && (
                                        <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#0F172A", whiteSpace: "nowrap" }}>
                                          {formatMoney(adTotal, paymentCurrencySymbol)}
                                        </p>
                                      )}
                                    </div>
                                    {adPrice > 0 && (
                                      <p style={{ margin: 0, fontSize: 11.5, color: "#64748B" }}>
                                        {formatMoney(adPrice, paymentCurrencySymbol)} × {adQty}
                                      </p>
                                    )}
                                    {ad?.instructions ? (
                                      <p style={{ margin: 0, marginTop: 2, fontSize: 11.5, color: "#4F46E5", fontStyle: "italic" }}>
                                        {ad.instructions}
                                      </p>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Preferences */}
                          {(item.preferences || []).length > 0 && (
                            <p style={{ margin: 0, marginTop: 6, fontSize: 11, color: "#64748B" }}>
                              Preferences: {item.preferences.join(", ")}
                            </p>
                          )}

                          {/* Repair items */}
                          {(item.repairItems || []).length > 0 && (
                            <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 4.8 }}>
                              {(item.repairItems || []).map((ri, rIdx) => {
                                const optionNames = (ri?.options || [])
                                  .map((o) => o?.optionName)
                                  .filter(Boolean)
                                  .join(", ");
                                const images = Array.isArray(ri?.images) ? ri.images : [];
                                return (
                                  <div key={`repair-${item.id}-${rIdx}`} style={{ padding: 8, borderRadius: "8px", background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                                    <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: "#0F172A" }}>
                                      {ri?.garmentName || "Garment"}
                                      {ri?.quantity > 1 ? ` ×${ri.quantity}` : ""}
                                    </p>
                                    {optionNames ? (
                                      <p style={{ margin: 0, fontSize: 11, color: "#475569", marginTop: 2 }}>
                                        {optionNames}
                                      </p>
                                    ) : null}
                                    {ri?.instruction ? (
                                      <p style={{ margin: 0, fontSize: 11, color: "#64748B", marginTop: 2, fontStyle: "italic" }}>
                                        {ri.instruction}
                                      </p>
                                    ) : null}
                                    {images.length > 0 ? (
                                      <div style={{ marginTop: 4.8, display: "flex", gap: 4.8, flexWrap: "wrap" }}>
                                        {images.map((img, ii) => {
                                          const path = img?.imageUrl || "";
                                          const src = joinMediaUrl(path);
                                          return (
                                            <img key={`ri-img-${rIdx}-${ii}`} src={src} alt="" style={{ width: 48, height: 48, objectFit: "cover", borderRadius: "6px", border: "1px solid #E2E8F0" }} />
                                          );
                                        })}
                                      </div>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {item.instruction ? (
                            <p style={{ margin: 0, marginTop: 4.4, fontSize: 11, color: "#64748B", fontStyle: "italic" }}>
                              Note: {item.instruction}
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div style={{ padding: 20, borderTop: "1px solid #E4E7EC", background: "#FCFCFD", display: "flex", flexDirection: "column", rowGap: 3.2 }}>
              <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                <div>
                  <p style={{ margin: 0, color: "#0F172A", fontSize: 14, fontWeight: 700 }}>
                    Services added
                  </p>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 11, marginTop: 2 }}>
                    Shop invoice. Agent{" "}
                    {Number(commercialTerms?.agentCommissionPercent || 80)}% /
                    platform{" "}
                    {Number(commercialTerms?.platformCommissionPercent || 20)}%
                    split uses this amount.
                  </p>
                </div>
                <p style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#0F172A" }}>
                  {formatMoney(servicesAddedAmount, paymentCurrencySymbol)}
                </p>
              </div>
              {orderBillTotals?.minimumTopUp > 0 ? (
              <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  Minimum order top-up
                </p>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  +{formatMoney(orderBillTotals.minimumTopUp, paymentCurrencySymbol)}
                </p>
              </div>
              ) : null}
              <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  Platform service fee
                </p>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  {formatMoney(serviceChargeAmount, paymentCurrencySymbol)}
                </p>
              </div>
              {deliveryFeeAmount > 0 ? (
              <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  Delivery Fee
                </p>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  {formatMoney(deliveryFeeAmount, paymentCurrencySymbol)}
                </p>
              </div>
              ) : null}
              {/* The invoice's promotion discount, so Total and Amount Due add up on screen.
                  Which promotions gave it is in the Promotions card below. */}
              {Number(earningsBreakdown?.discount) > 0 ? (
              <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  Promotion discount
                </p>
                <p style={{ margin: 0, color: "#065F46", fontSize: 14 }}>
                  −{formatMoney(earningsBreakdown.discount, paymentCurrencySymbol)}
                </p>
              </div>
              ) : null}
              {Number(tipAmount) > 0 ? (
              <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  Driver Tip
                </p>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  {formatMoney(tipAmount, paymentCurrencySymbol)}
                </p>
              </div>
              ) : null}
              {Number(extraTipAmount) > 0 ? (
                <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                    Extra tip (after delivery)
                  </p>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                    {formatMoney(extraTipAmount, paymentCurrencySymbol)}
                  </p>
                </div>
              ) : null}
              {paidAtBookingAmount > 0 ? (
                <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                    Paid at booking
                    {bookingSplitText ? (
                      <span style={{ display: "block", fontSize: 11, marginTop: 2 }}>{bookingSplitText}</span>
                    ) : null}
                  </p>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                    {formatMoney(paidAtBookingAmount, paymentCurrencySymbol)}
                  </p>
                </div>
              ) : null}
              {balanceCollectedAmount > 0 ? (
                <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                    {cancelledMoney ? "Paid on its own" : "Balance collected"}
                  </p>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                    {formatMoney(balanceCollectedAmount, paymentCurrencySymbol)}
                  </p>
                </div>
              ) : null}
              {toNumber(cancelledMoney?.refundedToCard) > 0 ? (
                <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                    Refunded to customer&apos;s card
                  </p>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                    −{formatMoney(cancelledMoney.refundedToCard, paymentCurrencySymbol)}
                  </p>
                </div>
              ) : null}
              <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  Payment Status
                </p>
                <Badge
                  tone={paymentBadgeTone(
                    paymentSummary?.billingPaymentStatus ?? orderData?.billingDetail?.paymentStatus
                  )}
                >
                  {paymentStatusBadge.label}
                </Badge>
              </div>
              <div className="flex items-center justify-between" style={{ paddingTop: 7.2, paddingBottom: 7.2 }}>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                  Amount Due
                </p>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 700,
                    color: invoiceGenerated
                      ? (amountDueNow > 0 ? "#B45309" : "#065F46")
                      : "#64748B", }}>
                  {invoiceGenerated
                    ? formatMoney(amountDueNow, paymentCurrencySymbol)
                    : "TBD"}
                </p>
              </div>
              {paymentSummary?.paymentStateLabel && !cancelledMoney ? (
                <div style={{ paddingTop: 4, paddingBottom: 4 }}>
                  <p style={{ margin: 0,  fontSize: 11, color: "#64748B" }}>
                    {paymentSummary.paymentStateLabel}
                  </p>
                </div>
              ) : null}
              <div className="flex items-center justify-between pt-2.5 mt-2.5" style={{ borderTop: "1px solid #E4E7EC" }}>
                <p style={{ margin: 0, fontFamily: "Switzer", fontWeight: 700 }}>
                  {invoiceGenerated ? "Total" : "Invoice"}
                </p>
                <p style={{ margin: 0, fontFamily: "Switzer", fontWeight: 700, color: invoiceGenerated ? "var(--accent)" : "#475569" }}>
                  {invoiceGenerated
                    ? formatMoney(orderTotal, paymentCurrencySymbol)
                    : invoicePhaseLabel(invoicePhase)}
                </p>
              </div>
            </div>
          </div>

          {/* ── Service Comparison: Customer Original vs Agent Invoice ─────── */}
          {(comparisonData || isLoadingComparison) && (
            <div style={CARD}>
              <div className="flex items-center justify-between" style={{ ...SECTION_HEAD }}>
                <div className="flex items-center gap-1.5">
                  <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#F59E0B" }} />
                  <p style={{ margin: 0, color: "var(--muted)",  fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                    Service Comparison
                  </p>
                  {comparisonData?.fallbackToLive && (
                    <p style={{ margin: 0,  fontSize: 12, color: "#9CA3AF", fontStyle: "italic", marginLeft: 8 }}>
                      (snapshot not yet available — showing current services)
                    </p>
                  )}
                </div>
                <div style={{ paddingLeft: 10.4, paddingRight: 10.4, minHeight: 22, borderRadius: "999px", background: "#FFFBEB", border: "1px solid #FDE68A", display: "inline-flex", alignItems: "center" }}>
                  <p style={{ margin: 0, fontSize: 12, color: "#B45309", fontWeight: 700 }}>Customer vs Agent</p>
                </div>
              </div>

              {isLoadingComparison ? (
                <div style={{ padding: 20 }}>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: 12 }}>Loading comparison...</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2">
                  {/* ── Customer Original ── */}
                  <div style={{ padding: 20, borderRight: "1px solid #E4E7EC" }}>
                    <div style={{ marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ width: 4, height: 18, background: "#F59E0B", borderRadius: 4 }} />
                      <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: "#92400E", letterSpacing: "0.06em", textTransform: "uppercase" }}>
                        Customer Selected
                      </p>
                    </div>
                    {comparisonData?.customerOriginal?.packing && (() => {
                      const packing = comparisonData.customerOriginal.packing;
                      const allInOne = packing.sameBagForAllServices !== false;
                      return (
                        <div style={{ marginBottom: 12, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                          <div style={{ paddingLeft: 8, paddingRight: 8, paddingTop: 2.4, paddingBottom: 2.4, borderRadius: "999px", background: "#FEF3C7", border: "1px solid #FDE68A" }}>
                            <p style={{ margin: 0, fontSize: 12, color: "#92400E", fontWeight: 700 }}>
                              {allInOne ? "All in one bag" : "One bag per service"}
                            </p>
                          </div>
                          {packing.totalBags != null && (
                            <div style={{ paddingLeft: 8, paddingRight: 8, paddingTop: 2.4, paddingBottom: 2.4, borderRadius: "999px", background: "#FFFBEB", border: "1px solid #FDE68A" }}>
                              <p style={{ margin: 0, fontSize: 12, color: "#92400E", fontWeight: 600 }}>
                                Bags: <b>{packing.totalBags}</b>
                              </p>
                            </div>
                          )}
                          {packing.totalItems != null && (
                            <div style={{ paddingLeft: 8, paddingRight: 8, paddingTop: 2.4, paddingBottom: 2.4, borderRadius: "999px", background: "#FFFBEB", border: "1px solid #FDE68A" }}>
                              <p style={{ margin: 0, fontSize: 12, color: "#92400E", fontWeight: 600 }}>
                                Items: <b>{packing.totalItems}</b>
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {(!comparisonData?.customerOriginal?.services?.length) ? (
                      <p style={{ margin: 0, color: "var(--muted)",  fontSize: 12 }}>No snapshot available</p>
                    ) : (() => {
                      const groups = {};
                      (comparisonData.customerOriginal.services || []).forEach((svc) => {
                        const heading = svc.service?.name || "Other";
                        if (!groups[heading]) groups[heading] = [];
                        groups[heading].push(svc);
                      });
                      const entries = Object.entries(groups);
                      const visible = customerCompareExpanded ? entries : entries.slice(0, 2);
                      const hidden = Math.max(0, entries.length - visible.length);
                      return (
                        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                          {visible.map(([heading, items]) => (
                            <div key={heading}>
                              <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: "#92400E", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6, borderBottom: "1px solid #FDE68A", paddingBottom: 3.2 }}>
                                {heading}
                              </p>
                              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {items.map((svc, idx) => (
                                  <div key={`orig-${svc.id || idx}`} style={{ border: "1px solid #FDE68A", borderRadius: "10px", padding: 11.2, background: "#FFFBEB" }}>
                                    <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#0F172A" }}>
                                      {svc.subCategory?.name || svc.category?.name || "Item"}
                                    </p>
                                    <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                                      {svc.items != null && (
                                        <p style={{ margin: 0, fontSize: 11, color: "#475569" }}>Qty: <b>{svc.items}</b></p>
                                      )}
                                      {Number(svc.bags) > 0 &&
                                        comparisonData?.customerOriginal?.packing?.sameBagForAllServices === false && (
                                        <p style={{ margin: 0, fontSize: 11, color: "#475569" }}>Bags: <b>{svc.bags}</b></p>
                                      )}
                                      {svc.categoryPrice != null && (
                                        <p style={{ margin: 0, fontSize: 11, color: "#475569" }}>{formatMoney(svc.categoryPrice, paymentCurrencySymbol)}/pc</p>
                                      )}
                                    </div>
                                    {(svc.preferences || []).length > 0 && (
                                      <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 4 }}>
                                        {svc.preferences.map((pref, pi) => (
                                          <div key={pi} style={{ paddingLeft: 8, paddingRight: 8, paddingTop: 2.4, paddingBottom: 2.4, borderRadius: "999px", background: "#FEF3C7", border: "1px solid #FDE68A" }}>
                                            <p style={{ margin: 0, fontSize: 12, color: "#92400E", fontWeight: 600 }}>
                                              {pref.preferenceType?.name && `${pref.preferenceType.name}: `}{pref.preferenceValue?.value || "—"}
                                            </p>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                    {svc.serviceInstruction && (
                                      <p style={{ margin: 0, marginTop: 4, fontSize: 11, color: "#6B7280", fontStyle: "italic" }}>
                                        Note: {svc.serviceInstruction}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                          <OdMoreCategories
                            hidden={hidden}
                            onExpand={() => setCustomerCompareExpanded(true)}
                          />
                          {(comparisonData.customerOriginal.bookingPreferences || []).length > 0 && (
                            <div>
                              <p style={{ margin: 0, fontSize: 12, color: "#92400E", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>
                                Booking Preferences
                              </p>
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                {comparisonData.customerOriginal.bookingPreferences.map((pref, pi) => (
                                  <div key={pi} style={{ paddingLeft: 8, paddingRight: 8, paddingTop: 2.4, paddingBottom: 2.4, borderRadius: "999px", background: "#FEF3C7", border: "1px solid #FDE68A" }}>
                                    <p style={{ margin: 0, fontSize: 12, color: "#92400E", fontWeight: 600 }}>
                                      {pref.preferenceType?.name && `${pref.preferenceType.name}: `}{pref.preferenceValue?.value || "—"}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* ── Agent Invoice ── */}
                  <div style={{ padding: 20 }}>
                    <div style={{ marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ width: 4, height: 18, background: "#000099", borderRadius: 4 }} />
                      <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: "#000099", letterSpacing: "0.06em", textTransform: "uppercase" }}>
                        Agent Invoice
                      </p>
                    </div>
                    {(!comparisonData?.agentInvoice?.services?.length) ? (
                      <OdEmptyInvoice invoiceGenerated={comparisonData?.invoiceGenerated} />
                    ) : (() => {
                      const groups = {};
                      expandAgentInvoiceServices(comparisonData.agentInvoice.services).forEach((svc) => {
                        const heading = svc.service?.name || "Other";
                        if (!groups[heading]) groups[heading] = [];
                        groups[heading].push(svc);
                      });
                      return (
                        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                          {Object.entries(groups).map(([heading, items]) => (
                            <div key={heading}>
                              <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: "#000099", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6, borderBottom: "1px solid #C7D2FE", paddingBottom: 3.2 }}>
                                {heading}
                              </p>
                              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {items.map((svc, idx) => (
                                  <div key={`agent-${svc.id || idx}`} style={{ border: "1px solid #C7D2FE", borderRadius: "10px", padding: 11.2, background: "#EEF2FF" }}>
                                    <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#0F172A" }}>
                                      {svc.subCategory?.name || svc.category?.name || "Item"}
                                    </p>
                                    <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                                      {svc.items != null && (
                                        <p style={{ margin: 0, fontSize: 11, color: "#475569" }}>Qty: <b>{svc.items}</b></p>
                                      )}
                                      {svc.categoryPrice != null && (
                                        <p style={{ margin: 0, fontSize: 11, color: "#475569" }}>{formatMoney(svc.categoryPrice, paymentCurrencySymbol)}/pc</p>
                                      )}
                                    </div>
                                    {(svc.addOns || []).length > 0 && (
                                      <div style={{ marginTop: 4 }}>
                                        {svc.addOns.map((ad, ai) => (
                                          <div key={ai} style={{ marginTop: ai === 0 ? 0 : 4 }}>
                                            <p style={{ margin: 0, fontSize: 11, color: "#475569" }}>
                                              + {ad.items || 1}x {ad.addOnService?.name || ad.name || "Add-on"}{piecesLabel(ad.pieces) ? ` · ${piecesLabel(ad.pieces)}` : ""} ({formatMoney(ad.price, paymentCurrencySymbol)})
                                            </p>
                                            {(ad.instructions || ad.instruction) ? (
                                              <p style={{ margin: 0, marginTop: 2, fontSize: 11, color: "#4F46E5", fontStyle: "italic" }}>
                                                {ad.instructions || ad.instruction}
                                              </p>
                                            ) : null}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                    {(svc.selectedServicePreferences || []).length > 0 && (
                                      <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 4 }}>
                                        {svc.selectedServicePreferences.map((pref, pi) => (
                                          <div key={pi} style={{ paddingLeft: 8, paddingRight: 8, paddingTop: 2.4, paddingBottom: 2.4, borderRadius: "999px", background: "#E0E7FF", border: "1px solid #C7D2FE" }}>
                                            <p style={{ margin: 0, fontSize: 12, color: "#3730A3", fontWeight: 600 }}>
                                              {pref.preferenceType?.name && `${pref.preferenceType.name}: `}{pref.preferenceValue?.value || "—"}
                                            </p>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                    {svc.serviceInstruction && (
                                      <p style={{ margin: 0, marginTop: 4, fontSize: 11, color: "#6B7280", fontStyle: "italic" }}>
                                        Note: {svc.serviceInstruction}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className={styles.stack}>
          <CollapsibleCard title="Customer" storageKey="customer" icon="customer" summary={customerFullName || undefined}>
            <div className={styles.railPad}>
              {orderData?.customer ? (
                <>
                  {/* Returning-customer signal scoped to THE SHOP HANDLING THIS
                      ORDER (the assigned / accepting shop shown below), so the
                      admin can tell at a glance whether this customer is a
                      repeat at this specific shop. Cross-shop noise is
                      intentionally kept out of the order view. */}
                  {(() => {
                    const stat = customerShopStat({
                      completed: orderData.customerOrdersAtShop,
                      total: orderData.customerTotalOrdersAtShop,
                      isReturning: orderData.isReturningCustomerAtShop,
                    });
                    if (!stat) {
                      return (
                        <div style={{ marginBottom: 4 }}>
                          <Badge tone="neutral">First order at this shop</Badge>
                        </div>
                      );
                    }
                    return (
                      <div style={{ marginBottom: 4 }}>
                        <Badge tone={stat.tone}>
                          {stat.isReturning ? "Returning customer · " : ""}
                          {stat.count} at this shop
                        </Badge>
                      </div>
                    );
                  })()}
                  <div className={styles.railRows}>
                    <OdMetaRow
                      label="Name"
                      value={
                        customerFullName || "—"
                      }
                      valueTo={customerDetailsPath(orderData.customer.id)}
                    />
                    <OdMetaRow label="Email" value={orderData.customer.email || "—"} />
                    <OdMetaRow label="Phone" value={customerPhone || "—"} />
                  </div>
                  <div className={styles.railActions}>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={openContactModal}
                      disabled={!canCallCustomer}
                    >
                      Call customer
                    </Button>
                  </div>
                </>
              ) : (
                <p className={styles.railEmpty}>No customer linked</p>
              )}
            </div>
          </CollapsibleCard>

          <CollapsibleCard title="Shop" storageKey="shop" icon="shop" summary={orderData?.laundryShop ? shopName : "Not assigned"}>
            <div style={{ padding: 20 }}>
              {orderData?.laundryShop ? (
                <>
                  {/* Header: shop name + at-a-glance status */}
                  <div style={{ marginBottom: 10 }}>
                    <Link
                      to={shopDetailsPath(shopBusinessInfoId) || "#"}
                      className={styles.railName}
                    >
                      {shopName || "Not assigned"}
                    </Link>
                    <div className={styles.railBadges}>
                      <Badge tone={shopAgentActive ? "success" : "danger"}>
                        {shopAgentActive ? "Active" : "Blocked"}
                      </Badge>
                      {shopApprovalLabel ? (
                        <Badge tone={shopApprovalTone}>{shopApprovalLabel}</Badge>
                      ) : null}
                      <Badge tone={shopPayoutConnected ? "success" : "warning"}>
                        {shopPayoutConnected ? "Payouts connected" : "Payouts not set up"}
                      </Badge>
                    </div>
                  </div>

                  <div className={styles.railRows}>
                    <OdMetaRow label="Agent" value={shopAgentName || "—"} />
                    <OdMetaRow label="Email" value={shopEmail || "—"} />
                    <OdMetaRow label="Phone" value={shopPhone || "—"} />
                    <OdMetaRow label="Address" value={shopAddress || "—"} />
                    <OdMetaRow label="Zone" value={shopZoneName || "—"} />
                    {shopAssignmentTrack?.originalShopName ? (
                      <OdMetaRow
                        label="Originally assigned"
                        value={shopAssignmentTrack.originalShopName}
                      />
                    ) : null}
                    {shopAssignmentTrack?.reassignCount > 0 ? (
                      <OdMetaRow
                        label="Reassigned to"
                        value={`${shopAssignmentTrack.currentShopName || shopName || "—"} (${shopAssignmentTrack.reassignCount} change${shopAssignmentTrack.reassignCount === 1 ? "" : "s"})`}
                      />
                    ) : null}
                    {shopServicesOffered ? (
                      <OdMetaRow label="Services offered" value={shopServicesOffered} />
                    ) : null}
                    <OdMetaRow label="Frequency" value={orderData?.frequency || "Just Once"} />
                  </div>

                  {shopAssignmentEvents.length > 0 ? (
                    <div>
                      <p className={styles.railSubhead}>Shop assignment track</p>
                      <div className={styles.railTrack}>
                        {shopAssignmentEvents.map((ev) => (
                          <div key={ev.id} className={styles.railTrackItem}>
                            {ev.fromShopName
                              ? `${ev.fromShopName} → ${ev.toShopName}`
                              : `Assigned · ${ev.toShopName}`}
                            <span className={styles.railTrackMeta}>
                              {" "}
                              · {formatDate(ev.createdAt, "DD MMM YYYY, HH:mm")}
                              {ev.source === "agent_accept"
                                ? " · shop accept"
                                : ev.source === "admin"
                                  ? " · admin"
                                  : ""}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className={styles.railActions}>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={openShopContactModal}
                      disabled={!canCallShop}
                    >
                      Call shop
                    </Button>
                    {shopBusinessInfoId ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => navigate(shopDetailsPath(shopBusinessInfoId))}
                      >
                        View shop profile
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <div className={styles.railRows}>
                  <OdMetaRow label="Shop Name" value="Not assigned" />
                  <OdMetaRow label="Frequency" value={orderData?.frequency || "Just Once"} />
                </div>
              )}
            </div>
          </CollapsibleCard>

          {onHoldActive ? onHoldCard : null}

          <CollapsibleCard title="Recurring" storageKey="recurring" icon="recurring" summary={hasRecurringPlan ? (orderData?.frequency || "Recurring") : "Just once"}>
            <div className={styles.railPad}>
              {hasRecurringPlan ? (
                <RecurringSeriesPanel
                  orderId={orderData?.id || id}
                  currencySymbol={paymentCurrencySymbol}
                />
              ) : null}
              <OdMetaRow
                label="Plan"
                value={hasRecurringPlan ? (orderData?.frequency || "Recurring") : "Just Once"}
              />
              <OdMetaRow
                label="Plan status"
                value={
                  recurringPlan?.status
                    ? String(recurringPlan.status).charAt(0).toUpperCase() +
                      String(recurringPlan.status).slice(1)
                    : hasRecurringPlan
                      ? "—"
                      : "N/A"
                }
              />
              {recurringPlan?.paymentType ? (
                <OdMetaRow
                  label="Pays by"
                  value={String(recurringPlan.paymentType).toLowerCase() === "cash" ? "Cash" : "Card"}
                />
              ) : null}
              {recurringPlan?.pausedForUnpaidFees ? (
                <div style={{ padding: 10, borderRadius: 6, background: "#FFFBEB", border: "1px solid #FDE68A" }}>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#92400E" }}>
                    Paused for unpaid fees
                  </p>
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "#92400E" }}>
                    {recurringPlan.unpaidFees?.message ||
                      "The customer has unpaid fees, so cash orders are blocked."}
                  </p>
                </div>
              ) : null}
              <OdMetaRow
                label="Next run"
                value={
                  recurringPlan?.nextRunAt
                    ? formatDate(recurringPlan.nextRunAt, "DD MMM YYYY HH:mm")
                    : "—"
                }
              />
              <OdMetaRow
                label="Auto-created"
                value={isRecurringAutoCreated ? "Yes" : "No"}
              />
              <OdMetaRow
                label="Cycle Date"
                value={recurringCycleDate ? formatDate(recurringCycleDate, "DD MMM YYYY") : "—"}
              />
              <OdMetaRow
                label="Source Order"
                value={recurringSourceBookingId ? `#${recurringSourceBookingId}` : "—"}
                valueTo={
                  recurringSourceBookingId
                    ? `/orders/details/${recurringSourceBookingId}`
                    : undefined
                }
              />
              <OdMetaRow
                label="Next Order"
                value={recurringNextBookingId ? `#${recurringNextBookingId}` : "—"}
                valueTo={
                  recurringNextBookingId
                    ? `/orders/details/${recurringNextBookingId}`
                    : undefined
                }
              />
              {canCreate && recurringPlan &&
                (recurringPlan.canPause ||
                  recurringPlan.canResume ||
                  recurringPlan.pausedForUnpaidFees ||
                  recurringPlan.canCancel) && (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 8,
                      paddingTop: 8,
                      borderTop: "1px solid #E5E7EB",
                    }}
                  >
                    {recurringPlan.canPause ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={isUpdatingRecurring}
                        onClick={() => handleRecurringPlanAction("pause")}
                      >
                        Pause (temp off)
                      </Button>
                    ) : null}
                    {recurringPlan.canResume &&
                    !(recurringPlan.pausedForUnpaidFees && recurringPlan.canResumeWithCash === false) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={isUpdatingRecurring}
                        onClick={() => handleRecurringPlanAction("resume")}
                      >
                        Resume
                      </Button>
                    ) : null}
                    {recurringPlan.pausedForUnpaidFees ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={isUpdatingRecurring}
                        onClick={() => handleRecurringPlanAction("resume", "card")}
                      >
                        Resume with card
                      </Button>
                    ) : null}
                    {recurringPlan.canCancel ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={isUpdatingRecurring}
                        onClick={() => handleRecurringPlanAction("cancel")}
                      >
                        Turn off / Cancel
                      </Button>
                    ) : null}
                  </div>
                )}
            </div>
          </CollapsibleCard>

          <CollapsibleCard
            title="Payment"
            storageKey="payment"
            icon="payment"
            plainRows
            summary={invoiceGenerated ? `${paymentMethodDisplay} · Due ${formatMoney(amountDueNow, paymentCurrencySymbol)}` : "Invoice not ready yet"}
          >
            <div className={styles.railPad}>
              <div className={`${styles.due} ${invoiceGenerated && amountDueNow > 0 ? styles.dueWarn : styles.dueOk}`}>
                <p className={styles.dueLabel}>Amount due</p>
                <p className={styles.dueValue}>
                  {invoiceGenerated
                    ? formatMoney(amountDueNow, paymentCurrencySymbol)
                    : "TBD"}
                </p>
              </div>
              {invoiceGenerated ? <CustomerBill bill={paymentSummary?.bill} /> : null}
              <ReturnedItemsBreakdown items={onHoldItems} currencySymbol={paymentCurrencySymbol} />
              <div className="flex items-center" style={{ gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <OdMetaRow label="Method" value={paymentMethodDisplay} />
                </div>
                {canUpdate && canChangePaymentMethod ? (
                  <button
                    type="button"
                    onClick={() => setPaymentMethodModalOpen(true)}
                    title="Change how the balance is collected (card / cash)"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      flexShrink: 0,
                      padding: "6px 12px",
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: "#4338CA",
                      background: "#EEF2FF",
                      border: "1px solid #C7D2FE",
                      borderRadius: 999,
                      cursor: "pointer",
                      lineHeight: 1,
                    }}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d="M17 3l4 4-4 4" />
                      <path d="M21 7H7" />
                      <path d="M7 21l-4-4 4-4" />
                      <path d="M3 17h14" />
                    </svg>
                    Switch to {effectivePaymentMethod === "cash" ? "card" : "cash"}
                  </button>
                ) : null}
              </div>
              <OdMetaRow
                label="Services added"
                value={formatMoney(servicesAddedAmount, paymentCurrencySymbol)}
              />
              {hasRefund ? (
                <OdMetaRow
                  label={
                    isFullyRefunded ? "Refunded" : "Refunded so far"
                  }
                  value={`−${formatMoney(totalRefunded, paymentCurrencySymbol)}`}
                />
              ) : null}
              {hasRefund && refundSummary?.latestReason ? (
                <OdMetaRow
                  label="Refund reason"
                  value={refundSummary.latestReason}
                />
              ) : null}
              <p style={{ margin: 0, fontSize: 11, color: "#64748B" }}>
                Shop invoice. Agent {Number(commercialTerms?.agentCommissionPercent || 80)}%
                / platform {Number(commercialTerms?.platformCommissionPercent || 20)}%
                is calculated from this.
              </p>
              {Number(commercialTerms?.revenueRampStep) >= 1 &&
              Number(commercialTerms?.revenueRampStep) <= 3 ? (
                <p style={{ margin: 0, fontSize: 11, color: "#64748B" }}>
                  New-shop ramp, order {Number(commercialTerms.revenueRampStep)} of this shop.
                  {Number(commercialTerms.revenueRampStep) === 1
                    ? " 100% of laundry after discount goes to admin."
                    : Number(commercialTerms.revenueRampStep) === 2
                      ? " 50% admin and 50% shop, after discount."
                      : " 100% of laundry after discount goes to the shop."}{" "}
                  The 4th order onward uses normal zone commission.
                </p>
              ) : null}
              {commercialTerms ? (
                <>
                  <OdMetaRow label="Applied rates" value={appliedRatesLabel} />
                  {commercialTerms.lockedAt ? (
                    <OdMetaRow
                      label="Locked at"
                      value={formatDate(commercialTerms.lockedAt, "DD MMM YYYY · HH:mm")}
                    />
                  ) : null}
                  <OdMetaRow
                    label="Zone minimum"
                    value={formatMoney(
                      commercialTerms.zoneMinimumAmount,
                      paymentCurrencySymbol
                    )}
                  />
                  <OdMetaRow
                    label="Platform service fee"
                    value={formatMoney(
                      commercialTerms.serviceCharge,
                      paymentCurrencySymbol
                    )}
                  />
                  <p style={{ margin: 0, fontSize: 11, color: "#64748B" }}>
                    Service fee is platform / admin revenue. It is not included in shop net.
                  </p>
                  <OdMetaRow
                    label="Agent commission"
                    value={`${Number(commercialTerms.agentCommissionPercent || 0)}% (${formatMoney(
                      commercialTerms.agentCommissionAmount,
                      paymentCurrencySymbol
                    )})`}
                  />
                  <OdMetaRow
                    label="Platform commission"
                    value={`${Number(commercialTerms.platformCommissionPercent || 0)}% (${formatMoney(
                      commercialTerms.platformCommissionAmount,
                      paymentCurrencySymbol
                    )})`}
                  />
                  {Number(commercialTerms.promotionDiscount) > 0 ? (
                    <>
                      <OdMetaRow
                        label="Promotion discount"
                        value={formatMoney(commercialTerms.promotionDiscount, paymentCurrencySymbol)}
                      />
                      <OdMetaRow
                        label="Paid by shop"
                        value={`${Number(commercialTerms.promotionShopSharePercent || 0)}% (${formatMoney(
                          commercialTerms.promotionShopShare,
                          paymentCurrencySymbol
                        )})`}
                      />
                      <OdMetaRow
                        label="Paid by platform"
                        value={formatMoney(commercialTerms.promotionPlatformShare, paymentCurrencySymbol)}
                      />
                      <p style={{ margin: 0, fontSize: 11, color: "#64748B" }}>
                        {[1, 2, 3].includes(Number(commercialTerms.revenueRampStep))
                          ? "New-shop ramp order: the discount is already shared through the commission base."
                          : "The shop's part is taken off its commission above (Runtime checks → Promotions)."}
                      </p>
                    </>
                  ) : null}
                  {commercialTerms.differsFromLiveZone ? (
                    <p style={{ margin: 0, fontSize: 11, color: "#64748B" }}>
                      Current zone is now{" "}
                      {formatMoney(
                        commercialTerms.liveZone?.zoneMinimumAmount,
                        paymentCurrencySymbol
                      )}{" "}
                      min, {Number(commercialTerms.liveZone?.agentCommissionPercent || 0)}%
                      agent — this order still uses the frozen rates.
                    </p>
                  ) : null}
                </>
              ) : null}
              <div className={styles.earningsWrap}>
                <div>
                  <p className={styles.earningsTitle}>Who earns what (this order)</p>
                  <p className={styles.earningsSubtitle}>
                    {earningsBreakdown.cancelled
                      ? "Order cancelled: nobody earns from the laundry. A customer fee, if any, is listed below."
                      : earningsBreakdown.projected
                      ? "Projected split from current invoice terms."
                      : "Final split from paid invoice terms."}
                  </p>
                </div>
                <div className={styles.earningsTotals}>
                  <div className={`${styles.earningsTotalCard} ${styles.earningsTotalCardAgent}`}>
                    <p className={styles.earningsTotalLabel}>Shop / Agent total</p>
                    <p className={styles.earningsTotalValue}>
                      {formatMoney(earningsBreakdown.shopKeeps, paymentCurrencySymbol)}
                    </p>
                  </div>
                  <div className={`${styles.earningsTotalCard} ${styles.earningsTotalCardAdmin}`}>
                    <p className={styles.earningsTotalLabel}>Admin / Platform total</p>
                    <p className={styles.earningsTotalValue}>
                      {formatMoney(earningsBreakdown.adminKeeps, paymentCurrencySymbol)}
                    </p>
                  </div>
                </div>

                {earningsBreakdown.cancelled ? null : (
                <>
                <div className={styles.earningsBlock}>
                  <p className={styles.earningsBlockTitle}>Shop / Agent amount includes</p>
                  <div className={styles.earningsRow}>
                    <span>
                      Laundry share ({earningsBreakdown.agentCommissionPercent}% of{" "}
                      {formatMoney(earningsBreakdown.commissionBase, paymentCurrencySymbol)})
                    </span>
                    <strong>
                      {formatMoney(earningsBreakdown.agentLaundryShare + earningsBreakdown.promotionShopShare, paymentCurrencySymbol)}
                    </strong>
                  </div>
                  {earningsBreakdown.promotionShopShare > 0 ? (
                    <div className={styles.earningsRow}>
                      <span>Promotion discount paid by shop</span>
                      <strong>
                        −{formatMoney(earningsBreakdown.promotionShopShare, paymentCurrencySymbol)}
                      </strong>
                    </div>
                  ) : null}
                  <div className={styles.earningsRow}>
                    <span>Driver tip</span>
                    <strong>
                      {formatMoney(earningsBreakdown.driverTip, paymentCurrencySymbol)}
                    </strong>
                  </div>
                  {earningsBreakdown.shopRefunded > 0 ? (
                    <div className={styles.earningsRow}>
                      <span>Refunded to the customer from the shop&apos;s share</span>
                      <strong>
                        −{formatMoney(earningsBreakdown.shopRefunded, paymentCurrencySymbol)}
                      </strong>
                    </div>
                  ) : null}
                  <div className={`${styles.earningsRow} ${styles.earningsRowStrong}`}>
                    <span>Shop / Agent total</span>
                    <strong>
                      {formatMoney(earningsBreakdown.shopKeeps, paymentCurrencySymbol)}
                    </strong>
                  </div>
                </div>

                <div className={styles.earningsBlock}>
                  <p className={styles.earningsBlockTitle}>Admin / Platform amount includes</p>
                  <div className={styles.earningsRow}>
                    <span>
                      Platform commission ({earningsBreakdown.platformCommissionPercent}% of{" "}
                      {formatMoney(earningsBreakdown.commissionBase, paymentCurrencySymbol)})
                    </span>
                    <strong>
                      {formatMoney(earningsBreakdown.platformLaundryShare - earningsBreakdown.promotionShopShare, paymentCurrencySymbol)}
                    </strong>
                  </div>
                  {earningsBreakdown.promotionShopShare > 0 ? (
                    <div className={styles.earningsRow}>
                      <span>Promotion discount paid by shop</span>
                      <strong>
                        +{formatMoney(earningsBreakdown.promotionShopShare, paymentCurrencySymbol)}
                      </strong>
                    </div>
                  ) : null}
                  <div className={styles.earningsRow}>
                    <span>Service fee</span>
                    <strong>
                      {formatMoney(earningsBreakdown.serviceFeeRevenue, paymentCurrencySymbol)}
                    </strong>
                  </div>
                  {earningsBreakdown.platformMinimumTopUp > 0 ? (
                    <div className={styles.earningsRow}>
                      <span>Minimum order top-up (card: not part of the shop share)</span>
                      <strong>
                        {formatMoney(earningsBreakdown.platformMinimumTopUp, paymentCurrencySymbol)}
                      </strong>
                    </div>
                  ) : null}
                  {earningsBreakdown.discountOffPlatform > 0 ? (
                    <div className={styles.earningsRow}>
                      <span>Discount given to the customer</span>
                      <strong>
                        −{formatMoney(earningsBreakdown.discountOffPlatform, paymentCurrencySymbol)}
                      </strong>
                    </div>
                  ) : null}
                  {earningsBreakdown.adminRefunded > 0 ? (
                    <div className={styles.earningsRow}>
                      <span>Refunded to the customer from admin&apos;s share</span>
                      <strong>
                        −{formatMoney(earningsBreakdown.adminRefunded, paymentCurrencySymbol)}
                      </strong>
                    </div>
                  ) : null}
                  <div className={`${styles.earningsRow} ${styles.earningsRowStrong}`}>
                    <span>Admin / Platform total</span>
                    <strong>
                      {formatMoney(earningsBreakdown.adminKeeps, paymentCurrencySymbol)}
                    </strong>
                  </div>
                </div>
                </>
                )}

                <OrderStripeFees
                  stripeFees={orderData?.stripeFees}
                  shopTotal={
                    earningsBreakdown.shopKeeps +
                    ownCollectedFees.reduce((t, fee) => t + toNumber(fee.shopShareAmount ?? fee.amount), 0) -
                    ownFeesGivenBack
                  }
                  adminTotal={
                    earningsBreakdown.adminKeeps +
                    ownCollectedFees.reduce((t, fee) => t + toNumber(fee.platformShareAmount), 0)
                  }
                  finished={!earningsBreakdown.projected}
                  symbol={paymentCurrencySymbol}
                />

                {ownCollectedFees.length ? (
                  <div className={styles.earningsBlock}>
                    <p className={styles.earningsBlockTitle}>{feesOfEarlierShop ? "Customer fees of this order" : "Customer fees for this shop"}</p>
                    {ownCollectedFees.map((fee) => (
                      <div key={fee.id} className={styles.earningsRow}>
                        <span>
                          {fee.feeTypeLabel || "Customer fee"}{" "}
                          {formatMoney(fee.amount, paymentCurrencySymbol)}
                          {fee.chargedAtTheTime ? " (card at the time)" : ""}
                          {feesOfEarlierShop && fee.sourceShopName ? ` — belongs to ${fee.sourceShopName}` : ""}
                          {Number(fee.platformShareAmount) > 0
                            ? ` — platform keeps ${formatMoney(fee.platformShareAmount, paymentCurrencySymbol)}`
                            : ""}
                        </span>
                        <strong>
                          {formatMoney(fee.shopShareAmount ?? fee.amount, paymentCurrencySymbol)}
                        </strong>
                      </div>
                    ))}
                    {ownFeesGivenBack > 0 ? (
                      <div className={styles.earningsRow}>
                        <span>Given back to the customer with a refund, taken from the shop</span>
                        <strong>−{formatMoney(ownFeesGivenBack, paymentCurrencySymbol)}</strong>
                      </div>
                    ) : null}
                    <p style={{ margin: "4px 0 0", fontSize: 12, color: "#64748B" }}>
                      Shop share credited to {feesOfEarlierShop ? "the shop that had the order when the fee was charged" : "this order\u2019s shop"} (admin owes it, added to its payout). Not part of the invoice split above.
                    </p>
                  </div>
                ) : null}

                {billCollectedFees.length ? (
                  <div className={styles.earningsBlock}>
                    <p className={styles.earningsBlockTitle}>Collected for another shop</p>
                    {billCollectedFees.map((fee) => (
                      <div key={fee.id} className={styles.earningsRow}>
                        <span>
                          Unpaid fee from order #{fee.sourceOrderTrackId || fee.sourceBookingId}
                          {" — belongs to "}
                          {fee.sourceShopName || "the platform (no shop)"}
                          {fee.collectedVia === "cash"
                            ? "; collected in cash, owed to admin"
                            : "; paid by card to admin"}
                        </span>
                        <strong>{formatMoney(fee.amount, paymentCurrencySymbol)}</strong>
                      </div>
                    ))}
                    <p style={{ margin: "4px 0 0", fontSize: 12, color: "#64748B" }}>
                      Not part of this order&apos;s split: admin passes it on to the shop it belongs to.
                    </p>
                  </div>
                ) : null}

                <div className={styles.earningsBlock}>
                  <p className={styles.earningsBlockTitle}>Customer bill context</p>
                  {cancelledMoney ? (
                    <CancelledBillContext money={cancelledMoney} symbol={paymentCurrencySymbol} />
                  ) : (
                    <>
                      <div className={styles.earningsRow}>
                        <span>Gross customer bill</span>
                        <strong>
                          {formatMoney(earningsBreakdown.customerGross, paymentCurrencySymbol)}
                        </strong>
                      </div>
                      <div className={styles.earningsRow}>
                        <span>Discount</span>
                        <strong>
                          −{formatMoney(earningsBreakdown.discount, paymentCurrencySymbol)}
                        </strong>
                      </div>
                      {earningsBreakdown.offBillRefunded > 0 ||
                      earningsBreakdown.repricedRefunded <= 0 ? (
                        <div className={styles.earningsRow}>
                          <span>Refunded so far</span>
                          <strong>
                            −{formatMoney(earningsBreakdown.offBillRefunded, paymentCurrencySymbol)}
                          </strong>
                        </div>
                      ) : null}
                      <div className={`${styles.earningsRow} ${styles.earningsRowStrong}`}>
                        <span>Net customer paid / collectible</span>
                        <strong>
                          {formatMoney(earningsBreakdown.customerNet, paymentCurrencySymbol)}
                        </strong>
                      </div>
                      {earningsBreakdown.repricedRefunded > 0 ? (
                        <p style={{ margin: "4px 0 0", fontSize: 12, color: "#64748B" }}>
                          The{" "}
                          {formatMoney(earningsBreakdown.repricedRefunded, paymentCurrencySymbol)}{" "}
                          card refund for items returned uncleaned is not taken off here: those
                          items already came off the bill, and the refund gave back what the
                          card had paid for them.
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
                <OrderPromotionsCard
                  bookingId={orderId}
                  currencySymbol={paymentCurrencySymbol}
                  onChanged={refetchOrder}
                  onAddCode={
                    canEditOrderFromBooking(orderData, statusesResponse?.data)
                      ? () => navigate(`/orders/edit/${orderId}?addCode=1`)
                      : undefined
                  }
                />
                {Number(extraTipAmount) > 0 ? (
                  <p className={styles.earningsFootnote}>
                    Post-complete extra tip {formatMoney(extraTipAmount, paymentCurrencySymbol)} is
                    tracked separately from this invoice split.
                  </p>
                ) : null}
              </div>
              <div className="flex justify-between gap-3 items-center">
                <p style={{ margin: 0, color: "var(--muted)",  fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  Status
                </p>
                <Badge
                  tone={paymentBadgeTone(
                    paymentSummary?.billingPaymentStatus ?? orderData?.billingDetail?.paymentStatus
                  )}
                >
                  {paymentStatusBadge.label}
                </Badge>
              </div>
              {paymentWaitingAdmin ? (
                <div style={{ marginTop: 4, padding: 10, borderRadius: 6, background: "#FEF2F2", border: "1px solid #FECACA" }}>
                  <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: "#991B1B" }}>
                    Flagged: payment not processed — delivery held
                  </p>
                  <p style={{ margin: 0, fontSize: 11, color: "#7F1D1D", marginTop: 4 }}>
                    Agent is waiting for admin instruction. Resolve under Payment Failures
                    (shift to cash or allow proceed).
                  </p>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => navigate("/orders/payment-failures")}
                    style={{ marginTop: 8 }}
                  >
                    Open Payment Failures
                  </Button>
                </div>
              ) : null}
              {paymentSummary?.paidAtBooking?.totalPaid > 0 ? (
                <div className="flex justify-between gap-3">
                  <p style={{ margin: 0, color: "var(--muted)",  fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                    Paid at Booking
                  </p>
                  <p style={{ margin: 0, textAlign: "right", fontSize: 13, fontWeight: 500, color: "#475569" }}>
                    {formatMoney(paymentSummary.paidAtBooking.totalPaid, paymentCurrencySymbol)}
                    {bookingSplitText ? (
                      <span style={{ display: "block", fontSize: 11, color: "var(--muted)" }}>{bookingSplitText}</span>
                    ) : null}
                  </p>
                </div>
              ) : null}
              {paymentSummary?.paymentStateLabel && !cancelledMoney ? (
                <p style={{ margin: 0,  fontSize: 11, color: "#64748B", display: "block" }}>
                  {paymentSummary.paymentStateLabel}
                </p>
              ) : null}
              <div className="flex justify-between gap-3">
                <p style={{ margin: 0, color: "var(--muted)",  fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  Invoice
                </p>
                <Badge
                  tone={
                    invoicePhase === INVOICE_PHASE.FINALIZED
                      ? "success"
                      : invoicePhase === INVOICE_PHASE.DRAFT
                        ? "brand"
                        : "warning"
                  }
                >
                  {invoicePhaseLabel(invoicePhase)}
                </Badge>
              </div>
            </div>
          </CollapsibleCard>

          <CollapsibleCard title="Customer Review" storageKey="review" icon="review" summary={shopReview ? `${Number(shopReview.rating) || 0}/5 · ${shopReview.visibility || "published"}` : "No review yet"}>
            <div className={styles.railPad}>
              {!shopReview ? (
                <p className={styles.railEmpty}>
                  No review submitted for this order yet.
                </p>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <StarRating value={Number(shopReview.rating) || 0} />
                    <Badge tone={shopReview.visibility === "hidden" ? "neutral" : "success"}>
                      {shopReview.visibility || "published"}
                    </Badge>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(shopReview.reasons || []).map((r) => (
                      <Badge
                        key={`${r.code}-${r.label}`}
                        tone={r.sentiment === "positive" ? "success" : "danger"}
                      >
                        {r.otherText ? `${r.label}: ${r.otherText}` : r.label || r.code}
                      </Badge>
                    ))}
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: "#334155" }}>
                    {shopReview.comment || "No written comment"}
                  </p>
                  <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>
                    {shopReview.customerName || "Customer"}
                    {shopReview.submittedAt
                      ? ` · ${formatDate(shopReview.submittedAt, "DD MMM YYYY, HH:mm")}`
                      : ""}
                  </p>
                </>
              )}
            </div>
          </CollapsibleCard>

          <CollapsibleCard title="Delivery Address" storageKey="deliveryAddress" icon="address" summary={formatAddress(orderData?.pickupAddress || orderData?.dropOffAddress)}>
            <div className={styles.railPad}>
              <p className={styles.railLabel} style={{ color: "#2563EB" }}>
                Delivery location
              </p>
              <p style={{ margin: "6px 0 0", fontSize: 14, lineHeight: 1.5, color: "#0F172A", fontWeight: 500 }}>
                {formatAddress(orderData.pickupAddress || orderData.dropOffAddress)}
              </p>
              <div className={styles.railRows} style={{ marginTop: 6 }}>
                <OdMetaRow label="Instructions" value={orderData?.driverInstruction || "N/A"} />
                <OdMetaRow label="Collection method" value={orderData?.driverInstructionOptions || "N/A"} />
              </div>
              {(collectionImages.length > 0 || isCollectFromOutside) && (
                <div>
                  <p className={styles.railSubhead} style={{ marginTop: 6 }}>
                    Pickup location photos
                  </p>
                  {collectionImages.length ? (
                    <div className="grid grid-cols-3 gap-2 mt-2">
                      {collectionImages.map((img, idx) => (
                        <button
                          key={img.id || idx}
                          type="button"
                          onClick={() => setCollectionPhotoPreview(joinMediaUrl(img.imageUrl))}
                          className="aspect-square rounded-md overflow-hidden bg-[#F3F4F6]"
                          style={{ padding: 0, border: "none", cursor: "zoom-in" }}
                          aria-label={`Open pickup location photo ${idx + 1}`}
                        >
                          <img
                            src={joinMediaUrl(img.imageUrl)}
                            alt={`pickup-location-${idx}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div
                      style={{ padding: 14,
                        marginTop: 8,
                        background: "var(--canvas)",
                        border: "1px dashed var(--line)",
                        borderRadius: "var(--r-lg)", }}
                    >
                      <p style={{ margin: 0, color: "var(--muted)",  fontSize: 11 }}>
                        No photo (older app version)
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </CollapsibleCard>

          <CollapsibleCard title="Drivers" storageKey="drivers" icon="drivers" summary={`Pickup: ${pickupDriverLabel} · Delivery: ${deliveryDriverLabel}`}>
            <div className={styles.railPad}>
              <div className={styles.railGroup}>
                <p className={styles.railLabel} style={{ color: "#2563EB" }}>
                  Collection driver
                </p>
                <div className={styles.railPerson}>
                  <span className={styles.railAvatar} style={{ background: "#DBEAFE", color: "#2563EB" }}>
                    {String(pickupDriverLabel || "?").trim().charAt(0).toUpperCase()}
                  </span>
                  <p className={`${styles.railPersonName} ${
                    pickupDriverLabel === "Shop owner" || pickupDriverLabel === "Unassigned"
                      ? styles.railPersonNameMuted
                      : ""
                  }`}>
                    {pickupDriverLabel}
                  </p>
                </div>
                {pickupCompletedByLabel ? (
                  <p className={styles.railPersonSub} style={{ marginTop: 8 }}>
                    Completed by {pickupCompletedByLabel}
                    {orderData?.pickupCompletedAt
                      ? ` · ${formatDate(orderData.pickupCompletedAt, "DD MMM YYYY · HH:mm")}`
                      : ""}
                  </p>
                ) : null}
                {orderData?.geofenceCompliance?.hasAnyOverride ? (
                  <div style={{ marginTop: 8 }}>
                    <Badge tone="warning">Geofence override recorded</Badge>
                  </div>
                ) : null}
              </div>
              <div className={styles.railGroup}>
                <p className={styles.railLabel} style={{ color: "#059669" }}>
                  Delivery driver
                </p>
                <div className={styles.railPerson}>
                  <span className={styles.railAvatar} style={{ background: "#D1FAE5", color: "#059669" }}>
                    {String(deliveryDriverLabel || "?").trim().charAt(0).toUpperCase()}
                  </span>
                  <p className={`${styles.railPersonName} ${
                    deliveryDriverLabel === "Shop owner" || deliveryDriverLabel === "Unassigned"
                      ? styles.railPersonNameMuted
                      : ""
                  }`}>
                    {deliveryDriverLabel}
                  </p>
                </div>
                {deliveryCompletedByLabel ? (
                  <p className={styles.railPersonSub} style={{ marginTop: 8 }}>
                    Completed by {deliveryCompletedByLabel}
                    {orderData?.deliveryCompletedAt
                      ? ` · ${formatDate(orderData.deliveryCompletedAt, "DD MMM YYYY · HH:mm")}`
                      : ""}
                  </p>
                ) : null}
              </div>
            </div>
          </CollapsibleCard>

          {(onHoldItems.length > 0 || orderData?.onHoldCanAdd) && !onHoldActive ? onHoldCard : null}

          <CollapsibleCard title="Attempt outcomes" storageKey="attempts" icon="attempts" summary={attemptRows.length ? `${attemptRows.length} attempt${attemptRows.length === 1 ? "" : "s"}` : "None recorded"}>
            <div className={styles.railPad}>
              {attemptRows.length ? (
                attemptRows.map((attempt) => {
                  const failed = String(attempt.status || "").toLowerCase() === "failed";
                  const feeCharged = Boolean(attempt.feeCharged);
                  return (
                    <div key={attempt.id} className={`${styles.railAttempt} ${failed ? styles.railAttemptFailed : ""}`}>
                      <div className="flex items-center justify-between gap-2" style={{ marginBottom: 6 }}>
                        <p style={{ margin: 0,  fontWeight: 700,
                            fontSize: 12,
                            letterSpacing: "0.06em",
                            textTransform: "uppercase",
                            color: attempt.attemptType === "delivery" ? "#059669" : "#2563EB", }}>
                          {attempt.attemptType || "attempt"} #{attempt.attemptNumber || "—"}
                        </p>
                        <Badge tone={failed ? "danger" : "neutral"}>
                          {String(attempt.status || "—")}
                        </Badge>
                      </div>
                      {failed ? (
                        <>
                          <p style={{ margin: 0,  fontSize: 13, fontWeight: 600, color: "#0F172A" }}>
                            {attempt.failureReasonLabel || attempt.failureReason || "Reason not recorded"}
                          </p>
                          {attempt.failureReasonNote ? (
                            <p style={{ margin: 0, fontSize: 12, display: "block", marginTop: 4, color: "#64748B" }}>
                              Note: {attempt.failureReasonNote}
                            </p>
                          ) : null}
                          <div style={{ marginTop: 8 }}>
                            <Badge tone={feeCharged ? "warning" : "success"}>
                              {formatAttemptFeeLabel(attempt)}
                            </Badge>
                          </div>
                        </>
                      ) : (
                        <p style={{ margin: 0, fontSize: 12, color: "#64748B" }}>
                          {attempt.completedAt
                            ? `Completed ${formatDate(attempt.completedAt, "DD MMM YYYY · HH:mm")}`
                            : String(attempt.status || "Open")}
                        </p>
                      )}
                      {attempt.driverName ? (
                        <p style={{ margin: 0, fontSize: 12, display: "block", marginTop: 6, color: "#64748B" }}>
                          By {attempt.driverName}
                        </p>
                      ) : null}
                    </div>
                  );
                })
              ) : (
                <p className={styles.railEmpty}>
                  No pickup or delivery attempts recorded yet.
                </p>
              )}
            </div>
          </CollapsibleCard>

          {Array.isArray(orderData?.agentDeclines) &&
          orderData.agentDeclines.length > 0 ? (
            <CollapsibleCard
              title={`Declined by shops (${orderData.agentDeclines.length})`}
              storageKey="declines"
              icon="declines"
            >
              <div className={styles.railPad} style={{ display: "grid", gap: 10 }}>
                {orderData.agentDeclines.map((d) => (
                  <div
                    key={d.id}
                    style={{
                      borderLeft: "3px solid #ef4444",
                      padding: "8px 12px",
                      background: "#fef2f2",
                      borderRadius: 8,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: "#0f172a",
                      }}
                    >
                      {d.agentName || `Agent #${d.agentUserId}`}
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        color: "#334155",
                        marginTop: 2,
                      }}
                    >
                      {d.reason || "No reason provided"}
                    </div>
                    {d.createdAt ? (
                      <div
                        style={{
                          fontSize: 11,
                          color: "#94a3b8",
                          marginTop: 2,
                        }}
                      >
                        {new Date(d.createdAt).toLocaleString()}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </CollapsibleCard>
          ) : null}

          <CollapsibleCard title="Activity" storageKey="activity" icon="activity" summary={`${activityRows.length} event${activityRows.length === 1 ? "" : "s"}`}>
            <OdTimeline rows={activityRows} />
          </CollapsibleCard>

        </div>
      </div>
    </div>

    <InvoiceDetailModal
      open={invoiceModal.open}
      view={invoiceView}
      format={invoiceModal.format}
      onFormatChange={(format) => setInvoiceModal((prev) => ({ ...prev, format }))}
      onClose={handleCloseInvoiceModal}
      onPrint={handlePrintInvoice}
      onEdit={
        canUpdate
          ? () => {
              handleCloseInvoiceModal();
              navigate(`/orders/edit/${orderId}`);
            }
          : undefined
      }
    />
    <AssignOrderModal
      open={assignModalOpen}
      bookingId={bookingId}
      bookingSnapshot={orderData}
      onClose={() => setAssignModalOpen(false)}
      onSuccess={() => refetchOrder()}
    />
    <IssueRefundModal
      open={refundModalOpen}
      bookingId={bookingId || orderId}
      currencySymbol={paymentCurrencySymbol}
      onClose={() => setRefundModalOpen(false)}
      onSuccess={() => refetchOrder()}
    />
    <ChangePaymentMethodModal
      open={paymentMethodModalOpen}
      bookingId={bookingId || orderId}
      currentMethod={effectivePaymentMethod}
      bookedType={bookedPaymentType}
      amountDueNow={amountDueNow}
      currencySymbol={paymentCurrencySymbol}
      onClose={() => setPaymentMethodModalOpen(false)}
      onSuccess={() => refetchOrder()}
    />
    <Modal
      open={Boolean(invoiceNotReady)}
      title={invoiceNotReady?.title || "Invoice not created yet"}
      onClose={() => setInvoiceNotReady(null)}
      hideFooter
    >
      <div style={{ display: "grid", gap: 12 }}>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: "#1D2740" }}>
          {invoiceNotReady?.body}
        </p>
        {invoiceNotReady?.status ? (
          <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>
            Order status now: <strong style={{ color: "#0F172A" }}>{invoiceNotReady.status}</strong>
          </p>
        ) : null}
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button variant="secondary" onClick={() => setInvoiceNotReady(null)}>
            OK
          </Button>
        </div>
      </div>
    </Modal>
    <Modal
      open={Boolean(collectionPhotoPreview)}
      title="Pickup location photo"
      onClose={() => setCollectionPhotoPreview(null)}
      hideFooter
      size="lg"
    >
      {collectionPhotoPreview && (
        <img
          src={collectionPhotoPreview}
          alt="Pickup location"
          style={{ display: "block", width: "100%", maxHeight: "70vh", objectFit: "contain", borderRadius: 8 }}
        />
      )}
    </Modal>
    <Modal
      open={Boolean(contactModal)}
      title={activeContact?.title || "Contact"}
      description={activeContact?.name}
      onClose={() => setContactModal(null)}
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
          {activeContact?.phone || "No phone number"}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <Button
            variant="primary"
            onClick={handleDirectCall}
            disabled={!activeContact?.tel}
          >
            Direct call
          </Button>
          <Button
            variant="secondary"
            onClick={handleWhatsAppCall}
            disabled={!activeContact?.whatsapp}
          >
            WhatsApp
          </Button>
          <LinphoneCallButton
            phone={activeContact?.tel || activeContact?.whatsapp}
            onAfterClick={() => setContactModal(null)}
          />
          <Button variant="ghost" onClick={() => setContactModal(null)}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
    </>
  );
}

