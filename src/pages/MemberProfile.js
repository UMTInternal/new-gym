import PropTypes from "prop-types";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { differenceInYears } from "date-fns";
import {
  Alert,
  Avatar,
  Box,
  Breadcrumbs,
  Button,
  Card,
  Chip,
  Container,
  Grid,
  Link,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import EntityTable from "../components/EntityTable";
import RowMenu from "../components/RowMenu";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import MemberDialog from "../sections/members/MemberDialog";
import MeasurementsPanel from "../sections/members/MeasurementsPanel";
import DocumentsPanel from "../sections/members/DocumentsPanel";
import MemberLoginCard from "../sections/members/MemberLoginCard";
import AccessCard from "../sections/members/AccessCard";
import NotesPanel from "../sections/members/NotesPanel";
import ConsentPanel from "../sections/members/ConsentPanel";
import MemberNutritionPanel from "../sections/nutrition/MemberNutritionPanel";
import MembershipList from "../sections/memberships/MembershipList";
import MembershipDialog from "../sections/memberships/MembershipDialog";
import MembershipActionDialog from "../sections/memberships/MembershipActionDialog";
import AttendanceHistoryDialog from "../sections/attendance/AttendanceHistoryDialog";
import { fLastVisit, membershipLabel } from "../sections/attendance/attendanceUtils";
import useApiData from "../hooks/useApiData";
import { api, can, errorMessage, fullName, imageSrc, initials, openPdf } from "../utils/api";
import { fPhone } from "../utils/formatNumber";
import { CONSENT_TYPES, CONTACT_CHANNELS, fDay, fMoney, memberStatusLabel, methodLabel } from "../sections/memberships/membershipUtils";

function InfoCard({ title, icon, children, empty }) {
  return (
    <Card sx={{ p: 3, height: "100%" }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
        <Iconify icon={icon} width={20} height={20} sx={{ color: "primary.main" }} />
        <Typography variant="subtitle1">{title}</Typography>
      </Stack>
      {empty ? (
        <Typography variant="body2" sx={{ color: "text.disabled" }}>
          {empty}
        </Typography>
      ) : (
        <Stack spacing={1.25}>{children}</Stack>
      )}
    </Card>
  );
}

InfoCard.propTypes = { title: PropTypes.node, icon: PropTypes.string, children: PropTypes.node, empty: PropTypes.node };

function Info({ label, value }) {
  if (!value) return null;
  return (
    <Stack direction="row" spacing={2}>
      <Typography variant="body2" sx={{ color: "text.secondary", width: 130, flexShrink: 0 }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ wordBreak: "break-word" }}>
        {value}
      </Typography>
    </Stack>
  );
}

Info.propTypes = { label: PropTypes.node, value: PropTypes.node };

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "memberships", label: "Memberships" },
  { value: "payments", label: "Payments" },
  { value: "measurements", label: "Measurements" },
  { value: "nutrition", label: "Nutrition" },
  { value: "documents", label: "Documents" },
  { value: "notes", label: "Notes" },
  { value: "consent", label: "Consent" },
];

export default function MemberProfile() {
  const { id } = useParams();
  const { enqueueSnackbar } = useSnackbar();
  const perms = {
    sell: can("memberships.sell"),
    record: can("payments.record"),
    refund: can("payments.refund"),
    viewPayments: can("payments.view"),
    remove: can("memberships.delete"),
    sessions: can("attendance.manage"),
  };
  const canEdit = can("members.edit");
  const canHealth = can("members.health");
  const canNutrition = can("nutrition.view");
  const tabs = TABS.filter((t) => (t.value !== "payments" || perms.viewPayments) && (t.value !== "nutrition" || canNutrition));
  const { data: nutritionists } = useApiData(canNutrition ? "/api/nutrition/nutritionists" : null, []);
  const [member, setMember] = useState(null);
  const [subs, setSubs] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("overview");
  const [editOpen, setEditOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [membershipDialog, setMembershipDialog] = useState({ open: false, mode: "new", sub: null });
  const [action, setAction] = useState({ open: false, action: null, sub: null });
  const [confirm, setConfirm] = useState(null);
  const { data: plans } = useApiData("/api/plans?active=true");
  const { data: members } = useApiData("/api/members");

  const load = useCallback(async () => {
    setError("");
    try {
      const [m, s, p] = await Promise.all([
        Axios.get(api(`/api/members/${id}`)),
        Axios.get(api(`/api/subscriptions?member=${id}`)),
        perms.viewPayments ? Axios.get(api(`/api/payment?member=${id}`)) : Promise.resolve({ data: [] }),
      ]);
      setMember(m.data);
      setSubs(s.data);
      setPayments(p.data);
    } catch (err) {
      setError(errorMessage(err, "Could not load this member"));
    } finally {
      setLoading(false);
    }
  }, [id, perms.viewPayments]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const openCard = async () => {
    try {
      const response = await Axios.get(api(`/api/members/card/${id}`), { responseType: "blob" });
      window.open(URL.createObjectURL(response.data));
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not generate the membership card"), { variant: "error" });
    }
  };

  const pdf = async (path, what) => {
    try {
      await openPdf(path);
    } catch (err) {
      enqueueSnackbar(errorMessage(err, `Could not open the ${what}`), { variant: "error" });
    }
  };

  const quick = async (request, message) => {
    try {
      await request();
      enqueueSnackbar(message, { variant: "success" });
      load();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const onMembershipAction = async (name, sub, extra) => {
    if (name === "autoRenew") {
      const on = !sub.autoRenew;
      return quick(
        () => Axios.patch(api(`/api/subscriptions/${sub._id}`), { autoRenew: on }),
        on ? "The membership will renew automatically" : "Automatic renewal stopped"
      );
    }
    if (name === "removeSession") {
      return quick(() => Axios.delete(api(`/api/subscriptions/${sub._id}/sessions/${extra._id}`)), "Session removed");
    }
    if (name === "invoice") return pdf(`/api/billing/invoices/${sub._id}/pdf`, "invoice");
    if (["renew", "change"].includes(name)) return setMembershipDialog({ open: true, mode: name, sub });
    if (name === "delete") return setConfirm(sub);
    if (name === "unfreeze") {
      try {
        await Axios.post(api(`/api/subscriptions/${sub._id}/unfreeze`));
        enqueueSnackbar("Membership unfrozen", { variant: "success" });
        load();
      } catch (err) {
        enqueueSnackbar(errorMessage(err), { variant: "error" });
      }
      return undefined;
    }
    return setAction({ open: true, action: name, sub });
  };

  const saved = (message, variant = "success") => {
    enqueueSnackbar(message, { variant });
    load();
  };

  if (loading) {
    return (
      <Page title="Member | Pocket Gym">
        <Container maxWidth="xl">
          <Skeleton variant="rectangular" height={180} sx={{ borderRadius: 2, mb: 3 }} />
          <Skeleton variant="rectangular" height={320} sx={{ borderRadius: 2 }} />
        </Container>
      </Page>
    );
  }

  if (!member) {
    return (
      <Page title="Member | Pocket Gym">
        <Container maxWidth="xl">
          <Alert severity="error" action={<Button component={RouterLink} to="/dashboard/members">Back to members</Button>}>
            {error || "Member not found"}
          </Alert>
        </Container>
      </Page>
    );
  }

  const status = memberStatusLabel(member);
  const ms = membershipLabel(member.membership);
  const balance = subs.filter((s) => s.member?._id === id).reduce((sum, s) => sum + (s.balance || 0), 0);
  const legacyCredit = payments.filter((p) => !p.subscription).reduce((sum, p) => sum + (p.credit || 0), 0);
  const owed = Math.round((balance + legacyCredit) * 100) / 100;
  const em = member.emergencyContact || {};
  const med = member.medical || {};
  const hasMedical = Object.values(med).some(Boolean);
  const comm = member.communication || {};
  let familyNote = "";
  if (!member.familyHead) familyNote = " (primary member)";
  else if (member.familyRelation) familyNote = ` (this member: ${member.familyRelation.toLowerCase()})`;
  // required consents whose latest record is missing or a withdrawal
  const latestConsent = (type) =>
    (member.consents || []).filter((x) => x.type === type).sort((a, b) => new Date(b.date) - new Date(a.date))[0];
  const missingConsents = CONSENT_TYPES.filter((c) => c.required && !latestConsent(c.value)?.granted);

  const paymentColumns = [
    { id: "date", label: "Date", sortValue: (p) => new Date(p.date).getTime(), render: (p) => fDay(p.date) },
    {
      id: "for",
      label: "For",
      sortValue: (p) => p.plan?.name || p.sportType?.name || "",
      render: (p) => p.subscription?.planSnapshot?.name || p.plan?.name || (p.sportType ? `${p.sportType.name} · ${p.months} mo` : "—"),
    },
    { id: "receipt", label: "Receipt", render: (p) => p.receiptNo || "—" },
    { id: "method", label: "Method", render: (p) => methodLabel(p.method) },
    {
      id: "amount",
      label: "Amount",
      align: "right",
      sortValue: (p) => p.amount,
      render: (p) =>
        p.type === "refund" || p.amount < 0 ? (
          <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center">
            <Label color="error">Refund</Label>
            <span>{fMoney(p.amount)}</span>
          </Stack>
        ) : (
          fMoney(p.amount)
        ),
    },
    {
      id: "credit",
      label: "Owed after",
      align: "right",
      render: (p) => (p.credit > 0 ? <Label color="warning">{fMoney(p.credit)}</Label> : "—"),
    },
    { id: "note", label: "Note", sortable: false, render: (p) => p.note || "" },
  ];

  return (
    <Page title={`${fullName(member)} | Pocket Gym`}>
      <Container maxWidth="xl">
        <Breadcrumbs sx={{ mb: 2 }}>
          <Link component={RouterLink} to="/dashboard/members" underline="hover" color="inherit">
            Members
          </Link>
          <Typography color="text.primary">{fullName(member)}</Typography>
        </Breadcrumbs>

        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        {member.status === "blocked" && (
          <Alert severity="error" sx={{ mb: 3 }}>
            This member is suspended{member.blockedReason ? `: ${member.blockedReason}` : ""}. They cannot check in or buy a membership.
          </Alert>
        )}

        <Card sx={{ p: 3, mb: 3 }}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={3} alignItems={{ md: "center" }}>
            <Avatar src={imageSrc(member.profilePic)} sx={{ width: 88, height: 88, fontSize: 32 }}>
              {initials(fullName(member))}
            </Avatar>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
                <Typography variant="h4">{fullName(member)}</Typography>
                <Label color={status.color}>{status.label}</Label>
              </Stack>
              <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
                {[member.memberCode, member.cin && `CIN ${member.cin}`, `Member since ${fDay(member.createdAt)}`]
                  .filter(Boolean)
                  .join(" · ")}
              </Typography>
              <Stack direction="row" spacing={3} sx={{ mt: 2, flexWrap: "wrap", rowGap: 1 }}>
                <Box>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Membership
                  </Typography>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Label color={ms.color}>{ms.text}</Label>
                    {member.membership?.expires && (
                      <Typography variant="body2">
                        {member.membership.plan ? `${member.membership.plan} · ` : ""}
                        {member.membership.active || member.membership.frozen ? "ends" : "ended"} {fDay(member.membership.expires)}
                      </Typography>
                    )}
                  </Stack>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Last visit
                  </Typography>
                  <Typography variant="body2">{fLastVisit(member.lastVisit)}</Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Owes
                  </Typography>
                  <Typography variant="body2" sx={{ color: owed > 0 ? "warning.dark" : "text.primary", fontWeight: owed > 0 ? 600 : 400 }}>
                    {owed > 0 ? fMoney(owed) : "Nothing"}
                  </Typography>
                </Box>
              </Stack>
            </Box>
            <Stack direction={{ xs: "row", md: "column" }} spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
              {perms.sell && (
                <Button
                  variant="contained"
                  startIcon={<Iconify icon="eva:plus-fill" />}
                  disabled={member.status === "blocked"}
                  onClick={() => setMembershipDialog({ open: true, mode: "new", sub: null })}
                >
                  New membership
                </Button>
              )}
              <Stack direction="row" spacing={1}>
                {canEdit && (
                  <Button variant="outlined" color="inherit" startIcon={<Iconify icon="eva:edit-fill" />} onClick={() => setEditOpen(true)}>
                    Edit
                  </Button>
                )}
                <Button variant="outlined" color="inherit" onClick={openCard} aria-label="Membership card">
                  <Iconify icon="eva:credit-card-outline" width={20} height={20} />
                </Button>
                <Button variant="outlined" color="inherit" onClick={() => setHistoryOpen(true)} aria-label="Attendance history">
                  <Iconify icon="eva:calendar-outline" width={20} height={20} />
                </Button>
              </Stack>
            </Stack>
          </Stack>
        </Card>

        <Tabs value={tab} onChange={(e, value) => setTab(value)} sx={{ mb: 3 }} variant="scrollable" allowScrollButtonsMobile>
          {tabs.map(({ value: t, label }) => {
            let count = null;
            if (t === "memberships") count = subs.length;
            if (t === "payments") count = payments.length;
            if (t === "measurements") count = member.measurements?.length || 0;
            if (t === "documents") count = member.documents?.length || 0;
            if (t === "notes") count = member.notes?.length || 0;
            return (
              <Tab
                key={t}
                value={t}
                label={
                  <Stack direction="row" spacing={1} alignItems="center">
                    <span>{label}</span>
                    {count ? <Chip size="small" label={count} sx={{ height: 20 }} /> : null}
                  </Stack>
                }
              />
            );
          })}
        </Tabs>

        {tab === "overview" && (
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <InfoCard title="Personal details" icon="eva:person-outline">
                <Info
                  label="Date of birth"
                  value={member.birthday && `${fDay(member.birthday)} (${differenceInYears(new Date(), new Date(member.birthday))} years)`}
                />
                <Info label="Gender" value={<span style={{ textTransform: "capitalize" }}>{member.gender}</span>} />
                <Info label="Phone" value={fPhone(member.phoneNumber)} />
                <Info label="Email" value={member.email} />
                <Info label="Address" value={member.address} />
              </InfoCard>
            </Grid>
            <Grid item xs={12} md={6}>
              <InfoCard title="Emergency contact" icon="eva:phone-call-outline" empty={!em.name && !em.phone && "No emergency contact recorded."}>
                <Info label="Name" value={em.name} />
                <Info label="Relationship" value={em.relationship} />
                <Info label="Phone" value={em.phone} />
              </InfoCard>
            </Grid>
            {canHealth && (
              <Grid item xs={12} md={6}>
                <InfoCard title="Health information" icon="eva:heart-outline" empty={!hasMedical && "No health information recorded."}>
                  <Info label="Blood group" value={med.bloodGroup} />
                  <Info label="Conditions" value={med.conditions} />
                  <Info label="Allergies" value={med.allergies} />
                  <Info label="Medications" value={med.medications} />
                  <Info label="Injuries" value={med.injuries} />
                  <Info label="Notes" value={med.notes} />
                </InfoCard>
              </Grid>
            )}
            <Grid item xs={12} md={6}>
              <InfoCard
                title="Fitness goals"
                icon="eva:flag-outline"
                empty={!member.fitnessGoals?.length && !member.goalNotes && "No goals recorded."}
              >
                {member.fitnessGoals?.length > 0 && (
                  <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
                    {member.fitnessGoals.map((g) => (
                      <Chip key={g} label={g} color="primary" variant="outlined" size="small" />
                    ))}
                  </Stack>
                )}
                {member.goalNotes && <Typography variant="body2">{member.goalNotes}</Typography>}
              </InfoCard>
            </Grid>
            <Grid item xs={12} md={6}>
              <InfoCard title="Communication preferences" icon="eva:message-circle-outline">
                {comm.doNotContact ? (
                  <Label color="error">Do not contact</Label>
                ) : (
                  <>
                    <Info label="Contact by" value={CONTACT_CHANNELS.filter((c) => comm[c.value] !== false).map((c) => c.label).join(", ") || "No channel allowed"} />
                    <Info
                      label="Messages"
                      value={[comm.reminders !== false && "Reminders", comm.promotions && "Offers & news"].filter(Boolean).join(", ") || "None"}
                    />
                    <Info label="Language" value={comm.language} />
                    <Info label="Best time" value={comm.preferredTime} />
                  </>
                )}
                {missingConsents.length > 0 && (
                  <Typography variant="caption" sx={{ color: "warning.dark" }}>
                    Consent not recorded: {missingConsents.map((c) => c.label).join(", ")}
                  </Typography>
                )}
              </InfoCard>
            </Grid>
            <Grid item xs={12} md={6}>
              <InfoCard
                title="Family & company"
                icon="eva:people-outline"
                empty={!member.family?.length && !member.corporate && "Not linked to a family or a company."}
              >
                {member.corporate && (
                  <Info
                    label="Company"
                    value={[member.corporate.name, member.employeeId && `employee ${member.employeeId}`, member.corporate.discountPercent && `${member.corporate.discountPercent}% discount`]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                )}
                {member.family?.length > 0 && (
                  <Stack spacing={1}>
                    <Typography variant="body2" sx={{ color: "text.secondary" }}>
                      Family{familyNote}
                    </Typography>
                    {member.family.map((f) => (
                      <Stack key={f._id} direction="row" spacing={1.5} alignItems="center">
                        <Avatar src={imageSrc(f.profilePic)} sx={{ width: 28, height: 28, fontSize: 12 }}>
                          {initials(fullName(f))}
                        </Avatar>
                        <Link component={RouterLink} to={`/dashboard/members/${f._id}`} underline="hover" color="text.primary" variant="body2">
                          {fullName(f)}
                        </Link>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>
                          {f.primary ? "Primary member" : f.familyRelation || "Family"}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </InfoCard>
            </Grid>
            <Grid item xs={12} md={6}>
              <InfoCard
                title="Referrals"
                icon="eva:gift-outline"
                empty={!member.referral?.referredBy && !member.referral?.referred?.length && "Not referred by anyone and has not referred anyone yet."}
              >
                {member.referral?.referredBy && (
                  <Typography variant="body2">
                    Referred by{" "}
                    <Link component={RouterLink} to={`/dashboard/members/${member.referral.referredBy._id}`} underline="hover">
                      {fullName(member.referral.referredBy)}
                    </Link>
                  </Typography>
                )}
                {member.referral?.offer && (member.referral.offer.discountPercent > 0 || member.referral.offer.rewardDays > 0) && (
                  <Typography variant="caption" sx={{ color: "success.dark", display: "block" }}>
                    Referral offer on the first membership:
                    {member.referral.offer.discountPercent > 0 ? ` ${member.referral.offer.discountPercent}% off` : ""}
                    {member.referral.offer.rewardDays > 0 ? ` · ${member.referral.offer.rewardDays} free days for the referrer` : ""}
                  </Typography>
                )}
                {member.referral?.referred?.length > 0 && (
                  <Stack spacing={0.75} sx={{ mt: member.referral?.referredBy ? 1.5 : 0 }}>
                    <Typography variant="body2" sx={{ color: "text.secondary" }}>
                      Brought in {member.referral.referred.length} member{member.referral.referred.length === 1 ? "" : "s"}
                    </Typography>
                    {member.referral.referred.map((r) => (
                      <Stack key={r._id} direction="row" spacing={1} alignItems="center">
                        <Link component={RouterLink} to={`/dashboard/members/${r._id}`} underline="hover" color="text.primary" variant="body2">
                          {fullName(r)}
                        </Link>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>
                          joined {fDay(r.createdAt)}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </InfoCard>
            </Grid>
            <Grid item xs={12} md={6}>
              <MemberLoginCard member={member} />
            </Grid>
            <Grid item xs={12} md={6}>
              <AccessCard member={member} onChanged={load} />
            </Grid>
          </Grid>
        )}

        {tab === "memberships" && (
          <MembershipList
            subscriptions={subs}
            memberId={id}
            perms={perms}
            onAction={onMembershipAction}
            onNew={() => setMembershipDialog({ open: true, mode: "new", sub: null })}
          />
        )}

        {tab === "payments" && (
          <EntityTable
            columns={paymentColumns}
            rows={payments}
            defaultOrderBy="date"
            defaultOrder="desc"
            searchPlaceholder="Search payments..."
            searchText={(p) => `${p.plan?.name || ""} ${p.sportType?.name || ""} ${p.note || ""} ${p.method || ""} ${p.receiptNo || ""}`}
            renderActions={(p) => (
              <RowMenu
                actions={[
                  {
                    label: p.amount < 0 ? "Credit note (PDF)" : "Receipt (PDF)",
                    icon: "eva:file-text-outline",
                    onClick: () => pdf(`/api/billing/receipts/${p._id}/pdf`, "receipt"),
                  },
                ]}
              />
            )}
            emptyState={<EmptyState icon="eva:credit-card-outline" title="No payments yet" compact />}
          />
        )}

        {tab === "measurements" && (
          <MeasurementsPanel
            memberId={id}
            measurements={member.measurements}
            onChange={(measurements) => setMember({ ...member, measurements })}
          />
        )}

        {tab === "nutrition" && <MemberNutritionPanel memberId={id} nutritionists={nutritionists} onUpdated={load} />}

        {tab === "notes" && <NotesPanel memberId={id} notes={member.notes} onChange={(notes) => setMember({ ...member, notes })} />}

        {tab === "consent" && <ConsentPanel memberId={id} consents={member.consents} onChange={(consents) => setMember({ ...member, consents })} />}

        {tab === "documents" && (
          <DocumentsPanel memberId={id} documents={member.documents} onChange={(documents) => setMember({ ...member, documents })} />
        )}
      </Container>

      <MemberDialog
        open={editOpen}
        member={member}
        onClose={() => setEditOpen(false)}
        onSaved={(message, variant) => {
          setEditOpen(false);
          saved(message, variant);
        }}
      />
      <MembershipDialog
        open={membershipDialog.open}
        mode={membershipDialog.mode}
        member={member}
        subscription={membershipDialog.sub}
        plans={plans}
        members={members}
        onClose={() => setMembershipDialog({ ...membershipDialog, open: false })}
        onSaved={(message) => {
          setMembershipDialog({ ...membershipDialog, open: false });
          setTab("memberships");
          saved(message);
        }}
      />
      <MembershipActionDialog
        open={action.open}
        action={action.action}
        subscription={action.sub}
        members={members}
        onClose={() => setAction({ ...action, open: false })}
        onSaved={(message) => {
          setAction({ ...action, open: false });
          saved(message);
        }}
      />
      <AttendanceHistoryDialog open={historyOpen} member={member} onClose={() => setHistoryOpen(false)} />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete membership?"
        message={
          confirm &&
          `Delete the ${confirm.planSnapshot?.name} membership (${fDay(confirm.startDate)} → ${fDay(confirm.endDate)}) and its payments? Only do this for a membership entered by mistake.`
        }
        onConfirm={async () => {
          await Axios.delete(api(`/api/subscriptions/${confirm._id}`));
          saved("Membership deleted");
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
