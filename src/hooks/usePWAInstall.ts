import { useEffect, useState } from 'react';
import { detectPwaPlatform, type PwaPlatformKind } from '../utils/domainRules.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [platformInfo, setPlatformInfo] = useState<{
    platform: PwaPlatformKind;
    isIOS: boolean;
    isAndroid: boolean;
    isSafari: boolean;
    requiresHomeScreenForPush: boolean;
  }>({
    platform: 'unsupported',
    isIOS: false,
    isAndroid: false,
    isSafari: false,
    requiresHomeScreenForPush: false,
  });

  useEffect(() => {
    const checkStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    const standalone = checkStandalone();
    setIsInstalled(standalone);
    setPlatformInfo(detectPwaPlatform(window.navigator.userAgent, standalone));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setPlatformInfo(detectPwaPlatform(window.navigator.userAgent, true));
    };

    const mql = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => {
      const nextStandalone = checkStandalone();
      setIsInstalled(nextStandalone);
      setPlatformInfo(detectPwaPlatform(window.navigator.userAgent, nextStandalone));
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    mql.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mql.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setPlatformInfo(detectPwaPlatform(window.navigator.userAgent, true));
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS: platformInfo.isIOS,
    isAndroid: platformInfo.isAndroid,
    isSafari: platformInfo.isSafari,
    platform: platformInfo.platform,
    requiresHomeScreenForPush: platformInfo.requiresHomeScreenForPush,
    install,
  };
}
