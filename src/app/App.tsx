import React, { useEffect } from 'react';
import { useAppStore } from '../stores/appStore';
import { useGlobalShortcuts } from '../hooks/useGlobalShortcuts';
import { Shell } from '../components/layout/Shell';

// Pages
import { OnboardingPage } from '../pages/Onboarding';
import { OverviewPage } from '../pages/Overview';
import { DriveAdvisorPage } from '../pages/DriveAdvisor';
import { AnalyzePage } from '../pages/Analyze';
import { ScanProgressPage } from '../pages/ScanProgress';
import { ExplorerPage } from '../pages/Explorer';
import { RecommendationsPage } from '../pages/Recommendations';
import { DuplicatesPage } from '../pages/Duplicates';
import { DeveloperPage } from '../pages/Developer';
import { ApplicationsPage } from '../pages/Applications';
import { SystemHealthPage } from '../pages/SystemHealth';
import { PrivacyPage } from '../pages/Privacy';
import { ReportsPage } from '../pages/Reports';
import { ReviewPlanPage } from '../pages/ReviewPlan';
import { ActionProgressPage } from '../pages/ActionProgress';
import { RecoveryPage } from '../pages/Recovery';
import { SettingsPage } from '../pages/Settings';
import { HelpPage } from '../pages/Help';

export const App: React.FC = () => {
  const { activeView, theme } = useAppStore();
  useGlobalShortcuts();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  if (activeView === 'onboarding') {
    return <OnboardingPage />;
  }

  const renderCurrentView = () => {
    switch (activeView) {
      case 'overview':
        return <OverviewPage />;
      case 'drive_advisor':
        return <DriveAdvisorPage />;
      case 'analyze':
        return <AnalyzePage />;
      case 'scan_progress':
        return <ScanProgressPage />;
      case 'explorer':
        return <ExplorerPage />;
      case 'recommendations':
        return <RecommendationsPage />;
      case 'duplicates':
        return <DuplicatesPage />;
      case 'developer':
        return <DeveloperPage />;
      case 'applications':
        return <ApplicationsPage />;
      case 'system_health':
        return <SystemHealthPage />;
      case 'privacy':
        return <PrivacyPage />;
      case 'reports':
        return <ReportsPage />;
      case 'review_plan':
        return <ReviewPlanPage />;
      case 'action_progress':
        return <ActionProgressPage />;
      case 'recovery':
      case 'history':
        return <RecoveryPage />;
      case 'settings':
        return <SettingsPage />;
      case 'help':
        return <HelpPage />;
      default:
        return <OverviewPage />;
    }
  };

  return <Shell>{renderCurrentView()}</Shell>;
};
