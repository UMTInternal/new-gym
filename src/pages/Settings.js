import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Card, CardContent, CardHeader, Container, Grid, Stack, TextField } from "@mui/material";
import { LoadingButton } from "@mui/lab";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import { api, errorMessage, getStoredUser } from "../utils/api";

const EMPTY = { current: "", next: "", confirm: "" };

export default function Settings() {
  const { enqueueSnackbar } = useSnackbar();
  const user = getStoredUser() || {};
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const mismatch = form.confirm.length > 0 && form.next !== form.confirm;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (!form.current || !form.next) return setError("Fill in your current and new password.");
    if (form.next.length < 6) return setError("The new password must be at least 6 characters.");
    if (form.next !== form.confirm) return setError("The new passwords don't match.");
    if (form.next === form.current) return setError("The new password must be different from the current one.");
    setSaving(true);
    try {
      await Axios.post(api("/api/auth/changePassword"), {
        passwords: { curr_password: form.current, password: form.next },
      });
      setForm(EMPTY);
      enqueueSnackbar("Password updated", { variant: "success" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return (
    <Page title="Settings | Pocket Gym">
      <Container maxWidth="md">
        <PageHeader title="Settings" subtitle="Manage your sign-in details" />
        <Stack spacing={3}>
          <Card>
            <CardHeader title="Account" />
            <CardContent>
              <Grid container spacing={2.5}>
                <Grid item xs={12} sm={6}>
                  <TextField label="Username" value={user.username || ""} fullWidth disabled />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField label="Email" value={user.email || ""} fullWidth disabled />
                </Grid>
              </Grid>
            </CardContent>
          </Card>

          <Card component="form" onSubmit={handleSubmit} noValidate>
            <CardHeader title="Change password" subheader="Use at least 6 characters." />
            <CardContent>
              {error && (
                <Alert severity="error" sx={{ mb: 3 }} role="alert">
                  {error}
                </Alert>
              )}
              <Grid container spacing={2.5}>
                <Grid item xs={12}>
                  <TextField
                    label="Current password"
                    type="password"
                    autoComplete="current-password"
                    value={form.current}
                    onChange={set("current")}
                    fullWidth
                    required
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="New password"
                    type="password"
                    autoComplete="new-password"
                    value={form.next}
                    onChange={set("next")}
                    fullWidth
                    required
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="Confirm new password"
                    type="password"
                    autoComplete="new-password"
                    value={form.confirm}
                    onChange={set("confirm")}
                    error={mismatch}
                    helperText={mismatch ? "Passwords don't match" : " "}
                    fullWidth
                    required
                  />
                </Grid>
              </Grid>
              <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1 }}>
                <LoadingButton type="submit" variant="contained" loading={saving}>
                  Update password
                </LoadingButton>
              </Stack>
            </CardContent>
          </Card>
        </Stack>
      </Container>
    </Page>
  );
}
