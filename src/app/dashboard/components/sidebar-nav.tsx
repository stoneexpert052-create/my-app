'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarContent,
  SidebarFooter,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Home, LayoutGrid, Package, ShoppingCart, LogOut, Settings, KeyRound, Users, PenSquare, Layers, Search, Hammer, Wrench, Building2, FileText, UserCheck, Lightbulb, Scissors, BarChart3, IdCard } from 'lucide-react';
import { Separator } from '@/components/ui/separator';

const navItems = [
  { href: '/dashboard', icon: LayoutGrid, label: 'Dashboard' },
  // Unified hub (Sir's order, 2026-12-06): orders + cutting optimizer +
  // representatives + customer cards in ONE clear arrangement at the top.
  { href: '/dashboard/hub', icon: LayoutGrid, label: 'ہب — سب کچھ ایک جگہ (Unified Hub)', isHub: true },
  { href: '/dashboard/lampshade-studio', icon: Lightbulb, label: '3D Lampshade & Litho Studio (3D لیمپ شیڈ)' },
  { href: '/dashboard/brochure', icon: FileText, label: 'Brochure & Price List (بروشر و ریٹ لسٹ)' },
  { href: '/dashboard/representatives', icon: UserCheck, label: 'Regional Representatives (نمائندے)' },
  { href: '/dashboard/homepage', icon: Home, label: 'Homepage' },
  { href: '/dashboard/renovation', icon: Wrench, label: 'Renovation Rates & Items' },
  { href: '/dashboard/build-your-home', icon: Hammer, label: 'Build Your Home Rates' },
  { href: '/dashboard/partner-companies', icon: Building2, label: 'Marble Partner Logos' },
  { href: '/dashboard/manage-products', icon: Package, label: 'Products' },
  { href: '/dashboard/manage-stock', icon: Layers, label: 'Manage Stock' },
  { href: '/dashboard/searches', icon: Search, label: 'Search Analytics' },
  { href: '/dashboard/visitors', icon: BarChart3, label: 'Visitors & Search Ranking (وزٹر اور رینکنگ)' },
  { href: '/dashboard/customers', icon: IdCard, label: 'کسٹمر کارڈ (Customer Cards)', isCustomer: true },
  { href: '/dashboard/orders', icon: ShoppingCart, label: 'Orders' },
  { href: '/dashboard/service-providers', icon: Users, label: 'Service Providers' },
  { href: '/dashboard/manual-orders', icon: Scissors, label: 'Cutting Optimizer & Manual Orders (کٹنگ آپٹیمائزر و آرڈر)', isOptimizer: true },
  { href: '/dashboard/settings', icon: Settings, label: 'Settings' },
];

export function DashboardSidebarNav() {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  // A simple mapping to handle nested routes for active state
  const getActiveState = (itemHref: string) => {
    if (itemHref === '/dashboard') return pathname === '/dashboard';
    // This makes sure that parent links like '/dashboard/manage-products' are active
    // even on sub-routes like '/dashboard/manage-products/edit/123'
    return pathname.startsWith(itemHref);
  }

  return (
    <>
      <SidebarHeader>
        <div className="flex items-center justify-between">
          <Link href="/" onClick={() => setOpenMobile(false)} className="flex items-center gap-2.5">
            <Icons.logo src="/logo.png" alt="Stone Expert Logo" className="h-8 w-8 rounded-full object-contain shrink-0 shadow-sm" />
            <span className="font-headline text-lg font-bold" style={{ color: '#dfb96c' }}>
              Stone Expert
            </span>
          </Link>
          <div className="hidden md:block">
            <SidebarTrigger />
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarMenu>
          {navItems.map(item => {
            const isBrochure = item.href === '/dashboard/brochure';
            const isStudio = item.href === '/dashboard/lampshade-studio';
            const isOptimizer = (item as any).isOptimizer || item.href === '/dashboard/manual-orders';
            const isHub = (item as any).isHub || item.href === '/dashboard/hub';
            const isCustomer = (item as any).isCustomer || item.href === '/dashboard/customers';
            return (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  asChild
                  isActive={getActiveState(item.href)}
                  tooltip={item.label}
                  className={
                    isHub
                      ? "bg-slate-900 text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 font-bold border border-slate-900 dark:border-amber-500 shadow-xs"
                      : isCustomer
                      ? "bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-300 font-bold border border-amber-500/35 shadow-xs"
                      : isOptimizer
                      ? "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-950 dark:text-emerald-200 font-bold border border-emerald-500/35 shadow-xs"
                      : isStudio 
                      ? "bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-300 font-bold border border-amber-500/35" 
                      : isBrochure 
                      ? "bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 dark:text-amber-300 font-semibold border border-amber-500/30" 
                      : undefined
                  }
                >
                  <Link href={item.href} onClick={() => setOpenMobile(false)} className="flex items-center w-full justify-between">
                    <div className="flex items-center gap-2">
                      <item.icon className={isHub ? "text-white dark:text-slate-950 font-bold" : isCustomer ? "text-amber-600 dark:text-amber-400 font-bold" : isOptimizer ? "text-emerald-600 dark:text-emerald-400 font-bold" : isStudio || isBrochure ? "text-amber-600 dark:text-amber-400 font-bold" : undefined} />
                      <span>{item.label}</span>
                    </div>
                    {isHub ? (
                      <span className="text-[10px] bg-white text-slate-950 dark:bg-slate-950 dark:text-amber-400 font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider shadow-xs">
                        ایک جگہ
                      </span>
                    ) : isCustomer ? (
                      <span className="text-[10px] bg-amber-500 text-white font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider shadow-xs">
                        کارڈ
                      </span>
                    ) : isOptimizer ? (
                      <span className="text-[10px] bg-emerald-600 text-white font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider shadow-xs">
                        PRO
                      </span>
                    ) : isStudio ? (
                      <span className="text-[10px] bg-gradient-to-r from-amber-600 to-amber-500 text-slate-950 font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider shadow-xs">
                        3D STL
                      </span>
                    ) : isBrochure ? (
                      <span className="text-[10px] bg-amber-500 text-white font-bold px-1.5 py-0.2 rounded-full uppercase tracking-wider">
                        NEW
                      </span>
                    ) : null}
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Company Brochure & PDF" className="bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 font-semibold border border-amber-500/25">
              <Link href="/dashboard/brochure" onClick={() => setOpenMobile(false)}>
                <FileText className="text-amber-600 dark:text-amber-400" />
                <span>Brochure & Price List (بروشر و ریٹ لسٹ)</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <Separator className="my-2" />
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Back to Store">
              <Link href="/" onClick={() => setOpenMobile(false)}>
                <Home />
                <span>Back to Store</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </>
  );
}
