import { useState } from "react";
import { Button } from "../../design-system";
import ConfigureService from "./ConfigureService";
import CatalogChrome, { useCatalogScope } from "./catalogChrome";
import ZoneModeGuard from "./ZoneModeGuard";
import { useAccess } from "../../utilities/useAccess";

export default function ConfigureServicesPage() {
  const { isZoneMode } = useCatalogScope();
  const { canCreate, canDelete } = useAccess("serviceManagement");
  const [triggerConfigure, setTriggerConfigure] = useState(0);

  return (
    <CatalogChrome
      section="configure"
      title="Configure"
      description="Link item categories and preference types to a service. This is the join between the catalogs — it does not create new items."
      breadcrumb={["Catalog", "Configure"]}
      actions={
        isZoneMode || !(canCreate || canDelete) ? null : (
        <Button onClick={() => setTriggerConfigure((prev) => prev + 1)}>
          Configure Service
        </Button>
        )
      }
    >
      {isZoneMode ? (
        <ZoneModeGuard sectionName="Configure" />
      ) : (
        <ConfigureService triggerConfigure={triggerConfigure} />
      )}
    </CatalogChrome>
  );
}
