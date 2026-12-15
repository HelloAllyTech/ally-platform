import type { OrgSelectionRequired, SignInResponse, VerifyOTPResponse } from "@types";

/**
 * One email may hold an Ally account in several organisations
 * (ally-be docs/multi-org-login.md). A sign-in then answers with the
 * organisations instead of tokens; `resolveSignIn` asks the person which one
 * (OrgPickerHost, mounted once in App) and gives back that account's tokens,
 * or null when they close the picker or it fails.
 */

export interface PendingOrgSelection extends OrgSelectionRequired {
  resolve: (tokens: VerifyOTPResponse | null) => void;
}

type Picker = (pending: PendingOrgSelection) => void;
let picker: Picker | null = null;

/** OrgPickerHost registers itself; returns the unregister. */
export const registerOrgPicker = (next: Picker): (() => void) => {
  picker = next;
  return () => {
    if (picker === next) picker = null;
  };
};

export const isOrgSelection = (data: unknown): data is OrgSelectionRequired =>
  !!data && (data as OrgSelectionRequired).requiresOrgSelection === true;

/** Tokens for the sign-in: straight away, or once an organisation is picked. */
export const resolveSignIn = (data: SignInResponse): Promise<VerifyOTPResponse | null> => {
  if (!isOrgSelection(data)) return Promise.resolve(data);
  if (!picker) return Promise.resolve(null);
  const show = picker;
  return new Promise(resolve => show({ ...data, resolve }));
};
