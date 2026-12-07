import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Box, Button, Container, Typography } from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import RowMenu from "../components/RowMenu";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import PlanDialog from "../sections/plans/PlanDialog";
import useApiData from "../hooks/useApiData";
import { api, can, errorMessage } from "../utils/api";
import { categoryLabel, fDuration, fMoney } from "../sections/memberships/membershipUtils";

const UNIT_DAYS = { day: 1, week: 7, month: 30.44, year: 365.25 };

export default function Plans() {
  const { enqueueSnackbar } = useSnackbar();
  const admin = can("plans.manage");
  const { data: plans, loading, error, reload } = useApiData("/api/plans");
  const { data: sports } = useApiData("/api/sportTypes");
  const [dialog, setDialog] = useState({ open: false, plan: null });
  const [confirm, setConfirm] = useState(null);

  const toggleActive = async (plan) => {
    try {
      await Axios.patch(api(`/api/plans/${plan._id}`), { isActive: !plan.isActive });
      enqueueSnackbar(plan.isActive ? `${plan.name} is no longer on sale` : `${plan.name} is on sale again`, { variant: "success" });
      reload();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const deletePlan = async (plan) => {
    await Axios.delete(api(`/api/plans/${plan._id}`));
    enqueueSnackbar("Plan deleted", { variant: "success" });
    reload();
  };

  const columns = [
    {
      id: "name",
      label: "Plan",
      render: (p) => (
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" noWrap>
            {p.name}
          </Typography>
          <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
            {[
              categoryLabel(p.category),
              p.company,
              p.sportType?.name || "Whole gym",
              p.accessFrom && `${p.accessFrom}-${p.accessTo}`,
              p.accessDays?.length && p.accessDays.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(" "),
            ]
              .filter(Boolean)
              .join(" · ")}
          </Typography>
        </Box>
      ),
    },
    {
      id: "duration",
      label: "Length",
      sortValue: (p) => p.durationValue * (UNIT_DAYS[p.durationUnit] || 1),
      render: (p) => fDuration(p.durationValue, p.durationUnit),
    },
    { id: "price", label: "Price", align: "right", render: (p) => (p.price ? fMoney(p.price) : <Label color="info">Free</Label>) },
    {
      id: "maxMembers",
      label: "People",
      align: "center",
      render: (p) => p.maxMembers || 1,
    },
    {
      id: "maxFreezeDays",
      label: "Freeze",
      sortValue: (p) => (p.maxFreezeDays == null ? Infinity : p.maxFreezeDays),
      render: (p) => {
        if (p.maxFreezeDays == null) return "No limit";
        return p.maxFreezeDays === 0 ? "Not allowed" : `${p.maxFreezeDays} days`;
      },
    },
    {
      id: "sessions",
      label: "Sessions",
      align: "center",
      sortValue: (p) => (p.sessions == null ? Infinity : p.sessions),
      render: (p) => (p.sessions ? p.sessions : "—"),
    },
    {
      id: "grantsAccess",
      label: "Entry",
      sortValue: (p) => (p.grantsAccess === false ? 0 : 1),
      render: (p) => (p.grantsAccess === false ? <Label color="warning">Add-on</Label> : <Label color="success">Gym entry</Label>),
    },
    { id: "activeMemberships", label: "Active members", align: "right" },
    {
      id: "isActive",
      label: "Status",
      render: (p) => <Label color={p.isActive ? "success" : "default"}>{p.isActive ? "On sale" : "Retired"}</Label>,
    },
  ];

  const newButton = admin ? (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setDialog({ open: true, plan: null })}>
      New plan
    </Button>
  ) : null;

  return (
    <Page title="Membership plans | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Membership plans"
          subtitle="Daily to yearly and custom plans, training and class packs, add-ons, couple, family, student, corporate and trial plans"
          actions={newButton}
        />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        {!admin && (
          <Alert severity="info" sx={{ mb: 3 }}>
            Your role can view plans but not create or change them.
          </Alert>
        )}
        <EntityTable
          columns={columns}
          rows={plans}
          loading={loading}
          defaultOrderBy="price"
          searchPlaceholder="Search plans..."
          searchText={(p) => `${p.name} ${categoryLabel(p.category)} ${p.company || ""} ${p.sportType?.name || ""}`}
          renderActions={
            admin
              ? (p) => (
                  <RowMenu
                    actions={[
                      { label: "Edit", icon: "eva:edit-fill", onClick: () => setDialog({ open: true, plan: p }) },
                      {
                        label: p.isActive ? "Stop selling" : "Put back on sale",
                        icon: p.isActive ? "eva:eye-off-outline" : "eva:eye-outline",
                        onClick: () => toggleActive(p),
                      },
                      { label: "Delete", icon: "eva:trash-2-outline", color: "error", onClick: () => setConfirm(p) },
                    ]}
                  />
                )
              : undefined
          }
          emptyState={
            <EmptyState
              icon="eva:pricetags-outline"
              title="No plans yet"
              description="Create the plans you sell, e.g. Monthly, Quarterly, Yearly, a student rate or a free trial."
              action={newButton}
            />
          }
        />
      </Container>

      <PlanDialog
        open={dialog.open}
        plan={dialog.plan}
        sports={sports}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message) => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant: "success" });
          reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete plan?"
        message={
          confirm &&
          `Delete "${confirm.name}"? A plan that has been sold cannot be deleted; stop selling it instead.`
        }
        onConfirm={() => deletePlan(confirm)}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
