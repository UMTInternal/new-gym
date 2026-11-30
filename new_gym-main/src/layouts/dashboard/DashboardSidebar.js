import PropTypes from "prop-types";
import { useEffect } from "react";
import { Link as RouterLink, useLocation } from "react-router-dom";
// material
import { styled } from "@mui/material/styles";
import { Box, Link, Drawer, Typography, Avatar, IconButton, Tooltip } from "@mui/material";
// hooks
import useResponsive from "../../hooks/useResponsive";
// components
import Logo from "../../components/Logo";
import Scrollbar from "../../components/Scrollbar";
import Iconify from "../../components/Iconify";
import NavSection from "../../components/NavSection";
import { getStoredUser, initials, isAdmin } from "../../utils/api";

// ----------------------------------------------------------------------

const DRAWER_WIDTH = 236;

const RootStyle = styled("div")(({ theme }) => ({
  [theme.breakpoints.up("lg")]: {
    flexShrink: 0,
    width: DRAWER_WIDTH,
    backgroundColor: "#0B211B",
    borderRight: "1px solid rgba(255,255,255,.08)",
  },
}));

const AccountStyle = styled("div")(({ theme }) => ({
  display: "flex",
  alignItems: "center",
  padding: theme.spacing(2, 2.5),
  borderRadius: Number(theme.shape.borderRadius) * 1.5,
  backgroundColor: "rgba(255,255,255,.07)",
  border: "1px solid rgba(255,255,255,.10)",
  boxShadow: "0 12px 28px rgba(0,0,0,.12)",
}));

// ----------------------------------------------------------------------

DashboardSidebar.propTypes = {
  isOpenSidebar: PropTypes.bool,
  isDesktopExpanded: PropTypes.bool,
  onCloseSidebar: PropTypes.func,
  onToggleDesktop: PropTypes.func,
};

export default function DashboardSidebar({ isOpenSidebar, isDesktopExpanded, onCloseSidebar, onToggleDesktop }) {
  const { pathname } = useLocation();
  const isDesktop = useResponsive("up", "lg");
  const user = getStoredUser() || {};

  useEffect(() => {
    if (isOpenSidebar) onCloseSidebar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const renderContent = (collapsed = false, onToggle = onToggleDesktop) => (
    <Scrollbar
      sx={{
        height: 1,
        "& .simplebar-content": { height: 1, display: "flex", flexDirection: "column" },
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: collapsed ? "center" : "flex-start",
          gap: 1,
          mx: collapsed ? 0 : 2,
          mt: 2,
          mb: 1,
          px: collapsed ? 0 : 1.5,
          py: 1.25,
          minHeight: 62,
        }}
      >
        <Tooltip title={collapsed ? "Expand sidebar" : "Collapse sidebar"} placement="right">
          <IconButton
            onClick={onToggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            sx={{
              flexShrink: 0,
              width: 40,
              height: 40,
              color: "#A7F3D0",
              bgcolor: "rgba(52,211,153,.13)",
              border: "1px solid rgba(52,211,153,.2)",
              "&:hover": { bgcolor: "rgba(52,211,153,.22)" },
            }}
          >
            <Iconify icon={collapsed ? "eva:menu-outline" : "eva:arrow-back-outline"} width={20} height={20} />
          </IconButton>
        </Tooltip>
        {!collapsed && <Logo sx={{ height: 44, filter: "brightness(0) invert(1)" }} />}
      </Box>

      <Box sx={{ mb: 2, mx: collapsed ? 0 : 2.5 }}>
        <Link underline="none" component={RouterLink} to="/dashboard/profil">
          <AccountStyle
            sx={{
              px: collapsed ? 0 : 2.5,
              py: collapsed ? 0 : undefined,
              width: collapsed ? 48 : "auto",
              height: collapsed ? 48 : "auto",
              mx: collapsed ? "auto" : 0,
              justifyContent: collapsed ? "center" : "flex-start",
              borderRadius: collapsed ? "50%" : undefined,
              backgroundColor: collapsed ? "rgba(255,255,255,.07)" : undefined,
            }}
          >
            <Tooltip title={collapsed ? user.username : ""} placement="right">
              <Avatar sx={{ width: collapsed ? 36 : 40, height: collapsed ? 36 : 40, bgcolor: "#34D399", color: "#064E3B", fontWeight: 700 }}>
                {initials(user.username)}
              </Avatar>
            </Tooltip>
            {!collapsed && <Box sx={{ ml: 2, minWidth: 0 }}>
              <Typography variant="subtitle2" sx={{ color: "common.white" }} noWrap>
                {user.username}
              </Typography>
              <Typography variant="body2" sx={{ color: "rgba(255,255,255,.58)" }} noWrap>
                {isAdmin(user) ? "Administrator" : "Receptionist"}
              </Typography>
            </Box>}
          </AccountStyle>
        </Link>
      </Box>

      <NavSection dark collapsed={collapsed} />

      <Box sx={{ flexGrow: 1, minHeight: 24 }} />
      {!collapsed && <Box
        sx={{
          mx: 2.5,
          mb: 2.5,
          px: 2,
          py: 1.5,
          borderRadius: 2,
          bgcolor: "rgba(255,255,255,.04)",
          border: "1px solid rgba(255,255,255,.06)",
        }}
      >
        <Typography variant="caption" sx={{ color: "rgba(255,255,255,.45)" }}>
          POCKET GYM
        </Typography>
        <Typography variant="body2" sx={{ color: "rgba(255,255,255,.78)", mt: 0.25 }}>
          Management system
        </Typography>
      </Box>}
    </Scrollbar>
  );

  return (
    <RootStyle
      sx={(theme) => ({
        [theme.breakpoints.up("lg")]: {
          width: isDesktopExpanded ? DRAWER_WIDTH : 76,
          flexBasis: isDesktopExpanded ? DRAWER_WIDTH : 76,
          transition: theme.transitions.create(["width", "flex-basis"], {
            duration: theme.transitions.duration.short,
          }),
        },
      })}
    >
      {!isDesktop && (
        <Drawer
          open={isOpenSidebar}
          onClose={onCloseSidebar}
          PaperProps={{
            sx: {
              width: DRAWER_WIDTH,
              bgcolor: "#0B211B",
              backgroundImage: "linear-gradient(180deg, #0B211B 0%, #102F27 100%)",
            },
          }}
        >
          {renderContent(false, onCloseSidebar)}
        </Drawer>
      )}

      {isDesktop && (
        <Drawer
          open
          variant="persistent"
          PaperProps={{
            sx: {
              width: isDesktopExpanded ? DRAWER_WIDTH : 76,
              bgcolor: "#0B211B",
              backgroundImage: "linear-gradient(180deg, #0B211B 0%, #102F27 100%)",
              borderRight: "1px solid rgba(255,255,255,.08)",
              overflowX: "hidden",
              transition: (theme) => theme.transitions.create("width", { duration: theme.transitions.duration.short }),
            },
          }}
        >
          {renderContent(!isDesktopExpanded, onToggleDesktop)}
        </Drawer>
      )}
    </RootStyle>
  );
}
