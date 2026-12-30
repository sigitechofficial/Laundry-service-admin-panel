import { useRef } from "react";
import { Button, PageHeader } from "../../design-system";
import ReschedulePolicyContent from "./ReschedulePolicyContent";
import { TbPlus } from "../../shared/icons/index";
import { useAccess } from "../../utilities/useAccess";

export default function ReschedulePolicy() {
  const addButtonHandlerRef = useRef(null);
  const { canCreate } = useAccess("policiesManagement");

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 20 }}>
      <PageHeader
        title="Reschedule Policy"
        description="Windows and fees for moving pickup or delivery."
        actions={
          canCreate ? (
            <Button
              onClick={() => {
                addButtonHandlerRef.current?.();
              }}
            >
              <TbPlus size={18} />
              Add Reschedule Policy
            </Button>
          ) : null
        }
      />
      <ReschedulePolicyContent onAddButtonRef={addButtonHandlerRef} showZoneFilter />
    </div>
  );
}
