import PropTypes from "prop-types";
import { Box, Stack, Typography } from "@mui/material";

// Page title with an optional subtitle and actions; stacks vertically on phones.
export default function PageHeader({ title, subtitle, actions, action }) {
  const rightActions = actions || action;
  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      alignItems={{ xs: "stretch", sm: "center" }}
      justifyContent="space-between"
      spacing={2}
      sx={{ mb: { xs: 3, md: 4 } }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="h4">{title}</Typography>
        {subtitle && (
          <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {rightActions && (
        <Stack direction="row" spacing={1.5} sx={{ flexShrink: 0, flexWrap: "wrap", "& > *": { flex: { xs: 1, sm: "none" } } }}>
          {rightActions}
        </Stack>
      )}
    </Stack>
  );
}

PageHeader.propTypes = {
  title: PropTypes.node.isRequired,
  subtitle: PropTypes.node,
  actions: PropTypes.node,
  action: PropTypes.node,
};
