import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { Autocomplete, Grid, InputAdornment, MenuItem, TextField } from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import { api, fullName } from "../../utils/api";

const empty = () => ({ member: null, sportType: "", months: 1, amount: "", credit: "", date: new Date() });

export default function PaymentDialog({ open, onClose, onSaved, members, sports }) {
  const [form, setForm] = useState(empty);

  useEffect(() => {
    if (open) setForm(empty());
  }, [open]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const handleSubmit = async () => {
    if (!form.member) throw new Error("Choose the member who paid.");
    if (!form.sportType) throw new Error("Choose the sport this payment is for.");
    if (!(Number(form.amount) > 0)) throw new Error("Enter the amount paid.");
    if (Number(form.credit) < 0) throw new Error("Credit cannot be negative.");
    if (!form.date || Number.isNaN(new Date(form.date).getTime())) throw new Error("Enter a valid payment date.");

    await Axios.post(api("/api/payment"), {
      member: form.member._id,
      sportType: form.sportType,
      months: Number(form.months),
      amount: Number(form.amount),
      credit: Number(form.credit) || 0,
      date: form.date,
    });
    onSaved("Payment recorded");
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title="New payment"
      subtitle="Record a membership payment."
      submitLabel="Record payment"
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <Autocomplete
            options={members}
            value={form.member}
            onChange={(e, value) => setForm({ ...form, member: value })}
            getOptionLabel={(m) => `${fullName(m)}${m.cin ? ` (${m.cin})` : ""}`}
            isOptionEqualToValue={(a, b) => a._id === b._id}
            noOptionsText="No members found"
            renderInput={(params) => <TextField {...params} label="Member" required />}
          />
        </Grid>
        <Grid item xs={12} sm={8}>
          <TextField
            select
            label="Sport"
            value={form.sportType}
            onChange={set("sportType")}
            required
            fullWidth
            helperText={sports.length === 0 ? "Add a sport type first." : " "}
          >
            {sports.map((sport) => (
              <MenuItem key={sport._id} value={sport._id}>
                {sport.name}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField select label="Months" value={form.months} onChange={set("months")} fullWidth helperText=" ">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => (
              <MenuItem key={m} value={m}>
                {m} {m === 1 ? "month" : "months"}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            label="Amount paid"
            type="number"
            value={form.amount}
            onChange={set("amount")}
            required
            fullWidth
            InputProps={{
              inputProps: { min: 0 },
              endAdornment: <InputAdornment position="end">DHS</InputAdornment>,
            }}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            label="Still owed (credit)"
            type="number"
            value={form.credit}
            onChange={set("credit")}
            fullWidth
            helperText="Leave empty if fully paid"
            InputProps={{
              inputProps: { min: 0 },
              endAdornment: <InputAdornment position="end">DHS</InputAdornment>,
            }}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <DatePicker
            label="Payment date"
            value={form.date}
            onChange={(value) => setForm({ ...form, date: value })}
            renderInput={(params) => <TextField {...params} fullWidth required />}
          />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

PaymentDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  members: PropTypes.array,
  sports: PropTypes.array,
};

PaymentDialog.defaultProps = { members: [], sports: [] };
