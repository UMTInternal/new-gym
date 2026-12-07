import PropTypes from "prop-types";
import { Link as RouterLink } from "react-router-dom";
import { Box, Typography } from "@mui/material";

Logo.propTypes = {
  sx: PropTypes.object,
  inverse: PropTypes.bool,
};

export default function Logo({ sx, inverse = false }) {
  const primary = inverse ? "#FFFFFF" : "#0B211B";
  const accent = inverse ? "#34D399" : "#157A48";

  return (
    <RouterLink to="/" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
      <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1.25, ...sx }}>
        <Box
          component="svg"
          viewBox="0 0 44 44"
          sx={{ width: 34, height: 34, flexShrink: 0 }}
          fill="none"
          aria-hidden="true"
        >
          <rect x="2.5" y="2.5" width="39" height="39" rx="10" stroke={accent} strokeWidth="3.2" />
          <rect x="9" y="16" width="3.5" height="12" rx="1.5" fill={accent} />
          <rect x="14" y="12" width="4" height="20" rx="1.5" fill={primary} />
          <rect x="18" y="20" width="8" height="4" rx="1" fill={primary} />
          <rect x="26" y="12" width="4" height="20" rx="1.5" fill={primary} />
          <rect x="31.5" y="16" width="3.5" height="12" rx="1.5" fill={accent} />
        </Box>
        <Typography
          component="span"
          sx={{
            fontWeight: 800,
            fontSize: "1.125rem",
            letterSpacing: "0.04em",
            lineHeight: 1,
            color: primary,
            whiteSpace: "nowrap",
          }}
        >
          ULTRA{" "}
          <Box component="span" sx={{ color: accent, fontWeight: 700 }}>
            GYM
          </Box>
        </Typography>
      </Box>
    </RouterLink>
  );
}
