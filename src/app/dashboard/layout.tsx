'use client';

import { SidebarProvider, Sidebar, SidebarInset } from '@/components/ui/sidebar';
import { DashboardSidebarNav } from './components/sidebar-nav';
import { Toaster } from '@/components/ui/toaster';
import { SidebarTrigger } from '@/components/ui/sidebar';
import Link from 'next/link';
import { Icons } from '@/components/icons';
import { useTheme } from '@/context/theme-context';
import { Button } from '@/components/ui/button';
import { Sun, Moon, Clock, FileText, LogIn, LogOut, Loader2, ShieldAlert } from 'lucide-react';
import { AdminBackground } from '@/components/admin-background';
import { useUser } from '@/firebase/auth/use-user';
import { useAuth } from '@/firebase/provider';
import { signOut } from 'firebase/auth';
import { useState } from 'react';
import { ADMIN_EMAIL, isAdminEmail, signInWithGoogleAdmin } from '@/lib/admin-auth';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading } = useUser();
  const auth = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState('');

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setSignInError('');
    try {
      await signInWithGoogleAdmin();
    } catch (err: any) {
      setSignInError(
        err?.code === 'auth/unauthorized-domain'
          ? 'This domain is not authorized for login. Please add it in Firebase Console.'
          : err?.message || 'Sign-in failed. Please try again.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    if (auth) await signOut(auth);
  };

  // While Firebase Auth is still checking the session, show nothing but a loader —
  // never flash the admin content to a signed-out visitor.
  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Loading Admin Panel…</p>
      </div>
    );
  }

  // Locked: nobody is signed in. Only the admin's Google account opens this panel.
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-lg border bg-card p-6 shadow-sm text-center">
          <Icons.logo src="/logo.png" alt="Stone Expert Logo" className="h-14 w-14 rounded-full object-contain mx-auto" />
          <h1 className="font-headline text-xl font-bold mt-4">Admin Panel</h1>
          <p className="text-sm text-muted-foreground mt-2">
            This panel opens only for the Stone Expert admin. Please sign in with Google.
          </p>
          <Button className="w-full mt-5" onClick={handleGoogleSignIn} disabled={signingIn}>
            {signingIn ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <LogIn className="h-4 w-4 mr-2" />}
            Sign in with Google
          </Button>
          {signInError && (
            <p className="text-xs text-destructive mt-3">{signInError}</p>
          )}
          <p className="text-xs text-muted-foreground mt-4">
            Only {ADMIN_EMAIL} can open the admin panel.
          </p>
        </div>
      </div>
    );
  }

  // Signed in with the wrong account — turn them away, do not show admin content.
  if (!isAdminEmail(user.email)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-lg border bg-card p-6 shadow-sm text-center">
          <ShieldAlert className="h-10 w-10 text-destructive mx-auto" />
          <h1 className="font-headline text-xl font-bold mt-4">Access denied</h1>
          <p className="text-sm text-muted-foreground mt-2">
            You are signed in as {user.email}. This admin panel opens only for {ADMIN_EMAIL}.
          </p>
          <Button className="w-full mt-5" variant="outline" onClick={handleSignOut}>
            <LogOut className="h-4 w-4 mr-2" />
            Sign out
          </Button>
          <Button className="w-full mt-2" onClick={handleGoogleSignIn} disabled={signingIn}>
            {signingIn ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <LogIn className="h-4 w-4 mr-2" />}
            Sign in with a different account
          </Button>
        </div>
      </div>
    );
  }

  return (
    <DashboardShell onSignOut={handleSignOut} userEmail={user.email || ADMIN_EMAIL}>
      {children}
    </DashboardShell>
  );
}

function DashboardShell({
  children,
  onSignOut,
  userEmail,
}: {
  children: React.ReactNode;
  onSignOut: () => void;
  userEmail: string;
}) {
  const { theme, themeMode, toggleTheme, hydrated } = useTheme();

  return (
    <div className="relative min-h-screen bg-transparent">
        <AdminBackground />
        <SidebarProvider>
        <Sidebar className="bg-background/90 backdrop-blur-md border-r">
            <DashboardSidebarNav />
        </Sidebar>
        <SidebarInset className="bg-transparent">
             <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/85 px-4 backdrop-blur-md">
                <div className="flex items-center gap-4 flex-1">
                  <div className="md:hidden">
                      <SidebarTrigger />
                  </div>
                  <div className="flex-1">
                    <div className="hidden md:flex items-center gap-2.5">
                      <SidebarTrigger />
                      <Icons.logo src="/logo.png" alt="Stone Expert Logo" className="h-7 w-7 rounded-full object-contain shrink-0" />
                      <h1 className="font-headline text-xl font-bold">Admin Panel</h1>
                    </div>
                     <Link href="/dashboard" className="flex items-center gap-2 font-headline text-lg font-bold md:hidden">
                          <Icons.logo src="/logo.png" alt="Stone Expert Logo" className="h-7 w-7 rounded-full object-contain shrink-0" />
                          <span>Admin Panel</span>
                     </Link>
                  </div>
                </div>

                {/* Right actions: Brochure Button & Theme Toggle & Sign Out */}
                <div className="flex items-center gap-2">
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="font-semibold text-xs sm:text-sm h-8 sm:h-9 px-2.5 sm:px-3 gap-1.5 shadow-xs hidden sm:flex"
                  >
                    <Link href="/dashboard/brochure">
                      <FileText className="h-4 w-4" />
                      <span>Brochure</span>
                    </Link>
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 sm:h-9 px-2 text-xs"
                    onClick={onSignOut}
                    title={`Signed in as ${userEmail} — click to sign out`}
                  >
                    <LogOut className="h-4 w-4 mr-1.5" />
                    <span className="hidden sm:inline">Sign out</span>
                  </Button>

                  {hydrated && (
                    <>
                      {themeMode === 'auto' && (
                        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border bg-muted text-[11px] text-muted-foreground font-medium animate-pulse" title="Auto Day/Night Mode is Active">
                          <Clock className="h-3.5 w-3.5 animate-spin" style={{ animationDuration: '6s' }} />
                          <span className="hidden sm:inline">Auto Mode</span>
                        </div>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-primary hover:text-primary/80 h-9 w-9"
                        onClick={toggleTheme}
                        title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                      >
                        {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                        <span className="sr-only">Toggle theme</span>
                      </Button>
                    </>
                  )}
                </div>
            </header>
            {children}
        </SidebarInset>
        </SidebarProvider>
        <Toaster />
    </div>
  );
}
