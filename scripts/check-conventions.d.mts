export type Finding = {
  file: string;
  line: number;
  message: string;
  rule: string;
  doc: string;
};
export const KEY_POINTS: { maxItems: number; maxWords: number };
export function resolveBase(base?: string): string;
export function changedFiles(fromCommit?: string): string[];
export function emDashChanges(
  diff: string,
  options?: { isSource?: boolean },
): { added: number[]; removed: number[]; text: Record<number, string> };
export function stripComments(source: string): string;
export function frontmatter(text: string): string;
export function frontmatterList(yaml: string, key: string): string[];
export function frontmatterValue(yaml: string, key: string): string | null;
export function runChecks(files: string[]): Finding[];
