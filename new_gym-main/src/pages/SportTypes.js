import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { alpha } from "@mui/material/styles";
import {
  Alert,
  Avatar,
  AvatarGroup,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import RowMenu from "../components/RowMenu";
import Iconify from "../components/Iconify";
import SportTypeDialog from "../sections/sportTypes/SportTypeDialog";
import useApiData from "../hooks/useApiData";
import { api, fullName, imageSrc, initials } from "../utils/api";

const PLACEHOLDER_COLORS = ["primary", "info", "warning", "error", "secondary", "success"];

export default function SportTypes() {
  const { enqueueSnackbar } = useSnackbar();
  const { data: sports, loading, error, reload } = useApiData("/api/sportTypes");
  const { data: trainers, reload: reloadTrainers } = useApiData("/api/trainers");
  const [dialog, setDialog] = useState({ open: false, sport: null });
  const [confirm, setConfirm] = useState(null);

  const trainersFor = (sport) =>
    trainers.filter((t) => (t.sportTypes || []).some((s) => s && (s._id || s) === sport._id));

  const newButton = (
    <Button
      variant="contained"
      startIcon={<Iconify icon="eva:plus-fill" />}
      onClick={() => setDialog({ open: true, sport: null })}
    >
      New sport type
    </Button>
  );

  let content;
  if (loading) {
    content = (
      <Stack spacing={2}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} variant="rectangular" height={116} sx={{ borderRadius: 2 }} />
        ))}
      </Stack>
    );
  } else if (sports.length === 0) {
    content = (
      <Card>
        <EmptyState
          icon="eva:grid-outline"
          title="No sport types yet"
          description="Sport types are the disciplines members pay for, such as boxing, karate or yoga. Add one to start recording payments and classes."
          action={newButton}
        />
      </Card>
    );
  } else {
    content = (
      <Stack spacing={2}>
        {sports.map((sport, index) => {
          const color = PLACEHOLDER_COLORS[index % PLACEHOLDER_COLORS.length];
          const coaches = trainersFor(sport);
          return (
            <Card
              key={sport._id}
              sx={{
                p: 1.5,
                display: "flex",
                flexDirection: { xs: "column", sm: "row" },
                alignItems: { xs: "stretch", sm: "center" },
                gap: 2,
              }}
            >
                <Box
                  sx={{
                    width: { xs: "100%", sm: 112 },
                    height: { xs: 112, sm: 72 },
                    flexShrink: 0,
                    position: "relative",
                    overflow: "hidden",
                    borderRadius: 1.5,
                  }}
                >
                  {imageSrc(sport.sportPic) ? (
                    <Box
                      component="img"
                      alt={sport.name}
                      src={imageSrc(sport.sportPic)}
                      sx={{ position: "absolute", inset: 0, width: 1, height: 1, objectFit: "cover" }}
                    />
                  ) : (
                    <Box
                      sx={{
                        position: "absolute",
                        inset: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: (theme) => theme.palette[color].dark,
                        bgcolor: (theme) => alpha(theme.palette[color].main, 0.12),
                      }}
                    >
                      <Iconify icon="mdi:dumbbell" width={40} height={40} />
                    </Box>
                  )}
                </Box>
                <CardContent sx={{ flex: 1, minWidth: 0, p: { xs: 0, sm: 1 }, "&:last-child": { pb: { xs: 0, sm: 1 } } }}>
                  <Typography variant="h6" sx={{ mb: 0.5 }}>
                    {sport.name}
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{
                      color: "text.secondary",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {sport.description || "No description."}
                  </Typography>
                </CardContent>
                <Stack
                  direction="row"
                  alignItems="center"
                  spacing={1}
                  sx={{ minWidth: { sm: 190 }, maxWidth: { sm: 240 }, px: { xs: 0, sm: 1 } }}
                >
                  {coaches.length ? (
                    <>
                      <AvatarGroup max={4} sx={{ "& .MuiAvatar-root": { width: 28, height: 28, fontSize: 12 } }}>
                        {coaches.map((t) => (
                          <Tooltip key={t._id} title={fullName(t)}>
                            <Avatar src={imageSrc(t.profilePic)} alt={fullName(t)}>
                              {initials(fullName(t))}
                            </Avatar>
                          </Tooltip>
                        ))}
                      </AvatarGroup>
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        {coaches.length === 1 ? fullName(coaches[0]) : `${coaches.length} trainers`}
                      </Typography>
                    </>
                  ) : (
                    <Typography variant="caption" sx={{ color: "text.disabled" }}>
                      No trainer assigned
                    </Typography>
                  )}
                </Stack>
                <RowMenu
                  label={`Actions for ${sport.name}`}
                  actions={[
                    { label: "Edit", icon: "eva:edit-fill", onClick: () => setDialog({ open: true, sport }) },
                    {
                      label: "Delete",
                      icon: "eva:trash-2-outline",
                      color: "error",
                      onClick: () => setConfirm(sport),
                    },
                  ]}
                />
            </Card>
          );
        })}
      </Stack>
    );
  }

  return (
    <Page title="Sport Types | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Sport types"
          subtitle="The disciplines your gym offers"
          actions={sports.length > 0 ? newButton : null}
        />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        {content}
      </Container>

      <SportTypeDialog
        open={dialog.open}
        sport={dialog.sport}
        trainers={trainers}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message, variant = "success") => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant });
          reload();
          reloadTrainers();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete sport type?"
        message={
          confirm &&
          `Deleting "${confirm.name}" also deletes its payments and scheduled classes, and removes it from trainers.`
        }
        onConfirm={async () => {
          await Axios.delete(api(`/api/sportTypes/${confirm._id}`));
          enqueueSnackbar("Sport type deleted", { variant: "success" });
          reload();
          reloadTrainers();
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
