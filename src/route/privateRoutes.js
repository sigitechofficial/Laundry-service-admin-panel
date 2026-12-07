import {
  Dashboard,
  LoginPage,
  ServiceManagement,
  ServicesPage,
  AddOnServicesPage,
  RepairCatalogPage,
  CategoriesPage,
  PreferencesPage,
  ServiceDashboardPage,
  ConfigureServicesPage,
  CustomerManagement,
  CustomerSupport,
  DeleteAccountReasons,
  ReviewReasonCodes,
  ShopReviewsInbox,
  SupportTicketsInbox,
  SupportTicketPage,
  CustomerDetails,
  UnpaidFeesPage,
  DriverManagement,
  DriverDetails,
  ZoneManagement,
  ZoneDetails,
  EmployeeManagement,
  EmployeeDetails,
  EditEmployee,
  RolePermission,
  Blogs,
  FAQ,
  EditCustomer,
  AllOrders,
  CompleteOrders,
  PendingOrders,
  CancelledOrders,
  OnHoldOrders,
  PaymentFailures,
  MissedPickupRefunds,
  ActionRequiredOrders,
  EditOrder,
  OrderDetails,
  RecurringSeriesPage,
  CountriesAndCities,
  CountriesPage,
  CitiesPage,
  PoliciesManagement,
  CancellationPolicy,
  OverallPolicies,
  NoShowPolicy,
  ReschedulePolicy,
  PlatformOperationalHours,
  RuntimeChecks,
  StorageFeePolicyPage,
  FailAttemptInstructionsPage,
  LocationCompliancePage,
  BannersPage,
  CampaignsPage,
  PromotionsPage,
  NotifyLogsPage,
  FcmDebugPage,
  SendNotificationsPage,
  AppUpdatesPage,
  AdminNotificationSettingsPage,
  PrivacyPolicy,
  BusinessHandbookPage,
} from "../routes/AsyncComponent";

export const privateRoutes = [
  { path: "/", element: Dashboard, resourceKey: "dashboard_Page" },
  {
    path: "/services-management",
    element: ServiceManagement,
    resourceKey: "services_management_Page",
  },
  {
    path: "/services-management/dashboard",
    element: ServiceDashboardPage,
    resourceKey: "service_dashboard_Page",
  },
  {
    path: "/services-management/services",
    element: ServicesPage,
    resourceKey: "services_page",
  },
  {
    path: "/services-management/add-on-services",
    element: AddOnServicesPage,
    resourceKey: "add_on_services_page",
  },
  {
    path: "/services-management/repair-catalog",
    element: RepairCatalogPage,
    resourceKey: "services_page",
  },
  {
    path: "/services-management/categories",
    element: CategoriesPage,
    resourceKey: "categories_page",
  },
  {
    path: "/services-management/preferences",
    element: PreferencesPage,
    resourceKey: "preferences_page",
  },
  {
    path: "/services-management/configure-services",
    element: ConfigureServicesPage,
    resourceKey: "configure_services_page",
  },
  {
    path: "/customer-management",
    element: CustomerManagement,
    resourceKey: "customer_management_Page",
  },
  {
    path: "/customer-support",
    element: CustomerSupport,
    resourceKey: "customer_support_page",
  },
  {
    path: "/support-tickets",
    element: SupportTicketsInbox,
    resourceKey: "support_tickets_page",
  },
  {
    path: "/support-tickets/:id",
    element: SupportTicketPage,
    resourceKey: "support_ticket_detail_page",
  },
  {
    path: "/notify-logs",
    element: NotifyLogsPage,
    resourceKey: "notify_call_logs_page",
  },
  // Hidden ops route — not in the default sidebar. DEV-only so production builds omit it.
  ...(import.meta.env.DEV
    ? [
        {
          path: "/fcm-debug",
          element: FcmDebugPage,
          resourceKey: "fcm_push_debug_page",
        },
      ]
    : []),
  {
    path: "/send-notifications",
    element: SendNotificationsPage,
    resourceKey: "send_notifications_page",
  },
  {
    path: "/app-updates",
    element: AppUpdatesPage,
    resourceKey: "app_updates_page",
  },
  {
    path: "/admin-notification-settings",
    element: AdminNotificationSettingsPage,
    resourceKey: "admin_notification_settings_page",
  },
  {
    path: "/delete-account-reasons",
    element: DeleteAccountReasons,
    resourceKey: "delete_account_reasons_page",
  },
  {
    path: "/review-reason-codes",
    element: ReviewReasonCodes,
    resourceKey: "review_reason_codes_page",
  },
  {
    path: "/shop-reviews",
    element: ShopReviewsInbox,
    resourceKey: "shop_reviews_page",
  },
  {
    path: "/customer-management/unpaid-fees",
    element: UnpaidFeesPage,
    resourceKey: "customer_unpaid_fees_Page",
  },
  {
    path: "/customer-management/details/:id",
    element: CustomerDetails,
    resourceKey: "customer_details_Page",
  },
  {
    path: "/customer-management/edit/:id",
    element: EditCustomer,
    resourceKey: "customer_edit_Page",
  },
  {
    path: "/driver-management",
    element: DriverManagement,
    resourceKey: "driver_management_Page",
  },
  {
    path: "/driver-management/details/:id",
    element: DriverDetails,
    resourceKey: "driver_details_Page",
  },
  {
    path: "/zone-management",
    element: ZoneManagement,
    resourceKey: "zone_management_Page",
  },
  {
    path: "/zone-management/details/:id",
    element: ZoneDetails,
    resourceKey: "zone_details_Page",
  },
  {
    path: "/employee-management",
    element: EmployeeManagement,
    resourceKey: "employee_management_Page",
  },
  {
    path: "/employee-management/details/:id",
    element: EmployeeDetails,
    resourceKey: "employee_details_Page",
  },
  {
    path: "/employee-management/edit/:id",
    element: EditEmployee,
    resourceKey: "employee_edit_Page",
  },
  {
    path: "/role-permission",
    element: RolePermission,
    resourceKey: "role_permission_page",
  },
  {
    path: "/blogs",
    element: Blogs,
    resourceKey: "blogs_Page",
  },
  {
    path: "/faq",
    element: FAQ,
    resourceKey: "faq_Page",
  },
  {
    path: "/orders/action-required",
    element: ActionRequiredOrders,
    resourceKey: "order_action-required_Page",
  },
  {
    path: "/orders/all-orders",
    element: AllOrders,
    resourceKey: "order_all-orders_Page",
  },
  {
    path: "/orders/complete-orders",
    element: CompleteOrders,
    resourceKey: "order_complete-orders_Page",
  },
  {
    path: "/orders/pending-orders",
    element: PendingOrders,
    resourceKey: "order_pending-orders_Page",
  },
  {
    path: "/orders/cancel-orders",
    element: CancelledOrders,
    resourceKey: "order_cancel-orders_Page",
  },
  {
    path: "/orders/on-hold-orders",
    element: OnHoldOrders,
    resourceKey: "order_on-hold-orders_Page",
  },
  {
    path: "/orders/payment-failures",
    element: PaymentFailures,
    resourceKey: "order_payment-failures_Page",
  },
  {
    path: "/orders/missed-pickup-refunds",
    element: MissedPickupRefunds,
    resourceKey: "order_missed-pickup-refunds_Page",
  },
  {
    path: "/orders/edit/:id",
    element: EditOrder,
    resourceKey: "order_edit_Page",
  },
  {
    path: "/orders/recurring/:orderId",
    element: RecurringSeriesPage,
    resourceKey: "order_details_Page",
  },
  {
    path: "/orders/details/:id",
    element: OrderDetails,
    resourceKey: "order_details_Page",
  },
  {
    path: "/countries-cities",
    element: CountriesAndCities,
    resourceKey: "countries_cities_Page",
  },
  {
    path: "/countries-cities/countries",
    element: CountriesPage,
    resourceKey: "countries_page",
  },
  {
    path: "/countries-cities/cities",
    element: CitiesPage,
    resourceKey: "cities_page",
  },
  {
    path: "/policies-management",
    element: PoliciesManagement,
    resourceKey: "policies_management_page",
  },
  {
    path: "/policies-management/overall-policies",
    element: OverallPolicies,
    resourceKey: "overall_policies_page",
  },
  {
    path: "/policies-management/cancellation-policy",
    element: CancellationPolicy,
    resourceKey: "cancellation_policy_page",
  },
  {
    path: "/policies-management/no-show-policy",
    element: NoShowPolicy,
    resourceKey: "no_show_policy_page",
  },
  {
    path: "/policies-management/reschedule-policy",
    element: ReschedulePolicy,
    resourceKey: "reschedule_policy_page",
  },
  {
    path: "/policies-management/platform-operational-hours",
    element: PlatformOperationalHours,
    resourceKey: "platform_operational_hours_page",
  },
  {
    path: "/policies-management/storage-fee",
    element: StorageFeePolicyPage,
    resourceKey: "storage_fee_policy_page",
  },
  {
    path: "/policies-management/runtime-checks",
    element: RuntimeChecks,
    resourceKey: "policies_management_page",
  },
  {
    path: "/policies-management/fail-attempt-instructions",
    element: FailAttemptInstructionsPage,
    resourceKey: "policies_management_page",
  },
  {
    path: "/policies-management/location-compliance",
    element: LocationCompliancePage,
    resourceKey: "policies_management_page",
  },
  {
    path: "/promotion/banners",
    element: BannersPage,
    resourceKey: "promotion_banners_page",
  },
  {
    path: "/promotion/campaigns",
    element: CampaignsPage,
    resourceKey: "promotion_campaigns_page",
  },
  {
    path: "/promotion/promotions",
    element: PromotionsPage,
    resourceKey: "promotion_promotions_page",
  },
  {
    path: "/privacy-policy",
    element: PrivacyPolicy,
    resourceKey: "privacy_policy_page",
  },
  {
    path: "/business-handbook",
    element: BusinessHandbookPage,
    resourceKey: "business_handbook_page",
  },
];

/** Parent nav paths and retired aliases that must resolve to a live screen. */
export const privateRedirects = [
  { path: "/orders", to: "/orders/action-required" },
  { path: "/promotion", to: "/promotion/promotions" },
  // Coupons (Legacy) and Service Discounts (Legacy) were retired: Promotions replace both.
  { path: "/promotion/promo-codes", to: "/promotion/promotions" },
  { path: "/promotion/service-discounts", to: "/promotion/promotions" },
  { path: "/shop-ratings-report", to: "/reports/shop-ratings" },
  { path: "/zone-management/catalog", to: "/services-management/dashboard" },
];

export const publicRoutes = [
  {
    path: "/login",
    element: LoginPage,
    resourceKey: "login_page",
  },
];
