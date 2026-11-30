// ----------------------------------------------------------------------

export default function Paper(theme) {
  return {
    MuiPaper: {
      defaultProps: {
        elevation: 0
      },
      styleOverrides: {
        root: {
          backgroundImage: 'none'
        },
        outlined: {
          borderColor: theme.palette.grey[500_24]
        }
      }
    },
    // menus, dropdowns and popovers: a hairline border so they don't blend into white cards
    MuiPopover: {
      styleOverrides: {
        paper: {
          border: `1px solid ${theme.palette.grey[500_16]}`,
          boxShadow: theme.customShadows.z16
        }
      }
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          boxShadow: theme.customShadows.z24,
          '&.MuiPaper-rounded': { borderRadius: Number(theme.shape.borderRadius) * 2 }
        }
      }
    },
    MuiDialogContent: {
      styleOverrides: {
        dividers: {
          borderTopColor: theme.palette.grey[500_16],
          borderBottomColor: theme.palette.grey[500_16]
        }
      }
    },
    MuiTabs: {
      styleOverrides: {
        root: {
          borderBottom: `1px solid ${theme.palette.grey[500_24]}`
        }
      }
    }
  };
}
