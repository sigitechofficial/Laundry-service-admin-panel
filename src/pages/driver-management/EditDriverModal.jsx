import { useEffect, useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { Field, Input, Modal, Select } from "../../design-system";
import { numericPhoneKeyDown } from "../../utilities/customerPhone";
import useToaster from "../../components/ui/Toaster";
import {
  useGetShopsDataQuery,
  useUpdateDriverMutation,
  useGetDriverCapabilitiesQuery,
  useSetDriverCapabilitiesMutation,
} from "../../store/services/api";
import StaffPermissions from "./StaffPermissions";
import {
  DRIVER_ROLE_ID,
  MANAGER_ROLE_ID,
  PERMISSION_KEYS,
  defaultPermissions,
  permissionsPayload,
} from "./staffPermissionRules";

const ROLE_OPTIONS = [
  { value: DRIVER_ROLE_ID, label: "Laundry Shop Driver" },
  { value: MANAGER_ROLE_ID, label: "Laundry Shop Manager" },
];

const COUNTRY_OPTIONS = [
  { value: "+44", label: "+44" },
  { value: "+1", label: "+1" },
  { value: "+91", label: "+91" },
  { value: "+92", label: "+92" },
  { value: "+966", label: "+966" },
  { value: "+971", label: "+971" },
];

const editDriverSchema = yup.object().shape({
  laundaryShopId: yup.string(),
  firstName: yup.string().required("First name is required").min(2, "First name must be at least 2 characters"),
  lastName: yup.string().required("Last name is required").min(2, "Last name must be at least 2 characters"),
  email: yup.string().required("Email is required").email("Please enter a valid email address"),
  phoneNumber: yup.string().required("Phone number is required"),
  countryCode: yup.string().required("Country code is required"),
});

const defaultValues = {
  laundaryShopId: "",
  firstName: "",
  lastName: "",
  email: "",
  countryCode: "+44",
  phoneNumber: "",
};

export default function EditDriverModal({ open, onClose, driverData, onDriverUpdated }) {
  const { success, error } = useToaster();
  const { data: shopsResponse, isLoading: shopsLoading } = useGetShopsDataQuery();
  const shops = useMemo(
    () => shopsResponse?.data?.AllShopsData || [],
    [shopsResponse?.data?.AllShopsData]
  );

  const shopOptions = useMemo(() => {
    if (!Array.isArray(shops) || shops.length === 0) return [];
    return shops
      .map((shop) => ({
        value: String(shop.id),
        label: shop.shopName || "Unknown Shop",
      }))
      .filter((shop) => shop.value && shop.value !== "undefined");
  }, [shops]);

  const [updateDriver, { isLoading: isUpdatingDriver }] = useUpdateDriverMutation();
  const [setDriverCapabilities, { isLoading: isSavingPermissions }] = useSetDriverCapabilitiesMutation();
  const staffId = driverData?.id;
  const { data: capsResponse, isFetching: capsLoading } = useGetDriverCapabilitiesQuery(staffId, {
    skip: !open || !staffId,
  });
  const savedCaps = capsResponse?.data;
  const savedRoleId = savedCaps?.roleId != null ? String(savedCaps.roleId) : null;
  const [roleId, setRoleId] = useState(DRIVER_ROLE_ID);
  const [permissions, setPermissions] = useState(() => defaultPermissions(DRIVER_ROLE_ID));

  // The staff member's role and what they can do now (role limit + saved switches).
  useEffect(() => {
    if (!open || !savedCaps) return;
    setRoleId(savedRoleId || DRIVER_ROLE_ID);
    setPermissions(
      Object.fromEntries(PERMISSION_KEYS.map((k) => [k, savedCaps.effective?.[k] === true]))
    );
  }, [open, savedCaps, savedRoleId]);

  const changeRole = (next) => {
    setRoleId(next);
    // Back to their saved role: their saved switches; a new role starts from its usual ones.
    if (next === savedRoleId && savedCaps) {
      setPermissions(
        Object.fromEntries(PERMISSION_KEYS.map((k) => [k, savedCaps.effective?.[k] === true]))
      );
    } else {
      setPermissions(defaultPermissions(next));
    }
  };

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(editDriverSchema),
    defaultValues,
    mode: "onChange",
  });

  useEffect(() => {
    if (driverData && open) {
      let phone = driverData.phoneNum || driverData.phone || "";
      let code = driverData.countryCode || "+44";

      if (!driverData.countryCode && phone) {
        const matchedCode = ["+971", "+966", "+44", "+92", "+91", "+1"].find((c) => phone.startsWith(c));
        if (matchedCode) {
          code = matchedCode;
          phone = phone.replace(matchedCode, "").trim();
        }
      } else if (phone && code && phone.startsWith(code)) {
        phone = phone.replace(code, "").trim();
      }

      reset({
        laundaryShopId:
          driverData.laundaryShopId ||
          driverData.shopId ||
          (driverData.classifiedAsId ? String(driverData.classifiedAsId) : ""),
        firstName: driverData.firstName || "",
        lastName: driverData.lastName || "",
        email: driverData.email || "",
        countryCode: code,
        phoneNumber: phone,
      });
    } else if (!driverData && open) {
      reset(defaultValues);
    }
  }, [driverData, open, reset]);

  const handleClose = () => {
    reset(defaultValues);
    onClose();
  };

  const onSubmit = async (data) => {
    try {
      const body = {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phoneNum: data.phoneNumber,
        countryCode: data.countryCode,
        laundaryShopId: data.laundaryShopId,
        ...(savedRoleId && roleId !== savedRoleId ? { roleId: Number(roleId) } : {}),
      };

      const res = await updateDriver({
        id: driverData.id,
        body,
      }).unwrap();

      if (res?.status === "1" && savedCaps) {
        try {
          await setDriverCapabilities({
            id: driverData.id,
            capabilities: permissionsPayload(roleId, permissions),
          }).unwrap();
        } catch (permErr) {
          error(
            `Details saved, but permissions were not: ${
              permErr?.data?.message || permErr?.message || "please try again"
            }`
          );
          onDriverUpdated?.();
          return;
        }
      }

      if (res?.status === "1") {
        success(res?.message || "Driver updated successfully!");
        handleClose();
        onDriverUpdated?.();
      } else {
        error(res?.message || "Something went wrong");
      }
    } catch (err) {
      error(err?.data?.message || err?.data?.error || err?.message || "Failed to update driver");
    }
  };

  return (
    <Modal
      open={open}
      title={roleId === MANAGER_ROLE_ID ? "Update manager" : "Update driver detail"}
      onClose={handleClose}
      secondaryLabel="Cancel"
      primaryLabel={isUpdatingDriver || isSavingPermissions ? "Updating…" : "Update"}
      onPrimary={() => {
        if (isUpdatingDriver || isSavingPermissions) return;
        handleSubmit(onSubmit)();
      }}
    >
      <div key={driverData?.id || "new"} style={{ display: "grid", gap: 16 }}>
        <Controller
          name="laundaryShopId"
          control={control}
          render={({ field }) => (
            <Field label="Shop name" error={errors.laundaryShopId?.message}>
              <Select
                aria-label="Shop name"
                value={field.value}
                onChange={field.onChange}
                options={shopOptions}
                placeholder="Select shop"
                disabled={shopsLoading}
              />
            </Field>
          )}
        />
        <Field label="Role">
          <Select
            aria-label="Role"
            value={roleId}
            onChange={changeRole}
            options={ROLE_OPTIONS}
            disabled={!savedCaps}
          />
        </Field>
        <Controller
          name="firstName"
          control={control}
          render={({ field }) => (
            <Field label="First name" error={errors.firstName?.message} htmlFor="edit-driver-first-name">
              <Input id="edit-driver-first-name" {...field} placeholder="Enter first name" error={!!errors.firstName} />
            </Field>
          )}
        />
        <Controller
          name="lastName"
          control={control}
          render={({ field }) => (
            <Field label="Last name" error={errors.lastName?.message} htmlFor="edit-driver-last-name">
              <Input id="edit-driver-last-name" {...field} placeholder="Enter last name" error={!!errors.lastName} />
            </Field>
          )}
        />
        <Controller
          name="email"
          control={control}
          render={({ field }) => (
            <Field label="Email" error={errors.email?.message} htmlFor="edit-driver-email">
              <Input id="edit-driver-email" type="email" {...field} placeholder="Enter email address" error={!!errors.email} />
            </Field>
          )}
        />
        <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: 12 }}>
          <Controller
            name="countryCode"
            control={control}
            render={({ field }) => (
              <Field label="Code" error={errors.countryCode?.message}>
                <Select aria-label="Country code" value={field.value} onChange={field.onChange} options={COUNTRY_OPTIONS} />
              </Field>
            )}
          />
          <Controller
            name="phoneNumber"
            control={control}
            render={({ field }) => (
              <Field label="Phone number" error={errors.phoneNumber?.message} htmlFor="edit-driver-phone">
                <Input id="edit-driver-phone" {...field} placeholder="Phone number" onKeyDown={numericPhoneKeyDown} error={!!errors.phoneNumber} />
              </Field>
            )}
          />
        </div>
        <StaffPermissions
          roleId={roleId}
          value={permissions}
          onChange={setPermissions}
          loading={capsLoading && !savedCaps}
        />
      </div>
    </Modal>
  );
}
