import PropTypes from "prop-types";
import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Link, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import EntityTable from "../../components/EntityTable";
import EmptyState from "../../components/EmptyState";
import Label from "../../components/Label";
import useApiData from "../../hooks/useApiData";
import { fullName } from "../../utils/api";
import { ACCESS_RESULTS, REFUSAL_LABELS, fTime, methodLabel } from "./attendanceUtils";

// Audit trail of one day: every entry, exit, refusal, duplicate, unknown card and override
export default function AccessLogPanel({ date, refresh }) {
  const [view, setView] = useState("alerts");
  const { data, loading, error } = useApiData(`/api/attendance/log?from=${date}&to=${date}${view === "alerts" ? "&alerts=true" : ""}&r=${refresh}`);
  const rows = Array.isArray(data) ? data : [];

  const columns = [
    { id: "at", label: "Time", sortValue: (r) => new Date(r.at).getTime(), render: (r) => fTime(r.at) },
    {
      id: "member",
      label: "Member",
      sortValue: (r) => (r.member ? fullName(r.member) : r.memberName || ""),
      render: (r) => {
        if (r.member) {
          return (
            <Link component={RouterLink} to={`/dashboard/members/${r.member._id}`} underline="hover" color="text.primary" variant="subtitle2">
              {fullName(r.member)}
            </Link>
          );
        }
        return (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {r.memberName || (r.credential ? `Unknown card ${r.credential}` : "Unknown")}
          </Typography>
        );
      },
    },
    {
      id: "result",
      label: "What happened",
      render: (r) => {
        const res = ACCESS_RESULTS[r.result] || { label: r.result, color: "default" };
        return (
          <Stack direction="row" spacing={1} alignItems="center">
            <Label color={res.color}>{res.label}</Label>
            {r.code && r.result !== "override" && (
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                {REFUSAL_LABELS[r.code] || r.code}
              </Typography>
            )}
          </Stack>
        );
      },
    },
    {
      id: "where",
      label: "How / where",
      sortValue: (r) => r.deviceName || methodLabel(r.method),
      render: (r) => [methodLabel(r.method), r.deviceName].filter(Boolean).join(" · "),
    },
    {
      id: "reason",
      label: "Details",
      sortable: false,
      render: (r) => (
        <Box sx={{ maxWidth: 360 }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {r.reason || "—"}
          </Typography>
        </Box>
      ),
    },
    { id: "byName", label: "Staff", render: (r) => r.byName || "—" },
  ];

  return (
    <>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <ToggleButtonGroup size="small" exclusive value={view} onChange={(e, v) => v && setView(v)} sx={{ mb: 2 }}>
        <ToggleButton value="alerts">Alerts &amp; overrides</ToggleButton>
        <ToggleButton value="all">Everything</ToggleButton>
      </ToggleButtonGroup>
      <EntityTable
        columns={columns}
        rows={rows}
        loading={loading}
        defaultOrderBy="at"
        defaultOrder="desc"
        searchPlaceholder="Search the access log..."
        searchText={(r) => `${r.member ? fullName(r.member) : r.memberName || ""} ${r.result} ${r.code || ""} ${r.deviceName || ""} ${r.reason || ""} ${r.byName || ""}`}
        emptyState={
          <EmptyState
            icon="eva:shield-outline"
            title={view === "alerts" ? "No alerts on this day" : "Nothing recorded on this day"}
            description={view === "alerts" ? "Refused entries, duplicate scans, unknown cards and overrides show up here." : undefined}
          />
        }
      />
    </>
  );
}

AccessLogPanel.propTypes = { date: PropTypes.string.isRequired, refresh: PropTypes.number };
