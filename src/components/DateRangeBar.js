import PropTypes from "prop-types";
import { Stack, TextField, ToggleButton, ToggleButtonGroup } from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import { rangePreset } from "../sections/memberships/membershipUtils";

const PRESETS = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "month", label: "This month" },
  { value: "lastMonth", label: "Last month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Year" },
];

// From / to pickers with quick presets. value: { from: Date, to: Date, preset? }
export default function DateRangeBar({ value, onChange }) {
  return (
    <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }} sx={{ flexWrap: "wrap", rowGap: 1.5 }}>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={value.preset || null}
        onChange={(e, preset) => {
          if (!preset) return;
          const [from, to] = rangePreset(preset);
          onChange({ from, to, preset });
        }}
        sx={{ flexWrap: "wrap", bgcolor: "background.paper", borderRadius: 1 }}
      >
        {PRESETS.map((p) => (
          <ToggleButton key={p.value} value={p.value} sx={{ px: 1.5 }}>
            {p.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Stack direction="row" spacing={1.5}>
        <DatePicker
          label="From"
          value={value.from}
          onChange={(from) => from && !Number.isNaN(from.getTime()) && onChange({ ...value, from, preset: null })}
          renderInput={(params) => (
            <TextField {...params} size="small" sx={{ width: 156, "& .MuiOutlinedInput-root": { bgcolor: "background.paper" } }} />
          )}
        />
        <DatePicker
          label="To"
          value={value.to}
          onChange={(to) => to && !Number.isNaN(to.getTime()) && onChange({ ...value, to, preset: null })}
          renderInput={(params) => (
            <TextField {...params} size="small" sx={{ width: 156, "& .MuiOutlinedInput-root": { bgcolor: "background.paper" } }} />
          )}
        />
      </Stack>
    </Stack>
  );
}

DateRangeBar.propTypes = {
  value: PropTypes.shape({ from: PropTypes.instanceOf(Date), to: PropTypes.instanceOf(Date), preset: PropTypes.string }).isRequired,
  onChange: PropTypes.func.isRequired,
};
