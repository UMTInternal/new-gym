import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Avatar, Box, Button, Chip, Container, Stack, Typography } from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import RowMenu from "../components/RowMenu";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import TrainerDialog from "../sections/trainers/TrainerDialog";
import useApiData from "../hooks/useApiData";
import { api, fullName, imageSrc, initials } from "../utils/api";
import { fPhone } from "../utils/formatNumber";

export default function Trainers() {
  const { enqueueSnackbar } = useSnackbar();
  const { data: trainers, loading, error, reload } = useApiData("/api/trainers");
  const { data: sports } = useApiData("/api/sportTypes");
  const [dialog, setDialog] = useState({ open: false, trainer: null });
  const [confirm, setConfirm] = useState(null);

  const deleteTrainers = async (ids) => {
    await Promise.all(ids.map((id) => Axios.delete(api(`/api/trainers/${id}`))));
    enqueueSnackbar(ids.length === 1 ? "Trainer deleted" : `${ids.length} trainers deleted`, { variant: "success" });
    reload();
  };

  const columns = [
    {
      id: "name",
      label: "Trainer",
      sortValue: (t) => fullName(t),
      render: (t) => (
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Avatar src={imageSrc(t.profilePic)} alt={fullName(t)}>
            {initials(fullName(t))}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" noWrap>
              {fullName(t)}
            </Typography>
            <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
              {t.email}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    {
      id: "sports",
      label: "Sports",
      sortable: false,
      render: (t) => {
        const list = (t.sportTypes || []).filter(Boolean);
        return list.length ? (
          <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
            {list.map((s) => (
              <Chip key={s._id} label={s.name} size="small" variant="outlined" />
            ))}
          </Stack>
        ) : (
          <Typography variant="body2" sx={{ color: "text.disabled" }}>
            None yet
          </Typography>
        );
      },
    },
    { id: "cin", label: "CIN" },
    { id: "phoneNumber", label: "Phone", render: (t) => fPhone(t.phoneNumber), sortable: false },
    {
      id: "isActive",
      label: "Status",
      render: (t) => <Label color={t.isActive ? "success" : "default"}>{t.isActive ? "Active" : "Inactive"}</Label>,
    },
  ];

  const newButton = (
    <Button
      variant="contained"
      startIcon={<Iconify icon="eva:plus-fill" />}
      onClick={() => setDialog({ open: true, trainer: null })}
    >
      New trainer
    </Button>
  );

  return (
    <Page title="Trainers | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Trainers"
          subtitle={loading ? " " : `${trainers.length} ${trainers.length === 1 ? "coach" : "coaches"} on the team`}
          actions={newButton}
        />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <EntityTable
          columns={columns}
          rows={trainers}
          loading={loading}
          defaultOrderBy="name"
          searchPlaceholder="Search by name, email or sport..."
          searchText={(t) =>
            `${fullName(t)} ${t.email || ""} ${t.cin || ""} ${(t.sportTypes || [])
              .filter(Boolean)
              .map((s) => s.name)
              .join(" ")}`
          }
          onDeleteSelected={(ids) => setConfirm({ ids, label: `${ids.length} selected trainers` })}
          renderActions={(t) => (
            <RowMenu
              actions={[
                { label: "Edit", icon: "eva:edit-fill", onClick: () => setDialog({ open: true, trainer: t }) },
                {
                  label: "Delete",
                  icon: "eva:trash-2-outline",
                  color: "error",
                  onClick: () => setConfirm({ ids: [t._id], label: fullName(t) }),
                },
              ]}
            />
          )}
          emptyState={
            <EmptyState
              icon="mdi:whistle"
              title="No trainers yet"
              description="Add your coaches so you can assign them to sports and classes."
              action={newButton}
            />
          }
        />
      </Container>

      <TrainerDialog
        open={dialog.open}
        trainer={dialog.trainer}
        sports={sports}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message, variant = "success") => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant });
          reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.ids.length > 1 ? "Delete trainers?" : "Delete trainer?"}
        message={confirm && `This permanently deletes ${confirm.label} and removes their classes from the calendar.`}
        onConfirm={() => deleteTrainers(confirm.ids)}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
