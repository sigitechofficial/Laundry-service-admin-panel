import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Badge, Button, Field, Input, Modal, PageHeader, Select } from "../../../design-system";
import {
  useGetOrderForEditQuery,
  useGetAllServicesQuery,
  useGetServiceDetailWithBookingSelectionQuery,
  useEditOrderMutation,
  useGetAllAddOnServicesQuery,
  useGetShopsDataQuery,
  useGetAllOrderStatusesQuery,
  useGetAllDriverMiniDetailsQuery,
  useLazyInvoiceCreationQuery,
  useCheckOrderCodeMutation,
  useGetOrderPromotionsQuery,
} from "../../../store/services/api";
import OrderPromotionsCard from "../order-details/OrderPromotionsCard";
import useToaster from "../../../components/ui/Toaster";
import { useAccess } from "../../../utilities/useAccess";
import { Delay } from "../../../components/shared/Loaders";
import dayjs from "dayjs";
import { TbTrash } from "../../../shared/icons/index";
import { Navigate, useParams, useNavigate, useSearchParams } from "react-router-dom";
import AddItemModal from "./AddItemModal";
import { TbPlus } from "../../../shared/icons/index";
import {
  canEditOrderFromBooking,
  isEditGatePending,
} from "../../../shared/orderEditStatusGate";
import { formatMoney, joinMediaUrl, resolveDisplayCurrency } from "../../../utilities/formatters";
import { mergeInvoiceDetailsFromResponse, splitAdminTips, buildAdminInvoicePreview } from "../../../utilities/invoiceTotals";
import InvoiceDetailModal from "../invoice/InvoiceDetailModal";
import {
  buildInvoiceView,
  formatInvoiceMoney,
  invoicePrintHtml,
  invoiceStatusTone,
  printHtmlDocument,
} from "../invoice/invoiceView";
import CashCollectedConfirm from "../CashCollectedConfirm";
import { cashConfirmForStatus } from "../cashCollectedRule";
import RefundFaultChoice from "../RefundFaultChoice";
import { faultForStatus } from "../refundFaultRule";
import styles from "./editInvoice.module.css";
import {
  applyLineEdit,
  bumpLine,
  bumpPlain,
  fitDraftToLine,
  itemLinesPayload,
  itemTotal,
  lineTotal,
  linesFromSelected,
  minusAddOn,
  plainLineStart,
  plainQty,
  tapAddOn,
  togglePiece,
} from "./editOrderLines";

/** Booking FK `laundryShopId` is authoritative; never use `laundryShop.userId` (agent id) as shop id. */
function getOrderLaundryShopId(order) {
  if (!order) return "";
  const ls = order.laundryShop;
  const raw =
    order.laundryShopId ?? order.laundaryShopId ?? ls?.id;
  return raw !== undefined && raw !== null && raw !== "" ? String(raw) : "";
}

const COLLECTION_METHOD_OPTIONS = [
  "Collect from me in person",
  "Collect from Outside",
  "Collect from reception/Porter",
  "Collect from the reception",
];

const DELIVERY_METHOD_OPTIONS = [
  "Deliver to me in person",
  "Leave at the door",
  "Deliver to the Reception/Porter",
];

function Toggle({ checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      onClick={() => onChange?.({ target: { checked: !checked } })}
      style={{ width: 44,
        height: 24,
        borderRadius: 999,
        border: "none",
        background: checked ? "var(--accent)" : "var(--n-300)",
        position: "relative",
        cursor: "pointer",
        padding: 0,
        flexShrink: 0, }}
    >
      <span
        style={{ position: "absolute",
          top: 2,
          left: checked ? 22 : 2,
          width: 20,
          height: 20,
          borderRadius: "50%",
          background: "var(--surface)",
          boxShadow: "0 1px 2px rgba(14, 19, 28, 0.2)",
          transition: "left 0.15s ease", }}
      />
    </button>
  );
}

function coerceSelectValue(value, options, fallback) {
  if (value && options.includes(value)) return value;
  if (value) {
    const lower = String(value).trim().toLowerCase();
    const hit = options.find((o) => o.toLowerCase() === lower);
    if (hit) return hit;
  }
  return fallback;
}

function editOrderItemCategoryKey(item) {
  if (item.categoryId != null && item.categoryId !== "") return `c-${item.categoryId}`;
  const raw = String(item.itemName || "item")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 48);
  return `n-${raw}`;
}

function editOrderCategoryTabLabel(item, serviceId, allServicesList) {
  const sid = Number(serviceId);
  const svc = Array.isArray(allServicesList)
    ? allServicesList.find((s) => Number(s.id) === sid)
    : null;
  const cat = svc?.categories?.find((c) => Number(c.id) === Number(item.categoryId));
  return (cat?.name || item.itemName || "Items").trim();
}

function resolveEditOrderItemServiceId(item, serviceItemsMap) {
  if (item.sourceServiceId != null && item.sourceServiceId !== "") {
    return String(item.sourceServiceId);
  }
  for (const [sid, data] of Object.entries(serviceItemsMap)) {
    if (data.items.some((i) => i.id === item.id)) return String(sid);
  }
  return "";
}

function editOrderItemLineTotal(item) {
  return itemTotal(item);
}

function isPersistedSelectedServiceId(id) {
  if (id == null || id === "") return false;
  const raw = String(id);
  if (raw.startsWith("new-") || raw.startsWith("catalog-") || raw.startsWith("selected-")) {
    return false;
  }
  return Number.isFinite(Number(raw));
}

/**
 * The edit page's items as the editOrder `services` payload: one entry per item, add-on
 * lines as serviceLines (same as the shop app). Also sent when checking a discount code,
 * so the check sees the items about to be saved.
 */
function buildServicesPayload(serviceItems) {
  const services = [];
  Object.entries(serviceItems).forEach(([serviceId, serviceData]) => {
    (serviceData.items || []).forEach((item) => {
      const qty = Number(item.quantity) || 0;
      if (qty <= 0) return;
      const line = {
        serviceId: parseInt(serviceId, 10),
        categoryId: item.categoryId,
        subCategoryId: item.subCategoryId,
        categoryCharge: Number(item.unitPrice) || 0,
        ...itemLinesPayload(item),
      };
      if (isPersistedSelectedServiceId(item.id)) {
        line.id = Number(item.id);
      }
      services.push(line);
    });
  });
  return services;
}

const normalizeCode = (code) => String(code || "").trim().toUpperCase();

function mapFrequencyToUi(value) {
  if (value === "Weekly") return "Every week";
  return value || "Just Once";
}

function buildEditBillingData(orderData, formData, servicesSubtotal) {
  const storedLaundry = Number(orderData?.billingDetail?.categoryCharge ?? 0);
  const laundry = Number(
    servicesSubtotal != null ? servicesSubtotal : storedLaundry
  );
  const newServiceCharge = parseFloat(formData.serviceCharge) || 0;
  const newMinimum = parseFloat(formData.minimumOrderFee) || 0;
  const newTip = parseFloat(formData.driverTip) || 0;
  const discount = Number(orderData?.billingDetail?.discount ?? 0);
  const savedBookingTip = splitAdminTips(orderData).bookingTip;
  const storedPrepaid = orderData?.billingDetail?.prepaidTipAmount;
  const prepaidTip =
    storedPrepaid != null && storedPrepaid !== ""
      ? Number(storedPrepaid)
      : savedBookingTip;

  // Before line items hydrate, keep the stored invoice total so the footer does not flash £0.
  if (servicesSubtotal == null) {
    const oldServiceCharge = Number(orderData?.billingDetail?.serviceCharge ?? 0);
    const oldMinimum = Number(orderData?.billingDetail?.upfrontAmount ?? 0);
    const oldTotal = Number(
      orderData?.billingDetail?.total ?? orderData?.orderAmount ?? 0
    );
    return {
      upfrontAmount: newMinimum,
      serviceCharge: newServiceCharge,
      discount,
      categoryCharge: laundry,
      totalOrderAmount: Number(
        orderData?.paymentSummary?.orderSummary?.totalOrderAmount ?? oldTotal
      ),
      total: parseFloat(
        (
          oldTotal +
          (newServiceCharge - oldServiceCharge) +
          (newMinimum - oldMinimum) +
          (newTip - savedBookingTip)
        ).toFixed(2)
      ),
    };
  }

  return buildAdminInvoicePreview({
    paymentType: orderData?.paymentType,
    laundrySubtotal: laundry,
    serviceCharge: newServiceCharge,
    minimumOrderFee: newMinimum,
    driverTip: newTip,
    prepaidDriverTip: prepaidTip,
    discount,
  });
}

function EditOrder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: orderResponse, isLoading } = useGetOrderForEditQuery(id, {
    skip: !id,
  });
  const { data: serviceDetailResponse } = useGetServiceDetailWithBookingSelectionQuery(id, {
    skip: !id,
  });
  const { data: servicesResponse } = useGetAllServicesQuery();
  const { data: statusesResponse } = useGetAllOrderStatusesQuery();
  const { data: shopsResponse, isLoading: shopsLoading } = useGetShopsDataQuery();
  const { data: driversResponse, isLoading: driversLoading } = useGetAllDriverMiniDetailsQuery();
  const [fetchInvoice, { isFetching: isFetchingInvoice }] = useLazyInvoiceCreationQuery();
  const [editOrder, { isLoading: isSaving }] = useEditOrderMutation();
  const [checkOrderCode, { isLoading: isCheckingCode }] = useCheckOrderCodeMutation();
  const { data: orderPromotionsRes, isLoading: promosLoading } = useGetOrderPromotionsQuery(id, { skip: !id });
  // Discount code typed in Edit order: checked on the unsaved items, added on Save.
  const [couponInput, setCouponInput] = useState("");
  const [codeCheck, setCodeCheck] = useState(null); // { code, itemsKey, ok, message, amount }
  const { success, error: showError } = useToaster();
  const [cashCollected, setCashCollected] = useState(false);
  const [faultBy, setFaultBy] = useState("");
  // Check code is a POST (create); saving the order is a PATCH (update).
  const { canCreate } = useAccess("orderManagement");

  const orderData = orderResponse?.data;
  const shopName =
    orderData?.laundryShop?.bussinessInformations?.[0]?.shopName ||
    orderData?.laundryShop?.shopName ||
    orderData?.laundryShop?.name ||
    "";
  const shopSelectOptions = useMemo(() => {
    const raw = shopsResponse?.data?.AllShopsData;
    const list = Array.isArray(raw)
      ? raw.map((s) => ({
          value: String(s.id),
          label: s?.shopName ?? s?.name ?? `Shop ${s.id}`,
        }))
      : [];
    const sid = getOrderLaundryShopId(orderData);
    const expectedName = (shopName || "").trim().toLowerCase();
    if (sid) {
      const idx = list.findIndex((o) => o.value === sid);
      if (idx !== -1) {
        const actualName = (list[idx].label || "").trim().toLowerCase();
        if (expectedName && actualName && actualName !== expectedName) {
          list[idx] = { value: list[idx].value, label: shopName };
        }
      } else {
        list.unshift({ value: sid, label: shopName || `Shop ${sid}` });
      }
    }
    return list;
  }, [shopsResponse, orderData, shopName]);

  const serviceDetailData = serviceDetailResponse?.data;
  const serviceDetailsList = useMemo(
    () => serviceDetailData?.serviceDetails || [],
    [serviceDetailData?.serviceDetails]
  );
  const bookingSelectedServices = useMemo(
    () => serviceDetailData?.bookingSelectedServices || [],
    [serviceDetailData?.bookingSelectedServices]
  );
  const allServices = useMemo(
    () =>
      serviceDetailsList.length
        ? serviceDetailsList.map((row) => row?.service).filter(Boolean)
        : servicesResponse?.data?.services || [],
    [serviceDetailsList, servicesResponse?.data?.services]
  );
  const orderStatusOptions = useMemo(
    () => (Array.isArray(statusesResponse?.data) ? statusesResponse.data : []),
    [statusesResponse?.data]
  );
  const driverSelectOptions = useMemo(() => {
    const raw = Array.isArray(driversResponse?.data) ? driversResponse.data : [];
    const list = raw.map((d) => {
      const fullName = `${d?.firstName || ""} ${d?.lastName || ""}`.trim();
      return {
        value: String(d.id),
        label: fullName || d?.email || `Driver ${d?.id}`,
      };
    });

    const ensureCurrentDriver = (driverObj) => {
      if (!driverObj?.id) return;
      const id = String(driverObj.id);
      if (list.some((o) => o.value === id)) return;
      const fallbackName = `${driverObj?.firstName || ""} ${driverObj?.lastName || ""}`.trim();
      list.unshift({
        value: id,
        label: fallbackName || driverObj?.email || `Driver ${id}`,
      });
    };

    ensureCurrentDriver(orderData?.driver);
    ensureCurrentDriver(orderData?.deliveryDriver);

    return list;
  }, [driversResponse, orderData]);

  const [formData, setFormData] = useState({
    orderNumber: "",
    orderDate: null,
    orderTime: null,
    pickupDate: null,
    pickupTime: null,
    deliveryDate: null,
    deliveryTime: null,
    laundryShopId: "",
    driverInstruction: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    postCode: "",
    country: "",
    deliveryFee: "0.00",
    driverTip: "0.00",
    minimumOrderFee: "0.00",
    serviceCharge: "0.00",
  });

  const [addItemModal, setAddItemModal] = useState({
    open: false,
  });
  const [addOnModal, setAddOnModal] = useState({
    open: false,
    serviceId: null,
    itemId: null,
    itemName: "",
    lineKey: null,
    lineItems: 1,
    draft: [],
  });
  const { data: addOnServicesResponse, isLoading: isLoadingAddOnServices } =
    useGetAllAddOnServicesQuery(undefined, {
      skip: !addOnModal.open,
    });

  const [settings, setSettings] = useState({
    notifyCustomer: true,
    notifyDriver: true,
    priorityOrder: false,
  });
  const [dropdowns, setDropdowns] = useState({
    status: "",
    frequency: "Just Once",
    collectionMethod: COLLECTION_METHOD_OPTIONS[0],
    deliveryMethod: DELIVERY_METHOD_OPTIONS[0],
    collectionDriverId: "",
    deliveryDriverId: "",
  });

  // State to manage items for each service (including newly added ones)
  const [serviceItems, setServiceItems] = useState({});
  /** Order Items panel: which service / category tab is active (mobile-style UI). */
  const [selectedItemsServiceId, setSelectedItemsServiceId] = useState("");
  const [selectedItemsCategoryKey, setSelectedItemsCategoryKey] = useState("all");
  const [serviceDrawer, setServiceDrawer] = useState({
    open: false,
    serviceId: "",
  });
  const [confirmedServiceIds, setConfirmedServiceIds] = useState(new Set());
  const [invoiceModal, setInvoiceModal] = useState({
    open: false,
    format: "receipt",
    previewOpen: false,
  });
  const [invoiceDetails, setInvoiceDetails] = useState(null);
  const isInitialized = useRef(false);
  const lastAddedItemRef = useRef({ subCategoryId: null, timestamp: 0 });
  const editStatusRedirected = useRef(false);
  const codeCardRef = useRef(null);

  useEffect(() => {
    if (isLoading || !orderData || editStatusRedirected.current) return;
    if (isEditGatePending(orderData, orderStatusOptions)) return;
    if (!canEditOrderFromBooking(orderData, orderStatusOptions)) {
      editStatusRedirected.current = true;
      showError(
        "This order can only be edited after the agent has added services (or the invoice is generated)."
      );
      navigate(`/orders/details/${id}`, { replace: true });
    }
  }, [isLoading, orderData, id, navigate, showError, orderStatusOptions]);

  // Fill the form once per order: a later refetch (e.g. after a discount code is removed
  // here) must not wipe what the admin has typed but not saved yet.
  const hydratedOrderId = useRef(null);
  useEffect(() => {
    if (orderData && hydratedOrderId.current !== orderData.id) {
      hydratedOrderId.current = orderData.id;
      // Parse order time from createdAt
      const orderDateTime = orderData.createdAt ? dayjs(orderData.createdAt) : null;

      // Parse pickup time
      let pickupTime = null;
      if (orderData.collectionTimeFrom) {
        const [hours, minutes] = orderData.collectionTimeFrom.split(':');
        pickupTime = dayjs().hour(parseInt(hours)).minute(parseInt(minutes)).second(0);
      }

      // Parse delivery time
      let deliveryTime = null;
      if (orderData.deliveryTimeFrom) {
        const [hours, minutes] = orderData.deliveryTimeFrom.split(':');
        deliveryTime = dayjs().hour(parseInt(hours)).minute(parseInt(minutes)).second(0);
      }

      setFormData({
        orderNumber: orderData.orderTrackId || String(orderData.id) || "",
        orderDate: orderDateTime ? dayjs(orderData.createdAt) : null,
        orderTime: orderDateTime,
        pickupDate: orderData.collectionDate ? dayjs(orderData.collectionDate) : null,
        pickupTime: pickupTime,
        deliveryDate: orderData.deliveryDate ? dayjs(orderData.deliveryDate) : null,
        deliveryTime: deliveryTime,
        laundryShopId: getOrderLaundryShopId(orderData),
        driverInstruction: orderData?.driverInstruction || "",
        addressLine1: orderData?.dropOffAddress?.streetAddress || "",
        addressLine2: orderData?.dropOffAddress?.district || "",
        city: orderData?.dropOffAddress?.city || "",
        postCode: orderData?.dropOffAddress?.postalCode || "",
        country: orderData?.dropOffAddress?.country || "",
        deliveryFee: "0.00",
        driverTip: orderData?.tips?.[0]?.amount != null
          ? Number(orderData.tips[0].amount).toFixed(2)
          : "0.00",
        minimumOrderFee: orderData?.billingDetail?.upfrontAmount != null
          ? Number(orderData.billingDetail.upfrontAmount).toFixed(2)
          : "0.00",
        serviceCharge: orderData?.billingDetail?.serviceCharge != null
          ? Number(orderData.billingDetail.serviceCharge).toFixed(2)
          : "0.00",
      });

      setDropdowns({
        status:
          orderData?.bookingStatusId !== undefined &&
          orderData?.bookingStatusId !== null
            ? String(orderData.bookingStatusId)
            : "",
        frequency: mapFrequencyToUi(orderData?.frequency),
        collectionMethod: coerceSelectValue(
          orderData?.driverInstructionOptions,
          COLLECTION_METHOD_OPTIONS,
          COLLECTION_METHOD_OPTIONS[0]
        ),
        deliveryMethod: coerceSelectValue(
          orderData?.driverInstructionOptions1,
          DELIVERY_METHOD_OPTIONS,
          DELIVERY_METHOD_OPTIONS[0]
        ),
        collectionDriverId:
          orderData?.driverId !== undefined && orderData?.driverId !== null
            ? String(orderData.driverId)
            : "",
        deliveryDriverId:
          orderData?.deliveryDriverId !== undefined &&
          orderData?.deliveryDriverId !== null
            ? String(orderData.deliveryDriverId)
            : "",
      });
    }
  }, [orderData]);

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // Delivered / Completed on a cash order with money still due needs the cash confirmed.
  const cashConfirm = cashConfirmForStatus(orderData, dropdowns.status);
  const cashConfirmMissing = cashConfirm.required && !cashCollected;
  // Cancelling a paid card order: whose fault decides who pays Stripe's fee.
  const cancelFault = faultForStatus(orderData, dropdowns.status);

  const handleSave = async () => {
    if (cashConfirmMissing) {
      showError("Tick \"Cash collected from the customer\" before marking this cash order delivered.");
      return;
    }
    if (cancelFault.required && !faultBy) {
      showError("Choose whose fault the cancellation is first.");
      return;
    }
    const pendingCode = normalizeCode(couponInput);
    if (pendingCode && codeCheck?.code === pendingCode && codeCheck.ok === false) {
      showError(`${codeCheck.message} Clear the code to save without it.`);
      return;
    }
    try {
      // Format dates and times
      const collectionDate = formData.pickupDate
        ? formData.pickupDate.format("YYYY-MM-DD")
        : orderData?.collectionDate
          ? dayjs(orderData.collectionDate).format("YYYY-MM-DD")
          : null;

      const collectionTimeFrom = formData.pickupTime
        ? formData.pickupTime.format("HH:mm:ss")
        : orderData?.collectionTimeFrom || null;

      const collectionTimeTo = orderData?.collectionTimeTo || null;

      const deliveryDate = formData.deliveryDate
        ? formData.deliveryDate.format("YYYY-MM-DD")
        : orderData?.deliveryDate
          ? dayjs(orderData.deliveryDate).format("YYYY-MM-DD")
          : null;

      const deliveryTimeFrom = formData.deliveryTime
        ? formData.deliveryTime.format("HH:mm:ss")
        : orderData?.deliveryTimeFrom || null;

      const deliveryTimeTo = orderData?.deliveryTimeTo || null;

      // Build preferencesArray from serviceItems with preferenceTypeId and preferenceValueId
      // NOTE: We don't need to validate against service preferences here because
      // AddItemModal already ensures only configured preferences can be selected
      const preferencesArray = [];

      Object.entries(serviceItems).forEach(([serviceId, serviceData]) => {
        const parsedServiceId = parseInt(serviceId);

        // Get preferences from items
        serviceData.items.forEach((item) => {
          // Check if item has preferences with preferenceIds array
          if (item.preferences && item.preferences.preferenceIds && Array.isArray(item.preferences.preferenceIds) && item.preferences.preferenceIds.length > 0) {
            // Add each preference with its IDs
            // All preferences here are already validated in AddItemModal to be configured for the service
            item.preferences.preferenceIds.forEach((prefId) => {
              // Only validate if preferenceTypeId and preferenceValueId exist
              if (prefId.preferenceTypeId && prefId.preferenceValueId) {
                const preferenceEntry = {
                  preferenceTypeId: prefId.preferenceTypeId,
                  preferenceValueId: prefId.preferenceValueId,
                  serviceId: parsedServiceId,
                };

                // Include categoryId and subCategoryId if available
                if (item.categoryId) {
                  preferenceEntry.categoryId = item.categoryId;
                }
                if (item.subCategoryId) {
                  preferenceEntry.subCategoryId = item.subCategoryId;
                }

                preferencesArray.push(preferenceEntry);
              }
            });
          }
        });
      });

      // Full invoice lines (qty + add-ons) — matches agent syncInvoiceDraftServiceLines shape
      const services = buildServicesPayload(serviceItems);

      // Calculate total items
      const totalItems = Object.values(serviceItems).reduce(
        (sum, serviceData) =>
          sum +
          serviceData.items.reduce((itemSum, item) => itemSum + (item.quantity || 0), 0),
        0
      );

      const liveSubtotal = Object.values(serviceItems).reduce(
        (sum, serviceData) =>
          sum +
          (serviceData.items || []).reduce(
            (itemSum, item) => itemSum + editOrderItemLineTotal(item),
            0
          ),
        0
      );

      // Build request body
      const body = {
        collectionDate: collectionDate,
        collectionTimeFrom: collectionTimeFrom,
        collectionTimeTo: collectionTimeTo,
        deliveryDate: deliveryDate,
        deliveryTimeFrom: deliveryTimeFrom,
        deliveryTimeTo: deliveryTimeTo,
        driverInstruction: formData.driverInstruction || "",
        driverInstructionOptions:
          dropdowns.collectionMethod || COLLECTION_METHOD_OPTIONS[0],
        driverInstructionOptions1:
          dropdowns.deliveryMethod || DELIVERY_METHOD_OPTIONS[0],
        frequency: dropdowns.frequency || "Just Once",
        addressId: "",
        pickUpAddress: orderData?.pickupAddress
          ? {
            title: orderData.pickupAddress.title || "Home",
            hotelName: null,
            apartmentNumber: null,
            floor: null,
            streetAddress: orderData.pickupAddress.streetAddress || "",
            district: orderData.pickupAddress.district || "",
            city: orderData.pickupAddress.city || orderData.pickupAddress.district || "",
            province: orderData.pickupAddress.province || "",
            country: orderData.pickupAddress.country || "",
            postalCode: orderData.pickupAddress.postalCode || "",
            lat: orderData.pickupAddress.lat || null,
            lng: orderData.pickupAddress.lng || null,
            radius: orderData.pickupAddress.radius || null,
            addressType: "pickUp",
            save: true,
          }
          : null,
        dropOffAddress: orderData?.dropOffAddress
          ? {
            title: orderData.dropOffAddress.title || "Home",
            hotelName: null,
            apartmentNumber: null,
            floor: null,
            streetAddress: formData.addressLine1 || orderData.dropOffAddress.streetAddress || "",
            district: formData.addressLine2 || orderData.dropOffAddress.district || "",
            city: formData.city || orderData.dropOffAddress.city || orderData.dropOffAddress.district || "",
            province: orderData.dropOffAddress.province || "",
            country: formData.country || orderData.dropOffAddress.country || "",
            postalCode: formData.postCode || orderData.dropOffAddress.postalCode || "",
            lat: orderData.dropOffAddress.lat || null,
            lng: orderData.dropOffAddress.lng || null,
            radius: orderData.dropOffAddress.radius || null,
            addressType: "dropOff",
          }
          : null,
        addNewAddress: false,
        addNewDropOffAddress: false,
        dropOffSamePickUp: orderData?.pickupAddresId === orderData?.dropOffAddressId,
        dropOffAddressId: orderData?.dropOffAddressId || null,
        pickUpAddressId: orderData?.pickupAddresId || null,
        totalItems: totalItems,
        tipAmount: formData.driverTip || "0.00",
        billingData: buildEditBillingData(orderData, formData, liveSubtotal),
        ...(preferencesArray.length > 0 ? { preferencesArray } : {}),
        ...(services.length > 0 ? { services } : {}),
        // Only a status the admin changed here is sent. Re-sending the status the page
        // loaded with would undo a move made meanwhile, e.g. the shop confirming the
        // invoice (order 2299 went back from Processing to "Delivered to shop").
        ...(dropdowns.status &&
        dropdowns.status !== String(orderData?.bookingStatusId ?? "")
          ? { bookingStatusId: Number(dropdowns.status) }
          : {}),
        ...(cashConfirm.required && cashCollected ? { cashCollected: true } : {}),
        ...(cancelFault.required ? { faultBy } : {}),
        ...(pendingCode ? { couponCode: pendingCode } : {}),
        ...(dropdowns.collectionDriverId
          ? { driverId: Number(dropdowns.collectionDriverId) }
          : { driverId: null }),
        ...(dropdowns.deliveryDriverId
          ? { deliveryDriverId: Number(dropdowns.deliveryDriverId) }
          : { deliveryDriverId: null }),
        ...(formData.laundryShopId
          ? { laundryShopId: Number(formData.laundryShopId) }
          : {}),
      };

      const response = await editOrder({ orderId: id, body }).unwrap();

      if (response?.status === "1") {
        const added = response?.data?.couponAdded;
        // Automatic promotions the added items brought onto the order.
        const autoAdded = (response?.data?.promotionsAdded || []).map((p) => p.name).join(", ");
        const notes = [
          added ? `Code ${added.code} added (${added.label}).` : "",
          autoAdded ? `Automatic promotion applied: ${autoAdded}.` : "",
        ].filter(Boolean);
        success(
          notes.length
            ? `Order updated. ${notes.join(" ")}`
            : response?.message || "Order updated successfully!"
        );
        navigate(-1);
      } else {
        showError(response?.message || "Failed to update order");
      }
    } catch (err) {
      showError(err?.data?.message || err?.message || "Failed to update order");
    }
  };

  // The check belongs to the items it was made with; changed items need a new check.
  const itemsKey = JSON.stringify(buildServicesPayload(serviceItems));
  const typedCode = normalizeCode(couponInput);
  const checkIsCurrent = codeCheck && codeCheck.code === typedCode;
  const checkIsStale = checkIsCurrent && codeCheck.itemsKey !== itemsKey;

  // Whether this order can take a code now, and why not (paid, closed, one already on it).
  const orderPromos = orderPromotionsRes?.data;
  const codeBlocked = orderPromos?.codeBlocked || "";
  const heldCode = (orderPromos?.ledger || []).find(
    (row) => row.couponCode && row.status === "RESERVED"
  )?.couponCode;
  const canTypeCode = !promosLoading && !codeBlocked && !heldCode;

  const goToCode = useCallback(() => {
    codeCardRef.current?.scrollIntoView({ block: "center" });
    codeCardRef.current?.querySelector("input")?.focus({ preventScroll: true });
  }, []);

  // Opened from "Add discount code" on the order page: go straight to the code box, once.
  const [searchParams] = useSearchParams();
  const openAtCode = searchParams.get("addCode") === "1";
  const openedAtCode = useRef(false);
  useEffect(() => {
    if (!openAtCode || openedAtCode.current || isLoading || !orderData || !orderPromos) return undefined;
    openedAtCode.current = true;
    const timer = setTimeout(goToCode, 300); // after the item list has taken its height
    return () => clearTimeout(timer);
  }, [openAtCode, isLoading, orderData, orderPromos, goToCode]);

  const handleCheckCode = async () => {
    if (!typedCode || !canCreate) return;
    const sentKey = itemsKey;
    try {
      const res = await checkOrderCode({
        bookingId: id,
        code: typedCode,
        services: buildServicesPayload(serviceItems),
      }).unwrap();
      setCodeCheck({ code: typedCode, itemsKey: sentKey, ...(res?.data || {}) });
    } catch (err) {
      setCodeCheck({
        code: typedCode,
        itemsKey: sentKey,
        ok: false,
        message: err?.data?.message || "Could not check the code. Try again.",
      });
    }
  };

  const handleCancel = () => {
    navigate(-1); // Go back to previous page
  };

  const handleOpenAddItemModal = () => {
    setAddItemModal({
      open: true,
    });
  };

  const handleCloseAddItemModal = () => {
    setAddItemModal({
      open: false,
    });
  };

  const handleAddItems = (item) => {
    // item should contain: serviceId, categoryId, subCategoryId, name, price, preferences
    const { serviceId, categoryId, categoryName, subCategoryId, name, price, preferences } = item;

    const now = Date.now();

    // Check if this is a duplicate addition (same subCategoryId within 1 second)
    if (
      lastAddedItemRef.current.subCategoryId === subCategoryId &&
      now - lastAddedItemRef.current.timestamp < 1000
    ) {
      return; // Prevent duplicate addition
    }

    // Update the ref to track this addition
    lastAddedItemRef.current = {
      subCategoryId: subCategoryId,
      timestamp: now,
    };

    setServiceItems((prev) => {
      const newState = { ...prev };

      // Find the service name if serviceId exists
      let serviceName = "";
      if (orderData?.customerSelectedServices) {
        const service = orderData.customerSelectedServices.find(
          (s) => s.serviceId === serviceId
        );
        serviceName = service?.service?.name || "";
      }
      // If not found in orderData, get from allServices
      if (!serviceName) {
        const service = allServices.find((s) => s.id === serviceId);
        serviceName = service?.name || "Other";
      }

      // If service doesn't exist in state, create it
      if (!newState[serviceId]) {
        newState[serviceId] = {
          serviceName,
          items: [],
        };
      }

      // Double-check: Don't add if item with same subCategoryId already exists in this service
      const existingItem = newState[serviceId].items.find((existing) => {
        const existingId = String(existing?.id ?? "");
        return (
          String(existing?.subCategoryId) === String(subCategoryId) &&
          existingId.startsWith("new-")
        );
      });

      if (existingItem) {
        return newState; // Item already exists, don't add duplicate
      }

      // Add the new item
      const newItem = {
        id: `new-${now}-${Math.random()}`, // Unique ID for new items
        sourceServiceId: serviceId,
        itemName: categoryName || name,
        quantity: 1,
        unitPrice: parseFloat(price || 0),
        categoryId: categoryId,
        subCategoryId: subCategoryId,
        preferences: preferences || { preferenceIds: [] },
      };

      newState[serviceId].items.push(newItem);

      return newState;
    });
  };

  // Initialize service items from orderData (only once when orderData is first loaded)
  useEffect(() => {
    if (isInitialized.current) return;
    if (!serviceDetailsList.length && !bookingSelectedServices.length) return;
    const items = {};

    serviceDetailsList.forEach((serviceRow) => {
      const serviceId = serviceRow?.serviceId;
      if (serviceId == null) return;
      items[serviceId] = {
        serviceName: serviceRow?.service?.name || "Other",
        items: [],
      };

      (serviceRow?.categories || []).forEach((catRow) => {
        (catRow?.subCategories || []).forEach((sub) => {
          items[serviceId].items.push({
            id: `catalog-${serviceId}-${catRow?.categoryId}-${sub?.id}`,
            sourceServiceId: serviceId,
            itemName: sub?.name || catRow?.category?.name || "Item",
            quantity: 0,
            unitPrice: parseFloat(sub?.price || 0),
            categoryId: catRow?.categoryId,
            subCategoryId: sub?.id,
            preferences: { preferenceIds: [] },
          });
        });
      });
    });

    bookingSelectedServices.forEach((selected) => {
      const serviceId = selected?.serviceId;
      if (serviceId == null) return;
      if (!items[serviceId]) {
        items[serviceId] = {
          serviceName: selected?.service?.name || "Other",
          items: [],
        };
      }

      const selectedPrefIds = (selected?.selectedServicePreferences || [])
        .map((pref) => ({
          preferenceTypeId: pref?.preferenceTypeId,
          preferenceValueId: pref?.preferenceValueId,
        }))
        .filter((pref) => pref.preferenceTypeId && pref.preferenceValueId);

      const existingIndex = items[serviceId].items.findIndex(
        (it) => String(it.subCategoryId) === String(selected?.subCategoryId)
      );

      const mappedItem = {
        id: selected?.id ?? `selected-${serviceId}-${selected?.subCategoryId}`,
        sourceServiceId: serviceId,
        itemName:
          selected?.subCategory?.name ||
          selected?.category?.name ||
          selected?.service?.name ||
          "Item",
        ...linesFromSelected(selected),
        unitPrice: parseFloat(selected?.categoryPrice || selected?.subCategory?.price || 0),
        categoryId: selected?.categoryId,
        subCategoryId: selected?.subCategoryId,
        preferences: { preferenceIds: selectedPrefIds },
      };

      if (existingIndex >= 0) {
        items[serviceId].items[existingIndex] = {
          ...items[serviceId].items[existingIndex],
          ...mappedItem,
        };
      } else {
        items[serviceId].items.push(mappedItem);
      }
    });

    setServiceItems(items);
    const initiallySelectedIds = serviceDetailsList
      .filter((row) => row?.isSelectedInBooking)
      .map((row) => String(row?.serviceId));
    bookingSelectedServices.forEach((s) => {
      if (s?.serviceId != null) initiallySelectedIds.push(String(s.serviceId));
    });
    setConfirmedServiceIds(new Set(initiallySelectedIds));
    isInitialized.current = true;
  }, [serviceDetailsList, bookingSelectedServices]);

  const selectedServiceIdsSet = useMemo(() => {
    return new Set(Array.from(confirmedServiceIds));
  }, [confirmedServiceIds]);

  const selectedItemsCountByService = useMemo(() => {
    const counts = {};
    Object.entries(serviceItems).forEach(([sid, data]) => {
      counts[sid] = (data?.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    });
    return counts;
  }, [serviceItems]);
  const selectedItemsTotalCount = useMemo(
    () => Object.values(selectedItemsCountByService).reduce((sum, count) => sum + (Number(count) || 0), 0),
    [selectedItemsCountByService]
  );

  const drawerServiceData = serviceDrawer.serviceId ? serviceItems[serviceDrawer.serviceId] : null;
  const drawerSelectedItems = useMemo(() => {
    if (!drawerServiceData?.items) return [];
    return drawerServiceData.items.filter((item) => (Number(item.quantity) || 0) > 0);
  }, [drawerServiceData]);
  const drawerSelectedCount = selectedItemsCountByService[String(serviceDrawer.serviceId)] || 0;

  const openServiceDrawer = (serviceId) => {
    const sid = String(serviceId || "");
    if (!sid) return;
    setServiceDrawer({ open: true, serviceId: sid });
  };

  const closeServiceDrawer = () => {
    setServiceDrawer((prev) => ({ ...prev, open: false }));
  };

  const handleSelectService = () => {
    const sid = String(serviceDrawer.serviceId || "");
    if (!sid) return;
    const qtyCount = selectedItemsCountByService[sid] || 0;
    if (qtyCount <= 0) {
      showError("Please select item quantity first.");
      return;
    }
    setConfirmedServiceIds((prev) => {
      const next = new Set(prev);
      next.add(sid);
      return next;
    });
    closeServiceDrawer();
  };

  const handleRemoveDrawerItem = (serviceSid, itemId) => {
    const sid = String(serviceSid || "");
    if (!sid) return;
    setServiceItems((prev) => {
      if (!prev[sid]) return prev;
      const next = { ...prev, [sid]: { ...prev[sid], items: [...prev[sid].items] } };
      const ii = next[sid].items.findIndex((i) => i.id === itemId);
      if (ii === -1) return prev;
      next[sid].items[ii] = { ...next[sid].items[ii], quantity: 0, lines: [] };
      return next;
    });
  };

  const handleRemoveServiceSelection = () => {
    const sid = String(serviceDrawer.serviceId || "");
    if (!sid) return;
    setConfirmedServiceIds((prev) => {
      const next = new Set(prev);
      next.delete(sid);
      return next;
    });
    closeServiceDrawer();
  };

  const invoiceView = useMemo(
    () => buildInvoiceView(invoiceDetails, shopName),
    [invoiceDetails, shopName]
  );

  const handleOpenInvoiceModal = async () => {
    try {
      const response = await fetchInvoice(Number(id)).unwrap();
      const details = mergeInvoiceDetailsFromResponse(response?.data);
      if (!details) {
        showError("Invoice details not found.");
        return;
      }
      setInvoiceDetails(details);
      setInvoiceModal({ open: true, format: "receipt", previewOpen: false });
    } catch (err) {
      showError(err?.data?.message || "Failed to fetch invoice details.");
    }
  };

  const handleCloseInvoiceModal = () => {
    setInvoiceModal((prev) => ({ ...prev, open: false, previewOpen: false }));
  };

  const handlePrintInvoice = () => {
    if (!invoiceView) return;
    printHtmlDocument(invoicePrintHtml(invoiceView, invoiceModal.format));
  };

  const serviceIdsOrdered = useMemo(() => {
    const ids = Object.keys(serviceItems);
    return ids.sort((a, b) => {
      const aQty = selectedItemsCountByService[a] || 0;
      const bQty = selectedItemsCountByService[b] || 0;
      if (Boolean(aQty) !== Boolean(bQty)) return aQty ? -1 : 1;
      return 0;
    });
  }, [serviceItems, selectedItemsCountByService]);

  useEffect(() => {
    if (!serviceIdsOrdered.length) {
      setSelectedItemsServiceId("");
      return;
    }
    setSelectedItemsServiceId((prev) => {
      if (prev && serviceIdsOrdered.includes(String(prev))) {
        const prevCount = selectedItemsCountByService[String(prev)] || 0;
        if (prevCount > 0) return prev;
      }
      const withItems = serviceIdsOrdered.find(
        (sid) => (selectedItemsCountByService[sid] || 0) > 0
      );
      return withItems || serviceIdsOrdered[0];
    });
  }, [serviceIdsOrdered, selectedItemsCountByService]);

  useEffect(() => {
    setSelectedItemsCategoryKey("all");
  }, [selectedItemsServiceId]);

  const categoryTabsForSelectedService = useMemo(() => {
    const sid = selectedItemsServiceId;
    const list = sid ? serviceItems[sid]?.items ?? [] : [];
    const seen = new Map();
    list.forEach((it) => {
      const k = editOrderItemCategoryKey(it);
      const qty = Number(it.quantity) || 0;
      if (!seen.has(k)) {
        seen.set(k, {
          key: k,
          label: editOrderCategoryTabLabel(it, sid, allServices),
          addedCount: 0,
        });
      }
      if (qty > 0) seen.get(k).addedCount += qty;
    });
    return Array.from(seen.values()).sort((a, b) => {
      if (Boolean(a.addedCount) !== Boolean(b.addedCount)) return a.addedCount ? -1 : 1;
      return 0;
    });
  }, [selectedItemsServiceId, serviceItems, allServices]);

  const visibleOrderItems = useMemo(() => {
    const sid = selectedItemsServiceId;
    const list = sid ? serviceItems[sid]?.items ?? [] : [];
    const filtered =
      selectedItemsCategoryKey === "all"
        ? list
        : list.filter((it) => editOrderItemCategoryKey(it) === selectedItemsCategoryKey);
    return [...filtered].sort((a, b) => {
      const aQty = Number(a.quantity) || 0;
      const bQty = Number(b.quantity) || 0;
      if (Boolean(aQty) !== Boolean(bQty)) return aQty ? -1 : 1;
      return 0;
    });
  }, [selectedItemsServiceId, selectedItemsCategoryKey, serviceItems]);

  const serviceImageById = useMemo(() => {
    const map = {};
    const list = Array.isArray(allServices) ? allServices : [];
    for (const s of list) {
      if (s?.id == null) continue;
      const raw = s.image || s.serviceImg;
      if (!raw) continue;
      const path = String(raw).trim();
      map[String(s.id)] = joinMediaUrl(path);
    }
    return map;
  }, [allServices]);

  const subtotal = Object.values(serviceItems).reduce(
    (sum, serviceData) =>
      sum +
      serviceData.items.reduce(
        (itemSum, item) => itemSum + editOrderItemLineTotal(item),
        0
      ),
    0
  );
  const moneySymbol = resolveDisplayCurrency(
    orderData?.paymentSummary ?? orderData
  ).symbol;

  const addOnServices =
    addOnServicesResponse?.data?.addOnServices || addOnServicesResponse?.data || [];

  /** Change one item (by id) inside serviceItems. */
  const updateOrderItem = (item, serviceSid, change) => {
    setServiceItems((prev) => {
      const sid = String(
        serviceSid || item.sourceServiceId || resolveEditOrderItemServiceId(item, prev) || ""
      );
      if (!sid || !prev[sid]) return prev;
      const ii = prev[sid].items.findIndex((i) => i.id === item.id);
      if (ii === -1) return prev;
      const items = [...prev[sid].items];
      const updated = change(items[ii]);
      if (updated === items[ii]) return prev;
      items[ii] = updated;
      return { ...prev, [sid]: { ...prev[sid], items } };
    });
  };

  /** Add-on window for a new line (lineKey null) or an existing add-on line. */
  const handleOpenAddOnModal = (serviceId, item, line = null) => {
    setAddOnModal({
      open: true,
      serviceId: String(serviceId),
      itemId: item.id,
      itemName: item.itemName || "Item",
      lineKey: line?.key ?? null,
      // Plain item: all its plain units become the line (as in the shop app), not one more line per click.
      lineItems: line ? Number(line.items) || 1 : plainLineStart(item),
      // Add-ons without known pieces on a multi-piece line: first pieces, as in the shop app.
      draft: line
        ? fitDraftToLine((line.addOns || []).map((a) => ({ ...a })), Number(line.items) || 1)
        : [],
    });
  };

  const handleCloseAddOnModal = () => {
    setAddOnModal({
      open: false,
      serviceId: null,
      itemId: null,
      itemName: "",
      lineKey: null,
      lineItems: 1,
      draft: [],
    });
  };

  /** Row click / + / − on the plain item: plain units only, add-on lines untouched. */
  const bumpOrderItemQuantity = (item, serviceSid, delta) => {
    updateOrderItem(item, serviceSid, (it) => bumpPlain(it, delta));
  };

  /** Row click / + / − on an add-on line: that line only. */
  const bumpOrderItemLine = (item, serviceSid, lineKey, delta) => {
    updateOrderItem(item, serviceSid, (it) => bumpLine(it, lineKey, delta));
  };

  /** Selection list "−": plain units first, then the last add-on line. */
  const bumpOrderItemAny = (item, serviceSid, delta) => {
    updateOrderItem(item, serviceSid, (it) => {
      if (delta > 0 || plainQty(it) > 0) return bumpPlain(it, delta);
      const last = (it.lines || [])[(it.lines || []).length - 1];
      return last ? bumpLine(it, last.key, delta) : it;
    });
  };

  const handleAddOnTap = (addOn) => {
    setAddOnModal((prev) => ({ ...prev, draft: tapAddOn(prev.draft, addOn, prev.lineItems) }));
  };

  const handleAddOnMinus = (addOnId) => {
    setAddOnModal((prev) => ({ ...prev, draft: minusAddOn(prev.draft, addOnId, prev.lineItems) }));
  };

  const handleAddOnPiece = (addOnId, piece) => {
    setAddOnModal((prev) => ({
      ...prev,
      draft: togglePiece(prev.draft, addOnId, piece, prev.lineItems),
    }));
  };

  const handleAddOnInstructionChange = (addOnId, value) => {
    setAddOnModal((prev) => ({
      ...prev,
      draft: prev.draft.map((a) => (a.id === Number(addOnId) ? { ...a, instructions: value } : a)),
    }));
  };

  const handleAddOnLineItems = (delta) => {
    setAddOnModal((prev) => {
      const lineItems = Math.max(1, (Number(prev.lineItems) || 1) + delta);
      return { ...prev, lineItems, draft: fitDraftToLine(prev.draft, lineItems, prev.lineItems) };
    });
  };

  const handleApplyAddOns = () => {
    const { serviceId, itemId, lineKey, lineItems, draft } = addOnModal;
    const cleaned = draft.map((a) => ({
      ...a,
      instructions: String(a.instructions || "").trim() || null,
    }));
    updateOrderItem({ id: itemId }, serviceId, (it) =>
      applyLineEdit(it, { key: lineKey, items: lineItems, addOns: cleaned })
    );
    handleCloseAddOnModal();
  };

  const frequencyOptions = [
    "Just Once",
    "Every week",
    "Every two weeks",
    "Every four weeks",
  ];
  const billingPreview = buildEditBillingData(
    orderData,
    formData,
    Object.keys(serviceItems).length ? subtotal : null
  );
  const customerName = `${orderData?.customer?.firstName || ""} ${orderData?.customer?.lastName || ""}`.trim();
  const statusTitle =
    orderStatusOptions.find((option) => String(option.id) === String(dropdowns.status))?.title ||
    orderData?.bookingStatus?.title ||
    "";
  return (
    <>
      {isLoading ? (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: 400 }}>
          <Delay />
        </div>
      ) : orderData ? (
        <div className={styles.page}>
          <div>
            <PageHeader
              title="Edit Invoice"
              description={`#${orderData.orderTrackId || orderData.id}${shopName ? ` · ${shopName}` : ""}`}
              actions={
                <>
                  {canTypeCode ? (
                    <Button variant="secondary" onClick={goToCode}>
                      Add discount code
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    onClick={handleOpenInvoiceModal}
                    disabled={isFetchingInvoice}
                  >
                    {isFetchingInvoice ? "Loading..." : "View invoice"}
                  </Button>
                </>
              }
            />
            <div className={styles.headerMeta}>
              {statusTitle ? <Badge tone={invoiceStatusTone(statusTitle)}>{statusTitle}</Badge> : null}
              {customerName ? <Badge tone="neutral">{customerName}</Badge> : null}
              <Badge tone="neutral">{selectedItemsTotalCount} items</Badge>
              <Badge tone="brand">{formatInvoiceMoney(billingPreview.total, moneySymbol)}</Badge>
            </div>
          </div>

          <div className={styles.layout}>
            <div className={styles.stack}>
              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <h2>Invoice details</h2>
                </div>
                <div className={`${styles.cardBody} ${styles.grid2}`}>
                  <Field label="Order ID">
                    <Input value={formData.orderNumber} disabled />
                  </Field>
                  <Field label="Status">
                    <Select
                      value={dropdowns.status}
                      onChange={(value) => {
                        setCashCollected(false);
                        setFaultBy("");
                        setDropdowns((prev) => ({ ...prev, status: value }));
                      }}
                      placeholder="No status available"
                      options={orderStatusOptions.map((option) => ({
                        value: String(option.id),
                        label: option.title,
                      }))}
                    />
                  </Field>
                  {cashConfirm.required ? (
                    <div style={{ gridColumn: "1 / -1" }}>
                      <CashCollectedConfirm
                        confirm={cashConfirm}
                        checked={cashCollected}
                        onChange={setCashCollected}
                        disabled={isSaving}
                      />
                    </div>
                  ) : null}
                  {cancelFault.required ? (
                    <div style={{ gridColumn: "1 / -1" }}>
                      <RefundFaultChoice
                        fault={cancelFault}
                        value={faultBy}
                        onChange={setFaultBy}
                        symbol={moneySymbol}
                        disabled={isSaving}
                      />
                    </div>
                  ) : null}
                  <Field label="Order Frequency">
                    <Select
                      value={dropdowns.frequency}
                      onChange={(value) =>
                        setDropdowns((prev) => ({ ...prev, frequency: value }))
                      }
                      options={frequencyOptions.map((option) => ({
                        value: option,
                        label: option,
                      }))}
                    />
                  </Field>
                  <Field label="Shop">
                    <Select
                      value={formData.laundryShopId}
                      onChange={(value) => handleInputChange("laundryShopId", value)}
                      disabled={shopsLoading && shopSelectOptions.length === 0}
                      placeholder="Select shop"
                      options={shopSelectOptions}
                    />
                  </Field>
                  <Field label="Collection method">
                    <Select
                      value={dropdowns.collectionMethod}
                      onChange={(value) =>
                        setDropdowns((prev) => ({
                          ...prev,
                          collectionMethod: value,
                        }))
                      }
                      options={COLLECTION_METHOD_OPTIONS.map((option) => ({
                        value: option,
                        label: option,
                      }))}
                    />
                  </Field>
                  <Field label="Delivery method">
                    <Select
                      value={dropdowns.deliveryMethod}
                      onChange={(value) =>
                        setDropdowns((prev) => ({
                          ...prev,
                          deliveryMethod: value,
                        }))
                      }
                      options={DELIVERY_METHOD_OPTIONS.map((option) => ({
                        value: option,
                        label: option,
                      }))}
                    />
                  </Field>
                  <div className={styles.spanAll}>
                    <Field label="Driver Instruction">
                      <Input
                        value={formData.driverInstruction}
                        onChange={(e) => handleInputChange("driverInstruction", e.target.value)}
                        placeholder="N/A"
                      />
                    </Field>
                  </div>
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <h2>Schedule</h2>
                  <span className={styles.cardHint}>Times are in local timezone</span>
                </div>
                <div className={`${styles.cardBody} ${styles.scheduleGrid}`}>
                  <p className={styles.scheduleLabel}>Collection</p>
                  <Input
                    type="date"
                    aria-label="Collection date"
                    value={formData.pickupDate ? formData.pickupDate.format("YYYY-MM-DD") : ""}
                    onChange={(e) =>
                      handleInputChange(
                        "pickupDate",
                        e.target.value ? dayjs(e.target.value) : null
                      )
                    }
                  />
                  <Input
                    type="time"
                    aria-label="Collection time"
                    value={formData.pickupTime ? formData.pickupTime.format("HH:mm") : ""}
                    onChange={(e) =>
                      handleInputChange(
                        "pickupTime",
                        e.target.value ? dayjs(`2000-01-01T${e.target.value}`) : null
                      )
                    }
                  />
                  <p className={styles.scheduleLabelDelivery}>Delivery</p>
                  <Input
                    type="date"
                    aria-label="Delivery date"
                    value={formData.deliveryDate ? formData.deliveryDate.format("YYYY-MM-DD") : ""}
                    onChange={(e) =>
                      handleInputChange(
                        "deliveryDate",
                        e.target.value ? dayjs(e.target.value) : null
                      )
                    }
                  />
                  <Input
                    type="time"
                    aria-label="Delivery time"
                    value={formData.deliveryTime ? formData.deliveryTime.format("HH:mm") : ""}
                    onChange={(e) =>
                      handleInputChange(
                        "deliveryTime",
                        e.target.value ? dayjs(`2000-01-01T${e.target.value}`) : null
                      )
                    }
                  />
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <h2>Line items</h2>
                  <Badge tone="success">{selectedItemsTotalCount} items</Badge>
                </div>

                <div style={{ borderTop: "1px solid var(--line)" }}>
                  <div className={styles.cardBody} style={{ paddingBottom: 12 }}>
                    <p className={styles.fieldLabel}>Select service</p>
                    <div className={styles.serviceRail}>
                      {serviceIdsOrdered.map((serviceId) => {
                        const serviceData = serviceItems[serviceId];
                        if (!serviceData) return null;
                        const active = String(serviceId) === String(selectedItemsServiceId);
                        const imgUrl = serviceImageById[String(serviceId)] || "";
                        const addedCount = selectedItemsCountByService[String(serviceId)] || 0;
                        const isOnInvoice = addedCount > 0;
                        const initial = (serviceData.serviceName || "?").trim().charAt(0).toUpperCase();
                        return (
                          <button
                            key={serviceId}
                            type="button"
                            className={[
                              styles.serviceChip,
                              active ? styles.serviceChipActive : "",
                              isOnInvoice ? styles.serviceChipOnInvoice : "",
                            ].filter(Boolean).join(" ")}
                            onClick={() => {
                              setSelectedItemsServiceId(String(serviceId));
                              if (isOnInvoice || selectedServiceIdsSet.has(String(serviceId))) {
                                openServiceDrawer(serviceId);
                              }
                            }}
                          >
                            {isOnInvoice ? <span className={styles.serviceCheck}>✓</span> : null}
                            <div className={styles.serviceThumb}>
                              <p className={styles.serviceInitial}>{initial}</p>
                              {imgUrl ? (
                                <img
                                  src={imgUrl}
                                  alt=""
                                  onError={(e) => {
                                    e.currentTarget.style.display = "none";
                                  }}
                                />
                              ) : null}
                            </div>
                            <p className={styles.serviceName}>{serviceData.serviceName}</p>
                            <p className={styles.serviceCount}>
                              {addedCount} item(s)
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={styles.cardBody} style={{ paddingTop: 0, paddingBottom: 12 }}>
                    <p className={styles.fieldLabel}>Category</p>
                    <div className={styles.tabs}>
                      <button
                        type="button"
                        className={`${styles.tab}${selectedItemsCategoryKey === "all" ? ` ${styles.tabActive}` : ""}`}
                        onClick={() => setSelectedItemsCategoryKey("all")}
                      >
                        All
                      </button>
                      {categoryTabsForSelectedService.map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          className={[
                            styles.tab,
                            selectedItemsCategoryKey === tab.key ? styles.tabActive : "",
                            tab.addedCount > 0 ? styles.tabOnInvoice : "",
                          ].filter(Boolean).join(" ")}
                          onClick={() => setSelectedItemsCategoryKey(tab.key)}
                        >
                          {tab.label}
                          {tab.addedCount > 0 ? (
                            <span className={styles.tabCount}>{tab.addedCount}</span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={styles.cardBody} style={{ paddingTop: 0 }}>
                    <div className={styles.groupTitle}>
                      <span className={styles.groupTitleMark} aria-hidden />
                      <p>
                        {selectedItemsCategoryKey === "all"
                          ? "Items"
                          : categoryTabsForSelectedService.find((t) => t.key === selectedItemsCategoryKey)
                              ?.label || "Items"}
                      </p>
                    </div>

                    {!Object.keys(serviceItems).length ? (
                      <p className={styles.empty}>No services on this order yet.</p>
                    ) : visibleOrderItems.length === 0 ? (
                      <p className={styles.empty}>No items in this category.</p>
                    ) : (
                      <div className={styles.itemTable}>
                        <div className={styles.itemHead}>
                          <span>Item</span>
                          <span>Qty</span>
                          <span>Rate</span>
                          <span>Amount</span>
                        </div>
                        {visibleOrderItems.map((item, index) => {
                          const rowServiceId =
                            resolveEditOrderItemServiceId(item, serviceItems) ||
                            selectedItemsServiceId;
                          const svcName = serviceItems[String(rowServiceId)]?.serviceName || "";
                          const unit = Number(item.unitPrice) || 0;
                          const plain = plainQty(item);
                          const lines = item.lines || [];
                          const onInvoice = (Number(item.quantity) || 0) > 0;
                          const stop = (fn) => (e) => {
                            e.stopPropagation();
                            fn();
                          };
                          const rowKeys = (fn) => (e) => {
                            if (e.target !== e.currentTarget) return;
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              fn();
                            }
                          };
                          const addPlain = () => {
                            bumpOrderItemQuantity(item, rowServiceId, 1);
                          };
                          return (
                            <div key={item.id || index} className={styles.itemGroup}>
                              <div
                                role="button"
                                tabIndex={0}
                                title="Click to add one"
                                onClick={addPlain}
                                onKeyDown={rowKeys(addPlain)}
                                className={[
                                  styles.itemRow,
                                  styles.itemRowClickable,
                                  plain > 0 ? styles.itemRowOnInvoice : "",
                                ].filter(Boolean).join(" ")}
                              >
                                <div>
                                  <p className={styles.itemTitle}>
                                    {item.itemName || "Item"}
                                    {onInvoice ? (
                                      <span className={styles.addedPill}>Added</span>
                                    ) : null}
                                  </p>
                                  <p className={styles.itemMeta}>
                                    {svcName || "Service"}
                                    {lines.length ? " · without add-ons" : ""}
                                  </p>
                                  <div style={{ marginTop: 8 }}>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={stop(() => handleOpenAddOnModal(rowServiceId, item))}
                                    >
                                      <TbPlus size={14} />
                                      Add-ons
                                    </Button>
                                  </div>
                                </div>
                                <div className={styles.qty}>
                                  <button
                                    type="button"
                                    className={styles.iconBtn}
                                    aria-label="Decrease quantity"
                                    disabled={plain <= 0}
                                    onClick={stop(() => {
                                      bumpOrderItemQuantity(item, rowServiceId, -1);
                                    })}
                                  >
                                    −
                                  </button>
                                  <span className={styles.qtyValue}>{plain}</span>
                                  <button
                                    type="button"
                                    className={`${styles.iconBtn} ${styles.iconBtnAccent}`}
                                    aria-label="Increase quantity"
                                    onClick={stop(addPlain)}
                                  >
                                    <TbPlus size={16} />
                                  </button>
                                </div>
                                <div className={styles.amount}>{formatMoney(unit, moneySymbol)}</div>
                                <div className={styles.amount}>
                                  {formatMoney(plain * unit, moneySymbol)}
                                </div>
                              </div>

                              {lines.map((line, li) => {
                                const addOneToLine = () => {
                                  bumpOrderItemLine(item, rowServiceId, line.key, 1);
                                };
                                return (
                                  <div
                                    key={line.key}
                                    role="button"
                                    tabIndex={0}
                                    title="Click to add one more with these add-ons"
                                    onClick={addOneToLine}
                                    onKeyDown={rowKeys(addOneToLine)}
                                    className={[
                                      styles.itemRow,
                                      styles.itemRowClickable,
                                      styles.lineRow,
                                    ].join(" ")}
                                  >
                                    <div>
                                      <p className={styles.itemTitle}>
                                        <span className={styles.lineBadge}>Line {li + 1}</span>
                                        {item.itemName || "Item"} with add-ons
                                      </p>
                                      <div className={styles.addOnPills}>
                                        {(line.addOns || []).map((addon) => (
                                          <span
                                            key={addon.id}
                                            className={styles.addOnPill}
                                            title={addon.instructions || addon.name}
                                          >
                                            {addon.name} ×{addon.items} ·{" "}
                                            {formatMoney(
                                              (Number(addon.items) || 0) * (Number(addon.price) || 0),
                                              moneySymbol
                                            )}
                                            {addon.pieces && line.items > 1 ? (
                                              <span className={styles.addOnPillNote}>
                                                {addon.pieces.length === line.items
                                                  ? "all pieces"
                                                  : `piece ${addon.pieces.join(", ")}`}
                                              </span>
                                            ) : null}
                                            {addon.instructions ? (
                                              <span className={styles.addOnPillNote}>
                                                {addon.instructions}
                                              </span>
                                            ) : null}
                                          </span>
                                        ))}
                                      </div>
                                      <div style={{ marginTop: 8 }}>
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          onClick={stop(() =>
                                            handleOpenAddOnModal(rowServiceId, item, line)
                                          )}
                                        >
                                          Edit add-ons ({(line.addOns || []).length})
                                        </Button>
                                      </div>
                                    </div>
                                    <div className={styles.qty}>
                                      <button
                                        type="button"
                                        className={styles.iconBtn}
                                        aria-label="Decrease line quantity"
                                        onClick={stop(() => {
                                          bumpOrderItemLine(item, rowServiceId, line.key, -1);
                                        })}
                                      >
                                        −
                                      </button>
                                      <span className={styles.qtyValue}>{line.items}</span>
                                      <button
                                        type="button"
                                        className={`${styles.iconBtn} ${styles.iconBtnAccent}`}
                                        aria-label="Increase line quantity"
                                        onClick={stop(addOneToLine)}
                                      >
                                        <TbPlus size={16} />
                                      </button>
                                    </div>
                                    <div className={styles.amount}>{formatMoney(unit, moneySymbol)}</div>
                                    <div className={styles.amount}>
                                      {formatMoney(lineTotal(line, unit), moneySymbol)}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className={styles.cardBody} style={{ borderTop: "1px solid var(--line)" }}>
                  <Button variant="secondary" onClick={handleOpenAddItemModal}>
                    <TbPlus size={16} />
                    Add item
                  </Button>
                  <div className={styles.totals}>
                    <div className={styles.totalRow}>
                      <span>Services subtotal</span>
                      <strong>{formatMoney(subtotal, moneySymbol)}</strong>
                    </div>
                    <div className={styles.totalRow}>
                      <span>Minimum order fee</span>
                      <strong>{formatMoney(billingPreview.upfrontAmount, moneySymbol)}</strong>
                    </div>
                    <div className={styles.totalRow}>
                      <span>Service charge</span>
                      <strong>{formatMoney(billingPreview.serviceCharge, moneySymbol)}</strong>
                    </div>
                    <div className={styles.totalRow}>
                      <span>Driver tip</span>
                      <strong>{formatMoney(formData.driverTip, moneySymbol)}</strong>
                    </div>
                    <div className={styles.totalRow}>
                      <span>
                        Discount
                        {canTypeCode && !typedCode ? (
                          <button type="button" className={styles.codeLink} onClick={goToCode}>
                            Add discount code
                          </button>
                        ) : null}
                      </span>
                      <strong>{formatMoney(billingPreview.discount, moneySymbol)}</strong>
                    </div>
                    {checkIsCurrent && codeCheck.ok && !checkIsStale && codeCheck.amount > 0 ? (
                      <div className={styles.totalRow}>
                        <span>Code {codeCheck.code} (after save, about)</span>
                        <strong>−{formatMoney(codeCheck.amount, moneySymbol)}</strong>
                      </div>
                    ) : null}
                    <div className={styles.totalRow}>
                      <span>Order total</span>
                      <strong>
                        {formatMoney(
                          billingPreview.totalOrderAmount ?? billingPreview.total,
                          moneySymbol
                        )}
                      </strong>
                    </div>
                    <div className={`${styles.totalRow} ${styles.grand}`}>
                      <span>Amount due</span>
                      <span>{formatMoney(billingPreview.total, moneySymbol)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className={styles.card} ref={codeCardRef}>
                <div className={styles.cardHead}>
                  <h2>Discount code</h2>
                  {canTypeCode ? <span className={styles.cardHint}>Added when you save</span> : null}
                </div>
                <div className={styles.cardBody}>
                  <div className={styles.codeStack}>
                    <OrderPromotionsCard bookingId={id} currencySymbol={moneySymbol} />
                    {codeBlocked ? <p className={styles.codeHelp}>{codeBlocked}</p> : null}
                    {heldCode && !codeBlocked ? (
                      <p className={styles.codeHelp}>
                        One code per order. Remove {heldCode} above to use another code.
                      </p>
                    ) : null}
                    {canTypeCode ? (
                      <form
                        className={styles.codeRow}
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleCheckCode();
                        }}
                      >
                        <Field label="Code">
                          <Input
                            value={couponInput}
                            placeholder="e.g. SAVE10"
                            autoComplete="off"
                            className={styles.codeInput}
                            onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          />
                        </Field>
                        {canCreate ? (
                          <Button
                            type="submit"
                            variant="secondary"
                            disabled={!typedCode || isCheckingCode}
                          >
                            {isCheckingCode ? "Checking…" : "Check code"}
                          </Button>
                        ) : null}
                        {typedCode ? (
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              setCouponInput("");
                              setCodeCheck(null);
                            }}
                          >
                            Clear
                          </Button>
                        ) : null}
                      </form>
                    ) : null}
                    {checkIsCurrent ? (
                      <p
                        className={`${styles.codeResult} ${
                          codeCheck.ok ? styles.codeOk : styles.codeBad
                        }`}
                        role="status"
                      >
                        {codeCheck.ok ? (
                          <>
                            <strong>{codeCheck.code}</strong> · {codeCheck.message}{" "}
                            {checkIsStale
                              ? "Items changed since the check: check again to see the new amount."
                              : "It is added to the order when you press Save."}
                          </>
                        ) : (
                          codeCheck.message
                        )}
                      </p>
                    ) : typedCode ? (
                      <p className={styles.codeHelp}>
                        {canCreate
                          ? "Press Check code to see what it gives on these items. Save also checks it."
                          : "Save checks the code."}
                      </p>
                    ) : canTypeCode ? (
                      <p className={styles.codeHelp}>
                        One code per order. A code for some services or items only works when the
                        order has them. Promotions without a code apply by themselves when you save
                        an item they are for.
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <h2>Delivery address</h2>
                </div>
                <div className={`${styles.cardBody} ${styles.grid2}`}>
                  <Field label="Address Line 1">
                    <Input
                      value={formData.addressLine1}
                      onChange={(e) => handleInputChange("addressLine1", e.target.value)}
                    />
                  </Field>
                  <Field label="Address Line 2">
                    <Input
                      value={formData.addressLine2}
                      onChange={(e) => handleInputChange("addressLine2", e.target.value)}
                    />
                  </Field>
                  <Field label="City">
                    <Input
                      value={formData.city}
                      onChange={(e) => handleInputChange("city", e.target.value)}
                    />
                  </Field>
                  <Field label="Postcode">
                    <Input
                      value={formData.postCode}
                      onChange={(e) => handleInputChange("postCode", e.target.value)}
                    />
                  </Field>
                  <Field label="Country">
                    <Input
                      value={formData.country}
                      onChange={(e) => handleInputChange("country", e.target.value)}
                    />
                  </Field>
                </div>
              </div>
            </div>

            <div className={styles.stack}>
              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <h2>Assign drivers</h2>
                </div>
                <div className={styles.cardBody} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <Field label="Collection Driver">
                    <Select
                      value={dropdowns.collectionDriverId}
                      onChange={(value) =>
                        setDropdowns((prev) => ({
                          ...prev,
                          collectionDriverId: value,
                        }))
                      }
                      disabled={driversLoading && driverSelectOptions.length === 0}
                      placeholder="Unassigned"
                      options={[
                        { value: "", label: "Unassigned" },
                        ...driverSelectOptions,
                      ]}
                    />
                  </Field>
                  <Field label="Delivery Driver">
                    <Select
                      value={dropdowns.deliveryDriverId}
                      onChange={(value) =>
                        setDropdowns((prev) => ({
                          ...prev,
                          deliveryDriverId: value,
                        }))
                      }
                      disabled={driversLoading && driverSelectOptions.length === 0}
                      placeholder="Unassigned"
                      options={[
                        { value: "", label: "Unassigned" },
                        ...driverSelectOptions,
                      ]}
                    />
                  </Field>
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <h2>Fees & charges</h2>
                </div>
                <div className={styles.cardBody} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <Field label={`Delivery Fee (${moneySymbol})`}>
                    <Input
                      value={formData.deliveryFee}
                      onChange={(e) => handleInputChange("deliveryFee", e.target.value)}
                    />
                  </Field>
                  <Field label={`Driver Tip (${moneySymbol})`}>
                    <Input
                      value={formData.driverTip}
                      onChange={(e) => handleInputChange("driverTip", e.target.value)}
                    />
                  </Field>
                  <Field label={`Minimum Order Fee (${moneySymbol})`}>
                    <Input
                      value={formData.minimumOrderFee}
                      onChange={(e) => handleInputChange("minimumOrderFee", e.target.value)}
                    />
                  </Field>
                  <Field label={`Service Charge (${moneySymbol})`}>
                    <Input
                      value={formData.serviceCharge}
                      onChange={(e) => handleInputChange("serviceCharge", e.target.value)}
                    />
                  </Field>
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <h2>Settings</h2>
                </div>
                <div className={styles.cardBody}>
                  <div className={styles.settingRow}>
                    <div>
                      <p className={styles.settingTitle}>Notify Customer</p>
                      <p className={styles.settingHint}>Send update SMS/email</p>
                    </div>
                    <Toggle checked={settings.notifyCustomer} onChange={(e) => setSettings((prev) => ({ ...prev, notifyCustomer: e.target.checked }))} />
                  </div>
                  <div className={styles.settingRow}>
                    <div>
                      <p className={styles.settingTitle}>Notify Driver</p>
                      <p className={styles.settingHint}>Push notification to driver app</p>
                    </div>
                    <Toggle checked={settings.notifyDriver} onChange={(e) => setSettings((prev) => ({ ...prev, notifyDriver: e.target.checked }))} />
                  </div>
                  <div className={styles.settingRow}>
                    <div>
                      <p className={styles.settingTitle}>Priority Order</p>
                      <p className={styles.settingHint}>Flag as high priority</p>
                    </div>
                    <Toggle checked={settings.priorityOrder} onChange={(e) => setSettings((prev) => ({ ...prev, priorityOrder: e.target.checked }))} />
                  </div>
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <h2>Admin notes</h2>
                </div>
                <div className={styles.cardBody}>
                  <p style={{ margin: 0, fontSize: 13, color: "var(--ink-2)", lineHeight: 1.45 }}>
                    {orderData?.driverInstruction || "No admin notes added for this order."}
                  </p>
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.cardHead}>
                  <h2>Danger zone</h2>
                </div>
                <div className={styles.cardBody}>
                  <Button variant="danger">Cancel Order</Button>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.stickyBar}>
            <div className={styles.stickyMeta}>
              <p>
                Amount due <strong>{formatMoney(billingPreview.total, moneySymbol)}</strong>
                {customerName ? ` · ${customerName}` : ""}
              </p>
            </div>
            <div className={styles.stickyActions}>
              {cashConfirmMissing ? (
                <span className="jd-field__hint" style={{ alignSelf: "center" }}>
                  Confirm the cash was collected to save
                </span>
              ) : null}
              <Button variant="secondary" onClick={handleCancel} disabled={isSaving}>
                Cancel
              </Button>
              <Button
                onClick={handleSave}
                disabled={isSaving || cashConfirmMissing}
                title={cashConfirmMissing ? "Tick \"Cash collected from the customer\" first" : undefined}
              >
                {isSaving ? "Saving..." : "Save invoice"}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className={styles.centerEmpty}>
          <p className={styles.muted}>No order data available</p>
        </div>
      )}

      {/* Add Item Modal */}
      <AddItemModal
        open={addItemModal.open}
        onClose={handleCloseAddItemModal}
        onAddItems={handleAddItems}
        orderData={orderData}
      />

      <Modal
        open={addOnModal.open}
        title={addOnModal.lineKey ? `${addOnModal.itemName} · edit add-ons` : `${addOnModal.itemName} · add-ons`}
        onClose={handleCloseAddOnModal}
        secondaryLabel="Cancel"
        primaryLabel={addOnModal.lineKey ? "Save line" : "Add line"}
        onPrimary={handleApplyAddOns}
        primaryDisabled={!addOnModal.lineKey && addOnModal.draft.length === 0}
        size="md"
      >
        {(() => {
          const modalItem = addOnModal.open
            ? serviceItems[String(addOnModal.serviceId)]?.items?.find(
                (i) => String(i.id) === String(addOnModal.itemId)
              )
            : null;
          const lineItems = Number(addOnModal.lineItems) || 1;
          const plainNow = modalItem ? plainQty(modalItem) : 0;
          const fromPlain = Math.min(plainNow, lineItems);
          const unit = Number(modalItem?.unitPrice) || 0;
          const draftLine = { items: lineItems, addOns: addOnModal.draft };
          let note;
          if (addOnModal.lineKey) {
            note = addOnModal.draft.length
              ? "Changes apply to this line only."
              : "No add-ons left: these items go back to the plain item.";
          } else if (fromPlain >= lineItems && lineItems === plainNow) {
            note = `The ${plainNow} ${addOnModal.itemName} without add-ons get these add-ons. The item count does not change.`;
          } else if (fromPlain >= lineItems) {
            note = `${lineItems} of the ${plainNow} ${addOnModal.itemName} without add-ons get these add-ons; the rest stay without. The item count does not change.`;
          } else if (fromPlain > 0) {
            note = `${fromPlain} ${addOnModal.itemName} already on the order get these add-ons, and ${lineItems - fromPlain} more is added.`;
          } else {
            note = `Adds ${lineItems} ${addOnModal.itemName} with these add-ons.`;
          }
          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className={styles.lineQtyRow}>
                <div>
                  <p className={styles.pickName}>Items on this line</p>
                  <p className={styles.addOnHint}>{note}</p>
                </div>
                <div className={styles.qty}>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label="Fewer items on this line"
                    disabled={lineItems <= 1}
                    onClick={() => handleAddOnLineItems(-1)}
                  >
                    −
                  </button>
                  <span className={styles.qtyValue}>{lineItems}</span>
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.iconBtnAccent}`}
                    aria-label="More items on this line"
                    onClick={() => handleAddOnLineItems(1)}
                  >
                    <TbPlus size={16} />
                  </button>
                </div>
              </div>

              <p className={styles.addOnHint}>
                {lineItems > 1
                  ? "Click an add-on to put it on every piece; click a piece to take it off. The item count does not change."
                  : "Click an add-on to add one. Click again for one more. The item count does not change."}
              </p>

              {isLoadingAddOnServices ? (
                <div className={styles.centerEmpty} style={{ minHeight: 140 }}>
                  <Delay />
                </div>
              ) : addOnServices.length === 0 ? (
                <p className={styles.muted}>No add-on services available.</p>
              ) : (
                <div className={styles.addOnList}>
                  {addOnServices.map((addOn) => {
                    const picked = addOnModal.draft.find((a) => a.id === Number(addOn.id));
                    const count = Number(picked?.items) || 0;
                    const full = Boolean(picked) && lineItems > 1 && count >= lineItems;
                    return (
                      <div
                        key={addOn.id}
                        className={`${styles.addOnRow} ${picked ? styles.addOnRowSelected : ""}`}
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          className={`${styles.addOnSelect} ${full ? styles.addOnSelectFull : ""}`}
                          title={full ? "On every piece already" : "Click to add one"}
                          onClick={() => handleAddOnTap(addOn)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleAddOnTap(addOn);
                            }
                          }}
                        >
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                            <span>{addOn.name}</span>
                            <span className={styles.addOnPrice}>
                              {formatMoney(addOn.price, moneySymbol)} each
                            </span>
                          </span>
                          <span className={styles.qty} onClick={(e) => e.stopPropagation()}>
                            {picked ? (
                              <>
                                <button
                                  type="button"
                                  className={styles.iconBtn}
                                  aria-label={`One less ${addOn.name}`}
                                  onClick={() => handleAddOnMinus(addOn.id)}
                                >
                                  −
                                </button>
                                <span className={styles.qtyValue}>{count}</span>
                              </>
                            ) : null}
                            <button
                              type="button"
                              className={`${styles.iconBtn} ${styles.iconBtnAccent}`}
                              aria-label={`One more ${addOn.name}`}
                              disabled={full}
                              onClick={() => handleAddOnTap(addOn)}
                            >
                              <TbPlus size={16} />
                            </button>
                          </span>
                        </div>
                        {picked && lineItems > 1 ? (
                          <div className={styles.pieceChips}>
                            {Array.from({ length: lineItems }, (_, i) => i + 1).map((p) => {
                              const on = (picked.pieces || []).includes(p);
                              return (
                                <button
                                  key={p}
                                  type="button"
                                  className={`${styles.pieceChip} ${on ? styles.pieceChipOn : ""}`}
                                  onClick={() => handleAddOnPiece(addOn.id, p)}
                                >
                                  Piece {p}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                        {picked ? (
                          <Field label="Instructions">
                            <Input
                              value={picked.instructions || ""}
                              onChange={(e) => handleAddOnInstructionChange(addOn.id, e.target.value)}
                              placeholder="Write instruction…"
                            />
                          </Field>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className={styles.lineQtyRow}>
                <p className={styles.pickName}>Line total</p>
                <strong>{formatMoney(lineTotal(draftLine, unit), moneySymbol)}</strong>
              </div>
            </div>
          );
        })()}
      </Modal>

      <InvoiceDetailModal
        open={invoiceModal.open}
        view={invoiceView}
        format={invoiceModal.format}
        onFormatChange={(format) => setInvoiceModal((prev) => ({ ...prev, format }))}
        onClose={handleCloseInvoiceModal}
        onPrint={handlePrintInvoice}
      />

      <Modal
        open={serviceDrawer.open}
        title="Service selection"
        description={`${drawerServiceData?.serviceName || "Service"} · ${drawerSelectedCount} selected`}
        onClose={closeServiceDrawer}
        size="md"
        danger={drawerSelectedCount <= 0}
        primaryLabel={drawerSelectedCount <= 0 ? "Remove service" : "Select service"}
        secondaryLabel="Cancel"
        onPrimary={drawerSelectedCount <= 0 ? handleRemoveServiceSelection : handleSelectService}
      >
        {drawerSelectedItems.length === 0 ? (
          <p className={styles.muted}>
            No items selected yet. Increase quantity from the item list.
          </p>
        ) : (
          <div className={styles.pickList}>
            {drawerSelectedItems.map((item) => {
              const qty = Number(item.quantity) || 0;
              const unit = Number(item.unitPrice) || 0;
              return (
                <div key={`drawer-${item.id}`} className={styles.pickRow}>
                  <div className={styles.pickCopy}>
                    <p className={styles.pickName}>{item.itemName}</p>
                    <p className={styles.pickMeta}>
                      {qty} × {formatMoney(unit, moneySymbol)}
                    </p>
                  </div>
                  <div className={styles.pickActions}>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      aria-label={`Decrease ${item.itemName}`}
                      onClick={() => bumpOrderItemAny(item, serviceDrawer.serviceId, -1)}
                    >
                      −
                    </button>
                    <span className={styles.qtyBox}>{qty}</span>
                    <button
                      type="button"
                      className={`${styles.iconBtn} ${styles.iconBtnAccent}`}
                      aria-label={`Increase ${item.itemName}`}
                      onClick={() => bumpOrderItemQuantity(item, serviceDrawer.serviceId, 1)}
                    >
                      <TbPlus size={16} />
                    </button>
                    <button
                      type="button"
                      className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                      aria-label={`Remove ${item.itemName}`}
                      onClick={() => handleRemoveDrawerItem(serviceDrawer.serviceId, item.id)}
                    >
                      <TbTrash size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </>
  );
}

/** Saving is a PATCH: without update access the order page is the view. */
export default function EditOrderRoute() {
  const { id } = useParams();
  const { canUpdate } = useAccess("orderManagement");
  if (!canUpdate) return <Navigate to={`/orders/details/${id}`} replace />;
  return <EditOrder />;
}
