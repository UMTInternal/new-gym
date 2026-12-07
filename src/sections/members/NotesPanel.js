import PropTypes from "prop-types";
import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Box, Button, Card, Checkbox, Divider, FormControlLabel, IconButton, Stack, TextField, Tooltip, Typography } from "@mui/material";
import EmptyState from "../../components/EmptyState";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import { api, can, errorMessage } from "../../utils/api";

const fWhen = (d) => new Date(d).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// Staff notes about a member: pinned notes first, then newest first
export default function NotesPanel({ memberId, notes, onChange }) {
  const { enqueueSnackbar } = useSnackbar();
  const canEdit = can("members.edit");
  const [text, setText] = useState("");
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const list = [...(notes || [])].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || new Date(b.createdAt) - new Date(a.createdAt));

  const run = async (request, message) => {
    try {
      const { data } = await request();
      onChange(data);
      if (message) enqueueSnackbar(message, { variant: "success" });
      return true;
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
      return false;
    }
  };

  const add = async (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    setSaving(true);
    if (await run(() => Axios.post(api(`/api/members/${memberId}/notes`), { text: text.trim(), pinned }), "Note added")) {
      setText("");
      setPinned(false);
    }
    setSaving(false);
  };

  return (
    <Card>
      {canEdit && (
        <Box component="form" onSubmit={add} sx={{ p: 3 }}>
          <TextField
            label="Add a note"
            placeholder="e.g. Prefers morning sessions; asked about personal training"
            value={text}
            onChange={(e) => setText(e.target.value)}
            multiline
            minRows={2}
            fullWidth
            inputProps={{ maxLength: 2000 }}
          />
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1.5 }}>
            <FormControlLabel control={<Checkbox checked={pinned} onChange={(e) => setPinned(e.target.checked)} />} label="Pin to the top" />
            <Button type="submit" variant="contained" disabled={saving || !text.trim()} startIcon={<Iconify icon="eva:plus-fill" />}>
              Add note
            </Button>
          </Stack>
        </Box>
      )}
      {canEdit && <Divider />}
      {list.length === 0 ? (
        <EmptyState compact icon="eva:message-square-outline" title="No notes yet" sx={{ py: 6 }} />
      ) : (
        <Stack divider={<Divider flexItem />}>
          {list.map((n) => (
            <Stack key={n._id} direction="row" spacing={2} sx={{ px: 3, py: 2 }} alignItems="flex-start">
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                  {n.pinned && <Label color="warning">Pinned</Label>}
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    {[n.byName, fWhen(n.createdAt)].filter(Boolean).join(" · ")}
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  {n.text}
                </Typography>
              </Box>
              {canEdit && (
                <Stack direction="row">
                  <Tooltip title={n.pinned ? "Unpin" : "Pin"}>
                    <IconButton size="small" onClick={() => run(() => Axios.patch(api(`/api/members/${memberId}/notes/${n._id}`), { pinned: !n.pinned }))}>
                      <Iconify icon={n.pinned ? "eva:bookmark-fill" : "eva:bookmark-outline"} width={18} height={18} />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Delete note">
                    <IconButton size="small" color="error" onClick={() => run(() => Axios.delete(api(`/api/members/${memberId}/notes/${n._id}`)), "Note deleted")}>
                      <Iconify icon="eva:trash-2-outline" width={18} height={18} />
                    </IconButton>
                  </Tooltip>
                </Stack>
              )}
            </Stack>
          ))}
        </Stack>
      )}
    </Card>
  );
}

NotesPanel.propTypes = { memberId: PropTypes.string.isRequired, notes: PropTypes.array, onChange: PropTypes.func.isRequired };
