import { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Textarea,
} from "../../design-system";
import useToaster from "../../components/ui/Toaster";
import { useAccess } from "../../utilities/useAccess";
import {
  useGetAppReleasesQuery,
  useNotifyAppReleaseMutation,
  useUpdateAppReleaseMutation,
} from "../../store/services/api";
import styles from "./AppUpdates.module.css";

const VERSION_RE = /^\d{1,5}(\.\d{1,5}){0,3}$/;
const MAX_MESSAGE = 300;
const PLATFORM_LABEL = { android: "Android · Google Play", ios: "iOS · App Store" };
const APP_LABEL = { customer: "Customer app", agent: "Shop (agent) app" };

/** -1 / 0 / 1; missing parts count as 0, so "1.2" equals "1.2.0". */
function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

function errText(err, fallback) {
  return err?.data?.message || err?.error || fallback;
}

function formFrom(release) {
  return {
    latestVersion: release?.latestVersion || "",
    minimumVersion: release?.minimumVersion || "",
    message: release?.message || "",
    storeUrl: release?.storeUrl || "",
  };
}

function formatWhen(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function validate(form) {
  const errors = {};
  const latest = form.latestVersion.trim();
  const minimum = form.minimumVersion.trim();
  if (latest && !VERSION_RE.test(latest)) errors.latestVersion = "Use numbers like 1.3.2";
  if (minimum && !VERSION_RE.test(minimum)) errors.minimumVersion = "Use numbers like 1.2.0";
  if (minimum && !latest) errors.minimumVersion = "Set the latest version first";
  if (
    !errors.latestVersion &&
    !errors.minimumVersion &&
    minimum &&
    latest &&
    compareVersions(minimum, latest) > 0
  ) {
    errors.minimumVersion = "Cannot be newer than the latest version";
  }
  if (!form.storeUrl.trim().startsWith("https://")) errors.storeUrl = "Full https:// store link";
  if (form.message.length > MAX_MESSAGE) errors.message = `${MAX_MESSAGE} characters max`;
  return errors;
}

function ReleaseCard({ release, onAskNotify }) {
  const { success, error: showError } = useToaster();
  const { canCreate, canUpdate } = useAccess("sendNotifications");
  const [form, setForm] = useState(() => formFrom(release));
  const [saveRelease, { isLoading: saving }] = useUpdateAppReleaseMutation();

  useEffect(() => {
    setForm(formFrom(release));
  }, [release]);

  const saved = formFrom(release);
  const dirty = Object.keys(saved).some((k) => saved[k] !== form[k]);
  const errors = validate(form);
  const hasErrors = Object.keys(errors).length > 0;
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const onSave = async () => {
    try {
      await saveRelease({
        app: release.app,
        platform: release.platform,
        latestVersion: form.latestVersion.trim(),
        minimumVersion: form.minimumVersion.trim(),
        message: form.message.trim(),
        storeUrl: form.storeUrl.trim(),
      }).unwrap();
      success(`${APP_LABEL[release.app]} (${release.platform}) saved`);
    } catch (err) {
      showError(errText(err, "Could not save"));
    }
  };

  const forced = Boolean(release.minimumVersion);
  const alreadyNotified =
    release.notifiedVersion && release.notifiedVersion === release.latestVersion;

  return (
    <section className={styles.card} aria-label={`${APP_LABEL[release.app]} ${release.platform}`}>
      <header className={styles.cardHead}>
        <div>
          <h2 className={styles.cardTitle}>{APP_LABEL[release.app]}</h2>
          <p className={styles.cardSub}>{PLATFORM_LABEL[release.platform]}</p>
        </div>
        <div className={styles.badges}>
          {release.latestVersion ? (
            <Badge tone="brand">Live v{release.latestVersion}</Badge>
          ) : (
            <Badge>Not set</Badge>
          )}
          {forced ? <Badge tone="danger">Forced below v{release.minimumVersion}</Badge> : null}
        </div>
      </header>

      <div className={styles.inUse}>
        <span className={styles.inUseLabel}>In use (last 30 days):</span>{" "}
        {release.seenVersions?.length
          ? release.seenVersions.map((v) => `${v.version} (${v.opens})`).join(" · ")
          : "no app has reported its version yet"}
      </div>
      {release.latestBelowInstalled ? (
        <div className={styles.warn}>
          Latest {release.latestVersion} is older than v{release.highestSeenVersion}, which is
          already installed, so nobody will see the update. Enter the version shown in{" "}
          {release.platform === "ios" ? "App Store Connect" : "Google Play Console"} for the new
          build (e.g. a number above {release.highestSeenVersion}).
        </div>
      ) : null}

      <div className={styles.grid2}>
        <Field
          label="Latest version in store"
          hint="Older apps see “Update available”"
          error={errors.latestVersion}
        >
          <Input
            value={form.latestVersion}
            onChange={set("latestVersion")}
            placeholder="e.g. 1.3.2"
            inputMode="decimal"
            aria-label="Latest version"
            disabled={!canUpdate}
          />
        </Field>
        <Field
          label="Minimum version (optional)"
          hint="Older apps must update; leave empty for none"
          error={errors.minimumVersion}
        >
          <Input
            value={form.minimumVersion}
            onChange={set("minimumVersion")}
            placeholder="e.g. 1.2.0"
            inputMode="decimal"
            aria-label="Minimum version"
            disabled={!canUpdate}
          />
        </Field>
      </div>

      <Field
        label="Message (optional)"
        hint={`${form.message.length}/${MAX_MESSAGE} · shown in the app and as the push text`}
        error={errors.message}
      >
        <Textarea
          value={form.message}
          onChange={set("message")}
          rows={2}
          maxLength={MAX_MESSAGE}
          placeholder="New look, faster checkout and bug fixes."
          aria-label="Update message"
          disabled={!canUpdate}
        />
      </Field>

      <Field label="Store link" error={errors.storeUrl}>
        <Input value={form.storeUrl} onChange={set("storeUrl")} aria-label="Store link" disabled={!canUpdate} />
      </Field>

      <footer className={styles.cardFoot}>
        <span className={styles.notified}>
          {release.notifiedAt
            ? `Last notified: v${release.notifiedVersion} · ${formatWhen(release.notifiedAt)}`
            : "No update notice sent yet"}
        </span>
        <div className={styles.actions}>
          {canUpdate ? (
            <Button
              variant="secondary"
              disabled={!dirty || hasErrors || saving}
              onClick={onSave}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          ) : null}
          {canCreate ? (
            <Button
              disabled={dirty || !release.latestVersion}
              title={dirty ? "Save your changes first" : undefined}
              onClick={() => onAskNotify(release)}
            >
              {alreadyNotified ? "Notify again" : "Publish & notify"}
            </Button>
          ) : null}
        </div>
      </footer>
    </section>
  );
}

export default function AppUpdatesPage() {
  const { success, error: showError } = useToaster();
  const { data, isLoading, isError, error, refetch } = useGetAppReleasesQuery();
  const [notify, { isLoading: notifying }] = useNotifyAppReleaseMutation();
  const [pending, setPending] = useState(null);
  const [lastPush, setLastPush] = useState(null);

  // Customer app first, then the shop app; Android before iOS.
  const releases = useMemo(() => {
    const order = { customer: 0, agent: 1 };
    return [...(data?.data?.releases || [])].sort(
      (a, b) =>
        (order[a.app] ?? 9) - (order[b.app] ?? 9) ||
        a.platform.localeCompare(b.platform)
    );
  }, [data]);

  const onConfirmNotify = async () => {
    if (!pending || notifying) return;
    try {
      const res = await notify({ app: pending.app, platform: pending.platform }).unwrap();
      setLastPush({ release: pending, push: res?.data?.push || {} });
      success(res?.message || "Update notice sent");
      setPending(null);
    } catch (err) {
      showError(errText(err, "Could not send the update notice"));
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="App Updates"
        description="After a new version goes live on Google Play or the App Store, enter it here. Users on older versions see an update prompt that opens the store."
      />

      <div className={styles.notice}>
        <strong>How it works:</strong> <em>Latest version</em> shows an optional
        “Update available” prompt with a Later button. <em>Minimum version</em>{" "}
        blocks older apps until they update; use it only for breaking changes.{" "}
        <em>Publish &amp; notify</em> sends a push to every user of that app.
        Android and iOS have their own version numbers.
      </div>

      {isLoading ? <p className={styles.muted}>Loading…</p> : null}
      {isError ? (
        <ErrorState
          title="Could not load app releases"
          description={errText(error, "Try again")}
          onReload={refetch}
          reloadLabel="Try again"
          compact
        />
      ) : null}

      {lastPush ? (
        <div className={styles.result}>
          <strong>
            Sent to {APP_LABEL[lastPush.release.app]} users
          </strong>
          <div className={styles.badges}>
            <Badge>Targeted: {lastPush.push.targetedUsers ?? 0}</Badge>
            <Badge tone="success">Delivered: {lastPush.push.usersDelivered ?? 0}</Badge>
            <Badge tone="warning">No token: {lastPush.push.usersNoToken ?? 0}</Badge>
            <Badge tone="danger">Failed: {lastPush.push.usersFailed ?? 0}</Badge>
          </div>
        </div>
      ) : null}

      <div className={styles.cards}>
        {releases.map((r) => (
          <ReleaseCard key={`${r.app}-${r.platform}`} release={r} onAskNotify={setPending} />
        ))}
      </div>

      <Modal
        open={Boolean(pending)}
        onClose={() => !notifying && setPending(null)}
        title="Send update notice?"
        description={
          pending
            ? `Push to every ${pending.app === "customer" ? "customer" : "shop"} with the app installed.`
            : ""
        }
        secondaryLabel="Cancel"
        primaryLabel={notifying ? "Sending…" : "Send to all"}
        primaryDisabled={notifying}
        secondaryDisabled={notifying}
        onPrimary={onConfirmNotify}
      >
        {pending ? (
          <div className={styles.confirm}>
            <strong>{pending.appName} update available</strong>
            <p className={styles.muted}>
              {pending.message ||
                `Version ${pending.latestVersion} is ready. Update now for the latest fixes and features.`}
            </p>
            <p className={styles.muted}>
              Goes to all {pending.app === "customer" ? "customers" : "shops"} on
              Android and iOS. Tapping it opens their store; anyone already up to
              date just sees “You have the latest version”.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
