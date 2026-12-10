import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  AlarmClock,
  Bell,
  Building2,
  ClipboardList,
  Globe,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Radio,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { BrandMark } from '../../components/BrandMark.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import { hasPermission } from '../../utils/domainRules.ts';

export const AdminLayout: React.FC = () => {
  const { actor, logout } = useAuth();
  const { t, locale, toggleLocale } = useI18n();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const roles = actor?.roles ?? [];

  const navLinks = [
    {
      to: '/admin',
      end: true,
      label: t('لوحة المعلومات', 'Dashboard'),
      icon: LayoutDashboard,
      visible: true,
    },
    {
      to: '/admin/orders',
      label: t('الطلبات والتصوير', 'Orders & Photos'),
      icon: ClipboardList,
      visible:
        hasPermission(roles, 'orders.read') ||
        roles.includes('DELIVERY') ||
        roles.includes('LAUNDRY_OPS'),
    },
    {
      to: '/admin/delivery',
      label: t('الاستلام والتوصيل', 'Pickup & Delivery'),
      icon: Truck,
      visible: hasPermission(roles, 'delivery.read') || roles.includes('DELIVERY'),
    },
    {
      to: '/admin/buildings',
      label: t('مستكشف دار السلام', 'Dar Al-Salam Explorer'),
      icon: Building2,
      visible: hasPermission(roles, 'buildings.read'),
    },
    {
      to: '/admin/customers',
      label: t('العملاء وCRM', 'Customers CRM'),
      icon: Users,
      visible: hasPermission(roles, 'customers.read'),
    },
    {
      to: '/admin/services',
      label: t('الخدمات والتسعير', 'Services & Pricing'),
      icon: Sparkles,
      visible: hasPermission(roles, 'services.read'),
    },
    {
      to: '/admin/media-library',
      label: t('الأصول البصرية وNano Banana', 'Visual Assets Studio'),
      icon: ImageIcon,
      visible: hasPermission(roles, 'services.read'),
    },
    {
      to: '/admin/finance',
      label: t('المالية والمحاسبة', 'Finance & Ledger'),
      icon: Wallet,
      visible: hasPermission(roles, 'finance.read') || hasPermission(roles, 'finance.collect'),
    },
    {
      to: '/admin/notifications',
      label: t('إشعارات العملاء', 'Customer Notifications'),
      icon: Bell,
      visible: hasPermission(roles, 'notifications.read'),
    },
    {
      to: '/admin/reminders',
      label: t('التذكيرات المجدولة', 'Customer Reminders'),
      icon: AlarmClock,
      visible: hasPermission(roles, 'notifications.read'),
    },
    {
      to: '/admin/comm-media',
      label: t('التواصل والوسائط', 'Communication & Media'),
      icon: Radio,
      visible:
        hasPermission(roles, 'media.read') ||
        hasPermission(roles, 'whatsapp.read') ||
        hasPermission(roles, 'notifications.read'),
    },
    {
      to: '/admin/whatsapp-inbox',
      label: t('محادثات WhatsApp', 'WhatsApp Inbox'),
      icon: Inbox,
      visible: hasPermission(roles, 'whatsapp.read'),
    },
    {
      to: '/admin/whatsapp',
      label: t('WhatsApp والإعدادات', 'WhatsApp & Settings'),
      icon: MessageCircle,
      visible: hasPermission(roles, 'whatsapp.read'),
    },
    {
      to: '/admin/app-settings',
      label: t('إعدادات التطبيق PWA', 'App Settings (PWA)'),
      icon: Smartphone,
      visible: hasPermission(roles, 'pwa.manage') || roles.includes('ADMIN'),
    },
    {
      to: '/admin/users',
      label: t('الصلاحيات والتدقيق', 'Users & Audit'),
      icon: ShieldCheck,
      visible: hasPermission(roles, 'users.read'),
    },
  ].filter((item) => item.visible);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white p-4">
      <div>
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <Link to="/" onClick={() => setDrawerOpen(false)}>
            <BrandMark />
          </Link>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="rounded-lg p-1 text-slate-500 lg:hidden"
            aria-label={t('إغلاق', 'Close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5">
          <p className="text-xs font-bold text-slate-900 truncate">{actor?.fullName || '—'}</p>
          <p className="mt-0.5 text-[11px] text-slate-500 truncate">
            {roles.join(' · ')}
          </p>
        </div>

        <nav className="mt-4 space-y-1">
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={toggleLocale}
          className="flex w-full items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Globe className="h-4 w-4 text-blue-600" />
          <span>{locale === 'ar' ? 'English (LTR)' : 'العربية (RTL)'}</span>
        </button>

        <Link
          to="/"
          className="flex w-full items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          {t('الموقع العام', 'Public Site')}
        </Link>

        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>{t('تسجيل الخروج', 'Sign Out')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-e border-slate-200 bg-white lg:block print:hidden">
        <div className="sticky top-0 h-screen overflow-y-auto">{SidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 border-e border-slate-200 bg-white shadow-2xl">{SidebarContent}</div>
          <button
            type="button"
            aria-label={t('إغلاق القائمة', 'Close drawer')}
            className="flex-1 bg-slate-950/40"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur-sm sm:px-6 print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t('فتح القائمة', 'Open menu')}
              className="rounded-xl border border-slate-200 p-2 text-slate-700 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm font-bold text-slate-900">
              {t('نظام إدارة غيمة لوندري — مجمع دار السلام', 'Ghayma Laundry ERP — Dar Al-Salam')}
            </span>
          </div>
          <span className="hidden text-xs text-slate-500 sm:inline">
            {t('مجمع دار السلام — بغداد', 'Dar Al-Salam Complex — Baghdad')}
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
