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
import { isAdmin } from "./utils/api";

// ----------------------------------------------------------------------

// user: the logged-in user from localStorage, or null
export default function Router(user) {
  const loggedIn = Boolean(user);
  return [
    {
      path: "/dashboard",
      element: loggedIn ? <DashboardLayout /> : <Navigate to="/login" replace />,
      children: [
        { path: "", element: <Navigate to="/dashboard/app" replace /> },
        { path: "app", element: <DashboardApp /> },
        { path: "attendance", element: <Attendance /> },
        { path: "members", element: <Members /> },
        { path: "trainers", element: <Trainers /> },
        { path: "sportType", element: <SportTypes /> },
        { path: "payment", element: <Payment /> },
        { path: "callender", element: <Callender /> },
        { path: "products", element: <Products /> },
        { path: "staff", element: isAdmin(user) ? <Staff /> : <Navigate to="/dashboard/app" replace /> },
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
