import PropTypes from "prop-types";
import { useRef, useState } from "react";
import { IconButton, ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";
import Iconify from "./Iconify";

// "⋮" button with a list of actions: [{ label, icon, onClick, color }]
export default function RowMenu({ actions, label = "Actions" }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);

  return (
    <>
      <IconButton ref={ref} aria-label={label} onClick={() => setOpen(true)}>
        <Iconify icon="eva:more-vertical-fill" width={20} height={20} />
      </IconButton>
      <Menu
        open={open}
        anchorEl={ref.current}
        onClose={() => setOpen(false)}
        PaperProps={{ sx: { width: 200, maxWidth: "100%" } }}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {actions.map((action) => (
          <MenuItem
            key={action.label}
            onClick={() => {
              setOpen(false);
              action.onClick();
            }}
            sx={{ color: action.color === "error" ? "error.main" : "text.secondary" }}
          >
            <ListItemIcon sx={{ color: "inherit" }}>
              <Iconify icon={action.icon} width={22} height={22} />
            </ListItemIcon>
            <ListItemText primary={action.label} primaryTypographyProps={{ variant: "body2" }} />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

RowMenu.propTypes = {
  actions: PropTypes.arrayOf(
    PropTypes.shape({
      label: PropTypes.string.isRequired,
      icon: PropTypes.string.isRequired,
      onClick: PropTypes.func.isRequired,
      color: PropTypes.string,
    })
  ).isRequired,
  label: PropTypes.string,
};
