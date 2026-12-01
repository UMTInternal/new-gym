import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";
import { Avatar, Box, Button, Stack, Typography } from "@mui/material";
import Iconify from "./Iconify";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = "image/png,image/jpeg,image/gif,image/webp";

// Pick an image and preview it. `value` is the current image URL, `file` the newly picked file.
export default function ImagePicker({ value, file, onChange, label = "Photo", variant = "circular" }) {
  const [error, setError] = useState("");
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : value), [file, value]);

  useEffect(
    () => () => {
      if (file) URL.revokeObjectURL(preview);
    },
    [file, preview]
  );

  const handlePick = (event) => {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    if (!ACCEPT.split(",").includes(picked.type)) {
      setError("Please choose a PNG, JPG, GIF or WebP image.");
      return;
    }
    if (picked.size > MAX_BYTES) {
      setError("That image is larger than 5 MB.");
      return;
    }
    setError("");
    onChange(picked);
  };

  return (
    <Stack direction="row" spacing={2} alignItems="center">
      <Avatar
        src={preview}
        variant={variant}
        alt={label}
        sx={{ width: 72, height: 72, bgcolor: "grey.200", color: "grey.500" }}
      >
        <Iconify icon="eva:camera-outline" width={28} height={28} />
      </Avatar>
      <Box>
        <Button component="label" variant="outlined" size="small" startIcon={<Iconify icon="eva:upload-outline" />}>
          {preview ? `Change ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}
          <input hidden type="file" accept={ACCEPT} onChange={handlePick} />
        </Button>
        <Typography
          variant="caption"
          display="block"
          sx={{ mt: 0.75, color: error ? "error.main" : "text.secondary" }}
        >
          {error || "PNG, JPG, GIF or WebP, up to 5 MB"}
        </Typography>
      </Box>
    </Stack>
  );
}

ImagePicker.propTypes = {
  value: PropTypes.string,
  file: PropTypes.object,
  onChange: PropTypes.func.isRequired,
  label: PropTypes.string,
  variant: PropTypes.oneOf(["circular", "rounded", "square"]),
};
