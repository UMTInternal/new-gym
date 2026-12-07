import { useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Alert,
  Card,
  CardContent,
  CardHeader,
  Container,
  FormControlLabel,
  Grid,
  InputAdornment,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { LoadingButton } from "@mui/lab";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import { api, errorMessage, setSettings } from "../utils/api";

const NUMBER_FIELDS = [
  "taxRate",
  "expiryWarningDays",
  "gracePeriodDays",
  "duesOverdueDays",
  "renewalWindowDays",
  "referralDiscountPercent",
  "referralRewardDays",
  "duplicateScanMinutes",
  "classBookingWindowDays",
  "classCancelHours",
  "classMaxActiveBookings",
  "classMaxDailyBookings",
  "classNoShowLimit",
  "classNoShowWindowDays",
];
const TEMPLATES = [
  { field: "renewalReminderTemplate", label: "Membership ending soon" },
  { field: "expiredReminderTemplate", label: "Membership ended" },
  { field: "paymentReminderTemplate", label: "Payment due" },
];

export default function GymSettings() {
  const { enqueueSnackbar } = useSnackbar();
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Axios.get(api("/api/settings"))
      // settings saved before a field existed come back without it: start from its default
      .then((res) =>
        setForm({
          duesOverdueDays: 30,
          renewalWindowDays: 90,
          referralDiscountPercent: 0,
          referralRewardDays: 0,
          phoneCountryCode: "",
          classRoomsText: (res.data.classRooms || ["Studio A", "Studio B", "Spin Room", "CrossFit Box", "Main Floor"]).join(", "),
          classBookingWindowDays: 14,
          classCancelHours: 4,
          classMaxActiveBookings: 6,
          classMaxDailyBookings: 2,
          classNoShowLimit: 3,
          classNoShowWindowDays: 30,
          ...res.data,
        })
      )
      .catch((err) => setError(errorMessage(err, "Could not load the settings")));
  }, []);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const toggle = (field) => (event) => setForm({ ...form, [field]: event.target.checked });

  const save = async (event) => {
    event.preventDefault();
    setError("");
    if (!form.gymName.trim()) return setError("Enter the gym's name.");
    if (!form.currency.trim()) return setError("Enter a currency.");
    const body = {
      ...form,
      classRooms: String(form.classRoomsText || "")
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean),
    };
    NUMBER_FIELDS.forEach((f) => {
      body[f] = Number(body[f]) || 0;
    });
    if (body.taxRate < 0 || body.taxRate > 100) return setError("The tax rate must be between 0 and 100%.");
    if (body.referralDiscountPercent < 0 || body.referralDiscountPercent > 100) return setError("The referral discount must be between 0 and 100%.");
    if (!/^\d{0,4}$/.test((body.phoneCountryCode || "").trim())) return setError("The country code is 1 to 4 digits, without +.");
    setSaving(true);
    try {
      const { data } = await Axios.patch(api("/api/settings"), body);
      setForm({ ...data, classRoomsText: (data.classRooms || []).join(", ") });
      setSettings(data);
      enqueueSnackbar("Settings saved", { variant: "success" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  const example = form && Number(form.taxRate) > 0 ? (() => {
    const r = Number(form.taxRate) / 100;
    const price = 1000;
    const tax = form.taxInclusive ? Math.round((price - price / (1 + r)) * 100) / 100 : Math.round(price * r * 100) / 100;
    const total = form.taxInclusive ? price : price + tax;
    return `A plan priced 1000 ${form.currency} is invoiced at ${total} ${form.currency}, including ${tax} ${form.currency} ${form.taxName || "tax"}.`;
  })() : null;

  return (
    <Page title="Gym settings | Pocket Gym">
      <Container maxWidth="md">
        <PageHeader title="Gym settings" subtitle="Business details, tax and billing, and membership rules" />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        {!form ? (
          <Skeleton variant="rectangular" height={480} sx={{ borderRadius: 2 }} />
        ) : (
          <form onSubmit={save}>
            <Stack spacing={3}>
              <Card>
                <CardHeader title="Business details" subheader="Printed at the top of invoices and receipts" />
                <CardContent>
                  <Grid container spacing={2.5}>
                    <Grid item xs={12} sm={8}>
                      <TextField label="Gym name" value={form.gymName} onChange={set("gymName")} required fullWidth />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField label="Currency" value={form.currency} onChange={set("currency")} required fullWidth helperText="e.g. INR, USD, AED" />
                    </Grid>
                    <Grid item xs={12}>
                      <TextField label="Address" value={form.address} onChange={set("address")} fullWidth />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField label="Phone" value={form.phone} onChange={set("phone")} fullWidth />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField label="Email" type="email" value={form.email} onChange={set("email")} fullWidth />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Country calling code"
                        value={form.phoneCountryCode || ""}
                        onChange={set("phoneCountryCode")}
                        fullWidth
                        placeholder="e.g. 91"
                        InputProps={{ startAdornment: <InputAdornment position="start">+</InputAdornment> }}
                        helperText="Added to local member numbers in WhatsApp reminder links"
                      />
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>

              <Card>
                <CardHeader title="Tax & invoices" subheader="Applied to memberships sold from now on" />
                <CardContent>
                  <Grid container spacing={2.5}>
                    <Grid item xs={12} sm={4}>
                      <TextField label="Tax name" value={form.taxName} onChange={set("taxName")} fullWidth helperText="e.g. GST, VAT" />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Tax rate"
                        type="number"
                        value={form.taxRate}
                        onChange={set("taxRate")}
                        fullWidth
                        InputProps={{ inputProps: { min: 0, max: 100, step: "0.01" }, endAdornment: <InputAdornment position="end">%</InputAdornment> }}
                        helperText="0 = no tax"
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField label="Tax registration no." value={form.taxNumber} onChange={set("taxNumber")} fullWidth helperText="e.g. GSTIN" />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <FormControlLabel control={<Switch checked={form.taxInclusive} onChange={toggle("taxInclusive")} />} label="Plan prices include tax" />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <FormControlLabel control={<Switch checked={form.splitTax} onChange={toggle("splitTax")} />} label="Show as CGST + SGST on invoices" />
                    </Grid>
                    {example && (
                      <Grid item xs={12}>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          {example}
                        </Typography>
                      </Grid>
                    )}
                    <Grid item xs={6} sm={3}>
                      <TextField label="Invoice prefix" value={form.invoicePrefix} onChange={set("invoicePrefix")} fullWidth />
                    </Grid>
                    <Grid item xs={6} sm={3}>
                      <TextField label="Receipt prefix" value={form.receiptPrefix} onChange={set("receiptPrefix")} fullWidth />
                    </Grid>
                    <Grid item xs={6} sm={3}>
                      <TextField label="Credit note prefix" value={form.creditNotePrefix} onChange={set("creditNotePrefix")} fullWidth />
                    </Grid>
                    <Grid item xs={6} sm={3}>
                      <TextField label="Store receipt prefix" value={form.storeReceiptPrefix || "STR-"} onChange={set("storeReceiptPrefix")} fullWidth />
                    </Grid>
                    <Grid item xs={12}>
                      <TextField label="Invoice footer" value={form.invoiceFooter} onChange={set("invoiceFooter")} fullWidth />
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>

              <Card>
                <CardHeader title="Membership & entry rules" />
                <CardContent>
                  <Grid container spacing={2.5}>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Expiry reminder"
                        type="number"
                        value={form.expiryWarningDays}
                        onChange={set("expiryWarningDays")}
                        fullWidth
                        InputProps={{ inputProps: { min: 0, max: 60 }, endAdornment: <InputAdornment position="end">days before</InputAdornment> }}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Grace period"
                        type="number"
                        value={form.gracePeriodDays}
                        onChange={set("gracePeriodDays")}
                        fullWidth
                        InputProps={{ inputProps: { min: 0, max: 60 }, endAdornment: <InputAdornment position="end">days after</InputAdornment> }}
                        helperText="Members can still check in this long after their membership ends"
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Renewal follow-up window"
                        type="number"
                        value={form.renewalWindowDays}
                        onChange={set("renewalWindowDays")}
                        fullWidth
                        InputProps={{ inputProps: { min: 1, max: 365 }, endAdornment: <InputAdornment position="end">days after</InputAdornment> }}
                        helperText="Ended memberships stay on the pending renewals list this long"
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Dues are overdue after"
                        type="number"
                        value={form.duesOverdueDays}
                        onChange={set("duesOverdueDays")}
                        fullWidth
                        InputProps={{ inputProps: { min: 1, max: 365 }, endAdornment: <InputAdornment position="end">days</InputAdornment> }}
                        helperText="Unpaid balances older than this are flagged as overdue"
                      />
                    </Grid>
                    <Grid item xs={12}>
                      <FormControlLabel
                        control={<Switch checked={form.blockWithoutMembership} onChange={toggle("blockWithoutMembership")} />}
                        label="Refuse check-in without a valid membership"
                      />
                      <Typography variant="caption" display="block" sx={{ color: "text.secondary", ml: 6 }}>
                        Staff allowed to override can still let a member in; every override is recorded.
                      </Typography>
                    </Grid>
                    <Grid item xs={12}>
                      <FormControlLabel
                        control={<Switch checked={Boolean(form.blockOverdueDues)} onChange={toggle("blockOverdueDues")} />}
                        label="Refuse check-in while dues are overdue"
                      />
                      <Typography variant="caption" display="block" sx={{ color: "text.secondary", ml: 6 }}>
                        Uses the &quot;Dues are overdue after&quot; days above. Plan entry hours are set on each plan.
                      </Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Double-scan window"
                        type="number"
                        value={form.duplicateScanMinutes ?? 2}
                        onChange={set("duplicateScanMinutes")}
                        fullWidth
                        InputProps={{ inputProps: { min: 0, max: 60 }, endAdornment: <InputAdornment position="end">minutes</InputAdornment> }}
                        helperText="A second scan this soon is ignored; later ones while inside raise a duplicate alert"
                      />
                    </Grid>
                    <Grid item xs={12}>
                      <FormControlLabel
                        control={<Switch checked={Boolean(form.selfCheckIn)} onChange={toggle("selfCheckIn")} />}
                        label="Members can check in from the member app"
                      />
                    </Grid>
                    {form.selfCheckIn && (
                      <Grid item xs={12} sm={6}>
                        <TextField
                          label="Desk check-in code"
                          value={form.selfCheckInCode || ""}
                          onChange={set("selfCheckInCode")}
                          fullWidth
                          inputProps={{ maxLength: 12 }}
                          helperText="Shown at the desk; members type it to check in (empty = no code). Change it to stop remote check-ins."
                        />
                      </Grid>
                    )}
                  </Grid>
                </CardContent>
              </Card>

              <Card>
                <CardHeader title="Group classes & slot booking" subheader="Rooms, booking limits, cancellation windows and no-show policies" />
                <CardContent>
                  <Grid container spacing={2.5}>
                    <Grid item xs={12}>
                      <TextField
                        label="Class rooms / studios (comma separated)"
                        value={form.classRoomsText || ""}
                        onChange={set("classRoomsText")}
                        fullWidth
                        helperText="Used when assigning rooms to Yoga, Zumba, CrossFit, Spinning and group classes"
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Booking window"
                        type="number"
                        value={form.classBookingWindowDays ?? 14}
                        onChange={set("classBookingWindowDays")}
                        fullWidth
                        InputProps={{ inputProps: { min: 1, max: 90 }, endAdornment: <InputAdornment position="end">days ahead</InputAdornment> }}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Cancellation window"
                        type="number"
                        value={form.classCancelHours ?? 4}
                        onChange={set("classCancelHours")}
                        fullWidth
                        InputProps={{ inputProps: { min: 0, max: 168 }, endAdornment: <InputAdornment position="end">hours before</InputAdornment> }}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Max active bookings"
                        type="number"
                        value={form.classMaxActiveBookings ?? 6}
                        onChange={set("classMaxActiveBookings")}
                        fullWidth
                        helperText="0 = unlimited"
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="Max bookings per day"
                        type="number"
                        value={form.classMaxDailyBookings ?? 2}
                        onChange={set("classMaxDailyBookings")}
                        fullWidth
                        helperText="0 = unlimited"
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="No-show limit"
                        type="number"
                        value={form.classNoShowLimit ?? 3}
                        onChange={set("classNoShowLimit")}
                        fullWidth
                        helperText="Pauses self-booking after this many no-shows (0 = off)"
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        label="No-show window"
                        type="number"
                        value={form.classNoShowWindowDays ?? 30}
                        onChange={set("classNoShowWindowDays")}
                        fullWidth
                        InputProps={{ inputProps: { min: 1, max: 365 }, endAdornment: <InputAdornment position="end">days</InputAdornment> }}
                      />
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>

              <Card>
                <CardHeader title="Referral offer" subheader="When a member brings in someone new (set Referred by on the new member)" />
                <CardContent>
                  <Grid container spacing={2.5}>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Discount for the new member"
                        type="number"
                        value={form.referralDiscountPercent}
                        onChange={set("referralDiscountPercent")}
                        fullWidth
                        InputProps={{ inputProps: { min: 0, max: 100 }, endAdornment: <InputAdornment position="end">% off</InputAdornment> }}
                        helperText="On their first membership. 0 = no discount"
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Reward for the referrer"
                        type="number"
                        value={form.referralRewardDays}
                        onChange={set("referralRewardDays")}
                        fullWidth
                        InputProps={{ inputProps: { min: 0, max: 365 }, endAdornment: <InputAdornment position="end">free days</InputAdornment> }}
                        helperText="Added to their running membership. 0 = no reward"
                      />
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>

              <Card>
                <CardHeader
                  title="Reminder messages"
                  subheader="Used on the Reminders page. Placeholders: {name} {plan} {date} {amount} {gym}. Leave empty for the standard message."
                />
                <CardContent>
                  <Stack spacing={2.5}>
                    {TEMPLATES.map((t) => (
                      <TextField key={t.field} label={t.label} value={form[t.field] || ""} onChange={set(t.field)} fullWidth multiline minRows={2} inputProps={{ maxLength: 600 }} />
                    ))}
                  </Stack>
                </CardContent>
              </Card>

              <Stack direction="row" justifyContent="flex-end">
                <LoadingButton type="submit" variant="contained" size="large" loading={saving}>
                  Save settings
                </LoadingButton>
              </Stack>
            </Stack>
          </form>
        )}
      </Container>
    </Page>
  );
}
