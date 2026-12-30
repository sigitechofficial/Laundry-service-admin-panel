import { useState, useEffect, useMemo, useCallback } from "react";
import { Button, Field, Input, Modal, Select, Table } from "../../design-system";
import { PaginationBar, Toggle } from "../misc-kit";
import {
  DirectoryActionDelete,
  DirectoryActionEdit,
  DirectoryActions,
  DirectoryActionView,
  DirectoryClearButton,
  DirectoryExportButton,
  DirectorySearch,
  DirectoryTableWrap,
  DirectoryToolSelect,
  DirectoryToolbar,
  DirectoryToolbarEnd,
} from "../directory-table/directoryTable";
import { useCsvExport } from "../../hooks/useCsvExport";
import { csvFormat } from "../../utilities/csvExport";
import {
  PolicyFeeSummary,
  PolicyIdentity,
  PolicyMeta,
  PolicyStatus,
  PolicyView,
} from "./policy-ui";
import {
  PolicyBasicsSection,
  PolicyFormGrid,
  PolicyFormPreview,
  PolicyFormSection,
  PolicyNumberField,
  PolicySelectField,
  PolicySwitchField,
} from "./policy-form";
import styles from "./PoliciesDirectory.module.css";
import {
  inputValue,
  noShowConfigOf,
  noShowRules,
  noShowSummary,
  numberOr,
} from "./policyRules";
import {
  formatPolicyDate,
  formatPolicyMoney,
  policyBasicsPayload,
  resolvePolicyCurrencySymbol,
} from "./policyUtils";
import { useForm } from "react-hook-form";
import useToaster from "../../components/ui/Toaster";
import { showFirstFormError } from "./policyFormErrors";
import {
  useAddNoShowPolicyMutation,
  useGetNoShowPoliciesQuery,
  useLazyGetNoShowPoliciesQuery,
  useUpdateNoShowPolicyMutation,
  useDeleteNoShowPolicyMutation,
  useGetAllZonesQuery,
  useLazyGetZoneByIdQuery,
  useGetUnitsDistanceAndCurrencyQuery,
} from "../../store/services/api";
import { parsePoliciesListPayload, isPolicyConsideredActive } from "../../utilities/policyOverlapHelpers";
import {
  mergedZonesList,
  currencyCodeFromZone,
  buildCurrencyUnitsList,
  unwrapZoneFromApiResponse,
} from "../../utilities/zonesList";
import { Delay } from "../../components/shared/Loaders";
import dayjs from "dayjs";
import { useSelector } from "react-redux";
import { useAccess } from "../../utilities/useAccess";

const SEARCH_DEBOUNCE_MS = 400;

/** CSV columns operate on the raw API policy row plus a resolved `zoneName`. */
const NO_SHOW_CSV_COLUMNS = [
  { header: "Policy ID", key: "id" },
  { header: "Name", value: (p) => p?.name || "" },
  { header: "Description", value: (p) => p?.description || "" },
  { header: "Zone", value: (p) => p?.zoneName || "" },
  { header: "Zone ID", value: (p) => p?.zoneId ?? "" },
  { header: "Currency", value: (p) => noShowConfigOf(p).currency || "" },
  { header: "Fee type", value: (p) => noShowConfigOf(p).feeType || "" },
  { header: "Unified fee", value: (p) => csvFormat.bool(noShowConfigOf(p).useUnifiedFee) },
  { header: "Pickup no-show fee", value: (p) => csvFormat.money(noShowConfigOf(p).pickupNoShowFee) },
  {
    header: "Delivery no-show fee",
    value: (p) => csvFormat.money(noShowConfigOf(p).deliveryNoShowFee),
  },
  { header: "Storage fee / day", value: (p) => csvFormat.money(noShowConfigOf(p).storageFeePerDay) },
  { header: "Percentage fee", value: (p) => noShowConfigOf(p).percentageFee ?? "" },
  { header: "Enabled for pickup", value: (p) => csvFormat.bool(noShowConfigOf(p).enableForPickup) },
  {
    header: "Enabled for delivery",
    value: (p) => csvFormat.bool(noShowConfigOf(p).enableForDelivery),
  },
  { header: "Grace minutes on site", value: (p) => noShowConfigOf(p).graceMinutesOnSite ?? "" },
  { header: "Driver late SLA (min)", value: (p) => noShowConfigOf(p).driverLateSLA ?? "" },
  { header: "Waive fee if driver late", value: (p) => csvFormat.bool(noShowConfigOf(p).waiveFeeIfDriverLate) },
  { header: "Waiver type", value: (p) => noShowConfigOf(p).waiverType || "" },
  {
    header: "Absolute waiver",
    value: (p) => csvFormat.money(noShowConfigOf(p).absoluteWaiverAmount),
  },
  { header: "Percentage waiver", value: (p) => noShowConfigOf(p).percentageWaiverAmount ?? "" },
  {
    header: "Auto-forgive first no-show",
    value: (p) => csvFormat.bool(noShowConfigOf(p).autoForgiveFirstNoShow),
  },
  { header: "Auto-forgive count", value: (p) => noShowConfigOf(p).autoForgiveCount ?? "" },
  { header: "Auto-forgive period (days)", value: (p) => noShowConfigOf(p).autoForgivePeriod ?? "" },
  { header: "Per-customer cap", value: (p) => noShowConfigOf(p).perCustomerCap ?? "" },
  { header: "Cap window (days)", value: (p) => noShowConfigOf(p).capWindowDays ?? "" },
  { header: "Active", value: (p) => csvFormat.bool(p?.isActive) },
  { header: "Default", value: (p) => csvFormat.bool(p?.isDefault) },
  { header: "Effective from", value: (p) => csvFormat.date(p?.effectiveFrom) },
  { header: "Effective to", value: (p) => csvFormat.date(p?.effectiveTo) },
  { header: "Created", value: (p) => csvFormat.dateTime(p?.createdAt) },
  { header: "Updated", value: (p) => csvFormat.dateTime(p?.updatedAt) },
];

/** What the form saves. Settings without a box (storage fee, waivers…) are sent back unchanged. */
function toPayload(data) {
  return {
    ...policyBasicsPayload(data),
    enableForPickup: Boolean(data.enableForPickup),
    enableForDelivery: Boolean(data.enableForDelivery),
    useUnifiedFee: Boolean(data.useUnifiedFee),
    feeType: data.feeType,
    currency: data.currency || null,
    pickupNoShowFee: numberOr(data.pickupNoShowFee, 0),
    deliveryNoShowFee: numberOr(data.deliveryNoShowFee, 0),
    storageFeePerDay: numberOr(data.storageFeePerDay, 0),
    percentageFee: numberOr(data.percentageFee, 0),
    graceMinutesOnSite: numberOr(data.graceMinutesOnSite, 0),
    driverLateSLA: numberOr(data.driverLateSLA, 0),
    waiveFeeIfDriverLate: data.waiveFeeIfDriverLate !== false,
    callsMinutes: numberOr(data.callsMinutes, 0),
    smsMinutes: numberOr(data.smsMinutes, 0),
    waiverType: data.waiverType,
    absoluteWaiverAmount: numberOr(data.absoluteWaiverAmount, 0),
    percentageWaiverAmount: numberOr(data.percentageWaiverAmount, 0),
    autoForgiveFirstNoShow: Boolean(data.autoForgiveFirstNoShow),
    autoForgiveCount: numberOr(data.autoForgiveCount, 0),
    autoForgivePeriod: numberOr(data.autoForgivePeriod, 0),
    requirePaymentAfterCap: Boolean(data.requirePaymentAfterCap),
    perCustomerCap: numberOr(data.perCustomerCap, 0),
    capWindowDays: numberOr(data.capWindowDays, 0),
  };
}

export default function NoShowPolicyContent({
  onAddButtonRef,
  zoneId: externalZoneId,
  onZoneIdChange,
  showZoneFilter = true,
}) {
  const { canUpdate, canDelete } = useAccess("policiesManagement");
  const { success, error: showError } = useToaster();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [policyToDelete, setPolicyToDelete] = useState(null);
  
  // Filter states
  const [isActiveFilter, setIsActiveFilter] = useState("");
  const [isDefaultFilter, setIsDefaultFilter] = useState("");
  const [selectedZoneIdLocal, setSelectedZoneIdLocal] = useState("");
  const selectedZoneId =
    externalZoneId !== undefined ? externalZoneId : selectedZoneIdLocal;
  const setSelectedZoneId =
    typeof onZoneIdChange === "function" ? onZoneIdChange : setSelectedZoneIdLocal;
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [overlapModalOpen, setOverlapModalOpen] = useState(false);
  const [overlapZoneId, setOverlapZoneId] = useState(null);
  const [pendingAddPayload, setPendingAddPayload] = useState(null);
  const [overlapTogglingId, setOverlapTogglingId] = useState(null);
  const [overlapPolicyFetchAll, setOverlapPolicyFetchAll] = useState(false);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewingPolicy, setViewingPolicy] = useState(null);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  // Reset page to 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [isActiveFilter, isDefaultFilter, selectedZoneId, debouncedSearch, limit]);

  const { data: zonesQueryData } = useGetAllZonesQuery(undefined, {
    refetchOnMountOrArgChange: false,
  });
  const zonesReduxNode = useSelector((state) => state?.apiData?.zones);
  const zonesList = useMemo(
    () => mergedZonesList(zonesQueryData, zonesReduxNode),
    [zonesQueryData, zonesReduxNode]
  );
  const zoneOptions =
    zonesList.map((z) => ({ value: String(z.id), label: z.name })) || [];

  const { data: currencyUnitsPayload } = useGetUnitsDistanceAndCurrencyQuery("currency");
  const currencyUnitsRedux = useSelector((state) => state?.apiData?.units?.currency);
  const currencyUnitsList = useMemo(
    () => buildCurrencyUnitsList(currencyUnitsPayload, currencyUnitsRedux),
    [currencyUnitsPayload, currencyUnitsRedux]
  );

  /** Filter params shared by the paged query and the CSV export. */
  const listFilterParams = useMemo(
    () => ({
      ...(isActiveFilter !== "" && { isActive: isActiveFilter }),
      ...(isDefaultFilter !== "" && { isDefault: isDefaultFilter }),
      ...(selectedZoneId !== "" && { zoneId: selectedZoneId }),
      ...(debouncedSearch && { search: debouncedSearch }),
    }),
    [isActiveFilter, isDefaultFilter, selectedZoneId, debouncedSearch]
  );

  const filterParams = {
    ...listFilterParams,
    ...(page && { page }),
    ...(limit && { limit }),
  };

  const { data: policiesResponse, isLoading, isFetching, refetch } =
    useGetNoShowPoliciesQuery(filterParams);
  const [addNoShowPolicy, { isLoading: isAdding }] = useAddNoShowPolicyMutation();
  const [updateNoShowPolicy, { isLoading: isUpdating }] = useUpdateNoShowPolicyMutation();
  const [deleteNoShowPolicy, { isLoading: isDeleting }] = useDeleteNoShowPolicyMutation();
  const [fetchZoneById] = useLazyGetZoneByIdQuery();
  const [fetchOverlapPolicies, { data: overlapPoliciesResponse, isFetching: overlapPoliciesLoading }] =
    useLazyGetNoShowPoliciesQuery();
  const [fetchPoliciesForExport] = useLazyGetNoShowPoliciesQuery();

  const isSubmitting = isAdding || isUpdating;

  const policies = policiesResponse?.data?.policies || [];
  const pagination = policiesResponse?.data?.pagination || {};
  const totalRows = Number(pagination.totalRecords ?? pagination.total ?? 0) || 0;
  const hasListFilters = Boolean(
    isActiveFilter || isDefaultFilter || selectedZoneId || searchInput.trim()
  );

  const mapPolicyToCsvRow = useCallback(
    (policy) => ({
      ...policy,
      zoneName:
        policy?.zone?.name ||
        zonesList.find((z) => String(z.id) === String(policy?.zoneId))?.name ||
        "",
    }),
    [zonesList]
  );

  const fetchAllForExport = useCallback(async () => {
    // `false` → never serve the export from a cached page response.
    const res = await fetchPoliciesForExport(
      { ...listFilterParams, export: true },
      false
    ).unwrap();
    return {
      rows: res?.data?.policies || [],
      pagination: res?.data?.pagination || null,
    };
  }, [fetchPoliciesForExport, listFilterParams]);

  const csvFilenameFilters = useMemo(
    () => ({
      zone: zonesList.find((z) => String(z.id) === String(selectedZoneId))?.name || "",
      status: isActiveFilter === "1" ? "active" : isActiveFilter === "0" ? "inactive" : "",
      default: isDefaultFilter === "1" ? "default" : isDefaultFilter === "0" ? "not-default" : "",
      search: debouncedSearch,
    }),
    [zonesList, selectedZoneId, isActiveFilter, isDefaultFilter, debouncedSearch]
  );

  const csv = useCsvExport({
    filenameBase: "no-show-policies",
    columns: NO_SHOW_CSV_COLUMNS,
    fetchAll: fetchAllForExport,
    filenameFilters: csvFilenameFilters,
    mapRow: mapPolicyToCsvRow,
  });

  const getNextVersionName = () => {
    const versions = policies
      .map((p) => String(p?.name || ""))
      .map((name) => {
        const m = name.match(/version\s+(\d+)(?:\.(\d+))?/i);
        if (!m) return null;
        const major = parseInt(m[1], 10);
        const minor = m[2] ? parseInt(m[2], 10) : 0;
        if (Number.isNaN(major) || Number.isNaN(minor)) return null;
        return { major, minor, full: major * 100 + minor };
      })
      .filter(Boolean)
      .sort((a, b) => b.full - a.full);

    if (versions.length === 0) return "Version 1";
    const highest = versions[0];
    if (highest.minor === 0) return `Version ${highest.major}.01`;
    const nextMinor = highest.minor + 1;
    return `Version ${highest.major}.${nextMinor.toString().padStart(2, "0")}`;
  };

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
  } = useForm({
    defaultValues: {
      name: "",
      description: "",
      zoneId: "",
      effectiveFrom: dayjs(),
      effectiveTo: null,
      isActive: true,
      isDefault: true,
      enableForPickup: true,
      enableForDelivery: true,
      useUnifiedFee: true,
      feeType: "absolute",
      // Set from the chosen zone; "" until then (sent as null = the booking zone's currency).
      currency: "",
      pickupNoShowFee: "",
      deliveryNoShowFee: "",
      storageFeePerDay: "",
      percentageFee: "",
      graceMinutesOnSite: "",
      driverLateSLA: "",
      waiveFeeIfDriverLate: true,
      callsMinutes: "",
      smsMinutes: "",
      // Delivery Options section removed from UI
      waiverType: "absolute",
      absoluteWaiverAmount: "",
      percentageWaiverAmount: "",
      autoForgiveFirstNoShow: true,
      autoForgiveCount: "",
      autoForgivePeriod: "",
      requirePaymentAfterCap: true,
      perCustomerCap: "",
      capWindowDays: "",
    },
  });


  /** The policy's currency follows its zone. */
  const handleZonePicked = (zoneId) => {
    const apply = (code) => {
      if (code) setValue("currency", code, { shouldDirty: true });
    };
    const known = currencyCodeFromZone(
      zonesList.find((z) => String(z.id) === String(zoneId)),
      currencyUnitsList
    );
    if (known) {
      apply(known);
      return;
    }
    fetchZoneById(zoneId)
      .unwrap()
      .then((res) => apply(currencyCodeFromZone(unwrapZoneFromApiResponse(res), currencyUnitsList)))
      .catch(() => {});
  };

  /** Money in the currency of the zone chosen in the form. */
  const formValues = watch();
  const formSymbol = resolvePolicyCurrencySymbol({
    zone: zonesList.find((z) => String(z.id) === String(formValues.zoneId)),
    code: formValues.currency,
    currencyUnits: currencyUnitsList,
  });
  const formMoney = (amount) => formatPolicyMoney(amount, formSymbol, formValues.currency);
  const formConfig = modalOpen ? toPayload(formValues) : {};

  const columns = [
    {
      key: "name",
      header: "Policy",
      render: (row) => (
        <PolicyIdentity
          primary={row.name || `Policy #${row.id}`}
          secondary={row.zoneName || "No zone"}
        />
      ),
    },
    {
      key: "rules",
      header: "What the customer pays",
      width: 400,
      render: (row) => (
        <PolicyFeeSummary
          lines={noShowSummary(noShowConfigOf(row._rawPolicy), (amount) =>
            formatPolicyMoney(amount, row.currencySymbol, row.currency)
          )}
        />
      ),
    },
    {
      key: "isActive",
      header: "Status",
      width: 210,
      render: (row) => <PolicyStatus policy={row._rawPolicy} />,
    },
    {
      key: "updatedAt",
      header: "Updated",
      render: (row) => <PolicyMeta>{row.updatedAt || "—"}</PolicyMeta>,
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <DirectoryActions>
          <DirectoryActionView onClick={() => handleView(row)} />
          {canUpdate ? <DirectoryActionEdit onClick={() => handleEdit(row._rawPolicy || row)} /> : null}
          {canDelete ? <DirectoryActionDelete onClick={() => handleDelete(row._rawPolicy || row)} /> : null}
        </DirectoryActions>
      ),
    },
  ];

  // Prepare table data
  const policiesData = policies?.map((policy, index) => {
    const config = noShowConfigOf(policy);
    const zone =
      policy.zone ||
      zonesList.find((z) => String(z.id) === String(policy.zoneId)) ||
      null;
    const zoneName =
      zone?.name ||
      zoneOptions.find((z) => String(z.value) === String(policy.zoneId))?.label ||
      null;
    const currencyCode = config.currency || currencyCodeFromZone(zone, currencyUnitsList);
    const currencySymbol = resolvePolicyCurrencySymbol({
      zone,
      code: currencyCode,
      currencyUnits: currencyUnitsList,
    });
    return {
      id: policy.id,
      sl: (pagination.page - 1) * (pagination.limit || limit) + index + 1,
      name: policy.name,
      zoneId: policy.zoneId ?? null,
      zoneName,
      description: policy.description,
      isActive: policy.isActive,
      isDefault: policy.isDefault,
      type: policy.type,
      createdAt: policy.createdAt
        ? formatPolicyDate(policy.createdAt)
        : "N/A",
      updatedAt: policy.updatedAt
        ? formatPolicyDate(policy.updatedAt)
        : "N/A",
      // Enablement Settings
      enableForPickup: config.enableForPickup ?? false,
      enableForDelivery: config.enableForDelivery ?? false,
      useUnifiedFee: config.useUnifiedFee ?? false,
      // Fee Configuration
      feeType: config.feeType || "N/A",
      currency: config.currency || currencyCode || "",
      currencySymbol,
      pickupNoShowFee: config.pickupNoShowFee || "0.00",
      deliveryNoShowFee: config.deliveryNoShowFee || "0.00",
      storageFeePerDay: config.storageFeePerDay || "0.00",
      percentageFee: config.percentageFee || null,
      // Timing Settings
      graceMinutesOnSite: config.graceMinutesOnSite || 0,
      driverLateSLA: config.driverLateSLA || 0,
      waiveFeeIfDriverLate: config.waiveFeeIfDriverLate ?? true,
      callsMinutes: config.callsMinutes || 0,
      smsMinutes: config.smsMinutes || 0,
      // Delivery Options (removed)
      // Waiver Settings
      waiverType: config.waiverType || "N/A",
      absoluteWaiverAmount: config.absoluteWaiverAmount || null,
      percentageWaiverAmount: config.percentageWaiverAmount || null,
      // Auto Forgive Settings
      autoForgiveFirstNoShow: config.autoForgiveFirstNoShow ?? false,
      autoForgiveCount: config.autoForgiveCount || 0,
      autoForgivePeriod: config.autoForgivePeriod || null,
      // Cap Settings
      requirePaymentAfterCap: config.requirePaymentAfterCap ?? false,
      perCustomerCap: config.perCustomerCap || 0,
      capWindowDays: config.capWindowDays || null,
      // Keep original config for edit functionality
      noShowConfig: config,
      _rawPolicy: policy,
    };
  }) || [];

  const handleAdd = () => {
    setEditingPolicy(null);
    const nextVersionName = getNextVersionName();
    reset({
      name: nextVersionName,
      description: "",
      zoneId: "",
      effectiveFrom: dayjs(),
      effectiveTo: null,
      isActive: true,
      isDefault: true,
      enableForPickup: true,
      enableForDelivery: true,
      useUnifiedFee: true,
      feeType: "absolute",
      // Set from the chosen zone; "" until then (sent as null = the booking zone's currency).
      currency: "",
      pickupNoShowFee: "",
      deliveryNoShowFee: "",
      storageFeePerDay: "",
      percentageFee: "",
      graceMinutesOnSite: "",
      driverLateSLA: "",
      waiveFeeIfDriverLate: true,
      callsMinutes: "",
      smsMinutes: "",
      // Delivery Options section removed from UI
      waiverType: "absolute",
      absoluteWaiverAmount: "",
      percentageWaiverAmount: "",
      autoForgiveFirstNoShow: true,
      autoForgiveCount: "",
      autoForgivePeriod: "",
      requirePaymentAfterCap: true,
      perCustomerCap: "",
      capWindowDays: "",
    });
    setModalOpen(true);
  };

  // Expose add handler to parent via ref
  useEffect(() => {
    if (onAddButtonRef) {
      onAddButtonRef.current = handleAdd;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onAddButtonRef]);

  const handleEdit = (policy) => {
    setEditingPolicy(policy);
    const config = noShowConfigOf(policy);
    reset({
      name: policy.name || "",
      description: policy.description || "",
      zoneId: policy.zoneId ? String(policy.zoneId) : "",
      effectiveFrom: policy.effectiveFrom
        ? dayjs(policy.effectiveFrom)
        : (policy.createdAt ? dayjs(policy.createdAt) : dayjs()),
      effectiveTo: policy.effectiveTo
        ? dayjs(policy.effectiveTo)
        : (policy.expiry_date ? dayjs(policy.expiry_date) : null),
      isActive: policy.isActive ?? true,
      isDefault: policy.isDefault ?? true,
      enableForPickup: config.enableForPickup ?? true,
      enableForDelivery: config.enableForDelivery ?? true,
      useUnifiedFee: config.useUnifiedFee ?? true,
      feeType: config.feeType || "absolute",
      // The policy's own currency, else its zone's (shown read-only; it follows the zone).
      currency:
        config.currency ||
        currencyCodeFromZone(
          policy.zone || zonesList.find((z) => String(z.id) === String(policy.zoneId)),
          currencyUnitsList
        ) ||
        "",
      pickupNoShowFee: inputValue(config.pickupNoShowFee),
      deliveryNoShowFee: inputValue(config.deliveryNoShowFee),
      storageFeePerDay: inputValue(config.storageFeePerDay),
      percentageFee: inputValue(config.percentageFee),
      graceMinutesOnSite: inputValue(config.graceMinutesOnSite),
      driverLateSLA: inputValue(config.driverLateSLA),
      waiveFeeIfDriverLate: config.waiveFeeIfDriverLate ?? true,
      callsMinutes: inputValue(config.callsMinutes),
      smsMinutes: inputValue(config.smsMinutes),
      // Delivery Options section removed from UI
      waiverType: config.waiverType || "absolute",
      absoluteWaiverAmount: inputValue(config.absoluteWaiverAmount),
      percentageWaiverAmount: inputValue(config.percentageWaiverAmount),
      autoForgiveFirstNoShow: config.autoForgiveFirstNoShow ?? true,
      autoForgiveCount: inputValue(config.autoForgiveCount),
      autoForgivePeriod: inputValue(config.autoForgivePeriod),
      requirePaymentAfterCap: config.requirePaymentAfterCap ?? true,
      perCustomerCap: inputValue(config.perCustomerCap),
      capWindowDays: inputValue(config.capWindowDays),
    });
    setModalOpen(true);
  };

  const handleView = (row) => {
    const policy = row._rawPolicy || policies.find((p) => p.id === row.id);
    if (!policy) return;
    setViewingPolicy(policy);
    setViewModalOpen(true);
  };

  const handleCloseView = () => {
    setViewModalOpen(false);
    setViewingPolicy(null);
  };

  const handleDelete = (policy) => {
    setPolicyToDelete(policy);
    setDeleteConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!policyToDelete) return;

    try {
      await deleteNoShowPolicy(policyToDelete.id).unwrap();
      success("No-show policy deleted successfully!");
      setDeleteConfirmOpen(false);
      setPolicyToDelete(null);
      refetch();
    } catch (error) {
      console.error("Error deleting no-show policy:", error);
      showError(error?.data?.message || "Failed to delete no-show policy. Please try again.");
      setDeleteConfirmOpen(false);
      setPolicyToDelete(null);
    }
  };

  const handleCancelDelete = () => {
    setDeleteConfirmOpen(false);
    setPolicyToDelete(null);
  };

  const handleCloseOverlapModal = () => {
    setOverlapModalOpen(false);
    setPendingAddPayload(null);
    setOverlapZoneId(null);
    setOverlapTogglingId(null);
    setOverlapPolicyFetchAll(false);
  };

  const refetchOverlapPoliciesList = () => {
    if (overlapZoneId == null) return;
    fetchOverlapPolicies({
      zoneId: String(overlapZoneId),
      limit: 50,
      page: 1,
      ...(overlapPolicyFetchAll ? {} : { isActive: "1" }),
    });
  };

  const handleOverlapPolicyToggle = async (policy, nextActive) => {
    if (overlapTogglingId !== null) return;
    if (isPolicyConsideredActive(policy) === nextActive) return;
    setOverlapTogglingId(policy.id);
    try {
      await updateNoShowPolicy({
        id: policy.id,
        body: { isActive: nextActive },
      }).unwrap();
      success(
        nextActive
          ? "Policy activated"
          : "Policy deactivated. You can retry saving the new policy."
      );
      refetch();
      refetchOverlapPoliciesList();
    } catch (error) {
      console.error("Error updating overlapping no-show policy:", error);
      showError(
        error?.data?.message || "Failed to update policy status. Please try again."
      );
    } finally {
      setOverlapTogglingId(null);
    }
  };

  const handleRetryPendingAdd = async () => {
    if (!pendingAddPayload) return;
    try {
      await addNoShowPolicy(pendingAddPayload).unwrap();
      success("No-show policy added successfully!");
      handleCloseOverlapModal();
      setModalOpen(false);
      reset();
      setEditingPolicy(null);
      refetch();
    } catch (error) {
      console.error("Error retrying add no-show policy:", error);
      const status = error?.status ?? error?.data?.statusCode;
      const msg = String(error?.data?.message || error?.data?.error || "");
      if (status === 409 && /overlap/i.test(msg) && overlapZoneId != null) {
        showError(
          msg ||
            "Still overlapping — turn off Active for the policies listed below, then try again."
        );
        refetchOverlapPoliciesList();
      } else {
        showError(
          error?.data?.message ||
            "Failed to add no-show policy. Please try again."
        );
      }
    }
  };

  const onSubmit = async (data) => {
    let payload;
    try {
      payload = toPayload(data);

      if (editingPolicy) {
        await updateNoShowPolicy({ id: editingPolicy.id, body: payload }).unwrap();
        success("No-show policy updated successfully!");
      } else {
        await addNoShowPolicy(payload).unwrap();
        success("No-show policy added successfully!");
      }

      setModalOpen(false);
      reset();
      setEditingPolicy(null);
      refetch();
    } catch (error) {
      console.error("Error saving no-show policy:", error);
      const status = error?.status ?? error?.data?.statusCode;
      const msg = String(error?.data?.message || error?.data?.error || "");
      const isOverlapConflict =
        !editingPolicy &&
        status === 409 &&
        /overlap/i.test(msg) &&
        payload &&
        payload.zoneId != null;

      if (isOverlapConflict) {
        setPendingAddPayload(payload);
        setOverlapZoneId(payload.zoneId);
        setOverlapPolicyFetchAll(false);
        setOverlapModalOpen(true);
        fetchOverlapPolicies({
          zoneId: String(payload.zoneId),
          isActive: "1",
          limit: 50,
          page: 1,
        });
        return;
      }

      showError(
        error?.data?.message ||
          `Failed to ${editingPolicy ? "update" : "add"} no-show policy. Please try again.`
      );
    }
  };

  const handleClose = () => {
    setModalOpen(false);
    setEditingPolicy(null);
    reset();
  };

  const overlapPoliciesRaw = parsePoliciesListPayload(overlapPoliciesResponse);
  const overlapPoliciesList = overlapPolicyFetchAll
    ? overlapPoliciesRaw
    : overlapPoliciesRaw.filter(isPolicyConsideredActive);
  const overlapZoneLabel =
    overlapZoneId != null
      ? zoneOptions.find((z) => String(z.value) === String(overlapZoneId))?.label ||
        `Zone #${overlapZoneId}`
      : "";
  const viewingConfig = noShowConfigOf(viewingPolicy);
  const viewingZone =
    viewingPolicy?.zone ||
    zonesList.find((z) => String(z.id) === String(viewingPolicy?.zoneId)) ||
    null;
  const viewingZoneName =
    viewingZone?.name ||
    zoneOptions.find((z) => String(z.value) === String(viewingPolicy?.zoneId))?.label ||
    "—";
  const viewingCurrency = viewingConfig.currency || currencyCodeFromZone(viewingZone, currencyUnitsList);
  const viewingSymbol = resolvePolicyCurrencySymbol({
    zone: viewingZone,
    code: viewingCurrency,
    currencyUnits: currencyUnitsList,
  });
  const viewingMoney = (amount) => formatPolicyMoney(amount, viewingSymbol, viewingCurrency);

  if (isLoading) {
    return <Delay />;
  }

  return (
    <div>
      <DirectoryTableWrap
        toolbar={
          <DirectoryToolbar>
            <DirectorySearch
              id="no-show-policy-search"
              value={searchInput}
              onChange={setSearchInput}
              placeholder="Search policy name, description or zone…"
            />
            {showZoneFilter ? (
              <DirectoryToolSelect>
                <Select
                  aria-label="Filter by zone"
                  value={selectedZoneId}
                  onChange={setSelectedZoneId}
                  options={[{ value: "", label: "All zones" }, ...zoneOptions]}
                  placeholder="All zones"
                />
              </DirectoryToolSelect>
            ) : null}
            <DirectoryToolSelect>
              <Select
                aria-label="Status"
                value={isActiveFilter}
                onChange={setIsActiveFilter}
                options={[
                  { value: "", label: "All status" },
                  { value: "1", label: "Active" },
                  { value: "0", label: "Inactive" },
                ]}
                placeholder="All status"
              />
            </DirectoryToolSelect>
            <DirectoryToolSelect>
              <Select
                aria-label="Default"
                value={isDefaultFilter}
                onChange={setIsDefaultFilter}
                options={[
                  { value: "", label: "All default" },
                  { value: "1", label: "Default" },
                  { value: "0", label: "Not default" },
                ]}
                placeholder="All default"
              />
            </DirectoryToolSelect>
            <DirectoryToolbarEnd>
              {hasListFilters ? (
                <DirectoryClearButton
                  onClick={() => {
                    setIsActiveFilter("");
                    setIsDefaultFilter("");
                    setSelectedZoneId("");
                    setSearchInput("");
                    setDebouncedSearch("");
                    setPage(1);
                  }}
                />
              ) : null}
              {isFetching ? <span className="jd-field__hint">Refreshing…</span> : null}
              <DirectoryExportButton
                onClick={csv.run}
                loading={csv.isExporting}
                count={totalRows}
              />
            </DirectoryToolbarEnd>
          </DirectoryToolbar>
        }
        footer={
          <PaginationBar
            page={page}
            limit={limit}
            total={totalRows}
            onPageChange={(newPage) => {
              setPage(newPage);
            }}
            onLimitChange={(newPageSize) => {
              setLimit(newPageSize);
              setPage(1);
            }}
          />
        }
      >
        <Table
          columns={columns}
          rows={policiesData}
          rowKey={(row, i) => row.id ?? row.sl ?? i}
          empty={hasListFilters ? "No policies match these filters" : "No policies yet"}
          stickyLeft={1}
        />
      </DirectoryTableWrap>

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        title={editingPolicy ? "Edit no-show policy" : "Add no-show policy"}
        onClose={handleClose}
        size="xl"
        closeOnBackdrop={false}
        primaryLabel={isSubmitting ? "Saving…" : "Save"}
        secondaryLabel="Cancel"
        onPrimary={handleSubmit(onSubmit, showFirstFormError(showError))}
        primaryDisabled={Boolean(isSubmitting)}
      >
        <div className={styles.form}>
          <PolicyBasicsSection
            control={control}
            editing={editingPolicy}
            zoneOptions={zoneOptions}
            onZonePicked={handleZonePicked}
            currencyLabel={formValues.currency}
          />
          <PolicyFormSection
            title="No-show fee"
            description="Charged when the driver came at the booked time and nobody was there."
          >
            <PolicyFormGrid>
              <PolicySwitchField control={control} name="enableForPickup" label="Charge missed collections" />
              <PolicySwitchField control={control} name="enableForDelivery" label="Charge missed deliveries" />
            </PolicyFormGrid>
            {formValues.enableForPickup || formValues.enableForDelivery ? (
              <>
                <PolicyFormGrid>
                  <PolicySelectField
                    control={control}
                    name="feeType"
                    label="How the fee is worked out"
                    options={[
                      { value: "absolute", label: "Fixed amount" },
                      { value: "percentage", label: "Percentage of the order" },
                      { value: "both", label: "Fixed amount + percentage" },
                    ]}
                  />
                  {formValues.feeType !== "absolute" ? (
                    <PolicyNumberField control={control} name="percentageFee" label="Percentage of the order" unit="%" max={100} required />
                  ) : null}
                </PolicyFormGrid>
                {formValues.feeType !== "percentage" ? (
                  <>
                    <PolicySwitchField control={control} name="useUnifiedFee" label="Same fee for collection and delivery" />
                    <PolicyFormGrid>
                      <PolicyNumberField
                        control={control}
                        name="pickupNoShowFee"
                        label={formValues.useUnifiedFee ? "No-show fee" : "Missed collection fee"}
                        prefix={formSymbol}
                        required
                      />
                      {!formValues.useUnifiedFee ? (
                        <PolicyNumberField control={control} name="deliveryNoShowFee" label="Missed delivery fee" prefix={formSymbol} required />
                      ) : null}
                    </PolicyFormGrid>
                  </>
                ) : null}
              </>
            ) : null}
          </PolicyFormSection>

          <PolicyFormSection
            title="When it counts as a no-show"
            description="A customer is never charged for a visit we got wrong."
          >
            <PolicyFormGrid>
              <PolicyNumberField
                control={control}
                name="graceMinutesOnSite"
                label="Driver waits at the door"
                unit="minutes"
                hint="Counted from arrival, or from the booked time if the driver is early."
                whole
                required
              />
            </PolicyFormGrid>
            <PolicySwitchField
              control={control}
              name="waiveFeeIfDriverLate"
              label="No fee when our driver was late"
              hint="The customer can also reschedule for free."
            />
            {formValues.waiveFeeIfDriverLate ? (
              <PolicyFormGrid>
                <PolicyNumberField
                  control={control}
                  name="driverLateSLA"
                  label="Late means more than"
                  unit="minutes"
                  hint="After the booked time ends. 0 = any delay counts as late."
                  whole
                />
              </PolicyFormGrid>
            ) : null}
          </PolicyFormSection>

          <PolicyFormSection title="Free chances" description="Go easy on a customer who misses a visit once.">
            <PolicySwitchField control={control} name="autoForgiveFirstNoShow" label="Forgive the first no-shows" />
            {formValues.autoForgiveFirstNoShow ? (
              <PolicyFormGrid>
                <PolicyNumberField control={control} name="autoForgiveCount" label="How many are free" hint="Empty = 1." whole />
                <PolicyNumberField control={control} name="autoForgivePeriod" label="In a period of" unit="days" hint="Empty = 30 days." whole />
              </PolicyFormGrid>
            ) : null}
          </PolicyFormSection>

          <PolicyFormSection title="Repeat no-shows" description="What happens when the same customer keeps missing visits.">
            <PolicyFormGrid>
              <PolicyNumberField control={control} name="perCustomerCap" label="Limit per customer" unit="no-shows" hint="Empty or 0 = no limit." whole />
              <PolicyNumberField control={control} name="capWindowDays" label="In a period of" unit="days" hint="Empty = 90 days." whole />
            </PolicyFormGrid>
            <PolicySwitchField
              control={control}
              name="requirePaymentAfterCap"
              label="Always charge after the limit"
              hint="On = no more free chances. Off = no more fees after the limit."
            />
          </PolicyFormSection>

          <PolicyFormPreview
            summary={noShowSummary(formConfig, formMoney)}
            groups={noShowRules(formConfig, formMoney)}
          />
        </div>
      </Modal>

      <Modal
        open={overlapModalOpen}
        title={"ACTIVE NO-SHOW POLICY IN THIS ZONE"}
        onClose={handleCloseOverlapModal}
        size={"lg"}
        primaryLabel={isAdding ? "Saving…" : "Retry saving new policy"}
        secondaryLabel={"Close"}
        onPrimary={handleRetryPendingAdd}
        primaryDisabled={Boolean(isAdding)}

      >
        <div className="flex flex-col gap-3">
          <p style={{ margin: 0, color: "var(--muted)" }}>
            Another active no-show policy in{" "}
            <span style={{ margin: 0 }}>
              {overlapZoneLabel || "this zone"}
            </span>{" "}
            overlaps the dates you chose. Deactivate it below, then retry saving your new policy.
          </p>
          {overlapPoliciesLoading ? (
            <div>
              <span className="jd-field__hint">Loading…</span>
            </div>
          ) : overlapPoliciesList.length === 0 ? (
            <div className="flex flex-col gap-2">
              <p style={{ margin: 0, color: "var(--muted)" }}>
                {overlapPolicyFetchAll
                  ? "No policies were returned for this zone. Check the zone or try again later."
                  : "We could not list active policies for this zone. Load all policies for the zone below, then switch off Active on the overlapping policy."}
              </p>
              {!overlapPolicyFetchAll && overlapZoneId != null && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setOverlapPolicyFetchAll(true);
                    fetchOverlapPolicies({
                      zoneId: String(overlapZoneId),
                      limit: 50,
                      page: 1,
                    });
                  }}
                >
                  Load all policies in this zone
                </Button>
              )}
              {overlapPolicyFetchAll && overlapZoneId != null && (
                <Button variant="ghost" size="sm" onClick={refetchOverlapPoliciesList}>
                  Refresh list
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {overlapPoliciesList.map((policy) => {
                const from =
                  policy.effectiveFrom || policy.created_date || policy.createdAt;
                const to = policy.effectiveTo || policy.expiry_date || policy.expiryDate;
                const fromLabel = from ? formatPolicyDate(from) : "—";
                const toLabel = to ? formatPolicyDate(to) : "Open-ended";
                return (
                  <div>
                    <div>
                      <p style={{ margin: 0 }}>
                        {policy.name || `Policy #${policy.id}`}
                      </p>
                      <p style={{ margin: 0, color: "var(--muted)" }}>
                        ID {policy.id} · {fromLabel} → {toLabel}
                      </p>
                    </div>
                    <div>
                      <Toggle checked={isPolicyConsideredActive(policy)} onChange={(e) =>
                          handleOverlapPolicyToggle(policy, e.target.checked)} disabled={!canUpdate || overlapTogglingId !== null} />
                      <p style={{ margin: 0, color: "var(--muted)" }}>
                        {isPolicyConsideredActive(policy) ? "Active" : "Inactive"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={viewModalOpen}
        title="No-show policy"
        onClose={handleCloseView}
        size="lg"
        secondaryLabel="Close"
        primaryLabel="Edit"
        onPrimary={
          canUpdate
            ? () => {
                const policy = viewingPolicy;
                handleCloseView();
                handleEdit(policy);
              }
            : undefined
        }
      >
        {viewingPolicy ? (
          <PolicyView
            policy={viewingPolicy}
            zoneName={viewingZoneName}
            currencyLabel={viewingCurrency}
            summary={noShowSummary(viewingConfig, viewingMoney)}
            groups={noShowRules(viewingConfig, viewingMoney)}
          />
        ) : null}
      </Modal>

      <Modal
        open={deleteConfirmOpen}
        title="Delete no-show policy"
        description={`Are you sure you want to delete “${policyToDelete?.name || "this policy"}”? This cannot be undone.`}
        onClose={handleCancelDelete}
        size="sm"
        primaryLabel={isDeleting ? "Deleting…" : "Delete"}
        secondaryLabel="Cancel"
        onPrimary={handleConfirmDelete}
        primaryDisabled={isDeleting}
        danger
      />

    </div>
  );
}
