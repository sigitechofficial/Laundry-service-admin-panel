import { accessFromPermissions } from "./accessRules.mjs";
import { getEmployeePermissions, isEmployeePermissionSession, isOneZoneStaff } from "./authStorage";

/**
 * const { canCreate, canUpdate, canDelete, viewOnly } = useAccess("faq");
 * Use the feature key the API route is mapped to (backend utils/adminRoutePermissions).
 * { allZones: true }: the records are shared by every zone, so one-zone staff cannot change them.
 */
export function useAccess(featureKey, options) {
  return accessFromPermissions(
    { isStaff: isEmployeePermissionSession(), permissions: getEmployeePermissions(), oneZone: isOneZoneStaff() },
    featureKey,
    options
  );
}
