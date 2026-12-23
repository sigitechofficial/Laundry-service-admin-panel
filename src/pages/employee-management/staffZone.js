export const NO_ZONE = "No zone set";

/** Where an admin employee works: "All zones", their zone's name, or "No zone set". */
export function staffZoneLabel(employee, role) {
  const scope = String(employee?.roleScope || role?.scope || "").toLowerCase();
  const oneZone = scope === "zone" || Number(employee?.roleId ?? role?.id) === 7;
  if (!oneZone) return "All zones";
  return employee?.zoneName || (employee?.zoneId ? `Zone ${employee.zoneId}` : NO_ZONE);
}
