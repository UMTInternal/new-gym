import PropTypes from "prop-types";
import { Link as RouterLink } from "react-router-dom";
import { Avatar, Button, Dialog, DialogActions, DialogContent, DialogTitle, Link, Skeleton, Stack, Typography } from "@mui/material";
import EmptyState from "../../components/EmptyState";
import Label from "../../components/Label";
import useApiData from "../../hooks/useApiData";
import { fullName, imageSrc, initials } from "../../utils/api";
import { fDay } from "../memberships/membershipUtils";

function Employees({ id }) {
  const { data, loading, error } = useApiData(`/api/corporates/${id}`, null);
  if (error) return <Typography color="error">{error}</Typography>;
  if (loading || !data) return <Skeleton variant="rectangular" height={160} />;
  if (!data.employees.length)
    return <EmptyState compact icon="eva:people-outline" title="No employees linked yet" description="Pick this company when you add or edit a member." />;
  return (
    <Stack spacing={1.5}>
      {data.employees.map((m) => {
        let state = { color: "default", text: "No membership" };
        if (m.membership.active) state = { color: "success", text: `Active until ${fDay(m.membership.expires)}` };
        else if (m.membership.frozen) state = { color: "info", text: "Frozen" };
        else if (m.membership.expires) state = { color: "error", text: `Expired ${fDay(m.membership.expires)}` };
        return (
          <Stack key={m._id} direction="row" spacing={2} alignItems="center">
            <Avatar src={imageSrc(m.profilePic)} sx={{ width: 36, height: 36 }}>
              {initials(fullName(m))}
            </Avatar>
            <Stack sx={{ flexGrow: 1, minWidth: 0 }}>
              <Link component={RouterLink} to={`/dashboard/members/${m._id}`} underline="hover" color="text.primary" variant="subtitle2" noWrap>
                {fullName(m)}
              </Link>
              <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
                {[m.memberCode, m.employeeId && `Employee ${m.employeeId}`].filter(Boolean).join(" · ")}
              </Typography>
            </Stack>
            <Label color={state.color}>{state.text}</Label>
          </Stack>
        );
      })}
    </Stack>
  );
}

Employees.propTypes = { id: PropTypes.string.isRequired };

export default function EmployeesDialog({ corporate, onClose }) {
  return (
    <Dialog open={Boolean(corporate)} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{corporate ? `${corporate.name}: employees` : ""}</DialogTitle>
      <DialogContent dividers>{corporate && <Employees id={corporate._id} />}</DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

EmployeesDialog.propTypes = { corporate: PropTypes.object, onClose: PropTypes.func.isRequired };
