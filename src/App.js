import { useEffect, useState, useMemo } from "react";
import { useRoutes } from "react-router-dom";
import { SnackbarProvider } from "notistack";
import AdapterDateFns from "@mui/lab/AdapterDateFns";
import LocalizationProvider from "@mui/lab/LocalizationProvider";
// routes
import Router from "./routes";
// theme
import ThemeConfig from "./theme";
import GlobalStyles from "./theme/globalStyles";
// components
import ScrollToTop from "./components/ScrollToTop";
import { BaseOptionChartStyle } from "./components/charts/BaseOptionChart";
import { UserContext } from "./UserContext";
import { getStoredUser, loadSession, setupApi } from "./utils/api";

// Restore the login token for API calls before anything renders
setupApi();

// ----------------------------------------------------------------------

export default function App() {
  const [user, setUser] = useState({});
  const value = useMemo(() => ({ user, setUser }), [user, setUser]);
  // refresh permissions and gym settings before showing the app to a logged-in user
  const [ready, setReady] = useState(!getStoredUser());

  useEffect(() => {
    if (!ready) loadSession().finally(() => setReady(true));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const routing = useRoutes(Router(getStoredUser()));
  if (!ready) return null;

  return (
    <ThemeConfig>
      <ScrollToTop />
      <GlobalStyles />
      <BaseOptionChartStyle />
      <LocalizationProvider dateAdapter={AdapterDateFns}>
        <SnackbarProvider maxSnack={3} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
          <UserContext.Provider value={value}>{routing}</UserContext.Provider>
        </SnackbarProvider>
      </LocalizationProvider>
    </ThemeConfig>
  );
}
