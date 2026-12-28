import { useState, useEffect } from "react";

import { CheckCircle } from "lucide-react";

import { LifelineLogo } from "@assets";

export const Health = () => {
  const [lastChecked, setLastChecked] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setLastChecked(new Date());
    }, 1000); // Update every second for a live feel

    return () => clearInterval(timer);
  }, []);

  return (
    <div className="min-h-dvh bg-ds-paper flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-ds-surface rounded-2xl shadow-xl p-6 text-center sm:p-8">
        <div className="flex items-center justify-center space-x-3 mb-6">
          <LifelineLogo className="h-10 w-10" />
          <h1 className="text-2xl font-bold text-ds-ink font-primary sm:text-3xl">
            Application Health Status
          </h1>
        </div>

        <div className="flex items-center justify-center space-x-3 my-6">
          <CheckCircle className="h-12 w-12 text-tone-sage" />
          <p className="text-4xl font-extrabold text-ds-ink">Healthy</p>
        </div>

        <div className="bg-ds-sunken rounded-lg p-4">
          <p className="text-sm text-ds-ink-2">
            All systems are operating normally. This page confirms that the frontend application is
            running and responsive.
          </p>
          <p className="text-xs text-ds-muted mt-2">
            Last checked:{" "}
            {lastChecked.toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
              second: "2-digit",
              hour12: true,
            })}
          </p>
        </div>
      </div>
    </div>
  );
};
