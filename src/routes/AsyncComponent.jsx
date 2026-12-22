import { lazy } from "react";

export const Dashboard = lazy(() => import("../pages/dashboard/Dashboard"));

export const ServiceManagement = lazy(() =>
  import("../pages/services-management/ServiceManagement")
);
export const ServicesPage = lazy(() =>
  import("../pages/services-management/ServicesPage")
);
export const AddOnServicesPage = lazy(() =>
  import("../pages/services-management/AddOnServicesPage")
);
export const RepairCatalogPage = lazy(() =>
  import("../pages/services-management/RepairCatalogPage")
);
export const CategoriesPage = lazy(() =>
  import("../pages/services-management/CategoriesPage")
);
export const PreferencesPage = lazy(() =>
  import("../pages/services-management/PreferencesPage")
);
export const ServiceDashboardPage = lazy(() =>
  import("../pages/services-management/ServiceDashboardPage")
);
export const ConfigureServicesPage = lazy(() =>
  import("../pages/services-management/ConfigureServicesPage")
);

export const CustomerManagement = lazy(() =>
  import("../pages/customer-management/CustomerManagement")
);

export const CustomerSupport = lazy(() =>
  import("../pages/customer-support/CustomerSupport")
);

export const DeleteAccountReasons = lazy(() =>
  import("../pages/delete-account-reasons/DeleteAccountReasons")
);

export const ReviewReasonCodes = lazy(() =>
  import("../pages/review-reason-codes/ReviewReasonCodes")
);

export const ShopReviewsInbox = lazy(() =>
  import("../pages/shop-reviews/ShopReviewsInbox")
);

export const SupportTicketsInbox = lazy(() =>
  import("../pages/support-tickets/SupportTicketsInbox")
);

export const SupportTicketPage = lazy(() =>
  import("../pages/support-tickets/SupportTicketPage")
);

export const ShopRatingsReport = lazy(() =>
  import("../pages/shop-ratings-report/ShopRatingsReport")
);

export const CustomerDetails = lazy(() =>
  import("../pages/customer-management/customer-details/CustomerDetails")
);

export const UnpaidFeesPage = lazy(() =>
  import("../pages/customer-management/unpaid-fees/UnpaidFeesPage")
);

export const EditCustomer = lazy(() =>
  import("../pages/customer-management/edit-customer/EditCustomer")
);

export const DriverManagement = lazy(() =>
  import("../pages/driver-management/DriverManagement")
);

export const DriverDetails = lazy(() =>
  import("../pages/driver-management/driver-details/DriverDetails")
);

export const ZoneManagement = lazy(() =>
  import("../pages/zone-management/Zone")
);

export const ZoneDetails = lazy(() =>
  import("../pages/zone-management/zone-details/ZoneDetails")
);

export const EmployeeManagement = lazy(() =>
  import("../pages/employee-management/EmployeeManagement")
);

export const EmployeeDetails = lazy(() =>
  import("../pages/employee-management/employee-details/EmployeeDetails")
);

export const EditEmployee = lazy(() =>
  import("../pages/employee-management/edit-employee/EditEmployee")
);

export const ShopManagement = lazy(() =>
  import("../pages/shop-management/ShopManagement")
);
export const ShopDashboardPage = lazy(() =>
  import("../pages/shop-management/ShopDashboardPage")
);
export const ShopsPage = lazy(() =>
  import("../pages/shop-management/ShopsPage")
);
export const ShopEmployeeDetailPage = lazy(() =>
  import("../pages/shop-management/employee-detail/ShopEmployeeDetailPage")
);
export const AddShopPage = lazy(() =>
  import("../pages/shop-management/AddShopPage")
);
export const AdminEarningsPage = lazy(() =>
  import("../pages/shop-management/AdminEarnings")
);
export const ShopEmployeesPage = lazy(() =>
  import("../pages/shop-management/ShopEmployeesPage")
);
export const PendingAgentsPage = lazy(() =>
  import("../pages/shop-management/PendingAgentsPage")
);
export const AgentSettlementPage = lazy(() =>
  import("../pages/shop-management/AgentSettlementPage")
);
export const AgentSettlementDetailPage = lazy(() =>
  import("../pages/shop-management/AgentSettlementDetail")
);
export const LegacyAgentSettlementRedirectPage = lazy(() =>
  import("../pages/shop-management/LegacyAgentSettlementRedirect")
);
export const NotifyLogsPage = lazy(() =>
  import("../pages/notify-logs/NotifyLogsPage")
);
export const FcmDebugPage = lazy(() =>
  import("../pages/fcm-debug/FcmDebugPage")
);
export const SendNotificationsPage = lazy(() =>
  import("../pages/send-notifications/SendNotificationsPage")
);
export const RecurringSeriesPage = lazy(() =>
  import("../pages/order-management/recurring/RecurringSeriesPage")
);
export const AppUpdatesPage = lazy(() =>
  import("../pages/app-updates/AppUpdatesPage")
);
export const AdminNotificationSettingsPage = lazy(() =>
  import("../pages/admin-notification-settings/AdminNotificationSettingsPage")
);
export const AgentRegistrationPage = lazy(() =>
  import("../pages/shop-management/registration/AgentRegistrationPage")
);
export const ShopVisitFormPage = lazy(() =>
  import("../pages/shop-management/registration/ShopVisitFormPage")
);
export const ShopVisitReportPage = lazy(() =>
  import("../pages/shop-management/registration/ShopVisitReportPage")
);
export const ShopDetails = lazy(() =>
  import("../pages/shop-management/ShopDetail")
);
export const ShopManagementLayout = lazy(() =>
  import("../pages/shop-management/ShopManagementLayout")
);

export const RolePermission = lazy(() =>
  import("../pages/role-permission/RolePermission")
);

export const AllOrders = lazy(() =>
  import("../pages/order-management/all-orders/AllOrders")
);

export const CompleteOrders = lazy(() =>
  import("../pages/order-management/complete-orders/CompleteOrders")
);
export const PendingOrders = lazy(() =>
  import("../pages/order-management/pending-orders/PendingOrders")
);

export const CancelledOrders = lazy(() =>
  import("../pages/order-management/cancelled-orders/CancelledOrder")
);

export const OnHoldOrders = lazy(() =>
  import("../pages/order-management/on-hold-orders/OnHoldOrders")
);
export const PaymentFailures = lazy(() =>
  import("../pages/order-management/payment-failures/PaymentFailures")
);
export const MissedPickupRefunds = lazy(() =>
  import("../pages/order-management/missed-pickup-refunds/MissedPickupRefunds")
);
export const ActionRequiredOrders = lazy(() =>
  import("../pages/order-management/action-required/ActionRequiredOrders")
);

export const EditOrder = lazy(() =>
  import("../pages/order-management/edit-order/EditOrder")
);
export const OrderDetails = lazy(() =>
  import("../pages/order-management/order-details/OrderDetailsPage")
);

export const Reports = lazy(() => import("../pages/reports/Reports"));
export const ReportsLayout = lazy(() => import("../pages/reports/ReportsLayout"));
export const TopServicesReport = lazy(() => import("../pages/reports/TopServicesReport"));
export const HourlyReport = lazy(() => import("../pages/reports/HourlyReport"));
export const OnHoldReport = lazy(() => import("../pages/reports/OnHoldReport"));
export const ServiceDemandReport = lazy(() => import("../pages/reports/ServiceDemandReport"));
export const TopPerformingShopsReport = lazy(() => import("../pages/reports/TopPerformingShopsReport"));
export const DailyEarningReport = lazy(() => import("../pages/reports/DailyEarningReport"));

export const Blogs = lazy(() => import("../pages/blogs/Blogs"));

export const FAQ = lazy(() => import("../pages/faq/FAQ"));

export const CountriesAndCities = lazy(() =>
  import("../pages/countries-cities/CountriesAndCities")
);

export const CountriesPage = lazy(() =>
  import("../pages/countries-cities/CountriesPage")
);

export const CitiesPage = lazy(() =>
  import("../pages/countries-cities/CitiesPage")
);

export const PoliciesManagement = lazy(() =>
  import("../pages/policies-management/PoliciesManagement")
);

export const CancellationPolicy = lazy(() =>
  import("../pages/policies-management/CancellationPolicy")
);

export const OverallPolicies = lazy(() =>
  import("../pages/policies-management/OverallPolicies")
);

export const NoShowPolicy = lazy(() =>
  import("../pages/policies-management/NoShowPolicy")
);

export const ReschedulePolicy = lazy(() =>
  import("../pages/policies-management/ReschedulePolicy")
);

export const PlatformOperationalHours = lazy(() =>
  import("../pages/policies-management/PlatformOperationalHours")
);

export const StorageFeePolicyPage = lazy(() =>
  import("../pages/policies-management/StorageFeePolicyPage")
);

export const RuntimeChecks = lazy(() =>
  import("../pages/policies-management/RuntimeChecks")
);

export const FailAttemptInstructionsPage = lazy(() =>
  import("../pages/policies-management/FailAttemptInstructionsPage")
);

export const LocationCompliancePage = lazy(() =>
  import("../pages/policies-management/LocationCompliancePage")
);


export const BannersPage = lazy(() =>
  import("../pages/promotion/BannersPage")
);

export const CampaignsPage = lazy(() =>
  import("../pages/promotion/CampaignsPage")
);
export const ReferralsPage = lazy(() =>
  import("../pages/promotion/ReferralsPage")
);

export const PromotionsPage = lazy(() =>
  import("../pages/promotion/PromotionsPage")
);

export const LoginPage = lazy(() => import("../pages/auth/LoginPage"));

export const PrivacyPolicy = lazy(() => import("./PrivacyPolicy"));
export const BusinessHandbookPage = lazy(() =>
  import("../pages/business-handbook/BusinessHandbookPage")
);
export const NotFound = lazy(() => import("./NotFound"));
