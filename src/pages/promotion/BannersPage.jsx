import { useEffect, useMemo, useState, useCallback } from "react";
import dayjs from "dayjs";
import {
  TbFileDescription,
  TbPhoto,
  TbTag,
  TbTarget,
  TbMapPin,
  TbCalendarEvent,
  TbUpload,
  TbX,
  TbDeviceMobile,
  TbWorld,
  TbDevices,
} from "react-icons/tb";
import {
  Button,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Table,
} from "../../design-system";
import { PaginationBar, Toggle } from "../misc-kit";
import { useAccess } from "../../utilities/useAccess";
import { isOneZoneStaff } from "../../utilities/authStorage";
import useToaster from "../../components/ui/Toaster";
import {
  IMAGE_UPLOAD_ACCEPT,
  acceptImageFile,
  validateImageFile,
} from "../../utilities/imageUploadPolicy";
import { getApiErrorMessage } from "../../store/services/apiErrors";
import {
  useCreateBannerMutation,
  useDeleteBannerMutation,
  useGetAllBannersQuery,
  useGetAllServicesQuery,
  useGetAllZonesQuery,
  useGetCategoriesQuery,
  useGetSubCategoriesQuery,
  useGetPromotionsQuery,
  useUpdateBannerMutation,
} from "../../store/services/api";
import { formatDate, formatMoney, joinMediaUrl, resolveCurrencySymbol, sharedZoneCurrency } from "../../utilities/formatters";
import ZoneMultiSelect from "./ZoneMultiSelect";
import {
  DirectoryActionDelete,
  DirectoryActionEdit,
  DirectoryActions,
  DirectoryActionView,
  DirectoryIdentity,
  DirectoryMetrics,
  DirectoryStatusPill,
  DirectoryTableWrap,
  DirectoryViewModal,
} from "../directory-table/directoryTable";
import { joinMeta } from "../directory-table/directoryTableUtils";

const OFFER_TYPES = [
  { value: "percentage", label: "Percentage (% off)" },
  { value: "flat", label: "Flat Amount (off)" },
  { value: "free_delivery", label: "Free Delivery" },
];

const TARGET_TYPES = [
  { value: "global", label: "Global (All Services)" },
  { value: "service", label: "Specific Service" },
  { value: "category", label: "Specific Category" },
  { value: "sub_category", label: "Specific Sub-Category" },
];

/** Where a banner shows. `bannerImage` is the mobile image, `webImage` the website one. */
const PLACEMENTS = [
  { value: "mobile", label: "Mobile app", icon: TbDeviceMobile },
  { value: "web", label: "Website", icon: TbWorld },
  { value: "both", label: "Both", icon: TbDevices },
];

/**
 * Upload sizes. Mobile matches the app's home "Current offers" slide (full width × 152pt,
 * about 2.25:1, title and badge drawn over the left side). Website is a wide strip under the hero.
 */
const IMAGE_SPECS = {
  mobile: {
    label: "Mobile app image",
    size: "1080 × 480 px",
    ratioLabel: "9:4 (2.25:1)",
    aspect: 1080 / 480,
    note: "Keep the left half calm: the app draws the title and badge there.",
  },
  web: {
    label: "Website image",
    size: "1920 × 640 px",
    ratioLabel: "3:1",
    aspect: 1920 / 640,
    note: "Home page strip under the hero; the site draws the title and badge on the left. Phones show the same 3:1 shape.",
  },
};

function placementLabel(value) {
  return PLACEMENTS.find((p) => p.value === value)?.label ?? "Mobile app";
}

function placementHas(placement, platform) {
  const p = placement || "mobile";
  return p === "both" || p === platform;
}

const initialForm = () => ({
  title: "",
  description: "",
  placement: "mobile",
  bannerImage: null,
  webImage: null,
  offerType: "percentage",
  discountValue: "",
  maxDiscountCap: "",
  targetType: "global",
  targetServiceId: "",
  targetCategoryId: "",
  targetSubCategoryId: "",
  zoneMode: "all",
  zoneIds: [],
  startDate: "",
  endDate: "",
  displayOrder: "1",
  showOnHome: true,
  isActive: true,
  promotionId: "",
});

function extractList(response, ...keys) {
  const root = response?.data ?? response;
  for (const k of keys) {
    if (Array.isArray(root?.[k])) return root[k];
  }
  if (Array.isArray(root)) return root;
  return [];
}

function extractBanners(response) {
  const banners = response?.data?.banners ?? [];
  const total =
    response?.meta?.pagination?.total ??
    response?.data?.meta?.pagination?.total ??
    response?.data?.total ??
    banners.length;
  return { banners: Array.isArray(banners) ? banners : [], total: Number(total) || 0 };
}

function parseZoneIds(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(Number).filter(Boolean);
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        return JSON.parse(trimmed).map(Number).filter(Boolean);
      } catch {
        /* fall through */
      }
    }
    return trimmed.split(",").map((s) => Number(s.trim())).filter(Boolean);
  }
  return [];
}

function resolveBannerImageUrl(path) {
  return joinMediaUrl(path) || null;
}

function targetLabel(banner) {
  const t = banner.targetType;
  if (t === "global") return "Global";
  if (t === "service") return `Service #${banner.targetId ?? "—"}`;
  if (t === "category") return `Category #${banner.targetId ?? "—"}`;
  if (t === "sub_category") return `Sub-Cat #${banner.targetId ?? "—"}`;
  return "—";
}

function symbolForBanner(banner, zones = []) {
  const direct = resolveCurrencySymbol(banner);
  if (direct) return direct;
  const zoneIds = parseZoneIds(banner.zoneIds);
  const pool = zoneIds.length
    ? zones.filter((z) => zoneIds.some((id) => String(z.id) === String(id)))
    : zones;
  return sharedZoneCurrency(pool).symbol;
}

function offerDisplay(banner, zones = []) {
  if (banner.offerType === "free_delivery") return "Free Delivery";
  if (banner.offerType === "percentage") return `${banner.discountValue ?? "—"}%`;
  const formatted = formatMoney(
    banner.discountValue,
    symbolForBanner(banner, zones),
    banner.currency ?? banner.currencyCode
  );
  return formatted === "—" ? "—" : `${formatted} off`;
}

function offerTypeLabel(type) {
  if (type === "percentage") return "Percentage";
  if (type === "flat") return "Flat Amount";
  if (type === "free_delivery") return "Free Delivery";
  return type ?? "—";
}

function rowFromBanner(b, idx, zones = []) {
  const zoneIds = parseZoneIds(b.zoneIds);
  return {
    id: b.id ?? b._id ?? idx,
    _raw: b,
    title: b.title ?? "—",
    offerDisplay: offerDisplay(b, zones),
    offerTypeLabel: offerTypeLabel(b.offerType),
    targetDisplay: targetLabel(b),
    placementDisplay: placementLabel(b.placement),
    zonesDisplay: !zoneIds.length ? "All Zones" : `${zoneIds.length} zone(s)`,
    startDate: formatDate(b.startDate),
    endDate: formatDate(b.endDate),
    startDateRaw: b.startDate,
    endDateRaw: b.endDate,
    isActive: b.isActive,
  };
}

function BannerImageField({ spec, value, onChange, error }) {
  const { error: toastError } = useToaster();
  const preview = useMemo(
    () => (value instanceof File ? URL.createObjectURL(value) : typeof value === "string" ? value : null),
    [value]
  );
  useEffect(
    () => () => {
      if (value instanceof File && preview) URL.revokeObjectURL(preview);
    },
    [value, preview]
  );
  const [natural, setNatural] = useState(null);
  useEffect(() => setNatural(null), [preview]);
  const fileName = value instanceof File ? value.name : null;
  const ratioOff =
    natural && Math.abs(natural.w / natural.h - spec.aspect) / spec.aspect > 0.05;

  return (
    <Field label={spec.label} error={error}>
      <p style={{ margin: "0 0 8px", fontSize: 12, color: "#4b5563" }}>
        <strong style={{ color: "#111827" }}>{spec.size}</strong> · ratio {spec.ratioLabel}
        <br />
        <span style={{ color: "#6b7280" }}>{spec.note}</span>
      </p>
      <div style={{ position: "relative" }}>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 14px",
            border: `1.5px dashed ${error ? "var(--danger, #ef4444)" : "var(--line, #d1d5db)"}`,
            borderRadius: 8,
            cursor: "pointer",
            background: "var(--surface-subtle, #f9fafb)",
            transition: "border-color 0.15s",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#6366f1"; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = error ? "var(--danger, #ef4444)" : "var(--line, #d1d5db)"; }}
        >
          <span style={{
            width: 36, height: 36, borderRadius: 8,
            background: "#eff6ff", color: "#3b82f6",
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          }}>
            <TbUpload size={18} />
          </span>
          <span style={{ fontSize: 13, color: "#374151", minWidth: 0, overflowWrap: "anywhere" }}>
            {fileName ? (
              <span style={{ fontWeight: 500, color: "#1d4ed8" }}>{fileName}</span>
            ) : preview ? (
              <span>Image selected — click to replace</span>
            ) : (
              <span>Click to upload</span>
            )}
            <br />
            <span style={{ fontSize: 11, color: "#9ca3af" }}>JPEG, PNG, GIF, WebP · max 5 MB</span>
          </span>
          {preview && (
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); onChange(null); }}
              style={{
                marginLeft: "auto", background: "none", border: "none",
                cursor: "pointer", padding: 4, color: "#6b7280", flexShrink: 0,
              }}
              title="Remove image"
            >
              <TbX size={16} />
            </button>
          )}
          <input
            type="file"
            accept={IMAGE_UPLOAD_ACCEPT}
            style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer", width: "100%", height: "100%" }}
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              e.target.value = "";
              if (!file) { onChange(null); return; }
              const accepted = acceptImageFile(file, toastError);
              if (accepted) onChange(accepted);
            }}
          />
        </label>
      </div>
      {/* Preview in the real frame shape, cropped the way customers will see it. */}
      <div
        style={{
          marginTop: 10,
          width: "100%",
          aspectRatio: String(spec.aspect),
          borderRadius: 8,
          overflow: "hidden",
          border: "1px solid var(--line, #e5e7eb)",
          background: "repeating-linear-gradient(45deg, #f9fafb 0 10px, #f3f4f6 10px 20px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {preview ? (
          <img
            src={preview}
            alt={`${spec.label} preview`}
            onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        ) : (
          <span style={{ fontSize: 12, color: "#9ca3af" }}>{spec.ratioLabel} preview</span>
        )}
      </div>
      {natural ? (
        <p style={{ margin: "6px 0 0", fontSize: 11.5, color: ratioOff ? "#b45309" : "#6b7280" }}>
          Uploaded {natural.w} × {natural.h} px
          {ratioOff ? " — different shape, so the edges are cropped as shown." : ""}
        </p>
      ) : null}
    </Field>
  );
}

function BannerForm({ form, errors, patch, services, categories, subCategories, zones, promotions = [] }) {
  const linkedPromotion = promotions.find((p) => String(p.id) === String(form.promotionId));
  const filteredSubCats = useMemo(
    () =>
      form.targetCategoryId
        ? subCategories.filter(
            (sc) =>
              String(sc.categoryId ?? sc.category_id ?? sc.parentId) === String(form.targetCategoryId)
          )
        : subCategories,
    [subCategories, form.targetCategoryId]
  );

  const sectionCard = {
    background: "var(--surface, #fff)",
    border: "1px solid var(--line, #e5e7eb)",
    borderRadius: 12,
    padding: "20px 24px",
  };

  const sectionHeader = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    marginBottom: 16,
  };

  const sectionTitle = {
    fontSize: 13,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.6px",
    color: "var(--foreground, #111827)",
    margin: 0,
  };

  const sectionIcon = {
    width: 28,
    height: 28,
    borderRadius: 6,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 15,
    flexShrink: 0,
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>

      {/* ── Basic info ── */}
      <div style={sectionCard}>
        <div style={sectionHeader}>
          <span style={{ ...sectionIcon, background: "#eff6ff", color: "#3b82f6" }}>
            <TbFileDescription size={15} />
          </span>
          <p style={sectionTitle}>Basic Info</p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <Field label="Title *" htmlFor="banner-title" error={errors.title}>
            <Input
              id="banner-title"
              placeholder="e.g. Eid Special Offer"
              value={form.title}
              onChange={(e) => patch("title", e.target.value)}
              error={Boolean(errors.title)}
            />
          </Field>
          <Field label="Description" htmlFor="banner-desc">
            <Input
              id="banner-desc"
              placeholder="Short description of this offer"
              value={form.description}
              onChange={(e) => patch("description", e.target.value)}
            />
          </Field>
        </div>
        <div style={{ display: "flex", gap: 24, marginTop: 14 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", userSelect: "none" }}>
            <Toggle
              checked={form.isActive}
              onChange={(e) => patch("isActive", typeof e === "boolean" ? e : e.target.checked)}
            />
            <span style={{ fontSize: 13, color: form.isActive ? "#166534" : "#6b7280", fontWeight: 500 }}>
              {form.isActive ? "Active — banner is live" : "Inactive — paused"}
            </span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", userSelect: "none" }}>
            <Toggle
              checked={form.showOnHome}
              onChange={(e) => patch("showOnHome", typeof e === "boolean" ? e : e.target.checked)}
            />
            <span style={{ fontSize: 13, color: form.showOnHome ? "#1d4ed8" : "#6b7280", fontWeight: 500 }}>
              {form.showOnHome ? "Shown on home screen" : "Hidden from home"}
            </span>
          </label>
        </div>
      </div>

      {/* ── Placement & images ── */}
      <div style={sectionCard}>
        <div style={sectionHeader}>
          <span style={{ ...sectionIcon, background: "#faf5ff", color: "#7c3aed" }}>
            <TbPhoto size={15} />
          </span>
          <p style={sectionTitle}>Where it shows & images</p>
        </div>
        <div role="radiogroup" aria-label="Where the banner shows" style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          {PLACEMENTS.map(({ value, label, icon: Icon }) => {
            const active = form.placement === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => patch("placement", value)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "7px 18px",
                  borderRadius: 20,
                  border: active ? "2px solid #6d28d9" : "1.5px solid #ddd6fe",
                  background: active ? "#6d28d9" : "#fff",
                  color: active ? "#fff" : "#6d28d9",
                  fontSize: 13,
                  fontWeight: active ? 600 : 400,
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
              >
                <Icon size={14} />
                {label}
              </button>
            );
          })}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, alignItems: "start" }}>
          {placementHas(form.placement, "mobile") ? (
            <BannerImageField
              spec={IMAGE_SPECS.mobile}
              value={form.bannerImage}
              onChange={(file) => patch("bannerImage", file)}
              error={errors.bannerImage}
            />
          ) : null}
          {placementHas(form.placement, "web") ? (
            <BannerImageField
              spec={IMAGE_SPECS.web}
              value={form.webImage}
              onChange={(file) => patch("webImage", file)}
              error={errors.webImage}
            />
          ) : null}
        </div>
      </div>

      {/* ── Offer details ── */}
      <div style={{ ...sectionCard, background: "#fffbeb", borderColor: "#fde68a" }}>
        <div style={sectionHeader}>
          <span style={{ ...sectionIcon, background: "#fef3c7", color: "#d97706" }}>
            <TbTag size={15} />
          </span>
          <p style={{ ...sectionTitle, color: "#92400e" }}>Offer Details</p>
        </div>
        <Field
          label="Linked promotion"
          hint="Recommended: the badge then comes from the promotion, and the banner only shows while that promotion runs in the customer's zone."
        >
          <Select
            aria-label="Linked promotion"
            value={String(form.promotionId || "")}
            onChange={(value) => patch("promotionId", value)}
            options={[
              { value: "", label: "None (set the offer below)" },
              ...promotions.map((p) => ({ value: String(p.id), label: `${p.name} (${p.status})` })),
            ]}
          />
        </Field>
        {linkedPromotion ? (
          <p style={{ margin: "10px 0 0", fontSize: 12, color: "#92400e" }}>
            Badge, value and cap follow <strong>{linkedPromotion.name}</strong>. If it is paused, ends or is
            archived, this banner disappears from the app by itself.
          </p>
        ) : null}
        {!linkedPromotion ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14, marginTop: 12 }}>
          <Field label="Offer type *">
            <Select
              aria-label="Offer type"
              value={form.offerType}
              onChange={(value) => patch("offerType", value)}
              options={OFFER_TYPES}
            />
          </Field>
          {form.offerType !== "free_delivery" ? (
            <Field label="Discount value *" htmlFor="banner-discount" error={errors.discountValue}>
              <Input
                id="banner-discount"
                type="number"
                inputMode="decimal"
                placeholder={form.offerType === "percentage" ? "e.g. 20" : "e.g. 5.00"}
                value={form.discountValue}
                onChange={(e) => patch("discountValue", e.target.value)}
                min={0}
                step="0.01"
                error={Boolean(errors.discountValue)}
              />
            </Field>
          ) : null}
          {form.offerType === "percentage" ? (
            <Field label="Max discount cap" htmlFor="banner-cap" hint="Leave blank for no cap">
              <Input
                id="banner-cap"
                type="number"
                inputMode="decimal"
                placeholder="No cap"
                value={form.maxDiscountCap}
                onChange={(e) => patch("maxDiscountCap", e.target.value)}
                min={0}
                step="0.01"
              />
            </Field>
          ) : null}
        </div>
        ) : null}
      </div>

      {/* ── Target scope ── */}
      <div style={{ ...sectionCard, background: "#f0f7ff", borderColor: "#bfdbfe" }}>
        <div style={sectionHeader}>
          <span style={{ ...sectionIcon, background: "#dbeafe", color: "#1d4ed8" }}>
            <TbTarget size={15} />
          </span>
          <p style={{ ...sectionTitle, color: "#1e40af" }}>Target Scope</p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
          <Field label="Apply to *">
            <Select
              aria-label="Target type"
              value={form.targetType}
              onChange={(value) => {
                patch("targetType", value);
                patch("targetServiceId", "");
                patch("targetCategoryId", "");
                patch("targetSubCategoryId", "");
              }}
              options={TARGET_TYPES}
            />
          </Field>
          {form.targetType === "service" ? (
            <Field label="Service *" error={errors.targetServiceId}>
              <Select
                aria-label="Service"
                value={form.targetServiceId}
                onChange={(value) => patch("targetServiceId", value)}
                options={services.map((s) => ({
                  value: String(s.id ?? s._id),
                  label: s.name ?? s.serviceName ?? s.title,
                }))}
                placeholder="Choose a service"
              />
            </Field>
          ) : null}
          {form.targetType === "category" || form.targetType === "sub_category" ? (
            <Field label="Category *" error={errors.targetCategoryId}>
              <Select
                aria-label="Category"
                value={form.targetCategoryId}
                onChange={(value) => {
                  patch("targetCategoryId", value);
                  patch("targetSubCategoryId", "");
                }}
                options={categories.map((c) => ({
                  value: String(c.id ?? c._id),
                  label: c.name ?? c.categoryName ?? c.title,
                }))}
                placeholder="Choose a category"
              />
            </Field>
          ) : null}
          {form.targetType === "sub_category" ? (
            <Field label="Sub-category *" error={errors.targetSubCategoryId}>
              <Select
                aria-label="Sub-category"
                value={form.targetSubCategoryId}
                onChange={(value) => patch("targetSubCategoryId", value)}
                options={filteredSubCats.map((sc) => ({
                  value: String(sc.id ?? sc._id),
                  label: sc.name ?? sc.subCategoryName ?? sc.title,
                }))}
                placeholder={form.targetCategoryId ? "Choose sub-category" : "Select category first"}
                disabled={!form.targetCategoryId}
              />
            </Field>
          ) : null}
        </div>
      </div>

      {/* ── Zone scope ── */}
      <div style={{ ...sectionCard, background: "#f0fdf4", borderColor: "#bbf7d0" }}>
        <div style={sectionHeader}>
          <span style={{ ...sectionIcon, background: "#dcfce7", color: "#15803d" }}>
            <TbMapPin size={15} />
          </span>
          <p style={{ ...sectionTitle, color: "#166534" }}>Zone Scope</p>
        </div>
        <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
          {["all", "specific"].map((mode) => {
            const active = form.zoneMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  patch("zoneMode", mode);
                  if (mode === "all") patch("zoneIds", []);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "7px 18px",
                  borderRadius: 20,
                  border: active ? "2px solid #166534" : "1.5px solid #bbf7d0",
                  background: active ? "#166534" : "#fff",
                  color: active ? "#fff" : "#166534",
                  fontSize: 13,
                  fontWeight: active ? 600 : 400,
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
              >
                <TbMapPin size={13} />
                {mode === "all" ? "All zones" : "Specific zones"}
              </button>
            );
          })}
        </div>
        {form.zoneMode === "specific" ? (
          <Field label="Select zones*" error={errors?.zoneIds}>
            <ZoneMultiSelect
              zones={zones}
              selectedIds={form.zoneIds}
              onChange={(next) => patch("zoneIds", next)}
              error={Boolean(errors?.zoneIds)}
            />
          </Field>
        ) : null}
      </div>

      {/* ── Validity & display ── */}
      <div style={sectionCard}>
        <div style={sectionHeader}>
          <span style={{ ...sectionIcon, background: "#e0f2fe", color: "#0369a1" }}>
            <TbCalendarEvent size={15} />
          </span>
          <p style={sectionTitle}>Validity & Display</p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
          <Field label="Start date" htmlFor="banner-start">
            <Input
              id="banner-start"
              type="date"
              value={form.startDate}
              onChange={(e) => patch("startDate", e.target.value)}
            />
          </Field>
          <Field label="End date" htmlFor="banner-end" error={errors.endDate}>
            <Input
              id="banner-end"
              type="date"
              value={form.endDate}
              onChange={(e) => patch("endDate", e.target.value)}
              error={Boolean(errors.endDate)}
            />
          </Field>
          <Field label="Display order" htmlFor="banner-order" hint="Lower = shown first">
            <Input
              id="banner-order"
              type="number"
              inputMode="numeric"
              placeholder="1"
              value={form.displayOrder}
              onChange={(e) => patch("displayOrder", e.target.value)}
              min={1}
              step={1}
            />
          </Field>
        </div>
      </div>
    </div>
  );
}

export default function BannersPage() {
  const [createOpen, setCreateOpen] = useState(false);
  const [editBanner, setEditBanner] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewRow, setViewRow] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const { success, error: toastError } = useToaster();

  const { data: bannersResponse, isLoading: bannersLoading, isError, refetch } =
    useGetAllBannersQuery({ page, limit });
  const { data: servicesResponse } = useGetAllServicesQuery();
  const { data: categoriesResponse } = useGetCategoriesQuery();
  const { data: subCatsResponse } = useGetSubCategoriesQuery();
  const { data: zonesResponse } = useGetAllZonesQuery();
  const { data: promotionsResponse } = useGetPromotionsQuery({ page: 1, limit: 200 });
  // Promotions a banner can advertise (not archived/expired).
  const linkablePromotions = useMemo(
    () => (promotionsResponse?.rows || []).filter((p) => !["archived", "expired"].includes(p.status)),
    [promotionsResponse]
  );

  const [createBanner, { isLoading: creating }] = useCreateBannerMutation();
  const [updateBanner, { isLoading: updating }] = useUpdateBannerMutation();
  const [deleteBanner, { isLoading: deleting }] = useDeleteBannerMutation();
  const { canCreate, canUpdate, canDelete } = useAccess("promotion");
  // One-zone staff change only banners made for their zone, not ones other zones show too.
  const isMine = (row) => !isOneZoneStaff() || parseZoneIds(row._raw?.zoneIds).length === 1;

  const services = useMemo(() => extractList(servicesResponse, "services", "data"), [servicesResponse]);
  const categories = useMemo(() => extractList(categoriesResponse, "categories", "data"), [categoriesResponse]);
  const subCategories = useMemo(
    () => extractList(subCatsResponse, "subCategories", "subCat", "data"),
    [subCatsResponse]
  );
  const zones = useMemo(() => extractList(zonesResponse, "zones", "data"), [zonesResponse]);

  const { banners, total } = useMemo(() => extractBanners(bannersResponse), [bannersResponse]);

  const tableRows = useMemo(
    () => banners.map((b, i) => ({ ...rowFromBanner(b, i, zones), sl: (page - 1) * limit + i + 1 })),
    [banners, page, limit, zones]
  );

  const stats = useMemo(() => {
    const active = tableRows.filter((r) => r.isActive).length;
    const inactive = tableRows.filter((r) => !r.isActive).length;
    const now = dayjs();
    const expiringSoon = tableRows.filter((r) => {
      if (!r.endDateRaw || r.endDate === "—") return false;
      const d = dayjs(r.endDateRaw);
      if (!d.isValid()) return false;
      const diff = d.diff(now, "day");
      return diff >= 0 && diff <= 7;
    }).length;
    return { total, active, expiringSoon, inactive };
  }, [tableRows, total]);

  const patch = useCallback((key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const resetForm = () => {
    setForm(initialForm());
    setErrors({});
  };

  const openCreate = () => {
    resetForm();
    setEditBanner(null);
    setCreateOpen(true);
  };

  const openEdit = (row) => {
    const b = row._raw;
    setForm({
      title: b.title ?? "",
      description: b.description ?? "",
      placement: b.placement || "mobile",
      bannerImage: resolveBannerImageUrl(b.bannerImage),
      webImage: resolveBannerImageUrl(b.webImage),
      promotionId: b.promotionId ? String(b.promotionId) : "",
      offerType: b.offerType ?? "percentage",
      discountValue: String(b.discountValue ?? ""),
      maxDiscountCap: String(b.maxDiscountCap ?? ""),
      targetType: b.targetType ?? "global",
      targetServiceId: b.targetType === "service" ? String(b.targetId ?? "") : "",
      targetCategoryId:
        b.targetType === "category"
          ? String(b.targetId ?? "")
          : b.targetType === "sub_category"
            ? String(
                subCategories.find((sc) => String(sc.id ?? sc._id) === String(b.targetId))
                  ?.categoryId ??
                  subCategories.find((sc) => String(sc.id ?? sc._id) === String(b.targetId))
                    ?.category_id ??
                  ""
              )
            : "",
      targetSubCategoryId: b.targetType === "sub_category" ? String(b.targetId ?? "") : "",
      zoneMode: parseZoneIds(b.zoneIds).length ? "specific" : "all",
      zoneIds: parseZoneIds(b.zoneIds).map(String),
      startDate: b.startDate ? dayjs(b.startDate).format("YYYY-MM-DD") : "",
      endDate: b.endDate ? dayjs(b.endDate).format("YYYY-MM-DD") : "",
      displayOrder: String(b.displayOrder ?? "1"),
      showOnHome: b.showOnHome ?? true,
      isActive: b.isActive ?? true,
    });
    setEditBanner(row);
    setCreateOpen(true);
  };

  const closeModal = () => {
    setCreateOpen(false);
    setEditBanner(null);
    resetForm();
  };

  const resolveTargetId = () => {
    if (form.targetType === "service") return form.targetServiceId ? Number(form.targetServiceId) : null;
    if (form.targetType === "category") return form.targetCategoryId ? Number(form.targetCategoryId) : null;
    if (form.targetType === "sub_category") return form.targetSubCategoryId ? Number(form.targetSubCategoryId) : null;
    return null;
  };

  const validate = () => {
    const next = {};
    if (!form.title.trim()) next.title = "Title is required.";

    if (!form.promotionId && form.offerType !== "free_delivery") {
      const val = parseFloat(String(form.discountValue).trim());
      if (!Number.isFinite(val) || val <= 0) next.discountValue = "Enter a valid discount value greater than zero.";
      if (form.offerType === "percentage" && val > 100) next.discountValue = "Percentage cannot exceed 100.";
    }

    if (form.targetType === "service" && !form.targetServiceId) next.targetServiceId = "Please select a service.";
    if ((form.targetType === "category" || form.targetType === "sub_category") && !form.targetCategoryId) {
      next.targetCategoryId = "Please select a category.";
    }
    if (form.targetType === "sub_category" && !form.targetSubCategoryId) {
      next.targetSubCategoryId = "Please select a sub-category.";
    }
    if (form.zoneMode === "specific" && !form.zoneIds.length) next.zoneIds = "Select at least one zone.";
    if (form.startDate && form.endDate && dayjs(form.endDate).isBefore(dayjs(form.startDate), "day")) {
      next.endDate = "End date must be on or after start date.";
    }
    if (form.bannerImage instanceof File) {
      const imageCheck = validateImageFile(form.bannerImage);
      if (!imageCheck.ok) next.bannerImage = imageCheck.message;
    }
    if (placementHas(form.placement, "web")) {
      const webCheck = validateImageFile(form.webImage, { required: true, allowExistingUrl: true });
      if (!webCheck.ok) next.webImage = form.webImage ? webCheck.message : "Upload the website image.";
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const buildPayload = () => {
    const fd = new FormData();
    fd.append("title", form.title.trim());
    if (form.description.trim()) fd.append("description", form.description.trim());
    // Always sent so an edit can also unlink ("" = no promotion).
    fd.append("promotionId", form.promotionId ? String(form.promotionId) : "");
    if (!form.promotionId) fd.append("offerType", form.offerType);
    if (!form.promotionId && form.offerType !== "free_delivery") {
      fd.append("discountValue", String(parseFloat(String(form.discountValue))));
    }
    if (!form.promotionId && form.offerType === "percentage" && form.maxDiscountCap) {
      fd.append("maxDiscountCap", String(parseFloat(form.maxDiscountCap)));
    }
    fd.append("targetType", form.targetType);
    const targetId = resolveTargetId();
    if (targetId !== null) fd.append("targetId", String(targetId));
    const zoneIds = form.zoneMode === "specific" ? form.zoneIds.map(Number).filter(Boolean) : [];
    if (zoneIds.length) fd.append("zoneIds", zoneIds.join(","));
    if (form.startDate) fd.append("startDate", form.startDate);
    if (form.endDate) fd.append("endDate", form.endDate);
    fd.append("displayOrder", String(parseInt(form.displayOrder, 10) || 1));
    fd.append("showOnHome", String(form.showOnHome));
    fd.append("isActive", String(form.isActive));
    fd.append("placement", form.placement);
    if (form.bannerImage instanceof File && placementHas(form.placement, "mobile")) {
      fd.append("image", form.bannerImage);
    }
    if (form.webImage instanceof File && placementHas(form.placement, "web")) {
      fd.append("webImage", form.webImage);
    }
    return fd;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    const body = buildPayload();
    const titleForToast = form.title.trim();
    try {
      if (editBanner) {
        await updateBanner({ id: editBanner.id, body }).unwrap();
        success(`Banner "${titleForToast}" updated successfully.`);
      } else {
        await createBanner(body).unwrap();
        success(`Banner "${titleForToast}" created successfully.`);
      }
      refetch();
      closeModal();
    } catch (err) {
      toastError(getApiErrorMessage(err, "Something went wrong. Please try again."));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteBanner(deleteTarget.id).unwrap();
      success(`Banner "${deleteTarget.title}" deleted.`);
      refetch();
    } catch (err) {
      toastError(getApiErrorMessage(err, "Could not delete banner."));
    } finally {
      setDeleteTarget(null);
    }
  };

  const columns = [
    {
      key: "title",
      header: "Banner",
      render: (row) => (
        <DirectoryIdentity name={row.title} meta={joinMeta(row.offerDisplay, row.targetDisplay, row.placementDisplay)} />
      ),
    },
    {
      key: "isActive",
      header: "Status",
      render: (row) => (
        <DirectoryStatusPill active={row.isActive} />
      ),
    },
    {
      key: "endDate",
      header: "Dates",
      render: (row) => (
        <DirectoryIdentity name={row.endDate} meta={row.startDate !== "—" ? `From ${row.startDate}` : row.zonesDisplay} />
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <DirectoryActions>
          <DirectoryActionView onClick={() => setViewRow(row)} />
          {canUpdate && isMine(row) ? <DirectoryActionEdit onClick={() => openEdit(row)} /> : null}
          {canDelete && isMine(row) ? <DirectoryActionDelete onClick={() => setDeleteTarget(row)} /> : null}
        </DirectoryActions>
      ),
    },
  ];

  const isBusy = creating || updating;

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <PageHeader
        title="Banners & Offers"
        description="Promotional banners shown in the customer app and on the website."
        actions={canCreate ? <Button onClick={openCreate}>Create Banner</Button> : null}
      />

      <DirectoryMetrics
        items={[
          { label: "Total banners", value: stats.total, tone: "brand" },
          { label: "Active", value: stats.active, tone: "success" },
          { label: "Expiring soon", value: stats.expiringSoon, tone: "warning" },
          { label: "Inactive", value: stats.inactive, tone: "neutral" },
        ]}
      />

      {isError ? (
        <p style={{ color: "var(--danger)", margin: 0 }}>Could not load banners.</p>
      ) : (
        <DirectoryTableWrap
          footer={
            <PaginationBar
              page={page}
              limit={limit}
              total={total}
              onPageChange={setPage}
              onLimitChange={(next) => {
                setLimit(next);
                setPage(1);
              }}
            />
          }
        >
          <Table
            columns={columns}
            rows={bannersLoading ? [] : tableRows}
            rowKey={(row) => row.id}
            empty={bannersLoading ? "Loading banners…" : "No banners yet."}
          />
        </DirectoryTableWrap>
      )}

      <DirectoryViewModal
        open={Boolean(viewRow)}
        title={viewRow?.title || "Banner"}
        onClose={() => setViewRow(null)}
        fields={[
          { label: "Title", value: viewRow?.title },
          { label: "Description", value: viewRow?._raw?.description },
          { label: "Offer", value: viewRow?.offerDisplay },
          { label: "Type", value: viewRow?.offerTypeLabel },
          { label: "Target", value: viewRow?.targetDisplay },
          { label: "Shows on", value: viewRow?.placementDisplay },
          { label: "Zones", value: viewRow?.zonesDisplay },
          { label: "Start", value: viewRow?.startDate },
          { label: "End", value: viewRow?.endDate },
          { label: "Status", value: viewRow?.isActive ? "Active" : "Inactive" },
          // Without the edit screen, this is the only place to see the pictures.
          ...(canUpdate
            ? []
            : [
                ["Mobile app image", viewRow?._raw?.bannerImage],
                ["Website image", viewRow?._raw?.webImage],
              ]
                .filter(([, path]) => path)
                .map(([label, path]) => ({
                  label,
                  value: <img src={resolveBannerImageUrl(path)} alt={label} style={{ maxWidth: "100%", maxHeight: 160 }} />,
                }))),
        ]}
      />

      <Modal
        open={createOpen}
        onClose={closeModal}
        title={editBanner ? "Edit Banner" : "Create Banner"}
        primaryLabel={editBanner ? "Save Changes" : "Create Banner"}
        onPrimary={handleSubmit}
        primaryDisabled={isBusy || bannersLoading}
        secondaryDisabled={isBusy}
        size="xl"
      >
        <BannerForm
          form={form}
          errors={errors}
          patch={patch}
          services={services}
          categories={categories}
          subCategories={subCategories}
          zones={zones}
          promotions={linkablePromotions}
        />
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Banner"
        description={`Delete "${deleteTarget?.title}"? This action cannot be undone.`}
        primaryLabel={deleting ? "Deleting…" : "Delete"}
        onPrimary={handleDelete}
        primaryDisabled={deleting}
        secondaryDisabled={deleting}
        danger
      />
    </div>
  );
}
