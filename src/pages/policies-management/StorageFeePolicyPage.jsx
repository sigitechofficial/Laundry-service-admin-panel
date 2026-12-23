import { useMemo, useState } from "react";
import { Badge, Button, Field, Input, Modal, PageHeader, Select, Table } from "../../design-system";
import { Notice, Toggle } from "../misc-kit";
import { DirectoryError, DirectoryFormCard, PageLoading } from "../directory-table/directoryTable";
import useToaster from "../../components/ui/Toaster";
import { getApiErrorMessage } from "../../store/services/apiErrors";
import { useActiveZonesCurrency } from "../../hooks/useCurrency";
import { DATE_TIME_FORMAT, formatDate, formatMoney } from "../../utilities/formatters";
import {
  useDeleteStorageFeePolicyMutation,
  useGetStorageFeePoliciesQuery,
  useSaveStorageFeePolicyMutation,
} from "../../store/services/api";
import ReadOnlyFields from "../services-management/ReadOnlyFields";
import { useAccess } from "../../utilities/useAccess";

const FALLBACK_DEFAULTS = {
  isActive: true,
  freeDays: 7,
  dailyFee: 1,
  maxFee: 20,
  reminderDaysBefore: 2,
  unclaimedAlertDays: 30,
};

const FALLBACK_LIMITS = {
  freeDays: [0, 60],
  dailyFee: [0, 100],
  maxFee: [0, 1000],
  reminderDaysBefore: [0, 14],
  unclaimedAlertDays: [1, 365],
};

const FIELDS = [
  { key: "freeDays", label: "Free days", hint: "Days after the missed delivery with no fee.", whole: true },
  { key: "dailyFee", label: "Daily fee", hint: "Charged for each day after the free days.", money: true },
  { key: "maxFee", label: "Maximum fee", hint: "The fee stops growing here. 0 = no cap.", money: true },
  {
    key: "reminderDaysBefore",
    label: "Remind customer (days before the fee starts)",
    hint: "0 = no reminder.",
    whole: true,
  },
  {
    key: "unclaimedAlertDays",
    label: "Alert admin after (days not collected)",
    hint: "Sends the “Items not collected” alert.",
    whole: true,
  },
];

const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? "" : "s"}`;

/** "Free storage for 7 days after a missed delivery, then £1.00 a day (at most £20.00)." */
function storagePolicySentence(p, symbol) {
  if (!p) return "";
  if (!p.isActive) return "No storage fee.";
  const daily = Number(p.dailyFee) || 0;
  if (daily <= 0) return `Free storage after a missed delivery (no daily fee).`;
  const cap = Number(p.maxFee) > 0 ? `at most ${formatMoney(p.maxFee, symbol)}` : "no cap";
  return `Free storage for ${plural(Number(p.freeDays) || 0, "day")} after a missed delivery, then ${formatMoney(
    daily,
    symbol
  )} a day (${cap}).`;
}

function reminderSentence(p) {
  if (!p?.isActive) return "";
  const parts = [];
  if (Number(p.reminderDaysBefore) > 0) {
    parts.push(`The customer is reminded ${plural(p.reminderDaysBefore, "day")} before the fee starts.`);
  }
  if (Number(p.unclaimedAlertDays) > 0) {
    parts.push(`Admin is alerted when items are still not collected after ${plural(p.unclaimedAlertDays, "day")}.`);
  }
  return parts.join(" ");
}

function toForm(p, defaults) {
  const src = p || defaults;
  return {
    id: p?.id ?? null,
    zoneId: p?.zoneId ?? null,
    isActive: src.isActive !== false,
    freeDays: String(src.freeDays ?? ""),
    dailyFee: String(src.dailyFee ?? ""),
    maxFee: String(src.maxFee ?? ""),
    reminderDaysBefore: String(src.reminderDaysBefore ?? ""),
    unclaimedAlertDays: String(src.unclaimedAlertDays ?? ""),
  };
}

/** Returns [body, errorMessage]. */
function validate(form, limits) {
  const body = { zoneId: form.zoneId ?? null, isActive: Boolean(form.isActive) };
  for (const f of FIELDS) {
    const raw = String(form[f.key] ?? "").trim();
    const n = Number(raw);
    const [min, max] = limits[f.key] || [0, Infinity];
    if (raw === "" || !Number.isFinite(n)) return [null, `${f.label} is required`];
    if (f.whole && !Number.isInteger(n)) return [null, `${f.label} must be a whole number of days`];
    if (n < min || n > max) return [null, `${f.label} must be between ${min} and ${max}`];
    body[f.key] = f.money ? Math.round(n * 100) / 100 : n;
  }
  if (body.maxFee > 0 && body.maxFee < body.dailyFee) {
    return [null, "Maximum fee must be 0 (no cap) or at least the daily fee"];
  }
  return [body, null];
}

export default function StorageFeePolicyPage() {
  const { success, error: showError } = useToaster();
  const { symbol } = useActiveZonesCurrency();
  const { canUpdate, canDelete } = useAccess("policiesManagement");
  const { data, isLoading, isError, refetch } = useGetStorageFeePoliciesQuery();
  const [savePolicy, { isLoading: saving }] = useSaveStorageFeePolicyMutation();
  const [deletePolicy, { isLoading: deleting }] = useDeleteStorageFeePolicyMutation();
  const [form, setForm] = useState(null); // { ...values, mode: "default" | "add" | "edit" }
  const [removeRow, setRemoveRow] = useState(null);

  const payload = data?.data || {};
  const defaults = { ...FALLBACK_DEFAULTS, ...(payload.defaults || {}) };
  const limits = { ...FALLBACK_LIMITS, ...(payload.limits || {}) };
  const policies = useMemo(() => (Array.isArray(payload.policies) ? payload.policies : []), [payload.policies]);
  const zones = useMemo(() => (Array.isArray(payload.zones) ? payload.zones : []), [payload.zones]);
  const defaultRow = policies.find((p) => p.zoneId == null) || null;
  const zoneRows = policies.filter((p) => p.zoneId != null);
  const freeZones = zones.filter((z) => !zoneRows.some((p) => String(p.zoneId) === String(z.id)));
  const defaultEffective = defaultRow || defaults;

  const openDefault = () => setForm({ ...toForm(defaultRow, defaults), zoneId: null, mode: "default" });
  const openAdd = () =>
    setForm({
      ...toForm(null, defaultEffective),
      zoneId: freeZones[0]?.id ?? null,
      mode: "add",
    });
  const openEdit = (row) => setForm({ ...toForm(row, defaults), mode: "edit", zoneName: row.zoneName });

  const submit = async () => {
    if (!form) return;
    if (form.mode === "add" && (form.zoneId == null || form.zoneId === "")) {
      showError("Choose a zone");
      return;
    }
    const [body, err] = validate(form, limits);
    if (err) {
      showError(err);
      return;
    }
    try {
      await savePolicy(body).unwrap();
      success("Storage fee saved. It applies to new orders.");
      setForm(null);
    } catch (e) {
      showError(getApiErrorMessage(e, "Could not save the storage fee"));
    }
  };

  const toggleActive = async (row) => {
    const [body, err] = validate({ ...toForm(row, defaults), isActive: !row.isActive }, limits);
    if (err) {
      showError(err);
      return;
    }
    try {
      await savePolicy(body).unwrap();
      success(row.isActive ? "Storage fee turned off for this zone" : "Storage fee turned on for this zone");
    } catch (e) {
      showError(getApiErrorMessage(e, "Could not change the storage fee"));
    }
  };

  const confirmRemove = async () => {
    if (!removeRow) return;
    try {
      await deletePolicy(removeRow.id).unwrap();
      success("Override removed. The zone now follows the default.");
      setRemoveRow(null);
    } catch (e) {
      showError(getApiErrorMessage(e, "Could not remove the override"));
    }
  };

  if (isLoading) return <PageLoading />;

  const formPreview = form ? validate(form, limits)[0] : null;

  const columns = [
    {
      key: "zone",
      header: "Zone",
      width: 150,
      render: (row) => <strong>{row.zoneName || `Zone #${row.zoneId}`}</strong>,
    },
    {
      key: "rule",
      header: "Rule",
      render: (row) => (
        <div style={{ display: "grid", gap: 2, whiteSpace: "normal", minWidth: 220 }}>
          <span>{storagePolicySentence(row, symbol)}</span>
          {row.updatedAt ? (
            <span style={{ fontSize: 12, color: "var(--ink-2)" }}>
              Updated {formatDate(row.updatedAt, DATE_TIME_FORMAT)}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "state",
      header: "Storage fee",
      width: 110,
      render: (row) => (
        <Toggle
          checked={Boolean(row.isActive)}
          onChange={() => toggleActive(row)}
          disabled={saving || !canUpdate}
          label={row.isActive ? "On" : "Off"}
        />
      ),
    },
    {
      key: "actions",
      header: "Actions",
      width: 210,
      render: (row) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <Button size="sm" variant="secondary" onClick={() => openEdit(row)}>
            {canUpdate ? "Edit" : "View"}
          </Button>
          {canDelete ? (
            <Button size="sm" variant="ghost" onClick={() => setRemoveRow(row)}>
              Remove override
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div style={{ display: "grid", gap: 20, maxWidth: 960 }}>
      <PageHeader
        title="Storage Fee"
        description="When a delivery is missed, the customer's items are stored by the shop. After some free days a daily fee is charged, up to a maximum. The fee goes to the shop holding the items."
      />

      {isError ? <DirectoryError onRetry={refetch}>Could not load storage fee settings.</DirectoryError> : null}

      {payload.installed === false ? (
        <Notice tone="warning">
          Storage fees are not set up on this server yet. The database migration for storage fee
          policies must be run before these settings can be saved.
        </Notice>
      ) : null}

      <Notice tone="info">
        Changes apply to new orders only. Each order keeps the storage fee rules it was booked with.
      </Notice>

      <DirectoryFormCard
        title="Default (all zones)"
        hint="Used in every zone that has no override below."
        actions={
          canUpdate ? (
            <Button size="sm" onClick={openDefault} disabled={payload.installed === false}>
              {defaultRow ? "Edit default" : "Set default"}
            </Button>
          ) : null
        }
      >
        <div style={{ display: "grid", gap: 6 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Badge tone={defaultEffective.isActive ? "success" : "neutral"}>
              {defaultEffective.isActive ? "On" : "Off"}
            </Badge>
            {!defaultRow ? <Badge tone="warning">Not saved yet — built-in values shown</Badge> : null}
          </div>
          <p style={{ margin: 0, fontSize: 15 }}>{storagePolicySentence(defaultEffective, symbol)}</p>
          {reminderSentence(defaultEffective) ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--ink-2)" }}>{reminderSentence(defaultEffective)}</p>
          ) : null}
        </div>
      </DirectoryFormCard>

      <DirectoryFormCard
        title="Zone overrides"
        hint="A zone with its own rule ignores the default. Turn a zone's rule off to charge no storage fee in that zone."
        actions={
          canUpdate ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={openAdd}
              disabled={!freeZones.length || payload.installed === false}
              title={!freeZones.length ? "Every zone already has an override" : undefined}
            >
              Add override
            </Button>
          ) : null
        }
        flush
      >
        <Table
          columns={columns}
          rows={zoneRows}
          rowKey={(row) => row.id}
          empty="No zone overrides. Every zone uses the default."
        />
      </DirectoryFormCard>

      <Modal
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={
          form?.mode === "default"
            ? "Default storage fee"
            : form?.mode === "add"
              ? "Add zone override"
              : `Storage fee — ${form?.zoneName || "zone"}`
        }
        size="md"
        primaryLabel={saving ? "Saving…" : "Save"}
        onPrimary={canUpdate ? submit : undefined}
        primaryDisabled={saving}
        closeOnBackdrop={false}
      >
        {form ? (
          <ReadOnlyFields disabled={!canUpdate}>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "minmax(0, 1fr)" }}>
            {form.mode === "add" ? (
              <Field label="Zone" htmlFor="sf-zone">
                <Select
                  id="sf-zone"
                  value={form.zoneId ?? ""}
                  onChange={(v) => setForm((f) => ({ ...f, zoneId: v }))}
                  options={freeZones.map((z) => ({ value: z.id, label: z.name }))}
                  placeholder="Choose a zone"
                />
              </Field>
            ) : null}
            <Toggle
              checked={Boolean(form.isActive)}
              disabled={!canUpdate}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              label="Charge a storage fee"
            />
            {FIELDS.map((f) => {
              const [min, max] = limits[f.key] || [];
              return (
                <Field
                  key={f.key}
                  label={f.money && symbol ? `${f.label} (${symbol})` : f.label}
                  htmlFor={`sf-${f.key}`}
                  hint={`${f.hint} Min ${min}, max ${max}.`}
                >
                  <Input
                    id={`sf-${f.key}`}
                    type="number"
                    min={min}
                    max={max}
                    step={f.whole ? 1 : 0.01}
                    value={form[f.key]}
                    onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    style={{ maxWidth: 140 }}
                  />
                </Field>
              );
            })}
            <p style={{ margin: 0, fontSize: 13, padding: 10, borderRadius: 8, background: "#f4f6fa" }}>
              {formPreview
                ? [storagePolicySentence(formPreview, symbol), reminderSentence(formPreview)].filter(Boolean).join(" ")
                : validate(form, limits)[1]}
            </p>
            <p style={{ margin: 0, fontSize: 12, color: "var(--ink-2)" }}>Applies to new orders only.</p>
          </div>
          </ReadOnlyFields>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(removeRow)}
        onClose={() => setRemoveRow(null)}
        title="Remove zone override"
        size="sm"
        primaryLabel={deleting ? "Removing…" : "Remove override"}
        onPrimary={confirmRemove}
        primaryDisabled={deleting}
        danger
      >
        <p style={{ margin: 0, fontSize: 14 }}>
          {removeRow?.zoneName || "This zone"} will follow the default storage fee:{" "}
          {storagePolicySentence(defaultEffective, symbol)} New orders only.
        </p>
      </Modal>
    </div>
  );
}
