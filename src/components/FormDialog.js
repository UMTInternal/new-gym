import PropTypes from "prop-types";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Typography,
} from "@mui/material";
import { LoadingButton } from "@mui/lab";
import { useTheme } from "@mui/material/styles";
import useMediaQuery from "@mui/material/useMediaQuery";
import Iconify from "./Iconify";
import { errorMessage } from "../utils/api";

// Dialog with a form: shows a spinner while `onSubmit` runs and the error message
// if it throws (validation Error or failed request). The caller closes it on success.
export default function FormDialog({
  open,
  onClose,
  title,
  subtitle,
  onSubmit,
  submitLabel = "Save",
  maxWidth = "sm",
  children,
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  // onSubmit may navigate away (unmounting the dialog) before it resolves
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    []
  );

  useEffect(() => {
    if (open) setError("");
  }, [open]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await onSubmit();
    } catch (err) {
      if (mounted.current) setError(errorMessage(err));
    } finally {
      if (mounted.current) setSubmitting(false);
    }
  };

  const close = () => {
    if (!submitting) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      fullWidth
      maxWidth={maxWidth}
      fullScreen={fullScreen}
      // Focus the first field once the dialog is shown (MUI's autoFocus breaks the outlined label notch),
      // unless the user already started typing in a field while it was opening
      TransitionProps={{
        onEntered: (node) =>
          !(node.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) &&
          node
            .querySelector(
              'input:not([type="hidden"]):not([type="file"]):not([disabled]):not([tabindex="-1"]):not([aria-hidden="true"]), textarea:not([aria-hidden="true"])'
            )
            ?.focus(),
      }}
    >
      <form onSubmit={handleSubmit} style={{ display: "contents" }}>
        <DialogTitle component="div" sx={{ pr: 7 }}>
          <Typography variant="h5" component="h2">
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
              {subtitle}
            </Typography>
          )}
          <IconButton aria-label="Close" onClick={close} sx={{ position: "absolute", right: 16, top: 16 }}>
            <Iconify icon="eva:close-fill" width={22} height={22} />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ pt: 3 }}>
          {error && (
            <Alert severity="error" sx={{ mb: 3 }} role="alert">
              {error}
            </Alert>
          )}
          {children}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button color="inherit" onClick={close} disabled={submitting}>
            Cancel
          </Button>
          <LoadingButton type="submit" variant="contained" loading={submitting}>
            {submitLabel}
          </LoadingButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}

FormDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  title: PropTypes.node.isRequired,
  subtitle: PropTypes.node,
  onSubmit: PropTypes.func.isRequired,
  submitLabel: PropTypes.node,
  maxWidth: PropTypes.oneOf(["xs", "sm", "md", "lg"]),
  children: PropTypes.node,
};
