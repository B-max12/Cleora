import React, { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { useAppStore, type AppView } from '../stores/appStore';
import { useGlobalShortcuts } from '../hooks/useGlobalShortcuts';
import type { ScanProgress } from '../lib/ipc/types';
import { Shell } from '../components/layout/Shell';

// Pages
import { OnboardingPage } from '../pages/Onboarding';
import { OverviewPage } from '../pages/Overview';
import { DriveAdvisorPage } from '../pages/DriveAdvisor';
import { CompressorPage } from '../pages/Compressor';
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

const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export const App: React.FC = () => {
  const { activeView, resolvedTheme, setActiveView, setScanProgress } = useAppStore();
  useGlobalShortcuts();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
  }, [resolvedTheme]);

  // Listen to live Rust streaming scan progress & system tray quick-navigation events
  useEffect(() => {
    if (!isTauri) return;
    let unlistenProgress: (() => void) | undefined;
    let unlistenTray: (() => void) | undefined;

    listen<ScanProgress>('scan:progress', (event) => {
      setScanProgress(event.payload);
    })
      .then((fn) => {
        unlistenProgress = fn;
      })
      .catch(() => {});

    listen<string>('tray:navigate', (event) => {
      const target = event.payload as AppView;
      if (target) setActiveView(target);
    })
      .then((fn) => {
        unlistenTray = fn;
      })
      .catch(() => {});

    return () => {
      unlistenProgress?.();
      unlistenTray?.();
    };
  }, [setActiveView, setScanProgress]);

  if (activeView === 'onboarding') {
    return <OnboardingPage />;
  }

  const renderCurrentView = () => {
    switch (activeView) {
      case 'overview':
        return <OverviewPage />;
      case 'drive_advisor':
        return <DriveAdvisorPage />;
      case 'compressor':
        return <CompressorPage />;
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
