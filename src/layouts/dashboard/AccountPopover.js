import { useRef, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
// material
import { alpha } from "@mui/material/styles";
import { Button, Box, Divider, MenuItem, Typography, Avatar, IconButton } from "@mui/material";
// components
import Iconify from "../../components/Iconify";
import MenuPopover from "../../components/MenuPopover";
import { getStoredUser, initials, isMemberUser, logout } from "../../utils/api";

// ----------------------------------------------------------------------

const MENU_OPTIONS = [
  { label: "Dashboard", icon: "eva:home-fill", linkTo: "/dashboard/app" },
  { label: "Profile", icon: "eva:person-fill", linkTo: "/dashboard/profil" },
  { label: "Settings", icon: "eva:settings-2-fill", linkTo: "/dashboard/settings" },
];

const MEMBER_MENU = [
  { label: "My membership", icon: "eva:award-fill", linkTo: "/dashboard/my" },
  { label: "Change password", icon: "eva:lock-fill", linkTo: "/dashboard/settings" },
];

// ----------------------------------------------------------------------

export default function AccountPopover() {
  const anchorRef = useRef(null);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const user = getStoredUser() || {};

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <>
      <IconButton
        ref={anchorRef}
        onClick={() => setOpen(true)}
        aria-label="Account menu"
        sx={{
          padding: 0,
          width: 44,
          height: 44,
          ...(open && {
            "&:before": {
              zIndex: 1,
              content: "''",
              width: "100%",
              height: "100%",
              borderRadius: "50%",
              position: "absolute",
              bgcolor: (theme) => alpha(theme.palette.grey[900], 0.72),
            },
          }),
        }}
      >
        <Avatar sx={{ bgcolor: "primary.main", color: "common.white" }}>{initials(user.username)}</Avatar>
      </IconButton>

      <MenuPopover open={open} onClose={() => setOpen(false)} anchorEl={anchorRef.current} sx={{ width: 240 }}>
        <Box sx={{ my: 1.5, px: 2.5 }}>
          <Typography variant="subtitle1" noWrap>
            {user.username}
          </Typography>
          <Typography variant="body2" sx={{ color: "text.secondary" }} noWrap>
            {user.email}
          </Typography>
        </Box>

        <Divider sx={{ my: 1 }} />

        {(isMemberUser(user) ? MEMBER_MENU : MENU_OPTIONS).map((option) => (
          <MenuItem
            key={option.label}
            to={option.linkTo}
            component={RouterLink}
            onClick={() => setOpen(false)}
            sx={{ typography: "body2", py: 1, px: 2.5 }}
          >
            <Iconify icon={option.icon} sx={{ mr: 2, width: 24, height: 24 }} />
            {option.label}
          </MenuItem>
        ))}

        <Box sx={{ p: 2, pt: 1.5 }}>
          <Button fullWidth color="inherit" variant="outlined" onClick={handleLogout}>
            Log out
          </Button>
        </Box>
      </MenuPopover>
    </>
  );
}
