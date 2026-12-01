import PropTypes from "prop-types";
import { NavLink as RouterLink, matchPath, useLocation } from "react-router-dom";
// material
import { alpha, styled } from "@mui/material/styles";
import { Box, List, ListItemButton, ListItemIcon, ListItemText, ListSubheader } from "@mui/material";
//
import Iconify from "./Iconify";
import { isAdmin } from "../utils/api";

// ----------------------------------------------------------------------

const icon = (name) => <Iconify icon={name} width={22} height={22} />;

const NAV = [
  {
    subheader: "Overview",
    items: [
      { title: "Dashboard", path: "/dashboard/app", icon: icon("eva:pie-chart-2-fill") },
      { title: "Attendance", path: "/dashboard/attendance", icon: icon("eva:person-done-fill") },
      { title: "Calendar", path: "/dashboard/callender", icon: icon("eva:calendar-fill") },
    ],
  },
  {
    subheader: "Management",
    items: [
      { title: "Members", path: "/dashboard/members", icon: icon("eva:people-fill") },
      { title: "Trainers", path: "/dashboard/trainers", icon: icon("mdi:whistle") },
      { title: "Sport types", path: "/dashboard/sportType", icon: icon("eva:grid-fill") },
      { title: "Payments", path: "/dashboard/payment", icon: icon("eva:credit-card-fill") },
      { title: "Products", path: "/dashboard/products", icon: icon("eva:shopping-bag-fill") },
    ],
  },
  {
    subheader: "Administration",
    adminOnly: true,
    items: [{ title: "Staff accounts", path: "/dashboard/staff", icon: icon("eva:person-add-fill") }],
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
      <ListItemText disableTypography primary={item.title} sx={{ display: collapsed ? "none" : "block" }} />
    </ItemStyle>
  );
}

NavSection.propTypes = { dark: PropTypes.bool, collapsed: PropTypes.bool };

export default function NavSection({ dark = false, collapsed = false }) {
  const { pathname } = useLocation();
  const admin = isAdmin();
  const match = (path) => !!matchPath({ path, end: false, caseSensitive: false }, pathname);

  return (
    <Box component="nav" aria-label="Main">
      {NAV.filter((group) => !group.adminOnly || admin).map((group) => (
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
