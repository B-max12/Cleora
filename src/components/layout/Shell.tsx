import React from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { UpdateBanner } from './UpdateBanner';
import { ActivityBar } from './ActivityBar';
import { SelectionBar } from './SelectionBar';

interface ShellProps {
  children: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({ children }) => {
  return (
    <div className="flex h-screen w-screen overflow-hidden app-glass-canvas text-text">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <TopBar />
        <UpdateBanner />
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
        <SelectionBar />
        <ActivityBar />
      </div>
    </div>
  );
};
