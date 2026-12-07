import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { FormControlLabel, Grid, InputAdornment, Switch, TextField } from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import { api } from "../../utils/api";

const EMPTY = {
  name: "",
  contactPerson: "",
  phone: "",
  email: "",
  address: "",
  taxNumber: "",
  discountPercent: "",
  contractStart: null,
  contractEnd: null,
  notes: "",
  isActive: true,
};

export default function CorporateDialog({ open, corporate, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  useEffect(() => {
    if (!open) return;
    setForm(
      corporate
        ? {
            ...EMPTY,
            ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, corporate[k] ?? EMPTY[k]])),
            discountPercent: corporate.discountPercent ? String(corporate.discountPercent) : "",
            contractStart: corporate.contractStart ? new Date(corporate.contractStart) : null,
            contractEnd: corporate.contractEnd ? new Date(corporate.contractEnd) : null,
          }
        : EMPTY
    );
  }, [open, corporate]);
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const submit = async () => {
    if (!form.name.trim()) throw new Error("Enter the company's name.");
    const discount = Number(form.discountPercent) || 0;
    if (discount < 0 || discount > 100) throw new Error("The discount must be between 0 and 100%.");
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) throw new Error("Please enter a valid email address.");
    const body = {
      ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v])),
      discountPercent: discount,
    };
    const { data } = corporate ? await Axios.patch(api(`/api/corporates/${corporate._id}`), body) : await Axios.post(api("/api/corporates"), body);
    onSaved(corporate ? "Company updated" : `${data.name} added`);
  };

  return (
    <FormDialog open={open} onClose={onClose} onSubmit={submit} title={corporate ? "Edit company" : "New corporate account"} submitLabel={corporate ? "Save changes" : "Add company"} maxWidth="sm">
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <TextField label="Company name" value={form.name} onChange={set("name")} required fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Contact person" value={form.contactPerson} onChange={set("contactPerson")} fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Phone" value={form.phone} onChange={set("phone")} fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Email" type="email" value={form.email} onChange={set("email")} fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Tax number" value={form.taxNumber} onChange={set("taxNumber")} fullWidth placeholder="e.g. GSTIN" />
        </Grid>
        <Grid item xs={12}>
          <TextField label="Address" value={form.address} onChange={set("address")} fullWidth />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            label="Employee discount"
            type="number"
            value={form.discountPercent}
            onChange={set("discountPercent")}
            fullWidth
            InputProps={{ inputProps: { min: 0, max: 100 }, endAdornment: <InputAdornment position="end">%</InputAdornment> }}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <DatePicker label="Contract from" value={form.contractStart} onChange={(v) => setForm({ ...form, contractStart: v })} renderInput={(params) => <TextField {...params} fullWidth />} />
        </Grid>
        <Grid item xs={12} sm={4}>
          <DatePicker label="Contract until" value={form.contractEnd} onChange={(v) => setForm({ ...form, contractEnd: v })} renderInput={(params) => <TextField {...params} fullWidth />} />
        </Grid>
        <Grid item xs={12}>
          <TextField label="Notes" value={form.notes} onChange={set("notes")} fullWidth multiline minRows={2} />
        </Grid>
        <Grid item xs={12}>
          <FormControlLabel control={<Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />} label="Active account" />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

CorporateDialog.propTypes = { open: PropTypes.bool.isRequired, corporate: PropTypes.object, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };
