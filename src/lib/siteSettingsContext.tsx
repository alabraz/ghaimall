import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_PWA_CONFIG,
  DEFAULT_SITE_CONFIG,
  type PwaConfig,
  type SiteConfig,
} from '../utils/domainRules.ts';

interface SiteSettingsContextValue {
  siteConfig: SiteConfig;
  pwaConfig: PwaConfig;
  refreshSiteConfig: () => Promise<void>;
  refreshPwaConfig: () => Promise<void>;
  visitorKey: string;
}

const SiteSettingsContext = createContext<SiteSettingsContextValue>({
  siteConfig: DEFAULT_SITE_CONFIG,
  pwaConfig: DEFAULT_PWA_CONFIG,
  refreshSiteConfig: async () => {},
  refreshPwaConfig: async () => {},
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

function applyPwaHeadTags(cfg: PwaConfig) {
  if (typeof document === 'undefined') return;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', cfg.themeColor);
  }
  const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appleTitle) {
    appleTitle.setAttribute('content', cfg.shortName.slice(0, 12));
  }
  const descMeta = document.querySelector('meta[name="description"]');
  if (descMeta && cfg.descriptionAr) {
    descMeta.setAttribute('content', cfg.descriptionAr);
  }
}

export const SiteSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [pwaConfig, setPwaConfig] = useState<PwaConfig>(DEFAULT_PWA_CONFIG);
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

  const refreshPwaConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/public/pwa-settings');
      if (res.ok) {
        const data = await res.json();
        if (data?.pwaConfig) {
          const merged = { ...DEFAULT_PWA_CONFIG, ...data.pwaConfig };
          setPwaConfig(merged);
          applyPwaHeadTags(merged);
        }
      }
    } catch {
      // Keep default PWA config silently when offline
    }
  }, []);

  useEffect(() => {
    void refreshSiteConfig();
    void refreshPwaConfig();
  }, [refreshSiteConfig, refreshPwaConfig]);

  return (
    <SiteSettingsContext.Provider
      value={{ siteConfig, pwaConfig, refreshSiteConfig, refreshPwaConfig, visitorKey }}
    >
      {children}
    </SiteSettingsContext.Provider>
  );
};

export function useSiteSettings() {
  return useContext(SiteSettingsContext);
}
