import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import {
  Autocomplete,
  Checkbox,
  Chip,
  Collapse,
  Divider,
  FormControlLabel,
  FormGroup,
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
import { api, can, errorMessage, imageSrc, uploadPicture, currency } from "../../utils/api";
import {
  BLOOD_GROUPS,
  CONTACT_CHANNELS,
  FAMILY_RELATIONS,
  FITNESS_GOALS,
  MEMBER_STATUSES,
  PAYMENT_METHODS,
  categoryLabel,
  fDuration,
  fMoney,
} from "../memberships/membershipUtils";

const EMPTY = {
  firstName: "",
  lastName: "",
  cin: "",
  birthday: null,
  phoneNumber: "",
  email: "",
  address: "",
  gender: "male",
  status: "active",
  blockedReason: "",
  emergencyContact: { name: "", relationship: "", phone: "" },
  medical: { bloodGroup: "", conditions: "", allergies: "", medications: "", injuries: "", notes: "" },
  fitnessGoals: [],
  goalNotes: "",
  communication: {
    sms: true,
    whatsapp: true,
    email: true,
    call: true,
    reminders: true,
    promotions: false,
    language: "",
    preferredTime: "",
    doNotContact: false,
  },
  familyHead: "",
  familyRelation: "",
  corporate: "",
  employeeId: "",
  referredBy: "",
  rfidTag: "",
  biometricId: "",
};
const CONTACT_TIMES = ["", "Morning", "Afternoon", "Evening", "Any time"];
const idOf = (ref) => (ref && typeof ref === "object" ? ref._id : ref) || "";
const EMPTY_MEMBERSHIP = { enabled: false, plan: "", startDate: new Date(), amount: "", method: "cash" };

function Section({ title, children }) {
  return (
    <>
      <Grid item xs={12}>
        <Divider sx={{ mb: 1 }} />
        <Typography variant="overline" sx={{ color: "text.secondary" }}>
          {title}
        </Typography>
      </Grid>
      {children}
    </>
  );
}

Section.propTypes = { title: PropTypes.node, children: PropTypes.node };

export default function MemberDialog({ open, onClose, onSaved, member, plans }) {
  const edit = Boolean(member);
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState(null);
  const [membership, setMembership] = useState(EMPTY_MEMBERSHIP);
  const [people, setPeople] = useState([]);
  const [companies, setCompanies] = useState([]);

  // members (for the family link) and companies, loaded when the form opens
  useEffect(() => {
    if (!open) return;
    Axios.get(api("/api/members"))
      .then((res) => setPeople(res.data))
      .catch(() => setPeople([]));
    Axios.get(api("/api/corporates"))
      .then((res) => setCompanies(res.data))
      .catch(() => setCompanies([]));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setPhoto(null);
    setMembership({ ...EMPTY_MEMBERSHIP, startDate: new Date() });
    setForm(
      member
        ? {
            ...EMPTY,
            firstName: member.firstName || "",
            lastName: member.lastName || "",
            cin: member.cin || "",
            birthday: member.birthday ? new Date(member.birthday) : null,
            phoneNumber: member.phoneNumber ? String(member.phoneNumber) : "",
            email: member.email || "",
            address: member.address || "",
            gender: member.gender || "male",
            status: member.status || (member.isActive === false ? "inactive" : "active"),
            blockedReason: member.blockedReason || "",
            emergencyContact: { ...EMPTY.emergencyContact, ...(member.emergencyContact || {}) },
            medical: { ...EMPTY.medical, ...(member.medical || {}) },
            fitnessGoals: member.fitnessGoals || [],
            goalNotes: member.goalNotes || "",
            communication: { ...EMPTY.communication, ...(member.communication || {}) },
            familyHead: idOf(member.familyHead),
            familyRelation: member.familyRelation || "",
            corporate: idOf(member.corporate),
            employeeId: member.employeeId || "",
            referredBy: idOf(member.referredBy),
            rfidTag: member.rfidTag || "",
            biometricId: member.biometricId || "",
          }
        : EMPTY
    );
  }, [open, member]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const setNested = (group, field) => (event) =>
    setForm({ ...form, [group]: { ...form[group], [field]: event.target.value } });
  const setComm = (field, value) => setForm({ ...form, communication: { ...form.communication, [field]: value } });
  const familyOptions = people.filter((p) => p._id !== member?._id && !p.familyHead);
  const familyValue = people.find((p) => p._id === form.familyHead) || null;
  const referrerValue = people.find((p) => p._id === form.referredBy) || null;
  const isFamilyHead = Boolean(member && people.some((p) => idOf(p.familyHead) === member._id));
  const setMem = (field) => (event) => setMembership({ ...membership, [field]: event.target.value });
  const plan = plans.find((p) => p._id === membership.plan);

  const handleSubmit = async () => {
    if (!form.firstName.trim() || !form.lastName.trim()) throw new Error("First and last name are required.");
    if (!form.cin.trim()) throw new Error("CIN is required.");
    if (!form.birthday || Number.isNaN(new Date(form.birthday).getTime()))
      throw new Error("Please enter a valid date of birth.");
    if (form.phoneNumber.replace(/\D/g, "").length < 8) throw new Error("Please enter a valid phone number.");
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim()))
      throw new Error("Please enter a valid email address.");
    if (membership.enabled) {
      if (!plan) throw new Error("Choose a plan for the membership.");
      if (Number(membership.amount) < 0 || Number(membership.amount) > plan.price)
        throw new Error(`The amount paid must be between 0 and ${fMoney(plan.price)}.`);
    }

    const trimAll = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, String(v || "").trim()]));
    const body = {
      ...form,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      cin: form.cin.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
      phoneNumber: Number(form.phoneNumber.replace(/\D/g, "")),
      blockedReason: form.status === "blocked" ? form.blockedReason.trim() : "",
      emergencyContact: trimAll(form.emergencyContact),
      ...(can("members.health") ? { medical: trimAll(form.medical) } : {}),
      goalNotes: form.goalNotes.trim(),
      communication: { ...form.communication, language: form.communication.language.trim() },
      familyHead: form.familyHead || null,
      familyRelation: form.familyHead ? form.familyRelation.trim() : "",
      corporate: form.corporate || null,
      employeeId: form.corporate ? form.employeeId.trim() : "",
      referredBy: form.referredBy || null,
      rfidTag: form.rfidTag.trim(),
      biometricId: form.biometricId.trim(),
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
    if (!edit && membership.enabled) {
      try {
        await Axios.post(api("/api/subscriptions"), {
          member: saved._id,
          plan: membership.plan,
          startDate: membership.startDate,
          payment: { amount: Number(membership.amount) || 0, method: membership.method },
        });
      } catch (err) {
        problems.push(`the membership was not created (${errorMessage(err)})`);
      }
    }
    const done = edit ? "Member updated" : `Member added (ID ${saved.memberCode})`;
    onSaved(
      problems.length ? `${done}, but ${problems.join(" and ")}` : done,
      problems.length ? "warning" : "success",
      saved
    );
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={edit ? "Edit member" : "New member"}
      subtitle={
        edit
          ? `${member.firstName} ${member.lastName}${member.memberCode ? ` · ${member.memberCode}` : ""}`
          : "A member ID is generated automatically."
      }
      submitLabel={edit ? "Save changes" : "Add member"}
      maxWidth="md"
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
        <Grid item xs={12} sm={6}>
          <TextField label="Email" type="email" value={form.email} onChange={set("email")} fullWidth />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField label="Address" value={form.address} onChange={set("address")} fullWidth />
        </Grid>

        {edit && (
          <>
            <Grid item xs={12} sm={form.status === "blocked" ? 4 : 6}>
              <TextField select label="Member status" value={form.status} onChange={set("status")} fullWidth>
                {MEMBER_STATUSES.map((s) => (
                  <MenuItem key={s.value} value={s.value}>
                    {s.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            {form.status === "blocked" && (
              <Grid item xs={12} sm={8}>
                <TextField
                  label="Reason for suspension"
                  value={form.blockedReason}
                  onChange={set("blockedReason")}
                  fullWidth
                  helperText="Shown at the front desk when they try to check in"
                />
              </Grid>
            )}
          </>
        )}

        <Section title="Emergency contact">
          <Grid item xs={12} sm={5}>
            <TextField label="Name" value={form.emergencyContact.name} onChange={setNested("emergencyContact", "name")} fullWidth />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField
              label="Relationship"
              value={form.emergencyContact.relationship}
              onChange={setNested("emergencyContact", "relationship")}
              fullWidth
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Phone" value={form.emergencyContact.phone} onChange={setNested("emergencyContact", "phone")} fullWidth />
          </Grid>
        </Section>

        {can("members.health") && (
        <Section title="Health information">
          <Grid item xs={12} sm={3}>
            <TextField select label="Blood group" value={form.medical.bloodGroup} onChange={setNested("medical", "bloodGroup")} fullWidth>
              <MenuItem value="">Unknown</MenuItem>
              {BLOOD_GROUPS.map((g) => (
                <MenuItem key={g} value={g}>
                  {g}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={9}>
            <TextField
              label="Medical conditions"
              value={form.medical.conditions}
              onChange={setNested("medical", "conditions")}
              fullWidth
              placeholder="e.g. asthma, diabetes, high blood pressure"
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Allergies" value={form.medical.allergies} onChange={setNested("medical", "allergies")} fullWidth />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Medications" value={form.medical.medications} onChange={setNested("medical", "medications")} fullWidth />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="Injuries" value={form.medical.injuries} onChange={setNested("medical", "injuries")} fullWidth />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Health notes" value={form.medical.notes} onChange={setNested("medical", "notes")} fullWidth multiline />
          </Grid>
        </Section>
        )}

        <Section title="Fitness goals">
          <Grid item xs={12}>
            <Autocomplete
              multiple
              freeSolo
              options={FITNESS_GOALS}
              value={form.fitnessGoals}
              onChange={(e, value) => setForm({ ...form, fitnessGoals: value.map((v) => v.trim()).filter(Boolean) })}
              renderTags={(value, getTagProps) =>
                value.map((option, index) => <Chip size="small" label={option} {...getTagProps({ index })} key={option} />)
              }
              renderInput={(params) => <TextField {...params} label="Goals" placeholder="Pick or type a goal" />}
            />
          </Grid>
          <Grid item xs={12}>
            <TextField
              label="Goal details"
              value={form.goalNotes}
              onChange={set("goalNotes")}
              fullWidth
              multiline
              placeholder="e.g. lose 8 kg before summer, run a 10 km"
            />
          </Grid>
        </Section>

        <Section title="Communication preferences">
          <Grid item xs={12}>
            <FormControlLabel
              control={<Switch checked={form.communication.doNotContact} onChange={(e) => setComm("doNotContact", e.target.checked)} />}
              label="Do not contact (no reminders or offers)"
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <FormLabel sx={{ typography: "body2" }}>Contact by</FormLabel>
            <FormGroup row>
              {CONTACT_CHANNELS.map((c) => (
                <FormControlLabel
                  key={c.value}
                  disabled={form.communication.doNotContact}
                  control={<Checkbox size="small" checked={Boolean(form.communication[c.value])} onChange={(e) => setComm(c.value, e.target.checked)} />}
                  label={c.label}
                />
              ))}
            </FormGroup>
          </Grid>
          <Grid item xs={12} sm={6}>
            <FormLabel sx={{ typography: "body2" }}>Messages</FormLabel>
            <FormGroup row>
              <FormControlLabel
                disabled={form.communication.doNotContact}
                control={<Checkbox size="small" checked={form.communication.reminders} onChange={(e) => setComm("reminders", e.target.checked)} />}
                label="Reminders"
              />
              <FormControlLabel
                disabled={form.communication.doNotContact}
                control={<Checkbox size="small" checked={form.communication.promotions} onChange={(e) => setComm("promotions", e.target.checked)} />}
                label="Offers & news"
              />
            </FormGroup>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Preferred language" value={form.communication.language} onChange={(e) => setComm("language", e.target.value)} fullWidth placeholder="e.g. English, Hindi" />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField select label="Best time to contact" value={form.communication.preferredTime} onChange={(e) => setComm("preferredTime", e.target.value)} fullWidth>
              {CONTACT_TIMES.map((t) => (
                <MenuItem key={t || "none"} value={t}>
                  {t || "No preference"}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
        </Section>

        <Section title="Family, company & referral">
          <Grid item xs={12} sm={7}>
            <Autocomplete
              options={familyOptions}
              value={familyValue}
              disabled={isFamilyHead}
              onChange={(e, value) => setForm({ ...form, familyHead: value?._id || "" })}
              getOptionLabel={(m) => `${m.firstName} ${m.lastName}${m.memberCode ? ` · ${m.memberCode}` : ""}`}
              isOptionEqualToValue={(a, b) => a._id === b._id}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Family: primary member"
                  helperText={isFamilyHead ? "This member is the primary member of a family" : "Link a spouse, child or parent to the family's primary member"}
                />
              )}
            />
          </Grid>
          <Grid item xs={12} sm={5}>
            <Autocomplete
              freeSolo
              options={FAMILY_RELATIONS}
              disabled={!form.familyHead}
              inputValue={form.familyRelation}
              onInputChange={(e, value) => setForm({ ...form, familyRelation: value })}
              renderInput={(params) => <TextField {...params} label="Relation to them" />}
            />
          </Grid>
          <Grid item xs={12} sm={7}>
            <TextField select label="Company (corporate account)" value={form.corporate} onChange={set("corporate")} fullWidth>
              <MenuItem value="">None</MenuItem>
              {companies
                .filter((c) => c.isActive || c._id === form.corporate)
                .map((c) => (
                  <MenuItem key={c._id} value={c._id}>
                    {c.name}
                    {c.discountPercent ? ` · ${c.discountPercent}% discount` : ""}
                  </MenuItem>
                ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={5}>
            <TextField label="Employee ID" value={form.employeeId} onChange={set("employeeId")} fullWidth disabled={!form.corporate} />
          </Grid>
          <Grid item xs={12} sm={7}>
            <Autocomplete
              options={people.filter((p) => p._id !== member?._id)}
              value={referrerValue}
              onChange={(e, value) => setForm({ ...form, referredBy: value?._id || "" })}
              getOptionLabel={(m) => `${m.firstName} ${m.lastName}${m.memberCode ? ` · ${m.memberCode}` : ""}`}
              isOptionEqualToValue={(a, b) => a._id === b._id}
              renderInput={(params) => <TextField {...params} label="Referred by" helperText="The member who brought them in (referral offer)" />}
            />
          </Grid>
        </Section>

        <Section title="Access cards">
          <Grid item xs={12} sm={6}>
            <TextField
              label="RFID card / tag number"
              value={form.rfidTag}
              onChange={(e) => setForm({ ...form, rfidTag: e.target.value.toUpperCase() })}
              fullWidth
              helperText="Scan the card into this box to fill it in"
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              label="Biometric ID"
              value={form.biometricId}
              onChange={set("biometricId")}
              fullWidth
              helperText="The user number enrolled on the fingerprint / face device"
            />
          </Grid>
        </Section>

        {!edit && can("memberships.sell") && (
          <>
            <Grid item xs={12}>
              <Divider sx={{ mb: 1 }} />
              <FormControlLabel
                control={
                  <Switch
                    checked={membership.enabled}
                    onChange={(e) => setMembership({ ...membership, enabled: e.target.checked })}
                  />
                }
                label="Start a membership now"
              />
            </Grid>
            <Grid item xs={12} sx={{ pt: "0 !important" }}>
              <Collapse in={membership.enabled} unmountOnExit>
                {plans.length === 0 ? (
                  <Typography variant="body2" sx={{ color: "text.secondary", pt: 2 }}>
                    No plans are on sale yet. An administrator can add them on the Membership plans page.
                  </Typography>
                ) : (
                  <Grid container spacing={2.5} sx={{ pt: 2.5 }}>
                    <Grid item xs={12} sm={8}>
                      <TextField select label="Plan" value={membership.plan} onChange={setMem("plan")} fullWidth>
                        {plans.map((p) => (
                          <MenuItem key={p._id} value={p._id}>
                            {p.name} · {categoryLabel(p.category)} · {fDuration(p.durationValue, p.durationUnit)} ·{" "}
                            {p.price ? fMoney(p.price) : "Free"}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <DatePicker
                        label="Start date"
                        value={membership.startDate}
                        onChange={(value) => setMembership({ ...membership, startDate: value })}
                        renderInput={(params) => <TextField {...params} fullWidth />}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Amount paid now"
                        type="number"
                        value={membership.amount}
                        onChange={setMem("amount")}
                        InputProps={{
                          inputProps: { min: 0 },
                          endAdornment: <InputAdornment position="end">{currency()}</InputAdornment>,
                        }}
                        helperText={plan ? `Price ${fMoney(plan.price)}; the rest is recorded as owed` : " "}
                        fullWidth
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField select label="Payment method" value={membership.method} onChange={setMem("method")} fullWidth>
                        {PAYMENT_METHODS.map((m) => (
                          <MenuItem key={m.value} value={m.value}>
                            {m.label}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Grid>
                    <Grid item xs={12}>
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        For discounts or couple/family members, create the membership from the member&apos;s profile.
                      </Typography>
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
  plans: PropTypes.array,
};

MemberDialog.defaultProps = { plans: [] };
