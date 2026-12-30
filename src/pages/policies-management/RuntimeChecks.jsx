import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Field, Input, PageHeader } from "../../design-system";
import { Notice, Toggle } from "../misc-kit";
import { DirectoryError, DirectoryFormCard, PageLoading } from "../directory-table/directoryTable";
import useToaster from "../../components/ui/Toaster";
import WhatsAppMessagesCard from "./WhatsAppMessagesCard";
import NoShowBypassCard from "./NoShowBypassCard";
import OnHoldRemindersCard from "./OnHoldRemindersCard";
import SupportPolicyCard, { LiveTrackingCard } from "./SupportPolicyCard";
import { StripeAccountPanel } from "./AutomaticRefundsSettings";
import PromotionFundingCard from "./PromotionFundingCard";
import { fundingProblem } from "./promotionFunding";
import { formatWait, refundRetrySchedule } from "./refundRetrySchedule";
import {
  useGetAllZonesQuery,
  useGetRevenueRampPolicyQuery,
  useGetRuntimeSettingsQuery,
  useGetShopCapacityOverridesQuery,
  useUpdateRevenueRampPolicyMutation,
  useUpdateRuntimeSettingsMutation,
} from "../../store/services/api";
import ReadOnlyFields from "../services-management/ReadOnlyFields";
import { useAccess } from "../../utilities/useAccess";

/**
 * Shops that set their own slot capacity (Shop → Order routing). Shown whether the
 * all-shops switch is on or off: while it is off their numbers are kept but not used.
 */
function ShopCapacityOverrides({ allShopsOn }) {
  const { data, isLoading, isError } = useGetShopCapacityOverridesQuery();
  const shops = data?.data?.shops ?? data?.shops ?? [];
  const box = { marginTop: 16, paddingTop: 12, borderTop: "1px solid var(--line, #e6e9f0)" };
  const muted = { fontSize: 13, color: "var(--muted, #6b7280)", margin: "4px 0 0" };
  if (isLoading) return <div style={box}><p style={muted}>Loading shops with their own capacity…</p></div>;
  if (isError) return <div style={box}><p style={muted}>Could not load the shops with their own capacity.</p></div>;
  return (
    <div style={box}>
      <div style={{ fontWeight: 600, fontSize: 14 }}>
        Shops with their own capacity ({shops.length})
      </div>
      <p style={muted}>
        {shops.length === 0
          ? "No shop has its own slot capacity. Every shop follows this setting."
          : allShopsOn
            ? "These shops use their own number instead of the one above."
            : "Not used while this setting is off: there is no limit per slot for any shop, these included. Their numbers are kept and used again when you turn it on."}
      </p>
      {shops.length > 0 && (
        <div style={{ overflowX: "auto", marginTop: 8 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--muted, #6b7280)" }}>
                <th style={{ padding: "6px 8px" }}>Shop</th>
                <th style={{ padding: "6px 8px" }}>Zone</th>
                <th style={{ padding: "6px 8px" }}>Own limit per slot</th>
                <th style={{ padding: "6px 8px" }}>Now</th>
              </tr>
            </thead>
            <tbody>
              {shops.map((s) => (
                <tr key={s.shopUserId} style={{ borderTop: "1px solid var(--line, #e6e9f0)" }}>
                  <td style={{ padding: "6px 8px" }}>
                    <Link to={`/shop-management/details/${s.businessId ?? s.shopUserId}`}>{s.shopName}</Link>
                    {s.email ? <div style={{ color: "var(--muted, #6b7280)" }}>{s.email}</div> : null}
                  </td>
                  <td style={{ padding: "6px 8px" }}>{s.zoneName || "—"}</td>
                  <td style={{ padding: "6px 8px" }}>{s.maxOrdersPerSlot ?? "—"}</td>
                  <td style={{ padding: "6px 8px" }}>
                    {s.inUse
                      ? (s.maxOrdersPerSlot === 0 ? "In use: no marketplace orders" : `In use: ${s.maxOrdersPerSlot} per slot`)
                      : "Not used (no limit)"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Max orders per slot when the field is left blank. */
const DEFAULT_SLOT_MAX = 4;

const msToMinutes = (ms) => {
  const n = Number(ms);
  if (!Number.isFinite(n)) return "";
  return String(Math.round(n / 60000));
};

const msToSeconds = (ms) => {
  const n = Number(ms);
  if (!Number.isFinite(n)) return "";
  return String(Math.round(n / 1000));
};

const minutesToMs = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 60000);
};

const secondsToMs = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1000);
};

function zoneList(data) {
  const raw = Array.isArray(data) ? data : data?.zones ?? data?.data ?? [];
  return Array.isArray(raw) ? raw : [];
}

function RevenueRampCard() {
  const { success, error: showError } = useToaster();
  const { data, isLoading, isError } = useGetRevenueRampPolicyQuery();
  const { data: zonesRes } = useGetAllZonesQuery();
  const [savePolicy, { isLoading: saving }] = useUpdateRevenueRampPolicyMutation();
  const { canUpdate } = useAccess("policiesManagement");
  const policy = data?.data;
  const [enabled, setEnabled] = useState(false);
  const [allZones, setAllZones] = useState(true);
  const [zoneIds, setZoneIds] = useState([]);

  useEffect(() => {
    if (!policy) return;
    setEnabled(Boolean(policy.enabled));
    setAllZones(policy.applyToAllZones !== false);
    setZoneIds(
      Array.isArray(policy.zoneIds) ? policy.zoneIds.map((id) => Number(id)) : []
    );
  }, [policy]);

  const zones = useMemo(() => zoneList(zonesRes?.data), [zonesRes?.data]);

  const toggleZone = (id) => {
    const zoneId = Number(id);
    setZoneIds((prev) =>
      prev.includes(zoneId) ? prev.filter((item) => item !== zoneId) : [...prev, zoneId]
    );
  };

  const handleSave = async () => {
    if (enabled && !allZones && zoneIds.length === 0) {
      showError("Select at least one zone, or apply the ramp to all zones.");
      return;
    }
    try {
      await savePolicy({
        enabled,
        applyToAllZones: allZones,
        zoneIds,
      }).unwrap();
      success("New-shop revenue ramp saved. It applies without a server restart.");
    } catch (err) {
      showError(err?.data?.message || "Could not save the revenue ramp.");
    }
  };

  return (
    <DirectoryFormCard
      title="New-shop order revenue"
      hint="Only shops created while this is on, and only in the zones below. A shop that already exists stays on normal commission. The split is laundry after discount. The driver tip still goes to the shop, and the service fee still stays with admin."
    >
      {isLoading ? (
        <p className="jd-field__hint" style={{ margin: 0 }}>
          Loading revenue ramp…
        </p>
      ) : isError ? (
        <DirectoryError>Could not load the revenue ramp.</DirectoryError>
      ) : (
        <ReadOnlyFields disabled={!canUpdate}>
          <Notice tone={enabled ? "warning" : "info"}>
            {enabled
              ? "On. A new shop’s 1st order is 100% admin, the 2nd is 50/50, the 3rd is 100% shop, and the 4th onward uses the zone commission."
              : "Off. Every shop, including new ones, uses the normal zone commission."}
          </Notice>
          <div style={{ marginTop: 12 }}>
            <Toggle
              disabled={!canUpdate}
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              label="Use the new-shop revenue ramp"
            />
          </div>
          <div style={{ marginTop: 12 }}>
            <Toggle
              disabled={!canUpdate}
              checked={allZones}
              onChange={(e) => setAllZones(e.target.checked)}
              label="Apply in all zones"
            />
          </div>
          {!allZones && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>Zones</div>
              <div
                style={{
                  marginTop: 8,
                  maxHeight: 220,
                  overflow: "auto",
                  display: "grid",
                  gap: 8,
                }}
              >
                {zones.length === 0 ? (
                  <p className="jd-field__hint" style={{ margin: 0 }}>
                    No zones found.
                  </p>
                ) : (
                  zones.map((zone) => {
                    const id = Number(zone.id);
                    return (
                      <label
                        key={id}
                        style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}
                      >
                        <input
                          type="checkbox"
                          disabled={!canUpdate}
                          checked={zoneIds.includes(id)}
                          onChange={() => toggleZone(id)}
                        />
                        {zone.name || `Zone ${id}`}
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}
          {canUpdate ? (
            <div style={{ marginTop: 16 }}>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? "Saving…" : "Save new-shop ramp"}
              </Button>
            </div>
          ) : null}
          <p style={{ fontSize: 13, color: "var(--muted, #6b7280)", margin: "12px 0 0" }}>
            Which shops are on the ramp and which orders used their steps:{" "}
            <Link to="/shop-management/shops">All Shops → Show “New-shop ramp”</Link>.
          </p>
        </ReadOnlyFields>
      )}
    </DirectoryFormCard>
  );
}

export default function RuntimeChecks() {
  const { success, error: showError } = useToaster();
  const { canUpdate } = useAccess("policiesManagement");
  const { data, isLoading, isError, refetch } = useGetRuntimeSettingsQuery();
  const [updateSettings, { isLoading: saving }] = useUpdateRuntimeSettingsMutation();

  const settings = useMemo(
    () => data?.data?.settings || {},
    [data?.data?.settings]
  );

  const [geofenceBypass, setGeofenceBypass] = useState(false);
  const [autoChargeEnabled, setAutoChargeEnabled] = useState(true);
  const [delayMinutes, setDelayMinutes] = useState("120");
  const [intervalSeconds, setIntervalSeconds] = useState("60");
  const [maxAttempts, setMaxAttempts] = useState("3");
  const [retryGapMinutes, setRetryGapMinutes] = useState("30");
  const [preferredShopEnabled, setPreferredShopEnabled] = useState(true);
  const [preferredShopWindowMinutes, setPreferredShopWindowMinutes] = useState("10");
  const [preferredShopMinCompleted, setPreferredShopMinCompleted] = useState("2");
  const [shopAcceptCapEnabled, setShopAcceptCapEnabled] = useState(false);
  const [shopAcceptWindowMinutes, setShopAcceptWindowMinutes] = useState("60");
  const [shopAcceptMaxOrders, setShopAcceptMaxOrders] = useState("4");
  const [zoneCatalogOverlaysEnabled, setZoneCatalogOverlaysEnabled] = useState(false);
  const [recurringAutoCreate, setRecurringAutoCreate] = useState(true);
  const [recurringMaxFailures, setRecurringMaxFailures] = useState("3");
  const [recurringTestMode, setRecurringTestMode] = useState(false);
  const [recurringTestMinutesWeekly, setRecurringTestMinutesWeekly] = useState("3");
  const [recurringTestMinutesEveryTwoWeeks, setRecurringTestMinutesEveryTwoWeeks] =
    useState("3");
  const [recurringTestMinutesEveryFourWeeks, setRecurringTestMinutesEveryFourWeeks] =
    useState("3");
  const [outstandingFeesEnabled, setOutstandingFeesEnabled] = useState(true);
  const [outstandingFeesCashBlockOrders, setOutstandingFeesCashBlockOrders] = useState("2");
  const [policyFeePlatformSharePercent, setPolicyFeePlatformSharePercent] = useState("0");
  const [stripeFeeShopPays, setStripeFeeShopPays] = useState(true);
  const [promotionShopSharePercent, setPromotionShopSharePercent] = useState("0");
  const [autoRefundRetryEnabled, setAutoRefundRetryEnabled] = useState(true);
  const [autoRefundMaxTries, setAutoRefundMaxTries] = useState("6");
  const [autoRefundFirstWait, setAutoRefundFirstWait] = useState("1");
  const [autoRefundMaxWait, setAutoRefundMaxWait] = useState("360");

  useEffect(() => {
    const next = data?.data?.settings;
    if (!next || typeof next !== "object") return;
    if (next.geofenceBypassEnabled) {
      setGeofenceBypass(Boolean(next.geofenceBypassEnabled.value));
    }
    if (next.invoiceAutoChargeEnabled) {
      setAutoChargeEnabled(Boolean(next.invoiceAutoChargeEnabled.value));
    }
    if (next.invoiceAutoChargeDelayMs) {
      setDelayMinutes(msToMinutes(next.invoiceAutoChargeDelayMs.value));
    }
    if (next.invoiceAutoChargeJobIntervalMs) {
      setIntervalSeconds(msToSeconds(next.invoiceAutoChargeJobIntervalMs.value));
    }
    if (next.invoiceAutoChargeMaxAttempts) {
      setMaxAttempts(String(next.invoiceAutoChargeMaxAttempts.value ?? 3));
    }
    if (next.invoiceAutoChargeRetryGapMs) {
      setRetryGapMinutes(msToMinutes(next.invoiceAutoChargeRetryGapMs.value));
    }
    if (next.preferredShopEnabled != null) {
      setPreferredShopEnabled(Boolean(next.preferredShopEnabled.value));
    }
    if (next.preferredShopWindowMinutes != null) {
      setPreferredShopWindowMinutes(String(next.preferredShopWindowMinutes.value ?? 10));
    }
    if (next.preferredShopMinCompletedOrders != null) {
      setPreferredShopMinCompleted(String(next.preferredShopMinCompletedOrders.value ?? 2));
    }
    if (next.shopAcceptCapEnabled != null) {
      setShopAcceptCapEnabled(Boolean(next.shopAcceptCapEnabled.value));
    }
    if (next.shopAcceptWindowMinutes != null) {
      setShopAcceptWindowMinutes(String(next.shopAcceptWindowMinutes.value ?? 60));
    }
    if (next.shopAcceptMaxOrders != null) {
      setShopAcceptMaxOrders(String(next.shopAcceptMaxOrders.value ?? 4));
    }
    if (next.zoneCatalogOverridesEnabled != null) {
      setZoneCatalogOverlaysEnabled(Boolean(next.zoneCatalogOverridesEnabled.value));
    }
    if (next.recurringAutoCreateEnabled != null) {
      setRecurringAutoCreate(Boolean(next.recurringAutoCreateEnabled.value));
    }
    if (next.recurringMaxFailuresBeforePause != null) {
      setRecurringMaxFailures(String(next.recurringMaxFailuresBeforePause.value ?? 3));
    }
    if (next.recurringTestModeEnabled != null) {
      setRecurringTestMode(Boolean(next.recurringTestModeEnabled.value));
    }
    if (next.outstandingFeesEnabled != null) {
      setOutstandingFeesEnabled(Boolean(next.outstandingFeesEnabled.value));
    }
    if (next.outstandingFeesCashBlockOrders != null) {
      setOutstandingFeesCashBlockOrders(String(next.outstandingFeesCashBlockOrders.value ?? 2));
    }
    if (next.autoRefundRetryEnabled != null) {
      setAutoRefundRetryEnabled(Boolean(next.autoRefundRetryEnabled.value));
    }
    if (next.autoRefundMaxTries != null) {
      setAutoRefundMaxTries(String(next.autoRefundMaxTries.value ?? 6));
    }
    if (next.autoRefundFirstWaitMinutes != null) {
      setAutoRefundFirstWait(String(next.autoRefundFirstWaitMinutes.value ?? 1));
    }
    if (next.autoRefundMaxWaitMinutes != null) {
      setAutoRefundMaxWait(String(next.autoRefundMaxWaitMinutes.value ?? 360));
    }
    if (next.policyFeePlatformSharePercent != null) {
      setPolicyFeePlatformSharePercent(String(next.policyFeePlatformSharePercent.value ?? 0));
    }
    if (next.stripeFeeShopPays != null) {
      setStripeFeeShopPays(Boolean(next.stripeFeeShopPays.value));
    }
    if (next.promotionShopSharePercent != null) {
      setPromotionShopSharePercent(String(next.promotionShopSharePercent.value ?? 0));
    }
    // Prefer per-frequency values; fall back to the legacy shared interval so
    // older DB rows still populate the new fields on first load.
    const sharedFallback = String(next.recurringTestIntervalMinutes?.value ?? 3);
    setRecurringTestMinutesWeekly(
      String(next.recurringTestIntervalMinutesWeekly?.value ?? sharedFallback)
    );
    setRecurringTestMinutesEveryTwoWeeks(
      String(
        next.recurringTestIntervalMinutesEveryTwoWeeks?.value ?? sharedFallback
      )
    );
    setRecurringTestMinutesEveryFourWeeks(
      String(
        next.recurringTestIntervalMinutesEveryFourWeeks?.value ?? sharedFallback
      )
    );
  }, [data]);

  const envHints = useMemo(() => {
    const geoEnv = settings.geofenceBypassEnabled?.envValue;
    const chargeEnv = settings.invoiceAutoChargeEnabled?.envValue;
    return {
      geofence: geoEnv == null ? "not set in .env" : String(geoEnv),
      invoice: chargeEnv == null ? "not set in .env (defaults on)" : String(chargeEnv),
    };
  }, [settings]);

  const handleSave = async () => {
    const delayMs = minutesToMs(delayMinutes);
    const intervalMs = secondsToMs(intervalSeconds);
    const retryGapMs = minutesToMs(retryGapMinutes);
    const attempts = Number(maxAttempts);

    if (delayMs == null || intervalMs == null || retryGapMs == null) {
      showError("Delay, interval, and retry gap must be valid numbers");
      return;
    }
    if (!Number.isInteger(attempts) || attempts < 1) {
      showError("Max attempts must be a whole number of at least 1");
      return;
    }

    const windowMins = Number(preferredShopWindowMinutes);
    if (!Number.isInteger(windowMins) || windowMins < 1 || windowMins > 60) {
      showError("Preferred shop window must be between 1 and 60 minutes");
      return;
    }
    const minCompleted = Number(preferredShopMinCompleted);
    if (!Number.isInteger(minCompleted) || minCompleted < 1 || minCompleted > 50) {
      showError("Completed orders before the head-start must be between 1 and 50");
      return;
    }

    const acceptWindowMins = Number(shopAcceptWindowMinutes);
    // Optional field: blank means the default, never 0 (0 stops all marketplace orders).
    const acceptMax = String(shopAcceptMaxOrders).trim() === "" ? DEFAULT_SLOT_MAX : Number(shopAcceptMaxOrders);
    if (shopAcceptCapEnabled) {
      if (!Number.isInteger(acceptMax) || acceptMax < 0 || acceptMax > 500) {
        showError("Max orders per slot must be between 0 and 500");
        return;
      }
    }

    const recurringFailures = Number(recurringMaxFailures);
    if (!Number.isInteger(recurringFailures) || recurringFailures < 1 || recurringFailures > 10) {
      showError("Recurring max failures must be between 1 and 10");
      return;
    }

    const feeBlockRaw = String(outstandingFeesCashBlockOrders).trim();
    const feeBlockOrders = feeBlockRaw === "" ? 2 : Number(feeBlockRaw);
    if (!Number.isInteger(feeBlockOrders) || feeBlockOrders < 0 || feeBlockOrders > 20) {
      showError("Unpaid fees: block cash after must be a whole number from 0 to 20");
      return;
    }
    const shareRaw = String(policyFeePlatformSharePercent).trim();
    const feeSharePercent = shareRaw === "" ? 0 : Number(shareRaw);
    if (!Number.isInteger(feeSharePercent) || feeSharePercent < 0 || feeSharePercent > 100) {
      showError("Customer fees: platform share must be a whole number from 0 to 100");
      return;
    }

    const promoShareProblem = fundingProblem(promotionShopSharePercent);
    if (promoShareProblem) {
      showError(promoShareProblem);
      return;
    }
    const promoShareRaw = String(promotionShopSharePercent).trim();
    const promoSharePercent = promoShareRaw === "" ? 0 : Number(promoShareRaw);

    const refundTries = Number(autoRefundMaxTries);
    const refundFirst = Number(autoRefundFirstWait);
    const refundLongest = Number(autoRefundMaxWait);
    if (!Number.isInteger(refundTries) || refundTries < 1 || refundTries > 20) {
      showError("Automatic refunds: tries must be a whole number from 1 to 20");
      return;
    }
    if (!Number.isInteger(refundFirst) || refundFirst < 1 || refundFirst > 1440) {
      showError("Automatic refunds: first wait must be 1 to 1440 minutes");
      return;
    }
    if (!Number.isInteger(refundLongest) || refundLongest < refundFirst || refundLongest > 2880) {
      showError("Automatic refunds: longest wait must be from the first wait up to 2880 minutes");
      return;
    }

    const parseTestMinutes = (raw, label) => {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1) {
        showError(`${label} test interval must be a whole number of at least 1 minute`);
        return null;
      }
      return n;
    };

    let weeklyMins = null;
    let twoWeekMins = null;
    let fourWeekMins = null;
    if (recurringTestMode) {
      weeklyMins = parseTestMinutes(recurringTestMinutesWeekly, "Weekly");
      if (weeklyMins == null) return;
      twoWeekMins = parseTestMinutes(
        recurringTestMinutesEveryTwoWeeks,
        "Every two weeks"
      );
      if (twoWeekMins == null) return;
      fourWeekMins = parseTestMinutes(
        recurringTestMinutesEveryFourWeeks,
        "Every four weeks"
      );
      if (fourWeekMins == null) return;
    }

    try {
      await updateSettings({
        geofenceBypassEnabled: geofenceBypass,
        invoiceAutoChargeEnabled: autoChargeEnabled,
        invoiceAutoChargeDelayMs: delayMs,
        invoiceAutoChargeJobIntervalMs: intervalMs,
        invoiceAutoChargeMaxAttempts: attempts,
        invoiceAutoChargeRetryGapMs: retryGapMs,
        preferredShopEnabled,
        preferredShopWindowMinutes: windowMins,
        preferredShopMinCompletedOrders: minCompleted,
        shopAcceptCapEnabled,
        shopAcceptWindowMinutes: Number.isInteger(acceptWindowMins)
          ? acceptWindowMins
          : 60,
        shopAcceptMaxOrders: Number.isInteger(acceptMax) ? acceptMax : DEFAULT_SLOT_MAX,
        zoneCatalogOverridesEnabled: zoneCatalogOverlaysEnabled,
        recurringAutoCreateEnabled: recurringAutoCreate,
        recurringMaxFailuresBeforePause: recurringFailures,
        recurringTestModeEnabled: recurringTestMode,
        outstandingFeesEnabled,
        outstandingFeesCashBlockOrders: feeBlockOrders,
        policyFeePlatformSharePercent: feeSharePercent,
        promotionShopSharePercent: promoSharePercent,
        stripeFeeShopPays,
        autoRefundRetryEnabled,
        autoRefundMaxTries: refundTries,
        autoRefundFirstWaitMinutes: refundFirst,
        autoRefundMaxWaitMinutes: refundLongest,
        ...(recurringTestMode
          ? {
              recurringTestIntervalMinutesWeekly: weeklyMins,
              recurringTestIntervalMinutesEveryTwoWeeks: twoWeekMins,
              recurringTestIntervalMinutesEveryFourWeeks: fourWeekMins,
              // Keep shared fallback in sync with Weekly so older readers stay sane.
              recurringTestIntervalMinutes: weeklyMins,
            }
          : {}),
      }).unwrap();
      success("Runtime checks saved. They apply without a server restart.");
      refetch();
    } catch (err) {
      showError(err?.data?.message || "Failed to save runtime checks");
    }
  };

  return (
    <div style={{ display: "grid", gap: 20, maxWidth: 720 }}>
      <PageHeader
        title="Runtime checks"
        description="Geofence bypass and invoice auto-charge used to live only in server .env. These values are stored in the database and take effect immediately."
      />

      <RevenueRampCard />

      {isLoading ? (
        <PageLoading label="Loading runtime settings…" />
      ) : isError ? (
        <DirectoryError>Could not load runtime settings.</DirectoryError>
      ) : (
        <>
          <NoShowBypassCard settings={settings} />
          <ReadOnlyFields disabled={!canUpdate}>
          <DirectoryFormCard title="Driver geofence">
            <Notice tone={geofenceBypass ? "warning" : "info"}>
              {geofenceBypass
                ? "Bypass is ON. Agents can mark Arrived / Failed from anywhere. Turn this off on production."
                : "Bypass is OFF. Agents must be inside the arrival radius."}
            </Notice>
            <div style={{ marginTop: 12 }}>
              <Toggle
                disabled={!canUpdate}
                checked={geofenceBypass}
                onChange={(e) => setGeofenceBypass(e.target.checked)}
                label="Bypass geofence distance check"
              />
            </div>
            <p className="jd-field__hint" style={{ margin: "8px 0 0" }}>
              Env fallback ({settings.geofenceBypassEnabled?.envKey}): {envHints.geofence}
            </p>
          </DirectoryFormCard>

          <DirectoryFormCard
            title="Invoice auto-charge"
            hint="After the shop finalizes an invoice, the worker charges the remaining card balance. Changing delay does not rewrite bookings already scheduled."
          >
            <Toggle
              disabled={!canUpdate}
              checked={autoChargeEnabled}
              onChange={(e) => setAutoChargeEnabled(e.target.checked)}
              label="Enable invoice auto-charge"
            />
            <p className="jd-field__hint" style={{ margin: "8px 0 16px" }}>
              Env fallback ({settings.invoiceAutoChargeEnabled?.envKey}): {envHints.invoice}
            </p>
            <div style={{ display: "grid", gap: 12 }}>
              <Field
                label="Delay after finalize (minutes)"
                htmlFor="rc-delay"
                hint="First charge wait. Local/QA often uses 2 minutes; production default is 120."
              >
                <Input
                  id="rc-delay"
                  type="number"
                  min={0}
                  value={delayMinutes}
                  onChange={(e) => setDelayMinutes(e.target.value)}
                />
              </Field>
              <Field
                label="Worker poll interval (seconds)"
                htmlFor="rc-interval"
                hint="How often the worker looks for due charges. Minimum 10 seconds."
              >
                <Input
                  id="rc-interval"
                  type="number"
                  min={10}
                  value={intervalSeconds}
                  onChange={(e) => setIntervalSeconds(e.target.value)}
                />
              </Field>
              <Field label="Max scheduled attempts" htmlFor="rc-attempts">
                <Input
                  id="rc-attempts"
                  type="number"
                  min={1}
                  max={10}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(e.target.value)}
                />
              </Field>
              <Field
                label="Retry gap (minutes)"
                htmlFor="rc-retry"
                hint="Wait between recoverable card declines."
              >
                <Input
                  id="rc-retry"
                  type="number"
                  min={0}
                  value={retryGapMinutes}
                  onChange={(e) => setRetryGapMinutes(e.target.value)}
                />
              </Field>
            </div>
          </DirectoryFormCard>

          <DirectoryFormCard
            title="Preferred shop assignment"
            hint="A customer becomes a shop's returning customer once that shop has completed the number of their orders set below. Their next order goes to that shop first for a private head-start window; if it doesn't accept in time, the order opens to all shops in the zone."
          >
            <Toggle
              disabled={!canUpdate}
              checked={preferredShopEnabled}
              onChange={(e) => setPreferredShopEnabled(e.target.checked)}
              label="Send new bookings to preferred shop first"
            />
            {preferredShopEnabled && (
              <div style={{ marginTop: 16 }}>
                <Field
                  label="Head-start window (minutes)"
                  htmlFor="rc-preferred-window"
                  hint="How long the preferred shop has exclusive access before the booking broadcasts to all shops. Min 1, max 60."
                >
                  <Input
                    id="rc-preferred-window"
                    type="number"
                    min={1}
                    max={60}
                    value={preferredShopWindowMinutes}
                    onChange={(e) => setPreferredShopWindowMinutes(e.target.value)}
                    style={{ maxWidth: 120 }}
                  />
                </Field>
                <div style={{ marginTop: 16 }}>
                  <Field
                    label="Completed orders before a shop gets the head-start"
                    htmlFor="rc-preferred-min-completed"
                    hint="How many of the customer's orders (in that zone) the shop must have completed before the customer counts as its returning customer. Below that, the order goes to all shops at once. A shop an admin assigned the customer to does not need this. Min 1, max 50."
                  >
                    <Input
                      id="rc-preferred-min-completed"
                      type="number"
                      min={1}
                      max={50}
                      value={preferredShopMinCompleted}
                      onChange={(e) => setPreferredShopMinCompleted(e.target.value)}
                      style={{ maxWidth: 120 }}
                    />
                  </Field>
                </div>
              </div>
            )}
          </DirectoryFormCard>

          <DirectoryFormCard
            title="Shop slot capacity (all shops)"
            hint="How many pickups + deliveries one shop can have in one booking slot (e.g. 11:00–12:00). A new order needs room in its pickup slot and its delivery slot; other slots, days and future dates have their own room. Shops with a full slot are skipped so the order goes to others; if every shop is full, admins are alerted and the order is offered again when a slot frees. When off, there is no limit: a shop can take as many orders in a slot as it likes, including shops with their own capacity (Shop → Order routing); their numbers are kept for when this is on again. Admin assign always works."
          >
            <Toggle
              disabled={!canUpdate}
              checked={shopAcceptCapEnabled}
              onChange={(e) => setShopAcceptCapEnabled(e.target.checked)}
              label="Use slot capacity for all shops"
            />
            {shopAcceptCapEnabled && (
              <div
                style={{
                  marginTop: 16,
                  display: "grid",
                  gridTemplateColumns: "minmax(0, 320px)",
                  gap: 12,
                }}
              >
                <Field
                  label="Max orders per slot (optional)"
                  htmlFor="rc-accept-max"
                  hint={`Pickups + deliveries every shop can have in one slot, e.g. 5 or 6. Blank = ${DEFAULT_SLOT_MAX} (default). 0 = nobody can accept via marketplace.`}
                >
                  <Input
                    id="rc-accept-max"
                    type="number"
                    min={0}
                    max={500}
                    placeholder={`${DEFAULT_SLOT_MAX} (default)`}
                    value={shopAcceptMaxOrders}
                    onChange={(e) => setShopAcceptMaxOrders(e.target.value)}
                  />
                </Field>
              </div>
            )}
            <ShopCapacityOverrides allShopsOn={Boolean(settings?.shopAcceptCapEnabled?.value)} />
          </DirectoryFormCard>

          <DirectoryFormCard
            title="Zone catalog overlays"
            hint="When on, each zone can have its own prices and hidden items. When off, every zone uses the master catalog."
          >
            <Notice tone={zoneCatalogOverlaysEnabled ? "warning" : "info"}>
              {zoneCatalogOverlaysEnabled
                ? "Overlays are ON. Customers and agents see zone prices. New charges use those prices."
                : "Overlays are OFF. Zone Catalog edits are saved but apps still show master prices."}
            </Notice>
            <div style={{ marginTop: 12 }}>
              <Toggle
                disabled={!canUpdate}
                checked={zoneCatalogOverlaysEnabled}
                onChange={(e) => setZoneCatalogOverlaysEnabled(e.target.checked)}
                label="Zone catalog overlays"
              />
            </div>
            <p className="jd-field__hint" style={{ margin: "8px 0 0" }}>
              Env fallback ({settings.zoneCatalogOverridesEnabled?.envKey || "ZONE_CATALOG_OVERRIDES"}):{" "}
              {settings.zoneCatalogOverridesEnabled?.envValue == null
                ? "not set in .env (defaults off)"
                : String(settings.zoneCatalogOverridesEnabled.envValue)}
            </p>
          </DirectoryFormCard>

          <DirectoryFormCard
            title="Recurring orders"
            hint="Recurring bookings (Weekly / Every two weeks / Every four weeks) auto-generate the next order one interval AFTER the order date — not immediately after delivery. A background scheduler creates the next order when its time arrives."
          >
            <Toggle
              disabled={!canUpdate}
              checked={recurringAutoCreate}
              onChange={(e) => setRecurringAutoCreate(e.target.checked)}
              label="Enable recurring auto-create"
            />
            <p className="jd-field__hint" style={{ margin: "8px 0 16px" }}>
              Env fallback ({settings.recurringAutoCreateEnabled?.envKey || "RECURRING_AUTO_CREATE_ENABLED"}):{" "}
              {settings.recurringAutoCreateEnabled?.envValue == null
                ? "not set in .env (defaults on)"
                : String(settings.recurringAutoCreateEnabled.envValue)}
            </p>

            <div style={{ display: "grid", gap: 12 }}>
              <Field
                label="Max generation failures before pause"
                htmlFor="rc-recurring-failures"
                hint="Auto-pause a recurring plan after this many consecutive generation failures. Min 1, max 10."
              >
                <Input
                  id="rc-recurring-failures"
                  type="number"
                  min={1}
                  max={10}
                  value={recurringMaxFailures}
                  onChange={(e) => setRecurringMaxFailures(e.target.value)}
                  style={{ maxWidth: 120 }}
                />
              </Field>
            </div>

            <div style={{ marginTop: 16 }}>
              <Notice tone={recurringTestMode ? "warning" : "info"}>
                {recurringTestMode
                  ? `TEST MODE ON. Weekly → ${recurringTestMinutesWeekly || "?"} min · Every two weeks → ${recurringTestMinutesEveryTwoWeeks || "?"} min · Every four weeks → ${recurringTestMinutesEveryFourWeeks || "?"} min. Just Once never auto-generates. Turn OFF on production.`
                  : "Test mode is OFF. Recurring orders use their real cadence (Weekly = 7 days, Every two weeks = 14 days, Every four weeks = 28 days)."}
              </Notice>
              <div style={{ marginTop: 12 }}>
                <Toggle
                  disabled={!canUpdate}
                  checked={recurringTestMode}
                  onChange={(e) => setRecurringTestMode(e.target.checked)}
                  label="Enable recurring test mode (compress interval to minutes)"
                />
              </div>
              {recurringTestMode && (
                <div
                  style={{
                    marginTop: 16,
                    display: "grid",
                    gap: 14,
                    padding: 14,
                    borderRadius: "var(--r-md)",
                    border: "1px solid var(--line)",
                    background: "var(--canvas)",
                  }}
                >
                  <p
                    style={{
                      margin: 0,
                      fontSize: 12.5,
                      color: "var(--muted)",
                      lineHeight: 1.45,
                    }}
                  >
                    Set each customer-app frequency’s test interval in minutes.
                    Same value on all three = same behaviour as before; different
                    values = each cadence regenerates on its own clock.
                  </p>

                  <Field
                    label="Just Once"
                    htmlFor="rc-recurring-test-just-once"
                    hint="Just Once never auto-generates a next order — no test interval."
                  >
                    <Input
                      id="rc-recurring-test-just-once"
                      value="N/A — does not recur"
                      disabled
                      style={{ maxWidth: 220 }}
                    />
                  </Field>

                  <Field
                    label="Weekly (real = 7 days)"
                    htmlFor="rc-recurring-test-weekly"
                    hint="Minutes until the next Weekly order is generated in test mode."
                  >
                    <Input
                      id="rc-recurring-test-weekly"
                      type="number"
                      min={1}
                      value={recurringTestMinutesWeekly}
                      onChange={(e) => setRecurringTestMinutesWeekly(e.target.value)}
                      style={{ maxWidth: 120 }}
                    />
                  </Field>

                  <Field
                    label="Every two weeks (real = 14 days)"
                    htmlFor="rc-recurring-test-two-weeks"
                    hint="Minutes until the next Every-two-weeks order is generated in test mode."
                  >
                    <Input
                      id="rc-recurring-test-two-weeks"
                      type="number"
                      min={1}
                      value={recurringTestMinutesEveryTwoWeeks}
                      onChange={(e) =>
                        setRecurringTestMinutesEveryTwoWeeks(e.target.value)
                      }
                      style={{ maxWidth: 120 }}
                    />
                  </Field>

                  <Field
                    label="Every four weeks (real = 28 days)"
                    htmlFor="rc-recurring-test-four-weeks"
                    hint="Minutes until the next Every-four-weeks order is generated in test mode."
                  >
                    <Input
                      id="rc-recurring-test-four-weeks"
                      type="number"
                      min={1}
                      value={recurringTestMinutesEveryFourWeeks}
                      onChange={(e) =>
                        setRecurringTestMinutesEveryFourWeeks(e.target.value)
                      }
                      style={{ maxWidth: 120 }}
                    />
                  </Field>
                </div>
              )}
            </div>
          </DirectoryFormCard>

          <DirectoryFormCard
            title="Customer fees"
            hint="Cancellation, no-show, reschedule and storage fees. A fee the customer did not pay at the time (cash order, no card or card declined) is kept as an unpaid fee for the shop of that order and added to the customer's next bill."
          >
            <Toggle
              disabled={!canUpdate}
              checked={outstandingFeesEnabled}
              onChange={(e) => setOutstandingFeesEnabled(e.target.checked)}
              label="Add unpaid fees to the customer's next bill"
            />
            <div style={{ marginTop: 16 }}>
              <Field
                label="Block cash orders after unpaid fees from this many orders"
                htmlFor="rc-outstanding-fees-block"
                hint="A customer with unpaid fees from this many orders or more must pay by card. 0 = never block cash. Min 0, max 20."
              >
                <Input
                  id="rc-outstanding-fees-block"
                  type="number"
                  min={0}
                  max={20}
                  step={1}
                  value={outstandingFeesCashBlockOrders}
                  onChange={(e) => setOutstandingFeesCashBlockOrders(e.target.value)}
                  style={{ maxWidth: 120 }}
                />
              </Field>
            </div>
            <div style={{ marginTop: 16 }}>
              <Field
                label="Platform share of customer fees (%)"
                htmlFor="rc-policy-fee-share"
                hint="The platform keeps this percentage of every customer fee (cancellation, no-show, reschedule, storage); the rest goes to the shop of the order. 0 = the shop gets the whole fee. Min 0, max 100."
              >
                <Input
                  id="rc-policy-fee-share"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={policyFeePlatformSharePercent}
                  onChange={(e) => setPolicyFeePlatformSharePercent(e.target.value)}
                  style={{ maxWidth: 120 }}
                />
              </Field>
            </div>
          </DirectoryFormCard>

          <DirectoryFormCard
            title="Card processing fees (Stripe): who pays"
            hint="Stripe keeps a fee on every card payment: one at booking, another when added services are paid. It is taken from the shop's wallet as its own entry, never more than the shop earned on that order; admin pays the rest (cancelled and fully refunded orders). A change counts for card payments taken after you save."
          >
            <Toggle
              disabled={!canUpdate}
              checked={stripeFeeShopPays}
              onChange={(e) => setStripeFeeShopPays(e.target.checked)}
              label="The shop pays Stripe's fee"
            />
          </DirectoryFormCard>

          <PromotionFundingCard
            value={promotionShopSharePercent}
            onChange={setPromotionShopSharePercent}
            disabled={!canUpdate}
          />

          <DirectoryFormCard
            title="Automatic card refunds"
            hint="When on-hold items go back uncleaned or a paid invoice is lowered, the difference goes back to the card by itself. If Stripe refuses the refund, it is tried again on this plan; each try works the amount out again from Stripe, so nothing is refunded twice. After the last try, admins get an alert and can retry from the order."
          >
            <StripeAccountPanel />
            <div style={{ marginTop: 16 }}>
              <Toggle
                disabled={!canUpdate}
                checked={autoRefundRetryEnabled}
                onChange={(e) => setAutoRefundRetryEnabled(e.target.checked)}
                label="Retry failed refunds automatically"
              />
            </div>
            {autoRefundRetryEnabled ? (
              <>
                <div
                  style={{
                    marginTop: 16,
                    display: "grid",
                    gap: 16,
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  }}
                >
                  <Field
                    label="Tries before alerting admins"
                    htmlFor="rc-refund-tries"
                    hint="1 to 20. Default 6."
                  >
                    <Input
                      id="rc-refund-tries"
                      type="number"
                      min={1}
                      max={20}
                      step={1}
                      value={autoRefundMaxTries}
                      onChange={(e) => setAutoRefundMaxTries(e.target.value)}
                      style={{ maxWidth: 120 }}
                    />
                  </Field>
                  <Field
                    label="First wait (minutes)"
                    htmlFor="rc-refund-first"
                    hint="After the failure. Default 1."
                  >
                    <Input
                      id="rc-refund-first"
                      type="number"
                      min={1}
                      max={1440}
                      step={1}
                      value={autoRefundFirstWait}
                      onChange={(e) => setAutoRefundFirstWait(e.target.value)}
                      style={{ maxWidth: 120 }}
                    />
                  </Field>
                  <Field
                    label="Longest wait (minutes)"
                    htmlFor="rc-refund-longest"
                    hint="Each wait is 4× the one before, up to this. Default 360 (6 h)."
                  >
                    <Input
                      id="rc-refund-longest"
                      type="number"
                      min={1}
                      max={2880}
                      step={1}
                      value={autoRefundMaxWait}
                      onChange={(e) => setAutoRefundMaxWait(e.target.value)}
                      style={{ maxWidth: 120 }}
                    />
                  </Field>
                </div>
                {(() => {
                  const waits = refundRetrySchedule({
                    maxTries: autoRefundMaxTries,
                    firstWaitMinutes: autoRefundFirstWait,
                    maxWaitMinutes: autoRefundMaxWait,
                  });
                  const total = waits.reduce((t, m) => t + m, 0);
                  return (
                    <p style={{ margin: "12px 0 0", fontSize: 13, color: "#4B5563" }}>
                      Tries after: {waits.map(formatWait).join(" → ")}. Admins are alerted about{" "}
                      {formatWait(total)} after the first failure if it still has not gone through.
                    </p>
                  );
                })()}
              </>
            ) : (
              <p style={{ margin: "12px 0 0", fontSize: 13, color: "#4B5563" }}>
                Off: a failed refund alerts admins at once; refund from the order (Retry now) or by hand.
              </p>
            )}
            <p style={{ margin: "8px 0 0", fontSize: 12, color: "#6B7280" }}>
              Changed waits apply from the next try; changed tries apply to refunds that fail from now on.
            </p>
          </DirectoryFormCard>

          {canUpdate ? (
            <Button onClick={handleSave} disabled={saving}>
              {saving ? "Saving…" : "Save runtime checks"}
            </Button>
          ) : null}

          <div style={{ marginTop: 24 }}>
            <OnHoldRemindersCard settings={settings} />
          </div>

          </ReadOnlyFields>

          <div style={{ marginTop: 24 }}>
            <WhatsAppMessagesCard settings={settings} />
          </div>

          <div style={{ marginTop: 24 }}>
            <SupportPolicyCard settings={settings} />
          </div>

          <div style={{ marginTop: 24 }}>
            <LiveTrackingCard settings={settings} />
          </div>
        </>
      )}
    </div>
  );
}
