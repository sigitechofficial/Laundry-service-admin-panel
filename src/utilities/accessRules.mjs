/**
 * Pure rules for what a staff account may do with one feature.
 * Super admin (not a staff session) may do everything; staff need the matching
 * column on their role's permission row. No row = nothing.
 * The API enforces the same columns (POST=create, PUT/PATCH=update, DELETE=delete);
 * these flags only keep the screens honest about it.
 *
 * allZones: records every zone shares (roles, campaigns, the zone list) are only
 * changed by staff who work in all zones, so one-zone staff may just read them.
 */
export function accessFromPermissions({ isStaff, permissions, oneZone = false }, featureKey, { allZones = false } = {}) {
  if (!isStaff) {
    return { canRead: true, canCreate: true, canUpdate: true, canDelete: true, viewOnly: false };
  }
  const list = Array.isArray(permissions) ? permissions : [];
  const row = list.find((p) => String(p?.feature?.key || p?.key || "") === String(featureKey));
  const canRead = Boolean(row?.read);
  const mayChange = !(allZones && oneZone);
  const canCreate = mayChange && Boolean(row?.create);
  const canUpdate = mayChange && Boolean(row?.update);
  const canDelete = mayChange && Boolean(row?.delete);
  return {
    canRead,
    canCreate,
    canUpdate,
    canDelete,
    viewOnly: canRead && !canCreate && !canUpdate && !canDelete,
  };
}
