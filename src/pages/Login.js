import { styled } from "@mui/material/styles";
import { Box, Card, Stack, Typography } from "@mui/material";
// components
import Page from "../components/Page";
import Logo from "../components/Logo";
import Iconify from "../components/Iconify";
import { LoginForm } from "../sections/authentication/login";

// ----------------------------------------------------------------------

const RootStyle = styled(Page)(({ theme }) => ({
  minHeight: "100vh",
  display: "flex",
  backgroundColor: theme.palette.background.default,
}));

const HeroStyle = styled(Card)(({ theme }) => ({
  width: "100%",
  maxWidth: 520,
  margin: theme.spacing(2),
  padding: theme.spacing(6, 5, 0),
  display: "flex",
  flexDirection: "column",
  color: theme.palette.common.white,
  background: `linear-gradient(160deg, ${theme.palette.primary.dark} 0%, ${theme.palette.primary.darker} 100%)`,
  border: "none",
  overflow: "hidden",
}));

const FEATURES = [
  { icon: "eva:people-fill", text: "Members, trainers and staff in one place" },
  { icon: "eva:credit-card-fill", text: "Payments, credit and membership renewals" },
  { icon: "eva:calendar-fill", text: "Class schedule and today's sessions" },
  { icon: "eva:pie-chart-2-fill", text: "Revenue and membership insights" },
];

// ----------------------------------------------------------------------

export default function Login() {
  return (
    <RootStyle title="Sign in | Pocket Gym">
      <HeroStyle sx={{ display: { xs: "none", md: "flex" } }}>
        <Typography variant="h3" sx={{ mb: 1.5 }}>
          Run your gym from one place
        </Typography>
        <Typography sx={{ opacity: 0.8, mb: 4 }}>Welcome back! Sign in to manage today&apos;s work.</Typography>
        <Stack spacing={2}>
          {FEATURES.map((feature) => (
            <Stack key={feature.text} direction="row" spacing={1.5} alignItems="center">
              <Box
                sx={{
                  width: 36,
                  height: 36,
                  flexShrink: 0,
                  borderRadius: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  bgcolor: "rgba(255,255,255,0.14)",
                }}
              >
                <Iconify icon={feature.icon} width={20} height={20} />
              </Box>
              <Typography variant="body2">{feature.text}</Typography>
            </Stack>
          ))}
        </Stack>
        <Box sx={{ flexGrow: 1, minHeight: 32 }} />
        <Box
          component="img"
          alt=""
          src="/static/illustrations/1848_SkVNQSBGQU1PIDg2MC00NQ.jpg"
          sx={{ width: "100%", borderRadius: "16px 16px 0 0", display: "block", objectFit: "cover", maxHeight: 300 }}
        />
      </HeroStyle>

      <Box sx={{ flexGrow: 1, display: "flex", alignItems: "center", justifyContent: "center", px: 3, py: 6 }}>
        <Box sx={{ width: "100%", maxWidth: 420 }}>
          <Logo sx={{ height: 48, mb: 5 }} />
          <Typography variant="h4" gutterBottom>
            Sign in
          </Typography>
          <Typography sx={{ color: "text.secondary", mb: 4 }}>Enter your staff account details.</Typography>
          <LoginForm />
          <Typography variant="body2" sx={{ color: "text.secondary", mt: 3, textAlign: "center" }}>
            Need an account? Ask your gym administrator to add you.
          </Typography>
        </Box>
      </Box>
    </RootStyle>
  );
}
