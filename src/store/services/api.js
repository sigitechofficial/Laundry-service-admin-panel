import { createApi } from "@reduxjs/toolkit/query/react";
import baseQueryWithReauth from "./baseQueryWithReauth";
import { adminShopBusinessInfoPath } from "../../pages/shop-management/shopBusinessInfo";

/**
 * Support ticket actions answer with the whole ticket: put it straight into the cached
 * ticket instead of fetching it again (every admin GET of a ticket is logged as a view).
 */
async function putSupportTicketInCache({ id }, { dispatch, queryFulfilled }) {
  try {
    const { data } = await queryFulfilled;
    if (data?.data?.id) {
      dispatch(api.util.upsertQueryData("getSupportTicket", String(id), data));
    }
  } catch {
    /* the page shows the error from the mutation itself */
  }
}

export const api = createApi({
  reducerPath: "api",
  baseQuery: baseQueryWithReauth,
  // setupListeners(store.dispatch) + window "online" → refetch subscribed queries.
  refetchOnReconnect: true,
  tagTypes: ["ServiceConfig", "SupportContact", "PlatformOperationalHours", "RuntimeSettings", "RevenueRampPolicy", "Orders", "Coupons", "Banners", "AccountDeletionReasons", "ReviewReasonCodes", "ShopReviews", "ShopRatingsReport", "PendingAgents", "RejectedAgents", "AgentRegistration", "ShopVisits", "AgentSettlement", "NotifyLogs", "PaymentFailures", "AdminNotificationPreferences", "AdminAlerts", "ActionRequiredOrders", "RepairGarments", "RepairOptions", "Zones", "ZoneCatalog", "FailAttemptInstructions", "FailAttemptReasons", "Shops", "ShopAssignmentPolicy", "ShopPrinter", "ComplianceReport", "ComplianceEvents", "Customers", "ServiceDiscounts", "Campaigns", "Promotions", "CustomerCredit", "AppReleases", "OutstandingFees", "StorageFeePolicies", "SupportTickets", "MissedPickupRefunds", "Referrals"],

  endpoints: (builder) => {
    const reportQueryString = (params = {}) => {
      const q = new URLSearchParams();
      if (params.period) q.append("period", params.period);
      if (params.period === "custom" && params.startDate) q.append("startDate", params.startDate);
      if (params.period === "custom" && params.endDate) q.append("endDate", params.endDate);
      if (params.zoneId) q.append("zoneId", params.zoneId);
      if (params.shopId) q.append("shopId", params.shopId);
      if (params.search) q.append("search", params.search);
      if (params.page) q.append("page", params.page);
      if (params.limit) q.append("limit", params.limit);
      if (params.minReviews) q.append("minReviews", params.minReviews);
      if (params.sort) q.append("sort", params.sort);
      if (params.sentiment) q.append("sentiment", params.sentiment);
      if (params.reasonCode) q.append("reasonCode", params.reasonCode);
      // Promotions / Campaigns spend reports
      if (params.dir) q.append("dir", params.dir);
      if (params.status) q.append("status", params.status);
      if (params.benefitType) q.append("benefitType", params.benefitType);
      if (params.campaignId) q.append("campaignId", params.campaignId);
      if (params.objective) q.append("objective", params.objective);
      if (params.channel) q.append("channel", params.channel);
      if (params.onlyUsed) q.append("onlyUsed", "1");
      if (params.export) q.append("export", "1");
      return q.toString();
    };

    const reportQuery = (path, params = {}) => {
      const queryString = reportQueryString(params);
      return {
        url: queryString ? `${path}?${queryString}` : path,
        method: "GET",
      };
    };

    const normalizeServiceId = (id) => {
      if (id == null || id === "") return undefined;
      const numericId = Number(id);
      return Number.isNaN(numericId) ? undefined : numericId;
    };

    /**
     * Shared query-string builder for admin list endpoints (non-order lists).
     * Drops empty values; `export: true` → `export=1` (whole filtered set for CSV).
     * Any extra keys (zoneId, status, shopId, …) pass through when non-empty.
     */
    const listQueryParams = (params = {}) => {
      const q = {};
      Object.entries(params || {}).forEach(([key, value]) => {
        if (value == null) return;
        if (typeof value === "string" && value.trim() === "") return;
        if (key === "export") {
          if (value === true || value === 1 || value === "1") q.export = 1;
          return;
        }
        if (key === "search") {
          q.search = String(value).trim();
          return;
        }
        if (key === "sortDir") {
          q.sortDir = String(value).trim().toLowerCase();
          return;
        }
        q[key] = value;
      });
      return q;
    };

    const orderListQueryParams = (params = {}) => {
      const {
        page = 1,
        limit = 25,
        zoneId,
        shopId,
        status,
        startDate,
        endDate,
        search,
        recurringType,
        includeCounts,
        sortBy,
        sortDir,
        export: exportMode,
      } = params;
      const q = { page, limit };
      // CSV download: server returns the whole filtered set (capped) in one window.
      if (exportMode === true || exportMode === 1 || exportMode === "1") q.export = 1;
      if (zoneId != null && String(zoneId).trim() !== "") q.zoneId = zoneId;
      if (shopId != null && String(shopId).trim() !== "") q.shopId = shopId;
      if (status != null && String(status).trim() !== "") q.status = status;
      if (startDate) q.startDate = startDate;
      if (endDate) q.endDate = endDate;
      if (search != null && String(search).trim() !== "") q.search = String(search).trim();
      if (recurringType != null && String(recurringType).trim() !== "") {
        q.recurringType = String(recurringType).trim();
      }
      if (includeCounts === true || includeCounts === 1 || includeCounts === "1") {
        q.includeCounts = 1;
      }
      if (sortBy != null && String(sortBy).trim() !== "") q.sortBy = String(sortBy).trim();
      if (sortDir != null && String(sortDir).trim() !== "") {
        q.sortDir = String(sortDir).trim().toLowerCase();
      }
      return q;
    };

    return {
    // Report query helper
    // Supported params:
    // period=today|this_week|this_month|all|custom
    // startDate/endDate when period=custom
    // zoneId, search, page, limit
    adminLogin: builder.mutation({
      query: (body) => ({
        url: "admin/adminSignIn",
        method: "POST",
        body,
      }),
    }),

    adminLogout: builder.mutation({
      query: () => ({
        url: "admin/signOut",
        method: "POST",
      }),
    }),

    zoneAdminLogin: builder.mutation({
      query: (body) => ({
        url: "admin/zoneAdminSignIn",
        method: "POST",
        body,
      }),
    }),

    getAllServices: builder.query({
      query: () => ({
        url: `admin/getServices`,
        method: "GET",
      }),
    }),

    getAllAddOnServices: builder.query({
      query: () => ({
        url: "admin/getAllAddOnServices",
        method: "GET",
      }),
    }),

    createAddOnService: builder.mutation({
      query: (body) => ({
        url: "admin/createAddOnService",
        method: "POST",
        body,
      }),
    }),

    updateAddOnService: builder.mutation({
      query: ({ addOnServiceId, body }) => ({
        url: `admin/updateAddOnService/${addOnServiceId}`,
        method: "PATCH",
        body,
      }),
    }),

    updateAddOnServicesSortOrder: builder.mutation({
      query: ({ addOnServices: items }) => ({
        url: "admin/updateAddOnServicesSortOrder",
        method: "PATCH",
        body: { addOnServices: items },
      }),
    }),

    deleteAddOnService: builder.mutation({
      query: (addOnServiceId) => ({
        url: `admin/deleteAddOnService/${addOnServiceId}`,
        method: "DELETE",
      }),
    }),

    getAllAddOnCategories: builder.query({
      query: (params = {}) => ({
        url: "admin/getAllAddOnCategories",
        method: "GET",
        params,
      }),
    }),

    createAddOnCategory: builder.mutation({
      query: (body) => ({
        url: "admin/createAddOnCategory",
        method: "POST",
        body,
      }),
    }),

    updateAddOnCategory: builder.mutation({
      query: ({ addOnCategoryId, body }) => ({
        url: `admin/updateAddOnCategory/${addOnCategoryId}`,
        method: "PATCH",
        body,
      }),
    }),

    updateAddOnCategoriesSortOrder: builder.mutation({
      query: ({ addOnCategories: items }) => ({
        url: "admin/updateAddOnCategoriesSortOrder",
        method: "PATCH",
        body: { addOnCategories: items },
      }),
    }),

    deleteAddOnCategory: builder.mutation({
      query: (addOnCategoryId) => ({
        url: `admin/deleteAddOnCategory/${addOnCategoryId}`,
        method: "DELETE",
      }),
    }),

    getRepairGarments: builder.query({
      query: () => ({
        url: "admin/getRepairGarments",
        method: "GET",
      }),
      providesTags: ["RepairGarments"],
    }),

    createRepairGarment: builder.mutation({
      query: (body) => ({
        url: "admin/createRepairGarment",
        method: "POST",
        body,
      }),
      invalidatesTags: ["RepairGarments"],
    }),

    updateRepairGarment: builder.mutation({
      query: ({ repairGarmentId, body }) => ({
        url: `admin/updateRepairGarment/${repairGarmentId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["RepairGarments"],
    }),

    deleteRepairGarment: builder.mutation({
      query: (repairGarmentId) => ({
        url: `admin/deleteRepairGarment/${repairGarmentId}`,
        method: "DELETE",
      }),
      invalidatesTags: ["RepairGarments"],
    }),

    getRepairOptions: builder.query({
      query: () => ({
        url: "admin/getRepairOptions",
        method: "GET",
      }),
      providesTags: ["RepairOptions"],
    }),

    createRepairOption: builder.mutation({
      query: (body) => ({
        url: "admin/createRepairOption",
        method: "POST",
        body,
      }),
      invalidatesTags: ["RepairOptions", "RepairGarments"],
    }),

    updateRepairOption: builder.mutation({
      query: ({ repairOptionId, body }) => ({
        url: `admin/updateRepairOption/${repairOptionId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["RepairOptions", "RepairGarments"],
    }),

    deleteRepairOption: builder.mutation({
      query: (repairOptionId) => ({
        url: `admin/deleteRepairOption/${repairOptionId}`,
        method: "DELETE",
      }),
      invalidatesTags: ["RepairOptions", "RepairGarments"],
    }),

    seedRepairCatalog: builder.mutation({
      query: () => ({
        url: "admin/seedRepairCatalog",
        method: "POST",
      }),
      invalidatesTags: ["RepairOptions", "RepairGarments"],
    }),

    dashboardData: builder.query({
      query: (params = {}) => {
        const q = {};
        if (params.zoneId) q.zoneId = params.zoneId;
        if (params.cityId) q.cityId = params.cityId;
        if (params.countryId) q.countryId = params.countryId;
        if (params.period) q.period = params.period;
        if (params.startDate) q.startDate = params.startDate;
        if (params.endDate) q.endDate = params.endDate;
        return {
          url: "admin/adminDashboard",
          method: "GET",
          params: q,
        };
      },
      // Cache per filter set
      serializeQueryArgs: ({ queryArgs }) => {
        const p = queryArgs || {};
        return [
          p.countryId || "",
          p.cityId || "",
          p.zoneId || "",
          p.period || "all",
          p.startDate || "",
          p.endDate || "",
        ].join("|");
      },
      keepUnusedDataFor: 60,
    }),

    addService: builder.mutation({
      query: (body) => ({
        url: "admin/AddServices",
        method: "POST",
        body,
      }),
    }),

    editService: builder.mutation({
      query: ({ id, body }) => ({
        url: `/admin/editServices/${id}`,
        method: "PATCH",
        body,
      }),
    }),

    deleteService: builder.mutation({
      query: (id) => ({
        url: `/admin/deleteServices/${id}`,
        method: "DELETE",
      }),
    }),

    updateServicesSortOrder: builder.mutation({
      query: (body) => ({
        url: "admin/updateServicesSortOrder",
        method: "PATCH",
        body,
      }),
    }),

    updateCategoriesSortOrder: builder.mutation({
      query: ({ categories: items }) => ({
        url: "admin/updateCategoriesSortOrder",
        method: "PATCH",
        body: { categories: items },
      }),
      invalidatesTags: (result, error, arg) => {
        const tags = [{ type: "ServiceConfig", id: "LIST" }];
        const sid = Number(arg?.serviceId);
        if (sid) tags.push({ type: "ServiceConfig", id: sid });
        return tags;
      },
    }),

    updateSubCategoriesSortOrder: builder.mutation({
      query: ({ subCategories: items }) => ({
        url: "admin/updateSubCategoriesSortOrder",
        method: "PATCH",
        body: { subCategories: items },
      }),
      invalidatesTags: (result, error, arg) => {
        const tags = [{ type: "ServiceConfig", id: "LIST" }];
        const sid = Number(arg?.serviceId);
        if (sid) tags.push({ type: "ServiceConfig", id: sid });
        return tags;
      },
    }),

    getPreferences: builder.query({
      query: () => ({
        url: `admin/getPreferenceTypes`,
        method: "GET",
      }),
    }),

    addPreference: builder.mutation({
      query: (body) => ({
        url: "admin/createPreferenceType",
        method: "POST",
        body,
      }),
    }),

    editPreferenceType: builder.mutation({
      query: ({ id, name, parentPreferenceTypeId }) => ({
        url: `admin/editPreferenceType/${id}`,
        method: "PATCH",
        body: {
          name,
          parentPreferenceTypeId:
            parentPreferenceTypeId === null ||
            parentPreferenceTypeId === "" ||
            parentPreferenceTypeId === undefined
              ? null
              : Number(parentPreferenceTypeId),
        },
      }),
    }),

    deletePreference: builder.mutation({
      query: (id) => ({
        url: `admin/deletePreferenceType/${id}`,
        method: "DELETE",
      }),
    }),

    addPreferenceValue: builder.mutation({
      query: (body) => ({
        url: "admin/addPreferenceValues",
        method: "POST",
        body,
      }),
    }),

    editPreferenceValue: builder.mutation({
      query: ({ id, ...data }) => ({
        url: `admin/editPreferenceValues/${id}`,
        method: "PATCH",
        body: data,
      }),
    }),

    deletePreferenceValue: builder.mutation({
      query: (id) => ({
        url: `admin/deletePreferenceValues/${id}`,
        method: "DELETE",
      }),
    }),

    getCategories: builder.query({
      query: (serviceId) => ({
        url: serviceId
          ? `admin/getcategories?serviceId=${serviceId}`
          : `admin/getcategories`,
        method: "GET",
      }),
    }),

    addCategory: builder.mutation({
      query: (body) => ({
        url: "admin/addCategory",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "ServiceConfig", id: "LIST" }],
    }),

    editCategory: builder.mutation({
      query: ({ categoryId, body }) => ({
        url: `admin/editCategories/${categoryId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: [{ type: "ServiceConfig", id: "LIST" }],
    }),

    deleteCategory: builder.mutation({
      query: (deletedId) => ({
        url: `admin/deleteCategories/${deletedId}`,
        method: "DELETE",
      }),
    }),

    deleteSubCategory: builder.mutation({
      query: (deletedId) => ({
        url: `admin/deleteSubCategories/${deletedId}`,
        method: "DELETE",
      }),
    }),

    editSubCategory: builder.mutation({
      query: ({ subCatId, body }) => ({
        url: `/admin/editSubCategories/${subCatId}`,
        method: "PATCH",
        body,
      }),
    }),

    getSubCategories: builder.query({
      query: () => ({
        url: `admin/getSubcategories`,
        method: "GET",
      }),
    }),

    addSubCategory: builder.mutation({
      query: (body) => ({
        url: "admin/addSubCategories",
        method: "POST",
        body,
      }),
    }),

    addServiceWithPreferences: builder.mutation({
      query: (body) => ({
        url: "admin/addServiceWithPreferences",
        method: "POST",
        body,
      }),
      invalidatesTags: (result, error, body) => {
        const serviceId = normalizeServiceId(body?.serviceId);
        return serviceId
          ? [{ type: "ServiceConfig", id: serviceId }]
          : [{ type: "ServiceConfig", id: "LIST" }];
      },
    }),

    addServiceWithCategories: builder.mutation({
      query: (body) => ({
        url: "admin/serviceCategoriesAssign",
        method: "POST",
        body,
      }),
      invalidatesTags: (result, error, body) => {
        const serviceId = normalizeServiceId(body?.serviceId);
        return serviceId
          ? [{ type: "ServiceConfig", id: serviceId }]
          : [{ type: "ServiceConfig", id: "LIST" }];
      },
    }),

    unAssignServiceFromCategories: builder.mutation({
      query: ({ serviceId, categoryIds }) => ({
        url: `admin/unassignServiceFromCategories/${serviceId}`,
        method: "DELETE",
        body: { categoryIds },
      }),
      invalidatesTags: (result, error, args) => {
        const serviceId = normalizeServiceId(args?.serviceId);
        return serviceId
          ? [{ type: "ServiceConfig", id: serviceId }]
          : [{ type: "ServiceConfig", id: "LIST" }];
      },
    }),

    unAssignServiceFromPreferences: builder.mutation({
      query: (serviceId) => ({
        url: `admin/unAssignServiceFromPreferences/${serviceId}`,
        method: "DELETE",
      }),
      invalidatesTags: (result, error, serviceId) => {
        const normalizedId = normalizeServiceId(serviceId);
        return normalizedId
          ? [{ type: "ServiceConfig", id: normalizedId }]
          : [{ type: "ServiceConfig", id: "LIST" }];
      },
    }),

    getServiceWitPreferences: builder.query({
      query: (arg) => {
        const serviceId =
          arg && typeof arg === "object" ? arg.serviceId : arg;
        const zoneId =
          arg && typeof arg === "object" ? arg.zoneId : undefined;
        return {
          url: `admin/servicesAndPreferencesData/${serviceId}`,
          method: "GET",
          params:
            zoneId != null && String(zoneId).trim() !== ""
              ? { zoneId }
              : undefined,
        };
      },
      providesTags: (result, error, arg) => {
        const serviceId =
          arg && typeof arg === "object" ? arg.serviceId : arg;
        const normalizedId = normalizeServiceId(serviceId);
        return normalizedId
          ? [{ type: "ServiceConfig", id: normalizedId }]
          : [{ type: "ServiceConfig", id: "LIST" }];
      },
    }),

    //Customers

    /**
     * Server-side customer directory.
     * params: { search, status: "active"|"blocked", zoneId,
     *           spendTier: "high"|"low"|"none", startDate, endDate,
     *           sortBy: name|email|createdAt|bookingCount|totalAmountSpent|lastBookingDate,
     *           sortDir, page, limit, export }
     * → data: { customers: [], pagination: { currentPage, totalPages, totalRecords, recordsPerPage, hasNextPage, hasPrevPage, exportMode, truncated } }
     */
    getAllCustomers: builder.query({
      query: (params = {}) => ({
        url: `admin/getAllCustomers`,
        method: "GET",
        params: listQueryParams(params),
      }),
      providesTags: ["Customers"],
    }),

    getAllCustomersCount: builder.query({
      query: () => ({
        url: `admin/customerCount`,
        method: "GET",
      }),
    }),

    deleteCustomer: builder.mutation({
      query: (id) => ({
        url: `admin/deleteCustomer/${id}`,
        method: "DELETE",
      }),
    }),

    blockUser: builder.mutation({
      query: ({ userId, userType, reason }) => ({
        url: "admin/block-user",
        method: "PATCH",
        body: { userId, userType, reason },
      }),
      invalidatesTags: (_result, _error, arg) => [
        "Customers",
        "Drivers",
        "Employees",
        "Shops",
        { type: "Customers", id: String(arg?.userId) },
      ],
    }),

    unblockUser: builder.mutation({
      query: ({ userId, userType }) => ({
        url: "admin/unblock-user",
        method: "PATCH",
        body: { userId, userType },
      }),
      invalidatesTags: (_result, _error, arg) => [
        "Customers",
        "Drivers",
        "Employees",
        "Shops",
        { type: "Customers", id: String(arg?.userId) },
      ],
    }),

    getUserBlockStatus: builder.query({
      query: (userId) => ({
        url: `admin/user-block-status/${userId}`,
        method: "GET",
      }),
      providesTags: (_result, _error, userId) => [
        { type: "Customers", id: String(userId) },
      ],
    }),

    getCustomerById: builder.query({
      query: (id) => ({
        url: `admin/specificCustomerDetails/${id}`,
        method: "GET",
      }),
      providesTags: (_result, _error, id) => [
        "Customers",
        { type: "Customers", id: String(id) },
      ],
    }),

    getCustomerRecurringPlans: builder.query({
      query: (customerId) => ({
        url: `admin/customers/${customerId}/recurringPlans`,
        method: "GET",
      }),
      providesTags: (_r, _e, customerId) => [
        { type: "Customers", id: `recurring-${customerId}` },
      ],
    }),

    updateCustomerRecurringPlan: builder.mutation({
      query: ({ customerId, planId, body }) => ({
        url: `admin/customers/${customerId}/recurringPlans/${planId}`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_r, _e, { customerId }) => [
        { type: "Customers", id: `recurring-${customerId}` },
        { type: "Customers", id: String(customerId) },
        "Orders",
      ],
    }),

    addCustomer: builder.mutation({
      query: (body) => ({
        url: "admin/addCustomer",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Customers"],
    }),

    editCustomer: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/updateCustomer/${id}`,
        method: "PATCH",
        body,
      }),
    }),

    getOrdersCount: builder.query({
      query: (params = {}) => ({
        url: "admin/ordersCount",
        method: "GET",
        params: orderListQueryParams({ ...params, page: 1, limit: 1 }),
      }),
      providesTags: ["Orders"],
      // Avoid refetching on every sidebar/page remount; mutations still invalidate via tags.
      refetchOnMountOrArgChange: 60,
      keepUnusedDataFor: 120,
      transformResponse: (response) => {
        const root = response?.data !== undefined ? response : { data: response };
        const d = root.data && typeof root.data === "object" ? root.data : {};
        const has = (key) => Object.prototype.hasOwnProperty.call(d, key);
        const newOrders = d.newOrders ?? d.NewOrders;
        const legacyMetrics =
          !has("newOrders") &&
          !has("NewOrders") &&
          !has("repeatOrders");
        const activeOrders = has("activeOrders")
          ? d.activeOrders
          : d.pendingOrders;
        return {
          ...root,
          data: {
            ...d,
            newOrders: newOrders ?? 0,
            activeOrders: activeOrders ?? 0,
            repeatOrders: d.repeatOrders ?? 0,
            ordersCountLegacy: legacyMetrics,
          },
        };
      },
    }),

    getAllOrder: builder.query({
      query: (params = {}) => ({
        url: "admin/allOrderDetails",
        method: "GET",
        params: orderListQueryParams(params),
      }),
      providesTags: ["Orders"],
      refetchOnMountOrArgChange: 30,
      keepUnusedDataFor: 60,
    }),

    getPendingOrders: builder.query({
      query: (params = {}) => ({
        url: "admin/pendingOrders",
        method: "GET",
        params: orderListQueryParams(params),
      }),
      providesTags: ["Orders"],
      refetchOnMountOrArgChange: 30,
      keepUnusedDataFor: 60,
    }),

    getBookingAssignableShops: builder.query({
      query: (bookingId) => ({
        url: `admin/bookings/${bookingId}/assignableShops`,
        method: "GET",
      }),
    }),

    assignBookingToShop: builder.mutation({
      query: ({ bookingId, laundryShopId }) => ({
        url: `admin/bookings/${bookingId}/assignShop`,
        method: "PATCH",
        body: { laundryShopId },
      }),
      invalidatesTags: ["Orders"],
    }),

    getAllCompleteOrders: builder.query({
      query: (params = {}) => ({
        url: "admin/completeOrders",
        method: "GET",
        params: orderListQueryParams(params),
      }),
      providesTags: ["Orders"],
      refetchOnMountOrArgChange: 30,
      keepUnusedDataFor: 60,
    }),

    getCancelledOrders: builder.query({
      query: (params = {}) => ({
        url: "admin/allCancelOrders",
        method: "GET",
        params: orderListQueryParams(params),
      }),
      providesTags: ["Orders"],
      refetchOnMountOrArgChange: 30,
      keepUnusedDataFor: 60,
    }),

    getOnHoldBookings: builder.query({
      query: (params = {}) => ({
        url: "admin/getOnHoldBookings",
        method: "GET",
        params: orderListQueryParams(params),
      }),
      providesTags: ["Orders"],
      refetchOnMountOrArgChange: 30,
      keepUnusedDataFor: 60,
    }),

    /** params: { search, zoneId, startDate, endDate, sortBy, sortDir, page, limit, export } */
    getPaymentFailures: builder.query({
      query: (params = {}) => ({
        url: "admin/payment-failures",
        method: "GET",
        params: listQueryParams(params),
      }),
      providesTags: ["PaymentFailures"],
    }),

    /** params: { reason, zoneId, startDate, endDate, search, page, limit, export } */
    getActionRequiredOrders: builder.query({
      query: (params = {}) => ({
        url: "admin/action-required-orders",
        method: "GET",
        params: listQueryParams(params),
      }),
      providesTags: ["ActionRequiredOrders", "PaymentFailures", "Orders"],
      refetchOnMountOrArgChange: true,
    }),

    resolvePaymentFailure: builder.mutation({
      query: ({ bookingId, body }) => ({
        url: `admin/payment-failures/${bookingId}/resolve`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["PaymentFailures", "Orders"],
    }),

    getAllOrderStatuses: builder.query({
      query: () => ({
        url: "admin/allOrderStatuses",
        method: "GET",
      }),
      refetchOnMountOrArgChange: 300,
      keepUnusedDataFor: 600,
    }),

    /** params: { search, zoneId, status, startDate, endDate, page, limit, export } */
    getShopsData: builder.query({
      query: (params = {}) => ({
        url: "admin/getShopsData",
        method: "GET",
        params: listQueryParams(params),
      }),
      providesTags: ["Shops"],
    }),

    getShopDetails: builder.query({
      query: (id) => ({
        url: `admin/singleShopData/${id}`,
        method: "GET",
      }),
    }),

    /** Admin earnings per shop (Shop Management → Admin earnings). */
    getAdminEarningsByShop: builder.query({
      query: ({ period, startDate, endDate, search } = {}) => ({
        url: "admin/adminEarnings",
        method: "GET",
        params: { period, startDate, endDate, search },
      }),
      providesTags: ["AgentSettlement"],
    }),

    /** Admin earnings per order for one shop (shop detail → Admin earnings tab). */
    getShopAdminEarnings: builder.query({
      query: ({ shopId, period, startDate, endDate, page, limit, search } = {}) => ({
        url: `admin/singleShopData/${shopId}/adminEarnings`,
        method: "GET",
        params: { period, startDate, endDate, page, limit, search },
      }),
      providesTags: ["AgentSettlement"],
    }),

    getShopRevenue: builder.query({
      query: ({ shopId, period, startDate, endDate, page, limit } = {}) => ({
        url: `admin/singleShopData/${shopId}/revenue`,
        method: "GET",
        params: { period, startDate, endDate, page, limit },
      }),
      providesTags: ["AgentSettlement"],
    }),

    getShopCustomers: builder.query({
      query: ({ shopId, top = 10, returningOnly } = {}) => ({
        url: `admin/singleShopData/${shopId}/customers`,
        method: "GET",
        params: {
          top,
          ...(returningOnly ? { returningOnly: 1 } : {}),
        },
      }),
      providesTags: (_r, _e, arg) => [
        { type: "Customers", id: `shop-${arg?.shopId}` },
        "Customers",
      ],
    }),

    excludeCustomerFromShop: builder.mutation({
      query: ({ customerId, shopId, reason } = {}) => ({
        url: "admin/customerShopExclusions",
        method: "POST",
        body: { customerId, shopId, reason },
      }),
      invalidatesTags: ["Customers", "Shops"],
    }),

    includeCustomerForShop: builder.mutation({
      query: ({ customerId, shopId } = {}) => ({
        url: "admin/customerShopExclusions",
        method: "DELETE",
        body: { customerId, shopId },
      }),
      invalidatesTags: ["Customers", "Shops"],
    }),

    getCustomerAssignableShops: builder.query({
      query: (customerId) => ({
        url: `admin/customers/${customerId}/assignableShops`,
        method: "GET",
      }),
      providesTags: (_r, _e, customerId) => [
        { type: "Customers", id: `assignable-${customerId}` },
        "Customers",
      ],
    }),

    assignCustomerToShop: builder.mutation({
      query: ({ customerId, shopId, note, sourceShopId } = {}) => ({
        url: `admin/customers/${customerId}/shop-assignment`,
        method: "POST",
        body: { shopId, note, sourceShopId },
      }),
      invalidatesTags: ["Customers", "Shops"],
    }),

    clearCustomerShopAssignment: builder.mutation({
      query: ({ customerId, mode = "unlink", note } = {}) => ({
        url: `admin/customers/${customerId}/shop-assignment`,
        method: "DELETE",
        body: { mode, note },
      }),
      invalidatesTags: ["Customers", "Shops"],
    }),

    getCustomerRoutingEvents: builder.query({
      query: ({ customerId, limit } = {}) => ({
        url: `admin/customers/${customerId}/routing-events`,
        method: "GET",
        params: limit ? { limit } : undefined,
      }),
      providesTags: (_r, _e, arg) => [
        { type: "Customers", id: `routing-${arg?.customerId}` },
        "Customers",
      ],
    }),

    getShopRoutingEvents: builder.query({
      query: ({ shopId, limit } = {}) => ({
        url: `admin/singleShopData/${shopId}/routing-events`,
        method: "GET",
        params: limit ? { limit } : undefined,
      }),
      providesTags: (_r, _e, arg) => [
        { type: "Customers", id: `shop-routing-${arg?.shopId}` },
        "Customers",
      ],
    }),

    getShopAssignmentPolicy: builder.query({
      query: (shopUserId) => ({
        url: `admin/shopAssignmentPolicy/${shopUserId}`,
        method: "GET",
      }),
      providesTags: ["ShopAssignmentPolicy"],
    }),

    getShopLiveOps: builder.query({
      query: ({ shopUserId, day = "today" } = {}) => ({
        url: `admin/shopLiveOps/${shopUserId}`,
        method: "GET",
        params: { day },
      }),
      providesTags: (_r, _e, arg) => [
        { type: "Shops", id: `live-ops-${arg?.shopUserId}` },
        "Shops",
      ],
    }),

    updateShopAssignmentPolicy: builder.mutation({
      query: ({ shopUserId, ...body }) => ({
        url: `admin/shopAssignmentPolicy/${shopUserId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["ShopAssignmentPolicy", "Shops"],
    }),

    // Agent registration flow (sequence: 1 register, 2 address, 3 business info)
    registerAgent: builder.mutation({
      query: (body) => ({
        url: "admin/registerAgent",
        method: "POST",
        body,
      }),
      invalidatesTags: ["PendingAgents", "Shops"],
    }),

    getPendingAgents: builder.query({
      query: () => ({
        url: "admin/pendingAgents",
        method: "GET",
      }),
      providesTags: ["PendingAgents"],
    }),

    getRejectedAgents: builder.query({
      query: () => ({
        url: "admin/rejectedAgents",
        method: "GET",
      }),
      providesTags: ["RejectedAgents"],
    }),

    /** Everything a shop gave when it registered (review screen). */
    getAgentRegistration: builder.query({
      query: (agentId) => ({
        url: `admin/agents/${agentId}/registration`,
        method: "GET",
      }),
      providesTags: (result, error, agentId) => [{ type: "AgentRegistration", id: agentId }],
    }),

    /** Physical shop visits: { checklist, registered: { services, machinery }, visits } */
    getShopVisits: builder.query({
      query: (agentId) => ({ url: `admin/agents/${agentId}/visits`, method: "GET" }),
      providesTags: (result, error, agentId) => [{ type: "ShopVisits", id: agentId }],
    }),

    getShopVisit: builder.query({
      query: ({ agentId, visitId }) => ({ url: `admin/agents/${agentId}/visits/${visitId}`, method: "GET" }),
      providesTags: (result, error, { visitId }) => [{ type: "ShopVisits", id: `visit-${visitId}` }],
    }),

    createShopVisit: builder.mutation({
      query: ({ agentId, body }) => ({ url: `admin/agents/${agentId}/visits`, method: "POST", body }),
      invalidatesTags: (result, error, { agentId }) => [
        { type: "ShopVisits", id: agentId },
        { type: "AgentRegistration", id: agentId },
      ],
    }),

    updateAgentApproval: builder.mutation({
      query: ({ agentId, body }) => ({
        url: `admin/agents/${agentId}/approval`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (result, error, { agentId }) => [
        "PendingAgents",
        "RejectedAgents",
        "Shops",
        { type: "AgentRegistration", id: agentId },
      ],
    }),

    /** params: { search, page, limit, export } */
    getAgentsCashDue: builder.query({
      query: (params = {}) => ({
        url: "admin/agents/cash-due",
        method: "GET",
        params: listQueryParams(params),
      }),
      providesTags: ["AgentSettlement"],
    }),

    getPendingRemittances: builder.query({
      query: (params = {}) => ({
        url: "admin/agents/remittances/pending",
        method: "GET",
        params,
      }),
      providesTags: ["AgentSettlement"],
    }),

    getPendingWithdrawals: builder.query({
      query: (params = {}) => ({
        url: "admin/agents/withdrawals/pending",
        method: "GET",
        params,
      }),
      providesTags: ["AgentSettlement"],
    }),

    approveWithdrawal: builder.mutation({
      query: ({ withdrawalId, body }) => ({
        url: `admin/agents/withdrawals/${withdrawalId}/approve`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["AgentSettlement"],
    }),

    rejectWithdrawal: builder.mutation({
      query: ({ withdrawalId, body }) => ({
        url: `admin/agents/withdrawals/${withdrawalId}/reject`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["AgentSettlement"],
    }),

    getShopPayoutAccount: builder.query({
      query: (shopId) => ({
        url: `admin/shops/${shopId}/payout-account`,
        method: "GET",
      }),
      providesTags: ["AgentSettlement"],
    }),

    // Read-only: the bank the shop added in Stripe onboarding (name, sort code, last 4).
    getShopPayoutBank: builder.query({
      query: (shopId) => ({
        url: `admin/shops/${shopId}/payout-account/bank`,
        method: "GET",
      }),
      providesTags: ["AgentSettlement"],
    }),

    ensureShopPayoutAccount: builder.mutation({
      query: (shopId) => ({
        url: `admin/shops/${shopId}/payout-account/ensure`,
        method: "POST",
      }),
      invalidatesTags: ["AgentSettlement"],
    }),

    createShopPayoutOnboardingLink: builder.mutation({
      query: (shopId) => ({
        url: `admin/shops/${shopId}/payout-account/onboarding-link`,
        method: "POST",
      }),
      invalidatesTags: ["AgentSettlement"],
    }),

    getAgentSettlement: builder.query({
      query: (idOrArgs) => {
        const shopId = idOrArgs?.shopId;
        const agentId = idOrArgs?.agentId ?? idOrArgs;
        return {
          url: shopId
            ? `admin/shops/${shopId}/settlement`
            : `admin/agents/${agentId}/settlement`,
          method: "GET",
        };
      },
      providesTags: ["AgentSettlement"],
    }),

    getAgentSettlementDetail: builder.query({
      query: ({
        shopId,
        agentId,
        ordersPage,
        ordersLimit,
        ledgerPage,
        ledgerLimit,
        ledgerRail,
        ledgerType,
      } = {}) => ({
        url: shopId
          ? `admin/shops/${shopId}/settlement-detail`
          : `admin/agents/${agentId}/settlement-detail`,
        method: "GET",
        params: {
          ordersPage,
          ordersLimit,
          ledgerPage,
          ledgerLimit,
          ledgerRail,
          ledgerType,
        },
      }),
      providesTags: ["AgentSettlement"],
    }),

    getNotifyLogs: builder.query({
      query: (params = {}) => ({
        url: "admin/notify-logs",
        method: "GET",
        params,
      }),
      providesTags: ["NotifyLogs"],
    }),

    searchNotificationRecipients: builder.query({
      query: (params = {}) => ({
        url: "admin/notifications/recipients/search",
        method: "GET",
        params,
      }),
    }),

    previewAdminNotification: builder.mutation({
      query: (body) => ({
        url: "admin/notifications/preview",
        method: "POST",
        body,
      }),
    }),

    sendAdminNotification: builder.mutation({
      query: (body) => ({
        url: "admin/notifications/send",
        method: "POST",
        body,
      }),
    }),

    getAppReleases: builder.query({
      query: () => ({
        url: "admin/notifications/app-updates",
        method: "GET",
      }),
      providesTags: ["AppReleases"],
    }),

    updateAppRelease: builder.mutation({
      query: ({ app, platform, ...body }) => ({
        url: `admin/notifications/app-updates/${app}/${platform}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["AppReleases"],
    }),

    notifyAppRelease: builder.mutation({
      query: ({ app, platform }) => ({
        url: `admin/notifications/app-updates/${app}/${platform}/notify`,
        method: "POST",
      }),
      invalidatesTags: ["AppReleases"],
    }),

    getAdminNotificationPreferences: builder.query({
      query: () => ({
        url: "admin/notification-preferences",
        method: "GET",
      }),
      providesTags: ["AdminNotificationPreferences"],
    }),

    updateAdminNotificationPreferences: builder.mutation({
      query: (body) => ({
        url: "admin/notification-preferences",
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["AdminNotificationPreferences"],
    }),

    getAdminAlerts: builder.query({
      query: () => ({ url: "admin/notification-preferences/alerts", method: "GET" }),
      providesTags: ["AdminAlerts"],
    }),

    /** One alert by id; without an id all of them. */
    markAdminAlertsRead: builder.mutation({
      query: (id) => ({
        url: "admin/notification-preferences/alerts/read",
        method: "POST",
        body: id ? { id } : {},
      }),
      invalidatesTags: ["AdminAlerts"],
    }),

    demoAdminNotificationAlert: builder.mutation({
      query: (body) => ({
        url: "admin/notification-preferences/demo",
        method: "POST",
        body,
      }),
    }),

    registerAdminFcmToken: builder.mutation({
      query: (body) => ({
        url: "admin/notification-preferences/register-fcm",
        method: "POST",
        body,
      }),
    }),

    getServiceComparison: builder.query({
      query: (bookingId) => ({
        url: `admin/bookings/${bookingId}/service-comparison`,
        method: "GET",
      }),
    }),

    confirmCashRemittance: builder.mutation({
      query: ({ remittanceId, body }) => ({
        url: `admin/agents/remittances/${remittanceId}/confirm`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["AgentSettlement"],
    }),

    rejectCashRemittance: builder.mutation({
      query: ({ remittanceId, body }) => ({
        url: `admin/agents/remittances/${remittanceId}/reject`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["AgentSettlement"],
    }),

    recordCashSettlement: builder.mutation({
      query: ({ shopId, agentId, body }) => ({
        url: shopId
          ? `admin/shops/${shopId}/cash-settlement`
          : `admin/agents/${agentId}/cash-settlement`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["AgentSettlement"],
    }),

    recordAgentPayout: builder.mutation({
      query: ({ shopId, agentId, body }) => ({
        url: shopId
          ? `admin/shops/${shopId}/payout`
          : `admin/agents/${agentId}/payout`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["AgentSettlement"],
    }),

    recordSettlementAdjustment: builder.mutation({
      query: ({ shopId, agentId, body }) => ({
        url: shopId
          ? `admin/shops/${shopId}/settlement-adjustment`
          : `admin/agents/${agentId}/settlement-adjustment`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["AgentSettlement"],
    }),

    syncAgentWallets: builder.mutation({
      query: (body = {}) => ({
        url: "admin/agents/wallet-sync",
        method: "POST",
        body,
      }),
      invalidatesTags: ["AgentSettlement"],
    }),

    addAgentAddress: builder.mutation({
      query: ({ userId, body }) => ({
        url: `admin/addAgentAddress/${userId}`,
        method: "POST",
        body,
      }),
    }),
    addAgentBusinessInfo: builder.mutation({
      query: ({ userId, body }) => ({
        url: `admin/addAgentBusinessInfo/${userId}`,
        method: "POST",
        body,
      }),
    }),
    getBusinessInformation: builder.query({
      query: (agentId) => ({
        url: adminShopBusinessInfoPath(agentId),
        method: "GET",
      }),
    }),

    editShop: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/updateLaundryShop/${id}`,
        method: "PATCH",
        body,
      }),
    }),

    deleteShop: builder.mutation({
      query: (id) => ({
        url: `admin/deleteShop/${id}`,
        method: "DELETE",
      }),
    }),

    getAllZones: builder.query({
      query: () => ({
        url: "admin/getZones",
        method: "GET",
        credentials: "include",
      }),
      providesTags: [{ type: "Zones", id: "LIST" }],
      // Mutations invalidate LIST; keep a short mount window for other pages sharing this query.
      refetchOnMountOrArgChange: 60,
      keepUnusedDataFor: 300,
    }),
    getZoneById: builder.query({
      query: (id) => ({
        url: `admin/getZoneById/${id}`,
        method: "GET",
        credentials: "include",
      }),
      // Normalize cache key so number/string ids share one entry + matching tags.
      serializeQueryArgs: ({ queryArgs }) => String(queryArgs),
      providesTags: (result, error, id) => [{ type: "Zones", id: String(id) }],
    }),
    getZoneCatalog: builder.query({
      query: (zoneId) => ({
        url: `admin/zones/${zoneId}/catalog`,
        method: "GET",
        credentials: "include",
      }),
      providesTags: (result, error, zoneId) => [
        { type: "ZoneCatalog", id: String(zoneId) },
      ],
    }),
    upsertZoneCatalogOverride: builder.mutation({
      query: ({ zoneId, body }) => ({
        url: `admin/zones/${zoneId}/catalog/overrides`,
        method: "POST",
        body,
        credentials: "include",
      }),
      invalidatesTags: (result, error, { zoneId }) => [
        { type: "ZoneCatalog", id: String(zoneId) },
      ],
    }),
    resetZoneCatalogOverride: builder.mutation({
      query: ({ zoneId, body }) => ({
        url: `admin/zones/${zoneId}/catalog/overrides/reset`,
        method: "POST",
        body,
        credentials: "include",
      }),
      invalidatesTags: (result, error, { zoneId }) => [
        { type: "ZoneCatalog", id: String(zoneId) },
      ],
    }),
    copyZoneCatalogOverrides: builder.mutation({
      query: ({ zoneId, body }) => ({
        url: `admin/zones/${zoneId}/catalog/overrides/copy`,
        method: "POST",
        body,
        credentials: "include",
      }),
      invalidatesTags: (result, error, { zoneId }) => [
        { type: "ZoneCatalog", id: String(zoneId) },
      ],
    }),
    getAllCountries: builder.query({
      query: () => ({
        url: "admin/getCountries",
        method: "GET",
        credentials: "include",
      }),
    }),

    getCitiesByCountryId: builder.query({
      query: (countryId) => ({
        url: `admin/getCitiesByCountryId/${countryId}`,
        method: "GET",
        credentials: "include",
      }),
    }),

    getAllCities: builder.query({
      query: () => ({
        url: "admin/getCities",
        method: "GET",
        credentials: "include",
      }),
    }),

    addCountry: builder.mutation({
      query: (body) => ({
        url: "admin/addCountries",
        method: "POST",
        body,
        credentials: "include",
      }),
    }),

    editCountry: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/updateCountry/${id}`,
        method: "PUT",
        body,
        credentials: "include",
      }),
    }),

    deleteCountry: builder.mutation({
      query: (id) => ({
        url: `admin/deleteCountry/${id}`,
        method: "DELETE",
        credentials: "include",
      }),
    }),

    addCity: builder.mutation({
      query: (body) => ({
        url: "admin/addCities",
        method: "POST",
        body,
        credentials: "include",
      }),
    }),

    editCity: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/updateCity/${id}`,
        method: "PUT",
        body,
        credentials: "include",
      }),
    }),

    deleteCity: builder.mutation({
      query: (id) => ({
        url: `admin/deleteCity/${id}`,
        method: "DELETE",
        credentials: "include",
      }),
    }),

    getUnitsDistanceAndCurrency: builder.query({
      query: (type) => ({
        url: `admin/getUnitsDistanceAndCurrency?type=${type}`,
        method: "GET",
        credentials: "include",
      }),
    }),

    addZoneByPostcodes: builder.mutation({
      query: (body) => ({
        url: "admin/addZoneByPostcodes",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Zones", id: "LIST" }],
    }),

    editZoneByPostcodes: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/editZoneByPostcodes/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Zones", id: "LIST" },
        { type: "Zones", id: String(id) },
      ],
    }),

    deleteZone: builder.mutation({
      query: (zoneId) => ({
        url: `admin/delete-zone?zoneId=${zoneId}`,
        method: "DELETE",
      }),
      invalidatesTags: (result, error, zoneId) => [
        { type: "Zones", id: "LIST" },
        { type: "Zones", id: String(zoneId) },
      ],
    }),

    updateDriver: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/updateDriver/${id}`,
        method: "PATCH",
        body,
      }),
    }),

    /** What a shop driver / manager may do in the shop app: { ceiling, overrides, effective }. */
    getDriverCapabilities: builder.query({
      query: (id) => ({ url: `admin/driverCapabilities/${id}`, method: "GET" }),
      keepUnusedDataFor: 0,
    }),

    /** body: { capabilities: { canAcceptOrders: true, … } } (only switches the role allows). */
    setDriverCapabilities: builder.mutation({
      query: ({ id, capabilities }) => ({
        url: `admin/driverCapabilities/${id}`,
        method: "PUT",
        body: { capabilities },
      }),
    }),

    addDriverByLaundryShop: builder.mutation({
      query: (body) => ({
        url: "admin/addDriverByLaundryShop",
        method: "POST",
        body,
      }),
    }),

    /** params: { includeInactive: 1 } → directory view incl. blocked drivers (default active-only for pickers) */
    getAllDriverMiniDetails: builder.query({
      query: (params = {}) => ({
        url: "admin/allDriverMiniDetails",
        method: "GET",
        params: listQueryParams(params),
      }),
    }),

    getSpecificDriverDetail: builder.query({
      query: (driverId) => ({
        url: `admin/specificdriverDetail/${driverId}`,
        method: "GET",
      }),
    }),

    deleteDriver: builder.mutation({
      query: (id) => ({
        url: `admin/deleteDriver/${id}`,
        method: "DELETE",
      }),
    }),

    getOrderForEdit: builder.query({
      query: (orderId) => ({
        url: `admin/getOrderForEdit/${orderId}`,
        method: "GET",
      }),
      providesTags: (_r, _e, orderId) => [{ type: "Orders", id: orderId }],
    }),

    getLiveTracking: builder.query({
      query: (bookingId) => ({ url: `admin/live-tracking/${bookingId}`, method: "GET" }),
    }),

    getRefundPreview: builder.query({
      query: ({ bookingId, amount }) => {
        const q =
          amount != null && amount !== ""
            ? `?amount=${encodeURIComponent(amount)}`
            : "";
        return {
          url: `admin/bookings/${bookingId}/refund-preview${q}`,
          method: "GET",
        };
      },
      providesTags: (_r, _e, arg) => [{ type: "Orders", id: arg.bookingId }],
    }),

    listBookingRefunds: builder.query({
      query: (bookingId) => ({
        url: `admin/bookings/${bookingId}/refunds`,
        method: "GET",
      }),
      providesTags: (_r, _e, bookingId) => [{ type: "Orders", id: bookingId }],
    }),

    issueBookingRefund: builder.mutation({
      query: ({ bookingId, body }) => ({
        url: `admin/bookings/${bookingId}/refund`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_r, _e, arg) => [
        "Orders",
        "AgentSettlement",
        { type: "Orders", id: arg.bookingId },
      ],
    }),

    retryAutomaticRefund: builder.mutation({
      query: ({ bookingId, retryId }) => ({
        url: `admin/bookings/${bookingId}/refund-retries/${retryId}/retry`,
        method: "POST",
      }),
      invalidatesTags: (_r, _e, arg) => [
        "Orders",
        "AgentSettlement",
        { type: "Orders", id: arg.bookingId },
      ],
    }),

    cancelAutomaticRefund: builder.mutation({
      query: ({ bookingId, retryId }) => ({
        url: `admin/bookings/${bookingId}/refund-retries/${retryId}/cancel`,
        method: "POST",
      }),
      invalidatesTags: (_r, _e, arg) => [{ type: "Orders", id: arg.bookingId }],
    }),

    changeOrderPaymentMethod: builder.mutation({
      query: ({ bookingId, body }) => ({
        url: `admin/bookings/${bookingId}/payment-method`,
        method: "PATCH",
        body, // { method: "cash"|"card", reasonCode?, reason, note? }
      }),
      invalidatesTags: (_r, _e, arg) => [
        "Orders",
        "AgentSettlement",
        "PaymentFailures",
        "ActionRequiredOrders",
        { type: "Orders", id: arg.bookingId },
      ],
    }),

    getServiceDetailWithBookingSelection: builder.query({
      query: (bookingId) => ({
        url: `admin/serviceDetailWithBookingSelection/${bookingId}`,
        method: "GET",
      }),
    }),

    getOrderItemsSheet: builder.query({
      query: (bookingId) => ({
        url: `admin/orderItemsSheet?bookingId=${bookingId}`,
        method: "GET",
      }),
    }),

    invoiceCreation: builder.query({
      query: (bookingId) => ({
        url: `admin/invoiceCreation/${bookingId}`,
        method: "GET",
      }),
    }),

    printLabelData: builder.query({
      query: (bookingId) => ({
        url: `admin/printLabelData/${bookingId}`,
        method: "GET",
      }),
    }),

    getShopPrinter: builder.query({
      query: (shopId) => ({
        url: `admin/shops/${shopId}/printer`,
        method: "GET",
      }),
      providesTags: (_r, _e, shopId) => [{ type: "ShopPrinter", id: shopId }],
    }),

    putShopPrinter: builder.mutation({
      query: ({ shopId, body }) => ({
        url: `admin/shops/${shopId}/printer`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (_r, _e, { shopId }) => [{ type: "ShopPrinter", id: shopId }],
    }),

    testShopPrinter: builder.mutation({
      query: (shopId) => ({
        url: `admin/shops/${shopId}/printer/test`,
        method: "POST",
        body: {},
      }),
    }),

    getShopPrintJob: builder.query({
      query: ({ shopId, jobId }) => ({
        url: `admin/shops/${shopId}/printer/jobs/${jobId}`,
        method: "GET",
      }),
      keepUnusedDataFor: 0,
    }),

    printBookingTagsStar: builder.mutation({
      query: ({ bookingId }) => ({
        url: `admin/bookings/${bookingId}/print/tags`,
        method: "POST",
        body: {},
      }),
    }),

    getBookingPrintJob: builder.query({
      query: ({ bookingId, jobId }) => ({
        url: `admin/bookings/${bookingId}/print/jobs/${jobId}`,
        method: "GET",
      }),
      keepUnusedDataFor: 0,
    }),

    editOrder: builder.mutation({
      query: ({ orderId, body }) => ({
        url: `admin/editOrder/${orderId}`,
        method: "PATCH",
        body,
      }),
      // Saving can add a code or automatic promotions, so the order's promotions are read again.
      invalidatesTags: (_r, _e, { orderId }) => [{ type: "Orders", id: orderId }, "Orders", "Promotions"],
    }),

    // Every order of the recurring series this order belongs to, and its start.
    getOrderRecurringSeries: builder.query({
      query: (orderId) => ({
        url: `admin/orders/${orderId}/recurringSeries`,
        method: "GET",
      }),
      providesTags: (_r, _e, orderId) => [{ type: "Orders", id: `series-${orderId}` }, "Orders"],
    }),

    // Change or remove (amount 0) the tip of the series this order belongs to.
    setOrderRecurringTip: builder.mutation({
      query: ({ orderId, amount }) => ({
        url: `admin/orders/${orderId}/recurringPlan/tip`,
        method: "POST",
        body: { amount },
      }),
      invalidatesTags: ["Orders", "Customers"],
    }),

    setCustomerRecurringTip: builder.mutation({
      query: ({ customerId, planId, amount }) => ({
        url: `admin/customers/${customerId}/recurringPlans/${planId}/tip`,
        method: "POST",
        body: { amount },
      }),
      invalidatesTags: (_r, _e, { customerId }) => [
        { type: "Customers", id: `recurring-${customerId}` },
        "Orders",
      ],
    }),

    // On-hold reminders: status for an order, remind by hand, per-shop automatic switch.
    getOrderOnHoldReminder: builder.query({
      query: (orderId) => ({ url: `admin/orders/${orderId}/on-hold/reminder`, method: "GET" }),
      providesTags: (_r, _e, orderId) => [{ type: "Orders", id: `onhold-reminder-${orderId}` }],
    }),
    sendOrderOnHoldReminder: builder.mutation({
      query: (orderId) => ({ url: `admin/orders/${orderId}/on-hold/remind`, method: "POST" }),
      invalidatesTags: (_r, _e, orderId) => [{ type: "Orders", id: `onhold-reminder-${orderId}` }],
    }),
    // Which invoice line an on-hold item is about (and add-ons to drop with it).
    setOnHoldLine: builder.mutation({
      query: ({ onHoldId, ...body }) => ({
        url: `admin/onHoldLine/${onHoldId}`,
        method: "PATCH",
        body,
      }),
    }),
    // Office on-hold tools: what can go on hold, put more on hold, take one off.
    getOnHoldCandidates: builder.query({
      query: (bookingId) => ({ url: `admin/onHoldCandidates/${bookingId}`, method: "GET" }),
      keepUnusedDataFor: 0,
    }),
    addOnHoldItems: builder.mutation({
      // body: FormData with records (JSON) and onHoldImg files (records[i].photoIndex)
      query: (formData) => ({ url: "admin/onHoldAdd", method: "POST", body: formData, formData: true }),
    }),
    withdrawOnHold: builder.mutation({
      query: (body) => ({ url: "admin/onHoldWithdraw", method: "POST", body }),
    }),
    getShopOnHoldReminder: builder.query({
      query: (businessId) => ({ url: `admin/shops/business/${businessId}/on-hold-reminder`, method: "GET" }),
      providesTags: (_r, _e, businessId) => [{ type: "Shops", id: `onhold-reminder-${businessId}` }],
    }),
    setShopOnHoldReminder: builder.mutation({
      query: ({ businessId, onHoldAutoReminder }) => ({
        url: `admin/shops/business/${businessId}/on-hold-reminder`,
        method: "PUT",
        body: { onHoldAutoReminder },
      }),
      invalidatesTags: (_r, _e, { businessId }) => [
        { type: "Shops", id: `onhold-reminder-${businessId}` },
        "Orders",
      ],
    }),

    updateOrderRecurringPlan: builder.mutation({
      query: ({ orderId, body }) => ({
        url: `admin/orders/${orderId}/recurringPlan`,
        method: "POST",
        body,
      }),
      // Also the customer's Recurring tab (it caches per customer).
      invalidatesTags: (_r, _e, { orderId }) => [{ type: "Orders", id: orderId }, "Orders", "Customers"],
    }),

    deleteOrder: builder.mutation({
      query: (id) => ({
        url: `admin/deleteOrder/${id}`,
        method: "DELETE",
      }),
    }),

    getAllEmployeesWithShopInfo: builder.query({
      query: () => ({
        url: "admin/getAllEmployeesWithShopInfo",
        method: "GET",
      }),
    }),

    /** One shop employee's full page: profile, shop, live jobs, history, attempts, tickets. */
    /** One driver's trips and hours; days are YYYY-MM-DD on the shop's clock. */
    getDriverHours: builder.query({
      query: ({ driverId, from, to }) => ({
        url: `admin/driverHours/${driverId}?${new URLSearchParams({ from, to })}`,
        method: "GET",
      }),
    }),

    correctDriverTrip: builder.mutation({
      query: ({ driverId, tripId, ...body }) => ({
        url: `admin/driverHours/${driverId}/trips/${tripId}`,
        method: "PATCH",
        body,
      }),
    }),

    /** Without a shiftId: a new shift. */
    saveDriverShift: builder.mutation({
      query: ({ driverId, shiftId, ...body }) => ({
        url: `admin/driverHours/${driverId}/shifts${shiftId ? `/${shiftId}` : ""}`,
        method: shiftId ? "PATCH" : "POST",
        body,
      }),
    }),

    /** action: start | pause | resume | end; when (end): now | last_job. */
    controlDriverShift: builder.mutation({
      query: ({ driverId, ...body }) => ({ url: `admin/driverHours/${driverId}/shift`, method: "PATCH", body }),
    }),

    deleteDriverShift: builder.mutation({
      query: ({ driverId, shiftId, reason }) => ({ url: `admin/driverHours/${driverId}/shifts/${shiftId}`, method: "DELETE", body: { reason } }),
    }),

    getShopEmployeeOverview: builder.query({
      query: (employeeId) => ({
        url: `admin/shopEmployees/${employeeId}/overview`,
        method: "GET",
      }),
    }),

    /** params: { includeInactive: 1 } → directory view incl. deactivated staff (default active-only) */
    getAdminEmployees: builder.query({
      query: (params = {}) => ({
        url: "admin/getAdminEmployess",
        method: "GET",
        params: listQueryParams(params),
      }),
    }),

    getAllRoles: builder.query({
      query: (audience) => ({
        url: "admin/getAllRoles",
        method: "GET",
        params: audience ? { audience } : undefined,
      }),
    }),

    getFeatures: builder.query({
      query: () => ({
        url: "admin/getFeatures",
        method: "GET",
      }),
    }),

    addFeature: builder.mutation({
      query: (body) => ({
        url: "admin/addfeatures",
        method: "POST",
        body,
      }),
    }),

    addLaundryRole: builder.mutation({
      query: (body) => ({
        url: "admin/AddLaundryRoles",
        method: "POST",
        body,
      }),
    }),

    updateRole: builder.mutation({
      query: (body) => ({
        url: "admin/updateRoles",
        method: "PUT",
        body,
      }),
    }),

    reportsTopServices: builder.query({
      query: (params = {}) => reportQuery("admin/reports/top-services", params),
    }),

    reportsHourly: builder.query({
      query: (params = {}) => reportQuery("admin/reports/hourly", params),
    }),

    reportsOnHold: builder.query({
      query: (params = {}) => reportQuery("admin/reports/on-hold", params),
    }),

    reportsServiceDemand: builder.query({
      query: (params = {}) => reportQuery("admin/reports/service-demand", params),
    }),

    reportsTopShops: builder.query({
      query: (params = {}) => reportQuery("admin/reports/top-shops", params),
    }),

    reportsDailyEarnings: builder.query({
      query: (params = {}) => reportQuery("admin/reports/daily-earnings", params),
    }),

    reportsDailyEarningsByZone: builder.query({
      query: (params = {}) => reportQuery("admin/reports/daily-earnings/zone", params),
    }),

    reportsDailyEarningsByShop: builder.query({
      query: (params = {}) => reportQuery("admin/reports/daily-earnings/shop", params),
    }),

    reportsPayments: builder.query({
      query: (params = {}) => reportQuery("admin/reports/payments", params),
    }),

    reportsCancellations: builder.query({
      query: (params = {}) => reportQuery("admin/reports/cancellations", params),
    }),

    reportsCustomers: builder.query({
      query: (params = {}) => reportQuery("admin/reports/customers", params),
    }),

    reportsDrivers: builder.query({
      query: (params = {}) => reportQuery("admin/reports/drivers", params),
    }),

    reportsDriverHours: builder.query({
      query: (params = {}) => reportQuery("admin/reports/driver-hours", params),
    }),

    reportsOverdue: builder.query({
      query: (params = {}) => reportQuery("admin/reports/overdue", params),
    }),

    reportsPromotions: builder.query({
      query: (params = {}) => reportQuery("admin/reports/promotions", params),
      providesTags: ["Promotions"],
    }),

    reportsCampaigns: builder.query({
      query: (params = {}) => reportQuery("admin/reports/campaigns", params),
      providesTags: ["Campaigns", "Promotions"],
    }),

    reportsReviewReasonShops: builder.query({
      query: (params = {}) => reportQuery("admin/reports/review-reason-shops", params),
    }),

    addAdminEmployee: builder.mutation({
      query: (body) => ({
        url: "admin/adinEmployeeAdd",
        method: "POST",
        body,
      }),
    }),

    addAgentEmployee: builder.mutation({
      query: (body) => ({
        url: "admin/addAgentEmployee",
        method: "POST",
        body,
      }),
    }),

    updateAgentEmployee: builder.mutation({
      query: (body) => ({
        url: "admin/updateAgentEmployee",
        method: "PATCH",
        body,
      }),
    }),

    deleteAgentEmployee: builder.mutation({
      query: (id) => ({
        url: `admin/deleteAgentEmployee/${id}`,
        method: "DELETE",
      }),
    }),

    updateAdminEmployee: builder.mutation({
      query: (body) => ({
        url: "admin/updateEmployee",
        method: "PATCH",
        body,
      }),
    }),

    updateAdminEmployeeStatus: builder.mutation({
      query: (body) => ({
        url: "admin/updateEmployeeStatus",
        method: "PATCH",
        body,
      }),
    }),

    deleteAdminEmployee: builder.mutation({
      query: (id) => ({
        url: `admin/deleteAdminEmployee/${id}`,
        method: "DELETE",
      }),
    }),

    addCancellationPolicy: builder.mutation({
      query: (body) => ({
        url: "admin/addCancellationPolicy",
        method: "POST",
        body,
      }),
    }),

    getCancellationPolicies: builder.query({
      query: (params = {}) => {
        const { isActive, isDefault, page, limit, zoneId, search, export: exportMode } = params;
        const queryParams = new URLSearchParams();
        
        if (isActive !== undefined && isActive !== null && isActive !== "") {
          queryParams.append("isActive", isActive);
        }
        if (isDefault !== undefined && isDefault !== null && isDefault !== "") {
          queryParams.append("isDefault", isDefault);
        }
        if (zoneId !== undefined && zoneId !== null && zoneId !== "") {
          queryParams.append("zoneId", zoneId);
        }
        if (page !== undefined && page !== null && page !== "") {
          queryParams.append("page", page);
        }
        if (limit !== undefined && limit !== null && limit !== "") {
          queryParams.append("limit", limit);
        }
        if (search != null && String(search).trim() !== "") {
          queryParams.append("search", String(search).trim());
        }
        if (exportMode === true || exportMode === 1 || exportMode === "1") {
          queryParams.append("export", "1");
        }
        
        const queryString = queryParams.toString();
        const url = queryString 
          ? `admin/getCancellationPolicies?${queryString}`
          : "admin/getCancellationPolicies";
        
        return {
          url,
          method: "GET",
        };
      },
    }),

    updateCancellationPolicy: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/updateCancellationPolicy/${id}`,
        method: "PUT",
        body,
      }),
    }),

    deleteCancellationPolicy: builder.mutation({
      query: (id) => ({
        url: `admin/deleteCancellationPolicy/${id}`,
        method: "DELETE",
      }),
    }),

    createReason: builder.mutation({
      query: (body) => ({
        url: "admin/createReason",
        method: "POST",
        body,
      }),
    }),

    getAllReasons: builder.query({
      query: () => ({
        url: "admin/getAllReasons",
        method: "GET",
      }),
    }),

    deleteReason: builder.mutation({
      query: (reasonId) => ({
        url: `admin/deleteReason/${reasonId}`,
        method: "DELETE",
      }),
    }),

    getAccountDeletionReasons: builder.query({
      query: () => ({
        url: "admin/getAccountDeletionReasons",
        method: "GET",
      }),
      providesTags: ["AccountDeletionReasons"],
    }),

    createAccountDeletionReason: builder.mutation({
      query: (body) => ({
        url: "admin/createAccountDeletionReason",
        method: "POST",
        body,
      }),
      invalidatesTags: ["AccountDeletionReasons"],
    }),

    updateAccountDeletionReason: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/updateAccountDeletionReason/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["AccountDeletionReasons"],
    }),

    deleteAccountDeletionReason: builder.mutation({
      query: (id) => ({
        url: `admin/deleteAccountDeletionReason/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["AccountDeletionReasons"],
    }),

    getReviewReasonCodes: builder.query({
      query: (params = {}) => ({
        url: "admin/getReviewReasonCodes",
        method: "GET",
        params,
      }),
      providesTags: ["ReviewReasonCodes"],
    }),

    createReviewReasonCode: builder.mutation({
      query: (body) => ({
        url: "admin/createReviewReasonCode",
        method: "POST",
        body,
      }),
      invalidatesTags: ["ReviewReasonCodes"],
    }),

    updateReviewReasonCode: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/updateReviewReasonCode/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["ReviewReasonCodes"],
    }),

    deleteReviewReasonCode: builder.mutation({
      query: (id) => ({
        url: `admin/deleteReviewReasonCode/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["ReviewReasonCodes"],
    }),

    reorderReviewReasonCodes: builder.mutation({
      query: (ids) => ({
        url: "admin/reorderReviewReasonCodes",
        method: "PATCH",
        body: { ids },
      }),
      invalidatesTags: ["ReviewReasonCodes"],
    }),

    // ── Support tickets (admin) ─────────────────────────────────────────
    getSupportTickets: builder.query({
      query: (params = {}) => ({
        url: "admin/supportTickets",
        method: "GET",
        params,
      }),
      providesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    getSupportTicketMeta: builder.query({
      query: () => ({ url: "admin/supportTickets/meta", method: "GET" }),
      providesTags: [{ type: "SupportTickets", id: "META" }],
    }),

    getSupportTicketOverview: builder.query({
      query: (days = 30) => ({ url: "admin/supportTickets/overview", method: "GET", params: { days } }),
      providesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    getSupportTicket: builder.query({
      query: (id) => ({ url: `admin/supportTickets/${id}`, method: "GET" }),
      providesTags: (result, error, id) => [{ type: "SupportTickets", id: String(id) }],
    }),

    // body: FormData with channel, body, photos (repeated), askShop, waitForCustomer
    sendSupportTicketMessage: builder.mutation({
      query: ({ id, formData }) => ({
        url: `admin/supportTickets/${id}/messages`,
        method: "POST",
        body: formData,
        formData: true,
      }),
      onQueryStarted: putSupportTicketInCache,
      invalidatesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    setSupportTicketStatus: builder.mutation({
      query: ({ id, status, note }) => ({
        url: `admin/supportTickets/${id}/status`,
        method: "PATCH",
        body: { status, ...(note ? { note } : {}) },
      }),
      onQueryStarted: putSupportTicketInCache,
      invalidatesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    assignSupportTicket: builder.mutation({
      query: ({ id, assigneeId }) => ({
        url: `admin/supportTickets/${id}/assign`,
        method: "PATCH",
        body: { assigneeId: assigneeId ?? null },
      }),
      onQueryStarted: putSupportTicketInCache,
      invalidatesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    setSupportTicketPriority: builder.mutation({
      query: ({ id, priority }) => ({
        url: `admin/supportTickets/${id}/priority`,
        method: "PATCH",
        body: { priority },
      }),
      onQueryStarted: putSupportTicketInCache,
      invalidatesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    setSupportTicketCategory: builder.mutation({
      query: ({ id, categoryCode }) => ({
        url: `admin/supportTickets/${id}/category`,
        method: "PATCH",
        body: { categoryCode },
      }),
      onQueryStarted: putSupportTicketInCache,
      invalidatesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    // Their last message needs no answer ("thanks!"): takes it off the waiting list.
    skipSupportTicketReply: builder.mutation({
      query: ({ id }) => ({ url: `admin/supportTickets/${id}/noReplyNeeded`, method: "PATCH" }),
      onQueryStarted: putSupportTicketInCache,
      invalidatesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    clearSupportTicketManualReview: builder.mutation({
      query: ({ id, note }) => ({
        url: `admin/supportTickets/${id}/manualReview`,
        method: "PATCH",
        body: { note: note || "" },
      }),
      onQueryStarted: putSupportTicketInCache,
      invalidatesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    // { source: phone|email|admin, customerId, bookingId?, categoryCode, description, priority?, notifyCustomer? }
    createSupportTicket: builder.mutation({
      query: (body) => ({
        url: "admin/supportTickets",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    searchSupportTicketCustomers: builder.query({
      query: (q) => ({
        url: "admin/supportTickets/customers",
        method: "GET",
        params: { q },
      }),
    }),

    getSupportTicketCustomerOrders: builder.query({
      query: (customerId) => ({
        url: `admin/supportTickets/customers/${customerId}/orders`,
        method: "GET",
      }),
    }),

    // Compensation from a ticket: who can get what, refundable amounts, a suggested coupon code.
    getSupportTicketCompensationOptions: builder.query({
      query: (id) => ({ url: `admin/supportTickets/${id}/compensations/options`, method: "GET" }),
      keepUnusedDataFor: 0,
    }),

    // body: { recipient, kind, amount?, payer?, shopShare?, platformShare?, shopSharePercent?, coupon?, note }
    previewSupportTicketCompensation: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/supportTickets/${id}/compensations/preview`,
        method: "POST",
        body,
      }),
    }),

    // requestId → Idempotency-Key: a double click or a retry gives it once.
    giveSupportTicketCompensation: builder.mutation({
      query: ({ id, body, requestId }) => ({
        url: `admin/supportTickets/${id}/compensations`,
        method: "POST",
        body: { ...body, requestId },
        headers: requestId ? { "Idempotency-Key": requestId } : undefined,
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          const ticket = data?.data?.ticket;
          if (ticket?.id) {
            dispatch(api.util.upsertQueryData("getSupportTicket", String(id), { ...data, data: ticket }));
          }
        } catch {
          /* the dialog shows the error */
        }
      },
      invalidatesTags: [{ type: "SupportTickets", id: "LIST" }],
    }),

    getShopReviews: builder.query({
      query: (params = {}) => ({
        url: "admin/shopReviews",
        method: "GET",
        params,
      }),
      providesTags: ["ShopReviews"],
    }),

    hideShopReview: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/shopReviews/${id}/hide`,
        method: "PATCH",
        body: body || {},
      }),
      invalidatesTags: ["ShopReviews", "ShopRatingsReport"],
    }),

    unhideShopReview: builder.mutation({
      query: (id) => ({
        url: `admin/shopReviews/${id}/unhide`,
        method: "PATCH",
      }),
      invalidatesTags: ["ShopReviews", "ShopRatingsReport"],
    }),

    getShopReviewByBooking: builder.query({
      query: (bookingId) => ({
        url: `admin/shopReviews/by-booking/${bookingId}`,
        method: "GET",
      }),
      providesTags: (result, error, bookingId) => [
        { type: "ShopReviews", id: `booking-${bookingId}` },
      ],
    }),

    getShopRatingsReport: builder.query({
      query: (params = {}) => ({
        url: "admin/reports/shop-ratings",
        method: "GET",
        params,
      }),
      providesTags: ["ShopRatingsReport"],
    }),

    getReviewReasonInsights: builder.query({
      query: (params = {}) => ({
        url: "admin/reports/review-reason-insights",
        method: "GET",
        params,
      }),
      providesTags: ["ShopRatingsReport"],
    }),

    addNoShowPolicy: builder.mutation({
      query: (body) => ({
        url: "admin/addNoShowPolicy",
        method: "POST",
        body,
      }),
    }),

    getNoShowPolicies: builder.query({
      query: (params = {}) => {
        const { isActive, isDefault, page, limit, zoneId, search, export: exportMode } = params;
        const queryParams = new URLSearchParams();
        
        if (isActive !== undefined && isActive !== null && isActive !== "") {
          queryParams.append("isActive", isActive);
        }
        if (isDefault !== undefined && isDefault !== null && isDefault !== "") {
          queryParams.append("isDefault", isDefault);
        }
        if (zoneId !== undefined && zoneId !== null && zoneId !== "") {
          queryParams.append("zoneId", zoneId);
        }
        if (page !== undefined && page !== null && page !== "") {
          queryParams.append("page", page);
        }
        if (limit !== undefined && limit !== null && limit !== "") {
          queryParams.append("limit", limit);
        }
        if (search != null && String(search).trim() !== "") {
          queryParams.append("search", String(search).trim());
        }
        if (exportMode === true || exportMode === 1 || exportMode === "1") {
          queryParams.append("export", "1");
        }
        
        const queryString = queryParams.toString();
        const url = queryString 
          ? `admin/getNoShowPolicies?${queryString}`
          : "admin/getNoShowPolicies";
        
        return {
          url,
          method: "GET",
        };
      },
    }),

    updateNoShowPolicy: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/updateNoShowPolicy/${id}`,
        method: "PUT",
        body,
      }),
    }),

    deleteNoShowPolicy: builder.mutation({
      query: (id) => ({
        url: `admin/deleteNoShowPolicy/${id}`,
        method: "DELETE",
      }),
    }),

    addReschedulePolicy: builder.mutation({
      query: (body) => ({
        url: "admin/addReschedulePolicy",
        method: "POST",
        body,
      }),
    }),

    getReschedulePolicies: builder.query({
      query: (params = {}) => {
        const { isActive, isDefault, page, limit, zoneId, search, export: exportMode } = params;
        const queryParams = new URLSearchParams();
        if (isActive !== undefined && isActive !== null && isActive !== "") {
          queryParams.append("isActive", isActive);
        }
        if (isDefault !== undefined && isDefault !== null && isDefault !== "") {
          queryParams.append("isDefault", isDefault);
        }
        if (zoneId !== undefined && zoneId !== null && zoneId !== "") {
          queryParams.append("zoneId", zoneId);
        }
        if (page !== undefined && page !== null && page !== "") {
          queryParams.append("page", page);
        }
        if (limit !== undefined && limit !== null && limit !== "") {
          queryParams.append("limit", limit);
        }
        if (search != null && String(search).trim() !== "") {
          queryParams.append("search", String(search).trim());
        }
        if (exportMode === true || exportMode === 1 || exportMode === "1") {
          queryParams.append("export", "1");
        }
        const queryString = queryParams.toString();
        const url = queryString
          ? `admin/getReschedulePolicies?${queryString}`
          : "admin/getReschedulePolicies";
        return { url, method: "GET" };
      },
    }),

    updateReschedulePolicy: builder.mutation({
      query: ({ id, body }) => ({
        url: `admin/updateReschedulePolicy/${id}`,
        method: "PUT",
        body,
      }),
    }),

    deleteReschedulePolicy: builder.mutation({
      query: (id) => ({
        url: `admin/deleteReschedulePolicy/${id}`,
        method: "DELETE",
      }),
    }),

    getAllFAQs: builder.query({
      // Every question, whoever reads it (customer app and website, shop app, or both).
      query: () => ({
        url: "admin/getAllFAQs?audience=any",
        method: "GET",
      }),
    }),

    createFAQ: builder.mutation({
      query: (body) => ({
        url: "admin/createFAQ",
        method: "POST",
        body,
      }),
    }),

    updateFAQ: builder.mutation({
      query: ({ faqId, body }) => ({
        url: `admin/updateFAQ/${faqId}`,
        method: "PUT",
        body,
      }),
    }),

    deleteFAQ: builder.mutation({
      query: (faqId) => ({
        url: `admin/deleteFAQ/${faqId}`,
        method: "DELETE",
      }),
    }),

    getAllBlogs: builder.query({
      query: () => ({
        url: "admin/getAllBlogs",
        method: "GET",
      }),
    }),

    deleteBlog: builder.mutation({
      query: (blogId) => ({
        url: `admin/deleteBlog/${blogId}`,
        method: "DELETE",
      }),
    }),

    createBlog: builder.mutation({
      query: (body) => ({
        url: "admin/createBlog",
        method: "POST",
        body,
      }),
    }),

    updateBlog: builder.mutation({
      query: ({ blogId, body }) => ({
        url: `admin/updateBlog/${blogId}`,
        method: "PUT",
        body,
      }),
    }),

    updateSupportContact: builder.mutation({
      query: (body) => ({
        url: "admin/updateSupportContact",
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["SupportContact"],
    }),

    getSupportContact: builder.query({
      query: () => ({
        url: "admin/getSupportContact",
        method: "GET",
      }),
      providesTags: ["SupportContact"],
    }),

    getPlatformOperationalHours: builder.query({
      query: (countryId) => ({
        url: `admin/platformOperationalHours?countryId=${countryId}`,
        method: "GET",
      }),
      providesTags: ["PlatformOperationalHours"],
    }),

    updatePlatformOperationalHours: builder.mutation({
      query: (body) => ({
        url: "admin/platformOperationalHours",
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["PlatformOperationalHours"],
    }),

    getRuntimeSettings: builder.query({
      query: () => ({
        url: "admin/runtimeSettings",
        method: "GET",
      }),
      providesTags: ["RuntimeSettings"],
    }),

    updateRuntimeSettings: builder.mutation({
      query: (body) => ({
        url: "admin/runtimeSettings",
        method: "PUT",
        body,
      }),
      invalidatesTags: [
        "RuntimeSettings",
        "ShopAssignmentPolicy",
        { type: "SupportTickets", id: "META" },
      ],
    }),

    getRevenueRampPolicy: builder.query({
      query: () => ({
        url: "admin/revenueRampPolicy",
        method: "GET",
      }),
      providesTags: ["RevenueRampPolicy"],
    }),

    /** Shops on the new-shop ramp, with their ramp orders (All Shops → Show "New-shop ramp"). */
    getRevenueRampShops: builder.query({
      query: () => ({
        url: "admin/revenueRampPolicy/shops",
        method: "GET",
      }),
      providesTags: ["RevenueRampPolicy"],
    }),

    updateRevenueRampPolicy: builder.mutation({
      query: (body) => ({
        url: "admin/revenueRampPolicy",
        method: "PUT",
        body,
      }),
      invalidatesTags: ["RevenueRampPolicy"],
    }),

    /** Shops with their own slot capacity switched on (All Shops → Show "New-shop ramp"). */
    getShopCapacityOverrides: builder.query({
      query: () => ({
        url: "admin/runtimeSettings/shopCapacityOverrides",
        method: "GET",
      }),
      providesTags: ["RuntimeSettings", "ShopAssignmentPolicy"],
    }),

    /** WhatsApp messages: what is set up (sender, templates) and the latest sends. */
    getWhatsAppStatus: builder.query({
      query: () => ({
        url: "admin/runtimeSettings/whatsapp",
        method: "GET",
      }),
      providesTags: ["RuntimeSettings"],
    }),

    /** Which Stripe account the server uses + the automatic refund retry plan. */
    getRuntimeStripeAccount: builder.query({
      query: () => ({
        url: "admin/runtimeSettings/stripe",
        method: "GET",
      }),
      providesTags: ["RuntimeSettings"],
    }),

    getFailAttemptInstructionSets: builder.query({
      query: (scope) => ({
        url: scope
          ? `admin/failAttemptInstructions?scope=${scope}`
          : "admin/failAttemptInstructions",
        method: "GET",
      }),
      providesTags: ["FailAttemptInstructions"],
    }),

    createFailAttemptInstruction: builder.mutation({
      query: ({ setId, ...body }) => ({
        url: `admin/failAttemptInstructions/${setId}/items`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["FailAttemptInstructions"],
    }),

    updateFailAttemptInstruction: builder.mutation({
      query: ({ instructionId, ...body }) => ({
        url: `admin/failAttemptInstructions/items/${instructionId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["FailAttemptInstructions"],
    }),

    reorderFailAttemptInstructions: builder.mutation({
      query: ({ setId, orderedIds }) => ({
        url: `admin/failAttemptInstructions/${setId}/reorder`,
        method: "POST",
        body: { orderedIds },
      }),
      invalidatesTags: ["FailAttemptInstructions"],
    }),

    createZoneFailAttemptSet: builder.mutation({
      query: (body) => ({
        url: "admin/failAttemptInstructions/zone-set",
        method: "POST",
        body,
      }),
      invalidatesTags: ["FailAttemptInstructions"],
    }),

    setFailAttemptSetActive: builder.mutation({
      query: ({ setId, isActive }) => ({
        url: `admin/failAttemptInstructions/${setId}/active`,
        method: "PATCH",
        body: { isActive },
      }),
      invalidatesTags: ["FailAttemptInstructions"],
    }),

    getFailAttemptReasons: builder.query({
      query: (scope) => ({
        url: scope
          ? `admin/failAttemptReasons?scope=${scope}`
          : "admin/failAttemptReasons",
        method: "GET",
      }),
      providesTags: ["FailAttemptReasons"],
    }),

    createFailAttemptReason: builder.mutation({
      query: (body) => ({
        url: "admin/failAttemptReasons",
        method: "POST",
        body,
      }),
      invalidatesTags: ["FailAttemptReasons"],
    }),

    updateFailAttemptReason: builder.mutation({
      query: ({ reasonId, ...body }) => ({
        url: `admin/failAttemptReasons/${reasonId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["FailAttemptReasons"],
    }),

    getGeofenceOverrideReport: builder.query({
      query: (params = {}) => {
        const q = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => {
          if (v != null && v !== "") q.set(k, v);
        });
        const qs = q.toString();
        return {
          url: qs
            ? `admin/compliance/geofence-overrides?${qs}`
            : "admin/compliance/geofence-overrides",
          method: "GET",
        };
      },
      providesTags: ["ComplianceReport"],
    }),

    /** params: { from, to, shopId, driverId, overridesOnly, search, page, limit, export } */
    getComplianceEvents: builder.query({
      query: (params = {}) => {
        const q = new URLSearchParams();
        Object.entries(listQueryParams(params)).forEach(([k, v]) => {
          if (v != null && v !== "") q.set(k, v);
        });
        const qs = q.toString();
        return {
          url: qs
            ? `admin/compliance/events?${qs}`
            : "admin/compliance/events",
          method: "GET",
        };
      },
      providesTags: ["ComplianceEvents"],
    }),

    getAllCoupons: builder.query({
      query: ({ page = 1, limit = 10, isActive = true, zoneId } = {}) => ({
        url: "admin/getAllCoupons",
        method: "GET",
        params: {
          page,
          limit,
          isActive,
          ...(zoneId ? { zoneId } : {}),
        },
      }),
      providesTags: ["Coupons"],
    }),

    addCoupon: builder.mutation({
      query: (body) => ({
        url: "admin/addCoupon",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Coupons"],
    }),

    updateCoupon: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `admin/updateCoupon/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["Coupons"],
    }),

    // ─── Service Discounts ──────────────────────────────────────────────────
    getServiceDiscounts: builder.query({
      query: ({ page = 1, limit = 50, isActive } = {}) => ({
        url: "admin/serviceDiscounts",
        method: "GET",
        params: { page, limit, ...(isActive !== undefined ? { isActive } : {}) },
      }),
      providesTags: ["ServiceDiscounts"],
    }),

    createServiceDiscount: builder.mutation({
      query: (body) => ({ url: "admin/serviceDiscounts", method: "POST", body }),
      invalidatesTags: ["ServiceDiscounts"],
    }),

    updateServiceDiscount: builder.mutation({
      query: ({ id, ...body }) => ({ url: `admin/serviceDiscounts/${id}`, method: "PUT", body }),
      invalidatesTags: ["ServiceDiscounts"],
    }),

    deleteServiceDiscount: builder.mutation({
      query: (id) => ({ url: `admin/serviceDiscounts/${id}`, method: "DELETE" }),
      invalidatesTags: ["ServiceDiscounts"],
    }),

    // ─── Enterprise Campaigns ───────────────────────────────────────────────
    getCampaigns: builder.query({
      query: (params = {}) => {
        const q = new URLSearchParams();
        if (params.status) q.append("status", params.status);
        if (params.page) q.append("page", params.page);
        if (params.limit) q.append("limit", params.limit);
        const qs = q.toString();
        return { url: qs ? `admin/campaigns?${qs}` : "admin/campaigns", method: "GET" };
      },
      providesTags: ["Campaigns"],
    }),
    getCampaignById: builder.query({
      query: (id) => ({ url: `admin/campaigns/${id}`, method: "GET" }),
      providesTags: ["Campaigns"],
    }),
    createCampaign: builder.mutation({
      query: (body) => ({ url: "admin/campaigns", method: "POST", body }),
      invalidatesTags: ["Campaigns"],
    }),
    updateCampaign: builder.mutation({
      query: ({ id, ...body }) => ({ url: `admin/campaigns/${id}`, method: "PUT", body }),
      // A campaign's status, dates and budget decide whether its promotions run — refresh both lists.
      invalidatesTags: ["Campaigns", "Promotions"],
    }),
    deleteCampaign: builder.mutation({
      // Only an empty campaign is deleted; one with promotions is archived from the Campaigns page instead.
      query: (id) => ({ url: `admin/campaigns/${id}`, method: "DELETE" }),
      invalidatesTags: ["Campaigns", "Promotions"],
    }),

    // ─── Enterprise Promotions ──────────────────────────────────────────────
    getPromotions: builder.query({
      query: (params = {}) => {
        const q = new URLSearchParams();
        if (params.status) q.append("status", params.status);
        if (params.campaignId) q.append("campaignId", params.campaignId);
        if (params.benefitType) q.append("benefitType", params.benefitType);
        if (params.search) q.append("search", params.search);
        if (params.page) q.append("page", params.page);
        if (params.limit) q.append("limit", params.limit);
        const qs = q.toString();
        return { url: qs ? `admin/promotions?${qs}` : "admin/promotions", method: "GET" };
      },
      providesTags: ["Promotions"],
    }),
    // Full detail (conditions, zoneOverrides, couponCodes) — the edit form must load this, not the list row.
    getPromotionById: builder.query({
      query: (id) => ({ url: `admin/promotions/${id}`, method: "GET" }),
      providesTags: ["Promotions"],
    }),
    createPromotion: builder.mutation({
      query: (body) => ({ url: "admin/promotions", method: "POST", body }),
      invalidatesTags: ["Promotions", "Campaigns"],
    }),
    updatePromotion: builder.mutation({
      query: ({ id, ...body }) => ({ url: `admin/promotions/${id}`, method: "PUT", body }),
      invalidatesTags: ["Promotions", "Campaigns"],
    }),
    publishPromotion: builder.mutation({
      query: ({ id, reason }) => ({ url: `admin/promotions/${id}/publish`, method: "POST", body: { reason } }),
      invalidatesTags: ["Promotions", "Campaigns"],
    }),
    pausePromotion: builder.mutation({
      query: ({ id, reason }) => ({ url: `admin/promotions/${id}/pause`, method: "POST", body: { reason } }),
      invalidatesTags: ["Promotions", "Campaigns"],
    }),
    archivePromotion: builder.mutation({
      query: ({ id, reason }) => ({ url: `admin/promotions/${id}/archive`, method: "POST", body: { reason } }),
      invalidatesTags: ["Promotions", "Campaigns"],
    }),
    clonePromotion: builder.mutation({
      query: (id) => ({ url: `admin/promotions/${id}/clone`, method: "POST" }),
      invalidatesTags: ["Promotions", "Campaigns"],
    }),
    addPromotionCoupon: builder.mutation({
      query: ({ promotionId, ...body }) => ({ url: `admin/promotions/${promotionId}/coupons`, method: "POST", body }),
      invalidatesTags: ["Promotions", "Campaigns"],
    }),
    removePromotionCoupon: builder.mutation({
      query: (couponId) => ({ url: `admin/promotions/coupons/${couponId}`, method: "DELETE" }),
      invalidatesTags: ["Promotions", "Campaigns"],
    }),
    getPromotionAnalytics: builder.query({
      query: (arg) => {
        const { id, from, to, inRange, recentLimit } = typeof arg === "object" && arg !== null ? arg : { id: arg };
        const q = new URLSearchParams();
        if (from) q.append("from", from);
        if (to) q.append("to", to);
        if (inRange) q.append("inRange", "1");
        if (recentLimit) q.append("recentLimit", String(recentLimit));
        const qs = q.toString();
        return { url: `admin/promotions/${id}/analytics${qs ? `?${qs}` : ""}`, method: "GET" };
      },
      providesTags: ["Promotions"],
    }),
    getCampaignReport: builder.query({
      query: (arg) => {
        const { id, from, to, inRange } = typeof arg === "object" && arg !== null ? arg : { id: arg };
        const q = new URLSearchParams();
        if (from) q.append("from", from);
        if (to) q.append("to", to);
        if (inRange) q.append("inRange", "1");
        const qs = q.toString();
        return { url: `admin/campaigns/${id}/report${qs ? `?${qs}` : ""}`, method: "GET" };
      },
      providesTags: ["Campaigns", "Promotions"],
    }),
    getCustomerCredit: builder.query({
      query: ({ customerId, page = 1 }) => ({ url: `admin/customerCredit/${customerId}?page=${page}`, method: "GET" }),
      providesTags: ["CustomerCredit"],
    }),
    adjustCustomerCredit: builder.mutation({
      query: ({ customerId, amount, reason, requestId }) => ({
        url: `admin/customerCredit/${customerId}/adjust`,
        method: "POST",
        body: { amount, reason, requestId },
      }),
      invalidatesTags: ["CustomerCredit"],
    }),
    /** Customer unpaid fees ledger. params: { status, feeType, customerId, shopId, search, page, limit, export } */
    getOutstandingFees: builder.query({
      query: (params = {}) => ({
        url: "admin/outstandingFees",
        method: "GET",
        params: listQueryParams(params),
      }),
      providesTags: ["OutstandingFees"],
    }),
    getOutstandingFeeEvents: builder.query({
      query: (feeId) => ({ url: `admin/outstandingFees/${feeId}/events`, method: "GET" }),
      providesTags: (_r, _e, feeId) => [{ type: "OutstandingFees", id: `events-${feeId}` }],
    }),
    getCustomerOutstandingFees: builder.query({
      query: ({ customerId, page = 1, limit = 10 }) => ({
        url: `admin/outstandingFees/customer/${customerId}`,
        method: "GET",
        params: { page, limit },
      }),
      providesTags: ["OutstandingFees"],
    }),
    waiveOutstandingFee: builder.mutation({
      query: ({ feeId, reason }) => ({
        url: `admin/outstandingFees/${feeId}/waive`,
        method: "POST",
        body: { reason },
      }),
      invalidatesTags: ["OutstandingFees", "Orders", "AgentSettlement"],
    }),
    /** Orders cancelled after missed pickups that still hold the customer's money. */
    getMissedPickupRefunds: builder.query({
      query: (params = {}) => ({
        url: "admin/missedPickupRefunds",
        method: "GET",
        params: listQueryParams(params),
      }),
      providesTags: ["MissedPickupRefunds"],
    }),
    /** Refund one order (paid − no-show fee) or release its hold. Body is { confirm: true }. */
    settleMissedPickupRefund: builder.mutation({
      query: (bookingId) => ({
        url: `admin/missedPickupRefunds/${bookingId}/settle`,
        method: "POST",
        body: { confirm: true },
      }),
      invalidatesTags: ["MissedPickupRefunds", "Orders"],
    }),
    backfillOutstandingFees: builder.mutation({
      query: () => ({ url: "admin/outstandingFees/backfill", method: "POST" }),
      invalidatesTags: ["OutstandingFees", "Orders", "AgentSettlement"],
    }),
    getStorageFeePolicies: builder.query({
      query: () => ({ url: "admin/storageFeePolicies", method: "GET" }),
      providesTags: ["StorageFeePolicies"],
    }),
    /** body: { zoneId (null = default), isActive, freeDays, dailyFee, maxFee, reminderDaysBefore, unclaimedAlertDays } */
    saveStorageFeePolicy: builder.mutation({
      query: (body) => ({ url: "admin/storageFeePolicies", method: "PUT", body }),
      invalidatesTags: ["StorageFeePolicies"],
    }),
    deleteStorageFeePolicy: builder.mutation({
      query: (id) => ({ url: `admin/storageFeePolicies/${id}`, method: "DELETE" }),
      invalidatesTags: ["StorageFeePolicies"],
    }),
    getOrderPromotions: builder.query({
      query: (bookingId) => ({ url: `admin/orderPromotions/${bookingId}`, method: "GET" }),
      providesTags: ["Promotions"],
    }),
    /** Edit order: check a Promotions code on the unsaved lines; nothing is saved. */
    checkOrderCode: builder.mutation({
      query: ({ bookingId, code, services }) => ({
        url: `admin/orderPromotions/${bookingId}/checkCode`,
        method: "POST",
        body: { code, services },
      }),
    }),
    removeOrderPromotion: builder.mutation({
      query: ({ bookingId, promotionId, reason }) => ({
        url: `admin/orderPromotions/${bookingId}/remove/${promotionId}`,
        method: "POST",
        body: { reason },
      }),
      invalidatesTags: ["Promotions", "Orders"],
    }),
    getPromotionConflicts: builder.query({
      query: () => ({ url: "admin/promotions/conflicts", method: "GET" }),
    }),
    simulatePromotion: builder.mutation({
      query: (body) => ({ url: "admin/promotions/simulate", method: "POST", body }),
    }),

    // ─── Refer a friend (backend docs/REFERRALS.md) ─────────────────────────
    getReferralSummary: builder.query({
      query: (params = {}) => {
        const q = new URLSearchParams();
        if (params.from) q.append("from", params.from);
        if (params.to) q.append("to", params.to);
        const qs = q.toString();
        return { url: qs ? `admin/referrals/summary?${qs}` : "admin/referrals/summary", method: "GET" };
      },
      providesTags: ["Referrals"],
    }),
    getReferrals: builder.query({
      query: (params = {}) => {
        const q = new URLSearchParams();
        ["search", "status", "rewardStatus", "progress", "referrerId", "from", "to", "page", "limit", "export"].forEach((k) => {
          if (params[k] != null && params[k] !== "") q.append(k, params[k]);
        });
        const qs = q.toString();
        return { url: qs ? `admin/referrals?${qs}` : "admin/referrals", method: "GET" };
      },
      providesTags: ["Referrals"],
    }),
    getReferralReferrers: builder.query({
      query: (params = {}) => {
        const q = new URLSearchParams();
        ["search", "from", "to", "sort", "page", "limit", "export"].forEach((k) => {
          if (params[k] != null && params[k] !== "") q.append(k, params[k]);
        });
        const qs = q.toString();
        return { url: qs ? `admin/referrals/referrers?${qs}` : "admin/referrals/referrers", method: "GET" };
      },
      providesTags: ["Referrals"],
    }),
    getReferralById: builder.query({
      query: (id) => ({ url: `admin/referrals/${id}`, method: "GET" }),
      providesTags: ["Referrals"],
    }),
    getCustomerReferrals: builder.query({
      query: (customerId) => ({ url: `admin/referrals/customer/${customerId}`, method: "GET" }),
      providesTags: ["Referrals"],
    }),
    getReferralSettings: builder.query({
      query: () => ({ url: "admin/referrals/settings", method: "GET" }),
      providesTags: ["Referrals"],
    }),
    saveReferralSettings: builder.mutation({
      query: (body) => ({ url: "admin/referrals/settings", method: "PUT", body }),
      invalidatesTags: ["Referrals"],
    }),
    reviewReferral: builder.mutation({
      query: ({ id, decision, note }) => ({ url: `admin/referrals/${id}/review`, method: "POST", body: { decision, note } }),
      // An approved reward is credit on the inviter's account.
      invalidatesTags: ["Referrals", "CustomerCredit"],
    }),

    // ─── Banners & Offers ───────────────────────────────────────────────────
    // body is always FormData (multipart) — browser sets Content-Type + boundary automatically
    createBanner: builder.mutation({
      query: (formData) => ({
        url: "admin/createBanner",
        method: "POST",
        body: formData,
        formData: true,
      }),
      invalidatesTags: ["Banners"],
    }),

    getAllBanners: builder.query({
      query: (params = {}) => {
        const q = new URLSearchParams();
        if (params.targetType) q.append("targetType", params.targetType);
        if (params.zoneId)     q.append("zoneId", params.zoneId);
        if (params.isActive !== undefined) q.append("isActive", params.isActive);
        if (params.page)       q.append("page", params.page);
        if (params.limit)      q.append("limit", params.limit);
        const qs = q.toString();
        return {
          url: qs ? `admin/getAllBanners?${qs}` : "admin/getAllBanners",
          method: "GET",
        };
      },
      providesTags: ["Banners"],
    }),

    updateBanner: builder.mutation({
      query: ({ id, body: formData }) => ({
        url: `admin/updateBanner/${id}`,
        method: "PATCH",
        body: formData,
        formData: true,
      }),
      invalidatesTags: ["Banners"],
    }),

    deleteBanner: builder.mutation({
      query: (id) => ({
        url: `admin/deleteBanner/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["Banners"],
    }),
    };
  },
});

export const {
  useGetLiveTrackingQuery,
  useAdminLoginMutation,
  useAdminLogoutMutation,
  useZoneAdminLoginMutation,
  useGetAllServicesQuery,
  useGetAllAddOnServicesQuery,
  useGetPreferencesQuery,
  useGetCategoriesQuery,
  useGetSubCategoriesQuery,
  useAddServiceMutation,
  useCreateAddOnServiceMutation,
  useUpdateAddOnServiceMutation,
  useUpdateAddOnServicesSortOrderMutation,
  useDeleteAddOnServiceMutation,
  useGetAllAddOnCategoriesQuery,
  useCreateAddOnCategoryMutation,
  useUpdateAddOnCategoryMutation,
  useUpdateAddOnCategoriesSortOrderMutation,
  useDeleteAddOnCategoryMutation,
  useGetRepairGarmentsQuery,
  useCreateRepairGarmentMutation,
  useUpdateRepairGarmentMutation,
  useDeleteRepairGarmentMutation,
  useGetRepairOptionsQuery,
  useCreateRepairOptionMutation,
  useUpdateRepairOptionMutation,
  useDeleteRepairOptionMutation,
  useSeedRepairCatalogMutation,
  useAddPreferenceMutation,
  useAddPreferenceValueMutation,
  useAddCategoryMutation,
  useEditCategoryMutation,
  useAddSubCategoryMutation,
  useDeleteServiceMutation,
  useUpdateServicesSortOrderMutation,
  useUpdateCategoriesSortOrderMutation,
  useUpdateSubCategoriesSortOrderMutation,
  useDeletePreferenceMutation,
  useDeleteCategoryMutation,
  useDeletePreferenceValueMutation,
  useEditPreferenceValueMutation,
  useDeleteSubCategoryMutation,
  useEditSubCategoryMutation,
  useEditServiceMutation,
  useEditPreferenceTypeMutation,
  useGetServiceWitPreferencesQuery,
  useAddServiceWithPreferencesMutation,
  useAddServiceWithCategoriesMutation,
  useUnAssignServiceFromCategoriesMutation,
  useUnAssignServiceFromPreferencesMutation,
  useGetAllCustomersQuery,
  useLazyGetAllCustomersQuery,
  useGetAllCustomersCountQuery,
  useGetCustomerByIdQuery,
  useGetCustomerRecurringPlansQuery,
  useUpdateCustomerRecurringPlanMutation,
  useAddCustomerMutation,
  useDashboardDataQuery,
  useDeleteCustomerMutation,
  useEditCustomerMutation,
  useGetOrdersCountQuery,
  useGetAllOrderQuery,
  useLazyGetAllOrderQuery,
  useGetPendingOrdersQuery,
  useLazyGetPendingOrdersQuery,
  useGetAllCompleteOrdersQuery,
  useLazyGetAllCompleteOrdersQuery,
  useGetCancelledOrdersQuery,
  useLazyGetCancelledOrdersQuery,
  useGetOnHoldBookingsQuery,
  useLazyGetOnHoldBookingsQuery,
  useGetPaymentFailuresQuery,
  useLazyGetPaymentFailuresQuery,
  useGetActionRequiredOrdersQuery,
  useLazyGetActionRequiredOrdersQuery,
  useResolvePaymentFailureMutation,
  useGetAllOrderStatusesQuery,
  useGetShopsDataQuery,
  useLazyGetShopsDataQuery,
  useGetShopDetailsQuery,
  useGetShopRevenueQuery,
  useGetShopCustomersQuery,
  useExcludeCustomerFromShopMutation,
  useIncludeCustomerForShopMutation,
  useGetCustomerAssignableShopsQuery,
  useAssignCustomerToShopMutation,
  useClearCustomerShopAssignmentMutation,
  useGetCustomerRoutingEventsQuery,
  useGetShopRoutingEventsQuery,
  useGetPendingAgentsQuery,
  useGetAgentRegistrationQuery,
  useGetShopVisitsQuery,
  useGetShopVisitQuery,
  useCreateShopVisitMutation,
  useGetRejectedAgentsQuery,
  useUpdateAgentApprovalMutation,
  useGetAgentsCashDueQuery,
  useLazyGetAgentsCashDueQuery,
  useGetPendingRemittancesQuery,
  useGetPendingWithdrawalsQuery,
  useApproveWithdrawalMutation,
  useRejectWithdrawalMutation,
  useGetShopPayoutAccountQuery,
  useGetShopPayoutBankQuery,
  useEnsureShopPayoutAccountMutation,
  useCreateShopPayoutOnboardingLinkMutation,
  useGetAgentSettlementQuery,
  useGetAgentSettlementDetailQuery,
  useLazyGetAgentSettlementDetailQuery,
  useGetNotifyLogsQuery,
  useLazySearchNotificationRecipientsQuery,
  usePreviewAdminNotificationMutation,
  useSendAdminNotificationMutation,
  useGetAppReleasesQuery,
  useUpdateAppReleaseMutation,
  useNotifyAppReleaseMutation,
  useGetAdminNotificationPreferencesQuery,
  useUpdateAdminNotificationPreferencesMutation,
  useDemoAdminNotificationAlertMutation,
  useGetAdminAlertsQuery,
  useMarkAdminAlertsReadMutation,
  useRegisterAdminFcmTokenMutation,
  useGetServiceComparisonQuery,
  useConfirmCashRemittanceMutation,
  useRejectCashRemittanceMutation,
  useRecordCashSettlementMutation,
  useRecordAgentPayoutMutation,
  useRecordSettlementAdjustmentMutation,
  useSyncAgentWalletsMutation,
  useRegisterAgentMutation,
  useAddAgentAddressMutation,
  useAddAgentBusinessInfoMutation,
  useGetBusinessInformationQuery,
  useEditShopMutation,
  useDeleteShopMutation,
  useGetAllEmployeesWithShopInfoQuery,
  useGetShopEmployeeOverviewQuery,
  useGetDriverHoursQuery,
  useCorrectDriverTripMutation,
  useSaveDriverShiftMutation,
  useControlDriverShiftMutation,
  useDeleteDriverShiftMutation,
  useGetAdminEmployeesQuery,
  useGetAllRolesQuery,
  useGetFeaturesQuery,
  useAddFeatureMutation,
  useAddLaundryRoleMutation,
  useUpdateRoleMutation,
  useReportsTopServicesQuery,
  useReportsHourlyQuery,
  useReportsOnHoldQuery,
  useReportsServiceDemandQuery,
  useReportsTopShopsQuery,
  useReportsDailyEarningsQuery,
  useReportsDailyEarningsByZoneQuery,
  useReportsDailyEarningsByShopQuery,
  useReportsPaymentsQuery,
  useReportsCancellationsQuery,
  useReportsCustomersQuery,
  useReportsPromotionsQuery,
  useLazyReportsPromotionsQuery,
  useReportsCampaignsQuery,
  useLazyReportsCampaignsQuery,
  useReportsDriversQuery,
  useReportsDriverHoursQuery,
  useReportsOverdueQuery,
  useReportsReviewReasonShopsQuery,
  useAddAdminEmployeeMutation,
  useAddAgentEmployeeMutation,
  useUpdateAgentEmployeeMutation,
  useDeleteAgentEmployeeMutation,
  useUpdateAdminEmployeeMutation,
  useUpdateAdminEmployeeStatusMutation,
  useDeleteAdminEmployeeMutation,
  useGetAllZonesQuery,
  useGetZoneCatalogQuery,
  useUpsertZoneCatalogOverrideMutation,
  useResetZoneCatalogOverrideMutation,
  useCopyZoneCatalogOverridesMutation,
  useGetZoneByIdQuery,
  useLazyGetZoneByIdQuery,
  useGetAllCountriesQuery,
  useGetCitiesByCountryIdQuery,
  useGetAllCitiesQuery,
  useAddCountryMutation,
  useEditCountryMutation,
  useDeleteCountryMutation,
  useAddCityMutation,
  useEditCityMutation,
  useDeleteCityMutation,
  useGetUnitsDistanceAndCurrencyQuery,
  useAddZoneByPostcodesMutation,
  useEditZoneByPostcodesMutation,
  useDeleteZoneMutation,
  useUpdateDriverMutation,
  useAddDriverByLaundryShopMutation,
  useGetDriverCapabilitiesQuery,
  useSetDriverCapabilitiesMutation,
  useGetAllDriverMiniDetailsQuery,
  useGetSpecificDriverDetailQuery,
  useDeleteDriverMutation,
  useGetOrderForEditQuery,
  useGetRefundPreviewQuery,
  useLazyGetRefundPreviewQuery,
  useListBookingRefundsQuery,
  useIssueBookingRefundMutation,
  useRetryAutomaticRefundMutation,
  useGetRuntimeStripeAccountQuery,
  useCancelAutomaticRefundMutation,
  useChangeOrderPaymentMethodMutation,
  useGetServiceDetailWithBookingSelectionQuery,
  useGetOrderItemsSheetQuery,
  useLazyInvoiceCreationQuery,
  useLazyPrintLabelDataQuery,
  useGetShopPrinterQuery,
  usePutShopPrinterMutation,
  useTestShopPrinterMutation,
  useLazyGetShopPrintJobQuery,
  usePrintBookingTagsStarMutation,
  useLazyGetBookingPrintJobQuery,
  useEditOrderMutation,
  useGetMissedPickupRefundsQuery,
  useSettleMissedPickupRefundMutation,
  useUpdateOrderRecurringPlanMutation,
  useGetOrderOnHoldReminderQuery,
  useSendOrderOnHoldReminderMutation,
  useSetOnHoldLineMutation,
  useGetOnHoldCandidatesQuery,
  useAddOnHoldItemsMutation,
  useWithdrawOnHoldMutation,
  useGetShopOnHoldReminderQuery,
  useSetShopOnHoldReminderMutation,
  useGetOrderRecurringSeriesQuery,
  useSetOrderRecurringTipMutation,
  useSetCustomerRecurringTipMutation,
  useDeleteOrderMutation,
  useAddCancellationPolicyMutation,
  useGetCancellationPoliciesQuery,
  useLazyGetCancellationPoliciesQuery,
  useUpdateCancellationPolicyMutation,
  useDeleteCancellationPolicyMutation,
  useCreateReasonMutation,
  useGetAllReasonsQuery,
  useDeleteReasonMutation,
  useGetAccountDeletionReasonsQuery,
  useCreateAccountDeletionReasonMutation,
  useUpdateAccountDeletionReasonMutation,
  useDeleteAccountDeletionReasonMutation,
  useGetReviewReasonCodesQuery,
  useCreateReviewReasonCodeMutation,
  useUpdateReviewReasonCodeMutation,
  useDeleteReviewReasonCodeMutation,
  useReorderReviewReasonCodesMutation,
  useGetShopReviewsQuery,
  useGetSupportTicketsQuery,
  useGetSupportTicketMetaQuery,
  useGetSupportTicketOverviewQuery,
  useSkipSupportTicketReplyMutation,
  useGetSupportTicketQuery,
  useGetSupportTicketCompensationOptionsQuery,
  usePreviewSupportTicketCompensationMutation,
  useGiveSupportTicketCompensationMutation,
  useSendSupportTicketMessageMutation,
  useSetSupportTicketStatusMutation,
  useAssignSupportTicketMutation,
  useSetSupportTicketPriorityMutation,
  useSetSupportTicketCategoryMutation,
  useClearSupportTicketManualReviewMutation,
  useCreateSupportTicketMutation,
  useSearchSupportTicketCustomersQuery,
  useGetSupportTicketCustomerOrdersQuery,
  useHideShopReviewMutation,
  useUnhideShopReviewMutation,
  useGetShopReviewByBookingQuery,
  useGetShopRatingsReportQuery,
  useGetReviewReasonInsightsQuery,
  useAddNoShowPolicyMutation,
  useGetNoShowPoliciesQuery,
  useLazyGetNoShowPoliciesQuery,
  useUpdateNoShowPolicyMutation,
  useDeleteNoShowPolicyMutation,
  useAddReschedulePolicyMutation,
  useGetReschedulePoliciesQuery,
  useLazyGetReschedulePoliciesQuery,
  useUpdateReschedulePolicyMutation,
  useDeleteReschedulePolicyMutation,
  useGetAllFAQsQuery,
  useCreateFAQMutation,
  useUpdateFAQMutation,
  useDeleteFAQMutation,
  useGetAllBlogsQuery,
  useDeleteBlogMutation,
  useCreateBlogMutation,
  useUpdateBlogMutation,
  useUpdateSupportContactMutation,
  useGetSupportContactQuery,
  useGetPlatformOperationalHoursQuery,
  useUpdatePlatformOperationalHoursMutation,
  useGetRuntimeSettingsQuery,
  useGetShopCapacityOverridesQuery,
  useGetWhatsAppStatusQuery,
  useUpdateRuntimeSettingsMutation,
  useGetRevenueRampPolicyQuery,
  useGetRevenueRampShopsQuery,
  useGetAdminEarningsByShopQuery,
  useGetShopAdminEarningsQuery,
  useUpdateRevenueRampPolicyMutation,
  useGetFailAttemptInstructionSetsQuery,
  useCreateFailAttemptInstructionMutation,
  useUpdateFailAttemptInstructionMutation,
  useReorderFailAttemptInstructionsMutation,
  useCreateZoneFailAttemptSetMutation,
  useSetFailAttemptSetActiveMutation,
  useGetFailAttemptReasonsQuery,
  useCreateFailAttemptReasonMutation,
  useUpdateFailAttemptReasonMutation,
  useGetGeofenceOverrideReportQuery,
  useGetComplianceEventsQuery,
  useLazyGetComplianceEventsQuery,
  useGetBookingAssignableShopsQuery,
  useAssignBookingToShopMutation,
  useGetAllCouponsQuery,
  useAddCouponMutation,
  useUpdateCouponMutation,
  useGetServiceDiscountsQuery,
  useCreateServiceDiscountMutation,
  useUpdateServiceDiscountMutation,
  useDeleteServiceDiscountMutation,
  useCreateBannerMutation,
  useGetAllBannersQuery,
  useUpdateBannerMutation,
  useDeleteBannerMutation,
  useBlockUserMutation,
  useUnblockUserMutation,
  useGetUserBlockStatusQuery,
  useGetShopAssignmentPolicyQuery,
  useGetShopLiveOpsQuery,
  useUpdateShopAssignmentPolicyMutation,
  // Enterprise Campaigns
  useGetCampaignsQuery,
  useGetCampaignByIdQuery,
  useCreateCampaignMutation,
  useUpdateCampaignMutation,
  useDeleteCampaignMutation,
  // Enterprise Promotions
  useGetPromotionsQuery,
  useGetPromotionByIdQuery,
  useLazyGetPromotionByIdQuery,
  useCreatePromotionMutation,
  useUpdatePromotionMutation,
  usePublishPromotionMutation,
  usePausePromotionMutation,
  useArchivePromotionMutation,
  useClonePromotionMutation,
  useAddPromotionCouponMutation,
  useRemovePromotionCouponMutation,
  useGetPromotionAnalyticsQuery,
  useLazyGetPromotionAnalyticsQuery,
  useGetCampaignReportQuery,
  useGetOrderPromotionsQuery,
  useGetCustomerCreditQuery,
  useAdjustCustomerCreditMutation,
  useGetOutstandingFeesQuery,
  useLazyGetOutstandingFeesQuery,
  useGetOutstandingFeeEventsQuery,
  useGetCustomerOutstandingFeesQuery,
  useWaiveOutstandingFeeMutation,
  useBackfillOutstandingFeesMutation,
  useGetStorageFeePoliciesQuery,
  useSaveStorageFeePolicyMutation,
  useDeleteStorageFeePolicyMutation,
  useRemoveOrderPromotionMutation,
  useCheckOrderCodeMutation,
  useGetPromotionConflictsQuery,
  useSimulatePromotionMutation,
  useGetReferralSummaryQuery,
  useGetReferralsQuery,
  useLazyGetReferralsQuery,
  useGetReferralReferrersQuery,
  useLazyGetReferralReferrersQuery,
  useGetReferralByIdQuery,
  useGetCustomerReferralsQuery,
  useGetReferralSettingsQuery,
  useSaveReferralSettingsMutation,
  useReviewReferralMutation,
} = api;
