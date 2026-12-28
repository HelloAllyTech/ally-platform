import { Toaster } from "sonner";

import { useColorMode } from "@ally-ui-mono/design-system";
import { AllyThemeProvider } from "@ally-ui-mono/ui-shared";
import { ErrorBoundary } from "@components/error-boundary/ErrorBoundary";
import { OrgPickerHost } from "@components/org-picker";
import RouteLayout from "@routes/RouteLayout";

import { BrandingProvider } from "./branding";

const App = () => {
  const { isDark } = useColorMode();
  return (
    // Single centralised Carbon "White" design-system boundary (serif), shared
    // by every app via @ally-ui-mono/ui-shared. The previous per-user theme
    // switcher (current/claude/carbon) has been removed in favour of one theme.
    <AllyThemeProvider>
      <Toaster
        position="bottom-right"
        theme={isDark ? "dark" : "light"}
        richColors
        closeButton
        toastOptions={{
          classNames: {
            content: "mr-3",
            icon: "hidden",
            warning: "bg-ds-warning-bg border-[0.5px] border-warning-500 text-typography-900",
            closeButton: "absolute top-[50%] left-[93%] !bg-transparent border-none",
          },
        }}
      />
      {/* Paints the signed-in org's (or the sign-in link's) branding over the
          Ally tokens above; see src/branding. Outside the router on purpose. */}
      <BrandingProvider>
        <ErrorBoundary variant="page">
          <RouteLayout />
        </ErrorBoundary>
        {/* Which organisation to sign in to, when an email has accounts in several. */}
        <OrgPickerHost />
      </BrandingProvider>
    </AllyThemeProvider>
  );
};

export default App;
