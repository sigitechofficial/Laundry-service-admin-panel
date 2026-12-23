import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { useSearchParams } from "react-router-dom";
import {
  Button, Field, Input, Modal, PageHeader, Select, Table, Textarea,
} from "../../design-system";
import { PaginationBar, Toggle } from "../misc-kit";
import {
  DirectoryActions, DirectoryActionEdit, DirectoryActionIcon, DirectoryActionView,
  DirectoryDotPill, DirectoryIdentity, DirectoryMetrics,
  DirectoryTableWrap, DirectoryToolbar, DirectoryToolbarEnd,
  DirectoryToolSelect, DirectoryViewFields, DirectoryViewModal,
} from "../directory-table/directoryTable";
import useToaster from "../../components/ui/Toaster";
import {
  useGetPromotionsQuery, useLazyGetPromotionByIdQuery, useCreatePromotionMutation, useUpdatePromotionMutation,
  usePublishPromotionMutation, usePausePromotionMutation, useArchivePromotionMutation,
  useClonePromotionMutation, useGetCampaignsQuery, useGetAllZonesQuery,
  useGetAllServicesQuery, useGetCategoriesQuery, useGetSubCategoriesQuery, useGetAllAddOnServicesQuery,
  useGetRuntimeSettingsQuery,
} from "../../store/services/api";
import { TbPlus } from "../../shared/icons/index";
import {
  TbDiscount, TbShoppingCart, TbMapPin, TbUsers, TbCalendarEvent,
  TbPlayerPlay, TbPlayerPause, TbCopy, TbArchive, TbEye, TbFlask, TbTarget, TbChartBar,
} from "react-icons/tb";
import { PromotionReportModal } from "./PromotionReport";
import ZoneMultiSelect from "./ZoneMultiSelect";
import CatalogMultiSelect from "./CatalogMultiSelect";
import PromotionConditionBuilder, { DayPicker } from "./PromotionConditionBuilder";
import PromotionSimulateModal from "./PromotionSimulateModal";
import QuickOfferForm from "./QuickOfferForm";
import TimeInput24 from "./TimeInput24";
import LiveOfferEditModal from "./LiveOfferEditModal";
import CurrencySelect from "./CurrencySelect";
import { useCurrencyUnits } from "../../hooks/useCurrency";
import { currencyPrefix, labelWithCurrency } from "../../utilities/formatters";
import { cleanCodesText, codeLimitModeOf, codesProblem, codeUsageText, commonCodeLimit, parseCodes, withEachCodeLimit } from "./promotionCodes.js";
import {
  DELIVERY_TYPES, FORCED_MODE, INITIAL_FORM, ITEM_SCOPE_TYPES, MODE_CHOICE_TYPES, STEPS, TARGET_TYPE_CHOICE,
  buildPayload, defaultTargetType, effectiveMode, formFromPromotion, isPosInt, needsValue, overrideAllowed,
  parseJson, promotionCurrency, promotionDay, promotionZonesCurrency, showsCap, validateStep,
  addOnsOf, amountAppliesOf, asksAddOns, isAmountOnce,
} from "./promotionForm.js";
import PromotionHelp, { WorkedExample } from "./PromotionHelp";
import { catalogSampleOrder } from "./promotionExamples.js";
import { useAccess } from "../../utilities/useAccess";
import { formWarnings, promotionAlerts, timeStatus } from "./promotionInsights.js";
import BulkDealsEditor, {
  dealsSummary, useServiceItemCatalog,
} from "./BulkDealsEditor";
import { WEEKDAYS } from "./promotionConditions";
import { BENEFIT_HELP, BENEFIT_TYPES, STATUS_OPTIONS, STATUS_TONES } from "./promotionLabels";
import {
  CLOSED_CAMPAIGN_STATUSES, LIVE_PROMOTION_STATUSES, campaignStatusLabel, campaignStopReason, stopReasonText,
  isOwnBudget, budgetTakenMinor, moneyFromMinor, budgetBreakdown,
} from "./campaignState";
import {
  FIRST_ORDER_TYPES, basketScopeWarning, bundleSize, conditionHidden, firstOrderLimitNote,
  firstOrderRule, isTypeLocked, lockedPerCustomerLimit, showsPeriodLimits, visibilityOffered,
} from "./promotionTypeRules";

/* ─── Constants ──────────────────────────────────────────────────────────── */


// Same as basket_discount in % / £ mode — kept for labels and existing promotions,
// but not offered when picking a type (unless the promotion already uses it).
const RETIRED_BENEFIT_TYPES = ["percentage_discount", "fixed_amount_discount"];
// Delivery is free today, so the delivery types would save £0: they are not offered for new
// promotions (a promotion that already uses one still shows it).
const HIDDEN_WHILE_DELIVERY_FREE = ["free_delivery", "delivery_discount"];
const benefitTypeOptions = (current) => BENEFIT_TYPES.filter((b) =>
  b.value === current || (!RETIRED_BENEFIT_TYPES.includes(b.value) && !HIDDEN_WHILE_DELIVERY_FREE.includes(b.value)));


/** % or a fixed amount, the amount in the promotion's currency (`symbol`, '' when unknown). */
const discountModes = (symbol) => [
  { value: "percent", label: "Percentage (%)" },
  { value: "amount", label: labelWithCurrency("Amount", symbol) },
];

const ITEM_TARGET_TYPES = [
  { value: "subCategory", label: "Specific item(s)" },
  { value: "addon", label: "Specific add-on(s)" },
  { value: "category", label: "Specific categor(y/ies)" },
  { value: "service", label: "Specific service(s)" },
  { value: "all", label: "All items" },
];

const ZONE_SCOPES = [
  { value: "all", label: "All Zones" },
  { value: "selected", label: "Selected Zones" },
  { value: "excluded", label: "All Except Selected" },
];

const ACTIVATION_TYPES = [
  { value: "automatic", label: "Automatic (no code needed)" },
  { value: "coupon_required", label: "Coupon Code Required" },
];

const VISIBILITY_OPTIONS = [
  { value: "public", label: "Public — visible to customers" },
  { value: "private_code", label: "Private — code only" },
  { value: "targeted", label: "Targeted — specific audience" },
  { value: "hidden", label: "Hidden — internal only" },
];

const statusLabel = (s) => STATUS_OPTIONS.find((o) => o.value === s)?.label || s;
const benefitLabel = (type) => BENEFIT_TYPES.find((b) => b.value === type)?.label || type;

// Lifecycle rules — mirror the backend transitions.
const canEdit = (s) => s === "draft" || s === "paused";
const canPublish = (s) => ["draft", "approved", "paused"].includes(s);
const canPause = (s) => s === "active" || s === "scheduled";
const canArchive = (s) => s !== "archived";

/* ─── Helpers ────────────────────────────────────────────────────────────── */


/** An amount in the promotion's currency: `symbol` is its symbol, '' when unknown (plain number). */
const money = (n, symbol) => `${currencyPrefix(symbol)}${Number(n).toFixed(2)}`;

/** What the offer is on, for the list ("2 services", "5 items"); null for the whole order. */
function onLabel(p) {
  const n = (parseJson(p.targetIds, []) || []).length;
  const kind = { service: ["service", "services"], category: ["category", "categories"], subCategory: ["item", "items"], addon: ["add-on", "add-ons"] }[p.targetType];
  if (!kind) return p.targetType === "all" ? "all items" : null;
  return `on ${n} ${n === 1 ? kind[0] : kind[1]}`;
}

/** Who gets the offer, in a few words, for the list. */
function whoLabel(p) {
  const conds = Array.isArray(p.conditions) ? p.conditions : [];
  const firstOrder = FIRST_ORDER_TYPES.includes(p.benefitType) || conds.some((c) => c.conditionType === "FIRST_ORDER");
  const codes = (p.couponCodes || []).filter((c) => c.isActive !== false).map((c) => c.code);
  if (p.activationType === "coupon_required") return codes.length === 1 ? `Code ${codes[0]}` : `${codes.length} codes`;
  const who = firstOrder ? "First order" : "Everyone";
  // "Only if the order includes…" offers say so in the list.
  const needsItems = conds.some((c) => ["PRODUCT", "SERVICE", "CATEGORY", "ADDON"].includes(c.conditionType));
  return needsItems ? `${who} · only with chosen items` : who;
}

/** Human value for table / review / view — % vs amount per discountMode; `sym`: currency symbol. */
function valueLabel(p, sym) {
  if (p.benefitType === "free_delivery") return "Free delivery";
  if (p.discountValue === "" || p.discountValue == null) return "—";
  const n = Number(p.discountValue);
  if (p.benefitType === "fixed_price") return `Basket for ${money(n, sym)}`;
  const cap = showsCap(p) && p.maxDiscountCap ? ` (max ${money(p.maxDiscountCap, sym)})` : "";
  if (p.benefitType === "bundle") {
    // Several deals: "10 for £30.00 + 5 for £25.00"
    const deals = p.deals || parseJson(p.benefitConfig, {})?.deals;
    if (Array.isArray(deals) && deals.length) {
      const set = deals.filter((d) => Number(d.price) > 0);
      if (set.length) return set.map((d) => `${d.quantity ?? d.qty} for ${money(d.price, sym)}`).join(" + ") + cap;
    }
    return `${bundleSize(p) || "N"} for ${money(n, sym)}${cap}`;
  }
  if (effectiveMode(p) === "percent") return `${n}%${cap}`;
  if (isAmountOnce(p)) return `${money(n, sym)} off in total`;
  if (ITEM_SCOPE_TYPES.includes(p.benefitType)) return `${money(n, sym)} off each piece${cap}`;
  return `${money(n, sym)}${cap}`;
}

/** "Add-ons included" / "Add-ons not included" for item, category and service offers; else null. */
function addOnsLabel(p) {
  if (!asksAddOns(p)) return null;
  return addOnsOf(p) === "include" ? "Add-ons on these items included" : "Add-ons not included";
}

function valueFieldLabel(form, sym) {
  const mode = effectiveMode(form);
  const bt = form.benefitType;
  const amount = (label) => `${labelWithCurrency(label, sym)} *`;
  if (bt === "fixed_price") return amount("Sell basket for");
  if (bt === "bundle") return amount("Price for these pieces");
  if (bt === "cashback") return mode === "percent" ? "Cashback (%) *" : amount("Cashback");
  if (mode === "percent") return "Discount (%) *";
  if (ITEM_SCOPE_TYPES.includes(bt)) return amount(isAmountOnce(form) ? "Amount off in total" : "Amount off each piece");
  if (bt === "delivery_discount") return amount("Amount off delivery");
  if (bt === "basket_discount") return amount("Amount off basket");
  return amount("Discount");
}


function extractList(response, ...keys) {
  const root = response?.data ?? response;
  for (const k of keys) {
    if (Array.isArray(root?.[k])) return root[k];
  }
  if (Array.isArray(root)) return root;
  return [];
}


const shortDay = (day) => dayjs(day).format("D MMM YYYY");

/**
 * The promotion in plain words, rebuilt as the admin types: what it gives, how it is
 * activated, where, when and how often. Shown on every wizard step.
 */
function promotionSummary(form, zoneName, catalogOptions = {}, dealsApi = null, sym = "") {
  const bt = form.benefitType;
  const value = valueLabel(form, sym);
  const valueSet = bt === "bundle"
    ? form.deals.some((d) => d.itemIds.length && Number(d.price) > 0)
    : !needsValue(bt) || Number(form.discountValue) > 0;
  const targetWord = { subCategory: "item", addon: "add-on", category: "category", service: "service" }[form.targetType] || "item";
  const picked = (catalogOptions[form.targetType] || [])
    .filter((o) => form.targetIds.map(String).includes(String(o.value)))
    .map((o) => o.label);
  const named = picked.length <= 3 ? picked.join(", ") : `${picked.slice(0, 3).join(", ")} +${picked.length - 3}`;
  const targets = form.targetType === "all"
    ? "all items"
    : named || `${form.targetIds.length || "no"} selected ${targetWord}${form.targetIds.length === 1 ? "" : "s"}`.replace("categorys", "categories");

  let what;
  if (!valueSet) what = `${benefitLabel(bt)} — value not set yet`;
  else if (bt === "first_order_discount") what = `New customers get ${value} off their first order`;
  else if (bt === "first_x_orders_discount") what = `Customers get ${value} off each of their first ${isPosInt(form.firstOrders) ? form.firstOrders : "N"} orders`;
  else if (bt === "free_delivery") what = "Free delivery";
  else if (bt === "delivery_discount") what = `${value} off the delivery fee`;
  else if (bt === "cashback") what = `${value} cashback, added to the customer's credit after delivery`;
  else if (bt === "fixed_price") what = value;
  else if (bt === "bundle") {
    what = (dealsApi && dealsSummary(form.deals, { ...dealsApi, currencySymbol: sym })) || `${value} bulk price`;
    if (Number(form.maxDiscountCap) > 0) what += ` At most ${money(form.maxDiscountCap, sym)} off one order.`;
  } else if (isAmountOnce(form)) {
    what = `${money(form.discountValue, sym)} off in total on ${targets}, shared by the pieces (never more than they cost)`;
  } else if (ITEM_SCOPE_TYPES.includes(bt) && effectiveMode(form) === "amount") {
    const amount = money(form.discountValue, sym);
    const total = Number(form.maxDiscountCap) > 0 ? `, at most ${money(form.maxDiscountCap, sym)} in total` : ", with no limit on the total";
    what = `${amount} off every single piece in ${targets} (a piece never goes below zero)${total}`;
  } else if (ITEM_SCOPE_TYPES.includes(bt)) what = `${value} on ${targets}`;
  else what = `${value} off the order`;
  if (valueSet && asksAddOns(form) && form.targetType !== "all") {
    what += addOnsOf(form) === "include" ? " · add-ons on them included" : " · add-ons not included";
  }

  const codes = form.couponCodes.map((c) => c.code);
  const how = form.activationType === "automatic"
    ? "Applied automatically"
    : codes.length ? `With code ${codes.slice(0, 3).join(", ")}${codes.length > 3 ? ` +${codes.length - 3}` : ""}` : "Needs a coupon code (none added yet)";

  const zoneCount = form.zoneIds.length;
  const zoneNames = zoneCount && zoneCount <= 2 ? form.zoneIds.map(zoneName).join(", ") : `${zoneCount} zones`;
  const where = form.zoneScopeMode === "all" ? "All zones"
    : !zoneCount ? "No zones selected yet"
    : form.zoneScopeMode === "excluded" ? `All zones except ${zoneNames}` : zoneNames;

  const spend = [
    form.minSubtotal !== "" && Number(form.minSubtotal) > 0
      ? `${ITEM_SCOPE_TYPES.includes(bt) ? "selected items of" : "orders of"} ${money(form.minSubtotal, sym)} or more`
      : null,
    form.maxSubtotal !== "" && Number(form.maxSubtotal) > 0
      ? `${ITEM_SCOPE_TYPES.includes(bt) && !(Number(form.minSubtotal) > 0) ? "selected items up to" : "up to"} ${money(form.maxSubtotal, sym)}`
      : null,
  ].filter(Boolean).join(", ");

  const dates = form.startDate && form.endDate ? `${shortDay(form.startDate)} – ${shortDay(form.endDate)}`
    : form.startDate ? `From ${shortDay(form.startDate)}`
    : form.endDate ? `Until ${shortDay(form.endDate)}` : "From publish, no end date";
  const days = WEEKDAYS.filter((d) => form.recurringDays.includes(d.value)).map((d) => d.label).join(", ");
  const window = form.recurringStartTime && form.recurringEndTime ? `${form.recurringStartTime}–${form.recurringEndTime}` : "";
  const timed = form.startDate || form.endDate || days || window;
  const when = `${[dates, days, window].filter(Boolean).join(" · ")}${timed ? " (UK time)" : ""}`;

  const firstOrder = firstOrderRule(form.conditions);
  const who = firstOrder === "only" ? "First order only"
    : firstOrder === "never" ? "Not on a customer's first order" : null;
  // A row with no rule chosen yet does nothing, so it is not counted.
  const otherRules = form.conditions.filter((c) => c.conditionType && c.conditionType !== "FIRST_ORDER").length;
  const audience = [who, otherRules ? `${otherRules} more audience rule${otherRules === 1 ? "" : "s"}` : null]
    .filter(Boolean).join(", ");

  const perCustomer = lockedPerCustomerLimit(form)?.value ?? form.perCustomerLimit;
  const often = [
    firstOrder === "only" ? "Once per customer (their first order)"
      : !isPosInt(perCustomer) ? "No per-customer limit" : Number(perCustomer) === 1 ? "Once per customer" : `${perCustomer} times per customer`,
    isPosInt(form.globalUsageLimit) ? `first ${form.globalUsageLimit} use${Number(form.globalUsageLimit) === 1 ? "" : "s"} in total` : null,
  ].filter(Boolean).join(", ");

  return [what, how, audience || null, where, spend ? `On ${spend}` : null, when, often].filter(Boolean);
}

function PromotionSummaryBar({ parts }) {
  return (
    <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2" aria-label="Promotion summary">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">In plain words</div>
      <div className="text-sm text-gray-900">
        <strong>{parts[0]}</strong>
        {parts.slice(1).map((part) => <span key={part}> · {part}</span>)}
      </div>
    </div>
  );
}


/* ─── Wizard Step Indicator ─────────────────────────────────────────────── */


/** Steps with their state: current, done (✓), or needs fixing (!, after Next / Save found it). */
function StepIndicator({ step, onSelect, errors = [], showErrors = false }) {
  return (
    <ol className="m-0 p-0 list-none flex gap-1 mb-6" aria-label="Steps">
      {STEPS.map((label, i) => {
        const bad = Boolean(errors[i]) && (showErrors || i < step);
        const done = i < step && !errors[i];
        const tone = i === step
          ? (bad ? "bg-red-600 text-white" : "bg-blue-600 text-white")
          : bad ? "bg-red-50 text-red-700 ring-1 ring-red-200"
          : done ? "bg-blue-100 text-blue-700"
          : "bg-gray-100 text-gray-500";
        return (
          <li key={label} className="flex-1 min-w-0">
            <button
              type="button"
              onClick={() => onSelect(i)}
              aria-current={i === step ? "step" : undefined}
              title={bad ? errors[i] : undefined}
              className={`w-full text-xs py-2 px-1 rounded-lg transition-all font-medium truncate ${tone}`}
            >
              <span className="mr-1" aria-hidden>{bad ? "!" : done ? "✓" : i + 1}</span>
              {label}
              {bad ? <span className="sr-only"> — needs fixing</span> : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/* ─── Coupon Codes Builder ──────────────────────────────────────────────── */

function CouponCodesBuilder({ codes, onChange, onError, mode = "shared" }) {
  const [newCode, setNewCode] = useState("");
  // One or many at once: separated by commas, spaces or new lines (a pasted list works).
  const add = () => {
    const parsed = parseCodes(newCode, codes.map((c) => c.code));
    if (!parsed.codes.length && !parsed.invalid.length && !parsed.repeated.length) return;
    // In "each code" mode a new code starts with the same limit as the others.
    const limit = mode === "each" ? commonCodeLimit(codes) : "";
    if (parsed.codes.length) {
      onChange([...codes, ...parsed.codes.map((code) => ({ code, codeType: "shared", usageLimit: limit === "" ? null : Number(limit) }))]);
    }
    // Anything not added stays in the box to fix.
    setNewCode(parsed.invalid.join(", "));
    const problem = codesProblem(parsed);
    if (problem) onError(problem);
  };
  const pending = parseCodes(newCode, codes.map((c) => c.code)).codes.length;
  const remove = (idx) => onChange(codes.filter((_, i) => i !== idx));

  return (
    <div className="space-y-3">
      <div className="flex gap-2 items-start">
        <Textarea
          value={newCode}
          // Letters become capitals; symbols other than separators are ignored.
          onChange={(e) => setNewCode(cleanCodesText(e.target.value))}
          rows={2}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); add(); } }}
          placeholder="SAVE10, WELCOME5, FRIENDS20"
          aria-label="Coupon codes to add"
          className="flex-1"
        />
        <Button variant="secondary" onClick={add}>{pending > 1 ? `Add ${pending} codes` : "Add"}</Button>
      </div>
      <p className="m-0 text-xs text-gray-500">
        One or many: separate codes with commas, spaces or new lines, or paste a list. Every code gives the same offer.
        {codes.length ? ` ${codes.length} code${codes.length === 1 ? "" : "s"} added.` : ""}
      </p>
      {/* One row per code: its record (paid / booked / left) and, per code, its own limit. */}
      <div className="space-y-2">
        {codes.map((c, i) => (
          <div key={c.code} className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full ${
                c.isActive === false ? "bg-gray-100 text-gray-400 line-through" : "bg-blue-50 text-blue-700"
              }`}
              title={c.usedCount ? `Used ${c.usedCount}× — removing deactivates it instead of deleting` : undefined}
            >
              {c.code}
              <button type="button" onClick={() => remove(i)} className="hover:text-red-600 ml-1" aria-label={`Remove ${c.code}`}>✕</button>
            </span>
            <span className="text-xs text-gray-600 tabular-nums">{codeUsageText(c)}</span>
            {mode === "each" ? (
            <label className="flex items-center gap-2 text-xs text-gray-500">
              Uses for this code
              <Input
                type="number"
                min="1"
                step="1"
                value={c.usageLimit ?? ""}
                onChange={(e) => onChange(codes.map((x, j) => (j === i
                  ? { ...x, usageLimit: e.target.value === "" ? null : Number(e.target.value) }
                  : x)))}
                placeholder="Uses"
                aria-label={`Uses for ${c.code}`}
                style={{ width: 110 }}
              />
            </label>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * How the codes are counted: all together towards Total uses (20 = A 12 + B 8, then it
 * stops), or each code its own limit (A 20 and B 20).
 */
function CodeLimitChoice({ form, setField }) {
  const mode = form.codeLimitMode || "shared";
  const total = form.globalUsageLimit;
  const several = form.couponCodes.length > 1;
  const setMode = (next) => {
    setField("codeLimitMode", next);
    // "All together": the codes have no limits of their own; Total uses is the limit.
    if (next === "shared") setField("couponCodes", withEachCodeLimit(form.couponCodes, ""));
  };
  const sumEach = form.couponCodes.filter((c) => c.isActive !== false).reduce((n, c) => n + (Number(c.usageLimit) || 0), 0);
  return (
    <div className="rounded-lg bg-gray-50 border border-gray-200 p-3 space-y-3">
      <div className="text-sm font-semibold text-gray-900">How many times can the code{several ? "s" : ""} be used?</div>
      <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
        {[
          { value: "shared", title: several ? "All codes together" : "Total uses", text: several ? "One limit for every code added up" : "Uses of this code, all customers" },
          { value: "each", title: several ? "Each code its own limit" : "Limit on the code", text: several ? "Every code can be used that many times" : "The code stops after that many uses" },
        ].map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={mode === o.value}
            onClick={() => setMode(o.value)}
            className={`text-left rounded-lg border px-3 py-2 ${mode === o.value ? "border-blue-600 bg-blue-50" : "border-gray-200 bg-white"}`}
          >
            <span className={`block text-sm font-semibold ${mode === o.value ? "text-blue-800" : "text-gray-900"}`}>{o.title}</span>
            <span className="block text-xs text-gray-500">{o.text}</span>
          </button>
        ))}
      </div>
      {mode === "shared" ? (
        <Field
          label={several ? "Total uses, all codes together" : "Total uses"}
          hint={several
            ? `e.g. 20: code A 10 + code B 10, or A 12 + B 8 — then the offer stops. Empty = no limit. Same as Total Uses on the Limits step.`
            : "Empty = no limit. Same as Total Uses on the Limits step."}
        >
          <Input type="number" min="1" step="1" value={total} onChange={(e) => setField("globalUsageLimit", e.target.value)} placeholder="No limit" style={{ maxWidth: 160 }} />
        </Field>
      ) : (
        <>
          <Field
            label={several ? "Uses for every code" : "Uses for the code"}
            hint={several ? "Sets all codes at once; change one code in its row. e.g. 20 = each code 20 times." : "The code stops after this many uses."}
          >
            <Input
              type="number"
              min="1"
              step="1"
              value={commonCodeLimit(form.couponCodes)}
              onChange={(e) => setField("couponCodes", withEachCodeLimit(form.couponCodes, e.target.value))}
              placeholder={several ? "Different per code" : "Uses"}
              style={{ maxWidth: 160 }}
            />
          </Field>
          {isPosInt(total) && sumEach > Number(total) ? (
            <p className="m-0 text-xs text-amber-800">
              Total Uses is {total}: the offer stops after {total} orders in all, before the codes reach their limits ({sumEach} together).
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

/* ─── Main Component ─────────────────────────────────────────────────────── */

const labelOf = (options, value) => options.find((o) => o.value === value)?.label || value || "—";
const fmtDay = (day, time) => (day ? `${dayjs(day).format("DD MMM YYYY")}, ${time} UK time` : null);

function ViewStat({ label, value, hint }) {
  return (
    <div className="rounded-lg bg-white border border-gray-200 px-3 py-2 min-w-0">
      <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="m-0 text-lg font-semibold text-gray-900 tabular-nums">{value}</p>
      {hint ? <p className="m-0 text-[11px] text-gray-500 truncate">{hint}</p> : null}
    </div>
  );
}

/** Budget: total, given away on paid orders, held for booked orders, left, with one bar. */
function BudgetView({ budget, currencySymbol, booked }) {
  const m = (minor) => moneyFromMinor(minor, currencySymbol);
  if (!budget) {
    return (
      <ViewSection title="Budget">
        <p className="m-0 text-sm text-gray-700">No budget limit. Add one in Edit → Limits to stop the offer after a set amount.</p>
      </ViewSection>
    );
  }
  const rows = [
    { key: "paid", label: "Given away", hint: "discount on paid orders", value: budget.paidMinor, dot: "bg-blue-600" },
    { key: "held", label: "Held", hint: booked ? `for ${booked} booked order${booked === 1 ? "" : "s"} not paid yet; back to the budget if cancelled` : "for booked orders not paid yet", value: budget.heldMinor, dot: "bg-amber-400" },
    { key: "left", label: "Left", hint: "new orders can still use", value: budget.leftMinor, dot: "bg-gray-200 border border-gray-300" },
  ];
  return (
    <ViewSection title={budget.shared ? `Budget · campaign “${budget.name}” (shared)` : "Budget"}>
      <div className="rounded-xl border border-gray-200 p-4 space-y-3">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <p className="m-0 text-sm text-gray-600">
            <span className="text-xl font-bold text-gray-900 tabular-nums">{m(budget.paidMinor + budget.heldMinor)}</span>
            {" "}of {m(budget.totalMinor)} used
          </p>
          <p className={`m-0 text-sm font-semibold tabular-nums ${budget.usedUp ? "text-red-600" : "text-gray-900"}`}>
            {budget.usedUp ? "Used up — the offer has stopped" : `${m(budget.leftMinor)} left`}
          </p>
        </div>
        <div
          className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden flex"
          role="img"
          aria-label={`${m(budget.paidMinor)} given away, ${m(budget.heldMinor)} held, ${m(budget.leftMinor)} left of ${m(budget.totalMinor)}`}
        >
          <div className="h-full bg-blue-600" style={{ width: `${budget.paidPct}%` }} />
          <div className="h-full bg-amber-400" style={{ width: `${budget.heldPct}%` }} />
        </div>
        <dl className="m-0 grid gap-2">
          {rows.map((r) => (
            <div key={r.key} className="flex items-start justify-between gap-3">
              <dt className="flex items-start gap-2 min-w-0">
                <span className={`mt-1.5 inline-block h-2 w-2 rounded-full shrink-0 ${r.dot}`} />
                <span className="text-sm text-gray-900">
                  {r.label} <span className="text-gray-500">· {r.hint}</span>
                </span>
              </dt>
              <dd className="m-0 text-sm font-semibold text-gray-900 tabular-nums">{m(r.value)}</dd>
            </div>
          ))}
        </dl>
        {budget.shared ? <p className="m-0 text-xs text-gray-500">Other promotions in this campaign use the same budget.</p> : null}
      </div>
    </ViewSection>
  );
}

/** Review step: one card per step, with a link back to that step. */
function ReviewCard({ n, title, onEdit, children }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white">
      <header className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-2">
        <h4 className="m-0 text-sm font-semibold text-gray-900">
          <span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-50 text-[11px] font-bold text-blue-700">{n}</span>
          {title}
        </h4>
        <button type="button" onClick={onEdit} className="text-xs font-semibold text-blue-700 hover:underline">Edit</button>
      </header>
      <dl className="m-0 divide-y divide-gray-100 px-4">{children}</dl>
    </section>
  );
}

function ReviewRow({ label, value, strong = false }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-3 py-2 text-sm">
      <dt className="text-gray-500">{label}</dt>
      <dd className={`m-0 min-w-0 break-words ${strong ? "font-semibold text-gray-900" : "text-gray-800"}`}>{value}</dd>
    </div>
  );
}

function ViewSection({ title, children }) {
  return (
    <section>
      <h4 className="m-0 mb-1 text-xs font-bold uppercase tracking-wide text-gray-500">{title}</h4>
      {children}
    </section>
  );
}

/** Read-only promotion summary: what it gives, to whom, under which rules, and when. */

/** Names of what the offer is on (services / categories / items / add-ons), [] for all items. */
function targetNamesOf(p, catalogOptions = {}) {
  if (!p.targetType || p.targetType === "all") return [];
  const ids = (parseJson(p.targetIds, []) || []).map(String);
  const nameById = new Map((catalogOptions[p.targetType] || []).map((o) => [String(o.value), o.label]));
  return ids.map((id) => nameById.get(id) || `#${id}`);
}

const ALERT_TONES = {
  danger: "border-red-200 bg-red-50 text-red-800",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  info: "border-blue-200 bg-blue-50 text-blue-900",
};
const TIME_TONES = {
  danger: "bg-red-50 text-red-700 border-red-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  info: "bg-blue-50 text-blue-700 border-blue-200",
  neutral: "bg-white text-gray-700 border-gray-200",
};

function AlertList({ alerts }) {
  if (!alerts.length) return null;
  return (
    <ul className="m-0 p-0 list-none space-y-2" aria-label="Things to notice">
      {alerts.map((a) => (
        <li key={a.text} className={`rounded-lg border px-3 py-2 text-sm font-medium ${ALERT_TONES[a.tone]}`}>
          {a.tone === "danger" ? "⛔ " : a.tone === "warning" ? "⚠️ " : "ℹ️ "}{a.text}
        </li>
      ))}
    </ul>
  );
}

function CopyCode({ code, muted }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => {});
  };
  return (
    <button
      type="button"
      onClick={copy}
      title={copied ? "Copied" : "Copy code"}
      className={`inline-flex items-center gap-1.5 font-mono text-sm font-bold tracking-wide px-2.5 py-1 rounded-md border ${
        muted ? "border-gray-200 text-gray-400 line-through" : "border-blue-200 bg-white text-blue-800 hover:bg-blue-50"
      }`}
    >
      {code}
      <span className="font-sans text-[11px] font-medium text-gray-500 no-underline">{copied ? "Copied ✓" : "Copy"}</span>
    </button>
  );
}

function PromotionViewBody({ promotion: p, campaign, catalogOptions, currencySymbol, zoneName, onEdit, onReport, shopSharePercent = null }) {
  const form = useMemo(() => formFromPromotion(p), [p]);
  const sentence = promotionSummary(form, zoneName, catalogOptions, null, currencySymbol)[0];
  const alerts = promotionAlerts(p, campaign, { money: (m) => moneyFromMinor(m, currencySymbol) });
  const time = timeStatus(p);
  const zones = parseJson(p.zoneIds, []) || [];
  const days = parseJson(p.recurringDays, []) || [];
  const dayText = days.length ? WEEKDAYS.filter((d) => days.includes(d.value)).map((d) => d.label).join(", ") : null;
  const windowText = p.recurringStartTime && p.recurringEndTime
    ? `${String(p.recurringStartTime).slice(0, 5)}–${String(p.recurringEndTime).slice(0, 5)}`
    : null;
  const coupons = p.couponCodes || [];
  const activeCodes = coupons.filter((c) => c.isActive !== false);
  const used = Number(p.globalUsedCount || 0);
  const booked = Number(p.bookedCount ?? p.globalReservedCount ?? 0);
  const limit = p.globalUsageLimit != null ? Number(p.globalUsageLimit) : null;
  const budget = budgetBreakdown(campaign);
  const itemScope = ITEM_SCOPE_TYPES.includes(p.benefitType);
  const names = targetNamesOf(p, catalogOptions);
  const amountItems = itemScope && p.benefitType !== "bundle" && effectiveMode(p) === "amount";
  const zoneText = p.zoneScopeMode === "all" ? "All zones"
    : `${p.zoneScopeMode === "excluded" ? "All zones except " : ""}${zones.map(zoneName).join(", ") || "none chosen"}`;
  const conds = Array.isArray(p.conditions) ? p.conditions : [];
  const firstOrder = firstOrderRule(form.conditions);
  const minSpend = Number(p.minSubtotal) > 0 ? money(p.minSubtotal, currencySymbol) : null;
  const maxSpend = Number(p.maxSubtotal) > 0 ? money(p.maxSubtotal, currencySymbol) : null;
  const perCustomer = p.perCustomerLimit;

  return (
    <div className="space-y-5">
      {/* The offer at a glance */}
      <div className="rounded-xl border border-blue-100 bg-gradient-to-b from-blue-50 to-white p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="m-0 text-xs font-semibold uppercase tracking-wide text-blue-700">{benefitLabel(p.benefitType)}</p>
            <p className="m-0 mt-1 text-3xl font-bold text-gray-900 break-words">{valueLabel(p, currencySymbol)}</p>
          </div>
          <DirectoryDotPill tone={STATUS_TONES[p.status] || "neutral"}>{statusLabel(p.status)}</DirectoryDotPill>
        </div>
        <p className="m-0 text-[15px] leading-snug text-gray-900">{sentence}</p>
        <div className="flex flex-wrap gap-2">
          {p.activationType === "coupon_required" ? (
            activeCodes.length ? activeCodes.slice(0, 4).map((c) => <CopyCode key={c.code} code={c.code} />)
              : <span className="text-sm font-semibold text-red-700">No active code</span>
          ) : (
            <span className="inline-flex items-center rounded-md border border-green-200 bg-green-50 px-2.5 py-1 text-sm font-semibold text-green-800">Applied automatically — no code</span>
          )}
          {activeCodes.length > 4 ? <span className="self-center text-sm text-gray-600">+{activeCodes.length - 4} more codes</span> : null}
          <span className={`inline-flex items-center rounded-md border px-2.5 py-1 text-sm font-medium ${TIME_TONES[time.tone]}`}>🗓 {time.text}</span>
        </div>
        {onEdit || onReport ? (
          <div className="flex flex-wrap gap-2 border-t border-blue-100 pt-3">
            {onEdit ? <Button size="sm" onClick={onEdit}>{canPause(p.status) ? "Edit live offer" : "Edit"}</Button> : null}
            {onReport ? <Button size="sm" variant="secondary" onClick={onReport}>Report</Button> : null}
          </div>
        ) : null}
      </div>

      <AlertList alerts={alerts} />

      <div className="grid grid-cols-3 gap-2">
        <ViewStat label="Paid orders" value={limit ? `${used} / ${limit}` : used} hint={limit ? `${Math.max(0, limit - used - booked)} left` : "no limit"} />
        <ViewStat label="Booked, not paid" value={booked} hint={booked ? "hold the offer" : "none"} />
        <ViewStat label="Per customer" value={perCustomer ?? "∞"} hint={perCustomer ? `order${Number(perCustomer) === 1 ? "" : "s"} per customer` : "no limit"} />
      </div>

      <BudgetView budget={budget} currencySymbol={currencySymbol} booked={booked} />

      <ViewSection title="What customers get">
        <DirectoryViewFields
          fields={[
            { label: "Discount", value: <strong>{valueLabel(p, currencySymbol)}</strong> },
            amountItems ? { label: "How it's taken off", value: isAmountOnce(p) ? "Once on the order, shared by the pieces" : "On every piece" } : null,
            itemScope ? {
              label: "Applies to",
              value: names.length ? (
                <span className="flex flex-wrap gap-1">
                  <span className="text-gray-500 mr-1">{labelOf(ITEM_TARGET_TYPES, p.targetType)}:</span>
                  {names.map((n) => <span key={n} className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-800">{n}</span>)}
                </span>
              ) : labelOf(ITEM_TARGET_TYPES, p.targetType),
            } : { label: "Applies to", value: "The whole order (service fee not included)" },
            addOnsLabel(p) ? { label: "Add-ons", value: addOnsLabel(p) } : null,
            Number(p.maxDiscountCap) > 0 && !isAmountOnce(p) ? { label: "Most off one order", value: money(p.maxDiscountCap, currencySymbol) } : null,
            minSpend || maxSpend ? {
              label: itemScope ? "Spend on these items" : "Laundry total",
              value: [minSpend ? `over ${minSpend}` : null, maxSpend ? `up to ${maxSpend}` : null].filter(Boolean).join(", "),
            } : null,
            p.minQuantity ? { label: "Min items", value: p.minQuantity } : null,
          ]}
        />
      </ViewSection>

      <ViewSection title="Who can use it">
        <DirectoryViewFields
          fields={[
            { label: "How", value: p.activationType === "coupon_required" ? "Customer enters a code at checkout" : "Applied automatically" },
            { label: "Visibility", value: labelOf(VISIBILITY_OPTIONS, p.visibility) },
            firstOrder === "only" ? { label: "Customers", value: "New customers — first order only" }
              : firstOrder === "never" ? { label: "Customers", value: "Not on a customer's first order" } : null,
            conds.filter((c) => c.conditionType && c.conditionType !== "FIRST_ORDER").length
              ? { label: "Audience rules", value: `${conds.filter((c) => c.conditionType && c.conditionType !== "FIRST_ORDER").length} more rule(s) — see Edit → Audience` }
              : null,
          ]}
        />
        {coupons.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {coupons.map((c) => (
              <span
                key={c.id || c.code}
                className={`font-mono text-xs px-2 py-1 rounded-md border ${c.isActive === false ? "border-gray-200 text-gray-400 line-through" : "border-gray-300 text-gray-800 bg-white"}`}
                title={c.isActive === false ? "Deactivated" : undefined}
              >
                {c.code}
                <span className="font-sans text-gray-500"> · {codeUsageText(c)}</span>
              </span>
            ))}
          </div>
        )}
        {coupons.length > 0 && p.activationType === "coupon_required" ? (
          <p className="m-0 mt-2 text-sm text-gray-700">
            <strong>Code uses:</strong>{" "}
            {codeLimitModeOf(coupons) === "each"
              ? `each code has its own limit${limit ? `, and at most ${limit} orders in total` : ""}.`
              : limit
                ? `${limit} in total${coupons.length > 1 ? ", all codes added together" : ""} (${Math.max(0, limit - used - booked)} left).`
                : "no limit."}
          </p>
        ) : null}
      </ViewSection>

      <ViewSection title="Where & when">
        <DirectoryViewFields
          fields={[
            { label: "Zones", value: zoneText },
            { label: "Currency", value: p.currency || "—" },
            { label: "Starts", value: fmtDay(promotionDay(p, "start"), p.startTime || "00:00") || "When published" },
            {
              label: "Ends",
              value: promotionDay(p, "end")
                ? <span>{fmtDay(promotionDay(p, "end"), p.endTime || "23:59")} <span className="text-gray-500">· {time.text}</span></span>
                : "No end date — runs until paused",
            },
            dayText || windowText ? { label: "Only on", value: [dayText, windowText].filter(Boolean).join(" · ") } : null,
          ]}
        />
      </ViewSection>

      <ViewSection title="Rules">
        <DirectoryViewFields
          fields={[
            campaign && !isOwnBudget(campaign)
              ? { label: "Budget from", value: `Campaign “${campaign.name}” · ${campaignStatusLabel(campaign.status)}` }
              : null,
            { label: "Other offers", value: p.stackable ? `Combines with them${p.stackGroup ? ` (group ${p.stackGroup})` : ""}` : "Doesn't combine — the customer gets the single best offer" },
            { label: "Priority", value: `${p.priority ?? 50} (higher wins a tie)` },
            shopSharePercent != null ? {
              label: "Discount paid by",
              value: Number(shopSharePercent) <= 0 ? "Admin (platform) — shop earning unchanged"
                : Number(shopSharePercent) >= 100 ? "Shop — taken off its earning"
                : `Shop ${shopSharePercent}% · admin ${100 - Number(shopSharePercent)}%`,
            } : null,
            p.description ? { label: "Note", value: p.description } : null,
          ]}
        />
      </ViewSection>

    </div>
  );
}

export default function PromotionsPage() {
  const toast = useToaster();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("active");
  const [campaignFilter, setCampaignFilter] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const [showForm, setShowForm] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [form, setForm] = useState(INITIAL_FORM());
  const [editId, setEditId] = useState(null);
  const [typeLocked, setTypeLocked] = useState(false);
  const [editLoadingId, setEditLoadingId] = useState(null);
  const [viewRow, setViewRow] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [publishTarget, setPublishTarget] = useState(null);
  const [reportRow, setReportRow] = useState(null);
  const [showSimulate, setShowSimulate] = useState(false);
  const [showQuick, setShowQuick] = useState(false);
  // The full form was opened from Create promotion's "More options": it can go back there.
  const [fromQuick, setFromQuick] = useState(false);
  const [resumeQuick, setResumeQuick] = useState(false);
  const [confirmBack, setConfirmBack] = useState(false);
  const [liveEdit, setLiveEdit] = useState(null);

  const { data, isLoading } = useGetPromotionsQuery({
    page, limit: 20, status: statusFilter || undefined, campaignId: campaignFilter || undefined,
  });
  const { data: campaignsData } = useGetCampaignsQuery({ limit: 200 });
  const campaignById = useMemo(
    () => new Map((campaignsData?.rows || []).map((c) => [String(c.id), c])),
    [campaignsData]
  );
  /** The promotion's campaign: from the row when the API includes it, else from the campaign list. */
  const campaignOf = useCallback(
    (p) => (p?.campaignId ? p.campaign || campaignById.get(String(p.campaignId)) || null : null),
    [campaignById]
  );
  /** Why new orders cannot use a live promotion because of its campaign, or null. */
  const campaignStop = useCallback((p) => {
    if (!p || !LIVE_PROMOTION_STATUSES.includes(p.status)) return null;
    if (p.campaignStopReason !== undefined) return p.campaignStopReason;
    return campaignStopReason(campaignOf(p));
  }, [campaignOf]);
  const { data: zonesData } = useGetAllZonesQuery();

  // Catalog lists feed the target picker and catalog conditions, and name the targets in
  // the View popup — only needed while the wizard or the View popup is open.
  const skipCatalog = !showForm && !viewRow;
  const { data: servicesResp } = useGetAllServicesQuery(undefined, { skip: skipCatalog });
  const { data: categoriesResp } = useGetCategoriesQuery(undefined, { skip: skipCatalog });
  const { data: subCatsResp } = useGetSubCategoriesQuery(undefined, { skip: skipCatalog });
  const { data: addonsResp } = useGetAllAddOnServicesQuery(undefined, { skip: skipCatalog });

  // Bulk deals pick services, then their items (with prices for "normally £X").
  // Item offers pick services first too (only those services' items are listed).
  const dealsApi = useServiceItemCatalog(showForm && ["bundle", "item_discount", "service_discount"].includes(form.benefitType));
  const [showHelp, setShowHelp] = useState(false);
  // Who pays promotion discounts (Runtime checks); staff without access simply don't see it.
  const { data: runtimeData } = useGetRuntimeSettingsQuery(undefined, { skip: !viewRow });
  const promoShopSharePercent = runtimeData?.data?.settings?.promotionShopSharePercent?.value ?? null;
  // After Next / Save found a problem, the step shows it in red until it is fixed.
  const [triedStep, setTriedStep] = useState(false);

  const [fetchPromotion] = useLazyGetPromotionByIdQuery();
  const [createPromotion, { isLoading: creating }] = useCreatePromotionMutation();
  const [updatePromotion, { isLoading: updating }] = useUpdatePromotionMutation();
  const [publishPromotion, { isLoading: publishing }] = usePublishPromotionMutation();
  const [pausePromotion] = usePausePromotionMutation();
  const [archivePromotion, { isLoading: archiving }] = useArchivePromotionMutation();
  const [clonePromotion] = useClonePromotionMutation();
  // Publish, pause, archive, clone and simulate are POST on the server (create); edits are PUT (update).
  const { canCreate, canUpdate } = useAccess("promotion");
  const saving = creating || updating;

  const promotions = data?.rows || [];
  const totalCount = data?.count || 0;

  const zones = useMemo(() => {
    const raw = zonesData?.data ?? zonesData;
    return Array.isArray(raw) ? raw : raw?.zones ?? raw?.data ?? [];
  }, [zonesData]);
  const zoneName = useCallback(
    (id) => {
      const z = zones.find((x) => String(x.id ?? x._id) === String(id));
      return z ? z.name ?? z.zoneName : `Zone ${id}`;
    },
    [zones]
  );

  // Currency: the admin's choice, else the one the promotion's zones share (the backend's rule).
  const { units: currencyUnits, symbolOf } = useCurrencyUnits();
  const zonesCurrency = useMemo(
    () => promotionZonesCurrency(form, zones, currencyUnits),
    [form, zones, currencyUnits]
  );
  const formCurrency = promotionCurrency(form, zonesCurrency);
  const formSymbol = symbolOf(formCurrency);
  const currencyRules = { zonesCurrency, currencySymbol: formSymbol, serviceOf: dealsApi.serviceOf, nameOf: dealsApi.nameOf };
  // Problems on each step (Review has none of its own): shown on the step tabs and Review.
  const stepErrors = STEPS.map((_, i) => (i < STEPS.length - 1 ? validateStep(i, form, dealsApi.priceOf, currencyRules) : null));

  const campaignOptions = useMemo(() => [
    { value: "", label: "None (own limits)" },
    ...(campaignsData?.rows || [])
      .filter((c) => !CLOSED_CAMPAIGN_STATUSES.includes(c.status) || String(c.id) === String(form.campaignId))
      .map((c) => ({ value: String(c.id), label: c.status === "active" ? c.name : `${c.name} (${campaignStatusLabel(c.status)})` })),
  ], [campaignsData, form.campaignId]);
  const campaignFilterOptions = useMemo(() => [
    { value: "", label: "All campaigns" },
    ...(campaignsData?.rows || []).map((c) => ({ value: String(c.id), label: c.name })),
  ], [campaignsData]);
  const formCampaign = form.campaignId ? campaignById.get(String(form.campaignId)) || null : null;
  const formCampaignStop = campaignStopReason(formCampaign);

  const catalogOptions = useMemo(() => {
    const opt = (list, kind) => list.map((x) => ({
      value: String(x.id ?? x._id),
      label: x.name ?? x.serviceName ?? x.categoryName ?? x.subCategoryName ?? x.addonName ?? x.title ?? `${kind} ${x.id}`,
      price: x.price,
    }));
    return {
      service: opt(extractList(servicesResp, "services", "data"), "Service"),
      category: opt(extractList(categoriesResp, "categories", "data"), "Category"),
      subCategory: opt(extractList(subCatsResp, "subCategories", "subCat", "data"), "Item"),
      addon: opt(extractList(addonsResp, "addOnServices", "addons", "data"), "Add-on"),
    };
  }, [servicesResp, categoriesResp, subCatsResp, addonsResp]);

  const setField = useCallback((k, v) => setForm((prev) => ({ ...prev, [k]: v })), []);

  // Benefit type drives discountMode / targetType defaults — reset dependent fields.
  const setBenefitType = (bt) => setForm((prev) => ({
    ...prev,
    benefitType: bt,
    // Keep the admin's % / £ choice only between types that both offer it; a mode forced
    // by the previous type (e.g. £ for Delivery Discount) must not carry over.
    discountMode: MODE_CHOICE_TYPES.includes(bt)
      ? (MODE_CHOICE_TYPES.includes(prev.benefitType) && prev.discountMode) || "percent"
      : FORCED_MODE[bt] || "percent",
    targetType: defaultTargetType(bt),
    targetIds: [],
    visibility: visibilityOffered(prev.visibility, { ...prev, benefitType: bt }) ? prev.visibility : "public",
  }));

  // "Private — code only" has no meaning without a code; a new coupon offer starts private
  // (customers who have the code use it). The admin can still pick Public to list it.
  const setActivationType = (activationType) => setForm((prev) => {
    let visibility = visibilityOffered(prev.visibility, { ...prev, activationType }) ? prev.visibility : "public";
    if (activationType === "coupon_required" && prev.activationType !== "coupon_required" && visibility === "public") {
      visibility = "private_code";
    }
    return { ...prev, activationType, visibility };
  });

  // What the form looked like when it opened: closing asks first when anything changed.
  const openedFormRef = useRef("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const wizardTopRef = useRef(null);

  const openForm = (nextForm) => {
    openedFormRef.current = JSON.stringify(nextForm);
    setForm(nextForm);
    setConfirmDiscard(false);
    setWizardStep(0);
    setTriedStep(false);
    setFromQuick(false);
    setShowForm(true);
  };
  const closeFormNow = () => {
    setConfirmDiscard(false);
    setShowForm(false);
  };
  // Back to the simple Create promotion form, with its answers as they were.
  const backToQuickNow = () => {
    setConfirmBack(false);
    setShowForm(false);
    setResumeQuick(true);
    setShowQuick(true);
  };
  const requestBackToQuick = () => {
    if (JSON.stringify(form) !== openedFormRef.current) setConfirmBack(true);
    else backToQuickNow();
  };
  // Escape, Cancel and the close paths all come here, so typed work is never lost by accident.
  const requestCloseForm = () => {
    if (JSON.stringify(form) !== openedFormRef.current) setConfirmDiscard(true);
    else closeFormNow();
  };

  // Every step starts at its top, not where the previous step was scrolled to.
  useEffect(() => {
    if (!showForm) return;
    wizardTopRef.current?.closest(".jd-modal__b")?.scrollTo({ top: 0 });
  }, [wizardStep, showForm]);

  const openCreate = (preset = {}) => {
    setEditId(null);
    setTypeLocked(false);
    openForm({ ...INITIAL_FORM(), ...preset });
  };

  // Links from the Campaigns page: add a promotion into a campaign, or open one.
  useEffect(() => {
    const wantsNew = searchParams.get("new") === "1";
    const viewId = searchParams.get("view");
    if (!wantsNew && !viewId) return;
    const next = new URLSearchParams(searchParams);
    next.delete("new");
    next.delete("campaign");
    next.delete("view");
    setSearchParams(next, { replace: true });
    if (wantsNew) {
      if (!canCreate) {
        toast.error("View only: your account cannot add promotions.");
        return;
      }
      const campaignId = searchParams.get("campaign") || "";
      openCreate(campaignId ? { campaignId } : {});
      return;
    }
    fetchPromotion(Number(viewId)).unwrap()
      .then((res) => setViewRow(res?.data ?? res))
      .catch(() => toast.error("Promotion not found"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Edit loads the full detail — list rows carry no conditions / overrides.
  const openEdit = async (row) => {
    setEditLoadingId(row.id);
    try {
      const res = await fetchPromotion(row.id).unwrap();
      const promo = res?.data ?? res;
      setEditId(row.id);
      setTypeLocked(isTypeLocked(promo));
      // What it already has, so Total Uses and Budget can't be set below it.
      const c = promo.campaign || campaignOf(row);
      openForm({
        ...formFromPromotion(promo),
        taken: {
          orders: Number(promo.globalUsedCount || 0) + Number(promo.globalReservedCount || 0),
          budgetMinor: c && isOwnBudget(c) ? budgetTakenMinor(c) : 0,
        },
      });
    } catch (err) {
      toast.error(err?.data?.message || "Failed to load promotion");
    } finally {
      setEditLoadingId(null);
    }
  };

  // Live offer: change name, end date, limits and budget without pausing.
  const openLiveEdit = (row) => {
    const c = campaignOf(row);
    setLiveEdit({
      id: row.id,
      name: row.name,
      endDate: promotionDay(row, "end"),
      endTime: row.endTime && row.endTime !== "23:59" ? row.endTime : "",
      globalUsageLimit: row.globalUsageLimit,
      perCustomerLimit: row.perCustomerLimit,
      budget: c && isOwnBudget(c) && c.budgetMinor != null ? c.budgetMinor / 100 : "",
      currencySymbol: symbolOf(row.currency),
      sharedBudgetName: c && !isOwnBudget(c) ? c.name : null,
      taken: (row.globalUsedCount || 0) + (row.globalReservedCount || 0),
      takenBudgetMinor: c && isOwnBudget(c) ? budgetTakenMinor(c) : 0,
      startDay: promotionDay(row, "start"),
      startText: promotionDay(row, "start") ? `${shortDay(promotionDay(row, "start"))}, ${row.startTime || "00:00"}` : "",
      // What can't change while live, in plain words.
      summary: promotionSummary(formFromPromotion(row), zoneName, catalogOptions, null, symbolOf(row.currency)).slice(0, 2).join(" · "),
      codes: (row.couponCodes || []).filter((cc) => cc.isActive !== false).map((cc) => cc.code),
    });
  };

  // Moving forward validates every step in between.
  const showStepProblem = (s) => {
    setWizardStep(s);
    setTriedStep(true);
    wizardTopRef.current?.closest(".jd-modal__b")?.scrollTo({ top: 0, behavior: "smooth" });
  };
  const goToStep = (target) => {
    for (let s = wizardStep; s < target; s += 1) {
      if (stepErrors[s]) {
        showStepProblem(s);
        return;
      }
    }
    setWizardStep(target);
  };

  // Save; with goLive the promotion is published straight away (like Create promotion's "Save & go live").
  const handleSave = async (goLive = false) => {
    if (saving || publishing) return;
    const bad = stepErrors.findIndex(Boolean);
    if (bad !== -1) {
      showStepProblem(bad);
      return;
    }
    try {
      const payload = buildPayload(form, { zonesCurrency });
      let id = editId;
      if (editId) {
        await updatePromotion({ id: editId, ...payload }).unwrap();
      } else {
        const res = await createPromotion(payload).unwrap();
        id = (res?.data ?? res)?.id;
      }
      if (goLive && id) {
        const pub = await publishPromotion({ id }).unwrap();
        const scheduled = (pub?.data ?? pub)?.status === "scheduled";
        setStatusFilter(scheduled ? "scheduled" : "active");
        setPage(1);
        toast.success(scheduled ? `"${payload.name}" is scheduled` : `"${payload.name}" is live`);
      } else if (editId) {
        toast.success("Promotion updated");
      } else {
        // The list opens on Live, where a new draft would not be listed: show drafts.
        setStatusFilter("draft");
        setPage(1);
        toast.success(`"${payload.name}" saved as a draft`);
      }
      closeFormNow();
    } catch (err) {
      toast.error(err?.data?.message || "Failed to save");
    }
  };

  const handlePublish = async () => {
    if (!publishTarget) return;
    const scope = publishTarget.zoneScopeMode || "all";
    const zones = parseJson(publishTarget.zoneIds, []) || [];
    if (scope !== "all" && !zones.length) {
      toast.error("This draft has no zones saved. Open Edit → Geography, select zones, then Save on Review before publishing.");
      return;
    }
    try {
      const res = await publishPromotion({ id: publishTarget.id }).unwrap();
      const blockedBy = campaignStopReason(campaignOf(publishTarget));
      toast.success(
        blockedBy
          ? `Promotion published. It will not apply to orders until the campaign "${campaignOf(publishTarget)?.name}" runs.`
          : res?.data?.status === "scheduled" ? "Promotion scheduled" : "Promotion published & active"
      );
      setPublishTarget(null);
    } catch (err) { toast.error(err?.data?.message || "Publish failed"); }
  };
  const handlePause = async (id) => {
    try {
      await pausePromotion({ id }).unwrap();
      toast.success("Promotion paused — orders that already have it keep the discount");
    } catch (err) { toast.error(err?.data?.message || "Pause failed"); }
  };
  const handleArchive = async () => {
    if (!archiveTarget) return;
    try {
      await archivePromotion({ id: archiveTarget.id }).unwrap();
      toast.success("Promotion archived");
      setArchiveTarget(null);
    } catch (err) { toast.error(err?.data?.message || "Archive failed"); }
  };
  const handleClone = async (id) => {
    try {
      await clonePromotion(id).unwrap();
      toast.success("Promotion cloned as draft");
    } catch (err) { toast.error(err?.data?.message || "Clone failed"); }
  };

  /* ─── Table ──────────────────────────────────────────────────────────────── */

  const columns = [
    {
      key: "promotion",
      header: "Promotion",
      render: (row) => <DirectoryIdentity name={row.name} meta={[valueLabel(row, symbolOf(row.currency)), onLabel(row), whoLabel(row)].filter(Boolean).join(" · ")} />,
    },
    {
      key: "status",
      header: "Status",
      render: (row) => {
        // One status: a live offer its budget stops shows why, instead of "Live".
        const stop = campaignStop(row);
        return stop ? (
          <span title="New orders can't use it. Orders already booked keep the full discount.">
            <DirectoryDotPill tone="warning">{stopReasonText(stop, campaignOf(row))}</DirectoryDotPill>
          </span>
        ) : (
          <DirectoryDotPill tone={STATUS_TONES[row.status] || "neutral"}>{statusLabel(row.status)}</DirectoryDotPill>
        );
      },
    },
    {
      key: "budget",
      header: "Budget",
      render: (row) => {
        const c = campaignOf(row);
        if (!c) return <span className="text-gray-400">No limit</span>;
        if (!isOwnBudget(c)) return <span title="Campaign budget, shared with other promotions">Campaign · {c.name}</span>;
        const sym = symbolOf(c.currency || row.currency);
        return c.budgetMinor == null ? "No limit" : `${moneyFromMinor(budgetTakenMinor(c), sym)} of ${moneyFromMinor(c.budgetMinor, sym)}`;
      },
    },
    {
      key: "usage",
      header: "Orders",
      // Booked = holds the offer, not paid yet; paid = done. Both count towards Total orders.
      render: (row) => {
        // Orders getting money off (or not priced yet); a hold priced at £0 is not counted.
        const booked = row.bookedCount ?? row.globalReservedCount ?? 0;
        const paid = row.globalUsedCount || 0;
        return (
          <div className="flex flex-col">
            <span>{booked} booked · {paid} paid</span>
            {row.globalUsageLimit ? <span className="text-xs text-gray-500">of {row.globalUsageLimit} allowed</span> : null}
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <DirectoryActions>
          <DirectoryActionView onClick={() => setViewRow(row)} />
          <DirectoryActionIcon title="Report" onClick={() => setReportRow(row)}>
            <TbChartBar size={16} className="text-blue-600" />
          </DirectoryActionIcon>
          {canUpdate && canEdit(row.status) && (
            <DirectoryActionEdit onClick={() => openEdit(row)} disabled={editLoadingId === row.id} />
          )}
          {canUpdate && canPause(row.status) && (
            <DirectoryActionEdit onClick={() => openLiveEdit(row)} />
          )}
          {canCreate && canPublish(row.status) && (
            <DirectoryActionIcon title="Publish" onClick={() => setPublishTarget(row)}>
              <TbPlayerPlay size={16} className="text-green-600" />
            </DirectoryActionIcon>
          )}
          {canCreate && canPause(row.status) && (
            <DirectoryActionIcon title="Pause (stops new orders only)" onClick={() => handlePause(row.id)}>
              <TbPlayerPause size={16} className="text-yellow-600" />
            </DirectoryActionIcon>
          )}
          {canCreate && (
            <DirectoryActionIcon title="Clone" onClick={() => handleClone(row.id)}>
              <TbCopy size={16} />
            </DirectoryActionIcon>
          )}
          {canCreate && canArchive(row.status) && (
            <DirectoryActionIcon tone="danger" title="Archive" onClick={() => setArchiveTarget(row)}>
              <TbArchive size={16} />
            </DirectoryActionIcon>
          )}
        </DirectoryActions>
      ),
    },
  ];

  /* ─── Wizard Steps ───────────────────────────────────────────────────────── */

  const mode = effectiveMode(form);
  const itemScope = ITEM_SCOPE_TYPES.includes(form.benefitType);
  const capVisible = showsCap(form);
  // A sample order through the offer as set (whole order, services, categories or chosen items).
  const exampleOn = form.benefitType === "basket_discount" ? "order"
    : ["service_discount", "category_discount"].includes(form.benefitType) ? "service"
    : form.benefitType === "item_discount" && form.targetType === "subCategory" ? "item"
    : form.benefitType === "item_discount" && ["service", "category"].includes(form.targetType) ? "service"
    : null;
  const wizardExample = exampleOn && Number(form.discountValue) > 0 && (mode === "percent" || mode === "amount")
    ? {
      // The admin's own items and prices where the catalog has them, else sample ones.
      lines: catalogSampleOrder({
        on: exampleOn,
        items: form.benefitType === "category_discount" ? [] : dealsApi.catalog.item,
        itemIds: exampleOn === "item" ? form.targetIds : [],
        serviceIds: exampleOn === "item" ? (form.keptConfig?.onlyServiceIds || []) : exampleOn === "service" && form.targetType === "service" ? form.targetIds : [],
      }),
      offer: {
        on: exampleOn,
        mode,
        value: Number(form.discountValue),
        cap: capVisible && Number(form.maxDiscountCap) > 0 ? Number(form.maxDiscountCap) : null,
        min: Number(form.minSubtotal) > 0 ? Number(form.minSubtotal) : null,
        amountApplies: amountAppliesOf(form),
        addOns: addOnsOf(form),
      },
    }
    : null;
  // Item, category and service discounts measure spend / quantity on their own items only.
  const offerItemsOnly = ITEM_SCOPE_TYPES.includes(form.benefitType);
  const perCustomerLock = lockedPerCustomerLimit(form);
  const mainValueText = form.discountValue === "" ? "" : mode === "percent" ? `${form.discountValue}%` : money(form.discountValue, formSymbol);
  // Amount in examples and hints, in the promotion's currency ("£30", or "30" when unknown).
  const example = (n) => `${currencyPrefix(formSymbol)}${n}`;
  const overrideZones = zones.filter((z) => overrideAllowed(form, String(z.id ?? z._id)));

  const setOverrideZones = (ids) => setField(
    "zoneOverrides",
    ids.map((zoneId) => form.zoneOverrides.find((o) => o.zoneId === zoneId)
      || { zoneId, discountValue: "", maxDiscountCap: "", minSubtotal: "" })
  );
  const patchOverride = (zoneId, k, v) => setField(
    "zoneOverrides",
    form.zoneOverrides.map((o) => (o.zoneId === zoneId ? { ...o, [k]: v } : o))
  );

  const renderTargetPicker = () => {
    const kind = form.targetType;
    const labels = { service: "service(s)", category: "categor(y/ies)", subCategory: "item(s)", addon: "add-on(s)" };
    return (
      <div className="space-y-4">
        {TARGET_TYPE_CHOICE.includes(form.benefitType) && (
          <Field label="Apply to *" hint={form.benefitType === "bundle" ? "Pieces of everything you select here count together towards the deal" : undefined}>
            <Select
              options={ITEM_TARGET_TYPES}
              value={form.targetType}
              onChange={(v) => setForm((prev) => ({ ...prev, targetType: v, targetIds: [] }))}
            />
          </Field>
        )}
        {kind === "subCategory" && form.benefitType === "item_discount" && (
          <Field label="Service" hint="Optional. Lists only that service's items, and the discount counts them only when cleaned in it. Empty = any service">
            <CatalogMultiSelect
              options={dealsApi.catalog.service}
              selectedIds={(form.keptConfig?.onlyServiceIds || []).map(String)}
              onChange={(ids) => setForm((prev) => {
                const keep = new Set(ids.map(String));
                const { onlyServiceIds: _old, ...rest } = prev.keptConfig || {};
                return {
                  ...prev,
                  keptConfig: ids.length ? { ...rest, onlyServiceIds: ids.map(Number) } : rest,
                  targetIds: ids.length ? prev.targetIds.filter((id) => keep.has(dealsApi.serviceOf(id))) : prev.targetIds,
                };
              })}
              placeholder="Any service"
            />
          </Field>
        )}
        {kind !== "all" && catalogOptions[kind] && (
          <Field label={`Select ${labels[kind]} *`}>
            <CatalogMultiSelect
              options={kind === "subCategory" && form.benefitType === "item_discount" && form.keptConfig?.onlyServiceIds?.length
                ? dealsApi.itemsInServices(form.keptConfig.onlyServiceIds)
                : catalogOptions[kind]}
              selectedIds={form.targetIds}
              onChange={(ids) => setField("targetIds", ids)}
              placeholder={`Select one or more ${labels[kind]}…`}
            />
          </Field>
        )}
        {asksAddOns(form) && (
          <Field
            label="Add-ons on these items"
            hint={form.addOns === "include"
              ? "Add-ons (e.g. stain removal) on a garment in this offer get the discount too"
              : "Only the garments get the discount; their add-ons are full price"}
          >
            <Select
              options={[{ value: "exclude", label: "Not included" }, { value: "include", label: "Included" }]}
              value={form.addOns}
              onChange={(v) => setField("addOns", v || "exclude")}
            />
          </Field>
        )}
      </div>
    );
  };

  const renderStep = () => {
    switch (wizardStep) {
      case 0: // Benefit
        return (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                <TbDiscount className="text-blue-600" size={18} /> Promotion Benefit
              </div>
              <Field label="Promotion Name *" hint="Customers see this name on their order">
                <Input value={form.name} onChange={(e) => setField("name", e.target.value)} placeholder="e.g. First Order 20% Off" />
              </Field>
              <Field label="Description" hint="Optional. A short note on what the promotion is for">
                <Textarea value={form.description} onChange={(e) => setField("description", e.target.value)} rows={2} />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Campaign" hint="Optional. Only when several promotions share one budget, dates and on/off switch. For one promotion, use Budget on the Limits step">
                  <Select options={campaignOptions} value={form.campaignId} onChange={(v) => setField("campaignId", v ?? "")} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field
                  label="Benefit Type *"
                  hint={typeLocked
                    ? "Fixed once published, because orders may already hold this offer. Create a new promotion for a different type."
                    : BENEFIT_HELP[form.benefitType] || "Decides which settings the next steps ask for"}
                >
                  <Select options={benefitTypeOptions(form.benefitType)} value={form.benefitType} onChange={setBenefitType} disabled={typeLocked} />
                </Field>
                {MODE_CHOICE_TYPES.includes(form.benefitType) && (
                  <Field label="Discount Mode *">
                    <Select options={discountModes(formSymbol)} value={form.discountMode} onChange={(v) => setField("discountMode", v)} />
                  </Field>
                )}
                {itemScope && form.benefitType !== "bundle" && mode === "amount" && (
                  <Field
                    label="How is the amount taken off? *"
                    hint={amountAppliesOf(form) === "each"
                      ? `Off every piece: ${example(Number(form.discountValue) || 5)} × 3 shirts = ${example((Number(form.discountValue) || 5) * 3)} off. Use Max Discount Cap to limit the total.`
                      : `Once, shared by all the matching pieces: ${example(Number(form.discountValue) || 20)} off in total, never more than they cost.`}
                  >
                    <Select
                      options={[{ value: "once", label: "Once on the order (shared)" }, { value: "each", label: "On every piece" }]}
                      value={amountAppliesOf(form)}
                      onChange={(v) => setField("amountApplies", v || "once")}
                    />
                  </Field>
                )}
              </div>
              <div className="flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => setShowHelp(true)}>How discounts work · examples</Button>
              </div>
              {formCampaignStop && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {stopReasonText(formCampaignStop, formCampaign)}: this promotion will not run, even once published,
                  until the campaign &ldquo;{formCampaign?.name}&rdquo; runs
                  {formCampaign?.status === "draft" ? " (set the campaign to Active on the Campaigns page)" : ""}.
                </p>
              )}
              {DELIVERY_TYPES.includes(form.benefitType) && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Delivery is free today, so there is no delivery fee to discount. This promotion will save nothing
                  until a delivery fee is added. It never discounts the service fee.
                </p>
              )}
              {form.benefitType === "cashback" && (
                <p className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                  Cashback does not lower this order's price. It is worked out on the final invoice and added to the
                  customer's credit after delivery (once paid). The credit is used automatically on their next order.
                  Campaign budget counts the cashback.
                </p>
              )}
              {form.benefitType === "bundle" && (
                <>
                  <p className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                    Example: 10 T-shirts for {example(30)} when one is {example("4.50")}. Every full group costs the deal price; pieces left
                    over pay the normal price (12 T-shirts = {example(30)} + 2 × {example("4.50")}). Each deal counts only its own items, and
                    the cheapest pieces are grouped first. Worked out on the final invoice.
                  </p>
                  <BulkDealsEditor deals={form.deals} onChange={(deals) => setField("deals", deals)} api={dealsApi} currencySymbol={formSymbol} />
                  <div className="grid grid-cols-2 gap-4">
                    <Field label={labelWithCurrency("Max Discount Cap", formSymbol)} hint="Optional. Most these deals take off one order in total">
                      <Input type="number" min="0" step="0.01" value={form.maxDiscountCap} onChange={(e) => setField("maxDiscountCap", e.target.value)} placeholder="No cap" />
                    </Field>
                  </div>
                </>
              )}
              {needsValue(form.benefitType) && form.benefitType !== "bundle" && (
                <div className="grid grid-cols-2 gap-4">
                  <Field
                    label={valueFieldLabel(form, formSymbol)}
                    hint={form.benefitType === "fixed_price" ? "The customer pays this for the laundry (services and add-ons), whatever it would normally cost"
                      : form.benefitType === "bundle" ? `What ${bundleSize(form) || "these"} pieces cost together`
                      : mode === "percent" ? "1 – 100"
                      : isAmountOnce(form) ? "Taken off once, shared by the matching pieces"
                      : ITEM_SCOPE_TYPES.includes(form.benefitType) ? "Taken off every matching piece, not once. A piece never goes below zero."
                      : undefined}
                  >
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      max={mode === "percent" ? "100" : undefined}
                      value={form.discountValue}
                      onChange={(e) => setField("discountValue", e.target.value)}
                      placeholder={mode === "percent" ? "e.g. 20" : form.benefitType === "bundle" ? "e.g. 25.00" : "e.g. 5.00"}
                    />
                  </Field>
                  {form.benefitType === "fixed_price" && (
                    <Field
                      label={`${labelWithCurrency("Only for baskets up to", formSymbol)} *`}
                      hint={
                        Number(form.maxSubtotal) > Number(form.discountValue) && Number(form.discountValue) > 0
                          ? `Biggest saving on one order: ${money(Number(form.maxSubtotal) - Number(form.discountValue), formSymbol)}. Larger orders get no promotion.`
                          : "Larger orders get no promotion. Same as Maximum Subtotal on the Limits step."
                      }
                    >
                      <Input type="number" min="0" step="0.01" value={form.maxSubtotal} onChange={(e) => setField("maxSubtotal", e.target.value)} placeholder="e.g. 40.00" />
                    </Field>
                  )}
                  {capVisible && (
                    <Field label={labelWithCurrency(form.benefitType === "cashback" ? "Max Cashback" : "Max Discount Cap", formSymbol)} hint={form.benefitType === "cashback" ? "Most cashback one order can earn" : form.benefitType === "bundle" ? "Optional. Most this deal takes off one order in total, however many groups it has" : ITEM_SCOPE_TYPES.includes(form.benefitType) && mode === "amount" ? `Most this promotion takes off one order in total. Example: ${example(30)} here with ${example(30)} off each item gives ${example(30)} off these items altogether.` : "Caps the whole promotion's saving"}>
                      <Input type="number" min="0" step="0.01" value={form.maxDiscountCap} onChange={(e) => setField("maxDiscountCap", e.target.value)} placeholder="No cap" />
                    </Field>
                  )}
                </div>
              )}
              {form.benefitType === "first_x_orders_discount" && (
                <Field label="First N orders *" hint="Applies to each customer's first N orders. Also sets how many times a customer can use it.">
                  <Input type="number" min="1" step="1" value={form.firstOrders} onChange={(e) => setField("firstOrders", e.target.value)} placeholder="e.g. 3" />
                </Field>
              )}
            </div>
            {itemScope && form.benefitType !== "bundle" && (
              <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                  <TbTarget className="text-blue-600" size={18} /> Targets
                </div>
                {renderTargetPicker()}
              </div>
            )}
            {wizardExample && (
              <WorkedExample
                offer={wizardExample.offer}
                lines={wizardExample.lines}
                currencySymbol={formSymbol}
                title="Worked example (sample order)"
              />
            )}
          </div>
        );

      case 1: // Where
        return (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                <TbMapPin className="text-green-600" size={18} /> Zone Targeting
              </div>
              <Field label="Zone Scope" hint="Decided by the zone of the customer's collection address">
                <Select options={ZONE_SCOPES} value={form.zoneScopeMode} onChange={(v) => setField("zoneScopeMode", v)} />
              </Field>
              {form.zoneScopeMode !== "all" && (
                <Field label={form.zoneScopeMode === "excluded" ? "Exclude Zones *" : "Select Zones *"}>
                  <ZoneMultiSelect
                    zones={zones}
                    selectedIds={form.zoneIds}
                    onChange={(ids) => setField("zoneIds", ids)}
                  />
                </Field>
              )}
              <Field
                label="Currency *"
                hint={form.currency
                  ? "Every amount in this promotion (value, caps, minimums, budget) is in this currency"
                  : zonesCurrency
                    ? `The currency of the zones it applies to. Every amount in this promotion is in ${zonesCurrency}`
                    : "The zones it applies to do not share a currency: choose the one its amounts are in"}
              >
                <CurrencySelect
                  value={formCurrency}
                  onChange={(v) => setField("currency", v === zonesCurrency ? "" : v)}
                  error={!formCurrency}
                  aria-label="Promotion currency"
                />
              </Field>
              {formCurrency && zonesCurrency && formCurrency !== zonesCurrency ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Orders in these zones are in {zonesCurrency}, but this promotion is in {formCurrency}. Its amounts are
                  applied to those orders as they are, without conversion.
                </p>
              ) : null}
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                <TbMapPin className="text-teal-600" size={18} /> Zone Overrides
              </div>
              <p className="text-xs text-gray-500">
                Optional. Pick a zone only if it needs different numbers from the main settings; every other zone uses
                the main settings. The zone is the one of the customer&apos;s collection address. Blank fields use the main settings.
              </p>
              <ZoneMultiSelect
                zones={overrideZones}
                selectedIds={form.zoneOverrides.map((o) => o.zoneId).filter((id) => overrideAllowed(form, id))}
                onChange={setOverrideZones}
              />
              {form.zoneOverrides.filter((o) => overrideAllowed(form, o.zoneId)).map((o) => (
                <div key={o.zoneId} className="bg-gray-50 rounded-lg p-3 space-y-2">
                  <div className="text-sm font-medium text-gray-900">{zoneName(o.zoneId)}</div>
                  <div className="grid grid-cols-3 gap-3">
                    {needsValue(form.benefitType) && form.benefitType !== "bundle" && (
                      <Field
                        label={mode === "percent" && form.benefitType !== "fixed_price" ? "Value (%)" : labelWithCurrency(form.benefitType === "fixed_price" ? "Basket price" : "Value", formSymbol)}
                        hint={`${form.benefitType === "fixed_price" ? "Basket price" : form.benefitType === "bundle" ? `Price of ${bundleSize(form) || "N"} pieces` : "Discount"} for orders in this zone. Blank = main value${mainValueText ? ` (${mainValueText})` : ""}`}
                      >
                        <Input type="number" min="0" step="0.01" value={o.discountValue} onChange={(e) => patchOverride(o.zoneId, "discountValue", e.target.value)} placeholder={form.discountValue || "Default"} />
                      </Field>
                    )}
                    {capVisible && (
                      <Field label={labelWithCurrency("Cap", formSymbol)} hint={`Most this promotion can save on one order in this zone. Blank = main cap (${form.maxDiscountCap ? money(form.maxDiscountCap, formSymbol) : "no cap"})`}>
                        <Input type="number" min="0" step="0.01" value={o.maxDiscountCap} onChange={(e) => patchOverride(o.zoneId, "maxDiscountCap", e.target.value)} placeholder={form.maxDiscountCap || "Default"} />
                      </Field>
                    )}
                    <Field label={labelWithCurrency("Laundry total over", formSymbol)} hint={`Laundry total (service fee not included) the invoice must reach in this zone. Blank = main minimum (${form.minSubtotal ? money(form.minSubtotal, formSymbol) : "none"})`}>
                      <Input type="number" min="0" step="0.01" value={o.minSubtotal} onChange={(e) => patchOverride(o.zoneId, "minSubtotal", e.target.value)} placeholder={form.minSubtotal || "Default"} />
                    </Field>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );

      case 2: // Who
        return (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                <TbUsers className="text-orange-600" size={18} /> Activation & Visibility
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Activation" hint="Automatic: applies by itself. Coupon: the customer must enter a code when booking">
                  <Select options={ACTIVATION_TYPES} value={form.activationType} onChange={setActivationType} />
                </Field>
                <Field label="Customer Visibility" hint="Whether customers see the offer listed in the app before they order">
                  <Select
                    options={VISIBILITY_OPTIONS.filter((o) => o.value === form.visibility || visibilityOffered(o.value, form))}
                    value={form.visibility}
                    onChange={(v) => setField("visibility", v)}
                  />
                </Field>
              </div>
              {/* The codes sit right under the choice that needs them. */}
              {form.activationType === "coupon_required" && (
                <div className="rounded-xl border border-gray-200 p-4 space-y-3">
                  <div className="text-gray-900 font-semibold text-sm">Coupon Codes *</div>
                  <p className="text-xs text-gray-500">Customers type one of these when booking. Letters are saved in capitals.</p>
                  <CouponCodesBuilder
                    codes={form.couponCodes}
                    mode={form.codeLimitMode}
                    onChange={(v) => setField("couponCodes", v)}
                    onError={(message) => toast.error(message)}
                  />
                  {form.couponCodes.length ? (
                    <CodeLimitChoice
                      form={form}
                      setField={setField}
                    />
                  ) : null}
                </div>
              )}
              {form.visibility === "hidden" && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                  Hidden promotions are not listed in the apps. An automatic one can still be given on the invoice, shown as
                  “Special discount”. Choose Public if customers should see its name before they order.
                </p>
              )}
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                <TbUsers className="text-orange-600" size={18} /> Eligibility Conditions
              </div>
              {FIRST_ORDER_TYPES.includes(form.benefitType) ? (
                <p className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                  {form.benefitType === "first_order_discount"
                    ? "This type already goes only to customers placing their first order, so no customer rule is needed here."
                    : `This type already goes only to a customer's first ${isPosInt(form.firstOrders) ? form.firstOrders : "N"} orders, so no customer rule is needed here.`}{" "}
                  Add a rule only to narrow it further (payment method, collection day, what the order includes).
                </p>
              ) : (
                <p className="text-xs text-gray-500">Optional. Set elsewhere, so not repeated here: zones (Geography), basket minimums (Limits), days and times (Schedule).</p>
              )}
              <p className="text-xs text-gray-500">&quot;Must match&quot; conditions all apply (AND); at least one &quot;Any of&quot; condition must match (OR).</p>
              <PromotionConditionBuilder
                conditions={form.conditions}
                onChange={(v) => setField("conditions", v)}
                zones={zones}
                catalogOptions={catalogOptions}
                currencySymbol={formSymbol}
                hidden={(type) => conditionHidden(type, form.benefitType)}
              />
              {basketScopeWarning(form.benefitType, form.conditions) ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {basketScopeWarning(form.benefitType, form.conditions)}
                </p>
              ) : null}
            </div>
          </div>
        );

      case 3: // Limits
        return (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                <TbShoppingCart className="text-red-600" size={18} /> Usage Limits
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Total Uses (all customers)" hint="Stops after this many orders, all customers together. Blank = no limit">
                  <Input type="number" min="1" value={form.globalUsageLimit} onChange={(e) => setField("globalUsageLimit", e.target.value)} placeholder="No limit" />
                </Field>
                <Field
                  label={labelWithCurrency("Budget", formSymbol)}
                  hint={form.campaignId
                    ? "This promotion uses its campaign budget (Benefit step)"
                    : "Stops new orders when this much has been given away. Orders already booked keep the full discount. Blank = no limit"}
                >
                  <Input type="number" min="1" value={form.campaignId ? "" : form.budget} onChange={(e) => setField("budget", e.target.value)} placeholder={form.campaignId ? "Campaign budget" : "No limit"} disabled={Boolean(form.campaignId)} />
                </Field>
                {perCustomerLock ? (
                  <Field label="Uses per Customer" hint={perCustomerLock.reason}>
                    <Input type="text" value={perCustomerLock.value || "—"} readOnly disabled aria-readonly="true" />
                  </Field>
                ) : (
                  <Field label="Uses per Customer" hint="How many orders one customer can use it on. Empty = no limit">
                    <Input type="number" min="1" value={form.perCustomerLimit} onChange={(e) => setField("perCustomerLimit", e.target.value)} placeholder="No limit" />
                  </Field>
                )}
                {showsPeriodLimits(form.benefitType) && (
                  <>
                    <Field label="Per Customer, per Day" hint="Most uses by one customer in 24 hours">
                      <Input type="number" min="1" value={form.perDayLimit} onChange={(e) => setField("perDayLimit", e.target.value)} placeholder="No limit" />
                    </Field>
                    <Field label="Per Customer, per Week" hint="Most uses by one customer in 7 days">
                      <Input type="number" min="1" value={form.perWeekLimit} onChange={(e) => setField("perWeekLimit", e.target.value)} placeholder="No limit" />
                    </Field>
                  </>
                )}
              </div>
              {firstOrderLimitNote(form) ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {firstOrderLimitNote(form)}
                </p>
              ) : null}
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                <TbShoppingCart className="text-blue-600" size={18} /> Basket Requirements
              </div>
              <div className="grid grid-cols-3 gap-4">
                <Field label={labelWithCurrency(offerItemsOnly ? "Selected items total over" : "Laundry total over", formSymbol)} hint={offerItemsOnly ? "The selected items on the final invoice must come to at least this; other services do not count. Service fee not included. Blank = no minimum" : "The laundry total on the final invoice must reach this. Service fee not included. Blank = no minimum"}>
                  <Input type="number" min="0" step="0.01" value={form.minSubtotal} onChange={(e) => setField("minSubtotal", e.target.value)} placeholder="No minimum" />
                </Field>
                <Field label={labelWithCurrency("Maximum Subtotal", formSymbol)} hint={offerItemsOnly ? "No offer when the selected items come to more than this; other services do not count. Blank = no maximum" : "No offer when the laundry total is above this. Blank = no maximum"}>
                  <Input type="number" min="0" step="0.01" value={form.maxSubtotal} onChange={(e) => setField("maxSubtotal", e.target.value)} placeholder="No maximum" />
                </Field>
                <Field label="Minimum Quantity" hint={offerItemsOnly ? "Fewest selected items on the invoice; items from other services do not count. Blank = no minimum" : "Fewest items on the invoice, add-ons included. Blank = no minimum"}>
                  <Input type="number" min="1" value={form.minQuantity} onChange={(e) => setField("minQuantity", e.target.value)} placeholder="No minimum" />
                </Field>
              </div>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                <TbDiscount className="text-indigo-600" size={18} /> Priority & Stacking
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Priority (higher wins)" hint="0 – 1000. When promotions can't be combined, the customer gets the one that saves the most. Priority only breaks a tie (higher wins)">
                  <Input type="number" step="1" value={form.priority} onChange={(e) => setField("priority", e.target.value)} placeholder="50" />
                </Field>
                <Field label="Stackable" hint="Off: if another promotion also applies, the customer gets whichever saves more. On: it is added to other promotions that can also combine">
                  <div className="pt-2">
                    <Toggle checked={form.stackable} onChange={(e) => setField("stackable", e.target.checked)} label="Can combine with other promotions" />
                  </div>
                </Field>
              </div>
              {form.stackable && (
                <Field label="Stack Group" hint="Promotions in the same group never combine with each other, even if both can combine">
                  <Input value={form.stackGroup} onChange={(e) => setField("stackGroup", e.target.value)} placeholder="e.g. delivery" maxLength={50} />
                </Field>
              )}
            </div>
            <p className="text-xs text-gray-500">
              The discount is always worked out again on the shop&apos;s final invoice, until that invoice is paid.
            </p>
          </div>
        );

      case 4: // Schedule
        return (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                <TbCalendarEvent className="text-indigo-600" size={18} /> Schedule
              </div>
              <div className="grid grid-cols-4 gap-4">
                <Field label="Start Date" hint="UK time. Empty = starts when it goes live">
                  <Input type="date" value={form.startDate} onChange={(e) => setField("startDate", e.target.value)} />
                </Field>
                <Field label="Start time" hint="24-hour. Empty = 00:00">
                  <TimeInput24 value={form.startTime} onChange={(v) => setField("startTime", v)} aria-label="Start time" disabled={!form.startDate} />
                </Field>
                <Field label="End Date" hint="UK time. Empty = no end">
                  <Input type="date" value={form.endDate} min={form.startDate || undefined} onChange={(e) => setField("endDate", e.target.value)} />
                </Field>
                <Field label="End time" hint="24-hour. Empty = 23:59">
                  <TimeInput24 value={form.endTime} onChange={(v) => setField("endTime", v)} aria-label="End time" disabled={!form.endDate} />
                </Field>
              </div>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-gray-900 font-semibold text-sm">
                <TbCalendarEvent className="text-teal-600" size={18} /> Recurring Window
              </div>
              <p className="text-xs text-gray-500">Optional. Only works on these days and times (UK time), e.g. every Tuesday 09:00–12:00. Overnight like 22:00 → 02:00 is fine.</p>
              <Field label="Days" hint="The day the booking is placed, not the collection day. None selected = every day">
                <DayPicker value={form.recurringDays} onChange={(v) => setField("recurringDays", v)} />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="From" hint="Time the booking is placed (24-hour). Empty = all day">
                  <TimeInput24 value={form.recurringStartTime} onChange={(v) => setField("recurringStartTime", v)} aria-label="Repeat from" />
                </Field>
                <Field label="To" hint="Choose both From and To, or leave both empty">
                  <TimeInput24 value={form.recurringEndTime} onChange={(v) => setField("recurringEndTime", v)} aria-label="Repeat to" />
                </Field>
              </div>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <Field label="Internal Notes">
                <Textarea value={form.internalNotes} onChange={(e) => setField("internalNotes", e.target.value)} rows={2} placeholder="Only visible to admin..." />
              </Field>
            </div>
          </div>
        );

      case 5: { // Review
        const days = WEEKDAYS.filter((d) => form.recurringDays.includes(d.value)).map((d) => d.label).join(", ");
        const timeWindow = form.recurringStartTime && form.recurringEndTime ? `${form.recurringStartTime}–${form.recurringEndTime}` : "";
        const problems = stepErrors.map((err, i) => (err ? { i, err } : null)).filter(Boolean);
        const warnings = formWarnings(form, { priceOf: dealsApi.priceOf, isNew: !editId, money: (n) => money(n, formSymbol) });
        const targetList = form.targetType === "all" ? ["All items"]
          : (catalogOptions[form.targetType] || []).filter((o) => form.targetIds.map(String).includes(String(o.value))).map((o) => o.label);
        const zonesText = form.zoneScopeMode === "all" ? "All zones"
          : `${form.zoneScopeMode === "excluded" ? "All zones except " : ""}${form.zoneIds.map(zoneName).join(", ") || "none chosen"}`;
        const perCustomer = (perCustomerLock?.value ?? form.perCustomerLimit) || null;
        const firstOrder = firstOrderRule(form.conditions);
        const otherRules = form.conditions.filter((c) => c.conditionType && c.conditionType !== "FIRST_ORDER").length;
        const amountItems = itemScope && form.benefitType !== "bundle" && mode === "amount";
        const go = (i) => setWizardStep(i);
        return (
          <div className="space-y-4">
            {problems.length ? (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="m-0 font-semibold text-red-800">Fix {problems.length === 1 ? "this" : `these ${problems.length}`} before saving</p>
                <ul className="m-0 mt-2 p-0 list-none space-y-1">
                  {problems.map(({ i, err }) => (
                    <li key={i} className="text-sm text-red-800">
                      <button type="button" className="font-semibold underline mr-1" onClick={() => go(i)}>{STEPS[i]}</button>
                      {err}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
                <strong>Everything needed is filled in.</strong> Check the highlighted values below, then save.
              </div>
            )}
            {warnings.length ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="m-0 font-semibold text-amber-900">Please check</p>
                <ul className="m-0 mt-2 pl-5 space-y-1 text-sm text-amber-900">
                  {warnings.map((w) => <li key={w}>{w}</li>)}
                </ul>
              </div>
            ) : null}

            <ReviewCard n={1} title="What customers get" onEdit={() => go(0)}>
              <ReviewRow label="Name" value={form.name || "—"} />
              <ReviewRow label="Discount" value={valueLabel(form, formSymbol)} strong />
              <ReviewRow label="Type" value={benefitLabel(form.benefitType)} />
              {form.benefitType === "first_x_orders_discount" ? <ReviewRow label="Orders" value={`First ${form.firstOrders}`} strong /> : null}
              {itemScope && form.benefitType !== "bundle" ? (
                <ReviewRow
                  label="Applies to"
                  value={targetList.length ? (
                    <span className="flex flex-wrap gap-1">
                      {targetList.map((n) => <span key={n} className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">{n}</span>)}
                    </span>
                  ) : `${form.targetIds.length} selected`}
                />
              ) : null}
              {form.benefitType === "bundle" ? <ReviewRow label="Deals" value={dealsSummary(form.deals, { ...dealsApi, currencySymbol: formSymbol }) || "—"} strong /> : null}
              {amountItems ? <ReviewRow label="How it's taken off" value={isAmountOnce(form) ? "Once on the order, shared by the pieces" : "On every piece"} strong /> : null}
              {asksAddOns(form) ? <ReviewRow label="Add-ons" value={addOnsOf(form) === "include" ? "Included" : "Not included"} /> : null}
              {capVisible && Number(form.maxDiscountCap) > 0 ? <ReviewRow label="Most off one order" value={money(form.maxDiscountCap, formSymbol)} /> : null}
              {form.description?.trim() ? <ReviewRow label="Description" value={form.description.trim()} /> : null}
            </ReviewCard>

            <ReviewCard n={2} title="Where" onEdit={() => go(1)}>
              <ReviewRow label="Zones" value={zonesText} />
              <ReviewRow label="Currency" value={formCurrency || "Not chosen"} />
              <ReviewRow label="Zone changes" value={form.zoneOverrides.filter((o) => overrideAllowed(form, o.zoneId)).length || "None"} />
            </ReviewCard>

            <ReviewCard n={3} title="Who can use it" onEdit={() => go(2)}>
              <ReviewRow label="How" value={form.activationType === "automatic" ? "Applied automatically" : "Customer enters a code"} strong />
              {form.activationType === "coupon_required" ? (
                <ReviewRow
                  label={`Code${form.couponCodes.length === 1 ? "" : "s"}`}
                  value={form.couponCodes.length ? (
                    <span className="flex flex-wrap gap-1">
                      {form.couponCodes.map((c) => <span key={c.code} className="rounded-md border border-blue-200 bg-white px-2 py-0.5 font-mono text-xs font-bold text-blue-800">{c.code}</span>)}
                    </span>
                  ) : <span className="text-red-700 font-semibold">None added</span>}
                />
              ) : null}
              {form.activationType === "coupon_required" && form.couponCodes.length ? (
                <ReviewRow
                  label="Code uses"
                  strong
                  value={(form.codeLimitMode || "shared") === "each"
                    ? (commonCodeLimit(form.couponCodes) ? `Each code ${commonCodeLimit(form.couponCodes)} times` : "Each code its own limit")
                      + (form.globalUsageLimit ? ` · at most ${form.globalUsageLimit} in total` : "")
                    : form.globalUsageLimit
                      ? `${form.globalUsageLimit} in total${form.couponCodes.length > 1 ? ", all codes together" : ""}`
                      : "No limit"}
                />
              ) : null}
              <ReviewRow label="Visibility" value={labelOf(VISIBILITY_OPTIONS, form.visibility)} />
              <ReviewRow
                label="Customers"
                value={[
                  firstOrder === "only" ? "First order only" : firstOrder === "never" ? "Not on a first order" : "Everyone",
                  otherRules ? `${otherRules} more rule${otherRules === 1 ? "" : "s"}` : null,
                ].filter(Boolean).join(" · ")}
              />
            </ReviewCard>

            <ReviewCard n={4} title="Limits" onEdit={() => go(3)}>
              <ReviewRow label="Total orders" value={form.globalUsageLimit || "No limit"} strong={Boolean(form.globalUsageLimit)} />
              <ReviewRow label="Per customer" value={perCustomer ? `${perCustomer}${perCustomerLock ? " (set by type)" : ""}` : "No limit"} />
              {showsPeriodLimits(form.benefitType) && (form.perDayLimit || form.perWeekLimit) ? (
                <ReviewRow label="Per day / week" value={`${form.perDayLimit || "∞"} / ${form.perWeekLimit || "∞"}`} />
              ) : null}
              <ReviewRow
                label="Budget"
                value={form.campaignId ? `Campaign “${campaignOptions.find((c) => c.value === String(form.campaignId))?.label || "selected"}”` : form.budget ? money(form.budget, formSymbol) : "No limit"}
                strong={Boolean(form.budget || form.campaignId)}
              />
              <ReviewRow
                label={itemScope ? "Spend on these items" : "Laundry total"}
                value={[form.minSubtotal ? `over ${money(form.minSubtotal, formSymbol)}` : "", form.maxSubtotal ? `up to ${money(form.maxSubtotal, formSymbol)}` : ""].filter(Boolean).join(", ") || "Any"}
              />
              {form.minQuantity ? <ReviewRow label="Minimum items" value={form.minQuantity} /> : null}
              <ReviewRow label="Other offers" value={form.stackable ? "Combines with them" : "Doesn't combine — best single offer"} />
              <ReviewRow label="Priority" value={form.priority === "" ? 50 : form.priority} />
            </ReviewCard>

            <ReviewCard n={5} title="When (UK time)" onEdit={() => go(4)}>
              <ReviewRow label="Starts" value={form.startDate ? `${shortDay(form.startDate)}, ${form.startTime || "00:00"}` : "When published"} strong />
              <ReviewRow label="Ends" value={form.endDate ? `${shortDay(form.endDate)}, ${form.endTime || "23:59"}` : "No end date — runs until paused"} strong />
              <ReviewRow label="Only on" value={[days, timeWindow].filter(Boolean).join(" · ") || "Every day, all day"} />
            </ReviewCard>
          </div>
        );
      }

      default: return null;
    }
  };

  return (
    <>
      <PageHeader
        title="Promotions"
        description="Discounts customers get on their orders"
        actions={
          canCreate ? (
          <>
            <Button variant="secondary" onClick={() => setShowSimulate(true)}>
              <TbFlask size={18} /> Simulate
            </Button>
            {campaignFilter ? (
              <Button variant="secondary" onClick={() => openCreate({ campaignId: campaignFilter })}>
                <TbPlus size={18} /> Add to this campaign
              </Button>
            ) : null}
            <Button onClick={() => { setResumeQuick(false); setShowQuick(true); }}>
              <TbPlus size={18} /> Create promotion
            </Button>
          </>
          ) : null
        }
      />
      <LiveOfferEditModal offer={liveEdit} onClose={() => setLiveEdit(null)} />
      <QuickOfferForm
        open={showQuick}
        resume={resumeQuick}
        onClose={() => setShowQuick(false)}
        onSaved={(status) => {
          setShowQuick(false);
          setStatusFilter(status === "draft" ? "draft" : status);
          setPage(1);
        }}
        onMoreOptions={(preset) => {
          setShowQuick(false);
          openCreate(preset);
          setFromQuick(true);
        }}
      />

      <DirectoryToolbar>
        <DirectoryToolSelect>
          <Select
            aria-label="Promotion status"
            options={STATUS_OPTIONS}
            value={statusFilter}
            onChange={(v) => { setStatusFilter(v ?? ""); setPage(1); }}
            placeholder="All statuses"
          />
        </DirectoryToolSelect>
        <DirectoryToolSelect>
          <Select
            aria-label="Campaign"
            options={campaignFilterOptions}
            value={campaignFilter}
            onChange={(v) => { setCampaignFilter(v ?? ""); setPage(1); }}
            placeholder="All campaigns"
          />
        </DirectoryToolSelect>
        <DirectoryToolbarEnd>
          <span style={{ fontSize: 13, color: "#6b7280" }}>
            {totalCount} promotion{totalCount !== 1 ? "s" : ""}
          </span>
        </DirectoryToolbarEnd>
      </DirectoryToolbar>

      <DirectoryTableWrap>
        <Table
          columns={columns}
          rows={promotions}
          rowKey={(row) => row.id}
          empty={isLoading ? "Loading…"
            : statusFilter || campaignFilter
              ? `No ${statusFilter ? statusLabel(statusFilter).toLowerCase() : ""} promotions${campaignFilter ? " in this campaign" : ""}. Change the filters above to see others.`.replace("No  ", "No ")
              : canCreate ? "No promotions yet — create your first!" : "No promotions yet"}
        />
      </DirectoryTableWrap>

      <PaginationBar page={page} limit={20} total={totalCount} onPageChange={setPage} />

      {/* ─── Wizard Modal ─────────────────────────────────────── */}
      <Modal open={showForm} onClose={requestCloseForm} title={editId ? "Edit promotion" : "Create promotion"} size="xl" maxHeight="fixed" hideFooter closeOnBackdrop={false}>
        <div className="p-4" ref={wizardTopRef}>
          <StepIndicator step={wizardStep} errors={stepErrors} showErrors={triedStep} onSelect={(i) => (i <= wizardStep ? setWizardStep(i) : goToStep(i))} />
          <PromotionSummaryBar parts={promotionSummary(form, zoneName, catalogOptions, dealsApi, formSymbol)} />
          {triedStep && stepErrors[wizardStep] ? (
            <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <strong>Fix this to continue:</strong> {stepErrors[wizardStep]}
            </div>
          ) : null}
          {renderStep()}
          <div className="flex justify-between mt-6">
            <Button
              variant="secondary"
              onClick={() => (wizardStep > 0 ? setWizardStep(wizardStep - 1) : fromQuick ? requestBackToQuick() : requestCloseForm())}
            >
              {wizardStep > 0 ? "← Back" : fromQuick ? "← Back to simple form" : "Cancel"}
            </Button>
            <div className="flex gap-2">
              {wizardStep < STEPS.length - 1 ? (
                <Button onClick={() => goToStep(wizardStep + 1)}>Next →</Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => handleSave(false)} disabled={saving || publishing}>
                    {editId ? "Save changes" : "Save as draft"}
                  </Button>
                  {canCreate ? (
                    <Button onClick={() => handleSave(true)} disabled={saving || publishing}>
                      {saving || publishing ? "Saving…" : "Save & go live"}
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* ─── Discard Confirm ──────────────────────────────────── */}
      <Modal
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title="Discard changes?"
        secondaryLabel="Keep editing"
        primaryLabel="Discard"
        onPrimary={closeFormNow}
        danger
      >
        <p style={{ fontSize: 14, color: "#374151" }}>
          {editId
            ? "Your changes to this promotion have not been saved."
            : "This promotion has not been saved yet."}{" "}
          If you close now, what you entered is lost.
        </p>
      </Modal>

      {/* ─── Back to the simple form: changes made here are not carried back ─── */}
      <Modal
        open={confirmBack}
        onClose={() => setConfirmBack(false)}
        title="Go back to the simple form?"
        secondaryLabel="Stay here"
        primaryLabel="Go back"
        onPrimary={backToQuickNow}
      >
        <p style={{ fontSize: 14, color: "#374151" }}>
          Your answers in the simple form are kept. Changes you made on this screen are not carried back.
        </p>
      </Modal>

      {/* ─── View Modal ───────────────────────────────────────── */}
      <DirectoryViewModal open={!!viewRow} onClose={() => setViewRow(null)} title={viewRow?.name || "Promotion"} size="lg">
        {viewRow && (
          <PromotionViewBody
            promotion={viewRow}
            campaign={campaignOf(viewRow)}
            catalogOptions={catalogOptions}
            currencySymbol={symbolOf(viewRow.currency)}
            zoneName={zoneName}
            shopSharePercent={promoShopSharePercent}
            onReport={() => { setReportRow(viewRow); setViewRow(null); }}
            onEdit={!canUpdate ? null : canEdit(viewRow.status) ? () => { openEdit(viewRow); setViewRow(null); }
              : canPause(viewRow.status) ? () => { openLiveEdit(viewRow); setViewRow(null); } : null}
          />
        )}
      </DirectoryViewModal>

      {/* ─── Publish Confirm ──────────────────────────────────── */}
      <Modal
        open={!!publishTarget}
        onClose={() => setPublishTarget(null)}
        title="Publish promotion?"
        primaryLabel={publishing ? "Publishing…" : "Publish"}
        onPrimary={handlePublish}
        primaryDisabled={publishing}
      >
        <p style={{ fontSize: 14, color: "#374151" }}>
          <strong>&ldquo;{publishTarget?.name}&rdquo;</strong> ({publishTarget && valueLabel(publishTarget, symbolOf(publishTarget.currency))}){" "}
          {publishTarget && campaignStopReason(campaignOf(publishTarget))
            ? "will be published, but will not apply to orders yet."
            : publishTarget?.startDate && dayjs(publishTarget.startDate).isAfter(dayjs())
            ? `will start applying to new orders on ${dayjs(promotionDay(publishTarget, "start")).format("DD MMM YYYY")} (UK time).`
            : "will go live now and start applying to new orders."}
        </p>
        {publishTarget && campaignStopReason(campaignOf(publishTarget)) ? (
          <p className="mt-3 mb-0 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {stopReasonText(campaignStopReason(campaignOf(publishTarget)), campaignOf(publishTarget))}: it will not apply to orders
            until the campaign &ldquo;{campaignOf(publishTarget)?.name}&rdquo; runs.
          </p>
        ) : null}
      </Modal>

      {/* ─── Archive Confirm ──────────────────────────────────── */}
      <Modal
        open={!!archiveTarget}
        onClose={() => setArchiveTarget(null)}
        title="Archive promotion?"
        primaryLabel={archiving ? "Archiving…" : "Archive"}
        onPrimary={handleArchive}
        primaryDisabled={archiving}
        danger
      >
        <p style={{ fontSize: 14, color: "#374151" }}>
          <strong>&ldquo;{archiveTarget?.name}&rdquo;</strong> will stop applying to new orders. Orders that already have it keep the discount. This cannot be undone — clone it to run it again.
        </p>
      </Modal>

      <PromotionSimulateModal open={showSimulate} onClose={() => setShowSimulate(false)} zones={zones} />
      <PromotionReportModal promotion={reportRow} onClose={() => setReportRow(null)} />
      {/* Opened from the wizard, so it comes after it (on top). */}
      <Modal open={showHelp} onClose={() => setShowHelp(false)} title="How discounts work · examples" size="lg" hideFooter>
        <PromotionHelp currencySymbol={formSymbol || "£"} />
      </Modal>
    </>
  );
}
