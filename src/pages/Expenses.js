import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Box, Button, Container, Grid, InputAdornment, MenuItem, Stack, TextField, Typography } from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import FormDialog from "../components/FormDialog";
import RowMenu from "../components/RowMenu";
import Iconify from "../components/Iconify";
import DateRangeBar from "../components/DateRangeBar";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import useApiData from "../hooks/useApiData";
import { api, can, currency } from "../utils/api";
import exportCsv from "../utils/exportCsv";
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  expenseCategoryLabel,
  fDay,
  fMoney,
  isoDay,
  methodLabel,
  rangePreset,
} from "../sections/memberships/membershipUtils";

const EMPTY = () => ({ date: new Date(), category: "rent", amount: "", description: "", vendor: "", method: "cash", reference: "" });

function ExpenseDialog({ open, expense, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    if (open) setForm(expense ? { ...EMPTY(), ...expense, date: new Date(expense.date), amount: String(expense.amount) } : EMPTY());
  }, [open, expense]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const handleSubmit = async () => {
    if (!(Number(form.amount) > 0)) throw new Error("Enter the amount spent.");
    if (!form.date || Number.isNaN(new Date(form.date).getTime())) throw new Error("Enter a valid date.");
    const body = {
      date: form.date,
      category: form.category,
      amount: Number(form.amount),
      description: form.description.trim(),
      vendor: form.vendor.trim(),
      method: form.method,
      reference: form.reference.trim(),
    };
    if (expense) await Axios.patch(api(`/api/expenses/${expense._id}`), body);
    else await Axios.post(api("/api/expenses"), body);
    onSaved(expense ? "Expense updated" : "Expense recorded");
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={expense ? "Edit expense" : "New expense"}
      submitLabel={expense ? "Save changes" : "Record expense"}
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12} sm={6}>
          <TextField select label="Category" value={form.category} onChange={set("category")} fullWidth>
            {EXPENSE_CATEGORIES.map((c) => (
              <MenuItem key={c.value} value={c.value}>
                {c.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            label="Amount"
            type="number"
            value={form.amount}
            onChange={set("amount")}
            required
            fullWidth
            InputProps={{ inputProps: { min: 0, step: "0.01" }, endAdornment: <InputAdornment position="end">{currency()}</InputAdornment> }}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <DatePicker
            label="Date"
            value={form.date}
            onChange={(date) => setForm({ ...form, date })}
            renderInput={(params) => <TextField {...params} fullWidth required />}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField select label="Paid by" value={form.method} onChange={set("method")} fullWidth>
            {PAYMENT_METHODS.map((m) => (
              <MenuItem key={m.value} value={m.value}>
                {m.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Vendor / paid to" value={form.vendor} onChange={set("vendor")} fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Bill / reference no." value={form.reference} onChange={set("reference")} fullWidth />
        </Grid>
        <Grid item xs={12}>
          <TextField label="Description" value={form.description} onChange={set("description")} fullWidth multiline />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

ExpenseDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  expense: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};

export default function Expenses() {
  const { enqueueSnackbar } = useSnackbar();
  const manage = can("expenses.manage");
  const [range, setRange] = useState(() => {
    const [from, to] = rangePreset("month");
    return { from, to, preset: "month" };
  });
  const { data: expenses, loading, error, reload } = useApiData(`/api/expenses?from=${isoDay(range.from)}&to=${isoDay(range.to)}`);
  const [dialog, setDialog] = useState({ open: false, expense: null });
  const [confirm, setConfirm] = useState(null);

  const stats = useMemo(() => {
    const total = expenses.reduce((s, e) => s + e.amount, 0);
    const byCat = {};
    expenses.forEach((e) => {
      byCat[e.category] = (byCat[e.category] || 0) + e.amount;
    });
    const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    return { total, count: expenses.length, top };
  }, [expenses]);

  const columns = [
    { id: "date", label: "Date", sortValue: (e) => new Date(e.date).getTime(), render: (e) => <Box sx={{ whiteSpace: "nowrap" }}>{fDay(e.date)}</Box> },
    {
      id: "category",
      label: "Category",
      sortValue: (e) => expenseCategoryLabel(e.category),
      render: (e) => (
        <Box>
          <Typography variant="subtitle2">{expenseCategoryLabel(e.category)}</Typography>
          {e.description && (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {e.description}
            </Typography>
          )}
        </Box>
      ),
    },
    { id: "vendor", label: "Paid to", render: (e) => e.vendor || "—" },
    { id: "method", label: "Method", render: (e) => methodLabel(e.method) },
    { id: "reference", label: "Reference", render: (e) => e.reference || "—" },
    { id: "amount", label: "Amount", align: "right", render: (e) => fMoney(e.amount) },
  ];

  const newButton = manage ? (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setDialog({ open: true, expense: null })}>
      New expense
    </Button>
  ) : null;

  const download = () =>
    exportCsv(`expenses-${isoDay(range.from)}-to-${isoDay(range.to)}`, [
      { label: "Date", value: (e) => isoDay(new Date(e.date)) },
      { label: "Category", value: (e) => expenseCategoryLabel(e.category) },
      { label: "Description", value: (e) => e.description },
      { label: "Paid to", value: (e) => e.vendor },
      { label: "Method", value: (e) => methodLabel(e.method) },
      { label: "Reference", value: (e) => e.reference },
      { label: `Amount (${currency()})`, value: (e) => e.amount },
    ], expenses);

  return (
    <Page title="Expenses | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Expenses"
          subtitle="Rent, bills, salaries, equipment, marketing and other spending"
          actions={
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" color="inherit" startIcon={<Iconify icon="eva:download-outline" />} onClick={download} disabled={!expenses.length}>
                Export CSV
              </Button>
              {newButton}
            </Stack>
          }
        />
        <Box sx={{ mb: 3 }}>
          <DateRangeBar value={range} onChange={setRange} />
        </Box>
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <Grid container spacing={3} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={4}>
            <StatCard loading={loading} color="error" icon="eva:trending-down-fill" label="Total spent" value={fMoney(stats.total)} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <StatCard loading={loading} color="info" icon="eva:file-text-fill" label="Expenses recorded" value={stats.count} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <StatCard
              loading={loading}
              color="warning"
              icon="eva:pie-chart-fill"
              label="Biggest category"
              value={stats.top ? expenseCategoryLabel(stats.top[0]) : "—"}
              caption={stats.top ? fMoney(stats.top[1]) : undefined}
            />
          </Grid>
        </Grid>
        <EntityTable
          columns={columns}
          rows={expenses}
          loading={loading}
          defaultOrderBy="date"
          defaultOrder="desc"
          searchPlaceholder="Search expenses..."
          searchText={(e) => `${expenseCategoryLabel(e.category)} ${e.description || ""} ${e.vendor || ""} ${e.reference || ""}`}
          renderActions={
            manage
              ? (e) => (
                  <RowMenu
                    actions={[
                      { label: "Edit", icon: "eva:edit-fill", onClick: () => setDialog({ open: true, expense: e }) },
                      { label: "Delete", icon: "eva:trash-2-outline", color: "error", onClick: () => setConfirm(e) },
                    ]}
                  />
                )
              : undefined
          }
          emptyState={<EmptyState icon="eva:shopping-cart-outline" title="No expenses in this period" action={newButton} />}
        />
      </Container>
      <ExpenseDialog
        open={dialog.open}
        expense={dialog.expense}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message) => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant: "success" });
          reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete expense?"
        message={confirm && `Delete the ${expenseCategoryLabel(confirm.category)} expense of ${fMoney(confirm.amount)} from ${fDay(confirm.date)}?`}
        onConfirm={async () => {
          await Axios.delete(api(`/api/expenses/${confirm._id}`));
          enqueueSnackbar("Expense deleted", { variant: "success" });
          reload();
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
