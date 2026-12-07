import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { merge } from "lodash";
import ReactApexChart from "react-apexcharts";
import { useSnackbar } from "notistack";
import {
  Box,
  Button,
  Card,
  CardHeader,
  Grid,
  IconButton,
  InputAdornment,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import EmptyState from "../../components/EmptyState";
import Iconify from "../../components/Iconify";
import { BaseOptionChart } from "../../components/charts";
import { api, can, errorMessage } from "../../utils/api";
import { fDay } from "../memberships/membershipUtils";

const FIELDS = [
  { id: "weight", label: "Weight", unit: "kg" },
  { id: "height", label: "Height", unit: "cm" },
  { id: "bodyFat", label: "Body fat", unit: "%" },
  { id: "chest", label: "Chest", unit: "cm" },
  { id: "waist", label: "Waist", unit: "cm" },
  { id: "hips", label: "Hips", unit: "cm" },
  { id: "arms", label: "Arms", unit: "cm" },
  { id: "thighs", label: "Thighs", unit: "cm" },
];

const bmi = (weight, height) => (weight && height ? Math.round((weight / (height / 100) ** 2) * 10) / 10 : null);

function MeasurementDialog({ open, onClose, onSaved, memberId, lastHeight }) {
  const [form, setForm] = useState({});

  useEffect(() => {
    if (open) setForm({ date: new Date(), height: lastHeight ? String(lastHeight) : "", notes: "" });
  }, [open, lastHeight]);

  const handleSubmit = async () => {
    const body = { date: form.date, notes: (form.notes || "").trim() };
    FIELDS.forEach((f) => {
      if (form[f.id] !== undefined && form[f.id] !== "") {
        const n = Number(form[f.id]);
        if (!(n > 0)) throw new Error(`${f.label} must be a positive number.`);
        body[f.id] = n;
      }
    });
    if (!FIELDS.some((f) => body[f.id] !== undefined)) throw new Error("Enter at least one measurement.");
    const { data } = await Axios.post(api(`/api/members/${memberId}/measurements`), body);
    onSaved(data);
  };

  return (
    <FormDialog open={open} onClose={onClose} onSubmit={handleSubmit} title="Record measurements" submitLabel="Save">
      <Grid container spacing={2}>
        <Grid item xs={12} sm={6}>
          <DatePicker
            label="Date"
            value={form.date || null}
            disableFuture
            onChange={(value) => setForm({ ...form, date: value })}
            renderInput={(params) => <TextField {...params} fullWidth />}
          />
        </Grid>
        <Grid item xs={12} sm={6} />
        {FIELDS.map((f) => (
          <Grid item xs={6} sm={3} key={f.id}>
            <TextField
              label={f.label}
              type="number"
              value={form[f.id] ?? ""}
              onChange={(e) => setForm({ ...form, [f.id]: e.target.value })}
              fullWidth
              InputProps={{
                inputProps: { min: 0, step: "0.1" },
                endAdornment: <InputAdornment position="end">{f.unit}</InputAdornment>,
              }}
            />
          </Grid>
        ))}
        <Grid item xs={12}>
          <TextField label="Notes" value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} fullWidth />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

MeasurementDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  memberId: PropTypes.string.isRequired,
  lastHeight: PropTypes.number,
};

export default function MeasurementsPanel({ memberId, measurements, onChange }) {
  const { enqueueSnackbar } = useSnackbar();
  const [open, setOpen] = useState(false);
  const rows = [...(measurements || [])].sort((a, b) => new Date(b.date) - new Date(a.date));
  const lastHeight = rows.find((r) => r.height)?.height;
  const weights = [...rows].reverse().filter((r) => r.weight);
  const first = weights[0];
  const latest = weights[weights.length - 1];

  const remove = async (id) => {
    try {
      const { data } = await Axios.delete(api(`/api/members/${memberId}/measurements/${id}`));
      onChange(data);
      enqueueSnackbar("Measurement deleted", { variant: "success" });
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const editable = can("members.edit");
  const addButton = editable && (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setOpen(true)}>
      Record measurements
    </Button>
  );

  const chartOptions = merge(BaseOptionChart(), {
    xaxis: { type: "datetime" },
    yaxis: { labels: { formatter: (v) => `${Math.round(v * 10) / 10} kg` } },
    tooltip: { x: { format: "dd MMM yyyy" } },
    markers: { size: 4 },
    stroke: { width: 3 },
    legend: { show: false },
  });

  return (
    <>
      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon="mdi:human"
            title="No measurements yet"
            description="Track weight, body fat and body measurements to follow progress."
            action={addButton}
          />
        </Card>
      ) : (
        <Grid container spacing={3}>
          <Grid item xs={12} md={weights.length > 1 ? 5 : 12}>
            <Card sx={{ p: 3, height: "100%" }}>
              <Typography variant="subtitle1" sx={{ mb: 2 }}>
                Progress
              </Typography>
              <Grid container spacing={2}>
                <Grid item xs={6}>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Current weight
                  </Typography>
                  <Typography variant="h5">{latest ? `${latest.weight} kg` : "—"}</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Change since first entry
                  </Typography>
                  <Typography variant="h5">
                    {first && latest && first !== latest
                      ? `${latest.weight - first.weight > 0 ? "+" : ""}${Math.round((latest.weight - first.weight) * 10) / 10} kg`
                      : "—"}
                  </Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    BMI
                  </Typography>
                  <Typography variant="h5">{bmi(latest?.weight, lastHeight) ?? "—"}</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Body fat
                  </Typography>
                  <Typography variant="h5">{rows.find((r) => r.bodyFat)?.bodyFat ? `${rows.find((r) => r.bodyFat).bodyFat} %` : "—"}</Typography>
                </Grid>
              </Grid>
              <Box sx={{ mt: 3 }}>{addButton}</Box>
            </Card>
          </Grid>
          {weights.length > 1 && (
            <Grid item xs={12} md={7}>
              <Card>
                <CardHeader title="Weight" />
                <Box sx={{ px: 2, pb: 1 }} dir="ltr">
                  <ReactApexChart
                    type="line"
                    height={240}
                    options={chartOptions}
                    series={[{ name: "Weight", data: weights.map((w) => [new Date(w.date).getTime(), w.weight]) }]}
                  />
                </Box>
              </Card>
            </Grid>
          )}
          <Grid item xs={12}>
            <Card>
              <TableContainer>
                <Table size="small" sx={{ minWidth: 720 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Date</TableCell>
                      {FIELDS.map((f) => (
                        <TableCell key={f.id} align="right">
                          {f.label} ({f.unit})
                        </TableCell>
                      ))}
                      <TableCell>Notes</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r._id} hover>
                        <TableCell sx={{ whiteSpace: "nowrap" }}>{fDay(r.date)}</TableCell>
                        {FIELDS.map((f) => (
                          <TableCell key={f.id} align="right">
                            {r[f.id] ?? "—"}
                          </TableCell>
                        ))}
                        <TableCell>{r.notes}</TableCell>
                        <TableCell align="right">
                          {editable && (
                            <Tooltip title="Delete">
                              <IconButton size="small" onClick={() => remove(r._id)} aria-label="Delete measurement">
                                <Iconify icon="eva:trash-2-outline" />
                              </IconButton>
                            </Tooltip>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Card>
          </Grid>
        </Grid>
      )}
      <MeasurementDialog
        open={open}
        memberId={memberId}
        lastHeight={lastHeight}
        onClose={() => setOpen(false)}
        onSaved={(data) => {
          setOpen(false);
          onChange(data);
          enqueueSnackbar("Measurements saved", { variant: "success" });
        }}
      />
    </>
  );
}

MeasurementsPanel.propTypes = {
  memberId: PropTypes.string.isRequired,
  measurements: PropTypes.array,
  onChange: PropTypes.func.isRequired,
};
