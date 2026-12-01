import { alpha } from '@mui/material/styles';

// ----------------------------------------------------------------------

export default function Table(theme) {
  return {
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderBottom: `1px solid ${theme.palette.grey[500_16]}`,
          '&:first-of-type:not(.MuiTableCell-paddingCheckbox)': { paddingLeft: theme.spacing(3) },
          '&:last-of-type': { paddingRight: theme.spacing(3) }
        },
        head: {
          ...theme.typography.subtitle2,
          fontSize: 13,
          color: theme.palette.text.secondary,
          backgroundColor: theme.palette.background.neutral,
          borderBottom: `1px solid ${theme.palette.grey[500_24]}`,
          whiteSpace: 'nowrap'
        },
        paddingCheckbox: {
          paddingLeft: theme.spacing(1.5)
        }
      }
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          '&.MuiTableRow-hover:hover': { backgroundColor: alpha(theme.palette.grey[500], 0.04) },
          '&.Mui-selected': {
            backgroundColor: alpha(theme.palette.primary.main, 0.08),
            '&:hover': { backgroundColor: alpha(theme.palette.primary.main, 0.12) }
          },
          // the card edge / pagination border closes the table
          '&:last-of-type > td': { borderBottom: 0 }
        }
      }
    },
    MuiTableSortLabel: {
      styleOverrides: {
        root: {
          '&:hover': { color: theme.palette.text.primary },
          '&.Mui-active': { color: theme.palette.text.primary }
        }
      }
    }
  };
}
