import { useEffect, useMemo, useState } from "react";
import { Button, Field, Input, Modal, Select, Textarea } from "../../design-system";
import { Notice } from "../misc-kit";
import {
  useGetSupportTicketCompensationOptionsQuery,
  useGiveSupportTicketCompensationMutation,
  usePreviewSupportTicketCompensationMutation,
} from "../../store/services/api";
import useToaster from "../../components/ui/Toaster";
import {
  KIND_LABEL,
  PAYER_OPTIONS,
  initialCompensationForm,
  kindOptions,
  newRequestId,
  toCompensationBody,
  validateCompensationForm,
} from "./compensationForm";
import { errorText, money, payloadOf } from "./supportTicketUtils";
import styles from "./SupportTickets.module.css";

const DISCOUNT_TYPES = [
  { value: "percent", label: "% off" },
  { value: "amount", label: "Money off (£)" },
];

function Row({ label, value, strong }) {
  return (
    <div className={styles.dlRow}>
      <dt>{label}</dt>
      <dd>{strong ? <strong>{value}</strong> : value}</dd>
    </div>
  );
}

/** What the preview says will happen: who gets what, who pays, the shop's ledger. */
function PreviewBox({ preview }) {
  const f = preview.flow || {};
  const req = preview.request || {};
  const cur = preview.currency;
  const m = (v) => money(v, cur);
  return (
    <div className={styles.compPreview}>
      <p className={styles.subhead} style={{ marginTop: 0 }}>What happens</p>
      <dl className={styles.dl}>
        {req.kind === "coupon" ? (
          <>
            <Row label="Customer gets" value={`Coupon ${req.coupon?.code}, only they can use it`} strong />
            <Row
              label="Who pays"
              value={
                req.shopSharePercent > 0
                  ? `Shop ${req.shopSharePercent}% of each discount, taken from its earnings when an order uses the code; platform the rest`
                  : "Platform pays the whole discount when an order uses the code"
              }
            />
          </>
        ) : (
          <>
            <Row label={req.recipient === "shop" ? "Shop gets" : "Customer gets"} value={m(req.recipient === "shop" ? f.shopGets : f.customerGets)} strong />
            {req.recipient === "customer" ? <Row label="Shop pays" value={m(f.shopCost)} /> : null}
            <Row label="Platform pays" value={m(f.platformCost)} />
          </>
        )}
        {preview.refund ? (
          <>
            <Row
              label="Refund"
              value={
                preview.refund.cashManual > 0
                  ? `${m(preview.refund.cashManual)} cash: the shop hands it back; its ledger gets it back`
                  : `${m(preview.refund.cardViaStripe)} to the card through Stripe`
              }
            />
            <Row label="Refund takes from the shop" value={`${m(preview.refund.refundServiceShopCost)} commission (its share of the order)`} />
            <Row
              label="Balancing adjustment"
              value={
                f.balancing
                  ? f.balancing.type === "debit"
                    ? `${m(f.balancing.amount)} more taken from the shop, so it pays ${m(f.shopCost)} in all`
                    : `${m(f.balancing.amount)} given back to the shop, so it pays ${m(f.shopCost)} in all`
                  : "None needed"
              }
            />
          </>
        ) : null}
        {preview.shop && preview.shop.netBefore != null && req.kind !== "coupon" ? (
          <Row
            label={`${preview.shop.name || "Shop"} balance`}
            value={`${m(preview.shop.netBefore)} → ${m(preview.shop.netAfter)} (+ = platform owes the shop)`}
          />
        ) : null}
      </dl>
      {preview.message ? (
        <>
          <p className={styles.subhead}>{req.recipient === "shop" ? "The shop is told" : "The customer is told (chat, push, email)"}</p>
          <p className={styles.compMessage}>{preview.message}</p>
        </>
      ) : null}
    </div>
  );
}

/**
 * Give compensation from a ticket: refund, account credit or coupon to the customer, or
 * credit to the shop; who pays (shop / platform / both). Preview first, then give. One
 * request id per dialog, so a double click or a retry gives it once.
 */
export default function GiveCompensationModal({ open, ticketId, onClose }) {
  const { success, error: showError } = useToaster();
  const { data, isFetching, isError, error, refetch } = useGetSupportTicketCompensationOptionsQuery(ticketId, { skip: !open });
  const options = payloadOf(data);
  const [form, setForm] = useState(() => initialCompensationForm({}));
  const [tried, setTried] = useState(false);
  const [preview, setPreview] = useState(null);
  const [requestId, setRequestId] = useState(newRequestId);
  const [runPreview, { isLoading: previewing }] = usePreviewSupportTicketCompensationMutation();
  const [give, { isLoading: giving }] = useGiveSupportTicketCompensationMutation();

  const optionsReady = Boolean(options?.ticketId);
  useEffect(() => {
    if (!open || !optionsReady) return;
    setForm(initialCompensationForm(options));
    setTried(false);
    setPreview(null);
    setRequestId(newRequestId());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, optionsReady]);

  const update = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setPreview(null);
  };
  const updateCoupon = (patch) => update({ coupon: { ...form.coupon, ...patch } });

  const problem = useMemo(() => (optionsReady ? validateCompensationForm(form, options) : "Loading…"), [form, options, optionsReady]);
  const kinds = kindOptions(form.recipient, options);
  const recipientOptions = [
    ...(options.customer ? [{ value: "customer", label: `Customer · ${options.customer.name}` }] : []),
    ...(options.shop ? [{ value: "shop", label: `Shop · ${options.shop.name}` }] : []),
  ];
  const sym =
    (form.kind === "credit" && options.credit?.currencySymbol) ||
    (form.kind?.startsWith("refund") && options.order?.currencySymbol) ||
    (form.kind === "coupon" && options.coupon?.currencySymbol) ||
    "£";

  const submit = async () => {
    setTried(true);
    if (problem || previewing || giving) return;
    const body = toCompensationBody(form);
    if (!preview) {
      try {
        const res = await runPreview({ id: ticketId, body }).unwrap();
        setPreview(payloadOf(res));
      } catch (err) {
        showError(errorText(err, "Could not check this compensation"));
      }
      return;
    }
    try {
      const res = await give({ id: ticketId, body, requestId }).unwrap();
      const given = payloadOf(res)?.compensation;
      success(payloadOf(res)?.replay ? "Already given" : `${KIND_LABEL[given?.kind] || "Compensation"} given`);
      setRequestId(newRequestId());
      onClose();
    } catch (err) {
      showError(errorText(err, "Could not give the compensation"));
    }
  };

  const primaryLabel = giving ? "Giving…" : previewing ? "Checking…" : preview ? "Give compensation" : "Check";

  return (
    <Modal
      open={open}
      title="Give compensation"
      description="Check shows exactly who gets what and who pays before anything is given."
      onClose={onClose}
      primaryLabel={primaryLabel}
      onPrimary={submit}
      primaryDisabled={!optionsReady || previewing || giving || (tried && Boolean(problem))}
      closeOnBackdrop={false}
      size="lg"
    >
      {isError ? (
        <Notice tone="danger">
          {errorText(error, "Could not load the options.")}{" "}
          <button type="button" className={styles.linkBtn} onClick={refetch}>
            Try again
          </button>
        </Notice>
      ) : null}
      {isFetching && !optionsReady ? <p className={styles.muted}>Loading…</p> : null}
      {optionsReady ? (
        <div className={styles.compForm}>
          <div className={styles.compGrid}>
            <Field label="To">
              <Select
                aria-label="To"
                value={form.recipient}
                onChange={(value) => update({ recipient: value, kind: value === "shop" ? "shop_credit" : "credit", payer: "platform" })}
                options={recipientOptions}
              />
            </Field>
            <Field label="What">
              <Select
                aria-label="What"
                value={form.kind}
                onChange={(value) => update({ kind: value })}
                options={kinds.filter((k) => !k.disabled || k.value === form.kind)}
              />
            </Field>
          </div>

          {form.kind === "coupon" ? (
            <>
              <div className={styles.compGrid}>
                <Field label="Code" hint="Only this customer can use it. Edit it if you like.">
                  <div className={styles.compInline}>
                    <Input
                      value={form.coupon.code}
                      onChange={(e) => updateCoupon({ code: e.target.value.toUpperCase() })}
                      maxLength={30}
                      aria-label="Coupon code"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        const res = await refetch();
                        const code = payloadOf(res?.data)?.suggestedCouponCode;
                        if (code) updateCoupon({ code });
                      }}
                    >
                      Generate
                    </Button>
                  </div>
                </Field>
                <Field label="Type">
                  <Select aria-label="Discount type" value={form.coupon.discountType} onChange={(value) => updateCoupon({ discountType: value, maxDiscount: "" })} options={DISCOUNT_TYPES} />
                </Field>
                <Field label={form.coupon.discountType === "percent" ? "Percent off" : `Amount off (${sym})`}>
                  <Input type="number" min="0" step={form.coupon.discountType === "percent" ? "1" : "0.01"} value={form.coupon.value} onChange={(e) => updateCoupon({ value: e.target.value })} />
                </Field>
                {form.coupon.discountType === "percent" ? (
                  <Field label={`Max discount per order (${sym})`} hint="Optional">
                    <Input type="number" min="0" step="0.01" value={form.coupon.maxDiscount} onChange={(e) => updateCoupon({ maxDiscount: e.target.value })} />
                  </Field>
                ) : null}
                <Field label="Times it can be used">
                  <Input type="number" min="1" step="1" value={form.coupon.maxUses} onChange={(e) => updateCoupon({ maxUses: e.target.value })} />
                </Field>
                <Field label="Orders it applies to">
                  <Input type="number" min="1" step="1" value={form.coupon.maxOrders} onChange={(e) => updateCoupon({ maxOrders: e.target.value })} />
                </Field>
                <Field label={`Minimum order (${sym})`} hint="Optional">
                  <Input type="number" min="0" step="0.01" value={form.coupon.minOrder} onChange={(e) => updateCoupon({ minOrder: e.target.value })} />
                </Field>
                <Field label="Expires" hint="Optional, end of that day">
                  <Input type="date" value={form.coupon.expiresOn} onChange={(e) => updateCoupon({ expiresOn: e.target.value })} />
                </Field>
              </div>
            </>
          ) : (
            <div className={styles.compGrid}>
              <Field label={`Amount (${sym})`}>
                <Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => update({ amount: e.target.value })} aria-label="Amount" />
              </Field>
            </div>
          )}

          {form.recipient === "customer" ? (
            <div className={styles.compGrid}>
              <Field label="Who pays" hint={form.payer === "platform" ? "The shop is not charged" : form.kind === "coupon" ? "The shop is charged when an order uses the code" : "The shop's part comes off its earnings"}>
                <Select
                  aria-label="Who pays"
                  value={form.payer}
                  onChange={(value) => update({ payer: value })}
                  options={PAYER_OPTIONS.map((p) => ({ ...p, disabled: p.value !== "platform" && !options.shop })).filter((p) => !p.disabled)}
                />
              </Field>
              {form.payer === "both" && form.kind === "coupon" ? (
                <Field label="Shop's part of each discount (%)" hint="The platform pays the rest">
                  <Input type="number" min="1" max="99" step="1" value={form.shopSharePercent} onChange={(e) => update({ shopSharePercent: e.target.value })} />
                </Field>
              ) : null}
              {form.payer === "both" && form.kind !== "coupon" ? (
                <>
                  <Field label={`Shop pays (${sym})`}>
                    <Input type="number" min="0" step="0.01" value={form.shopShare} onChange={(e) => update({ shopShare: e.target.value })} aria-label="Shop pays" />
                  </Field>
                  <Field label={`Platform pays (${sym})`}>
                    <Input type="number" min="0" step="0.01" value={form.platformShare} onChange={(e) => update({ platformShare: e.target.value })} aria-label="Platform pays" />
                  </Field>
                </>
              ) : null}
            </div>
          ) : (
            <p className={styles.muted}>Compensation to the shop is paid by the platform.</p>
          )}

          <Field label="Note (staff only)" hint="Why it is given. Shown in the audit log and on the shop's ledger.">
            <Textarea rows={2} value={form.note} onChange={(e) => update({ note: e.target.value })} maxLength={500} aria-label="Note" />
          </Field>

          {tried && problem ? <Notice tone="danger">{problem}</Notice> : null}
          {preview ? <PreviewBox preview={preview} /> : null}
        </div>
      ) : null}
    </Modal>
  );
}
