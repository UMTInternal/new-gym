import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { LoadingButton } from "@mui/lab";
import Label from "../../components/Label";
import { api, errorMessage, fullName } from "../../utils/api";
import { formatDays, slotLabel } from "./nutritionUtils";

export default function ReviewPlanDialog({ open, onClose, onReviewed, plan }) {
  const [reviewNotes, setReviewNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setReviewNotes(plan?.reviewNotes || "");
      setError("");
    }
  }, [open, plan]);

  if (!plan) return null;

  const submit = async (decision, activate = true) => {
    setBusy(true);
    setError("");
    try {
      await Axios.post(api(`/api/nutrition/plans/${plan._id}/review`), { decision, reviewNotes, activate });
      onReviewed(decision === "approved" ? "Meal plan approved and activated" : "Meal plan returned to draft");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const dietary = plan.member?.dietary || {};

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <span>Qualified professional review</span>
          {plan.aiGenerated && <Label color="warning">AI-generated suggestion</Label>}
        </Stack>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          {error && <Alert severity="error">{error}</Alert>}
          <Alert severity="info">
            {plan.aiDisclaimer || "AI-generated suggestions must be reviewed and verified by a qualified nutritionist before reaching the member."}
          </Alert>

          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Member safety & dietary check — {fullName(plan.member)}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
              <Chip size="small" label={`Diet: ${dietary.dietType || "Balanced"}`} />
              {dietary.allergies?.length ? (
                <Chip size="small" color="error" label={`Allergies: ${dietary.allergies.join(", ")}`} />
              ) : (
                <Chip size="small" variant="outlined" label="No allergies listed" />
              )}
              {dietary.intolerances?.length > 0 && <Chip size="small" color="warning" label={`Intolerances: ${dietary.intolerances.join(", ")}`} />}
              {dietary.dislikes?.length > 0 && <Chip size="small" variant="outlined" label={`Dislikes: ${dietary.dislikes.join(", ")}`} />}
            </Stack>
            {dietary.notes && (
              <Typography variant="body2" sx={{ mt: 1, color: "text.secondary" }}>
                Dietary notes: {dietary.notes}
              </Typography>
            )}
          </Paper>

          <Box>
            <Typography variant="subtitle1">{plan.title}</Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Goal: {plan.goal || "—"} · Targets: {plan.targets?.calories} kcal · {plan.targets?.protein}g P · {plan.targets?.carbs}g C · {plan.targets?.fats}g F · {plan.targets?.waterLiters}L water
            </Typography>
            {plan.notes && (
              <Typography variant="body2" sx={{ mt: 1 }}>
                {plan.notes}
              </Typography>
            )}
          </Box>

          <Divider />
          <Stack spacing={1}>
            <Typography variant="subtitle2">Scheduled meals ({plan.meals?.length || 0})</Typography>
            {(plan.meals || []).map((m, i) => (
              <Paper key={m._id || i} variant="outlined" sx={{ p: 1.5 }}>
                <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1}>
                  <Box>
                    <Typography variant="subtitle2">
                      {m.time} · {slotLabel(m.slot)} — {m.name}
                    </Typography>
                    {m.description && (
                      <Typography variant="body2" sx={{ color: "text.secondary" }}>
                        {m.description}
                      </Typography>
                    )}
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      Schedule: {formatDays(m.daysOfWeek)}
                      {m.alternatives ? ` · Swap: ${m.alternatives}` : ""}
                    </Typography>
                  </Box>
                  <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                    {m.calories} kcal · {m.protein}g P
                  </Typography>
                </Stack>
              </Paper>
            ))}
          </Stack>

          <TextField
            label="Reviewer notes / clinical sign-off"
            placeholder="Confirm allergies checked, macro balance verified, or note modifications..."
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
            multiline
            minRows={2}
            fullWidth
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} color="inherit" disabled={busy}>
          Cancel
        </Button>
        <LoadingButton color="error" variant="outlined" loading={busy} onClick={() => submit("rejected", false)}>
          Reject to draft
        </LoadingButton>
        <LoadingButton color="primary" variant="contained" loading={busy} onClick={() => submit("approved", true)}>
          Approve & activate
        </LoadingButton>
      </DialogActions>
    </Dialog>
  );
}

ReviewPlanDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onReviewed: PropTypes.func.isRequired,
  plan: PropTypes.object,
};

ReviewPlanDialog.defaultProps = { plan: null };
