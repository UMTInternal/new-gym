import PropTypes from "prop-types";
import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Box,
  Button,
  Card,
  CardHeader,
  Checkbox,
  FormControlLabel,
  Grid,
  MenuItem,
  Rating,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import Label from "../../components/Label";
import FormDialog from "../../components/FormDialog";
import { api, errorMessage } from "../../utils/api";

export default function MemberSupportTab({ member, notifications = [], trainer, onReload }) {
  const { enqueueSnackbar } = useSnackbar();
  const [tickets, setTickets] = useState([]);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [ticketForm, setTicketForm] = useState({ subject: "", category: "support", message: "" });
  const [replyText, setReplyText] = useState({});

  const [rating, setRating] = useState(5);
  const [npsScore, setNpsScore] = useState(9);
  const [feedbackCat, setFeedbackCat] = useState("general");
  const [comment, setComment] = useState("");
  const [allowAi, setAllowAi] = useState(
    typeof member?.aiConsent === "boolean" ? member.aiConsent : member?.aiConsent?.allowAiSuggestions !== false
  );

  const loadTickets = useCallback(async () => {
    try {
      const { data } = await Axios.get(api("/api/portal/support"));
      setTickets(data || []);
    } catch (_) {
      // silent
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const submitTicket = async () => {
    await Axios.post(api("/api/portal/support"), ticketForm);
    setTicketOpen(false);
    setTicketForm({ subject: "", category: "support", message: "" });
    enqueueSnackbar("Support / trainer message submitted", { variant: "success" });
    loadTickets();
  };

  const sendReply = async (id) => {
    const text = (replyText[id] || "").trim();
    if (!text) return;
    await Axios.post(api(`/api/portal/support/${id}/reply`), { message: text });
    setReplyText({ ...replyText, [id]: "" });
    loadTickets();
  };

  const submitFeedback = async () => {
    try {
      await Axios.post(api("/api/portal/feedback"), {
        rating: Number(rating),
        npsScore: Number(npsScore),
        category: feedbackCat,
        comment,
      });
      setComment("");
      enqueueSnackbar("Thank you for your feedback!", { variant: "success" });
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not submit feedback"), { variant: "error" });
    }
  };

  const toggleAiConsent = async (checked) => {
    setAllowAi(checked);
    try {
      await Axios.patch(api("/api/portal/privacy"), { allowAiSuggestions: checked });
      enqueueSnackbar("AI privacy preference updated", { variant: "success" });
      if (onReload) onReload();
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not update consent"), { variant: "error" });
    }
  };

  return (
    <Grid container spacing={3}>
      <Grid item xs={12} md={6}>
        <Card sx={{ mb: 3 }}>
          <CardHeader title="My Workout Plan" subheader={member?.workoutPlan?.reviewedByName ? `Approved by ${member.workoutPlan.reviewedByName}` : "Trainer-reviewed program"} />
          <Box sx={{ p: 3, pt: 1 }}>
            {member?.workoutPlan?.sessions?.length ? (
              <Stack spacing={1.5}>
                <Typography variant="subtitle1">{member.workoutPlan.title}</Typography>
                {member.workoutPlan.sessions.map((s) => (
                  <Box key={s.day} sx={{ p: 1.5, borderRadius: 1, bgcolor: "background.neutral" }}>
                    <Typography variant="subtitle2">
                      {s.day} · {s.focus}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {(s.exercises || []).join(" · ")}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            ) : (
              <Typography color="text.secondary">No workout plan published yet. Ask your trainer or send a message below.</Typography>
            )}
          </Box>
        </Card>

        <Card sx={{ p: 3 }}>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Share Gym Feedback & Satisfaction Survey
          </Typography>
          <Stack spacing={2}>
            <Box>
              <Typography variant="caption" color="text.secondary" display="block">
                Overall Experience
              </Typography>
              <Rating value={rating} onChange={(e, v) => setRating(v || 5)} />
            </Box>
            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                type="number"
                label="Recommend (NPS 0-10)"
                value={npsScore}
                onChange={(e) => setNpsScore(e.target.value)}
                inputProps={{ min: 0, max: 10 }}
              />
              <TextField select fullWidth label="Area" value={feedbackCat} onChange={(e) => setFeedbackCat(e.target.value)}>
                {["general", "facilities", "trainers", "classes", "nutrition", "support"].map((c) => (
                  <MenuItem key={c} value={c}>
                    {c}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <TextField multiline minRows={2} label="Comments / Suggestions" value={comment} onChange={(e) => setComment(e.target.value)} />
            <Button variant="contained" onClick={submitFeedback}>
              Submit Feedback
            </Button>
          </Stack>
        </Card>
      </Grid>

      <Grid item xs={12} md={6}>
        <Card sx={{ mb: 3 }}>
          <CardHeader
            title="Trainer Chat & Support Requests"
            subheader={trainer ? `Assigned trainer: ${trainer.firstName} ${trainer.lastName}` : "Front desk & trainer assistance"}
            action={
              <Button variant="contained" size="small" onClick={() => setTicketOpen(true)}>
                New request
              </Button>
            }
          />
          <Box sx={{ p: 3, pt: 1 }}>
            <Stack spacing={2}>
              {tickets.map((t) => (
                <Box key={t._id} sx={{ p: 2, borderRadius: 1.5, border: (th) => `1px solid ${th.palette.divider}` }}>
                  <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
                    <Typography variant="subtitle2">{t.subject}</Typography>
                    <Label color={t.status === "resolved" ? "success" : "warning"}>{t.status}</Label>
                  </Stack>
                  <Stack spacing={0.5} sx={{ mb: 1.5 }}>
                    {(t.messages || []).map((m) => (
                      <Typography key={m._id || `${m.at}-${m.senderName}`} variant="body2" color={m.senderType === "staff" ? "primary.main" : "text.secondary"}>
                        <strong>{m.senderName}:</strong> {m.text}
                      </Typography>
                    ))}
                  </Stack>
                  <Stack direction="row" spacing={1}>
                    <TextField
                      size="small"
                      fullWidth
                      placeholder="Reply..."
                      value={replyText[t._id] || ""}
                      onChange={(e) => setReplyText({ ...replyText, [t._id]: e.target.value })}
                    />
                    <Button size="small" variant="outlined" onClick={() => sendReply(t._id)}>
                      Send
                    </Button>
                  </Stack>
                </Box>
              ))}
              {!tickets.length && <Typography color="text.secondary">No open requests or trainer messages.</Typography>}
            </Stack>
          </Box>
        </Card>

        <Card sx={{ p: 3 }}>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Notifications & Privacy Consent
          </Typography>
          <FormControlLabel
            control={<Checkbox checked={allowAi} onChange={(e) => toggleAiConsent(e.target.checked)} />}
            label="Allow AI-drafted workout & diet suggestions (reviewed by trainers/nutritionists)"
            sx={{ mb: 2 }}
          />
          <Stack spacing={1}>
            {notifications.slice(0, 6).map((n) => (
              <Box key={n._id} sx={{ py: 0.75, borderBottom: "1px dashed", borderColor: "divider" }}>
                <Typography variant="subtitle2">{n.title}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {n.description}
                </Typography>
              </Box>
            ))}
            {!notifications.length && <Typography color="text.secondary">No recent notifications.</Typography>}
          </Stack>
        </Card>
      </Grid>

      <FormDialog open={ticketOpen} onClose={() => setTicketOpen(false)} title="Message Gym Support or Trainer" onSubmit={submitTicket} submitLabel="Send Message">
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField select label="Topic" value={ticketForm.category} onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}>
            <MenuItem value="support">General Support</MenuItem>
            <MenuItem value="trainer_chat">Message My Trainer</MenuItem>
            <MenuItem value="renewal">Renewal / Plan Change</MenuItem>
            <MenuItem value="billing">Billing / Receipt Inquiry</MenuItem>
            <MenuItem value="freeze">Membership Freeze</MenuItem>
          </TextField>
          <TextField label="Subject" value={ticketForm.subject} onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })} required />
          <TextField multiline minRows={3} label="Message" value={ticketForm.message} onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })} required />
        </Stack>
      </FormDialog>
    </Grid>
  );
}

MemberSupportTab.propTypes = {
  member: PropTypes.object,
  notifications: PropTypes.array,
  trainer: PropTypes.object,
  onReload: PropTypes.func,
};
