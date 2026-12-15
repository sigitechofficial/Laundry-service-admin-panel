import { useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { Button, Field, Input, Modal, Textarea } from "../../design-system";
import useToaster from "../../components/ui/Toaster";
import { useCreatePromotionMutation, usePublishPromotionMutation } from "../../store/services/api";
import CatalogMultiSelect from "./CatalogMultiSelect";
import BulkDealsEditor, { dealsSummary, useServiceItemCatalog } from "./BulkDealsEditor";
import TimeInput24, { TIME_24 } from "./TimeInput24";
import { INITIAL, capApplies, num, quickOfferToPreset, toPayload, validate } from "./quickOfferRules.js";
import PromotionHelp, { WorkedExample } from "./PromotionHelp";
import { catalogSampleOrder, sampleOrder } from "./promotionExamples.js";
import { cleanCodesText, parseCodes } from "./promotionCodes.js";
import CurrencySelect from "./CurrencySelect";
import { promotionCurrency } from "./promotionForm.js";
import { useActiveZonesCurrency, useCurrencyUnits } from "../../hooks/useCurrency";
import { currencyPrefix, labelWithCurrency } from "../../utilities/formatters";
import "./quickOffer.css";

export { quickOfferToPreset } from "./quickOfferRules.js";

/**
 * The easy way to make an offer: four questions on one screen.
 *   1. What do customers get?   2. Who gets it?   3. When?   4. Limits (optional)
 * Everything else uses safe defaults (all zones, one per customer, doesn't combine).
 * "More options" opens the full form with these answers filled in.
 */

const ON = [
  { value: "order", label: "Whole order" },
  { value: "service", label: "Specific services" },
  { value: "item", label: "Specific items" },
];
/** `sym`: the offer currency's symbol ('' when unknown). */
const amountOff = (sym) => (sym ? `${sym} off` : "Amount off");
const WHAT = (on, sym) => {
  if (on === "order") return [{ value: "percent", label: "% off" }, { value: "amount", label: `${amountOff(sym)} the order` }];
  const base = [{ value: "percent", label: "% off" }, { value: "amount", label: amountOff(sym) }];
  // Bulk price: every N pieces of the chosen items for one price (10 T-shirts for £30).
  return on === "item" ? [...base, { value: "bulk", label: `Bulk price (e.g. 10 for ${currencyPrefix(sym)}30)` }] : base;
};
/** One or more codes: typed or pasted, separated by commas, spaces or new lines; shown as chips. */
function CodesField({ value, onChange }) {
  const parsed = parseCodes(value);
  return (
    <Field
      label={parsed.codes.length > 1 ? `Codes (${parsed.codes.length})` : "Code"}
      hint="Customers type one at checkout. For several codes, separate them with commas, spaces or new lines (paste a list). All give the same offer."
    >
      <Textarea
        rows={2}
        value={value}
        onChange={(e) => onChange(cleanCodesText(e.target.value))}
        placeholder="SAVE10, WELCOME5, FRIENDS20"
        aria-label="Codes"
      />
      {parsed.codes.length || parsed.invalid.length || parsed.repeated.length ? (
        <div className="qo-codes" aria-live="polite">
          {parsed.codes.map((c) => <span key={c} className="qo-code">{c}</span>)}
          {parsed.invalid.map((c) => <span key={`x-${c}`} className="qo-code is-bad" title="3–30 letters or numbers">{c} · not valid</span>)}
          {parsed.repeated.map((c) => <span key={`r-${c}`} className="qo-code is-note">{c} · typed twice, saved once</span>)}
        </div>
      ) : null}
    </Field>
  );
}

/** "1 order", "3 orders" */
const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? "" : "s"}`;
const moneyOf = (n, sym) => `${currencyPrefix(sym)}${Number(n).toFixed(2).replace(/\.00$/, "")}`;
const APPLIES = [
  { value: "once", label: "Once on the order" },
  { value: "each", label: "On every piece" },
];
const ADDONS = [
  { value: "exclude", label: "Not included" },
  { value: "include", label: "Included" },
];
const TABS = [
  { value: "create", label: "Create" },
  { value: "help", label: "How it works · examples" },
];
const WHO = [
  { value: "everyone", label: "Everyone" },
  { value: "code", label: "Customers with a code" },
  { value: "first", label: "New customers (first order)" },
];

function Choice({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="qo-choice">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={`qo-choice__btn${value === o.value ? " is-on" : ""}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Section({ n, title, children }) {
  return (
    <section className="qo-sec">
      <h4 className="qo-sec__t"><span className="qo-sec__n">{n}</span>{title}</h4>
      {children}
    </section>
  );
}

/** Plain-words line of what the admin is making; amounts in the offer currency (`currencySymbol`). */
function summaryOf(f, { targetNames, nameOf, priceOf, serviceNameOf, currencySymbol }) {
  const money = (n) => `${currencyPrefix(currencySymbol)}${Number(n).toFixed(2).replace(/\.00$/, "")}`;
  if (f.what === "bulk") {
    return dealsSummary(f.deals, { nameOf, priceOf, serviceNameOf, currencySymbol }) || "Add your deals: services, items, how many pieces, and the price.";
  }
  if (!num(f.value)) return "Choose what customers get.";
  const names = targetNames.length > 3 ? `${targetNames.slice(0, 3).join(", ")} and ${targetNames.length - 3} more` : targetNames.join(", ");
  // e.g. "Shirt, Trousers" / "Dry Clean items"
  const target = f.on === "item" ? (names || "the chosen items")
    : f.on === "service" ? (names ? `${names} items` : "items in the chosen services") : "";
  const addOns = f.on !== "order" ? (f.addOns === "include" ? " and the add-ons on them" : "") : "";
  const off = f.on === "order"
    ? (f.what === "percent" ? `${num(f.value)}% off the whole order` : `${money(f.value)} off the whole order`)
    : f.what === "percent" ? `${num(f.value)}% off ${target}${addOns}`
      : f.amountApplies === "each" ? `${money(f.value)} off every piece of ${target}${addOns}`
        : `${money(f.value)} off in total on ${target}${addOns} (shared by the pieces, never more than they cost)`;
  const cap = capApplies(f) && num(f.maxOff) ? ` (up to ${money(f.maxOff)} per order)` : "";
  const min = num(f.minOrder)
    ? f.on === "order" ? ` when the laundry total is over ${money(f.minOrder)}` : ` when these items come to over ${money(f.minOrder)}`
    : "";
  const needNames = f.needItemIds.length
    ? f.needItemIds.map(nameOf).filter(Boolean).join(" or ")
    : f.needServiceIds.map(serviceNameOf).filter(Boolean).join(" or ");
  const needs = f.on === "order" && f.needs && needNames ? ` when it includes ${needNames}` : "";
  const codeList = parseCodes(f.code).codes;
  const codeUses = f.who === "code" && f.codeLimitMode === "each" && num(f.codeLimit)
    ? ` (${codeList.length > 1 ? "each code" : "the code"} up to ${plural(num(f.codeLimit), "time")})`
    : f.who === "code" && codeList.length > 1 && num(f.totalUses) ? ` (${plural(num(f.totalUses), "use")}, all codes together)` : "";
  const who = f.who === "code" ? ` for customers who enter ${codeList.length > 1 ? `any of ${codeList.length} codes (${codeList.join(", ")})` : codeList[0] || "a code"}${codeUses}`
    : f.who === "first" ? " on a new customer's first order" : " for everyone";
  // e.g. ", 20 Nov 09:00 – 25 Nov 2026 18:00" (UK time)
  const at = (t) => (t && TIME_24.test(t) ? ` ${t}` : "");
  const when = f.endDate
    ? `, ${dayjs(f.startDate).format("D MMM")}${at(f.startTime)} – ${dayjs(f.endDate).format("D MMM YYYY")}${at(f.endTime)}`
    : f.startDate && (dayjs(f.startDate).isAfter(dayjs(), "day") || at(f.startTime))
      ? `, from ${dayjs(f.startDate).format("D MMM YYYY")}${at(f.startTime)}`
      : ", starting today";
  const stop = [
    num(f.budget) ? `stops when ${money(f.budget)} has been given` : null,
    num(f.totalUses) ? `stops after ${plural(num(f.totalUses), "order")}` : null,
  ].filter(Boolean).join(" or ");
  return `${off}${cap}${min}${needs}${who}${when}. ${num(f.perCustomer) ? `Each customer can use it ${num(f.perCustomer) === 1 ? "once" : `${num(f.perCustomer)} times`}.` : "No limit per customer."}${stop ? ` It ${stop}.` : ""}`;
}

export default function QuickOfferForm({ open, resume = false, onClose, onSaved, onMoreOptions }) {
  const toast = useToaster();
  const [f, setF] = useState(INITIAL);
  const [error, setError] = useState(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [tab, setTab] = useState("create");
  const openedRef = useRef("");
  const [createPromotion, { isLoading: creating }] = useCreatePromotionMutation();
  const [publishPromotion, { isLoading: publishing }] = usePublishPromotionMutation();
  const busy = creating || publishing;

  // A fresh open starts blank; coming back from "More options" keeps what was entered.
  useEffect(() => {
    if (open && !resume) {
      const start = INITIAL();
      openedRef.current = JSON.stringify(start);
      setF(start);
      setError(null);
      setConfirmDiscard(false);
      setTab("create");
    }
  }, [open]);

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e?.target ? e.target.value : e }));
  // Items are picked for bulk deals and for "Only if the order includes…".
  const pickingItems = f.what === "bulk" || (f.on === "order" && f.needs);
  const dealsApi = useServiceItemCatalog(open && (f.on !== "order" || pickingItems));
  const { catalog, itemsInServices, nameOf, priceOf, serviceNameOf } = dealsApi;
  const targetNames = useMemo(() => {
    const opts = catalog[f.on] || [];
    return f.targetIds.map((id) => opts.find((o) => o.value === String(id))?.label).filter(Boolean);
  }, [catalog, f.on, f.targetIds]);
  /** A sample order with the admin's own items (names and prices) for the worked example. */
  const example = useMemo(() => {
    if (f.what === "bulk" || !(num(f.value) > 0)) return null;
    if (f.on === "order") {
      return {
        lines: sampleOrder({ on: "order" }),
        offer: { on: "order", mode: f.what, value: num(f.value), cap: capApplies(f) ? num(f.maxOff) : null, min: num(f.minOrder) },
      };
    }
    return {
      lines: catalogSampleOrder({ on: f.on, items: catalog.item, itemIds: f.targetIds, serviceIds: f.on === "service" ? f.targetIds : f.itemServiceIds }),
      offer: {
        on: f.on, mode: f.what, value: num(f.value), cap: capApplies(f) ? num(f.maxOff) : null,
        min: num(f.minOrder), amountApplies: f.amountApplies, addOns: f.addOns,
      },
    };
  }, [f, catalog]);
  // The offer is for all zones: its currency is the one every active zone shares, unless
  // the admin chooses one (asked only when the zones share none).
  const { code: zonesCurrency } = useActiveZonesCurrency();
  const { symbolOf } = useCurrencyUnits();
  const offerCurrency = promotionCurrency(f, zonesCurrency);
  const sym = symbolOf(offerCurrency);
  const codeCount = parseCodes(f.code).codes.length;
  const askCurrency = !zonesCurrency || Boolean(f.currency);
  const summary = useMemo(
    () => summaryOf(f, { targetNames, nameOf, priceOf, serviceNameOf, currencySymbol: sym }),
    [f, targetNames, nameOf, priceOf, serviceNameOf, sym]
  );
  /**
   * Bulk deals are for every order, so they start with no per-customer limit; other offers
   * start at once per customer. Only the untouched default switches, never a typed value.
   */
  const perCustomerFor = (what, prev) => {
    if (what === "bulk" && prev.perCustomer === "1") return "";
    if (what !== "bulk" && prev.what === "bulk" && prev.perCustomer === "") return "1";
    return prev.perCustomer;
  };
  const setWhat = (what) => setF((prev) => ({ ...prev, what, perCustomer: perCustomerFor(what, prev) }));
  // Bulk price is for chosen items only: switching away from items drops it.
  const setOn = (on) => setF((prev) => {
    const what = prev.what === "bulk" && on !== "item" ? "percent" : prev.what;
    return { ...prev, on, targetIds: [], itemServiceIds: [], what, perCustomer: perCustomerFor(what, prev) };
  });

  const save = async (goLive) => {
    const err = validate(f, priceOf, { zonesCurrency, currencySymbol: sym });
    setError(err);
    if (err) return;
    try {
      const res = await createPromotion(toPayload(f, { zonesCurrency })).unwrap();
      const id = (res?.data ?? res)?.id;
      if (goLive && id) {
        const pub = await publishPromotion({ id }).unwrap();
        const scheduled = (pub?.data ?? pub)?.status === "scheduled";
        toast.success(scheduled ? `"${f.name.trim()}" is scheduled` : `"${f.name.trim()}" is live`);
        onSaved?.(scheduled ? "scheduled" : "active");
      } else {
        toast.success(`"${f.name.trim()}" saved as a draft`);
        onSaved?.("draft");
      }
    } catch (e) {
      setError(e?.data?.message || "Could not save the promotion");
    }
  };

  // Escape, the close button and Cancel all come here: typed work is never lost by accident.
  const requestClose = () => {
    if (JSON.stringify(f) !== openedRef.current) setConfirmDiscard(true);
    else onClose?.();
  };

  return (
    <>
    <Modal
      open={confirmDiscard}
      onClose={() => setConfirmDiscard(false)}
      title="Discard this promotion?"
      description="What you've entered will be lost."
      secondaryLabel="Keep editing"
      primaryLabel="Discard"
      danger
      onPrimary={() => { setConfirmDiscard(false); onClose?.(); }}
    />
    <Modal open={open && !confirmDiscard} onClose={requestClose} title="Create promotion" size="lg" hideFooter closeOnBackdrop={false}>
      <div className="qo">
        <div className="qo-tabs" role="tablist" aria-label="Create promotion">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              className={`qo-tab${tab === t.value ? " is-on" : ""}`}
              onClick={() => setTab(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === "help" ? (
          <PromotionHelp currencySymbol={sym || ""} />
        ) : (
        <>
        <Field label="Promotion name" hint="Customers see this on their order, e.g. “10% off this week”">
          <Input value={f.name} onChange={set("name")} placeholder="10% off this week" maxLength={200} />
        </Field>

        <Section n="1" title="What do customers get?">
          <Field label="On what?">
            <Choice label="On what" options={ON} value={f.on} onChange={setOn} />
          </Field>
          {f.on === "service" && f.what !== "bulk" ? (
            <Field label="Services" hint="Every item cleaned in these services gets the discount">
              <CatalogMultiSelect
                options={catalog.service}
                selectedIds={f.targetIds}
                onChange={(ids) => setF((prev) => ({ ...prev, targetIds: ids }))}
                placeholder="Choose services…"
              />
            </Field>
          ) : null}
          {f.on === "item" && f.what !== "bulk" ? (
            <div className="qo-deal__row qo-deal__row--what">
              <Field label="Service" hint="Items are listed for the services chosen here">
                <CatalogMultiSelect
                  options={catalog.service}
                  selectedIds={f.itemServiceIds}
                  onChange={(ids) => setF((prev) => {
                    // Items not cleaned in the chosen services are dropped.
                    const keep = new Set(ids.map(String));
                    return {
                      ...prev,
                      itemServiceIds: ids,
                      targetIds: prev.targetIds.filter((id) => keep.has(catalog.item.find((o) => o.value === String(id))?.serviceId)),
                    };
                  })}
                  placeholder="Choose services…"
                />
              </Field>
              <Field label="Items" hint={f.itemServiceIds.length ? "Only items of the chosen services are listed" : "Choose a service first"}>
                {f.itemServiceIds.length ? (
                  <CatalogMultiSelect
                    options={itemsInServices(f.itemServiceIds)}
                    selectedIds={f.targetIds}
                    onChange={(ids) => setF((prev) => ({ ...prev, targetIds: ids }))}
                    placeholder="Search items, e.g. Shirt…"
                    emptyText="No items in these services yet. Add them in Service Management."
                  />
                ) : (
                  <Input disabled placeholder="Choose a service first" aria-label="Items" />
                )}
              </Field>
            </div>
          ) : null}
          <Choice label="Discount type" options={WHAT(f.on, sym)} value={f.what} onChange={setWhat} />
          {askCurrency ? (
            <div className="qo-row">
              <Field label="Currency" hint={zonesCurrency ? "Every amount in this offer is in this currency" : "Your zones use different currencies: choose the one this offer's amounts are in"}>
                <CurrencySelect
                  value={offerCurrency}
                  onChange={(v) => setF((p) => ({ ...p, currency: v === zonesCurrency ? "" : v }))}
                  error={!offerCurrency}
                  aria-label="Offer currency"
                />
              </Field>
            </div>
          ) : null}
          {f.what === "bulk" ? (
            <BulkDealsEditor deals={f.deals} onChange={(deals) => setF((p) => ({ ...p, deals }))} api={dealsApi} currencySymbol={sym} />
          ) : (
          <>
          {f.on !== "order" && f.what === "amount" ? (
            <div>
              <p className="qo-field-label">How is the amount taken off?</p>
              <Choice label="How the amount applies" options={APPLIES} value={f.amountApplies} onChange={(v) => setF((p) => ({ ...p, amountApplies: v }))} />
              <p className="qo-hint" style={{ marginTop: 6 }}>
                {f.amountApplies === "each"
                  ? <>Taken off <b>every piece</b>: {moneyOf(num(f.value) || 5, sym)} × 3 shirts = {moneyOf((num(f.value) || 5) * 3, sym)} off. A piece never goes below zero. Use “Up to” to limit the total.</>
                  : <>Taken off <b>once</b>, shared by all the pieces: {moneyOf(num(f.value) || 20, sym)} off however many pieces there are, never more than they cost.</>}
              </p>
            </div>
          ) : null}
          {f.on !== "order" ? (
            <div>
              <p className="qo-field-label">Add-ons on these items</p>
              <Choice label="Add-ons on these items" options={ADDONS} value={f.addOns} onChange={(v) => setF((p) => ({ ...p, addOns: v }))} />
              <p className="qo-hint" style={{ marginTop: 6 }}>
                {f.addOns === "include"
                  ? "Add-ons (e.g. stain removal) on a garment in this offer get the discount too."
                  : "Only the garments get the discount; their add-ons (e.g. stain removal) are full price."}
              </p>
            </div>
          ) : null}
          <div className="qo-row">
            <Field label={f.what === "percent" ? "% off" : f.on === "order" ? amountOff(sym) : f.amountApplies === "each" ? `${amountOff(sym)} each piece` : `${amountOff(sym)} in total`}>
              <Input type="number" min="0" step={f.what === "percent" ? "1" : "0.5"} value={f.value} onChange={set("value")} placeholder={f.what === "percent" ? "10" : "5"} />
            </Field>
            {capApplies(f) ? (
              <Field label={labelWithCurrency("Up to", sym)} hint="Optional. Most it can take off one order">
                <Input type="number" min="0" step="0.5" value={f.maxOff} onChange={set("maxOff")} placeholder="No limit" />
              </Field>
            ) : null}
            <Field
              label={labelWithCurrency(f.on === "order" ? "Laundry total over" : "These items come to over", sym)}
              hint={f.on === "order" ? "Optional. Service fee not included" : "Optional. Counts only the items in this offer, not the whole order"}
            >
              <Input type="number" min="0" step="0.5" value={f.minOrder} onChange={set("minOrder")} placeholder="Any order" />
            </Field>
          </div>
          {example ? <WorkedExample offer={example.offer} lines={example.lines} currencySymbol={sym} title="Worked example (sample order)" /> : null}
          </>
          )}
          {f.on === "order" ? (
            <div className="qo-needs">
              <label className="qo-check">
                <input
                  type="checkbox"
                  checked={f.needs}
                  onChange={(e) => setF((p) => ({ ...p, needs: e.target.checked, needServiceIds: [], needItemIds: [] }))}
                />
                Only if the order includes…
              </label>
              {f.needs ? (
                <div className="qo-deal__row qo-deal__row--what">
                  <Field label="Service">
                    <CatalogMultiSelect
                      options={catalog.service}
                      selectedIds={f.needServiceIds}
                      onChange={(ids) => setF((p) => {
                        const keep = new Set(ids.map(String));
                        return {
                          ...p,
                          needServiceIds: ids,
                          needItemIds: p.needItemIds.filter((id) => keep.has(catalog.item.find((o) => o.value === String(id))?.serviceId)),
                        };
                      })}
                      placeholder="Choose services…"
                    />
                  </Field>
                  <Field label="Items" hint={f.needServiceIds.length ? "Optional. Empty = anything from these services" : "Choose a service first"}>
                    {f.needServiceIds.length ? (
                      <CatalogMultiSelect
                        options={itemsInServices(f.needServiceIds)}
                        selectedIds={f.needItemIds}
                        onChange={(ids) => setF((p) => ({ ...p, needItemIds: ids }))}
                        placeholder="Search items, e.g. Duvet…"
                        emptyText="No items in these services yet. Add them in Service Management."
                      />
                    ) : (
                      <Input disabled placeholder="Choose a service first" aria-label="Items" />
                    )}
                  </Field>
                </div>
              ) : null}
            </div>
          ) : null}
        </Section>

        <Section n="2" title="Who gets it?">
          <Choice label="Who gets it" options={WHO} value={f.who} onChange={set("who")} />
          {f.who === "code" ? (
            <CodesField value={f.code} onChange={(v) => setF((p) => ({ ...p, code: v }))} />
          ) : null}
          {f.who === "code" && codeCount ? (
            <>
              <Choice
                label="How the codes are counted"
                options={codeCount > 1
                  ? [{ value: "shared", label: "All codes together" }, { value: "each", label: "Each code its own limit" }]
                  : [{ value: "shared", label: "Total orders" }, { value: "each", label: "Limit on the code" }]}
                value={f.codeLimitMode}
                onChange={set("codeLimitMode")}
              />
              {f.codeLimitMode === "each" ? (
                <Field
                  label={codeCount > 1 ? "Uses for each code" : "Uses for the code"}
                  hint={codeCount > 1 ? `e.g. 20 = every code can be used 20 times (${codeCount} codes → up to ${num(f.codeLimit) ? num(f.codeLimit) * codeCount : "20 × " + codeCount} orders).` : "The code stops after this many uses."}
                >
                  <Input type="number" min="1" step="1" value={f.codeLimit} onChange={set("codeLimit")} placeholder="e.g. 20" style={{ maxWidth: 160 }} />
                </Field>
              ) : (
                <Field
                  label={codeCount > 1 ? "Uses, all codes together" : "Total orders"}
                  hint={codeCount > 1 ? "e.g. 20: code A 10 + code B 10, or A 12 + B 8 — then it stops. Empty = no limit. Same as Total orders below." : "Empty = no limit. Same as Total orders below."}
                >
                  <Input type="number" min="1" step="1" value={f.totalUses} onChange={set("totalUses")} placeholder="No limit" style={{ maxWidth: 160 }} />
                </Field>
              )}
              {f.codeLimitMode === "each" && num(f.totalUses) && num(f.codeLimit) && num(f.codeLimit) * codeCount > num(f.totalUses) ? (
                <p className="qo-note">Total orders is {num(f.totalUses)}: it stops after {plural(num(f.totalUses), "order")} in all, before the codes reach their limits.</p>
              ) : null}
            </>
          ) : null}
        </Section>

        <Section n="3" title="When? (UK time, 24-hour)">
          <div className="qo-when">
            <Field label="Starts">
              <Input type="date" value={f.startDate} onChange={set("startDate")} />
            </Field>
            <Field label="Start time" hint="Optional. Empty = 00:00">
              <TimeInput24 value={f.startTime} onChange={(v) => setF((p) => ({ ...p, startTime: v }))} aria-label="Start time" />
            </Field>
            <Field label="Ends" hint="Optional. Empty = runs until you pause it">
              <Input type="date" value={f.endDate} min={f.startDate || undefined} onChange={set("endDate")} />
            </Field>
            <Field label="End time" hint="Optional. Empty = 23:59">
              <TimeInput24 value={f.endTime} onChange={(v) => setF((p) => ({ ...p, endTime: v }))} aria-label="End time" disabled={!f.endDate} />
            </Field>
          </div>
        </Section>

        <Section n="4" title="Limits (optional)">
          <div className="qo-row">
            <Field label="Uses per customer">
              <Input type="number" min="1" step="1" value={f.perCustomer} onChange={set("perCustomer")} placeholder="No limit" />
            </Field>
            <Field label="Total orders" hint="Stops after this many orders">
              <Input type="number" min="1" step="1" value={f.totalUses} onChange={set("totalUses")} placeholder="No limit" />
            </Field>
            <Field label={labelWithCurrency("Budget", sym)} hint="Stops when this much has been given away">
              <Input type="number" min="0" step="1" value={f.budget} onChange={set("budget")} placeholder="No limit" />
            </Field>
          </div>
          <p className="qo-note">Orders booked while the promotion is on always get the full discount.</p>
        </Section>

        <div className="qo-summary" aria-live="polite">{summary}</div>
        </>
        )}
        {error ? <p className="qo-error" role="alert">{error}</p> : null}

        <div className="qo-foot">
          <Button
            variant="ghost"
            onClick={() => onMoreOptions?.(quickOfferToPreset(f))}
            disabled={busy}
          >
            More options…
          </Button>
          <span className="qo-foot__sp" />
          <Button variant="secondary" onClick={() => save(false)} disabled={busy}>Save as draft</Button>
          <Button onClick={() => save(true)} disabled={busy}>{busy ? "Saving…" : "Save & go live"}</Button>
        </div>
      </div>
    </Modal>
    </>
  );
}
