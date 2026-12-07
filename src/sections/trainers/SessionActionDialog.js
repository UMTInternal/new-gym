import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { Alert, Box, Checkbox, FormControlLabel, Rating, Stack, TextField, Typography } from "@mui/material";
import FormDialog from "../../components/FormDialog";
import { api, fullName } from "../../utils/api";
import { fSessionTime, kindLabel } from "./trainerUtils";

const ACTIONS = {
  complete: { title: "Complete session", submit: "Mark completed", done: "Session completed" },
  cancel: { title: "Cancel session", submit: "Cancel session", done: "Session cancelled" },
  no_show: { title: "Member did not come", submit: "Mark no-show", done: "Marked as no-show" },
  feedback: { title: "Session feedback", submit: "Save feedback", done: "Feedback saved" },
};

// Complete / cancel / no-show / feedback for one session
export default function SessionActionDialog({ action, session, onClose, onDone }) {
  const [text, setText] = useState("");
  const [charge, setCharge] = useState(false);
  const [rating, setRating] = useState(0);
  const open = Boolean(action && session);
  const a = ACTIONS[action] || ACTIONS.complete;

  useEffect(() => {
    if (!open) return;
    setText(action === "complete" ? session.summary || "" : action === "feedback" ? session.feedback?.comment || "" : "");
    setRating(session.feedback?.rating || 0);
    setCharge(false);
  }, [open, action, session]);

  const submit = async () => {
    const path = `/api/sessions/${session._id}`;
    if (action === "complete") await Axios.post(api(`${path}/complete`), { summary: text });
    if (action === "cancel") {
      if (!text.trim()) throw new Error("Give a reason for the cancellation.");
      await Axios.post(api(`${path}/cancel`), { reason: text.trim(), charge });
    }
    if (action === "no_show") await Axios.post(api(`${path}/no-show`), { charge });
    if (action === "feedback") {
      if (!rating) throw new Error("Choose 1 to 5 stars.");
      await Axios.post(api(`${path}/feedback`), { rating, comment: text });
    }
    onDone(a.done);
  };

  const fromPackage = Boolean(session?.package || session?.subscription);
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={submit}
      title={a.title}
      subtitle={session ? `${fullName(session.member)} with ${fullName(session.trainer)} · ${kindLabel(session.kind)} · ${fSessionTime(session.start)}` : ""}
      submitLabel={a.submit}
    >
      {open && (
        <Stack spacing={2.5}>
          {action === "complete" && (
            <>
              {session.package && (
                <Alert severity="info">
                  Uses session {session.package.used + 1} of {session.package.total} of {session.package.name}.
                </Alert>
              )}
              <TextField
                label="What was done / client progress"
                value={text}
                onChange={(e) => setText(e.target.value)}
                multiline
                minRows={3}
                fullWidth
                placeholder="e.g. Squats 5x5 at 60 kg, better depth; next time add deadlifts"
              />
            </>
          )}
          {action === "cancel" && (
            <TextField label="Reason" value={text} onChange={(e) => setText(e.target.value)} fullWidth required placeholder="e.g. Member unwell" />
          )}
          {(action === "cancel" || action === "no_show") && fromPackage && (
            <FormControlLabel
              control={<Checkbox checked={charge} onChange={(e) => setCharge(e.target.checked)} />}
              label={action === "cancel" ? "Late cancellation: still use a session of the package" : "Still use a session of the package"}
            />
          )}
          {action === "no_show" && !fromPackage && (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              The session is recorded as a no-show.
            </Typography>
          )}
          {action === "feedback" && (
            <>
              <Box>
                <Typography variant="body2" sx={{ mb: 0.5 }}>
                  How was the session for the member?
                </Typography>
                <Rating value={rating} onChange={(e, v) => setRating(v || 0)} size="large" />
              </Box>
              <TextField label="Comment" value={text} onChange={(e) => setText(e.target.value)} multiline minRows={2} fullWidth />
            </>
          )}
        </Stack>
      )}
    </FormDialog>
  );
}

SessionActionDialog.propTypes = {
  action: PropTypes.oneOf(["complete", "cancel", "no_show", "feedback", null]),
  session: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onDone: PropTypes.func.isRequired,
};
