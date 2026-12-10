import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { AuthProvider, useAuth } from './lib/authContext.tsx';
import { I18nProvider, useI18n } from './lib/i18n.tsx';
import { SiteSettingsProvider } from './lib/siteSettingsContext.tsx';
import { PublicLayout } from './components/PublicLayout.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { ConsentAndPermissionBanner } from './components/ConsentAndPermissionBanner.tsx';
import { HomePage } from './features/public-site/HomePage.tsx';
import {
  AboutPage,
  ContactPage,
  HowItWorksPage,
  PricingPage,
  ServicesPage,
} from './features/public-site/PublicPages.tsx';
import { TrackOrderPage } from './features/public-site/TrackOrderPage.tsx';
import { BookingPage } from './features/bookings/BookingPage.tsx';
import { LoginPage } from './features/auth/LoginPage.tsx';
import { CustomerPortalPage } from './features/portal/CustomerPortalPage.tsx';
import { AdminLayout } from './features/admin/AdminLayout.tsx';
import { AdminDashboardPage } from './features/admin/AdminDashboardPage.tsx';
import { AdminOrdersPage } from './features/admin/AdminOrdersPage.tsx';
import { AdminDeliveryPage } from './features/admin/AdminDeliveryPage.tsx';
import { AdminBuildingsPage } from './features/admin/AdminBuildingsPage.tsx';
import { AdminCustomersPage } from './features/admin/AdminCustomersPage.tsx';
import { AdminServicesPage } from './features/admin/AdminServicesPage.tsx';
import { AdminFinancePage } from './features/admin/AdminFinancePage.tsx';
import { AdminWhatsAppSettingsPage } from './features/admin/AdminWhatsAppSettingsPage.tsx';
import { AdminWhatsAppInboxPage } from './features/admin/AdminWhatsAppInboxPage.tsx';
import { AdminAppSettingsPage } from './features/admin/AdminAppSettingsPage.tsx';
import { AdminCommunicationMediaPage } from './features/admin/AdminCommunicationMediaPage.tsx';
import { AdminNotificationsPage } from './features/admin/AdminNotificationsPage.tsx';
import { AdminRemindersPage } from './features/admin/AdminRemindersPage.tsx';
import { AdminMediaLibraryPage } from './features/admin/AdminMediaLibraryPage.tsx';
import { AdminUsersPage } from './features/admin/AdminUsersPage.tsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 25_000,
      retry: 1,
    },
  },
});

function FullPageLoader() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-[60vh] items-center justify-center text-sm font-medium text-slate-600">
      {t('جارٍ التحقق من الجلسة والصلاحيات...', 'Verifying session and permissions...')}
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { actor, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!actor) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireStaff({ children }: { children: React.ReactNode }) {
  const { actor, loading, isStaff } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!actor) return <Navigate to="/login" replace />;
  if (!isStaff) return <Navigate to="/portal" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <MotionConfig reducedMotion="user">
          <I18nProvider>
            <SiteSettingsProvider>
              <AuthProvider>
                <BrowserRouter>
                  <AnimatePresence mode="wait">
                    <Routes>
                      {/* Public Website & Customer Portal */}
                      <Route path="/" element={<PublicLayout><HomePage /></PublicLayout>} />
                      <Route path="/about" element={<PublicLayout><AboutPage /></PublicLayout>} />
                      <Route path="/services" element={<PublicLayout><ServicesPage /></PublicLayout>} />
                      <Route path="/pricing" element={<PublicLayout><PricingPage /></PublicLayout>} />
                      <Route path="/how-it-works" element={<PublicLayout><HowItWorksPage /></PublicLayout>} />
                      <Route path="/contact" element={<PublicLayout><ContactPage /></PublicLayout>} />
                      <Route path="/track" element={<PublicLayout><TrackOrderPage /></PublicLayout>} />
                      <Route path="/track/:orderNumber" element={<PublicLayout><TrackOrderPage /></PublicLayout>} />
                      <Route path="/track-order" element={<PublicLayout><TrackOrderPage /></PublicLayout>} />
                      <Route path="/track-order/:orderNumber" element={<PublicLayout><TrackOrderPage /></PublicLayout>} />
                      <Route path="/book" element={<PublicLayout><BookingPage /></PublicLayout>} />
                      <Route path="/login" element={<PublicLayout><LoginPage /></PublicLayout>} />
                      <Route
                        path="/portal"
                        element={
                          <PublicLayout>
                            <RequireAuth>
                              <CustomerPortalPage />
                            </RequireAuth>
                          </PublicLayout>
                        }
                      />

                      {/* Protected Staff & Admin ERP */}
                      <Route
                        path="/admin"
                        element={
                          <RequireStaff>
                            <AdminLayout />
                          </RequireStaff>
                        }
                      >
                        <Route index element={<AdminDashboardPage />} />
                        <Route path="orders" element={<AdminOrdersPage />} />
                        <Route path="delivery" element={<AdminDeliveryPage />} />
                        <Route path="buildings" element={<AdminBuildingsPage />} />
                        <Route path="customers" element={<AdminCustomersPage />} />
                        <Route path="services" element={<AdminServicesPage />} />
                        <Route path="finance" element={<AdminFinancePage />} />
                        <Route path="comm-media" element={<AdminCommunicationMediaPage />} />
                        <Route path="notifications" element={<AdminNotificationsPage />} />
                        <Route path="reminders" element={<AdminRemindersPage />} />
                        <Route path="media-library" element={<AdminMediaLibraryPage />} />
                        <Route path="whatsapp" element={<AdminWhatsAppSettingsPage />} />
                        <Route path="whatsapp-inbox" element={<AdminWhatsAppInboxPage />} />
                        <Route path="app-settings" element={<AdminAppSettingsPage />} />
                        <Route path="users" element={<AdminUsersPage />} />
                      </Route>

                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </AnimatePresence>
                  <OfflineIndicator />
                  <ConsentAndPermissionBanner />
                </BrowserRouter>
              </AuthProvider>
            </SiteSettingsProvider>
          </I18nProvider>
        </MotionConfig>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
