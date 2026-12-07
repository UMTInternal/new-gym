import PropTypes from "prop-types";
import { NavLink as RouterLink, matchPath, useLocation } from "react-router-dom";
// material
import { alpha, styled } from "@mui/material/styles";
import { Box, List, ListItemButton, ListItemIcon, ListItemText, ListSubheader } from "@mui/material";
//
import Iconify from "./Iconify";
import { can, isMemberUser } from "../utils/api";

// ----------------------------------------------------------------------

const icon = (name) => <Iconify icon={name} width={22} height={22} />;

// perm: the permission needed to see the item (none = every staff member)
const NAV = [
  {
    subheader: "Overview",
    items: [
      { title: "Dashboard", path: "/dashboard/app", icon: icon("eva:pie-chart-2-fill"), perm: "dashboard.view" },
      { title: "Attendance", path: "/dashboard/attendance", icon: icon("eva:person-done-fill"), perm: "attendance.manage" },
      { title: "Classes & bookings", path: "/dashboard/classes", icon: icon("mdi:yoga") },
      { title: "Calendar", path: "/dashboard/callender", icon: icon("eva:calendar-fill") },
    ],
  },
  {
    subheader: "Members",
    items: [
      { title: "Members", path: "/dashboard/members", icon: icon("eva:people-fill"), perm: "members.view" },
      { title: "Diet & nutrition", path: "/dashboard/nutrition", icon: icon("mdi:food-apple"), perm: "nutrition.view" },
      { title: "Membership plans", path: "/dashboard/plans", icon: icon("eva:pricetags-fill") },
      { title: "Corporate accounts", path: "/dashboard/corporates", icon: icon("eva:briefcase-fill"), perm: "members.view" },
      { title: "Coupons & offers", path: "/dashboard/coupons", icon: icon("eva:gift-fill"), perm: "memberships.sell" },
      { title: "Reminders", path: "/dashboard/reminders", icon: icon("eva:bell-fill"), perm: "members.view" },
      { title: "Sales & CRM", path: "/dashboard/crm", icon: icon("eva:funnel-fill"), perm: "crm.view" },
      { title: "Marketing", path: "/dashboard/marketing", icon: icon("eva:paper-plane-fill"), perm: "marketing.manage" },
    ],
  },
  {
    subheader: "Finance",
    items: [
      { title: "Payments", path: "/dashboard/payment", icon: icon("eva:credit-card-fill"), perm: "payments.view" },
      { title: "Expenses", path: "/dashboard/expenses", icon: icon("eva:shopping-cart-fill"), perm: "expenses.view" },
      { title: "Reports", path: "/dashboard/reports", icon: icon("eva:bar-chart-2-fill"), perm: "reports.view" },
    ],
  },
  {
    subheader: "Gym",
    items: [
      { title: "Trainers", path: "/dashboard/trainers", icon: icon("mdi:whistle") },
      { title: "Sport types", path: "/dashboard/sportType", icon: icon("eva:grid-fill") },
      { title: "Inventory & store", path: "/dashboard/products", icon: icon("eva:shopping-bag-fill") },
    ],
  },
  {
    subheader: "Administration",
    items: [
      { title: "HR & Employees", path: "/dashboard/hr", icon: icon("eva:briefcase-outline"), perm: "hr.view" },
      { title: "Branches", path: "/dashboard/branches", icon: icon("eva:home-fill"), perm: "branches.manage" },
      { title: "AI Insights", path: "/dashboard/ai-insights", icon: icon("eva:flash-fill"), perm: "dashboard.view" },
      { title: "Staff & roles", path: "/dashboard/staff", icon: icon("eva:person-add-fill"), perm: "staff.manage" },
      { title: "Security & Admin", path: "/dashboard/security", icon: icon("eva:shield-fill"), perm: "security.manage" },
      { title: "Gym settings", path: "/dashboard/gym-settings", icon: icon("eva:options-2-fill"), perm: "settings.manage" },
      { title: "Access devices", path: "/dashboard/access-devices", icon: icon("mdi:turnstile"), perm: "settings.manage" },
    ],
  },
];

// Member app logins
const MEMBER_NAV = [
  {
    subheader: "My gym",
    items: [
      { title: "My membership", path: "/dashboard/my", icon: icon("eva:award-fill") },
      { title: "Group classes", path: "/dashboard/my?tab=classes", icon: icon("mdi:yoga") },
      { title: "Diet & nutrition", path: "/dashboard/my?tab=nutrition", icon: icon("mdi:food-apple") },
      { title: "Workouts & Support", path: "/dashboard/my?tab=support", icon: icon("eva:message-circle-fill") },
      { title: "Password", path: "/dashboard/settings", icon: icon("eva:lock-fill") },
    ],
  },
];

const ItemStyle = styled((props) => <ListItemButton disableGutters {...props} />)(({ theme }) => ({
  ...theme.typography.body2,
  height: 46,
  margin: theme.spacing(0, 2, 0.5),
  paddingLeft: theme.spacing(2),
  paddingRight: theme.spacing(1.5),
  borderRadius: theme.shape.borderRadius,
  color: theme.palette.text.secondary,
  "&.active": {
    color: theme.palette.primary.main,
    fontWeight: theme.typography.fontWeightMedium,
    backgroundColor: alpha(theme.palette.primary.main, theme.palette.action.selectedOpacity),
  },
}));

const SubheaderStyle = styled((props) => <ListSubheader disableSticky disableGutters {...props} />)(({ theme }) => ({
  ...theme.typography.overline,
  color: theme.palette.text.disabled,
  backgroundColor: "transparent",
  padding: theme.spacing(2, 2, 1, 4),
  lineHeight: 1.5,
}));

NavItem.propTypes = {
  item: PropTypes.object.isRequired,
  active: PropTypes.bool,
  dark: PropTypes.bool,
  collapsed: PropTypes.bool,
};

function NavItem({ item, active, dark, collapsed }) {
  return (
    <ItemStyle
      component={RouterLink}
      to={item.path}
      aria-label={item.title}
      title={collapsed ? item.title : undefined}
      className={active ? "active" : ""}
      sx={
        dark
          ? {
              height: 48,
              width: collapsed ? 44 : "auto",
              minWidth: collapsed ? 44 : 0,
              mx: collapsed ? "auto" : 1.25,
              my: 0.25,
              px: collapsed ? 0 : 1.75,
              justifyContent: collapsed ? "center" : "flex-start",
              borderRadius: collapsed ? "50%" : 2,
              color: active ? "common.white" : "rgba(255,255,255,.68)",
              ...(collapsed ? { height: 44, my: 0.5, border: "1px solid transparent" } : {}),
              "&.active": {
                color: "common.white",
                bgcolor: collapsed ? "rgba(52,211,153,.2)" : "rgba(52,211,153,.16)",
                borderColor: collapsed ? "rgba(52,211,153,.42)" : "transparent",
                boxShadow: collapsed ? "none" : "inset 3px 0 0 #34D399",
              },
              "&:hover": {
                bgcolor: collapsed ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.06)",
                borderColor: collapsed ? "rgba(255,255,255,.18)" : "transparent",
                color: "common.white",
              },
            }
          : undefined
      }
    >
      <ListItemIcon
        sx={{
          minWidth: collapsed ? 0 : 36,
          mr: collapsed ? 0 : undefined,
          justifyContent: "center",
          color: "inherit",
        }}
      >
        {item.icon}
      </ListItemIcon>
      <ListItemText
        disableTypography
        primary={item.title}
        sx={{
          display: collapsed ? "none" : "block",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      />
    </ItemStyle>
  );
}

NavSection.propTypes = { dark: PropTypes.bool, collapsed: PropTypes.bool };

export default function NavSection({ dark = false, collapsed = false }) {
  const { pathname, search } = useLocation();
  const match = (path) => {
    const [base, q] = path.split("?");
    if (q) return pathname === base && search === `?${q}`;
    if (base === "/dashboard/my" && search) return false;
    return !!matchPath({ path: base, end: false, caseSensitive: false }, pathname);
  };

  return (
    <Box component="nav" aria-label="Main">
      {(isMemberUser() ? MEMBER_NAV : NAV)
        .map((group) => ({ ...group, items: group.items.filter((item) => !item.perm || can(item.perm)) }))
        .filter((group) => group.items.length > 0)
        .map((group) => (
        <List
          key={group.subheader}
          disablePadding
          subheader={
            <SubheaderStyle
              sx={{
                ...(dark ? { color: "rgba(255,255,255,.38)", px: 3.25, pt: 2.25 } : {}),
                ...(collapsed ? { display: "none" } : {}),
              }}
            >
              {group.subheader}
            </SubheaderStyle>
          }
        >
          {group.items.map((item) => (
            <NavItem key={item.path} item={item} active={match(item.path)} dark={dark} collapsed={collapsed} />
          ))}
        </List>
      ))}
    </Box>
  );
}
