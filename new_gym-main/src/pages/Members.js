import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Avatar, Box, Button, Container, Stack, Typography } from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import RowMenu from "../components/RowMenu";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import MemberDialog from "../sections/members/MemberDialog";
import AttendanceHistoryDialog from "../sections/attendance/AttendanceHistoryDialog";
import { fLastVisit } from "../sections/attendance/attendanceUtils";
import useApiData from "../hooks/useApiData";
import { api, errorMessage, fullName, imageSrc, initials } from "../utils/api";
import { fDate } from "../utils/formatTime";
import { fPhone } from "../utils/formatNumber";

export default function Members() {
  const { enqueueSnackbar } = useSnackbar();
  const { data: members, loading, error, reload } = useApiData("/api/members");
  const { data: sports } = useApiData("/api/sportTypes");
  const [dialog, setDialog] = useState({ open: false, member: null });
  const [confirm, setConfirm] = useState(null); // { ids, label }
  const [history, setHistory] = useState(null); // member whose attendance is shown

  const openCard = async (member) => {
    try {
      const response = await Axios.get(api(`/api/members/card/${member._id}`), { responseType: "blob" });
      window.open(URL.createObjectURL(response.data));
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not generate the membership card"), { variant: "error" });
    }
  };

  const deleteMembers = async (ids) => {
    await Promise.all(ids.map((id) => Axios.delete(api(`/api/members/${id}`))));
    enqueueSnackbar(ids.length === 1 ? "Member deleted" : `${ids.length} members deleted`, { variant: "success" });
    reload();
  };

  const columns = [
    {
      id: "name",
      label: "Member",
      sortValue: (m) => fullName(m),
      render: (m) => (
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Avatar src={imageSrc(m.profilePic)} alt={fullName(m)}>
            {initials(fullName(m))}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" noWrap>
              {fullName(m)}
            </Typography>
            <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
              Joined {fDate(m.createdAt)}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    { id: "cin", label: "CIN" },
    { id: "phoneNumber", label: "Phone", render: (m) => fPhone(m.phoneNumber), sortable: false },
    {
      id: "birthday",
      label: "Birthday",
      sortValue: (m) => new Date(m.birthday).getTime(),
      render: (m) => (m.birthday ? fDate(m.birthday) : "—"),
    },
    { id: "gender", label: "Gender", render: (m) => <Box sx={{ textTransform: "capitalize" }}>{m.gender}</Box> },
    {
      id: "lastVisit",
      label: "Last visit",
      sortValue: (m) => m.lastVisit || "",
      render: (m) => (
        <Typography variant="body2" sx={{ color: m.lastVisit ? "text.primary" : "text.disabled", whiteSpace: "nowrap" }}>
          {fLastVisit(m.lastVisit)}
        </Typography>
      ),
    },
    {
      id: "isActive",
      label: "Status",
      render: (m) => <Label color={m.isActive ? "success" : "default"}>{m.isActive ? "Active" : "Inactive"}</Label>,
    },
  ];

  const newButton = (
    <Button
      variant="contained"
      startIcon={<Iconify icon="eva:plus-fill" />}
      onClick={() => setDialog({ open: true, member: null })}
    >
      New member
    </Button>
  );

  return (
    <Page title="Members | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Members"
          subtitle={loading ? " " : `${members.length} ${members.length === 1 ? "member" : "members"} registered`}
          actions={newButton}
        />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <EntityTable
          columns={columns}
          rows={members}
          loading={loading}
          defaultOrderBy="name"
          searchPlaceholder="Search by name, CIN or phone..."
          searchText={(m) => `${fullName(m)} ${m.cin || ""} ${m.phoneNumber || ""}`}
          onDeleteSelected={(ids) => setConfirm({ ids, label: `${ids.length} selected members` })}
          renderActions={(m) => (
            <RowMenu
              actions={[
                { label: "Edit", icon: "eva:edit-fill", onClick: () => setDialog({ open: true, member: m }) },
                { label: "Attendance history", icon: "eva:calendar-outline", onClick: () => setHistory(m) },
                { label: "Membership card", icon: "eva:credit-card-outline", onClick: () => openCard(m) },
                {
                  label: "Delete",
                  icon: "eva:trash-2-outline",
                  color: "error",
                  onClick: () => setConfirm({ ids: [m._id], label: fullName(m) }),
                },
              ]}
            />
          )}
          emptyState={
            <EmptyState
              icon="eva:people-outline"
              title="No members yet"
              description="Add your first member to start tracking memberships and payments."
              action={newButton}
            />
          }
        />
      </Container>

      <MemberDialog
        open={dialog.open}
        member={dialog.member}
        sports={sports}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message, variant = "success") => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant });
          reload();
        }}
      />
      <AttendanceHistoryDialog open={Boolean(history)} member={history} onClose={() => setHistory(null)} />
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.ids.length > 1 ? "Delete members?" : "Delete member?"}
        message={
          confirm &&
          `This permanently deletes ${confirm.label}, including their payments, attendance and notifications.`
        }
        onConfirm={() => deleteMembers(confirm.ids)}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
