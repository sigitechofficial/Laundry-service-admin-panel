import { Suspense, useEffect, useRef } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { useSnackbar } from "notistack";
import Layout from "./Layout";
import { Delay } from "./Loaders";
import ViewOnlyNotice from "./ViewOnlyNotice";
import {
  startAdminForegroundNotifications,
  ensureAdminFcmRegistered,
} from "../../utilities/adminWebNotifications";

export default function PrivateLayout() {
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      await startAdminForegroundNotifications({
        onOpen: (path) => navigateRef.current(path),
        onNotify: ({ title, body, path }) => {
          if (cancelled) return;
          enqueueSnackbar(`${title}${body ? `: ${body}` : ""}`, {
            variant: "info",
            autoHideDuration: 6000,
            action:
              path === "/"
                ? undefined
                : (key) => (
                    <button
                      type="button"
                      className="px-2 font-semibold underline"
                      onClick={() => {
                        closeSnackbar(key);
                        navigateRef.current(path);
                      }}
                    >
                      View
                    </button>
                  ),
          });
        },
      });

      if (!cancelled) await ensureAdminFcmRegistered();
    })();

    return () => {
      cancelled = true;
    };
  }, [enqueueSnackbar, closeSnackbar]);

  return (
    <Layout
      content={
        <Suspense
          fallback={
            <div className="min-h-[400px] flex items-center justify-center">
              <Delay />
            </div>
          }
        >
          <ViewOnlyNotice />
          <Outlet />
        </Suspense>
      }
    />
  );
}
