import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Box, Button, Card, Grid, IconButton, InputAdornment, Skeleton, Stack, TextField, Typography } from "@mui/material";
import FormDialog from "../../components/FormDialog";
import ConfirmDialog from "../../components/ConfirmDialog";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import useApiData from "../../hooks/useApiData";
import { api, can } from "../../utils/api";

function PasswordField({ value, onChange, label = "Password" }) {
  const [show, setShow] = useState(false);
  return (
    <TextField
      label={label}
      type={show ? "text" : "password"}
      value={value}
      onChange={onChange}
      required
      fullWidth
      autoComplete="new-password"
      helperText="At least 6 characters. Give it to the member; they can change it after signing in."
      InputProps={{
        endAdornment: (
          <InputAdornment position="end">
            <IconButton onClick={() => setShow(!show)} edge="end" aria-label={show ? "Hide password" : "Show password"}>
              <Iconify icon={show ? "eva:eye-fill" : "eva:eye-off-fill"} />
            </IconButton>
          </InputAdornment>
        ),
      }}
    />
  );
}

PasswordField.propTypes = { value: PropTypes.string, onChange: PropTypes.func.isRequired, label: PropTypes.string };

// A suggested username: the member code (MBR-00012 -> mbr00012)
const suggestUsername = (member) => String(member.memberCode || member.firstName || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// "Member app" card on the member profile: lets the member sign in and see their own membership
export default function MemberLoginCard({ member }) {
  const { enqueueSnackbar } = useSnackbar();
  const { data: login, loading, reload } = useApiData(`/api/member-logins/${member._id}`, null);
  const manage = can("members.logins");
  const [dialog, setDialog] = useState(null); // "create" | "reset"
  const [confirm, setConfirm] = useState(false);
  const [form, setForm] = useState({ username: "", email: "", password: "" });

  useEffect(() => {
    if (dialog === "create") setForm({ username: suggestUsername(member), email: member.email || "", password: "" });
    if (dialog === "reset") setForm({ username: "", email: "", password: "" });
  }, [dialog, member]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const done = (message) => {
    setDialog(null);
    enqueueSnackbar(message, { variant: "success" });
    reload();
  };

  return (
    <Card sx={{ p: 3, height: "100%" }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
        <Iconify icon="eva:smartphone-outline" width={20} height={20} sx={{ color: "primary.main" }} />
        <Typography variant="subtitle1" sx={{ flexGrow: 1 }}>
          Member app
        </Typography>
        {!loading && <Label color={login ? "success" : "default"}>{login ? "Can sign in" : "No login"}</Label>}
      </Stack>
      {loading && <Skeleton variant="text" height={40} />}
      {!loading && login && (
        <Box>
          <Typography variant="body2">
            Signs in as <b>{login.username}</b>
            {login.email ? ` (${login.email})` : ""} and sees their own membership, payments and visits.
          </Typography>
          {manage && (
            <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
              <Button size="small" variant="outlined" color="inherit" onClick={() => setDialog("reset")}>
                Set new password
              </Button>
              <Button size="small" color="error" onClick={() => setConfirm(true)}>
                Remove login
              </Button>
            </Stack>
          )}
        </Box>
      )}
      {!loading && !login && (
        <Box>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Give {member.firstName} a login to check their membership, payments and visits from their phone.
          </Typography>
          {manage && (
            <Button size="small" variant="outlined" sx={{ mt: 2 }} startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setDialog("create")}>
              Create login
            </Button>
          )}
        </Box>
      )}

      <FormDialog
        open={dialog === "create"}
        onClose={() => setDialog(null)}
        title="Member app login"
        subtitle={`${member.firstName} ${member.lastName}`}
        submitLabel="Create login"
        onSubmit={async () => {
          if (form.username.trim().length < 3) throw new Error("Username must be at least 3 characters.");
          if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) throw new Error("Please enter a valid email address.");
          if (form.password.length < 6) throw new Error("Password must be at least 6 characters.");
          await Axios.post(api(`/api/member-logins/${member._id}`), {
            username: form.username.trim(),
            email: form.email.trim(),
            password: form.password,
          });
          done(`${member.firstName} can now sign in as ${form.username.trim()}`);
        }}
      >
        <Grid container spacing={2.5}>
          <Grid item xs={12} sm={6}>
            <TextField label="Username" value={form.username} onChange={set("username")} required fullWidth autoComplete="off" />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Email" type="email" value={form.email} onChange={set("email")} fullWidth helperText="Optional" />
          </Grid>
          <Grid item xs={12}>
            <PasswordField value={form.password} onChange={set("password")} label="Temporary password" />
          </Grid>
        </Grid>
      </FormDialog>

      <FormDialog
        open={dialog === "reset"}
        onClose={() => setDialog(null)}
        title="Set a new password"
        subtitle={login?.username}
        submitLabel="Save password"
        onSubmit={async () => {
          if (form.password.length < 6) throw new Error("Password must be at least 6 characters.");
          await Axios.patch(api(`/api/member-logins/${member._id}`), { password: form.password });
          done("Password updated");
        }}
      >
        <PasswordField value={form.password} onChange={set("password")} label="New password" />
      </FormDialog>

      <ConfirmDialog
        open={confirm}
        title="Remove login?"
        message={`${member.firstName} will no longer be able to sign in to the member app. Their membership is not affected.`}
        confirmLabel="Remove"
        onConfirm={async () => {
          await Axios.delete(api(`/api/member-logins/${member._id}`));
          enqueueSnackbar("Login removed", { variant: "success" });
          reload();
        }}
        onClose={() => setConfirm(false)}
      />
    </Card>
  );
}

MemberLoginCard.propTypes = { member: PropTypes.object.isRequired };
