import { useMemo, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Box, Button, Card, Checkbox, Container, Grid, MenuItem, Stack, Tab, Tabs, TextField, Typography } from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import RowMenu from "../components/RowMenu";
import PaymentDialog from "../sections/payments/PaymentDialog";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import useApiData from "../hooks/useApiData";
import { api, can, currency, errorMessage, fullName, openPdf } from "../utils/api";
import exportCsv from "../utils/exportCsv";
import { fDate } from "../utils/formatTime";
import { fNumber } from "../utils/formatNumber";
import { PAYMENT_GATEWAYS, PAYMENT_METHODS, fDay, fMoney, gatewayLabel, isoDay, methodLabel } from "../sections/memberships/membershipUtils";

// Membership payments take their period from the membership; legacy ones last `months` from the date
const periodOf = (p) => {
  if (p.subscription) return { start: new Date(p.subscription.startDate), end: new Date(p.subscription.endDate) };
  if (p.storeSale) return { start: new Date(p.date), end: new Date(p.date) };
  const end = new Date(p.date);
  end.setMonth(end.getMonth() + (p.months || 0));
  return { start: new Date(p.date), end };
};
const expiryOf = (p) => periodOf(p).end;
const isRefund = (p) => p.type === "refund" || p.amount < 0;
const isRunning = (p) => {
  if (isRefund(p) || p.storeSale) return false;
  if (p.subscription && ["cancelled", "changed"].includes(p.subscription.status)) return false;
  return expiryOf(p) > new Date();
};

export default function Payments() {
  const { enqueueSnackbar } = useSnackbar();
  const canReconcile = can("payments.reconcile");
  const [tab, setTab] = useState("all");
  const { data: payments, loading, error, reload } = useApiData("/api/payment");
  const { data: members } = useApiData("/api/members");
  const { data: sports } = useApiData("/api/sportTypes");
  const [open, setOpen] = useState(false);

  // Reconciliation filters & selection
  const [recFilter, setRecFilter] = useState({ method: "", gateway: "", status: "false" });
  const [selectedIds, setSelectedIds] = useState([]);
  const recParams = new URLSearchParams();
  if (recFilter.method) recParams.set("method", recFilter.method);
  if (recFilter.gateway) recParams.set("gateway", recFilter.gateway);
  if (recFilter.status) recParams.set("reconciled", recFilter.status);
  const { data: recData, loading: recLoading, reload: reloadRec } = useApiData(
    canReconcile ? `/api/payment/reconciliation?${recParams.toString()}` : null,
    null
  );

  const totals = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
      month: payments.filter((p) => new Date(p.date) >= monthStart).reduce((s, p) => s + (p.amount || 0), 0),
      credit: payments.reduce((s, p) => s + (p.credit || 0), 0),
      // one per membership (a membership can have several payments)
      active: new Set(payments.filter(isRunning).map((p) => (p.subscription ? p.subscription._id : p._id))).size,
    };
  }, [payments]);

  const toggleReconcile = async (p, reconciled) => {
    try {
      await Axios.patch(api(`/api/payment/${p._id}/reconcile`), { reconciled });
      enqueueSnackbar(reconciled ? "Payment reconciled" : "Marked unreconciled", { variant: "success" });
      reload();
      reloadRec();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const bulkReconcile = async () => {
    if (!selectedIds.length) return;
    try {
      await Axios.post(api("/api/payment/reconcile-bulk"), { ids: selectedIds, reconciled: true });
      enqueueSnackbar(`${selectedIds.length} payment(s) reconciled`, { variant: "success" });
      setSelectedIds([]);
      reload();
      reloadRec();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const columns = [
    {
      id: "member",
      label: "Member / Customer",
      sortValue: (p) => fullName(p.member),
      render: (p) => {
        const label = p.storeSale ? "Store customer" : "Deleted member";
        return (
          <Typography variant="subtitle2" noWrap>
            {p.member ? fullName(p.member) : label}
          </Typography>
        );
      },
    },
    {
      id: "sport",
      label: "For",
      sortValue: (p) => p.subscription?.planSnapshot?.name || p.plan?.name || p.sportType?.name || p.storeSale?.receiptNo,
      render: (p) => (
        <Box>
          {p.subscription?.planSnapshot?.name || p.plan?.name || p.sportType?.name || (p.storeSale ? `Store ${p.storeSale.receiptNo}` : "—")}
          <Typography variant="caption" display="block" sx={{ color: "text.secondary" }}>
            {[p.subscription || p.plan ? p.sportType?.name : null, methodLabel(p.method), p.gateway && p.gateway !== "manual" ? gatewayLabel(p.gateway) : null]
              .filter(Boolean)
              .join(" · ")}
          </Typography>
        </Box>
      ),
    },
    {
      id: "receipt",
      label: "Receipt",
      sortValue: (p) => p.receiptNo || "",
      render: (p) => (
        <Box sx={{ whiteSpace: "nowrap" }}>
          {p.receiptNo || "—"}
          {p.referenceId && (
            <Typography variant="caption" display="block" sx={{ color: "text.secondary" }}>
              Ref: {p.referenceId}
            </Typography>
          )}
        </Box>
      ),
    },
    {
      id: "amount",
      label: "Amount",
      align: "right",
      sortValue: (p) => p.amount,
      render: (p) => (
        <Box sx={{ whiteSpace: "nowrap", color: isRefund(p) ? "error.main" : undefined }}>
          {fNumber(p.amount || 0)} {currency()}
        </Box>
      ),
    },
    {
      id: "credit",
      label: "Owed",
      align: "right",
      render: (p) => {
        if (isRefund(p) || p.storeSale) return "—";
        return p.credit > 0 ? <Label color="warning">{fNumber(p.credit)} {currency()}</Label> : <Label color="success">Paid</Label>;
      },
    },
    {
      id: "date",
      label: "Period",
      sortValue: (p) => new Date(p.date).getTime(),
      render: (p) => (
        <Box sx={{ whiteSpace: "nowrap" }}>
          {p.storeSale ? fDate(p.date) : `${fDate(periodOf(p).start)} – ${fDate(expiryOf(p))}`}
          <Typography variant="caption" display="block" sx={{ color: "text.secondary" }}>
            {p.subscription || p.storeSale ? `paid ${fDate(p.date)}` : `${p.months} ${p.months === 1 ? "month" : "months"}`}
          </Typography>
        </Box>
      ),
    },
    {
      id: "status",
      label: "Status",
      sortValue: (p) => expiryOf(p).getTime(),
      render: (p) => {
        if (isRefund(p)) return <Label color="error">Refund</Label>;
        if (p.storeSale) return <Label color="info">Store sale</Label>;
        if (p.subscription?.status === "cancelled") return <Label>Cancelled</Label>;
        if (p.subscription?.status === "changed") return <Label>Replaced</Label>;
        return isRunning(p) ? <Label color="success">Active</Label> : <Label color="error">Expired</Label>;
      },
    },
  ];

  const newButton = can("payments.record") && (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setOpen(true)}>
      New payment
    </Button>
  );

  const openReceipt = async (p) => {
    try {
      if (p.storeSale) await openPdf(`/api/inventory/sales/${p.storeSale._id}/pdf`);
      else await openPdf(`/api/billing/receipts/${p._id}/pdf`);
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not open the receipt"), { variant: "error" });
    }
  };

  const download = () =>
    exportCsv(
      `payments-${isoDay(new Date())}`,
      [
        { label: "Date", value: (p) => isoDay(new Date(p.date)) },
        { label: "Receipt", value: (p) => p.receiptNo },
        { label: "Type", value: (p) => (isRefund(p) ? "Refund" : "Payment") },
        { label: "Member", value: (p) => fullName(p.member) },
        { label: "Member ID", value: (p) => p.member?.memberCode },
        { label: "For", value: (p) => p.subscription?.planSnapshot?.name || p.plan?.name || p.sportType?.name || p.storeSale?.receiptNo },
        { label: "Method", value: (p) => methodLabel(p.method) },
        { label: "Gateway", value: (p) => gatewayLabel(p.gateway) },
        { label: "Reference", value: (p) => p.referenceId || "" },
        { label: "Reconciled", value: (p) => (p.reconciled ? "Yes" : "No") },
        { label: `Amount (${currency()})`, value: (p) => p.amount },
        { label: `Owed after (${currency()})`, value: (p) => p.credit || 0 },
        { label: "Note", value: (p) => p.note },
      ],
      payments
    );

  const recRows = recData?.rows || [];
  const recSummary = recData?.summary || {};

  return (
    <Page title="Payments | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Payments"
          subtitle="All payments, gateway entries, outstanding credit and bank/gateway reconciliation"
          actions={
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" color="inherit" startIcon={<Iconify icon="eva:download-outline" />} onClick={download} disabled={!payments.length}>
                Export CSV
              </Button>
              {newButton}
            </Stack>
          }
        />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <Grid container spacing={3} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={4}>
            <StatCard loading={loading} color="success" icon="eva:trending-up-fill" label="Collected this month" value={`${fNumber(totals.month)} ${currency()}`} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <StatCard
              loading={loading}
              color="warning"
              icon="eva:alert-triangle-fill"
              label="Outstanding credit"
              value={`${fNumber(totals.credit)} ${currency()}`}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <StatCard loading={loading} color="info" icon="eva:checkmark-circle-2-fill" label="Active memberships" value={totals.active} />
          </Grid>
        </Grid>

        {canReconcile && (
          <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 3 }}>
            <Tab value="all" label="All payments" />
            <Tab value="reconciliation" label={`Payment reconciliation (${recSummary.unreconciledCount ?? 0} pending)`} />
          </Tabs>
        )}

        {tab === "all" && (
          <EntityTable
            columns={columns}
            rows={payments}
            loading={loading}
            defaultOrderBy="date"
            defaultOrder="desc"
            searchPlaceholder="Search by member, receipt, UTR or sport..."
            searchText={(p) =>
              `${fullName(p.member)} ${p.member?.memberCode || ""} ${p.sportType?.name || ""} ${p.plan?.name || ""} ${p.receiptNo || ""} ${p.referenceId || ""}`
            }
            renderActions={(p) => (
              <RowMenu
                actions={[
                  { label: isRefund(p) ? "Credit note (PDF)" : "Receipt (PDF)", icon: "eva:file-text-outline", onClick: () => openReceipt(p) },
                  ...(canReconcile
                    ? [
                        {
                          label: p.reconciled ? "Mark unreconciled" : "Mark reconciled",
                          icon: "eva:checkmark-circle-2-outline",
                          onClick: () => toggleReconcile(p, !p.reconciled),
                        },
                      ]
                    : []),
                ]}
              />
            )}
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
        )}

        {tab === "reconciliation" && canReconcile && (
          <Stack spacing={2.5}>
            <Card sx={{ p: 2 }}>
              <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems={{ md: "center" }}>
                <TextField select size="small" label="Method" value={recFilter.method} onChange={(e) => setRecFilter({ ...recFilter, method: e.target.value })} sx={{ minWidth: 150 }}>
                  <MenuItem value="">All methods</MenuItem>
                  {PAYMENT_METHODS.map((m) => (
                    <MenuItem key={m.value} value={m.value}>
                      {m.label}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField select size="small" label="Gateway" value={recFilter.gateway} onChange={(e) => setRecFilter({ ...recFilter, gateway: e.target.value })} sx={{ minWidth: 160 }}>
                  <MenuItem value="">All gateways</MenuItem>
                  {PAYMENT_GATEWAYS.map((g) => (
                    <MenuItem key={g.value} value={g.value}>
                      {g.label}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField select size="small" label="Status" value={recFilter.status} onChange={(e) => setRecFilter({ ...recFilter, status: e.target.value })} sx={{ minWidth: 170 }}>
                  <MenuItem value="">All</MenuItem>
                  <MenuItem value="false">Unreconciled</MenuItem>
                  <MenuItem value="true">Reconciled</MenuItem>
                </TextField>
                <Box sx={{ flexGrow: 1 }} />
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  Pending: <b>{fMoney(recSummary.unreconciledTotal || 0)}</b> · Reconciled: <b>{fMoney(recSummary.reconciledTotal || 0)}</b>
                </Typography>
                {selectedIds.length > 0 && (
                  <Button variant="contained" size="small" onClick={bulkReconcile}>
                    Reconcile selected ({selectedIds.length})
                  </Button>
                )}
              </Stack>
            </Card>

            <EntityTable
              columns={[
                {
                  id: "select",
                  label: "",
                  sortable: false,
                  render: (p) => (
                    <Checkbox
                      size="small"
                      checked={selectedIds.includes(p._id)}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? [...selectedIds, p._id] : selectedIds.filter((id) => id !== p._id))
                      }
                    />
                  ),
                },
                { id: "date", label: "Date", render: (p) => fDay(p.date) },
                { id: "receiptNo", label: "Receipt", render: (p) => p.receiptNo || "—" },
                { id: "member", label: "Member", render: (p) => (p.member ? fullName(p.member) : "Store / Other") },
                { id: "method", label: "Method / Gateway", render: (p) => `${methodLabel(p.method)} · ${gatewayLabel(p.gateway)}` },
                { id: "referenceId", label: "Ref / UTR", render: (p) => p.referenceId || "—" },
                { id: "amount", label: "Amount", align: "right", render: (p) => <b>{fMoney(p.amount)}</b> },
                {
                  id: "reconciled",
                  label: "Status",
                  render: (p) => (p.reconciled ? <Label color="success">Reconciled</Label> : <Label color="warning">Pending</Label>),
                },
              ]}
              rows={recRows}
              loading={recLoading}
              searchPlaceholder="Search receipt, member or UTR ref..."
              searchText={(p) => `${p.receiptNo || ""} ${p.referenceId || ""} ${fullName(p.member)}`}
              renderActions={(p) => (
                <Button size="small" variant="outlined" color={p.reconciled ? "inherit" : "success"} onClick={() => toggleReconcile(p, !p.reconciled)}>
                  {p.reconciled ? "Undo" : "Reconcile"}
                </Button>
              )}
              emptyState={<EmptyState icon="eva:checkmark-circle-2-outline" title="No matching payments" compact />}
            />
          </Stack>
        )}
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
          reloadRec();
        }}
      />
    </Page>
  );
}
