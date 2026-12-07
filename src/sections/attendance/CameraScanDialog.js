import PropTypes from "prop-types";
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";

// Reads a member's QR code (phone screen or printed card) with the computer's camera
export default function CameraScanDialog({ open, onClose, onCode }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    let stream;
    let frame;
    let stopped = false;
    setError("");
    const tick = () => {
      if (stopped) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
        if (code?.data) {
          stopped = true;
          onCode(code.data);
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot use the camera here (it needs https or localhost).");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        frame = requestAnimationFrame(tick);
      } catch (err) {
        setError(err.name === "NotAllowedError" ? "Camera access was refused. Allow the camera in the browser to scan." : err.message || "No camera found.");
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open, onCode]);

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Scan a membership QR code</DialogTitle>
      <DialogContent>
        {error ? (
          <Alert severity="warning">{error}</Alert>
        ) : (
          <>
            <Box sx={{ position: "relative", borderRadius: 1.5, overflow: "hidden", bgcolor: "grey.900", aspectRatio: "4 / 3" }}>
              <video ref={videoRef} muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              <Box
                sx={{
                  position: "absolute",
                  inset: "18%",
                  border: "3px solid",
                  borderColor: "primary.light",
                  borderRadius: 2,
                  pointerEvents: "none",
                }}
              />
            </Box>
            <Typography variant="body2" sx={{ color: "text.secondary", mt: 1.5 }}>
              Hold the member&apos;s card or phone in front of the camera. A USB or Bluetooth scanner works too: just scan into the
              check-in box.
            </Typography>
          </>
        )}
        <canvas ref={canvasRef} style={{ display: "none" }} />
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

CameraScanDialog.propTypes = { open: PropTypes.bool.isRequired, onClose: PropTypes.func.isRequired, onCode: PropTypes.func.isRequired };
