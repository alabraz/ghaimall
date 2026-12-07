import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEFAULT_SITE_CONFIG, type SiteConfig } from '../utils/domainRules.ts';

interface SiteSettingsContextValue {
  siteConfig: SiteConfig;
  refreshSiteConfig: () => Promise<void>;
  visitorKey: string;
}

const SiteSettingsContext = createContext<SiteSettingsContextValue>({
  siteConfig: DEFAULT_SITE_CONFIG,
  refreshSiteConfig: async () => {},
  visitorKey: 'visitor-default',
});

function getOrCreateVisitorKey(): string {
  if (typeof document === 'undefined') return 'visitor-ssr';
  const match = document.cookie.match(/(?:^|;\s*)ghayma_visitor_key=([^;]+)/);
  if (match && match[1]) return decodeURIComponent(match[1]);
  const generated = `ghv_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
  document.cookie = `ghayma_visitor_key=${encodeURIComponent(generated)}; path=/; max-age=31536000; SameSite=Lax`;
  return generated;
}

export const SiteSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [visitorKey] = useState<string>(() => getOrCreateVisitorKey());

  const refreshSiteConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/public/site-settings');
      if (res.ok) {
        const data = await res.json();
        if (data?.siteConfig) {
          setSiteConfig({ ...DEFAULT_SITE_CONFIG, ...data.siteConfig });
        }
      }
    } catch {
      // Keep default site config silently when offline
    }
  }, []);

  useEffect(() => {
    void refreshSiteConfig();
  }, [refreshSiteConfig]);

  return (
    <SiteSettingsContext.Provider value={{ siteConfig, refreshSiteConfig, visitorKey }}>
      {children}
    </SiteSettingsContext.Provider>
  );
};

export function useSiteSettings() {
  return useContext(SiteSettingsContext);
}
