import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * 12-30 (owner): on screen there is a Note, a PRD and a Release. These words never show; code
 * names, addresses and API keys keep them.
 */
const RETIRED =
  /\b(opportunit(y|ies)|themes?|candidates?|drafts?|drafted|drafting|pieces?(?! of work)|locks?|locked)\b/i;
/** The old name of the Approved stage; "to build" itself is an ordinary word. */
const OLD_STAGE = /\bTo [Bb]uild\b/;

const root = join(__dirname, "..");
const wordFiles = readdirSync(root, { recursive: true })
  .map(String)
  .filter(f => /copy\.ts$/i.test(f) && !f.includes("__tests__"));

/** Every string in a file, less property names and the literal keys it is compared with. */
const strings = (file: string): string[] => {
  const src = ts.createSourceFile(file, readFileSync(join(root, file), "utf8"), 99, true);
  const out: string[] = [];
  const walk = (n: ts.Node) => {
    const p = n.parent;
    const key =
      p &&
      ((ts.isPropertyAssignment(p) && p.name === n) ||
        ts.isCaseClause(p) ||
        ts.isLiteralTypeNode(p) ||
        ts.isImportDeclaration(p) ||
        ts.isElementAccessExpression(p) ||
        (ts.isBinaryExpression(p) && /===|!==/.test(p.operatorToken.getText())));
    if (
      !key &&
      (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n))
    )
      out.push(n.text);
    ts.forEachChild(n, walk);
  };
  walk(src);
  return out;
};

describe("the Hub's words (12-30)", () => {
  it("reads the word files", () => expect(wordFiles.length).toBeGreaterThan(5));

  it.each(wordFiles)("%s shows no retired word", file => {
    expect(strings(file).filter(s => RETIRED.test(s) || OLD_STAGE.test(s))).toEqual([]);
  });
});
