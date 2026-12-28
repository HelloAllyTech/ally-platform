import { NoResults } from "@assets";
import { FallbackUI } from "@components";

export const AccessDenied = () => (
  <div className="min-h-dvh flex items-center justify-center px-4 bg-ds-paper">
    <FallbackUI
      icon={<NoResults />}
      mainMessage="Access Denied"
      description="You do not have permission to access this page."
      button={{ text: "Go to home", onClick: () => window.location.assign("/") }}
    />
  </div>
);
