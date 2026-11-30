import PropTypes from "prop-types";
import { Box, Stack, Typography } from "@mui/material";
import Iconify from "./Iconify";

// Friendly placeholder for lists and widgets that have nothing to show yet.
export default function EmptyState({ icon = "eva:inbox-outline", title, description, action, compact, sx }) {
  return (
    <Stack
      alignItems="center"
      justifyContent="center"
      spacing={1}
      sx={{ py: compact ? 3 : 6, px: 3, textAlign: "center", ...sx }}
    >
      <Box
        sx={{
          width: compact ? 48 : 64,
          height: compact ? 48 : 64,
          mb: 1,
          borderRadius: "50%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "primary.main",
          bgcolor: "primary.lighter",
        }}
      >
        <Iconify icon={icon} width={compact ? 24 : 32} height={compact ? 24 : 32} />
      </Box>
      <Typography variant="subtitle1">{title}</Typography>
      {description && (
        <Typography variant="body2" sx={{ color: "text.secondary", maxWidth: 380 }}>
          {description}
        </Typography>
      )}
      {action && <Box sx={{ pt: 1.5 }}>{action}</Box>}
    </Stack>
  );
}

EmptyState.propTypes = {
  icon: PropTypes.string,
  title: PropTypes.node.isRequired,
  description: PropTypes.node,
  action: PropTypes.node,
  compact: PropTypes.bool,
  sx: PropTypes.object,
};
