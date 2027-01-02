import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { toast } from "sonner";

import appCss from "../styles.css?url";
import { supabase } from "@/integrations/supabase/client";
import { Toaster } from "@/components/ui/sonner";

interface NotificationMeta {
  title: string;
  body?: string;
  icon?: string;
  onlyWhenHidden?: boolean;
  /** Optional route path to navigate to when the notification is clicked */
  navigateTo?: string;
}

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: {
      notifyOnSuccess?: NotificationMeta | ((data: unknown) => NotificationMeta);
      notifyOnError?: NotificationMeta | ((error: Error) => NotificationMeta);
    };
  }
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

function triggerBrowserNotification(
  config: NotificationMeta,
  onNavigate?: (to: string) => void,
  isError = false
) {
  if (typeof window === "undefined") return;

  const isHidden = document.visibilityState === "hidden";
  const canBrowserNotify = "Notification" in window && Notification.permission === "granted";

  // If this notification is meant only for background tabs and the user is actively looking at the app, let BackgroundTasks handle in-app UI
  if (config.onlyWhenHidden && !isHidden) return;

  if (canBrowserNotify) {
    const notification = new Notification(config.title, {
      body: config.body,
      icon: config.icon ?? "/favicon.ico",
    });

    notification.onclick = () => {
      window.focus();
      if (config.navigateTo && onNavigate) {
        onNavigate(config.navigateTo);
      }
      notification.close();
    };
    return;
  }

  // Fallback toast only if not restricted to hidden tabs
  if (!config.onlyWhenHidden) {
    const toastFn = isError ? toast.error : toast.success;
    toastFn(config.title, { description: config.body });
  }
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Cognitive KM" },
      {
        name: "description",
        content: "An evidence-grounded workspace that captures, connects and challenges what you know.",
      },
      { name: "author", content: "Cognitive KM" },
      { property: "og:title", content: "Cognitive KM" },
      {
        property: "og:description",
        content: "An evidence-grounded workspace that captures, connects and challenges what you know.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  // Supabase auth listener
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      void router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  // Attach global MutationCache notification handlers
    // Attach global MutationCache notification handlers
  useEffect(() => {
    const mutationCache = queryClient.getMutationCache();
    const prevOnSuccess = mutationCache.config.onSuccess;
    const prevOnError = mutationCache.config.onError;

    const navigate = (to: string) => {
      void router.navigate({ to });
    };

    mutationCache.config.onSuccess = (data, variables, onMutateResult, mutation, context) => {
      prevOnSuccess?.(data, variables, onMutateResult, mutation, context);

      const notifyConfig = mutation.meta?.notifyOnSuccess;
      if (!notifyConfig) return;

      const resolved =
        typeof notifyConfig === "function" ? notifyConfig(data) : notifyConfig;
      triggerBrowserNotification(resolved, navigate, false);
    };

    mutationCache.config.onError = (error, variables, onMutateResult, mutation, context) => {
      prevOnError?.(error, variables, onMutateResult, mutation, context);

      const notifyConfig = mutation.meta?.notifyOnError;
      if (!notifyConfig) return;

      const resolved =
        typeof notifyConfig === "function" ? notifyConfig(error) : notifyConfig;
      triggerBrowserNotification(resolved, navigate, true);
    };

    return () => {
      mutationCache.config.onSuccess = prevOnSuccess;
      mutationCache.config.onError = prevOnError;
    };
  }, [queryClient, router]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster />
    </QueryClientProvider>
  );
}

