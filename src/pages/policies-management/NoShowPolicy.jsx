import { useRef } from "react";
import { Button, PageHeader } from "../../design-system";
import NoShowPolicyContent from "./NoShowPolicyContent";
import { TbPlus } from "../../shared/icons/index";
import { useAccess } from "../../utilities/useAccess";

export default function NoShowPolicy() {
  const addButtonHandlerRef = useRef(null);
  const { canCreate } = useAccess("policiesManagement");

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 20 }}>
      <PageHeader
        title="No Show Policy"
        description="Fees and rules when a customer is not present for pickup or delivery."
        actions={
          canCreate ? (
            <Button
              onClick={() => {
                addButtonHandlerRef.current?.();
              }}
            >
              <TbPlus size={18} />
              Add No Show Policy
            </Button>
          ) : null
        }
      />
      <NoShowPolicyContent onAddButtonRef={addButtonHandlerRef} showZoneFilter />
    </div>
  );
}
