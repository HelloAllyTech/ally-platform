import { Toaster } from "sonner";

import { useColorMode } from "@ally-ui-mono/design-system";
import { ErrorBoundary } from "@components/error-boundary/ErrorBoundary";
import { OrgPickerHost } from "@components/org-picker";
import RouteLayout from "@routes/RouteLayout";

import { BrandingProvider } from "./branding";

const App = () => {
  const { isDark } = useColorMode();
  return (
    <>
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
    </>
  );
};

export default App;
