import type { RoleplayLabBuildSummary, RoleplayLabRoleplay } from "@api";

/** Lower case, accents and extra spaces gone, so "Meenākshi  " finds "meenakshi". */
const fold = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Every word of the search is somewhere in the fields, in any order. An empty search matches. */
export const matchesSearch = (search: string, fields: (string | null | undefined)[]): boolean => {
  const words = fold(search).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold(fields.filter(Boolean).join(" "));
  return words.every(word => haystack.includes(word));
};

/** A roleplay by its code, title, summary, brief or id. */
export const roleplayMatches = (roleplay: RoleplayLabRoleplay, search: string): boolean =>
  matchesSearch(search, [
    roleplay.code,
    roleplay.title,
    roleplay.summary,
    roleplay.brief,
    roleplay.id,
  ]);

/** A build by its title, code (its own or its roleplay's) or who started it. */
export const buildMatches = (build: RoleplayLabBuildSummary, search: string): boolean =>
  matchesSearch(search, [
    build.title,
    build.code,
    build.roleplay?.code,
    build.roleplay?.package,
    build.createdBy.split("@")[0],
  ]);
