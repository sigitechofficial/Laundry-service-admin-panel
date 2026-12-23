import { useLocation } from "react-router-dom";
import { featureKeyForPathname } from "../../utilities/employeeFeatureAccess";
import { useAccess } from "../../utilities/useAccess";

/** Saving here is open to every signed-in account. */
const OPEN_TO_ALL = ["/admin-notification-settings"];

/** Banner on every screen where this staff account can look but not change. */
export default function ViewOnlyNotice() {
  const { pathname } = useLocation();
  const { viewOnly } = useAccess(featureKeyForPathname(pathname));
  if (!viewOnly || OPEN_TO_ALL.includes(pathname)) return null;
  return (
    <div
      role="status"
      style={{
        margin: "0 0 12px",
        padding: "10px 14px",
        borderRadius: 10,
        border: "1px solid #F4D58A",
        background: "#FFF8E6",
        color: "#7A5300",
        fontSize: 13,
        fontWeight: 600,
      }}
    >
      View only: your account can see this screen but cannot add, edit or delete here.
    </div>
  );
}
