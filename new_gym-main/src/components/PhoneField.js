import PropTypes from "prop-types";
import { Box, FormLabel } from "@mui/material";
import PhoneInput from "react-phone-input-2";
import "react-phone-input-2/lib/style.css";

// react-phone-input-2 styled to match MUI outlined text fields (height, border, radius, focus ring)
export default function PhoneField({ label = "Phone number", required, value, onChange, country = "ma" }) {
  return (
    <Box
      sx={(theme) => ({
        "& .react-tel-input .form-control": {
          width: "100%",
          height: 56,
          fontSize: theme.typography.body1.fontSize,
          fontFamily: theme.typography.fontFamily,
          color: theme.palette.text.primary,
          borderRadius: `${theme.shape.borderRadius}px`,
          border: `1px solid ${theme.palette.grey[500_32]}`,
          transition: theme.transitions.create(["border-color", "box-shadow"]),
        },
        "& .react-tel-input .form-control:hover": { borderColor: theme.palette.text.primary },
        "& .react-tel-input .form-control:focus": {
          borderColor: theme.palette.primary.main,
          boxShadow: `inset 0 0 0 1px ${theme.palette.primary.main}`,
        },
        "& .react-tel-input .flag-dropdown": {
          border: `1px solid ${theme.palette.grey[500_32]}`,
          borderRight: "none",
          borderRadius: `${theme.shape.borderRadius}px 0 0 ${theme.shape.borderRadius}px`,
          backgroundColor: theme.palette.background.neutral,
        },
        "& .react-tel-input .flag-dropdown.open, & .react-tel-input .selected-flag:hover, & .react-tel-input .selected-flag:focus": {
          backgroundColor: theme.palette.grey[300],
          borderRadius: `${theme.shape.borderRadius}px 0 0 ${theme.shape.borderRadius}px`,
        },
        "& .react-tel-input .country-list": {
          borderRadius: `${theme.shape.borderRadius}px`,
          boxShadow: theme.customShadows.z16,
          fontFamily: theme.typography.fontFamily,
        },
      })}
    >
      <FormLabel sx={{ display: "block", mb: 0.75, typography: "body2" }}>
        {label}
        {required && " *"}
      </FormLabel>
      <PhoneInput country={country} value={value} onChange={onChange} />
    </Box>
  );
}

PhoneField.propTypes = {
  label: PropTypes.string,
  required: PropTypes.bool,
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  country: PropTypes.string,
};
