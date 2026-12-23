import { useNavigate } from "react-router-dom";
import { Button, PageHeader } from "../../design-system";
import Shops from "./Shops";
import { useAccess } from "../../utilities/useAccess";

export default function ShopsPage() {
  const navigate = useNavigate();
  const { canCreate } = useAccess("shopManagement");
  return (
    <div>
      <PageHeader
        title="All shops"
        description="Find a shop by name or zone, read trading health, then open the record."
        actions={
          canCreate ? (
            <Button onClick={() => navigate("/shop-management/add-shop")}>Add shop</Button>
          ) : null
        }
      />
      <Shops />
    </div>
  );
}
