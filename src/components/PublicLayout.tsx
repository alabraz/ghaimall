import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Archive, Bell, CheckCheck, Globe, Menu, QrCode, X } from 'lucide-react';
import { BrandMark } from './BrandMark.tsx';
import {
  AnimatedDrawer,
  AnimatedModal,
  ToastBanner,
} from './MotionPrimitives.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { QrCodeCanvas } from './QrCodeCanvas.tsx';
import { useI18n } from '../lib/i18n.tsx';
import { useAuth } from '../lib/authContext.tsx';
import { useSiteSettings } from '../lib/siteSettingsContext.tsx';
import { useNotificationsFeed, type FeedNotificationItem } from '../lib/useNotificationsFeed.ts';
import { GHAIMA_EASE } from '../lib/motion.ts';
import {
  formatBaghdadDateTime,
  NOTIFICATION_TYPE_LABELS_AR,
  NOTIFICATION_TYPE_LABELS_EN,
  type NotificationType,
} from '../utils/domainRules.ts';

export const PublicLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t, locale, toggleLocale } = useI18n();
  const { actor, isStaff } = useAuth();
  const { siteConfig } = useSiteSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showMarketingQr, setShowMarketingQr] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);

  const {
    notifications: notifs,
    unreadCount,
    freshToast,
    dismissToast,
    markRead,
    markAllRead,
    archiveNotification,
  } = useNotificationsFeed(false);

  const handleNotificationClick = async (n: FeedNotificationItem) => {
    if (!n.isRead) {
      await markRead(n.id);
    }
    setShowNotifs(false);
    if (n.actionUrl) {
      navigate(n.actionUrl);
    }
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setShowNotifs(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!showNotifs && !showMarketingQr && !mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowNotifs(false);
        setShowMarketingQr(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showNotifs, showMarketingQr, mobileOpen]);

  const portalPath = actor ? (isStaff ? '/admin' : '/portal') : '/login';
  const portalLabel = actor
    ? isStaff
      ? t('لوحة الإدارة', 'Admin ERP')
      : t('حسابي', 'My Portal')
    : t('دخول العميل', 'Sign In');

  const navItems = [
    { to: '/services', label: t('خدماتنا', 'Services') },
    { to: '/pricing', label: t('الأسعار', 'Pricing') },
    { to: '/how-it-works', label: t('طريقة العمل', 'How It Works') },
    { to: '/track-order', label: t('تتبع الطلب', 'Track Order') },
    { to: portalPath, label: portalLabel },
  ];

  const bookingUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/book` : 'https://ghayma.iq/book';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Live In-Site Toast Alert */}
      <ToastBanner
        open={Boolean(freshToast)}
        title={freshToast ? (locale === 'ar' ? freshToast.titleAr : freshToast.titleEn) : ''}
        body={freshToast ? (locale === 'ar' ? freshToast.bodyAr : freshToast.bodyEn) : undefined}
        actionLabel={freshToast?.actionUrl ? t('عرض التفاصيل', 'View details') : undefined}
        onAction={() => {
          if (freshToast) {
            void handleNotificationClick(freshToast);
            dismissToast();
          }
        }}
        onDismiss={dismissToast}
      />

      {/* Strict 3-Zone Top Bar Contract */}
      <header
        className={`sticky top-0 z-40 transition-colors duration-200 ${
          scrolled
            ? 'border-b border-slate-200/80 bg-white/85 backdrop-blur-md'
            : 'border-b border-slate-200/50 bg-white/70 backdrop-blur-sm'
        }`}
      >
        <div className="mx-auto flex h-14 sm:h-16 max-w-6xl items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <Link to="/" className="whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded-lg">
            <BrandMark />
          </Link>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7" aria-label={t('التنقل الرئيسي', 'Main Navigation')}>
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive ? 'text-blue-700' : 'text-slate-600 hover:text-slate-950'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>{item.label}</span>
                    {isActive && (
                      <motion.span
                        layoutId="nav-active-underline"
                        transition={{ duration: 0.2, ease: GHAIMA_EASE }}
                        className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-blue-600"
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: Notification Bell + Primary CTA */}
          <div className="flex items-center gap-2.5 shrink-0 relative">
            <button
              type="button"
              onClick={() => setShowNotifs((v) => !v)}
              aria-label={t('الإشعارات', 'Notifications')}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-blue-600 hover:text-blue-700 transition-colors"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <AnimatedDrawer
              open={showNotifs}
              className="absolute top-12 end-0 z-50 w-84 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 text-xs font-bold text-slate-900">
                <span>
                  {t('مركز الإشعارات', 'Notifications Center')}{' '}
                  {unreadCount > 0 ? `(${unreadCount})` : ''}
                </span>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void markAllRead()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>{t('قراءة الكل', 'Read all')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={t('إغلاق الإشعارات', 'Close alerts')}
                    onClick={() => setShowNotifs(false)}
                    className="rounded-lg p-0.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-2.5 max-h-72 space-y-2 overflow-y-auto">
                {notifs.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    {t('لا توجد إشعارات جديدة حالياً', 'No notifications yet')}
                  </p>
                ) : (
                  notifs.map((n) => {
                    const typeKey = (n.notificationType || 'ORDER_UPDATE') as NotificationType;
                    const typeLabel =
                      locale === 'ar'
                        ? NOTIFICATION_TYPE_LABELS_AR[typeKey] || 'إشعار'
                        : NOTIFICATION_TYPE_LABELS_EN[typeKey] || 'Alert';
                    return (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-2.5 text-xs transition-colors ${
                          n.isRead
                            ? 'border-slate-100 bg-slate-50/70 text-slate-700'
                            : 'border-blue-200 bg-blue-50/60 text-slate-950'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => void handleNotificationClick(n)}
                            className="flex-1 text-start"
                          >
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                              <span className="font-semibold text-blue-700">{typeLabel}</span>
                              {n.priority === 'urgent' && (
                                <span className="font-bold text-rose-600">· {t('عاجل', 'Urgent')}</span>
                              )}
                              {!n.isRead && (
                                <span className="ms-auto h-2 w-2 rounded-full bg-blue-600 shrink-0" />
                              )}
                            </div>
                            <p className="mt-0.5 font-bold text-slate-950">
                              {locale === 'ar' ? n.titleAr : n.titleEn}
                            </p>
                            <p className="mt-0.5 text-slate-600 leading-relaxed line-clamp-2">
                              {locale === 'ar' ? n.bodyAr : n.bodyEn}
                            </p>
                          </button>
                          <button
                            type="button"
                            title={t('أرشفة', 'Archive')}
                            aria-label={t('أرشفة الإشعار', 'Archive notification')}
                            onClick={() => void archiveNotification(n.id)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 shrink-0"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                          {formatBaghdadDateTime(n.createdAt, locale)}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              {actor && !isStaff && (
                <div className="mt-2.5 border-t border-slate-100 pt-2 text-center">
                  <Link
                    to="/portal?tab=notifications"
                    onClick={() => setShowNotifs(false)}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    {t('فتح مركز الإشعارات الكامل وإعدادات التنبيه', 'Open full notifications center & Push settings')}
                  </Link>
                </div>
              )}
            </AnimatedDrawer>

            <Link
              to="/book"
              className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              {t('احجز خدمة', 'Book Service')}
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={t('فتح القائمة', 'Toggle menu')}
              aria-expanded={mobileOpen}
              className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: GHAIMA_EASE }}
              className="md:hidden border-t border-slate-200 bg-white px-4 py-4"
            >
              <nav className="flex flex-col gap-1">
                {[
                  ...navItems,
                  { to: '/about', label: t('من نحن', 'About') },
                  { to: '/contact', label: t('تواصل معنا', 'Contact') },
                ].map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `rounded-xl px-3 py-2.5 text-sm font-medium ${
                        isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-50'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
              </nav>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={toggleLocale}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  <Globe className="h-3.5 w-3.5 text-blue-600" />
                  <span>{locale === 'ar' ? 'English' : 'العربية'}</span>
                </button>
                <PWAInstallButton variant="compact" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1">{children}</main>

      {/* Quiet Architectural Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
            <div className="space-y-3 md:col-span-2">
              <BrandMark />
              <p className="max-w-md text-sm leading-relaxed text-slate-600">
                {locale === 'ar' ? siteConfig.descriptionAr : siteConfig.descriptionEn}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <PWAInstallButton variant="compact" />
                <button
                  type="button"
                  onClick={toggleLocale}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700 transition-colors"
                >
                  <Globe className="h-3.5 w-3.5 text-blue-600" />
                  <span>{locale === 'ar' ? 'English (LTR)' : 'العربية (RTL)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowMarketingQr(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700 transition-colors"
                >
                  <QrCode className="h-3.5 w-3.5 text-blue-600" />
                  <span>{t('رمز الحجز السريع (QR)', 'Booking QR')}</span>
                </button>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900">{t('روابط سريعة', 'Navigation')}</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li><Link to="/about" className="hover:text-blue-700">{t('من نحن', 'About Us')}</Link></li>
                <li><Link to="/services" className="hover:text-blue-700">{t('خدماتنا', 'Services')}</Link></li>
                <li><Link to="/pricing" className="hover:text-blue-700">{t('قائمة الأسعار', 'Pricing')}</Link></li>
                <li><Link to="/book" className="hover:text-blue-700">{t('احجز خدمة', 'Book Now')}</Link></li>
                <li><Link to="/track-order" className="hover:text-blue-700">{t('تتبع الطلب', 'Track Order')}</Link></li>
                <li><Link to="/contact" className="hover:text-blue-700">{t('تواصل معنا', 'Contact')}</Link></li>
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900">{t('الموقع والتشغيل', 'Location & Hours')}</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>{locale === 'ar' ? siteConfig.addressAr : siteConfig.addressEn}</li>
                <li dir="ltr" className="inline-block tabular-nums">{siteConfig.supportPhone}</li>
                <li dir="ltr" className="block text-xs text-slate-500">{siteConfig.supportEmail}</li>
                <li>{locale === 'ar' ? siteConfig.hoursAr : siteConfig.hoursEn}</li>
                <li className="pt-1 text-xs text-slate-400">
                  {t('العملة المعتمدة: الدينار العراقي (IQD)', 'Currency: Iraqi Dinar (IQD)')}
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-2 border-t border-slate-100 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <span>
              © {new Date().getFullYear()} {locale === 'ar' ? siteConfig.brandNameAr : siteConfig.brandNameEn} — {t('جميع الحقوق محفوظة', 'All rights reserved')}
            </span>
            <span>
              {t(`التطوير والإدارة التقنية بواسطة ${siteConfig.techPartner}`, `Engineered Technically by ${siteConfig.techPartner}`)}
            </span>
          </div>
        </div>
      </footer>

      {/* Marketing QR Modal */}
      <AnimatedModal
        open={showMarketingQr}
        onClose={() => setShowMarketingQr(false)}
        title={t('QR الحجز التسويقي — غيمة لوندري', 'Ghayma Quick Booking QR')}
        maxWidthClass="max-w-sm"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <BrandMark compact />
          <QrCodeCanvas value={bookingUrl} size={180} />
          <p className="text-xs text-slate-600">
            {t(
              'امسح الرمز للوصول المباشر إلى صفحة الحجز لمجمع دار السلام',
              'Scan to open direct booking for Dar Al-Salam Complex',
            )}
          </p>
          <p dir="ltr" className="font-mono text-xs text-slate-500 tabular-nums">
            {siteConfig.supportPhone}
          </p>
        </div>
      </AnimatedModal>
    </div>
  );
};
