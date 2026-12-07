import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Autocomplete, Button, Card, Container, Grid, Link, Skeleton, Stack, Tab, Tabs, TextField, Typography } from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import Iconify from "../components/Iconify";
import Label from "../components/Label";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import DietPlanDialog from "../sections/nutrition/DietPlanDialog";
import ReviewPlanDialog from "../sections/nutrition/ReviewPlanDialog";
import MemberNutritionPanel from "../sections/nutrition/MemberNutritionPanel";
import { PLAN_STATUS, REVIEW_STATUS } from "../sections/nutrition/nutritionUtils";
import useApiData from "../hooks/useApiData";
import { api, can, fullName } from "../utils/api";

export default function Nutrition() {
  const { enqueueSnackbar } = useSnackbar();
  const canManage = can("nutrition.manage");
  const canReview = can("nutrition.review");

  const { data: overview, loading, error, reload } = useApiData("/api/nutrition/overview", null);
  const { data: members } = useApiData("/api/members");
  const [tab, setTab] = useState("review");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [planDialog, setPlanDialog] = useState({ open: false, plan: null });
  const [reviewPlan, setReviewPlan] = useState(null);
  const [deletePlan, setDeletePlan] = useState(null);

  const stats = overview?.stats || {};
  const nutritionists = overview?.nutritionists || [];
  const pendingReview = overview?.pendingReview || [];
  const plans = overview?.plans || [];
  const activeMemberId = selectedMemberId || members?.[0]?._id || "";

  const planColumns = [
    {
      id: "member",
      label: "Member",
      sortValue: (p) => fullName(p.member),
      render: (p) =>
        p.member ? (
          <Link component={RouterLink} to={`/dashboard/members/${p.member._id}`} underline="hover" color="text.primary">
            {fullName(p.member)}
          </Link>
        ) : (
          "—"
        ),
    },
    { id: "title", label: "Meal plan" },
    {
      id: "targets",
      label: "Daily targets",
      sortable: false,
      render: (p) => `${p.targets?.calories || 0} kcal · ${p.targets?.protein || 0}g P`,
    },
    {
      id: "nutritionist",
      label: "Nutritionist",
      sortValue: (p) => p.nutritionist?.username || "",
      render: (p) => p.nutritionist?.username || "Unassigned",
    },
    {
      id: "review",
      label: "Review",
      sortValue: (p) => p.reviewStatus,
      render: (p) => {
        const rv = REVIEW_STATUS[p.reviewStatus] || REVIEW_STATUS.not_needed;
        return (
          <Stack direction="row" spacing={0.5} alignItems="center">
            <Label color={rv.color}>{rv.text}</Label>
            {p.aiGenerated && <Label color="secondary">AI</Label>}
          </Stack>
        );
      },
    },
    {
      id: "status",
      label: "Status",
      sortValue: (p) => p.status,
      render: (p) => {
        const st = PLAN_STATUS[p.status] || PLAN_STATUS.draft;
        return <Label color={st.color}>{st.text}</Label>;
      },
    },
  ];

  return (
    <Page title="Diet & Nutrition | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Diet & Nutrition"
          subtitle="Meal plans, calorie & protein tracking, nutritionist assignment, and qualified AI plan review"
          actions={
            canManage && (
              <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setPlanDialog({ open: true, plan: null })}>
                New meal plan
              </Button>
            )
          }
        />

        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        <Grid container spacing={3} sx={{ mb: 3 }}>
          <Grid item xs={6} md={3}>
            <StatCard loading={loading} icon="mdi:silverware-fork-knife" label="Active meal plans" value={stats.activePlans ?? 0} />
          </Grid>
          <Grid item xs={6} md={3}>
            <StatCard
              loading={loading}
              color={stats.pendingReviews ? "warning" : "success"}
              icon="mdi:clipboard-check-outline"
              label="Pending professional review"
              value={stats.pendingReviews ?? 0}
              caption={`${stats.aiPendingReviews ?? 0} AI-generated`}
            />
          </Grid>
          <Grid item xs={6} md={3}>
            <StatCard
              loading={loading}
              color="info"
              icon="eva:people-fill"
              label="Members with active plan"
              value={stats.membersWithActivePlan ?? 0}
              caption={`of ${stats.totalActiveMembers ?? 0} active members`}
            />
          </Grid>
          <Grid item xs={6} md={3}>
            <StatCard loading={loading} color="secondary" icon="mdi:doctor" label="Qualified nutritionists" value={nutritionists.length} />
          </Grid>
        </Grid>

        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 3 }}>
          <Tab value="review" label={`Review queue (${pendingReview.length})`} />
          <Tab value="plans" label={`All meal plans (${plans.length})`} />
          <Tab value="member" label="Member workspace" />
        </Tabs>

        {loading ? (
          <Skeleton variant="rectangular" height={320} sx={{ borderRadius: 2 }} />
        ) : (
          <>
            {tab === "review" && (
              <Card sx={{ p: 2 }}>
                <Alert severity="info" sx={{ mb: 2 }}>
                  All AI-generated meal suggestions and draft plans submitted for sign-off appear here and require approval by a qualified professional (<code>nutrition.review</code>) before activation.
                </Alert>
                <EntityTable
                  columns={planColumns}
                  rows={pendingReview}
                  searchPlaceholder="Search pending plans..."
                  searchText={(p) => `${p.title} ${fullName(p.member)} ${p.goal || ""}`}
                  renderActions={(p) => (
                    <Stack direction="row" spacing={1} justifyContent="flex-end">
                      {canReview && (
                        <Button size="small" variant="contained" color="warning" onClick={() => setReviewPlan(p)}>
                          Review
                        </Button>
                      )}
                      {canManage && (
                        <Button size="small" variant="outlined" color="inherit" onClick={() => setPlanDialog({ open: true, plan: p })}>
                          Edit
                        </Button>
                      )}
                    </Stack>
                  )}
                  emptyState={<EmptyState icon="eva:checkmark-circle-2-outline" title="No plans awaiting review" description="AI-generated meal suggestions will appear here for qualified sign-off." compact />}
                />
              </Card>
            )}

            {tab === "plans" && (
              <Card sx={{ p: 2 }}>
                <EntityTable
                  columns={planColumns}
                  rows={plans}
                  searchPlaceholder="Search meal plans or members..."
                  searchText={(p) => `${p.title} ${fullName(p.member)} ${p.goal || ""} ${p.nutritionist?.username || ""}`}
                  renderActions={(p) => (
                    <Stack direction="row" spacing={1} justifyContent="flex-end">
                      {p.reviewStatus === "pending" && canReview && (
                        <Button size="small" variant="contained" color="warning" onClick={() => setReviewPlan(p)}>
                          Review
                        </Button>
                      )}
                      {canManage && (
                        <>
                          <Button size="small" variant="outlined" color="inherit" onClick={() => setPlanDialog({ open: true, plan: p })}>
                            Edit
                          </Button>
                          <Button size="small" color="error" onClick={() => setDeletePlan(p)}>
                            Delete
                          </Button>
                        </>
                      )}
                    </Stack>
                  )}
                  emptyState={<EmptyState icon="mdi:food-apple-outline" title="No meal plans yet" description="Create a custom meal plan or generate an AI draft." compact />}
                />
              </Card>
            )}

            {tab === "member" && (
              <Stack spacing={3}>
                <Card sx={{ p: 2.5 }}>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }}>
                    <Typography variant="subtitle1">Member nutrition profile:</Typography>
                    <Autocomplete
                      size="small"
                      sx={{ minWidth: 300 }}
                      options={members}
                      value={members.find((m) => m._id === activeMemberId) || null}
                      onChange={(e, m) => m && setSelectedMemberId(m._id)}
                      getOptionLabel={(m) => `${fullName(m)}${m.memberCode ? ` · ${m.memberCode}` : ""}`}
                      isOptionEqualToValue={(a, b) => a._id === b._id}
                      renderInput={(params) => <TextField {...params} label="Choose member" />}
                    />
                  </Stack>
                </Card>
                {activeMemberId ? (
                  <MemberNutritionPanel memberId={activeMemberId} nutritionists={nutritionists} onUpdated={reload} />
                ) : (
                  <Card>
                    <EmptyState icon="eva:people-outline" title="No members yet" description="Add members first to manage diet plans." />
                  </Card>
                )}
              </Stack>
            )}
          </>
        )}
      </Container>

      <DietPlanDialog
        open={planDialog.open}
        plan={planDialog.plan}
        members={members}
        nutritionists={nutritionists}
        onClose={() => setPlanDialog({ open: false, plan: null })}
        onSaved={(msg) => {
          setPlanDialog({ open: false, plan: null });
          enqueueSnackbar(msg, { variant: "success" });
          reload();
        }}
      />

      <ReviewPlanDialog
        open={Boolean(reviewPlan)}
        plan={reviewPlan}
        onClose={() => setReviewPlan(null)}
        onReviewed={(msg) => {
          setReviewPlan(null);
          enqueueSnackbar(msg, { variant: "success" });
          reload();
        }}
      />

      <ConfirmDialog
        open={Boolean(deletePlan)}
        title="Delete meal plan?"
        message={deletePlan && `Delete "${deletePlan.title}"?`}
        confirmLabel="Delete"
        onConfirm={async () => {
          await Axios.delete(api(`/api/nutrition/plans/${deletePlan._id}`));
          enqueueSnackbar("Meal plan deleted", { variant: "success" });
          reload();
        }}
        onClose={() => setDeletePlan(null)}
      />
    </Page>
  );
}
