import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import {
  Checkbox,
  Chip,
  FormControlLabel,
  FormLabel,
  Grid,
  ListItemText,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  Switch,
  TextField,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import PhoneField from "../../components/PhoneField";
import ImagePicker from "../../components/ImagePicker";
import { api, errorMessage, imageSrc, uploadPicture } from "../../utils/api";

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
};

export default function TrainerDialog({ open, onClose, onSaved, trainer, sports }) {
  const edit = Boolean(trainer);
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState(null);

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
          }
        : EMPTY
    );
  }, [open, trainer]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const sportName = (id) => sports.find((s) => s._id === id)?.name;

  const handleSubmit = async () => {
    if (!form.firstName.trim() || !form.lastName.trim()) throw new Error("First and last name are required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) throw new Error("Please enter a valid email address.");
    if (!form.cin.trim()) throw new Error("CIN is required.");
    if (!form.birthday || Number.isNaN(new Date(form.birthday).getTime()))
      throw new Error("Please enter a valid date of birth.");
    if (form.phoneNumber.replace(/\D/g, "").length < 8) throw new Error("Please enter a valid phone number.");

    const body = {
      ...form,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim(),
      cin: form.cin.trim(),
      phoneNumber: Number(form.phoneNumber.replace(/\D/g, "")),
    };
    const saved = edit
      ? (await Axios.patch(api(`/api/trainers/${trainer._id}`), body)).data
      : (await Axios.post(api("/api/trainers"), body)).data;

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

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={edit ? "Edit trainer" : "New trainer"}
      subtitle={edit ? `${trainer.firstName} ${trainer.lastName}` : "Add a coach and the sports they teach."}
      submitLabel={edit ? "Save changes" : "Add trainer"}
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
            <FormControlLabel
              control={<Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />}
              label="Active trainer"
            />
          </Grid>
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
