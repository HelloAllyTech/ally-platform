import { useGoogleLogin } from "@react-oauth/google";

import { googleMark } from "../palettes";
import { Button } from "./Button";

export interface GoogleSignInButtonProps {
  /** Called with the access token once Google signs the person in. */
  onSuccess: (params: { accessToken: string }) => void;
  onError?: () => void;
  /** The label; pass a translated one. */
  text?: string;
  disabled?: boolean;
  /** `lg` is the taller button for the main sign-in card. */
  size?: "md" | "lg";
}

function GoogleMark() {
  return (
    <svg aria-hidden width="20" height="20" viewBox="0 0 48 48" fill="none">
      <path
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
        fill={googleMark.yellow}
      />
      <path
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
        fill={googleMark.red}
      />
      <path
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0124 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
        fill={googleMark.green}
      />
      <path
        d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 01-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
        fill={googleMark.blue}
      />
    </svg>
  );
}

/**
 * "Continue with Google": opens Google's sign-in popup and hands back an access token. Needs a
 * `GoogleOAuthProvider` above it, which both apps already have at their root.
 */
export function GoogleSignInButton({
  onSuccess,
  onError,
  text = "Continue with Google",
  disabled = false,
  size = "md",
}: GoogleSignInButtonProps) {
  const login = useGoogleLogin({
    onSuccess: tokenResponse => onSuccess({ accessToken: tokenResponse.access_token }),
    onError: () => onError?.(),
  });
  return (
    <Button
      variant="secondary"
      size={size}
      fullWidth
      disabled={disabled}
      icon={<GoogleMark />}
      onClick={() => {
        if (!disabled) login();
      }}
    >
      {text}
    </Button>
  );
}
