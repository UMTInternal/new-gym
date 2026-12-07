import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import {
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  FormLabel,
  Grid,
  IconButton,
  InputAdornment,
  ListItemText,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import PhoneField from "../../components/PhoneField";
import ImagePicker from "../../components/ImagePicker";
import Iconify from "../../components/Iconify";
import { api, can, currency, errorMessage, imageSrc, uploadPicture } from "../../utils/api";
import { EMPLOYMENT, PAY_MODELS, SKILL_SUGGESTIONS, WEEKDAY_NAMES } from "./trainerUtils";

const EMPTY_PAY = { model: "monthly", baseSalary: "", hourlyRate: "", sessionRate: "", classRate: "", commissionPercent: "", targetSessions: "", targetBonus: "" };
const EMPTY = {
  firstName: "",
  lastName: "",
  email: "",
  cin: "",
  birthday: null,
  phoneNumber: "",
  gender: "male",
  isActive: true,
  sportTypes: [],
  bio: "",
  skills: [],
  experienceYears: "",
  employmentType: "full_time",
  joinedOn: "",
  certifications: [],
  shifts: [],
  acceptingClients: true,
  maxClients: "",
  availabilityNote: "",
  user: "",
  pay: EMPTY_PAY,
};
const day = (d) => (d ? String(d).slice(0, 10) : "");
const str = (v) => (v === null || v === undefined ? "" : String(v));

function Section({ title, hint, children }) {
  return (
    <Grid item xs={12}>
      <Divider sx={{ mb: 2 }} />
      <Typography variant="subtitle1">{title}</Typography>
      {hint && (
        <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
          {hint}
        </Typography>
      )}
      {children}
    </Grid>
  );
}

Section.propTypes = { title: PropTypes.string, hint: PropTypes.string, children: PropTypes.node };

export default function TrainerDialog({ open, onClose, onSaved, trainer, sports }) {
  const edit = Boolean(trainer);
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState(null);
  const [logins, setLogins] = useState([]);
  const payroll = can("payroll.manage");
  const staffAdmin = can("staff.manage");

  useEffect(() => {
    if (!open) return;
    setPhoto(null);
    setForm(
      trainer
        ? {
            firstName: trainer.firstName || "",
            lastName: trainer.lastName || "",
            email: trainer.email || "",
            cin: trainer.cin || "",
            birthday: trainer.birthday ? new Date(trainer.birthday) : null,
            phoneNumber: trainer.phoneNumber ? String(trainer.phoneNumber) : "",
            gender: trainer.gender || "male",
            isActive: trainer.isActive !== false,
            sportTypes: (trainer.sportTypes || []).filter(Boolean).map((s) => s._id || s),
            bio: trainer.bio || "",
            skills: trainer.skills || [],
            experienceYears: str(trainer.experienceYears),
            employmentType: trainer.employmentType || "full_time",
            joinedOn: day(trainer.joinedOn),
            certifications: (trainer.certifications || []).map((c) => ({ ...c, issuedOn: day(c.issuedOn), expiresOn: day(c.expiresOn) })),
            shifts: trainer.shifts || [],
            acceptingClients: trainer.acceptingClients !== false,
            maxClients: str(trainer.maxClients),
            availabilityNote: trainer.availabilityNote || "",
            user: trainer.user?._id || trainer.user || "",
            pay: { ...EMPTY_PAY, ...Object.fromEntries(Object.entries(trainer.pay || {}).map(([k, v]) => [k, k === "model" ? v : str(v || "")])) },
          }
        : EMPTY
    );
  }, [open, trainer]);

  useEffect(() => {
    if (!open || !staffAdmin) return;
    Axios.get(api("/api/users"))
      .then(({ data }) => setLogins(data.filter((u) => !u.member)))
      .catch(() => setLogins([]));
  }, [open, staffAdmin]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const setPay = (field) => (event) => setForm({ ...form, pay: { ...form.pay, [field]: event.target.value } });
  const sportName = (id) => sports.find((s) => s._id === id)?.name;

  const setCert = (i, field, value) => setForm({ ...form, certifications: form.certifications.map((c, j) => (j === i ? { ...c, [field]: value } : c)) });
  const setShift = (i, field, value) => setForm({ ...form, shifts: form.shifts.map((s, j) => (j === i ? { ...s, [field]: value } : s)) });
  const addShift = (dayIndex) => {
    const last = form.shifts.filter((s) => s.day === dayIndex).slice(-1)[0];
    setForm({ ...form, shifts: [...form.shifts, last ? { day: dayIndex, from: last.to, to: last.to < "21:00" ? "21:00" : "23:00" } : { day: dayIndex, from: "06:00", to: "14:00" }] });
  };
  // Mon-Fri like Monday
  const copyMonday = () => {
    const monday = form.shifts.filter((s) => s.day === 1);
    setForm({ ...form, shifts: [...form.shifts.filter((s) => s.day < 1 || s.day > 5), ...[1, 2, 3, 4, 5].flatMap((d) => monday.map((s) => ({ ...s, day: d })))] });
  };

  const handleSubmit = async () => {
    if (!form.firstName.trim() || !form.lastName.trim()) throw new Error("First and last name are required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) throw new Error("Please enter a valid email address.");
    if (!form.cin.trim()) throw new Error("CIN is required.");
    if (!form.birthday || Number.isNaN(new Date(form.birthday).getTime())) throw new Error("Please enter a valid date of birth.");
    if (form.phoneNumber.replace(/\D/g, "").length < 8) throw new Error("Please enter a valid phone number.");
    if (form.certifications.some((c) => !c.name?.trim())) throw new Error("Give every certification a name (or remove it).");
    const badShift = form.shifts.find((s) => !s.from || !s.to || s.from >= s.to);
    if (badShift) throw new Error(`The ${WEEKDAY_NAMES[badShift.day]} shift has to end after it starts.`);

    const body = {
      ...form,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim(),
      cin: form.cin.trim(),
      phoneNumber: Number(form.phoneNumber.replace(/\D/g, "")),
      certifications: form.certifications.map((c) => ({ ...c, name: c.name.trim(), issuedOn: c.issuedOn || null, expiresOn: c.expiresOn || null })),
      shifts: [...form.shifts].sort((a, b) => a.day - b.day || a.from.localeCompare(b.from)),
      experienceYears: form.experienceYears === "" ? "" : Number(form.experienceYears),
      maxClients: form.maxClients === "" ? "" : Number(form.maxClients),
      pay: Object.fromEntries(Object.entries(form.pay).map(([k, v]) => [k, k === "model" ? v : Number(v || 0)])),
    };
    if (!payroll) delete body.pay;
    if (!staffAdmin) delete body.user;
    const saved = edit ? (await Axios.patch(api(`/api/trainers/${trainer._id}`), body)).data : (await Axios.post(api("/api/trainers"), body)).data;

    let warning = "";
    if (photo) {
      try {
        await uploadPicture("/upload/trainer", saved._id, photo);
      } catch (err) {
        warning = `, but the photo was not uploaded (${errorMessage(err)})`;
      }
    }
    onSaved(`${edit ? "Trainer updated" : "Trainer added"}${warning}`, warning ? "warning" : "success");
  };

  const money = { endAdornment: <InputAdornment position="end">{currency()}</InputAdornment> };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={edit ? "Edit trainer" : "New trainer"}
      subtitle={edit ? `${trainer.firstName} ${trainer.lastName}` : "Add a coach, what they teach and when they work."}
      submitLabel={edit ? "Save changes" : "Add trainer"}
      maxWidth="md"
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <ImagePicker value={imageSrc(trainer?.profilePic)} file={photo} onChange={setPhoto} />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="First name" value={form.firstName} onChange={set("firstName")} required fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Last name" value={form.lastName} onChange={set("lastName")} required fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Email" type="email" value={form.email} onChange={set("email")} required fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="CIN (national ID)" value={form.cin} onChange={set("cin")} required fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <DatePicker
            label="Date of birth"
            value={form.birthday}
            onChange={(value) => setForm({ ...form, birthday: value })}
            disableFuture
            openTo="year"
            views={["year", "month", "day"]}
            renderInput={(params) => <TextField {...params} required fullWidth />}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <PhoneField required value={form.phoneNumber} onChange={(value) => setForm({ ...form, phoneNumber: value })} />
        </Grid>
        <Grid item xs={12}>
          <TextField
            select
            fullWidth
            label="Sports taught"
            value={form.sportTypes}
            onChange={(e) => setForm({ ...form, sportTypes: e.target.value })}
            helperText={sports.length === 0 ? "No sport types yet: add them on the Sport Types page." : " "}
            SelectProps={{
              multiple: true,
              renderValue: (ids) => (
                <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
                  {ids.map((id) => (
                    <Chip key={id} size="small" label={sportName(id) || "Deleted sport"} />
                  ))}
                </Stack>
              ),
            }}
          >
            {sports.map((sport) => (
              <MenuItem key={sport._id} value={sport._id}>
                <Checkbox checked={form.sportTypes.includes(sport._id)} size="small" />
                <ListItemText primary={sport.name} />
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <FormLabel id="trainer-gender" sx={{ typography: "body2" }}>
            Gender
          </FormLabel>
          <RadioGroup row aria-labelledby="trainer-gender" value={form.gender} onChange={set("gender")}>
            <FormControlLabel value="male" control={<Radio />} label="Male" />
            <FormControlLabel value="female" control={<Radio />} label="Female" />
          </RadioGroup>
        </Grid>
        {edit && (
          <Grid item xs={12} sm={6} sx={{ display: "flex", alignItems: "flex-end" }}>
            <FormControlLabel control={<Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />} label="Active trainer" />
          </Grid>
        )}

        <Section title="Profile and skills">
          <Grid container spacing={2.5}>
            <Grid item xs={12}>
              <Autocomplete
                multiple
                freeSolo
                options={SKILL_SUGGESTIONS}
                value={form.skills}
                onChange={(e, value) => setForm({ ...form, skills: value.map((v) => v.trim()).filter(Boolean) })}
                renderTags={(value, getTagProps) => value.map((option, index) => <Chip size="small" label={option} {...getTagProps({ index })} key={option} />)}
                renderInput={(params) => <TextField {...params} label="Skills and specialities" placeholder="Type and press Enter" />}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField select label="Employment" value={form.employmentType} onChange={set("employmentType")} fullWidth>
                {EMPLOYMENT.map((e) => (
                  <MenuItem key={e.value} value={e.value}>
                    {e.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={6} sm={4}>
              <TextField label="Years of experience" type="number" value={form.experienceYears} onChange={set("experienceYears")} fullWidth inputProps={{ min: 0, max: 70 }} />
            </Grid>
            <Grid item xs={6} sm={4}>
              <TextField label="Joined on" type="date" value={form.joinedOn} onChange={set("joinedOn")} fullWidth InputLabelProps={{ shrink: true }} />
            </Grid>
            <Grid item xs={12}>
              <TextField label="Bio" value={form.bio} onChange={set("bio")} fullWidth multiline minRows={2} placeholder="What members should know about this coach" />
            </Grid>
          </Grid>
        </Section>

        <Section title="Certifications" hint="Expiring certificates are flagged on the trainers list.">
          <Stack spacing={1.5}>
            {form.certifications.map((c, i) => (
              <Stack key={c._id || i} direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}>
                <TextField size="small" label="Certification" value={c.name || ""} onChange={(e) => setCert(i, "name", e.target.value)} sx={{ flex: 2 }} required />
                <TextField size="small" label="Issued by" value={c.issuer || ""} onChange={(e) => setCert(i, "issuer", e.target.value)} sx={{ flex: 1 }} />
                <TextField size="small" label="Expires" type="date" value={c.expiresOn || ""} onChange={(e) => setCert(i, "expiresOn", e.target.value)} InputLabelProps={{ shrink: true }} sx={{ width: { sm: 160 } }} />
                <IconButton aria-label="Remove certification" onClick={() => setForm({ ...form, certifications: form.certifications.filter((x, j) => j !== i) })}>
                  <Iconify icon="eva:trash-2-outline" width={20} height={20} />
                </IconButton>
              </Stack>
            ))}
            <Box>
              <Button size="small" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setForm({ ...form, certifications: [...form.certifications, { name: "", issuer: "", expiresOn: "" }] })}>
                Add certification
              </Button>
            </Box>
          </Stack>
        </Section>

        <Section title="Weekly shifts and availability" hint="Sessions can be booked inside these hours; booking outside them asks for confirmation.">
          <Stack spacing={1}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const rows = form.shifts.map((s, i) => ({ ...s, i })).filter((s) => s.day === d);
              return (
                <Stack key={d} direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap", rowGap: 1 }}>
                  <Typography variant="body2" sx={{ width: 92, color: rows.length ? "text.primary" : "text.disabled" }}>
                    {WEEKDAY_NAMES[d]}
                  </Typography>
                  {rows.map((s) => (
                    <Stack key={s.i} direction="row" spacing={0.5} alignItems="center">
                      <TextField size="small" type="time" value={s.from} onChange={(e) => setShift(s.i, "from", e.target.value)} inputProps={{ "aria-label": `${WEEKDAY_NAMES[d]} from` }} sx={{ width: 130 }} />
                      <Typography variant="body2">–</Typography>
                      <TextField size="small" type="time" value={s.to} onChange={(e) => setShift(s.i, "to", e.target.value)} inputProps={{ "aria-label": `${WEEKDAY_NAMES[d]} until` }} sx={{ width: 130 }} />
                      <IconButton size="small" aria-label={`Remove ${WEEKDAY_NAMES[d]} shift`} onClick={() => setForm({ ...form, shifts: form.shifts.filter((x, j) => j !== s.i) })}>
                        <Iconify icon="eva:close-fill" width={18} height={18} />
                      </IconButton>
                    </Stack>
                  ))}
                  <Button size="small" onClick={() => addShift(d)} aria-label={`Add ${WEEKDAY_NAMES[d]} shift`}>
                    {rows.length ? "+ split" : "+ shift"}
                  </Button>
                  {d === 1 && rows.length > 0 && (
                    <Button size="small" color="inherit" onClick={copyMonday}>
                      Same for Mon–Fri
                    </Button>
                  )}
                </Stack>
              );
            })}
          </Stack>
          <Grid container spacing={2.5} sx={{ mt: 0.5 }}>
            <Grid item xs={12} sm={4}>
              <FormControlLabel control={<Switch checked={form.acceptingClients} onChange={(e) => setForm({ ...form, acceptingClients: e.target.checked })} />} label="Taking new clients" />
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField label="Client limit" type="number" value={form.maxClients} onChange={set("maxClients")} fullWidth size="small" helperText="Empty: no limit" inputProps={{ min: 0 }} />
            </Grid>
            <Grid item xs={12} sm={5}>
              <TextField label="Availability note" value={form.availabilityNote} onChange={set("availabilityNote")} fullWidth size="small" placeholder="e.g. Prefers morning clients" />
            </Grid>
          </Grid>
        </Section>

        {payroll && (
          <Section title="Pay" hint="Used for the monthly payroll. Only staff with payroll access see this.">
            <Grid container spacing={2.5}>
              <Grid item xs={12} sm={6}>
                <TextField select label="Pay model" value={form.pay.model} onChange={setPay("model")} fullWidth>
                  {PAY_MODELS.map((m) => (
                    <MenuItem key={m.value} value={m.value}>
                      {m.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                {form.pay.model === "monthly" && <TextField label="Monthly salary" type="number" value={form.pay.baseSalary} onChange={setPay("baseSalary")} fullWidth InputProps={money} />}
                {form.pay.model === "hourly" && <TextField label="Hourly rate" type="number" value={form.pay.hourlyRate} onChange={setPay("hourlyRate")} fullWidth InputProps={money} />}
              </Grid>
              <Grid item xs={6} sm={3}>
                <TextField label="Per PT session" type="number" value={form.pay.sessionRate} onChange={setPay("sessionRate")} fullWidth InputProps={money} />
              </Grid>
              <Grid item xs={6} sm={3}>
                <TextField label="Per class taught" type="number" value={form.pay.classRate} onChange={setPay("classRate")} fullWidth InputProps={money} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Commission on PT packages"
                  type="number"
                  value={form.pay.commissionPercent}
                  onChange={setPay("commissionPercent")}
                  fullWidth
                  InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
                  helperText="Of payments collected on packages where they are the trainer"
                />
              </Grid>
              <Grid item xs={6} sm={3}>
                <TextField label="Session target" type="number" value={form.pay.targetSessions} onChange={setPay("targetSessions")} fullWidth helperText="Sessions a month" />
              </Grid>
              <Grid item xs={6} sm={3}>
                <TextField label="Target bonus" type="number" value={form.pay.targetBonus} onChange={setPay("targetBonus")} fullWidth InputProps={money} />
              </Grid>
            </Grid>
          </Section>
        )}

        {staffAdmin && (
          <Section title="Staff login" hint="Link the trainer's login so they see their own schedule, clock in and out, and ask for leave.">
            <TextField select label="Login" value={form.user} onChange={set("user")} fullWidth sx={{ maxWidth: 360 }}>
              <MenuItem value="">
                <em>Not linked</em>
              </MenuItem>
              {logins.map((u) => (
                <MenuItem key={u._id} value={u._id}>
                  {u.username}
                  {u.roles?.[0]?.label ? ` · ${u.roles[0].label}` : ""}
                </MenuItem>
              ))}
            </TextField>
          </Section>
        )}
      </Grid>
    </FormDialog>
  );
}

TrainerDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  trainer: PropTypes.object,
  sports: PropTypes.array,
};

TrainerDialog.defaultProps = { sports: [] };
