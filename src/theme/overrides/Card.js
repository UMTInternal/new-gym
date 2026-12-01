import { alpha } from '@mui/material/styles';

// ----------------------------------------------------------------------

export default function Card(theme) {
  return {
    MuiCard: {
      styleOverrides: {
        root: {
          // a crisp hairline border plus a soft shadow so cards stand out from the page
          border: `1px solid ${alpha(theme.palette.grey[500], 0.12)}`,
          boxShadow: `0 12px 32px ${alpha(theme.palette.grey[900], 0.06)}`,
          borderRadius: Number(theme.shape.borderRadius) * 1.25,
          position: 'relative',
          zIndex: 0 // Fix Safari overflow: hidden with border radius
        }
      }
    },
    MuiCardHeader: {
      defaultProps: {
        titleTypographyProps: { variant: 'h6' },
        subheaderTypographyProps: { variant: 'body2' }
      },
      styleOverrides: {
        root: {
          padding: theme.spacing(3, 3, 0)
        }
      }
    },
    MuiCardContent: {
      styleOverrides: {
        root: {
          padding: theme.spacing(3)
        }
      }
    }
  };
}
