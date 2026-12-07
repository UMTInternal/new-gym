import PropTypes from "prop-types";
import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { format } from "date-fns";
import { Alert, Box, Button, Card, CardHeader, Divider, Grid, IconButton, MenuItem, Skeleton, Stack, Table, TableBody, TableCell, TableRow, TextField, Typography } from "@mui/material";
import FormDialog from "../../components/FormDialog";
import ConfirmDialog from "../../components/ConfirmDialog";
import Label from "../../components/Label";
import Iconify from "../../components/Iconify";
import useApiData from "../../hooks/useApiData";
import { api, errorMessage, fullName } from "../../utils/api";
import { fMoney } from "../memberships/membershipUtils";
import { ADJUSTMENT_KINDS } from "./trainerUtils";

const METHODS = [
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "other", label: "Other" },
];

function AdjustmentDialog({ open, trainer, month, onClose, onSaved }) {
  const [form, setForm] = useState({ kind: "incentive", amount: "", note: "" });
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value });
  const submit = async () => {
    if (!(Number(form.amount) > 0)) throw new Error("Enter an amount.");
    await Axios.post(api(`/api/payroll/${trainer._id}/adjustments`), { month, ...form, amount: Number(form.amount) });
    setForm({ kind: "incentive", amount: "", note: "" });
    onSaved("Added to the payslip");
  };
  return (
    <FormDialog open={open} onClose={onClose} onSubmit={submit} title="Add to the payslip" subtitle={`${fullName(trainer)} · ${month}`} submitLabel="Add">
      <Grid container spacing={2.5}>
        <Grid item xs={12} sm={6}>
          <TextField select label="Kind" value={form.kind} onChange={set("kind")} fullWidth>
            {ADJUSTMENT_KINDS.map((k) => (
              <MenuItem key={k.value} value={k.value}>
                {k.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Amount" type="number" value={form.amount} onChange={set("amount")} fullWidth required inputProps={{ min: 0, step: "0.01" }} />
        </Grid>
        <Grid item xs={12}>
          <TextField label="Note" value={form.note} onChange={set("note")} fullWidth placeholder="e.g. Most client referrals this month" />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

AdjustmentDialog.propTypes = { open: PropTypes.bool, trainer: PropTypes.object, month: PropTypes.string, onClose: PropTypes.func, onSaved: PropTypes.func };

function PayDialog({ open, trainer, month, net, onClose, onSaved }) {
  const [form, setForm] = useState({ method: "bank_transfer", date: format(new Date(), "yyyy-MM-dd"), note: "" });
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value });
  const submit = async () => {
    await Axios.post(api(`/api/payroll/${trainer._id}/pay`), { month, ...form });
    onSaved(`Paid ${fMoney(net)} to ${fullName(trainer)}`);
  };
  return (
    <FormDialog open={open} onClose={onClose} onSubmit={submit} title={`Pay ${fMoney(net)}`} subtitle={`${fullName(trainer)} · salary for ${month}`} submitLabel="Record payment">
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <Alert severity="info">The payslip is frozen and the payment is recorded as a salary expense.</Alert>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField select label="Paid by" value={form.method} onChange={set("method")} fullWidth>
            {METHODS.map((m) => (
              <MenuItem key={m.value} value={m.value}>
                {m.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Paid on" type="date" value={form.date} onChange={set("date")} fullWidth InputLabelProps={{ shrink: true }} />
        </Grid>
        <Grid item xs={12}>
          <TextField label="Note / reference" value={form.note} onChange={set("note")} fullWidth />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

PayDialog.propTypes = { open: PropTypes.bool, trainer: PropTypes.object, month: PropTypes.string, net: PropTypes.number, onClose: PropTypes.func, onSaved: PropTypes.func };

// One trainer's pay for a month: how each amount was worked out, extras, and paying it
export default function Payslip({ trainer, month, onChanged }) {
  const { enqueueSnackbar } = useSnackbar();
  const { data, loading, error, reload } = useApiData(`/api/payroll/${trainer._id}?month=${month}`, null);
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState(false);
  const [undo, setUndo] = useState(false);
  const changed = (message) => {
    if (message) enqueueSnackbar(message, { variant: "success" });
    reload();
    if (onChanged) onChanged();
  };
  const removeAdjustment = async (id) => {
    try {
      await Axios.delete(api(`/api/payroll/adjustments/${id}`));
      changed("Removed from the payslip");
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  if (error) return <Alert severity="error">{error}</Alert>;
  if (loading || !data) return <Skeleton variant="rectangular" height={260} sx={{ borderRadius: 2 }} />;
  const paid = data.paid;
  const a = data.activity;

  return (
    <Card>
      <CardHeader
        title={`Payslip · ${format(new Date(`${month}-01T12:00:00`), "MMMM yyyy")}`}
        subheader={paid ? `Paid ${format(new Date(paid.paidAt), "d MMM yyyy")} by ${String(paid.method || "").replace("_", " ")}` : "Not paid yet: worked out from this month's records"}
        action={paid ? <Label color="success">Paid</Label> : <Label color="warning">Due</Label>}
      />
      <Box sx={{ px: 3, pt: 1 }}>
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          This month: {a.present} days present{a.halfDays ? `, ${a.halfDays} half days` : ""}
          {a.absent ? `, ${a.absent} absent` : ""} · {a.hours} h on the sheet · {a.sessions} PT sessions · {a.classes} classes · {fMoney(a.ptSales)} collected on their packages
        </Typography>
      </Box>
      <Box sx={{ p: 2 }}>
        <Table size="small">
          <TableBody>
            {data.lines.map((l) => (
              <TableRow key={l.key}>
                <TableCell>
                  <Typography variant="subtitle2">{l.label}</Typography>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    {l.detail}
                  </Typography>
                </TableCell>
                <TableCell align="right" sx={{ color: l.amount < 0 ? "error.main" : "text.primary", whiteSpace: "nowrap" }}>
                  {l.amount < 0 ? `− ${fMoney(-l.amount)}` : fMoney(l.amount)}
                </TableCell>
                <TableCell padding="checkbox">
                  {!paid && l.adjustment && (
                    <IconButton size="small" aria-label={`Remove ${l.label}`} onClick={() => removeAdjustment(l.adjustment)}>
                      <Iconify icon="eva:close-fill" width={18} height={18} />
                    </IconButton>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!data.lines.length && (
              <TableRow>
                <TableCell colSpan={3} sx={{ color: "text.secondary" }}>
                  Nothing earned this month. Set the pay on the trainer&apos;s profile.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <Divider sx={{ my: 1.5 }} />
        <Stack direction="row" justifyContent="space-between" sx={{ px: 2 }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Earnings {fMoney(data.earnings)} · Deductions {fMoney(data.deductions)}
          </Typography>
          <Typography variant="h5">{fMoney(data.net)}</Typography>
        </Stack>
        <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mt: 2 }}>
          {!paid && (
            <>
              <Button color="inherit" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setAdding(true)}>
                Incentive / deduction
              </Button>
              <Button variant="contained" disabled={data.net <= 0} startIcon={<Iconify icon="eva:checkmark-circle-2-fill" />} onClick={() => setPaying(true)}>
                Pay {fMoney(data.net)}
              </Button>
            </>
          )}
          {paid && (
            <Button color="error" onClick={() => setUndo(true)}>
              Undo payment
            </Button>
          )}
        </Stack>
      </Box>
      <AdjustmentDialog
        open={adding}
        trainer={trainer}
        month={month}
        onClose={() => setAdding(false)}
        onSaved={(m) => {
          setAdding(false);
          changed(m);
        }}
      />
      <PayDialog
        open={paying}
        trainer={trainer}
        month={month}
        net={data.net}
        onClose={() => setPaying(false)}
        onSaved={(m) => {
          setPaying(false);
          changed(m);
        }}
      />
      <ConfirmDialog
        open={undo}
        title="Undo this payment?"
        message="The payslip opens again and its salary expense is removed. Only for a payment recorded by mistake."
        confirmLabel="Undo payment"
        onConfirm={async () => {
          await Axios.delete(api(`/api/payroll/${trainer._id}/pay?month=${month}`));
          changed("Payment undone");
        }}
        onClose={() => setUndo(false)}
      />
    </Card>
  );
}

Payslip.propTypes = { trainer: PropTypes.object.isRequired, month: PropTypes.string.isRequired, onChanged: PropTypes.func };
