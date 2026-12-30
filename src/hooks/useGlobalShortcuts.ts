import { useEffect } from 'react';
import { useAppStore } from '../stores/appStore';
import type { AppView } from '../stores/appStore';

export const useGlobalShortcuts = () => {
  const { setActiveView, toggleSidebar } = useAppStore();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMeta = e.ctrlKey || e.metaKey;

      // Ctrl / Cmd + B -> Hide / Show Sidebar
      if (isMeta && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      // Ctrl / Cmd + K -> Analyze / Scope
      if (isMeta && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveView('analyze');
        return;
      }

      // Ctrl / Cmd + 1..9 tab switching
      if (isMeta && e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        const views: AppView[] = [
          'overview',        // 1
          'analyze',         // 2
          'explorer',        // 3
          'recommendations', // 4
          'duplicates',      // 5
          'developer',       // 6
          'applications',    // 7
          'recovery',        // 8
          'settings',        // 9
        ];
        const targetView = views[parseInt(e.key, 10) - 1];
        if (targetView) {
          setActiveView(targetView);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveView, toggleSidebar]);
};
