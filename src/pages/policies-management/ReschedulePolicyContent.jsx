import { useState, useEffect, useMemo, useCallback } from "react";
import { TbTrash } from "../../shared/icons/index";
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
  numberOr,
  rescheduleConfigOf,
  rescheduleRules,
  rescheduleSummary,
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
  useAddReschedulePolicyMutation,
  useGetReschedulePoliciesQuery,
  useLazyGetReschedulePoliciesQuery,
  useUpdateReschedulePolicyMutation,
  useDeleteReschedulePolicyMutation,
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
const RESCHEDULE_CSV_COLUMNS = [
  { header: "Policy ID", key: "id" },
  { header: "Name", value: (p) => p?.name || "" },
  { header: "Description", value: (p) => p?.description || "" },
  { header: "Zone", value: (p) => p?.zoneName || "" },
  { header: "Zone ID", value: (p) => p?.zoneId ?? "" },
  {
    header: "Currency",
    value: (p) => {
      const c = rescheduleConfigOf(p);
      return c.atPickupAbsoluteCurrency || c.atDeliveryAbsoluteCurrency || c.currency || "";
    },
  },
  {
    header: "Pickup reschedule fee",
    value: (p) => {
      const c = rescheduleConfigOf(p);
      return csvFormat.money(c.atPickupAbsoluteAmount ?? c.pickupRescheduleFee);
    },
  },
  { header: "Pickup %", value: (p) => rescheduleConfigOf(p).atPickupPercentage ?? "" },
  {
    header: "Pickup courtesy count",
    value: (p) => rescheduleConfigOf(p).atPickupCourtesyCount ?? "",
  },
  {
    header: "Pickup courtesy enabled",
    value: (p) => csvFormat.bool(rescheduleConfigOf(p).atPickupCourtesyCountEnabled),
  },
  {
    header: "Delivery reschedule fee",
    value: (p) => {
      const c = rescheduleConfigOf(p);
      return csvFormat.money(c.atDeliveryAbsoluteAmount ?? c.deliveryRescheduleFee);
    },
  },
  { header: "Delivery %", value: (p) => rescheduleConfigOf(p).atDeliveryPercentage ?? "" },
  {
    header: "Delivery courtesy count",
    value: (p) => rescheduleConfigOf(p).atDeliveryCourtesyCount ?? "",
  },
  {
    header: "Delivery courtesy enabled",
    value: (p) => csvFormat.bool(rescheduleConfigOf(p).atDeliveryCourtesyCountEnabled),
  },
  { header: "Courtesy window (days)", value: (p) => rescheduleConfigOf(p).courtesyWindowDays ?? "" },
  {
    header: "Courtesy cap",
    value: (p) => csvFormat.money(rescheduleConfigOf(p).courtesyCapAmount),
  },
  { header: "Courtesy count", value: (p) => rescheduleConfigOf(p).courtesyCount ?? "" },
  {
    header: "Customer leniency",
    value: (p) => csvFormat.bool(rescheduleConfigOf(p).customerLeniencyEnabled),
  },
  { header: "Active", value: (p) => csvFormat.bool(p?.isActive) },
  { header: "Default", value: (p) => csvFormat.bool(p?.isDefault) },
  { header: "Effective from", value: (p) => csvFormat.date(p?.effectiveFrom) },
  { header: "Effective to", value: (p) => csvFormat.date(p?.effectiveTo) },
  { header: "Created", value: (p) => csvFormat.dateTime(p?.createdAt) },
  { header: "Updated", value: (p) => csvFormat.dateTime(p?.updatedAt) },
];

/** What the form saves. */
function toPayload(data) {
  const currency = data.currency || null;
  return {
    ...policyBasicsPayload(data),
    atPickupAbsoluteCurrency: currency,
    atPickupAbsoluteAmount: numberOr(data.atPickupAbsoluteAmount, null),
    atPickupPercentage: numberOr(data.atPickupPercentage, null),
    atPickupCourtesyCount: numberOr(data.atPickupCourtesyCount, 1),
    atPickupCourtesyCountEnabled: Boolean(data.atPickupCourtesyCountEnabled),
    atDeliveryAbsoluteCurrency: currency,
    atDeliveryAbsoluteAmount: numberOr(data.atDeliveryAbsoluteAmount, null),
    atDeliveryPercentage: numberOr(data.atDeliveryPercentage, null),
    atDeliveryCourtesyCount: numberOr(data.atDeliveryCourtesyCount, 1),
    atDeliveryCourtesyCountEnabled: Boolean(data.atDeliveryCourtesyCountEnabled),
    courtesyWindowDays: numberOr(data.courtesyWindowDays, 30),
    courtesyCapAmount: numberOr(data.courtesyCapAmount, 0),
    courtesyCount: numberOr(data.courtesyCount, 1),
    customerLeniencyEnabled: Boolean(data.customerLeniencyEnabled),
  };
}

export default function ReschedulePolicyContent({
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
    useGetReschedulePoliciesQuery(filterParams);
  const [addReschedulePolicy, { isLoading: isAdding }] =
    useAddReschedulePolicyMutation();
  const [updateReschedulePolicy, { isLoading: isUpdating }] =
    useUpdateReschedulePolicyMutation();
  const [deleteReschedulePolicy, { isLoading: isDeleting }] =
    useDeleteReschedulePolicyMutation();
  const [fetchZoneById] = useLazyGetZoneByIdQuery();
  const [fetchOverlapPolicies, { data: overlapPoliciesResponse, isFetching: overlapPoliciesLoading }] =
    useLazyGetReschedulePoliciesQuery();
  const [fetchPoliciesForExport] = useLazyGetReschedulePoliciesQuery();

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
    filenameBase: "reschedule-policies",
    columns: RESCHEDULE_CSV_COLUMNS,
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

  const rescheduleFormDefaults = {
    name: "",
    description: "",
    zoneId: "",
    effectiveFrom: dayjs(),
    effectiveTo: null,
    isActive: true,
    isDefault: false,
    // Set from the chosen zone; "" until then (sent as null = the booking zone's currency).
    currency: "",
    atPickupAbsoluteAmount: "",
    atPickupPercentage: "",
    atPickupCourtesyCount: 1,
    atPickupCourtesyCountEnabled: true,
    atDeliveryAbsoluteAmount: "",
    atDeliveryPercentage: "",
    atDeliveryCourtesyCount: 1,
    atDeliveryCourtesyCountEnabled: true,
    courtesyWindowDays: 30,
    courtesyCapAmount: 15,
    courtesyCount: 1,
    customerLeniencyEnabled: true,
  };

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
  } = useForm({
    defaultValues: rescheduleFormDefaults,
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
          lines={rescheduleSummary(rescheduleConfigOf(row._rawPolicy), (amount) =>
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
          {canUpdate ? <DirectoryActionEdit onClick={() => handleEdit(row)} /> : null}
          {canDelete ? <DirectoryActionDelete onClick={() => handleDelete(row)} /> : null}
        </DirectoryActions>
      ),
    },
  ];

  const policiesData =
    policies?.map((policy, index) => {
      const config = rescheduleConfigOf(policy);
      const pickupFee =
        config.atPickupAbsoluteAmount ?? config.pickupRescheduleFee ?? 0;
      const deliveryFee =
        config.atDeliveryAbsoluteAmount ?? config.deliveryRescheduleFee ?? 0;
      const feeType =
        config.atPickupPercentage != null && config.atPickupPercentage !== "" ||
        config.atDeliveryPercentage != null && config.atDeliveryPercentage !== ""
          ? "percentage"
          : "absolute";
      const zone =
        policy.zone ||
        zonesList.find((z) => String(z.id) === String(policy.zoneId)) ||
        null;
      const zoneName =
        zone?.name ||
        zoneOptions.find((z) => String(z.value) === String(policy.zoneId))?.label ||
        null;
      // The policy's own currency, else its zone's (NULL in the policy = the zone's).
      const currency =
        config.atPickupAbsoluteCurrency ||
        config.atDeliveryAbsoluteCurrency ||
        config.currency ||
        currencyCodeFromZone(zone, currencyUnitsList) ||
        "";
      const currencySymbol = resolvePolicyCurrencySymbol({
        zone,
        code: currency,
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
        enableForPickup: config.atPickupCourtesyCountEnabled ?? false,
        enableForDelivery: config.atDeliveryCourtesyCountEnabled ?? false,
        feeType,
        currency,
        currencySymbol,
        pickupRescheduleFee: pickupFee,
        deliveryRescheduleFee: deliveryFee,
        atPickupAbsoluteAmount: config.atPickupAbsoluteAmount ?? "",
        atPickupPercentage: config.atPickupPercentage ?? "",
        atDeliveryAbsoluteAmount: config.atDeliveryAbsoluteAmount ?? "",
        atDeliveryPercentage: config.atDeliveryPercentage ?? "",
        courtesyWindowDays: config.courtesyWindowDays ?? 0,
        courtesyCapAmount: config.courtesyCapAmount ?? "",
        courtesyCount: config.courtesyCount ?? 0,
        customerLeniencyEnabled: config.customerLeniencyEnabled ?? false,
        maxRescheduleCount: config.courtesyCount ?? 0,
        createdAt: formatPolicyDate(policy.createdAt),
        updatedAt: formatPolicyDate(policy.updatedAt),
        reschedulePolicyConfig: config,
        _rawPolicy: policy,
      };
    }) || [];

  const handleAdd = () => {
    setEditingPolicy(null);
    const nextVersionName = getNextVersionName();
    reset({ ...rescheduleFormDefaults, name: nextVersionName, zoneId: "" });
    setModalOpen(true);
  };

  useEffect(() => {
    if (onAddButtonRef) {
      onAddButtonRef.current = handleAdd;
    }
  });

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

  const handleEdit = (row) => {
    const policy = row._rawPolicy || policies.find((p) => p.id === row.id) || row;
    setEditingPolicy(policy);
    const config = rescheduleConfigOf(policy);
    const policyZone =
      policy.zone || zonesList.find((z) => String(z.id) === String(policy.zoneId)) || null;
    // The policy's own currency, else its zone's (shown read-only; it follows the zone).
    const selectedCurrency =
      config.atPickupAbsoluteCurrency ||
      config.atDeliveryAbsoluteCurrency ||
      config.currency ||
      currencyCodeFromZone(policyZone, currencyUnitsList) ||
      "";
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
      isDefault: policy.isDefault ?? false,
      currency: selectedCurrency,
      atPickupAbsoluteAmount:
        inputValue(config.atPickupAbsoluteAmount),
      atPickupPercentage:
        inputValue(config.atPickupPercentage),
      atPickupCourtesyCount: config.atPickupCourtesyCount ?? 1,
      atPickupCourtesyCountEnabled: config.atPickupCourtesyCountEnabled ?? true,
      atDeliveryAbsoluteAmount:
        inputValue(config.atDeliveryAbsoluteAmount),
      atDeliveryPercentage:
        inputValue(config.atDeliveryPercentage),
      atDeliveryCourtesyCount: config.atDeliveryCourtesyCount ?? 1,
      atDeliveryCourtesyCountEnabled: config.atDeliveryCourtesyCountEnabled ?? true,
      courtesyWindowDays: config.courtesyWindowDays ?? 30,
      courtesyCapAmount: config.courtesyCapAmount ?? 15,
      courtesyCount: config.courtesyCount ?? 1,
      customerLeniencyEnabled: config.customerLeniencyEnabled ?? true,
    });
    setModalOpen(true);
  };

  const handleDelete = (policy) => {
    setPolicyToDelete(policy);
    setDeleteConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!policyToDelete) return;

    try {
      await deleteReschedulePolicy(policyToDelete.id).unwrap();
      success("Reschedule policy deleted successfully!");
      setDeleteConfirmOpen(false);
      setPolicyToDelete(null);
      refetch();
    } catch (error) {
      console.error("Error deleting reschedule policy:", error);
      showError(
        error?.data?.message ||
          "Failed to delete reschedule policy. Please try again."
      );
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
      await updateReschedulePolicy({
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
      console.error("Error updating overlapping reschedule policy:", error);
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
      await addReschedulePolicy(pendingAddPayload).unwrap();
      success("Reschedule policy added successfully!");
      handleCloseOverlapModal();
      setModalOpen(false);
      reset();
      setEditingPolicy(null);
      refetch();
    } catch (error) {
      console.error("Error retrying add reschedule policy:", error);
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
            "Failed to add reschedule policy. Please try again."
        );
      }
    }
  };

  const onSubmit = async (data) => {
    let payload;
    try {
      payload = toPayload(data);

      if (editingPolicy) {
        await updateReschedulePolicy({
          id: editingPolicy.id,
          body: payload,
        }).unwrap();
        success("Reschedule policy updated successfully!");
      } else {
        await addReschedulePolicy(payload).unwrap();
        success("Reschedule policy added successfully!");
      }

      setModalOpen(false);
      reset();
      setEditingPolicy(null);
      refetch();
    } catch (error) {
      console.error("Error saving reschedule policy:", error);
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
          `Failed to ${
            editingPolicy ? "update" : "add"
          } reschedule policy. Please try again.`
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
  const viewingConfig =
    rescheduleConfigOf(viewingPolicy);
  const viewingZone =
    viewingPolicy?.zone ||
    zonesList.find((z) => String(z.id) === String(viewingPolicy?.zoneId)) ||
    null;
  const viewingZoneName =
    viewingZone?.name ||
    zoneOptions.find((z) => String(z.value) === String(viewingPolicy?.zoneId))?.label ||
    "—";
  const viewingCurrency =
    viewingConfig.atPickupAbsoluteCurrency ||
    viewingConfig.currency ||
    currencyCodeFromZone(viewingZone, currencyUnitsList);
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
      <div>
        <DirectoryTableWrap
          toolbar={
            <DirectoryToolbar>
              <DirectorySearch
                id="reschedule-policy-search"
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
              onPageChange={(newPage) => setPage(newPage)}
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
      </div>

      <Modal
        open={modalOpen}
        title={editingPolicy ? "Edit reschedule policy" : "Add reschedule policy"}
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
            title="Before collection"
            description="The customer moves the collection or delivery before we have collected."
          >
            <PolicySwitchField
              control={control}
              name="atPickupCourtesyCountEnabled"
              label="Give free changes first"
            />
            <PolicyFormGrid>
              {formValues.atPickupCourtesyCountEnabled ? (
                <PolicyNumberField control={control} name="atPickupCourtesyCount" label="How many are free" hint="Per customer, in the period below." min={1} whole required />
              ) : null}
              <PolicyNumberField control={control} name="atPickupAbsoluteAmount" label="Fee" prefix={formSymbol} hint="Empty or 0 = no fixed fee." />
              <PolicyNumberField control={control} name="atPickupPercentage" label="Or a percentage of the order" unit="%" max={100} hint="When both are set, the higher one is charged." />
            </PolicyFormGrid>
          </PolicyFormSection>

          <PolicyFormSection
            title="After collection"
            description="We already have the laundry, so only the delivery time can move."
          >
            <PolicySwitchField
              control={control}
              name="atDeliveryCourtesyCountEnabled"
              label="Give free changes first"
            />
            <PolicyFormGrid>
              {formValues.atDeliveryCourtesyCountEnabled ? (
                <PolicyNumberField control={control} name="atDeliveryCourtesyCount" label="How many are free" hint="Per customer, in the period below." min={1} whole required />
              ) : null}
              <PolicyNumberField control={control} name="atDeliveryAbsoluteAmount" label="Fee" prefix={formSymbol} hint="Empty or 0 = no fixed fee." />
              <PolicyNumberField control={control} name="atDeliveryPercentage" label="Or a percentage of the order" unit="%" max={100} hint="When both are set, the higher one is charged." />
            </PolicyFormGrid>
          </PolicyFormSection>

          <PolicyFormSection title="Period and goodwill">
            <PolicyFormGrid>
              <PolicyNumberField control={control} name="courtesyWindowDays" label="Period for counting changes" unit="days" hint="Used for the free changes above too." min={1} whole required />
            </PolicyFormGrid>
            <PolicySwitchField
              control={control}
              name="customerLeniencyEnabled"
              label="Lower fee for occasional changes"
              hint="Limits the fee for a customer who rarely changes the time."
            />
            {formValues.customerLeniencyEnabled ? (
              <PolicyFormGrid>
                <PolicyNumberField control={control} name="courtesyCapAmount" label="Fee is at most" prefix={formSymbol} hint="Empty or 0 = the normal fee applies." />
                <PolicyNumberField control={control} name="courtesyCount" label="For the first" unit="changes" min={1} whole required />
              </PolicyFormGrid>
            ) : null}
          </PolicyFormSection>

          <PolicyFormPreview
            summary={rescheduleSummary(formConfig, formMoney)}
            groups={rescheduleRules(formConfig, formMoney)}
          />
        </div>
      </Modal>

      <Modal
        open={overlapModalOpen}
        title={"ACTIVE RESCHEDULE POLICY IN THIS ZONE"}
        onClose={handleCloseOverlapModal}
        size={"lg"}
        primaryLabel={isAdding ? "Saving…" : "Retry saving new policy"}
        secondaryLabel={"Close"}
        onPrimary={handleRetryPendingAdd}
        primaryDisabled={Boolean(isAdding)}

      >
        <div className="flex flex-col gap-3">
          <p style={{ margin: 0, color: "var(--muted)" }}>
            Another active reschedule policy in{" "}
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
        title="Reschedule policy"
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
            summary={rescheduleSummary(viewingConfig, viewingMoney)}
            groups={rescheduleRules(viewingConfig, viewingMoney)}
          />
        ) : null}
      </Modal>

      <Modal
        open={deleteConfirmOpen}
        title="Delete reschedule policy"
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
