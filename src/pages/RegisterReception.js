import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Container,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import FormDialog from "../components/FormDialog";
import RowMenu from "../components/RowMenu";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import useApiData from "../hooks/useApiData";
import { api, getStoredUser, initials } from "../utils/api";

const roleOf = (user) => (user.roles || []).map((r) => r.name);

function StaffDialog({ open, onClose, onSaved }) {
  const [form, setForm] = useState({ username: "", email: "", password: "", role: "moderator" });
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (open) setForm({ username: "", email: "", password: "", role: "moderator" });
  }, [open]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const handleSubmit = async () => {
    if (form.username.trim().length < 3) throw new Error("Username must be at least 3 characters.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) throw new Error("Please enter a valid email address.");
    if (form.password.length < 6) throw new Error("Password must be at least 6 characters.");
    await Axios.post(api("/api/auth/signup"), {
      username: form.username.trim(),
      email: form.email.trim(),
      password: form.password,
      roles: [form.role],
    });
    onSaved(`Account created for ${form.username.trim()}`);
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title="New staff account"
      subtitle="Give a receptionist or another administrator access to Pocket Gym."
      submitLabel="Create account"
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12} sm={6}>
          <TextField label="Username" value={form.username} onChange={set("username")} required fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Email" type="email" value={form.email} onChange={set("email")} required fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            label="Temporary password"
            type={show ? "text" : "password"}
            value={form.password}
            onChange={set("password")}
            required
            fullWidth
            autoComplete="new-password"
            helperText="At least 6 characters. They can change it in Settings."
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
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField select label="Role" value={form.role} onChange={set("role")} fullWidth>
            <MenuItem value="moderator">Receptionist</MenuItem>
            <MenuItem value="admin">Administrator</MenuItem>
          </TextField>
        </Grid>
      </Grid>
    </FormDialog>
  );
}

StaffDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};

export default function Staff() {
  const { enqueueSnackbar } = useSnackbar();
  const { data: users, loading, error, reload } = useApiData("/api/users");
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const me = getStoredUser();

  const columns = [
    {
      id: "username",
      label: "User",
      render: (u) => (
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Avatar sx={{ bgcolor: "primary.lighter", color: "primary.dark" }}>{initials(u.username)}</Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" noWrap>
              {u.username}
              {u._id === me?.id && (
                <Typography component="span" variant="caption" sx={{ color: "text.secondary" }}>
                  &nbsp;(you)
                </Typography>
              )}
            </Typography>
            <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
              {u.email}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    {
      id: "role",
      label: "Role",
      sortValue: (u) => roleOf(u).join(),
      render: (u) =>
        roleOf(u).includes("admin") ? <Label color="info">Administrator</Label> : <Label>Receptionist</Label>,
    },
  ];

  const newButton = (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setOpen(true)}>
      New account
    </Button>
  );

  return (
    <Page title="Staff accounts | Pocket Gym">
      <Container maxWidth="lg">
        <PageHeader title="Staff accounts" subtitle="People who can sign in to Pocket Gym" actions={newButton} />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <EntityTable
          columns={columns}
          rows={users}
          loading={loading}
          minWidth={480}
          defaultOrderBy="username"
          searchPlaceholder="Search by username or email..."
          searchText={(u) => `${u.username} ${u.email}`}
          renderActions={(u) =>
            u._id === me?.id ? null : (
              <RowMenu
                actions={[
                  {
                    label: "Delete",
                    icon: "eva:trash-2-outline",
                    color: "error",
                    onClick: () => setConfirm(u),
                  },
                ]}
              />
            )
          }
          emptyState={<EmptyState icon="eva:person-add-outline" title="No staff accounts" action={newButton} />}
        />
      </Container>

      <StaffDialog
        open={open}
        onClose={() => setOpen(false)}
        onSaved={(message) => {
          setOpen(false);
          enqueueSnackbar(message, { variant: "success" });
          reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete account?"
        message={confirm && `${confirm.username} will no longer be able to sign in.`}
        onConfirm={async () => {
          await Axios.delete(api(`/api/users/${confirm._id}`));
          enqueueSnackbar("Account deleted", { variant: "success" });
          reload();
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
