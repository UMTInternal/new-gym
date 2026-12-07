import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  Checkbox,
  Container,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  Tab,
  Tabs,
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
import { api, can, getStoredUser, initials } from "../utils/api";

const roleOf = (user) => (user.roles || [])[0] || null;
const roleText = (role) => role?.label || role?.name || "No role";
const TOP_ROLES = ["super_admin", "admin"];

// Only the roles the current user may give (never above their own permissions, never "member")
function RoleSelect({ roles, value, onChange, ...props }) {
  const options = roles.filter((r) => r.assignable);
  return (
    <TextField
      select
      label="Role"
      value={options.some((r) => r.name === value) ? value : ""}
      onChange={onChange}
      fullWidth
      helperText={options.find((r) => r.name === value)?.description}
      {...props}
    >
      {options.map((r) => (
        <MenuItem key={r._id} value={r.name}>
          {roleText(r)}
        </MenuItem>
      ))}
    </TextField>
  );
}

RoleSelect.propTypes = { roles: PropTypes.array.isRequired, value: PropTypes.string, onChange: PropTypes.func.isRequired };

const defaultRole = (roles) => {
  const options = roles.filter((r) => r.assignable);
  return (options.find((r) => r.name === "moderator") || options[options.length - 1])?.name || "";
};

function StaffDialog({ open, roles, onClose, onSaved }) {
  const [form, setForm] = useState({ username: "", email: "", password: "", role: "" });
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (open) setForm({ username: "", email: "", password: "", role: defaultRole(roles) });
  }, [open, roles]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const handleSubmit = async () => {
    if (form.username.trim().length < 3) throw new Error("Username must be at least 3 characters.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) throw new Error("Please enter a valid email address.");
    if (form.password.length < 6) throw new Error("Password must be at least 6 characters.");
    if (!form.role) throw new Error("Choose a role.");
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
      subtitle="Give a team member access: manager, receptionist, sales, trainer, nutritionist or accountant. What they can do depends on their role. Members get their login from their profile page."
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
          <RoleSelect roles={roles} value={form.role} onChange={set("role")} />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

StaffDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  roles: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};

function ChangeRoleDialog({ user, roles, onClose, onSaved }) {
  const [role, setRole] = useState("");
  useEffect(() => {
    if (user) setRole(roleOf(user)?.name || "");
  }, [user]);
  return (
    <FormDialog
      open={Boolean(user)}
      onClose={onClose}
      title="Change role"
      subtitle={user?.username}
      submitLabel="Save role"
      onSubmit={async () => {
        if (!role) throw new Error("Choose a role.");
        await Axios.patch(api(`/api/users/${user._id}`), { role });
        onSaved(`${user.username} is now ${roleText(roles.find((r) => r.name === role))}`);
      }}
    >
      <RoleSelect roles={roles} value={role} onChange={(e) => setRole(e.target.value)} autoFocus />
    </FormDialog>
  );
}

ChangeRoleDialog.propTypes = { user: PropTypes.object, roles: PropTypes.array.isRequired, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };

function RoleDialog({ open, role, permissions, onClose, onSaved }) {
  const [label, setLabel] = useState("");
  const [selected, setSelected] = useState([]);
  // built-in roles with fixed permissions, and roles with more permissions than the current user
  const locked = Boolean(role && (role.fixed || !role.editable));

  useEffect(() => {
    if (!open) return;
    setLabel(role ? roleText(role) : "");
    setSelected(role ? role.permissions : ["dashboard.view", "members.view"]);
  }, [open, role]);

  const groups = useMemo(() => {
    const out = [];
    permissions.forEach((p) => {
      let g = out.find((x) => x.name === p.group);
      if (!g) {
        g = { name: p.group, items: [] };
        out.push(g);
      }
      g.items.push(p);
    });
    return out;
  }, [permissions]);

  const toggle = (key) => setSelected(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);

  let subtitle = "Tick what people with this role are allowed to do. You can give only permissions you have yourself.";
  if (role?.fixed) subtitle = `${role.description} Its permissions are fixed.`;
  else if (locked) subtitle = "You can only change roles that have no more permissions than you.";

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      title={role ? `Role: ${roleText(role)}` : "New role"}
      subtitle={subtitle}
      submitLabel={role ? "Save role" : "Create role"}
      onSubmit={async () => {
        if (locked) return onClose();
        if (!label.trim()) throw new Error("Give the role a name.");
        if (role) await Axios.patch(api(`/api/roles/${role._id}`), { label: label.trim(), permissions: selected });
        else await Axios.post(api("/api/roles"), { label: label.trim(), permissions: selected });
        return onSaved(role ? "Role updated" : "Role created");
      }}
    >
      <Stack spacing={2}>
        <TextField label="Role name" value={label} onChange={(e) => setLabel(e.target.value)} disabled={locked} required fullWidth />
        {groups.map((g) => (
          <Box key={g.name}>
            <Typography variant="overline" sx={{ color: "text.secondary" }}>
              {g.name}
            </Typography>
            <Grid container>
              {g.items.map((p) => (
                <Grid item xs={12} sm={6} key={p.key}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={selected.includes(p.key)}
                        onChange={() => toggle(p.key)}
                        disabled={locked || !can(p.key)}
                      />
                    }
                    label={<Typography variant="body2">{p.label}</Typography>}
                  />
                </Grid>
              ))}
            </Grid>
          </Box>
        ))}
      </Stack>
    </FormDialog>
  );
}

RoleDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  role: PropTypes.object,
  permissions: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};

// "4 of 23 permissions: see the dashboard; ..." (fixed roles: what they always get)
function permissionSummary(role, permissions) {
  if (role.portal) return "No staff permissions. Members get their login from their profile page.";
  if (role.fixed) return "Every permission, always.";
  const names = permissions
    .filter((p) => role.permissions.includes(p.key))
    .slice(0, 4)
    .map((p) => p.label.toLowerCase())
    .join("; ");
  return `${role.permissions.length} of ${permissions.length} permissions: ${names}${role.permissions.length > 4 ? "…" : ""}`;
}

function RolesPanel({ roles, permissions, reload }) {
  const { enqueueSnackbar } = useSnackbar();
  const [dialog, setDialog] = useState({ open: false, role: null });
  const [confirm, setConfirm] = useState(null);

  return (
    <>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          Each staff account has one role. Permissions are checked by the server, not just hidden in the menu.
        </Typography>
        <Button variant="outlined" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setDialog({ open: true, role: null })}>
          New role
        </Button>
      </Stack>
      <Grid container spacing={3}>
        {roles.map((r) => (
          <Grid item xs={12} sm={6} md={4} key={r._id}>
            <Card sx={{ p: 2.5, height: "100%", display: "flex", flexDirection: "column" }}>
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                <Box>
                  <Typography variant="subtitle1">{roleText(r)}</Typography>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    {r.users} {r.users === 1 ? "account" : "accounts"}
                  </Typography>
                </Box>
                {r.system ? <Label>Built-in</Label> : <Label color="info">Custom</Label>}
              </Stack>
              <Divider sx={{ my: 1.5 }} />
              {r.description && (
                <Typography variant="body2" sx={{ mb: 1 }}>
                  {r.description}
                </Typography>
              )}
              <Typography variant="body2" sx={{ color: "text.secondary", flexGrow: 1 }}>
                {permissionSummary(r, permissions)}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                <Button size="small" onClick={() => setDialog({ open: true, role: r })}>
                  {r.editable ? "Edit permissions" : "View"}
                </Button>
                {!r.system && r.editable && (
                  <Button size="small" color="error" onClick={() => setConfirm(r)}>
                    Delete
                  </Button>
                )}
              </Stack>
            </Card>
          </Grid>
        ))}
      </Grid>
      <RoleDialog
        open={dialog.open}
        role={dialog.role}
        permissions={permissions}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message) => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant: "success" });
          reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete role?"
        message={confirm && `Delete the ${roleText(confirm)} role?`}
        onConfirm={async () => {
          await Axios.delete(api(`/api/roles/${confirm._id}`));
          enqueueSnackbar("Role deleted", { variant: "success" });
          reload();
        }}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}

RolesPanel.propTypes = { roles: PropTypes.array.isRequired, permissions: PropTypes.array.isRequired, reload: PropTypes.func.isRequired };

export default function Staff() {
  const { enqueueSnackbar } = useSnackbar();
  const [tab, setTab] = useState("accounts");
  const { data: users, loading, error, reload } = useApiData("/api/users");
  const { data: roles, reload: reloadRoles } = useApiData("/api/roles");
  const { data: permissions } = useApiData("/api/permissions");
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const me = getStoredUser();

  const refresh = () => {
    reload();
    reloadRoles();
  };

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
      sortValue: (u) => roleText(roleOf(u)),
      render: (u) => <Label color={TOP_ROLES.includes(roleOf(u)?.name) ? "info" : "default"}>{roleText(roleOf(u))}</Label>,
    },
  ];

  const newButton = (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setOpen(true)}>
      New account
    </Button>
  );

  return (
    <Page title="Staff & roles | Pocket Gym">
      <Container maxWidth="lg">
        <PageHeader title="Staff & roles" subtitle="Who can sign in, and what each role is allowed to do" actions={tab === "accounts" ? newButton : null} />
        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 3 }}>
          <Tab value="accounts" label="Accounts" />
          <Tab value="roles" label="Roles & permissions" />
        </Tabs>
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        {tab === "accounts" ? (
          <EntityTable
            columns={columns}
            rows={users}
            loading={loading}
            minWidth={480}
            defaultOrderBy="username"
            searchPlaceholder="Search by username or email..."
            searchText={(u) => `${u.username} ${u.email} ${roleText(roleOf(u))}`}
            renderActions={(u) =>
              // no menu on your own account, or on accounts with more permissions than you
              u._id === me?.id || !u.manageable ? null : (
                <RowMenu
                  actions={[
                    { label: "Change role", icon: "eva:shield-outline", onClick: () => setChanging(u) },
                    { label: "Delete", icon: "eva:trash-2-outline", color: "error", onClick: () => setConfirm(u) },
                  ]}
                />
              )
            }
            emptyState={<EmptyState icon="eva:person-add-outline" title="No staff accounts" action={newButton} />}
          />
        ) : (
          <RolesPanel roles={roles} permissions={permissions} reload={refresh} />
        )}
      </Container>

      <StaffDialog
        open={open}
        roles={roles}
        onClose={() => setOpen(false)}
        onSaved={(message) => {
          setOpen(false);
          enqueueSnackbar(message, { variant: "success" });
          refresh();
        }}
      />
      <ChangeRoleDialog
        user={changing}
        roles={roles}
        onClose={() => setChanging(null)}
        onSaved={(message) => {
          setChanging(null);
          enqueueSnackbar(message, { variant: "success" });
          refresh();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete account?"
        message={confirm && `${confirm.username} will no longer be able to sign in.`}
        onConfirm={async () => {
          await Axios.delete(api(`/api/users/${confirm._id}`));
          enqueueSnackbar("Account deleted", { variant: "success" });
          refresh();
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
