import PropTypes from "prop-types";
// material
import { alpha, styled } from "@mui/material/styles";
import { Box, Stack, AppBar, Toolbar, IconButton } from "@mui/material";
import Iconify from "../../components/Iconify";
//
import AccountPopover from "./AccountPopover";
import NotificationsPopover from "./NotificationsPopover";
import { isMemberUser } from "../../utils/api";

// ----------------------------------------------------------------------

const DRAWER_WIDTH = 236;
const APPBAR_MOBILE = 64;
const APPBAR_DESKTOP = 80;

const RootStyle = styled(AppBar)(({ theme }) => ({
  boxShadow: "none",
  backdropFilter: "blur(12px)",
  WebkitBackdropFilter: "blur(12px)", // Fix on Mobile
  backgroundColor: alpha(theme.palette.background.paper, 0.92),
  borderBottom: `1px solid ${theme.palette.grey[500_24]}`,
  transition: theme.transitions.create(["left", "width"], { duration: theme.transitions.duration.short }),
}));

const ToolbarStyle = styled(Toolbar)(({ theme }) => ({
  minHeight: APPBAR_MOBILE,
  [theme.breakpoints.up("lg")]: {
    minHeight: APPBAR_DESKTOP,
    padding: theme.spacing(0, 5),
  },
}));

// ----------------------------------------------------------------------

DashboardNavbar.propTypes = { onOpenSidebar: PropTypes.func, sidebarExpanded: PropTypes.bool };

export default function DashboardNavbar({ onOpenSidebar, sidebarExpanded }) {
  return (
    <RootStyle
      sx={{
        left: { lg: sidebarExpanded ? `${DRAWER_WIDTH}px` : "76px" },
        width: { lg: sidebarExpanded ? `calc(100% - ${DRAWER_WIDTH}px)` : "calc(100% - 76px)" },
      }}
    >
      <ToolbarStyle>
        <IconButton
          onClick={onOpenSidebar}
          aria-label="Open menu"
          sx={{ mr: 1, color: "text.primary", display: { lg: "none" } }}
        >
          <Iconify icon="eva:menu-2-fill" />
        </IconButton>

        <Box sx={{ flexGrow: 1 }} />

        <Stack direction="row" alignItems="center" spacing={{ xs: 0.5, sm: 1.5 }}>
          {/* staff notifications (expiring memberships...) are not for members */}
          {!isMemberUser() && <NotificationsPopover />}
          <AccountPopover />
        </Stack>
      </ToolbarStyle>
    </RootStyle>
  );
}
