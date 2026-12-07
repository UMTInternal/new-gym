import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Box,
  Button,
  Checkbox,
  Container,
  FormControlLabel,
  Grid,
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
import FormDialog from "../components/FormDialog";
import ConfirmDialog from "../components/ConfirmDialog";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import { fDay, fMoney } from "../sections/memberships/membershipUtils";
import { api, can, errorMessage } from "../utils/api";

const EMPTY_BRANCH = {
  name: "",
  code: "",
  address: "",
  phone: "",
  email: "",
  taxNumber: "",
  allowCrossBranchMembers: true,
  isHeadquarters: false,
  isActive: true,
};

export default function Branches() {
  const { enqueueSnackbar } = useSnackbar();
  const canManage = can("branches.manage");
  const [tab, setTab] = useState("overview");
  const [overview, setOverview] = useState(null);
  const [branches, setBranches] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [branchOpen, setBranchOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_BRANCH);

  const [transferOpen, setTransferOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({ member: "", toBranch: "", reason: "", keepAccessToOldBranch: true });

  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, brRes] = await Promise.all([
        Axios.get(api("/api/branches/overview")),
        Axios.get(api("/api/branches")),
      ]);
      setOverview(ovRes.data || null);
      setBranches(brRes.data || []);
      Axios.get(api("/api/members"))
        .then((r) => setMembers(r.data || []))
        .catch(() => {});
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not load branches"), { variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [enqueueSnackbar]);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_BRANCH);
    setBranchOpen(true);
  };

  const openEdit = (b) => {
    setEditing(b);
    setForm({
      name: b.name || "",
      code: b.code || "",
      address: b.address || "",
      phone: b.phone || "",
      email: b.email || "",
      taxNumber: b.taxNumber || "",
      allowCrossBranchMembers: b.allowCrossBranchMembers !== false,
      isHeadquarters: Boolean(b.isHeadquarters),
      isActive: b.isActive !== false,
    });
    setBranchOpen(true);
  };

  const saveBranch = async () => {
    if (editing) await Axios.patch(api(`/api/branches/${editing._id}`), form);
    else await Axios.post(api("/api/branches"), form);
    setBranchOpen(false);
    enqueueSnackbar(editing ? "Branch updated" : "Branch created", { variant: "success" });
    load();
  };

  const submitTransfer = async () => {
    await Axios.post(api("/api/branches/transfer"), transferForm);
    setTransferOpen(false);
    enqueueSnackbar("Member transferred to target branch", { variant: "success" });
    load();
  };

  return (
    <Page title="Multi-Branch | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Multi-Branch Management"
          subtitle="Centralized owner overview, branch performance comparison, operating hours and inter-branch transfers"
          actions={
            canManage && (
              <Stack direction="row" spacing={1}>
                <Button variant="outlined" startIcon={<Iconify icon="eva:swap-fill" />} onClick={() => setTransferOpen(true)}>
                  Transfer member
                </Button>
                <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={openAdd}>
                  Add branch
                </Button>
              </Stack>
            )
          }
        />

        {overview?.totals && (
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Active branches" value={overview.totals.activeBranches} icon="eva:home-fill" color="primary" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Consolidated revenue (MTD)" value={fMoney(overview.totals.revenueMonth)} icon="eva:trending-up-fill" color="success" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Consolidated net profit" value={fMoney(overview.totals.netMonth)} icon="eva:pie-chart-2-fill" color="info" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Total active members" value={overview.totals.totalMembers} icon="eva:people-fill" color="warning" />
            </Grid>
          </Grid>
        )}

        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab value="overview" label="Consolidated Performance" />
          <Tab value="branches" label="Branches & Rules" />
          <Tab value="transfers" label="Transfer History" />
        </Tabs>

        {tab === "overview" && (
          <EntityTable
            columns={[
              {
                id: "name",
                label: "Branch",
                render: (r) => (
                  <Box>
                    <Typography variant="subtitle2">
                      {r.name} {r.code ? `(${r.code})` : ""}
                    </Typography>
                    {r.isHeadquarters && <Label color="primary">HQ</Label>}
                  </Box>
                ),
              },
              { id: "members", label: "Members" },
              { id: "activeSubscriptions", label: "Active Plans" },
              { id: "checkInsToday", label: "Check-ins Today" },
              { id: "revenueMonth", label: "Revenue (MTD)", render: (r) => fMoney(r.revenueMonth) },
              { id: "expensesMonth", label: "Expenses (MTD)", render: (r) => fMoney(r.expensesMonth) },
              { id: "netMonth", label: "Net", render: (r) => fMoney(r.netMonth) },
            ]}
            rows={overview?.branches || []}
            loading={loading}
            searchText={(r) => `${r.name} ${r.code || ""}`}
          />
        )}

        {tab === "branches" && (
          <EntityTable
            columns={[
              {
                id: "name",
                label: "Branch",
                render: (r) => (
                  <Box>
                    <Typography variant="subtitle2">
                      {r.name} {r.code ? `(${r.code})` : ""}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {r.address || "No address"}
                    </Typography>
                  </Box>
                ),
              },
              { id: "phone", label: "Contact", render: (r) => r.phone || r.email || "—" },
              {
                id: "allowCrossBranchMembers",
                label: "Cross-Branch Roaming",
                render: (r) => <Label color={r.allowCrossBranchMembers ? "success" : "default"}>{r.allowCrossBranchMembers ? "Allowed" : "Restricted"}</Label>,
              },
              { id: "isActive", label: "Status", render: (r) => <Label color={r.isActive ? "success" : "error"}>{r.isActive ? "Active" : "Inactive"}</Label> },
            ]}
            rows={branches}
            loading={loading}
            searchText={(r) => `${r.name} ${r.code || ""} ${r.address || ""}`}
            renderActions={
              canManage
                ? (r) => (
                    <Stack direction="row" spacing={1} justifyContent="flex-end">
                      <Button size="small" onClick={() => openEdit(r)}>
                        Edit
                      </Button>
                      <Button size="small" color="error" onClick={() => setDeleting(r)}>
                        Delete
                      </Button>
                    </Stack>
                  )
                : undefined
            }
          />
        )}

        {tab === "transfers" && (
          <EntityTable
            columns={[
              { id: "date", label: "Date", render: (r) => fDay(r.date) },
              { id: "member", label: "Member", render: (r) => (r.member ? `${r.member.firstName} ${r.member.lastName}` : "Member") },
              { id: "fromBranch", label: "From", render: (r) => r.fromBranch?.name || "Unassigned" },
              { id: "toBranch", label: "To", render: (r) => r.toBranch?.name || "Branch" },
              { id: "reason", label: "Reason" },
              { id: "byName", label: "Transferred By" },
            ]}
            rows={overview?.transfers || []}
            loading={loading}
            searchText={(r) => `${r.member?.firstName || ""} ${r.toBranch?.name || ""} ${r.reason || ""}`}
          />
        )}

        <FormDialog open={branchOpen} onClose={() => setBranchOpen(false)} title={editing ? "Edit Branch" : "Create Branch"} onSubmit={saveBranch}>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField fullWidth label="Branch Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              <TextField fullWidth label="Code (e.g. BR-BLR)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </Stack>
            <TextField label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField fullWidth label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <TextField fullWidth label="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Stack>
            <TextField label="Branch GST / Tax Number" value={form.taxNumber} onChange={(e) => setForm({ ...form, taxNumber: e.target.value })} />
            <Stack direction="row" spacing={2}>
              <FormControlLabel
                control={<Checkbox checked={form.allowCrossBranchMembers} onChange={(e) => setForm({ ...form, allowCrossBranchMembers: e.target.checked })} />}
                label="Allow cross-branch visits"
              />
              <FormControlLabel
                control={<Checkbox checked={form.isHeadquarters} onChange={(e) => setForm({ ...form, isHeadquarters: e.target.checked })} />}
                label="Headquarters"
              />
              <FormControlLabel
                control={<Checkbox checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />}
                label="Active"
              />
            </Stack>
          </Stack>
        </FormDialog>

        <FormDialog open={transferOpen} onClose={() => setTransferOpen(false)} title="Transfer Member Across Branches" onSubmit={submitTransfer} submitLabel="Transfer">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField select label="Member" value={transferForm.member} onChange={(e) => setTransferForm({ ...transferForm, member: e.target.value })} required>
              {members.map((m) => (
                <MenuItem key={m._id} value={m._id}>
                  {m.firstName} {m.lastName} ({m.memberCode})
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Destination Branch" value={transferForm.toBranch} onChange={(e) => setTransferForm({ ...transferForm, toBranch: e.target.value })} required>
              {branches.map((b) => (
                <MenuItem key={b._id} value={b._id}>
                  {b.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Reason" value={transferForm.reason} onChange={(e) => setTransferForm({ ...transferForm, reason: e.target.value })} />
            <FormControlLabel
              control={
                <Checkbox
                  checked={transferForm.keepAccessToOldBranch}
                  onChange={(e) => setTransferForm({ ...transferForm, keepAccessToOldBranch: e.target.checked })}
                />
              }
              label="Retain multi-branch access to previous home branch"
            />
          </Stack>
        </FormDialog>

        <ConfirmDialog
          open={Boolean(deleting)}
          onClose={() => setDeleting(null)}
          title="Delete Branch"
          message={`Delete branch "${deleting?.name}"?`}
          onConfirm={async () => {
            await Axios.delete(api(`/api/branches/${deleting._id}`));
            setDeleting(null);
            enqueueSnackbar("Branch deleted", { variant: "success" });
            load();
          }}
        />
      </Container>
    </Page>
  );
}
