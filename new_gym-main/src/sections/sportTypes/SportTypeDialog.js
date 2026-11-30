import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { Grid, MenuItem, TextField } from "@mui/material";
import FormDialog from "../../components/FormDialog";
import ImagePicker from "../../components/ImagePicker";
import { api, errorMessage, fullName, imageSrc, uploadPicture } from "../../utils/api";

export default function SportTypeDialog({ open, onClose, onSaved, sport, trainers }) {
  const edit = Boolean(sport);
  const [form, setForm] = useState({ name: "", description: "", trainerid: "" });
  const [photo, setPhoto] = useState(null);

  useEffect(() => {
    if (!open) return;
    setPhoto(null);
    setForm({ name: sport?.name || "", description: sport?.description || "", trainerid: "" });
  }, [open, sport]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const handleSubmit = async () => {
    if (!form.name.trim()) throw new Error("Give the sport a name.");
    const body = { name: form.name.trim(), description: form.description.trim() };
    if (!edit && form.trainerid) body.trainerid = form.trainerid;

    const saved = edit
      ? (await Axios.patch(api(`/api/sportTypes/${sport._id}`), body)).data
      : (await Axios.post(api("/api/sportTypes"), body)).data;

    let warning = "";
    if (photo) {
      try {
        await uploadPicture("/upload/sportType", saved._id, photo);
      } catch (err) {
        warning = `, but the picture was not uploaded (${errorMessage(err)})`;
      }
    }
    onSaved(`${edit ? "Sport type updated" : "Sport type added"}${warning}`, warning ? "warning" : "success");
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={edit ? "Edit sport type" : "New sport type"}
      subtitle={edit ? sport.name : "A discipline members can subscribe to, such as boxing or yoga."}
      submitLabel={edit ? "Save changes" : "Add sport type"}
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <ImagePicker
            label="Picture"
            variant="rounded"
            value={imageSrc(sport?.sportPic)}
            file={photo}
            onChange={setPhoto}
          />
        </Grid>
        <Grid item xs={12}>
          <TextField label="Name" value={form.name} onChange={set("name")} required fullWidth />
        </Grid>
        <Grid item xs={12}>
          <TextField
            label="Description"
            value={form.description}
            onChange={set("description")}
            fullWidth
            multiline
            minRows={3}
          />
        </Grid>
        {!edit && (
          <Grid item xs={12}>
            <TextField
              select
              label="Trainer (optional)"
              value={form.trainerid}
              onChange={set("trainerid")}
              fullWidth
              helperText="You can also assign sports from the Trainers page."
            >
              <MenuItem value="">
                <em>No trainer yet</em>
              </MenuItem>
              {trainers.map((t) => (
                <MenuItem key={t._id} value={t._id}>
                  {fullName(t)}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
        )}
      </Grid>
    </FormDialog>
  );
}

SportTypeDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  sport: PropTypes.object,
  trainers: PropTypes.array,
};

SportTypeDialog.defaultProps = { trainers: [] };
