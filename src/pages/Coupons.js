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
import CouponDialog from "../sections/coupons/CouponDialog";
import useApiData from "../hooks/useApiData";
import { api, can, errorMessage } from "../utils/api";
import { fDay, fMoney } from "../sections/memberships/membershipUtils";

// state of a code today: active / scheduled / expired / used up / off
function couponState(c, now = new Date()) {
  if (!c.isActive) return { text: "Off", color: "default" };
  if (c.validFrom && new Date(c.validFrom) > now) return { text: "Scheduled", color: "info" };
  if (c.validTo) {
    const end = new Date(c.validTo);
    end.setHours(23, 59, 59, 999);
    if (end < now) return { text: "Expired", color: "error" };
  }
  if (c.maxUses && c.usedCount >= c.maxUses) return { text: "Used up", color: "warning" };
  return { text: "Active", color: "success" };
}

export default function Coupons() {
  const { enqueueSnackbar } = useSnackbar();
  const canEdit = can("plans.manage");
  const { data: coupons, loading, error, reload } = useApiData("/api/coupons");
  const { data: plans } = useApiData("/api/plans");
  const [dialog, setDialog] = useState({ open: false, coupon: null });
  const [confirm, setConfirm] = useState(null);

  const toggle = async (c) => {
    try {
      await Axios.patch(api(`/api/coupons/${c._id}`), { isActive: !c.isActive });
      enqueueSnackbar(c.isActive ? `${c.code} switched off` : `${c.code} switched on`, { variant: "success" });
      reload();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const columns = [
    {
      id: "code",
      label: "Code",
      render: (c) => (
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" sx={{ fontFamily: "monospace" }} noWrap>
            {c.code}
          </Typography>
          {(c.description || c.newMembersOnly) && (
            <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
              {[c.description, c.newMembersOnly && "first membership only"].filter(Boolean).join(" · ")}
            </Typography>
          )}
        </Box>
      ),
    },
    {
      id: "value",
      label: "Discount",
      align: "right",
      sortValue: (c) => c.value,
      render: (c) => (c.type === "percent" ? `${c.value}%` : fMoney(c.value)),
    },
    {
      id: "plans",
      label: "Plans",
      sortValue: (c) => c.plans?.length || 0,
      render: (c) => (c.plans?.length ? c.plans.map((p) => p.name).join(", ") : "All plans"),
    },
    {
      id: "validTo",
      label: "Valid",
      sortValue: (c) => (c.validTo ? new Date(c.validTo).getTime() : Infinity),
      render: (c) => {
        if (!c.validFrom && !c.validTo) return "Always";
        return `${c.validFrom ? fDay(c.validFrom) : "now"} → ${c.validTo ? fDay(c.validTo) : "no end"}`;
      },
    },
    {
      id: "usedCount",
      label: "Used",
      align: "right",
      render: (c) => `${c.usedCount || 0}${c.maxUses ? ` / ${c.maxUses}` : ""}`,
    },
    {
      id: "state",
      label: "Status",
      sortValue: (c) => couponState(c).text,
      render: (c) => {
        const s = couponState(c);
        return <Label color={s.color}>{s.text}</Label>;
      },
    },
  ];

  const newButton = canEdit ? (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setDialog({ open: true, coupon: null })}>
      New coupon
    </Button>
  ) : null;

  return (
    <Page title="Coupons | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Coupons & offers"
          subtitle="Discount codes for memberships. The referral offer is set in Gym settings."
          actions={newButton}
        />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <EntityTable
          columns={columns}
          rows={coupons}
          loading={loading}
          defaultOrderBy="code"
          searchPlaceholder="Search coupons..."
          searchText={(c) => `${c.code} ${c.description || ""}`}
          renderActions={
            canEdit
              ? (c) => (
                  <RowMenu
                    actions={[
                      { label: "Edit", icon: "eva:edit-fill", onClick: () => setDialog({ open: true, coupon: c }) },
                      {
                        label: c.isActive ? "Switch off" : "Switch on",
                        icon: c.isActive ? "eva:slash-outline" : "eva:checkmark-circle-outline",
                        onClick: () => toggle(c),
                      },
                      { label: "Delete", icon: "eva:trash-2-outline", color: "error", onClick: () => setConfirm(c) },
                    ]}
                  />
                )
              : undefined
          }
          emptyState={
            <EmptyState
              icon="eva:gift-outline"
              title="No coupons yet"
              description="Create a code such as NEWYEAR25 for a percentage or a fixed amount off, limited by dates, uses or plans."
              action={newButton}
            />
          }
        />
      </Container>

      <CouponDialog
        open={dialog.open}
        coupon={dialog.coupon}
        plans={plans}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message) => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant: "success" });
          reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete coupon?"
        message={confirm && `Delete ${confirm.code}? Memberships sold with it keep their discount.`}
        onConfirm={async () => {
          await Axios.delete(api(`/api/coupons/${confirm._id}`));
          enqueueSnackbar("Coupon deleted", { variant: "success" });
          reload();
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
