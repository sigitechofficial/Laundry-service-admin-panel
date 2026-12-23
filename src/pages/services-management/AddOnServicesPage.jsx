import { useState } from "react";
import { Button } from "../../design-system";
import AddOnServicesCard from "./AddOnServicesCard";
import AddOnCategoriesModal from "./AddOnCategoriesModal";
import CatalogChrome, { useCatalogScope } from "./catalogChrome";
import ZoneModeGuard from "./ZoneModeGuard";
import { useAccess } from "../../utilities/useAccess";

export default function AddOnServicesPage() {
  const { isZoneMode } = useCatalogScope();
  const { canCreate, canUpdate, canDelete } = useAccess("serviceManagement");
  const [triggerAdd, setTriggerAdd] = useState(0);
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  return (
    <CatalogChrome
      section="addons"
      title="Add-ons"
      description="Optional extras grouped by add-on category. Link a category to an item from Categories so customers see the same extras."
      breadcrumb={["Catalog", "Add-ons"]}
      actions={
        isZoneMode ? null : (
        <>
          {canCreate || canUpdate || canDelete ? (
            <Button variant="secondary" onClick={() => setCategoriesOpen(true)}>
              Manage Categories
            </Button>
          ) : null}
          {canCreate ? (
            <Button onClick={() => setTriggerAdd((prev) => prev + 1)}>
              Add Add-on
            </Button>
          ) : null}
        </>
        )
      }
    >
      {isZoneMode ? (
        <ZoneModeGuard sectionName="Add-ons" />
      ) : (
        <>
          <AddOnServicesCard triggerAdd={triggerAdd} />
          <AddOnCategoriesModal
            open={categoriesOpen}
            onClose={() => setCategoriesOpen(false)}
          />
        </>
      )}
    </CatalogChrome>
  );
}
