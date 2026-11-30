import { useMemo, useState } from "react";
import { useSnackbar } from "notistack";
import { Alert, Box, Button, Container, Grid, Stack, Typography } from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import PaymentDialog from "../sections/payments/PaymentDialog";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import useApiData from "../hooks/useApiData";
import { fullName } from "../utils/api";
import { fDate } from "../utils/formatTime";
import { fNumber } from "../utils/formatNumber";

const expiryOf = (p) => {
  const d = new Date(p.date);
  d.setMonth(d.getMonth() + (p.months || 0));
  return d;
};

export default function Payments() {
  const { enqueueSnackbar } = useSnackbar();
  const { data: payments, loading, error, reload } = useApiData("/api/payment");
  const { data: members } = useApiData("/api/members");
  const { data: sports } = useApiData("/api/sportTypes");
  const [open, setOpen] = useState(false);

  const totals = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
      month: payments.filter((p) => new Date(p.date) >= monthStart).reduce((s, p) => s + (p.amount || 0), 0),
      credit: payments.reduce((s, p) => s + (p.credit || 0), 0),
      active: payments.filter((p) => expiryOf(p) > now).length,
    };
  }, [payments]);

  const columns = [
    {
      id: "member",
      label: "Member",
      sortValue: (p) => fullName(p.member),
      render: (p) => (
        <Typography variant="subtitle2" noWrap>
          {p.member ? fullName(p.member) : "Deleted member"}
        </Typography>
      ),
    },
    { id: "sport", label: "Sport", sortValue: (p) => p.sportType?.name, render: (p) => p.sportType?.name || "—" },
    {
      id: "amount",
      label: "Paid",
      align: "right",
      render: (p) => `${fNumber(p.amount || 0)} DHS`,
    },
    {
      id: "credit",
      label: "Owed",
      align: "right",
      render: (p) =>
        p.credit > 0 ? <Label color="warning">{fNumber(p.credit)} DHS</Label> : <Label color="success">Paid</Label>,
    },
    {
      id: "date",
      label: "Period",
      sortValue: (p) => new Date(p.date).getTime(),
      render: (p) => (
        <Box sx={{ whiteSpace: "nowrap" }}>
          {fDate(p.date)} – {fDate(expiryOf(p))}
          <Typography variant="caption" display="block" sx={{ color: "text.secondary" }}>
            {p.months} {p.months === 1 ? "month" : "months"}
          </Typography>
        </Box>
      ),
    },
    {
      id: "status",
      label: "Status",
      sortValue: (p) => expiryOf(p).getTime(),
      render: (p) =>
        expiryOf(p) > new Date() ? <Label color="success">Active</Label> : <Label color="error">Expired</Label>,
    },
  ];

  const newButton = (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setOpen(true)}>
      New payment
    </Button>
  );

  return (
    <Page title="Payments | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader title="Payments" subtitle="Membership payments and outstanding credit" actions={newButton} />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <Grid container spacing={3} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={4}>
            <StatCard loading={loading} color="success" icon="eva:trending-up-fill" label="Collected this month" value={`${fNumber(totals.month)} DHS`} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <StatCard
              loading={loading}
              color="warning"
              icon="eva:alert-triangle-fill"
              label="Outstanding credit"
              value={`${fNumber(totals.credit)} DHS`}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <StatCard loading={loading} color="info" icon="eva:checkmark-circle-2-fill" label="Active memberships" value={totals.active} />
          </Grid>
        </Grid>
        <EntityTable
          columns={columns}
          rows={payments}
          loading={loading}
          defaultOrderBy="date"
          defaultOrder="desc"
          searchPlaceholder="Search by member or sport..."
          searchText={(p) => `${fullName(p.member)} ${p.sportType?.name || ""}`}
          emptyState={
            <EmptyState
              icon="eva:credit-card-outline"
              title="No payments yet"
              description="Record a payment when a member subscribes or renews."
              action={
                <Stack direction="row" spacing={1} justifyContent="center">
                  {newButton}
                </Stack>
              }
            />
          }
        />
      </Container>

      <PaymentDialog
        open={open}
        members={members}
        sports={sports}
        onClose={() => setOpen(false)}
        onSaved={(message) => {
          setOpen(false);
          enqueueSnackbar(message, { variant: "success" });
          reload();
        }}
      />
    </Page>
  );
}
