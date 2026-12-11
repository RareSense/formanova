import React, { Suspense, useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useParams } from "react-router-dom";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { CreditsProvider } from "@/contexts/CreditsContext";
import { GenerationsContextProvider } from "@/contexts/GenerationsContext";
import { Header } from "@/components/layout/Header";
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { CADGate } from '@/components/CADGate';
import { AdminRouteGuard } from '@/components/AdminRouteGuard';
import { OnboardingRedirectHandler } from '@/components/OnboardingRedirectHandler';
import { PostHogPageView } from '@/components/PostHogPageView';
import { BrandPromptHandler } from '@/components/BrandPromptHandler';
import { ChunkErrorBoundary } from '@/components/ChunkErrorBoundary';
import { RouteErrorBoundary } from '@/components/RouteErrorBoundary';
import { UpdateBanner } from '@/components/UpdateBanner';
import { useVersionPolling } from '@/hooks/use-version-polling';
import { ShopifyReturnHandler } from '@/components/ShopifyReturnHandler';

import { lazyWithRetry } from '@/utils/lazyWithRetry';
import { Loader2 } from "lucide-react";


// Toast providers — deferred since toasts only fire on user interaction
const Toaster = lazyWithRetry(() => import("@/components/ui/toaster").then(m => ({ default: m.Toaster })));
const Sonner = lazyWithRetry(() => import("@/components/ui/sonner").then(m => ({ default: m.Toaster })));

// TooltipProvider is tiny — load eagerly to avoid blank flash on initial render
import { TooltipProvider } from "@/components/ui/tooltip";

// Decorative / non-critical components — lazy-loaded to reduce initial JS payload
const ThemeDecorations = lazyWithRetry(() => import("@/components/ThemeDecorations").then(m => ({ default: m.ThemeDecorations })));
const ScrollProgressIndicator = lazyWithRetry(() => import("@/components/ScrollProgressIndicator").then(m => ({ default: m.ScrollProgressIndicator })));
const FloatingElements = lazyWithRetry(() => import("@/components/FloatingElements").then(m => ({ default: m.FloatingElements })));

/** Renders children only after the browser is idle — keeps decorative elements off the critical path */
function DeferredDecorations({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestIdleCallback(() => setReady(true));
    return () => cancelIdleCallback(id);
  }, []);
  if (!ready) return null;
  return <>{children}</>;
}

// Critical pages loaded eagerly (landing + auth)
import Welcome from "./pages/Welcome";
import Auth from "./pages/Auth";

// Lazy-loaded pages (split into separate chunks)
const Dashboard = lazyWithRetry(() => import("./pages/Dashboard"));
const Tutorial = lazyWithRetry(() => import("./pages/Tutorial"));
const FeedbackRedirect = lazyWithRetry(() => import("./pages/FeedbackRedirect"));
const PhotographyStudioCategories = lazyWithRetry(() => import("./pages/PhotographyStudioCategories"));
const ProductShotCategories = lazyWithRetry(() => import("./pages/ProductShotCategories"));
const UnifiedStudio = lazyWithRetry(() => import("./pages/UnifiedStudio"));
// PRESERVED: Old single-upload studio - uncomment to restore
// const JewelryStudio = lazyWithRetry(() => import("./pages/JewelryStudio"));
// PRESERVED: Batch upload studio - uncomment to restore batch workflow
// const CategoryUploadStudio = lazyWithRetry(() => import("@/components/bulk").then(m => ({ default: m.CategoryUploadStudio })));
const TextToCAD = lazyWithRetry(() => import("./pages/TextToCAD"));
const ImageToCAD = lazyWithRetry(() => import("./pages/ImageToCAD"));
const FixMyCAD = lazyWithRetry(() => import("./pages/FixMyCAD"));
const CADToCatalog = lazyWithRetry(() => import("./pages/CADToCatalog"));
const Generations = lazyWithRetry(() => import("./pages/Generations"));
const Credits = lazyWithRetry(() => import("./pages/Credits"));
const MyShopifyStore = lazyWithRetry(() => import("./pages/MyShopifyStore"));
const BrandDetails = lazyWithRetry(() => import("./pages/BrandDetails"));
const Pricing = lazyWithRetry(() => import("./pages/Pricing"));
const PaymentSuccess = lazyWithRetry(() => import("./pages/PaymentSuccess"));
const PaymentCancel = lazyWithRetry(() => import("./pages/PaymentCancel"));
const ConnectRhino = lazyWithRetry(() => import("./pages/ConnectRhino"));
import { AdminLayout } from './components/admin/AdminLayout';
import { PresetLibraryLayout } from './components/admin/PresetLibraryLayout';
const PromoAdminPage = lazyWithRetry(() => import("./pages/PromoAdminPage"));
const AdminFeedbackPage = lazyWithRetry(() => import("./pages/AdminFeedbackPage"));
const AdminAIFixesPage = lazyWithRetry(() => import("./pages/AdminAIFixesPage"));
const AdminModelsPage = lazyWithRetry(() => import("./pages/AdminModelsPage"));
const AdminInspirationsPage = lazyWithRetry(() => import("./pages/AdminInspirationsPage"));
const AdminGenerationsPage = lazyWithRetry(() => import("./pages/AdminGenerationsPage"));
const AdminRhinoUsersPage = lazyWithRetry(() => import("./pages/AdminRhinoUsersPage"));
const AdminCadQueuePage = lazyWithRetry(() => import("./pages/AdminCadQueuePage"));
const AdminRubyCallsPage = lazyWithRetry(() => import("./pages/AdminRubyCallsPage"));
const AdminRubySurveysPage = lazyWithRetry(() => import("./pages/AdminRubySurveysPage"));
const TalkPage = lazyWithRetry(() => import("./pages/TalkPage"));
const AdminRubyBillingPage = lazyWithRetry(() => import("./pages/AdminRubyBillingPage"));
const AdminBrandsPage = lazyWithRetry(() => import("./pages/AdminBrandsPage"));
const AdminGenerationDetailPage = lazyWithRetry(() => import("./pages/AdminGenerationDetailPage"));
const AdminCadQueueDetailPage = lazyWithRetry(() => import("./pages/AdminCadQueueDetailPage"));
const NotFound = lazyWithRetry(() => import("./pages/NotFound"));
const AIJewelryPhotoshoot = lazyWithRetry(() => import("./pages/AIJewelryPhotoshoot"));
const JewelryLineSheet = lazyWithRetry(() => import("./pages/tools/JewelryLineSheet"));
const ToolsIndex = lazyWithRetry(() => import("./pages/tools/ToolsIndex"));
const JewelryPhotoChecker = lazyWithRetry(() => import("./pages/tools/JewelryPhotoChecker"));
const JewelryCadTechSheet = lazyWithRetry(() => import("./pages/tools/JewelryCadTechSheet"));
const AIJewelryCAD = lazyWithRetry(() => import("./pages/AIJewelryCAD"));
const LinkAccount = lazyWithRetry(() => import("./pages/LinkAccount"));
const RolePicker = lazyWithRetry(() => import("./pages/RolePicker"));
const OnboardingWelcome = lazyWithRetry(() => import("./pages/OnboardingWelcome"));
const DevCadGeneration = import.meta.env.DEV
  ? lazyWithRetry(() => import("./pages/DevCadGeneration"))
  : null;

const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
  </div>
);

// Keyed by the run id so state, locks and dialogs never carry over from one run to the next.
function AdminCadQueueDetailRoute() {
  const { workflowId } = useParams();
  return <AdminCadQueueDetailPage key={workflowId} />;
}

/** Handles post-reload redirect + success toast when returning from a chunk error during generation */
function PostReloadHandler() {
  const navigate = useNavigate();
  useEffect(() => {
    const redirect = sessionStorage.getItem('post_reload_redirect');
    const message = sessionStorage.getItem('post_reload_message');
    if (redirect) {
      sessionStorage.removeItem('post_reload_redirect');
      sessionStorage.removeItem('post_reload_message');
      sessionStorage.removeItem('chunk_reload_attempted');
      navigate(redirect, { replace: true });
      if (message) {
        // Lazy-import toast to avoid adding to critical bundle
        import('@/hooks/use-toast').then(({ toast }) => {
          toast({
            title: 'Welcome back',
            description: message,
            duration: 8000,
          });
        });
      }
    }
  }, [navigate]);
  return null;
}

/* GlobalOnboardingGate removed — guide is now handled inside UnifiedStudio */


/** Version-aware update banner — rendered via portal so Radix Dialog inert does not block it */
function VersionBanner() {
  const { updateAvailable, refresh, dismiss } = useVersionPolling();
  return createPortal(
    <UpdateBanner visible={updateAvailable} onRefresh={refresh} onDismiss={dismiss} />,
    document.body
  );
}

const queryClient = new QueryClient();

const MainApp = () => (
  <HelmetProvider>
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <AuthProvider>
        <CreditsProvider>
        <TooltipProvider>
          {/* Toasters deferred — only needed on user interaction */}
          <DeferredDecorations>
            <Suspense fallback={null}>
              <Toaster />
              <Sonner />
            </Suspense>
          </DeferredDecorations>
          <BrowserRouter>
            <GenerationsContextProvider>
              <PostHogPageView />
              <PostReloadHandler />
              <OnboardingRedirectHandler />
              <ShopifyReturnHandler />
              <BrandPromptHandler />
              <VersionBanner />

              <DeferredDecorations>
                <Suspense fallback={null}>
                  <FloatingElements />
                  <ScrollProgressIndicator />
                  <ThemeDecorations />
                </Suspense>
              </DeferredDecorations>
              <div className="min-h-screen flex flex-col relative z-10">
                <Header />
                <main className="flex-1">
                <RouteErrorBoundary>
                <ChunkErrorBoundary>

                  <Suspense fallback={<PageLoader />}>
                  <Routes>
                  {/* Public routes */}
                  <Route path="/" element={<Welcome />} />
                  <Route path="/feedback" element={<FeedbackRedirect />} />
                  <Route path="/login" element={<Auth />} />
                  <Route path="/oauth-callback" element={<Auth />} />
                  <Route path="/ai-jewelry-photoshoot" element={<AIJewelryPhotoshoot />} />
                  <Route path="/ai-jewelry-cad" element={<AIJewelryCAD />} />
                  {/* Free tools: public, no signup (owner, 2026-11-21). */}
                  <Route path="/tools" element={<ToolsIndex />} />
                  <Route path="/tools/jewelry-line-sheet-generator" element={<JewelryLineSheet />} />
                  <Route path="/tools/amazon-image-checker" element={<JewelryPhotoChecker key="amazon" initialMarket="amazon" />} />
                  <Route path="/tools/etsy-image-resizer" element={<JewelryPhotoChecker key="etsy" initialMarket="etsy" />} />
                  <Route path="/tools/shopify-image-resizer" element={<JewelryPhotoChecker key="shopify" initialMarket="shopify" />} />
                  <Route path="/tools/jewelry-cad-tech-sheet" element={<JewelryCadTechSheet />} />
                  <Route path="/ai-jewelry-photography-comparison" element={<Navigate to="/blog/ai-jewelry-photography-comparison" replace />} />
                  <Route path="/link" element={<LinkAccount />} />
                  {/* Public: logged-out visitors see the packs and sign in to buy. */}
                  <Route path="/pricing" element={<Pricing />} />
                  {/* <Route path="/tutorial" element={<Tutorial />} /> */}{/* hidden for now */}
                  
                  {/* Role picker — one-time "what best describes you?" screen, gated by feature flag */}
                  <Route path="/onboarding" element={<ProtectedRoute><RolePicker /></ProtectedRoute>} />
                  {/* Onboarding welcome — shown once after role selection; contains ToS gate */}
                  <Route path="/onboarding-welcome" element={<ProtectedRoute><OnboardingWelcome /></ProtectedRoute>} />

                  {/* Protected routes - require sign in */}
                  <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                  {/* Ruby survey call from a link (signed in). New first path part: nginx app list needs "talk". */}
                  <Route path="/survey/:token" element={<ProtectedRoute><TalkPage /></ProtectedRoute>} />
                  {/* Owner 2026-12-11: links read /survey/...; /talk/... (first links) keeps working. */}
                  <Route path="/talk/:token" element={<ProtectedRoute><TalkPage /></ProtectedRoute>} />
                  <Route path="/generations" element={<ProtectedRoute><Generations /></ProtectedRoute>} />
                  <Route path="/credits" element={<ProtectedRoute><Credits /></ProtectedRoute>} />
                  <Route path="/my-shopify-store" element={<ProtectedRoute><MyShopifyStore /></ProtectedRoute>} />
                  <Route path="/brand-details" element={<ProtectedRoute><BrandDetails /></ProtectedRoute>} />
                  <Route path="/payment-success" element={<ProtectedRoute><PaymentSuccess /></ProtectedRoute>} />
                  <Route path="/success" element={<ProtectedRoute><PaymentSuccess /></ProtectedRoute>} />
                  <Route path="/cancel" element={<ProtectedRoute><PaymentCancel /></ProtectedRoute>} />
                  <Route path="/connect-rhino" element={<ProtectedRoute><ConnectRhino /></ProtectedRoute>} />
                  {/* Photo Studio and CAD Studio merged into the dashboard; the old entry
                      paths still resolve so saved links and post-payment returns keep working. */}
                  <Route path="/studio" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/studio/categories" element={<ProtectedRoute><PhotographyStudioCategories /></ProtectedRoute>} />
                  <Route path="/studio/product-shot/categories" element={<ProtectedRoute><ProductShotCategories /></ProtectedRoute>} />
                  <Route path="/studio/:type" element={<ProtectedRoute><UnifiedStudio /></ProtectedRoute>} />
                  {/* PRESERVED: Old single-upload route - uncomment to restore */}
                  {/* <Route path="/studio/:type" element={<ProtectedRoute><JewelryStudio /></ProtectedRoute>} /> */}
                  {/* PRESERVED: Batch upload route - uncomment to restore batch workflow */}
                  {/* <Route path="/studio/:type" element={<ProtectedRoute><CategoryUploadStudio /></ProtectedRoute>} /> */}
                  <Route path="/studio-cad" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/text-to-cad" element={<ProtectedRoute><CADGate><TextToCAD key="idea" /></CADGate></ProtectedRoute>} />
                  <Route path="/inspiration-to-cad" element={<ProtectedRoute><CADGate><TextToCAD key="inspiration" variant="inspiration" /></CADGate></ProtectedRoute>} />
                  <Route path="/image-to-cad" element={<ProtectedRoute><CADGate><ImageToCAD /></CADGate></ProtectedRoute>} />
                  <Route path="/image-to-cad/fix/:assetId" element={<ProtectedRoute><CADGate><FixMyCAD /></CADGate></ProtectedRoute>} />
                  <Route path="/cad-to-catalog" element={<ProtectedRoute><CADGate><CADToCatalog /></CADGate></ProtectedRoute>} />
                  
                  {/* Admin routes */}
                  <Route path="/admin" element={<AdminRouteGuard><AdminLayout /></AdminRouteGuard>}>
                    <Route index element={<Navigate to="/admin/promo-codes" replace />} />
                    <Route path="promo-codes" element={<PromoAdminPage />} />
                    <Route path="generations" element={<AdminGenerationsPage />} />
                    <Route path="rhino-users" element={<AdminRhinoUsersPage />} />
                    <Route path="cad-queue" element={<AdminCadQueuePage />} />
                    <Route path="ruby-calls" element={<AdminRubyCallsPage />} />
                    <Route path="ruby-surveys" element={<AdminRubySurveysPage />} />
                    <Route path="ruby-orders" element={<AdminRubyBillingPage />} />
                    <Route path="brands" element={<AdminBrandsPage />} />
                    <Route path="feedback" element={<AdminFeedbackPage />} />
                    <Route path="ai-fixes" element={<AdminAIFixesPage />} />
                    <Route path="preset-library" element={<PresetLibraryLayout />}>
                      <Route index element={<Navigate to="/admin/preset-library/models" replace />} />
                      <Route path="models" element={<AdminModelsPage />} />
                      <Route path="inspirations" element={<AdminInspirationsPage />} />
                    </Route>
                  </Route>
                  <Route path="/admin/generations/:workflowId" element={<AdminRouteGuard><AdminGenerationDetailPage /></AdminRouteGuard>} />
                  <Route path="/admin/cad-queue/:workflowId" element={<AdminRouteGuard><AdminCadQueueDetailRoute /></AdminRouteGuard>} />
                  
                  {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                  <Route path="*" element={<NotFound />} />
                </Routes>
                  </Suspense>
                </ChunkErrorBoundary>
                </RouteErrorBoundary>
                </main>
              </div>
            </GenerationsContextProvider>
          </BrowserRouter>
        </TooltipProvider>
        </CreditsProvider>
      </AuthProvider>
    </ThemeProvider>
  </QueryClientProvider>
  </HelmetProvider>
);

const App = () => {
  // Keep the no-cost UI demo outside every application provider. This prevents
  // auth, credit-balance, generation tracking, and analytics network activity.
  if (import.meta.env.DEV && DevCadGeneration && window.location.pathname === '/dev/cad-generation') {
    return (
      <HelmetProvider>
        <ThemeProvider>
          <Suspense fallback={<PageLoader />}>
            <DevCadGeneration />
          </Suspense>
        </ThemeProvider>
      </HelmetProvider>
    );
  }

  return <MainApp />;
};

export default App;
