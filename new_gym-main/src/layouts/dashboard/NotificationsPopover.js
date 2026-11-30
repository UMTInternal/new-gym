import PropTypes from "prop-types";
import { useCallback, useEffect, useRef, useState } from "react";
import Axios from "axios";
import { formatDistanceToNow } from "date-fns";
// material
import { alpha } from "@mui/material/styles";
import {
  Box,
  List,
  Badge,
  Avatar,
  Tooltip,
  Divider,
  IconButton,
  Typography,
  ListItemText,
  ListItemAvatar,
  ListItem,
} from "@mui/material";
// components
import Iconify from "../../components/Iconify";
import Scrollbar from "../../components/Scrollbar";
import MenuPopover from "../../components/MenuPopover";
import EmptyState from "../../components/EmptyState";
import { api } from "../../utils/api";

// ----------------------------------------------------------------------

NotificationItem.propTypes = {
  notification: PropTypes.object.isRequired,
};

export function NotificationItem({ notification }) {
  const credit = notification.type === "payment_endedwith_credit";
  return (
    <ListItem
      sx={{
        py: 1.5,
        px: 2.5,
        ...(notification.isUnRead && { bgcolor: "action.selected" }),
      }}
    >
      <ListItemAvatar>
        <Avatar sx={{ bgcolor: credit ? "warning.lighter" : "info.lighter", color: credit ? "warning.dark" : "info.dark" }}>
          <Iconify icon={credit ? "eva:alert-triangle-fill" : "eva:refresh-fill"} width={22} height={22} />
        </Avatar>
      </ListItemAvatar>
      <ListItemText
        primary={
          <Typography variant="subtitle2">
            {notification.title}
            <Typography component="span" variant="body2" sx={{ color: "text.secondary" }}>
              &nbsp;{notification.description}
            </Typography>
          </Typography>
        }
        secondary={
          notification.createdAt && (
            <Typography
              variant="caption"
              sx={{ mt: 0.5, display: "flex", alignItems: "center", color: "text.disabled" }}
            >
              <Iconify icon="eva:clock-fill" sx={{ mr: 0.5, width: 16, height: 16 }} />
              {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true })}
            </Typography>
          )
        }
      />
    </ListItem>
  );
}

// ----------------------------------------------------------------------

export default function NotificationsPopover() {
  const anchorRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);

  // The server turns expired memberships into notifications when they are fetched
  const load = useCallback(() => {
    Axios.get(api("/api/notifications"))
      .then((response) => setNotifications(response.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const totalUnRead = notifications.filter((item) => item.isUnRead).length;

  const handleMarkAllAsRead = async () => {
    await Axios.patch(api("/api/notifications/read"));
    setNotifications(notifications.map((n) => ({ ...n, isUnRead: false })));
  };

  return (
    <>
      <IconButton
        ref={anchorRef}
        size="large"
        aria-label={`Notifications (${totalUnRead} unread)`}
        color={open ? "primary" : "default"}
        onClick={() => {
          load();
          setOpen(true);
        }}
        sx={{
          ...(open && {
            bgcolor: (theme) => alpha(theme.palette.primary.main, theme.palette.action.focusOpacity),
          }),
        }}
      >
        <Badge badgeContent={totalUnRead} color="error">
          <Iconify icon="eva:bell-fill" width={20} height={20} />
        </Badge>
      </IconButton>

      <MenuPopover open={open} onClose={() => setOpen(false)} anchorEl={anchorRef.current} sx={{ width: 380, maxWidth: "calc(100vw - 24px)" }}>
        <Box sx={{ display: "flex", alignItems: "center", py: 2, px: 2.5 }}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="subtitle1">Notifications</Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {totalUnRead > 0 ? `You have ${totalUnRead} unread` : "You're all caught up"}
            </Typography>
          </Box>
          {totalUnRead > 0 && (
            <Tooltip title="Mark all as read">
              <IconButton color="primary" onClick={handleMarkAllAsRead} aria-label="Mark all as read">
                <Iconify icon="eva:done-all-fill" width={20} height={20} />
              </IconButton>
            </Tooltip>
          )}
        </Box>

        <Divider />

        {notifications.length === 0 ? (
          <EmptyState
            compact
            icon="eva:bell-off-outline"
            title="No notifications"
            description="You'll see expired memberships and unpaid credit here."
          />
        ) : (
          <Scrollbar sx={{ maxHeight: 420 }}>
            <List disablePadding>
              {notifications.map((notification) => (
                <NotificationItem key={notification._id} notification={notification} />
              ))}
            </List>
          </Scrollbar>
        )}
      </MenuPopover>
    </>
  );
}
