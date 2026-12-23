import { PageHeader } from "../../design-system";
import AddShop from "./AddShop";
import { useAccess } from "../../utilities/useAccess";

export default function AddShopPage() {
  const { canCreate } = useAccess("shopManagement");
  if (!canCreate) {
    return (
      <div>
        <PageHeader title="Add shop" />
        <p className="jd-lead">View only: your account cannot add shops.</p>
      </div>
    );
  }
  return (
    <div>
      <PageHeader
        title="Add shop"
        description="Onboard a shop in four steps: owner account, location, operations, then review. Account and address are saved as you continue."
      />
      <AddShop />
    </div>
  );
}
