import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSnackbar } from "notistack";
import { useGetAdminAlertsQuery, useMarkAdminAlertsReadMutation } from "../../store/services/api";
import { adminAlertPath } from "../../utilities/adminAlertPath.mjs";
import { alertAge, announcer, badgeText } from "../../utilities/alertBell.mjs";
import "../styles/alert-bell.css";

/** The bell: how many alerts are unread, the latest ones, and each new one on screen as it comes. */
export default function AlertBell() {
  const navigate = useNavigate();
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const { data, isError, isLoading, refetch } = useGetAdminAlertsQuery(undefined, {
    pollingInterval: 20000,
    refetchOnFocus: true,
    refetchOnMountOrArgChange: true,
  });
  const [markRead] = useMarkAdminAlertsReadMutation();
  const alerts = data?.data?.alerts;
  const unread = Number(data?.data?.unread) || 0;
  const badge = badgeText(unread);

  function openAlert(alert) {
    setOpen(false);
    if (!alert.readAt) markRead(alert.id);
    navigate(adminAlertPath(alert));
  }
  const openRef = useRef(openAlert);
  openRef.current = openAlert;

  useEffect(() => {
    if (!alerts) return;
    for (const alert of announcer.fresh(alerts).slice(-3)) {
      enqueueSnackbar(`${alert.title}${alert.body ? `: ${alert.body}` : ""}`, {
        variant: alert.priority === "high" ? "warning" : "info",
        autoHideDuration: alert.priority === "high" ? 15000 : 6000,
        action: (key) => (
          <button
            type="button"
            className="px-2 font-semibold underline"
            onClick={() => {
              closeSnackbar(key);
              openRef.current(alert);
            }}
          >
            View
          </button>
        ),
      });
    }
  }, [alerts, enqueueSnackbar, closeSnackbar]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="jd-bell" ref={boxRef}>
      <button
        type="button"
        className="jd-icon-btn"
        aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Alerts"
        onClick={() => {
          if (!open) refetch();
          setOpen((v) => !v);
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9" />
          <path d="M10 21a2 2 0 0 0 4 0" />
        </svg>
        {badge ? <span className="jd-bell__count" aria-hidden>{badge}</span> : null}
      </button>
      {open ? (
        <div className="jd-bell__panel" role="dialog" aria-label="Alerts">
          <div className="jd-bell__head">
            <b>Alerts</b>
            {unread ? (
              <button type="button" onClick={() => markRead()}>
                Mark all read
              </button>
            ) : null}
          </div>
          <div className="jd-bell__list">
            {(alerts || []).map((a) => (
              <button key={a.id} type="button" className={`jd-bell__item${a.readAt ? "" : " is-unread"}`} onClick={() => openAlert(a)}>
                <span className={`jd-bell__dot${a.priority === "high" ? " is-high" : ""}`} aria-hidden />
                <span className="jd-bell__text">
                  <b>{a.title}</b>
                  {a.body ? <span>{a.body}</span> : null}
                  <small>{alertAge(a.createdAt)}</small>
                </span>
              </button>
            ))}
            {!alerts?.length ? (
              <p className="jd-bell__empty">{isError ? "Alerts could not be loaded." : isLoading ? "Loading…" : "No alerts yet."}</p>
            ) : null}
          </div>
          <button
            type="button"
            className="jd-bell__foot"
            onClick={() => {
              setOpen(false);
              navigate("/admin-notification-settings");
            }}
          >
            Alert settings
          </button>
        </div>
      ) : null}
    </div>
  );
}
