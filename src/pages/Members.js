import { useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Avatar, Box, Button, Chip, Container, Link, Stack, Typography } from "@mui/material";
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
import { fLastVisit, membershipLabel } from "../sections/attendance/attendanceUtils";
import { MEMBER_STATES, fDay, memberState } from "../sections/memberships/membershipUtils";
import useApiData from "../hooks/useApiData";
import { api, can, errorMessage, fullName, imageSrc, initials } from "../utils/api";
import { fDate } from "../utils/formatTime";
import { fPhone } from "../utils/formatNumber";

export default function Members() {
  const { enqueueSnackbar } = useSnackbar();
  const { data: members, loading, error, reload } = useApiData("/api/members");
  const { data: plans } = useApiData("/api/plans?active=true");
  const navigate = useNavigate();
  const [dialog, setDialog] = useState({ open: false, member: null });
  const [confirm, setConfirm] = useState(null); // { ids, label }
  const [history, setHistory] = useState(null); // member whose attendance is shown
  const [stateFilter, setStateFilter] = useState("all");
  const stateCounts = members.reduce((acc, m) => {
    const v = memberState(m).value;
    acc[v] = (acc[v] || 0) + 1;
    return acc;
  }, {});
  const shown = stateFilter === "all" ? members : members.filter((m) => memberState(m).value === stateFilter);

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
            <Link component={RouterLink} to={`/dashboard/members/${m._id}`} variant="subtitle2" color="text.primary" underline="hover" noWrap sx={{ display: "block" }}>
              {fullName(m)}
            </Link>
            <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
              Joined {fDate(m.createdAt)}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    { id: "memberCode", label: "Member ID", render: (m) => <Box sx={{ whiteSpace: "nowrap" }}>{m.memberCode || "—"}</Box> },
    { id: "cin", label: "CIN" },
    { id: "phoneNumber", label: "Phone", render: (m) => fPhone(m.phoneNumber), sortable: false },
    {
      id: "membership",
      label: "Membership",
      sortValue: (m) => (m.membership?.expires ? new Date(m.membership.expires).getTime() : 0),
      render: (m) => {
        const label = membershipLabel(m.membership);
        return (
          <Box sx={{ whiteSpace: "nowrap" }}>
            <Label color={label.color}>{label.text}</Label>
            {m.membership?.expires && (
              <Typography variant="caption" display="block" sx={{ color: "text.secondary", mt: 0.25 }}>
                {m.membership.plan ? `${m.membership.plan} · ` : ""}
                {m.membership.active || m.membership.frozen ? "ends" : "ended"} {fDay(m.membership.expires)}
              </Typography>
            )}
          </Box>
        );
      },
    },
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
      id: "status",
      label: "Status",
      // suspended / inactive members first by their status, everyone else by their membership
      sortValue: (m) => memberState(m).label,
      render: (m) => <Label color={memberState(m).color}>{memberState(m).label}</Label>,
    },
  ];

  const canEdit = can("members.edit");
  const canDelete = can("members.delete");
  const newButton = canEdit && (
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
        {!loading && members.length > 0 && (
          <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: "wrap", rowGap: 1 }}>
            {[{ value: "all", label: "All" }, ...MEMBER_STATES].map((st) => {
              const count = st.value === "all" ? members.length : stateCounts[st.value] || 0;
              if (!count && st.value !== "all" && stateFilter !== st.value) return null;
              return (
                <Chip
                  key={st.value}
                  label={`${st.label} (${count})`}
                  color={stateFilter === st.value ? "primary" : "default"}
                  variant={stateFilter === st.value ? "filled" : "outlined"}
                  onClick={() => setStateFilter(st.value)}
                />
              );
            })}
          </Stack>
        )}
        <EntityTable
          columns={columns}
          rows={shown}
          loading={loading}
          defaultOrderBy="name"
          searchPlaceholder="Search by name, member ID, CIN or phone..."
          searchText={(m) => `${fullName(m)} ${m.memberCode || ""} ${m.cin || ""} ${m.phoneNumber || ""} ${m.email || ""}`}
          onDeleteSelected={canDelete ? (ids) => setConfirm({ ids, label: `${ids.length} selected members` }) : undefined}
          renderActions={(m) => (
            <RowMenu
              actions={[
                { label: "Open profile", icon: "eva:person-outline", onClick: () => navigate(`/dashboard/members/${m._id}`) },
                canEdit && { label: "Edit", icon: "eva:edit-fill", onClick: () => setDialog({ open: true, member: m }) },
                { label: "Attendance history", icon: "eva:calendar-outline", onClick: () => setHistory(m) },
                { label: "Membership card", icon: "eva:credit-card-outline", onClick: () => openCard(m) },
                canDelete && {
                  label: "Delete",
                  icon: "eva:trash-2-outline",
                  color: "error",
                  onClick: () => setConfirm({ ids: [m._id], label: fullName(m) }),
                },
              ].filter(Boolean)}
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
        plans={plans}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message, variant, saved) => {
          const created = !dialog.member;
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant: variant || "success" });
          if (created && saved?._id) navigate(`/dashboard/members/${saved._id}`);
          else reload();
        }}
      />
      <AttendanceHistoryDialog open={Boolean(history)} member={history} onClose={() => setHistory(null)} />
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.ids.length > 1 ? "Delete members?" : "Delete member?"}
        message={
          confirm &&
          `This permanently deletes ${confirm.label}, including their memberships, payments, attendance, documents and notifications.`
        }
        onConfirm={() => deleteMembers(confirm.ids)}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
