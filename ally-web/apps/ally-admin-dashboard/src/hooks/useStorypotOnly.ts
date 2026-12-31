import { useGetUserQuery } from "@api";
import { ADMIN_PORTAL_LOGIN_ROLES, UserRole } from "@constants";

/**
 * Someone whose only way into this app is an Ally Storypot team: they hold the Storypot role and
 * no other role that signs in here. They belong on `/storypot` and nowhere else. `ready` is false
 * until their roles are known, so nobody is moved on a guess.
 */
export function useStorypotOnly(skip = false): { ready: boolean; storypotOnly: boolean } {
  const { data: user, isLoading } = useGetUserQuery(undefined, { skip });
  const roles = (user?.roles ?? []) as string[];
  // An answer, or a failure to get one: either way the wait is over. With no answer nobody is
  // treated as Storypot-only, so a failed request never moves an admin off their page.
  const ready = !skip && !isLoading;
  if (!ready || !user) return { ready, storypotOnly: false };
  const holdsStorypot = roles.includes(UserRole.STORYPOT_MEMBER);
  const holdsAnotherWayIn = (ADMIN_PORTAL_LOGIN_ROLES as string[]).some(
    role => role !== UserRole.STORYPOT_MEMBER && roles.includes(role),
  );
  return { ready, storypotOnly: holdsStorypot && !holdsAnotherWayIn };
}
