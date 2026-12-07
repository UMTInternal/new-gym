import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
// material
import { styled } from '@mui/material/styles';
//
import DashboardNavbar from './DashboardNavbar';
import DashboardSidebar from './DashboardSidebar';
import ErrorBoundary from '../../components/ErrorBoundary';
import AssistantChat from '../../components/AssistantChat';

// ----------------------------------------------------------------------

const APP_BAR_MOBILE = 64;
const APP_BAR_DESKTOP = 80;

const RootStyle = styled('div')({
  display: 'flex',
  minHeight: '100%',
  overflow: 'hidden',
  backgroundColor: '#F4F7F6'
});

const MainStyle = styled('div')(({ theme }) => ({
  flexGrow: 1,
  overflow: 'auto',
  minHeight: '100%',
  minWidth: 0, // let wide tables scroll inside their card instead of widening the page
  paddingTop: APP_BAR_MOBILE + 16,
  paddingBottom: theme.spacing(10),
  [theme.breakpoints.up('lg')]: {
    paddingTop: APP_BAR_DESKTOP + 16,
    paddingLeft: theme.spacing(2),
    paddingRight: theme.spacing(2)
  }
}));

// ----------------------------------------------------------------------

export default function DashboardLayout() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarExpanded, setDesktopSidebarExpanded] = useState(true);
  const { pathname } = useLocation();

  return (
    <RootStyle>
      <DashboardNavbar
        onOpenSidebar={() => setMobileSidebarOpen(true)}
        sidebarExpanded={desktopSidebarExpanded}
      />
      <DashboardSidebar
        isOpenSidebar={mobileSidebarOpen}
        onCloseSidebar={() => setMobileSidebarOpen(false)}
        isDesktopExpanded={desktopSidebarExpanded}
        onToggleDesktop={() => setDesktopSidebarExpanded((expanded) => !expanded)}
      />
      <MainStyle>
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </MainStyle>
      <AssistantChat />
    </RootStyle>
  );
}
