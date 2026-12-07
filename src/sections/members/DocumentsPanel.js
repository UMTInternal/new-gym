import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Box,
  Button,
  Card,
  Grid,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import FormDialog from "../../components/FormDialog";
import ConfirmDialog from "../../components/ConfirmDialog";
import EmptyState from "../../components/EmptyState";
import Iconify from "../../components/Iconify";
import { api, can, errorMessage } from "../../utils/api";
import { fData } from "../../utils/formatNumber";
import { DOCUMENT_CATEGORIES, documentCategoryLabel, fDay } from "../memberships/membershipUtils";

const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx";
const MAX_SIZE = 10 * 1024 * 1024;

const iconFor = (mime = "") => {
  if (mime.startsWith("image/")) return "eva:image-outline";
  if (mime === "application/pdf") return "eva:file-text-outline";
  return "eva:file-outline";
};

function UploadDialog({ open, onClose, onSaved, memberId }) {
  const [file, setFile] = useState(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("id_proof");

  useEffect(() => {
    if (open) {
      setFile(null);
      setName("");
      setCategory("id_proof");
    }
  }, [open]);

  const handleSubmit = async () => {
    if (!file) throw new Error("Choose a file to upload.");
    if (file.size > MAX_SIZE) throw new Error("Documents can be at most 10 MB.");
    const data = new FormData();
    data.append("name", name.trim() || file.name);
    data.append("category", category);
    data.append("file", file);
    const response = await Axios.post(api(`/api/members/${memberId}/documents`), data);
    onSaved(response.data);
  };

  return (
    <FormDialog open={open} onClose={onClose} onSubmit={handleSubmit} title="Upload document" submitLabel="Upload">
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <Button component="label" variant="outlined" startIcon={<Iconify icon="eva:cloud-upload-outline" />}>
            {file ? "Choose another file" : "Choose file"}
            <input
              type="file"
              hidden
              accept={ACCEPT}
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                if (chosen) {
                  setFile(chosen);
                  if (!name) setName(chosen.name.replace(/\.[^.]+$/, ""));
                }
              }}
            />
          </Button>
          <Typography variant="body2" sx={{ mt: 1, color: file ? "text.primary" : "text.secondary" }}>
            {file ? `${file.name} (${fData(file.size)})` : "PDF, image or Word document, up to 10 MB"}
          </Typography>
        </Grid>
        <Grid item xs={12} sm={7}>
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} fullWidth />
        </Grid>
        <Grid item xs={12} sm={5}>
          <TextField select label="Type" value={category} onChange={(e) => setCategory(e.target.value)} fullWidth>
            {DOCUMENT_CATEGORIES.map((c) => (
              <MenuItem key={c.value} value={c.value}>
                {c.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
      </Grid>
    </FormDialog>
  );
}

UploadDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  memberId: PropTypes.string.isRequired,
};

export default function DocumentsPanel({ memberId, documents, onChange }) {
  const { enqueueSnackbar } = useSnackbar();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const rows = [...(documents || [])].sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));

  // Documents need the login token, so fetch them and open the blob
  const openDocument = async (doc) => {
    try {
      const response = await Axios.get(api(`/api/members/${memberId}/documents/${doc._id}`), { responseType: "blob" });
      window.open(URL.createObjectURL(response.data));
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not open the document"), { variant: "error" });
    }
  };

  const remove = async (doc) => {
    const { data } = await Axios.delete(api(`/api/members/${memberId}/documents/${doc._id}`));
    onChange(data);
    enqueueSnackbar("Document deleted", { variant: "success" });
  };

  const editable = can("members.edit");
  const uploadButton = editable && (
    <Button variant="contained" startIcon={<Iconify icon="eva:cloud-upload-outline" />} onClick={() => setOpen(true)}>
      Upload document
    </Button>
  );

  return (
    <>
      <Card>
        {rows.length === 0 ? (
          <EmptyState
            icon="eva:folder-outline"
            title="No documents"
            description="Keep ID proofs, medical certificates and signed waivers with the member."
            action={uploadButton}
          />
        ) : (
          <>
            <Box sx={{ p: 2, display: "flex", justifyContent: "flex-end" }}>{uploadButton}</Box>
            <List disablePadding>
              {rows.map((doc) => (
                <ListItem
                  key={doc._id}
                  divider
                  secondaryAction={
                    <>
                      <Tooltip title="Open">
                        <IconButton onClick={() => openDocument(doc)} aria-label={`Open ${doc.name}`}>
                          <Iconify icon="eva:external-link-outline" />
                        </IconButton>
                      </Tooltip>
                      {editable && (
                        <Tooltip title="Delete">
                          <IconButton onClick={() => setConfirm(doc)} aria-label={`Delete ${doc.name}`}>
                            <Iconify icon="eva:trash-2-outline" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </>
                  }
                >
                  <ListItemIcon>
                    <Iconify icon={iconFor(doc.mimeType)} width={24} height={24} />
                  </ListItemIcon>
                  <ListItemText
                    primary={doc.name}
                    secondary={`${documentCategoryLabel(doc.category)} · ${fData(doc.size || 0)} · uploaded ${fDay(doc.uploadedAt)}`}
                  />
                </ListItem>
              ))}
            </List>
          </>
        )}
      </Card>
      <UploadDialog
        open={open}
        memberId={memberId}
        onClose={() => setOpen(false)}
        onSaved={(data) => {
          setOpen(false);
          onChange(data);
          enqueueSnackbar("Document uploaded", { variant: "success" });
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete document?"
        message={confirm && `Permanently delete "${confirm.name}"?`}
        onConfirm={() => remove(confirm)}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}

DocumentsPanel.propTypes = {
  memberId: PropTypes.string.isRequired,
  documents: PropTypes.array,
  onChange: PropTypes.func.isRequired,
};
