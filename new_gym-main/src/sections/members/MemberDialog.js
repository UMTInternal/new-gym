import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import {
  Collapse,
  Divider,
  FormControlLabel,
  FormLabel,
  Grid,
  InputAdornment,
  MenuItem,
  Radio,
  RadioGroup,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import PhoneField from "../../components/PhoneField";
import ImagePicker from "../../components/ImagePicker";
import { api, errorMessage, imageSrc, uploadPicture } from "../../utils/api";

const EMPTY = {
  firstName: "",
  lastName: "",
  cin: "",
  birthday: null,
  phoneNumber: "",
  gender: "male",
  isActive: true,
};
const EMPTY_PAYMENT = { enabled: false, sportType: "", months: 1, amount: "", credit: "" };

export default function MemberDialog({ open, onClose, onSaved, member, sports }) {
  const edit = Boolean(member);
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState(null);
  const [payment, setPayment] = useState(EMPTY_PAYMENT);

  useEffect(() => {
    if (!open) return;
    setPhoto(null);
    setPayment(EMPTY_PAYMENT);
    setForm(
      member
        ? {
            firstName: member.firstName || "",
            lastName: member.lastName || "",
            cin: member.cin || "",
            birthday: member.birthday ? new Date(member.birthday) : null,
            phoneNumber: member.phoneNumber ? String(member.phoneNumber) : "",
            gender: member.gender || "male",
            isActive: member.isActive !== false,
          }
        : EMPTY
    );
  }, [open, member]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const setPay = (field) => (event) => setPayment({ ...payment, [field]: event.target.value });

  const handleSubmit = async () => {
    if (!form.firstName.trim() || !form.lastName.trim()) throw new Error("First and last name are required.");
    if (!form.cin.trim()) throw new Error("CIN is required.");
    if (!form.birthday || Number.isNaN(new Date(form.birthday).getTime()))
      throw new Error("Please enter a valid date of birth.");
    if (form.phoneNumber.replace(/\D/g, "").length < 8) throw new Error("Please enter a valid phone number.");
    if (payment.enabled) {
      if (!payment.sportType) throw new Error("Choose a sport for the first payment.");
      if (!(Number(payment.amount) > 0)) throw new Error("Enter the amount paid.");
    }

    const body = {
      ...form,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      cin: form.cin.trim(),
      phoneNumber: Number(form.phoneNumber.replace(/\D/g, "")),
    };
    const saved = edit
      ? (await Axios.patch(api(`/api/members/${member._id}`), body)).data
      : (await Axios.post(api("/api/members"), body)).data;

    // The member is saved at this point: report follow-up failures as warnings, not errors,
    // so the user doesn't resubmit and create a duplicate.
    const problems = [];
    if (photo) {
      try {
        await uploadPicture("/upload/member", saved._id, photo);
      } catch (err) {
        problems.push(`the photo was not uploaded (${errorMessage(err)})`);
      }
    }
    if (!edit && payment.enabled) {
      try {
        await Axios.post(api("/api/payment"), {
          member: saved._id,
          sportType: payment.sportType,
          months: Number(payment.months),
          amount: Number(payment.amount),
          credit: Number(payment.credit) || 0,
          date: new Date(),
        });
      } catch (err) {
        problems.push(`the payment was not recorded (${errorMessage(err)})`);
      }
    }
    const done = edit ? "Member updated" : "Member added";
    onSaved(problems.length ? `${done}, but ${problems.join(" and ")}` : done, problems.length ? "warning" : "success");
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={edit ? "Edit member" : "New member"}
      subtitle={edit ? `${member.firstName} ${member.lastName}` : "Add a gym member and, optionally, their first payment."}
      submitLabel={edit ? "Save changes" : "Add member"}
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <ImagePicker value={imageSrc(member?.profilePic)} file={photo} onChange={setPhoto} />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="First name" value={form.firstName} onChange={set("firstName")} required fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Last name" value={form.lastName} onChange={set("lastName")} required fullWidth />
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
        <Grid item xs={12} sm={6}>
          <FormLabel id="member-gender" sx={{ typography: "body2" }}>
            Gender
          </FormLabel>
          <RadioGroup row aria-labelledby="member-gender" value={form.gender} onChange={set("gender")}>
            <FormControlLabel value="male" control={<Radio />} label="Male" />
            <FormControlLabel value="female" control={<Radio />} label="Female" />
          </RadioGroup>
        </Grid>
        {edit && (
          <Grid item xs={12}>
            <FormControlLabel
              control={
                <Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              }
              label="Active member"
            />
          </Grid>
        )}

        {!edit && (
          <>
            <Grid item xs={12}>
              <Divider sx={{ mb: 1 }} />
              <FormControlLabel
                control={
                  <Switch
                    checked={payment.enabled}
                    onChange={(e) => setPayment({ ...payment, enabled: e.target.checked })}
                  />
                }
                label="Record a first payment now"
              />
            </Grid>
            <Grid item xs={12} sx={{ pt: "0 !important" }}>
              <Collapse in={payment.enabled} unmountOnExit>
                {sports.length === 0 ? (
                  <Typography variant="body2" sx={{ color: "text.secondary", pt: 2 }}>
                    Add a sport type first (Sport Types page) to record payments.
                  </Typography>
                ) : (
                  <Grid container spacing={2.5} sx={{ pt: 2.5 }}>
                    <Grid item xs={12} sm={8}>
                      <TextField select label="Sport" value={payment.sportType} onChange={setPay("sportType")} fullWidth>
                        {sports.map((sport) => (
                          <MenuItem key={sport._id} value={sport._id}>
                            {sport.name}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField select label="Months" value={payment.months} onChange={setPay("months")} fullWidth>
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
                        value={payment.amount}
                        onChange={setPay("amount")}
                        InputProps={{
                          inputProps: { min: 0 },
                          endAdornment: <InputAdornment position="end">DHS</InputAdornment>,
                        }}
                        fullWidth
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Still owed (credit)"
                        type="number"
                        value={payment.credit}
                        onChange={setPay("credit")}
                        InputProps={{
                          inputProps: { min: 0 },
                          endAdornment: <InputAdornment position="end">DHS</InputAdornment>,
                        }}
                        helperText="Leave empty if fully paid"
                        fullWidth
                      />
                    </Grid>
                  </Grid>
                )}
              </Collapse>
            </Grid>
          </>
        )}
      </Grid>
    </FormDialog>
  );
}

MemberDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  member: PropTypes.object,
  sports: PropTypes.array,
};

MemberDialog.defaultProps = { sports: [] };
