import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Box, Button, Container, Typography } from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import RowMenu from "../components/RowMenu";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import CorporateDialog from "../sections/corporates/CorporateDialog";
import EmployeesDialog from "../sections/corporates/EmployeesDialog";
import useApiData from "../hooks/useApiData";
import { api, can } from "../utils/api";
import { fDay } from "../sections/memberships/membershipUtils";

export default function Corporates() {
  const { enqueueSnackbar } = useSnackbar();
  const canEdit = can("members.edit");
  const { data: companies, loading, error, reload } = useApiData("/api/corporates");
  const [dialog, setDialog] = useState({ open: false, corporate: null });
  const [employees, setEmployees] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const columns = [
    {
      id: "name",
      label: "Company",
      render: (c) => (
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" noWrap>
            {c.name}
          </Typography>
          <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
            {[c.contactPerson, c.phone, c.email].filter(Boolean).join(" · ") || "No contact details"}
          </Typography>
        </Box>
      ),
    },
    { id: "members", label: "Employees", align: "right", render: (c) => `${c.activeMembers} active / ${c.members}` },
    { id: "discountPercent", label: "Discount", align: "right", render: (c) => (c.discountPercent ? `${c.discountPercent}%` : "—") },
    {
      id: "contractEnd",
      label: "Contract",
      sortValue: (c) => (c.contractEnd ? new Date(c.contractEnd).getTime() : Infinity),
      render: (c) => {
        if (!c.contractStart && !c.contractEnd) return "—";
        const ended = c.contractEnd && new Date(c.contractEnd) < new Date();
        return (
          <Typography variant="body2" sx={{ color: ended ? "error.main" : "text.primary" }}>
            {c.contractStart ? fDay(c.contractStart) : "…"} → {c.contractEnd ? fDay(c.contractEnd) : "open"}
          </Typography>
        );
      },
    },
    { id: "isActive", label: "Status", render: (c) => <Label color={c.isActive ? "success" : "default"}>{c.isActive ? "Active" : "Inactive"}</Label> },
  ];

  const newButton = canEdit ? (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setDialog({ open: true, corporate: null })}>
      New company
    </Button>
  ) : null;

  return (
    <Page title="Corporate accounts | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader title="Corporate accounts" subtitle="Companies whose employees train here, with their discount and contract" actions={newButton} />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <EntityTable
          columns={columns}
          rows={companies}
          loading={loading}
          defaultOrderBy="name"
          searchPlaceholder="Search companies..."
          searchText={(c) => `${c.name} ${c.contactPerson || ""} ${c.email || ""} ${c.phone || ""}`}
          renderActions={(c) => (
            <RowMenu
              actions={[
                { label: "Employees", icon: "eva:people-outline", onClick: () => setEmployees(c) },
                ...(canEdit
                  ? [
                      { label: "Edit", icon: "eva:edit-fill", onClick: () => setDialog({ open: true, corporate: c }) },
                      { label: "Delete", icon: "eva:trash-2-outline", color: "error", onClick: () => setConfirm(c) },
                    ]
                  : []),
              ]}
            />
          )}
          emptyState={
            <EmptyState
              icon="eva:briefcase-outline"
              title="No corporate accounts yet"
              description="Add the companies you have deals with, then link their employees from the member form."
              action={newButton}
            />
          }
        />
      </Container>

      <CorporateDialog
        open={dialog.open}
        corporate={dialog.corporate}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message) => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant: "success" });
          reload();
        }}
      />
      <EmployeesDialog corporate={employees} onClose={() => setEmployees(null)} />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete company?"
        message={confirm && `Delete ${confirm.name}? Its ${confirm.members} employees stay members, without the company link.`}
        onConfirm={async () => {
          await Axios.delete(api(`/api/corporates/${confirm._id}`));
          enqueueSnackbar("Company deleted", { variant: "success" });
          reload();
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
