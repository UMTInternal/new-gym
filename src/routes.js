import { Navigate, Outlet } from "react-router-dom";
// layouts
import DashboardLayout from "./layouts/dashboard";
// pages
import Login from "./pages/Login";
import Register from "./pages/Register";
import DashboardApp from "./pages/DashboardApp";
import Products from "./pages/Products";
import Members from "./pages/Members";
import NotFound from "./pages/Page404";
import Callender from "./pages/Callender";
import SportTypes from "./pages/SportTypes";
import Trainers from "./pages/Trainers";
import Payment from "./pages/Payement";
import Settings from "./pages/Settings";
import Profil from "./pages/Profil";
import Staff from "./pages/RegisterReception";
import Attendance from "./pages/Attendance";
import Plans from "./pages/Plans";
import Corporates from "./pages/Corporates";
import Coupons from "./pages/Coupons";
import Reminders from "./pages/Reminders";
import AccessDevices from "./pages/AccessDevices";
import MemberProfile from "./pages/MemberProfile";
import Expenses from "./pages/Expenses";
import Reports from "./pages/Reports";
import GymSettings from "./pages/GymSettings";
import MemberPortal from "./pages/MemberPortal";
import Nutrition from "./pages/Nutrition";
import Classes from "./pages/Classes";
import Crm from "./pages/Crm";
import Hr from "./pages/Hr";
import Marketing from "./pages/Marketing";
import Branches from "./pages/Branches";
import AiInsights from "./pages/AiInsights";
import AdminSecurity from "./pages/AdminSecurity";
import { can, isMemberUser } from "./utils/api";

// A page that needs a permission (the server checks it again for every request)
const guarded = (user, permission, element) =>
  can(permission, user) ? element : <Navigate to="/dashboard/app" replace />;

// A member app login sees only their own membership (and can change their password)
function memberRoutes() {
  return [
    {
      path: "/dashboard",
      element: <DashboardLayout />,
      children: [
        { path: "my", element: <MemberPortal /> },
        { path: "settings", element: <Settings /> },
        { path: "*", element: <Navigate to="/dashboard/my" replace /> },
        { path: "", element: <Navigate to="/dashboard/my" replace /> },
      ],
    },
    { path: "*", element: <Navigate to="/dashboard/my" replace /> },
  ];
}

// ----------------------------------------------------------------------

// user: the logged-in user from localStorage, or null
export default function Router(user) {
  const loggedIn = Boolean(user);
  if (loggedIn && isMemberUser(user)) return memberRoutes();
  return [
    {
      path: "/dashboard",
      element: loggedIn ? <DashboardLayout /> : <Navigate to="/login" replace />,
      children: [
        { path: "", element: <Navigate to="/dashboard/app" replace /> },
        { path: "app", element: <DashboardApp /> },
        { path: "attendance", element: guarded(user, "attendance.manage", <Attendance />) },
        { path: "members", element: guarded(user, "members.view", <Members />) },
        { path: "members/:id", element: guarded(user, "members.view", <MemberProfile />) },
        { path: "plans", element: <Plans /> },
        { path: "corporates", element: guarded(user, "members.view", <Corporates />) },
        { path: "coupons", element: guarded(user, "memberships.sell", <Coupons />) },
        { path: "reminders", element: guarded(user, "members.view", <Reminders />) },
        { path: "trainers", element: <Trainers /> },
        { path: "sportType", element: <SportTypes /> },
        { path: "payment", element: guarded(user, "payments.view", <Payment />) },
        { path: "expenses", element: guarded(user, "expenses.view", <Expenses />) },
        { path: "reports", element: guarded(user, "reports.view", <Reports />) },
        { path: "gym-settings", element: guarded(user, "settings.manage", <GymSettings />) },
        { path: "access-devices", element: guarded(user, "settings.manage", <AccessDevices />) },
        { path: "callender", element: <Callender /> },
        { path: "classes", element: <Classes /> },
        { path: "nutrition", element: guarded(user, "nutrition.view", <Nutrition />) },
        { path: "products", element: <Products /> },
        { path: "staff", element: guarded(user, "staff.manage", <Staff />) },
        { path: "crm", element: guarded(user, "crm.view", <Crm />) },
        { path: "marketing", element: guarded(user, "marketing.manage", <Marketing />) },
        { path: "hr", element: guarded(user, "hr.view", <Hr />) },
        { path: "branches", element: <Branches /> },
        { path: "ai-insights", element: <AiInsights /> },
        { path: "security", element: guarded(user, "security.manage", <AdminSecurity />) },
        { path: "profil", element: <Profil /> },
        { path: "settings", element: <Settings /> },
        { path: "*", element: <NotFound /> },
      ],
    },
    {
      path: "/",
      element: loggedIn ? <Navigate to="/dashboard/app" replace /> : <Outlet />,
      children: [
        { path: "", element: <Navigate to="/login" replace /> },
        { path: "login", element: <Login /> },
        { path: "register", element: <Register /> },
      ],
    },
    { path: "*", element: loggedIn ? <Navigate to="/dashboard/404" replace /> : <NotFound /> },
  ];
}

