import PropTypes from "prop-types";
import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Box,
  Button,
  Card,
  Chip,
  Collapse,
  Grid,
  IconButton,
  LinearProgress,
  Link,
  Stack,
  Typography,
} from "@mui/material";
import Label from "../../components/Label";
import RowMenu from "../../components/RowMenu";
import Iconify from "../../components/Iconify";
import EmptyState from "../../components/EmptyState";
import { fullName } from "../../utils/api";
import { categoryLabel, fDay, fDuration, fMoney, isOpenState, stateLabel } from "./membershipUtils";

const ORIGIN = { renewal: "Renewal", upgrade: "Upgrade", downgrade: "Downgrade" };
const ACTION_ICONS = {
  created: "eva:plus-circle-outline",
  renewal: "eva:refresh-outline",
  renewed: "eva:refresh-outline",
  upgrade: "eva:trending-up-outline",
  upgraded: "eva:trending-up-outline",
  downgrade: "eva:trending-down-outline",
  downgraded: "eva:trending-down-outline",
  extended: "eva:calendar-outline",
  frozen: "mdi:snowflake",
  unfrozen: "mdi:snowflake-off",
  cancelled: "eva:close-circle-outline",
  transferred: "eva:swap-outline",
  payment: "eva:credit-card-outline",
  refunded: "eva:undo-outline",
  session: "mdi:dumbbell",
  "session removed": "eva:minus-circle-outline",
  "auto-renew on": "eva:sync-outline",
  "auto-renew off": "eva:slash-outline",
};

function Stat({ label, value, color }) {
  return (
    <Box>
      <Typography variant="caption" sx={{ color: "text.secondary" }}>
        {label}
      </Typography>
      <Typography variant="subtitle2" sx={{ color }}>
        {value}
      </Typography>
    </Box>
  );
}

Stat.propTypes = { label: PropTypes.node, value: PropTypes.node, color: PropTypes.string };

function SessionsBlock({ sub, canEdit, onAction }) {
  const [show, setShow] = useState(false);
  const used = sub.sessionsUsed || 0;
  return (
    <Box sx={{ mt: 2, p: 1.5, borderRadius: 1, bgcolor: "background.neutral" }}>
      <Stack direction="row" alignItems="center" spacing={1.5}>
        <Iconify icon="mdi:dumbbell" width={20} height={20} sx={{ color: "text.secondary" }} />
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="subtitle2">
            {used} of {sub.sessionsTotal} sessions used · {sub.sessionsLeft} left
          </Typography>
          <LinearProgress
            variant="determinate"
            value={Math.min(100, (used / sub.sessionsTotal) * 100)}
            color={sub.sessionsLeft === 0 ? "warning" : "primary"}
            sx={{ mt: 0.75, height: 6, borderRadius: 3 }}
          />
        </Box>
        {used > 0 && (
          <Button size="small" color="inherit" onClick={() => setShow(!show)}>
            {show ? "Hide" : "Sessions"}
          </Button>
        )}
      </Stack>
      <Collapse in={show}>
        <Stack spacing={0.5} sx={{ mt: 1 }}>
          {[...(sub.sessions || [])].reverse().map((s, i) => (
            <Stack key={s._id} direction="row" alignItems="center" spacing={1}>
              <Typography variant="body2" sx={{ minWidth: 28, color: "text.secondary" }}>
                #{used - i}
              </Typography>
              <Typography variant="body2" sx={{ flexGrow: 1 }}>
                {fDay(s.date)}
                {s.trainer ? ` · ${fullName(s.trainer)}` : ""}
                {s.note ? ` · ${s.note}` : ""}
              </Typography>
              {canEdit && (
                <IconButton size="small" aria-label="Remove session" onClick={() => onAction("removeSession", sub, s)}>
                  <Iconify icon="eva:close-outline" width={16} height={16} />
                </IconButton>
              )}
            </Stack>
          ))}
        </Stack>
      </Collapse>
    </Box>
  );
}

SessionsBlock.propTypes = { sub: PropTypes.object.isRequired, canEdit: PropTypes.bool, onAction: PropTypes.func.isRequired };

function MembershipCard({ sub, memberId, perms, onAction }) {
  const [showHistory, setShowHistory] = useState(false);
  const label = stateLabel(sub.state);
  const open = isOpenState(sub.state);
  const closed = ["cancelled", "changed"].includes(sub.state);
  const isHolder = sub.member?._id === memberId;
  const total = new Date(sub.endDate) - new Date(sub.startDate);
  const elapsed = Math.min(Math.max(Date.now() - new Date(sub.startDate), 0), total);
  const progress = total > 0 ? (elapsed / total) * 100 : 0;
  const allowFreeze = sub.planSnapshot?.maxFreezeDays !== 0;
  const hasPendingFreeze = (sub.freezes || []).some((f) => new Date(f.end) > new Date());

  const { sell, record, refund, viewPayments, remove, sessions: logSessions } = perms;
  const isPackage = sub.sessionsTotal > 0;
  const addon = sub.planSnapshot?.grantsAccess === false;
  const actions = [
    logSessions && isPackage && sub.state === "active" && sub.sessionsLeft > 0 && { label: "Log a session", icon: "mdi:dumbbell", onClick: () => onAction("session", sub) },
    viewPayments && { label: "Invoice (PDF)", icon: "eva:file-text-outline", onClick: () => onAction("invoice", sub) },
    record && sub.balance > 0 && !closed && { label: "Record payment", icon: "eva:credit-card-outline", onClick: () => onAction("payment", sub) },
    record && sub.balance > 0 && !closed && { label: "Instalment schedule", icon: "eva:calendar-outline", onClick: () => onAction("instalments", sub) },
    sell && sub.state !== "changed" && { label: "Renew", icon: "eva:refresh-outline", onClick: () => onAction("renew", sub) },
    sell && open && { label: "Upgrade / downgrade", icon: "eva:swap-outline", onClick: () => onAction("change", sub) },
    sell && !closed && { label: "Extend", icon: "eva:calendar-outline", onClick: () => onAction("extend", sub) },
    sell && open && sub.state !== "frozen" && allowFreeze && { label: "Freeze", icon: "mdi:snowflake", onClick: () => onAction("freeze", sub) },
    sell && hasPendingFreeze && !closed && { label: sub.state === "frozen" ? "Unfreeze" : "Cancel planned freeze", icon: "mdi:snowflake-off", onClick: () => onAction("unfreeze", sub) },
    sell && (open || sub.autoRenew) && {
      label: sub.autoRenew ? "Stop automatic renewal" : "Renew automatically",
      icon: sub.autoRenew ? "eva:slash-outline" : "eva:sync-outline",
      onClick: () => onAction("autoRenew", sub),
    },
    sell && open && { label: "Transfer", icon: "eva:person-add-outline", onClick: () => onAction("transfer", sub) },
    sell && open && { label: "Cancel membership", icon: "eva:close-circle-outline", color: "error", onClick: () => onAction("cancel", sub) },
    refund && sub.state === "cancelled" && sub.paid > 0 && { label: "Refund", icon: "eva:undo-outline", color: "error", onClick: () => onAction("refund", sub) },
    remove && { label: "Delete (entered by mistake)", icon: "eva:trash-2-outline", color: "error", onClick: () => onAction("delete", sub) },
  ].filter(Boolean);

  return (
    <Card sx={{ p: 2.5, opacity: closed ? 0.75 : 1 }}>
      <Stack direction="row" alignItems="flex-start" spacing={2}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
            <Typography variant="h6">{sub.planSnapshot?.name || sub.plan?.name}</Typography>
            <Label color={label.color}>{label.text}</Label>
            {ORIGIN[sub.origin] && <Chip size="small" variant="outlined" label={ORIGIN[sub.origin]} />}
            {sub.invoiceNo && (
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                {sub.invoiceNo}
              </Typography>
            )}
            {!isHolder && <Chip size="small" color="info" variant="outlined" label="Shared with this member" />}
            {addon && <Chip size="small" color="warning" variant="outlined" label="Add-on" />}
            {sub.autoRenew && <Chip size="small" color="success" variant="outlined" icon={<Iconify icon="eva:sync-outline" />} label="Renews automatically" />}
          </Stack>
          <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
            {categoryLabel(sub.planSnapshot?.category)} · {fDuration(sub.planSnapshot?.durationValue, sub.planSnapshot?.durationUnit)}
            {sub.sportType?.name ? ` · ${sub.sportType.name}` : ""} · {fDay(sub.startDate)} → {fDay(sub.endDate)}
            {open && sub.state !== "upcoming" ? ` · ${sub.daysLeft} day${sub.daysLeft === 1 ? "" : "s"} left` : ""}
          </Typography>
          {sub.trainer && (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Trainer: {fullName(sub.trainer)}
            </Typography>
          )}
        </Box>
        {actions.length > 0 && <RowMenu actions={actions} label="Membership actions" />}
      </Stack>

      {open && sub.state !== "upcoming" && (
        <LinearProgress
          variant="determinate"
          value={progress}
          color={sub.state === "frozen" ? "info" : "primary"}
          sx={{ mt: 2, height: 6, borderRadius: 3 }}
        />
      )}

      <Grid container spacing={2} sx={{ mt: 0.5 }}>
        <Grid item xs={6} sm={3}>
          <Stat label="Price" value={fMoney(sub.price + (sub.carriedIn || 0))} />
        </Grid>
        <Grid item xs={6} sm={3}>
          <Stat
            label={sub.tax > 0 ? `Discount · ${sub.taxRate}% tax` : "Discount"}
            value={`${sub.discount ? `− ${fMoney(sub.discount)}` : "—"}${sub.tax > 0 ? ` · ${fMoney(sub.tax)}` : ""}`}
          />
        </Grid>
        <Grid item xs={6} sm={3}>
          <Stat label={sub.refunded > 0 ? "Paid (after refund)" : "Paid"} value={sub.refunded > 0 ? `${fMoney(sub.paid)} (−${fMoney(sub.refunded)})` : fMoney(sub.paid)} />
        </Grid>
        <Grid item xs={6} sm={3}>
          <Stat
            label="Balance"
            value={sub.balanceWaived && sub.state !== "changed" ? "Written off" : fMoney(sub.balance)}
            color={sub.balance > 0 ? "warning.dark" : undefined}
          />
        </Grid>
      </Grid>

      {isPackage && <SessionsBlock sub={sub} canEdit={logSessions} onAction={onAction} />}

      {sub.instalments?.length > 0 && (
        <Box sx={{ mt: 2, p: 1.5, borderRadius: 1, bgcolor: "background.neutral" }}>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Instalment schedule ({sub.instalments.length})
          </Typography>
          <Stack spacing={0.75}>
            {sub.instalments.map((inst, idx) => {
              const colorMap = { paid: "success", partial: "info", overdue: "error", pending: "warning" };
              return (
                <Stack key={inst._id || idx} direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="body2">
                    {fDay(inst.dueDate)} · {inst.note || `Instalment #${idx + 1}`}
                  </Typography>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {fMoney(inst.paidAmount || 0)} / {fMoney(inst.amount)}
                    </Typography>
                    <Label color={colorMap[inst.status] || "default"}>{inst.status}</Label>
                  </Stack>
                </Stack>
              );
            })}
          </Stack>
        </Box>
      )}

      {(sub.discountReason || sub.sharedWith?.length > 0 || sub.currentFreeze || sub.cancelReason) && (
        <Stack spacing={0.5} sx={{ mt: 1.5 }}>
          {sub.discountReason && (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Discount: {sub.discountReason}
            </Typography>
          )}
          {sub.sharedWith?.length > 0 && (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {isHolder ? "Also covers: " : "Held by "}
              {(isHolder ? sub.sharedWith : [sub.member]).map((m, i) => (
                <span key={m._id}>
                  {i > 0 && ", "}
                  <Link component={RouterLink} to={`/dashboard/members/${m._id}`}>
                    {fullName(m)}
                  </Link>
                </span>
              ))}
            </Typography>
          )}
          {sub.currentFreeze && (
            <Typography variant="caption" sx={{ color: "info.dark" }}>
              Frozen until {fDay(sub.currentFreeze.end)}
              {sub.currentFreeze.reason ? ` (${sub.currentFreeze.reason})` : ""}
            </Typography>
          )}
          {sub.cancelReason && (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Cancelled: {sub.cancelReason}
            </Typography>
          )}
        </Stack>
      )}

      {sub.history?.length > 0 && (
        <>
          <Button
            size="small"
            color="inherit"
            sx={{ mt: 1, color: "text.secondary" }}
            onClick={() => setShowHistory(!showHistory)}
            endIcon={<Iconify icon={showHistory ? "eva:chevron-up-fill" : "eva:chevron-down-fill"} />}
          >
            History ({sub.history.length})
          </Button>
          <Collapse in={showHistory}>
            <Stack spacing={1} sx={{ mt: 1, pl: 1 }}>
              {[...sub.history].reverse().map((h, i) => (
                <Stack key={i} direction="row" spacing={1.5} alignItems="flex-start">
                  <Iconify icon={ACTION_ICONS[h.action] || "eva:radio-button-on-outline"} width={18} height={18} sx={{ mt: 0.25, color: "text.secondary" }} />
                  <Box>
                    <Typography variant="body2" sx={{ textTransform: "capitalize" }}>
                      {h.action}
                      <Typography component="span" variant="caption" sx={{ color: "text.secondary", ml: 1 }}>
                        {fDay(h.date)}
                      </Typography>
                    </Typography>
                    {h.note && (
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        {h.note}
                      </Typography>
                    )}
                  </Box>
                </Stack>
              ))}
            </Stack>
          </Collapse>
        </>
      )}
    </Card>
  );
}

MembershipCard.propTypes = {
  sub: PropTypes.object.isRequired,
  memberId: PropTypes.string,
  perms: PropTypes.object.isRequired,
  onAction: PropTypes.func.isRequired,
};

export default function MembershipList({ subscriptions, memberId, perms, onAction, onNew }) {
  if (!subscriptions.length) {
    return (
      <Card>
        <EmptyState
          icon="eva:pricetags-outline"
          title="No memberships yet"
          description="Sell this member a plan to start their membership."
          action={
            perms.sell && (
              <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={onNew}>
                New membership
              </Button>
            )
          }
        />
      </Card>
    );
  }
  return (
    <Stack spacing={2}>
      {subscriptions.map((sub) => (
        <MembershipCard key={sub._id} sub={sub} memberId={memberId} perms={perms} onAction={onAction} />
      ))}
    </Stack>
  );
}

MembershipList.propTypes = {
  subscriptions: PropTypes.array.isRequired,
  memberId: PropTypes.string,
  perms: PropTypes.object.isRequired,
  onAction: PropTypes.func.isRequired,
  onNew: PropTypes.func.isRequired,
};
