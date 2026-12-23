import { accessFromPermissions } from "./accessRules.mjs";
import { getEmployeePermissions, isEmployeePermissionSession } from "./authStorage";

/**
 * const { canCreate, canUpdate, canDelete, viewOnly } = useAccess("faq");
 * Use the feature key the API route is mapped to (backend utils/adminRoutePermissions).
 */
export function useAccess(featureKey) {
  return accessFromPermissions(
    { isStaff: isEmployeePermissionSession(), permissions: getEmployeePermissions() },
    featureKey
  );
}
