import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { makeT } from "./i18n";
import { bn } from "./i18n-bn";

// The platform console (admin host) is for Clutch Kitchen staff and is English only.
const ENGLISH_ONLY = join("src", "app", "platform");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return p === ENGLISH_ONLY ? [] : sources(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.ts$|i18n-bn/.test(e.name) ? [p] : [];
  });
}

// Every string literal that can reach t(...) or titled(...), including both sides of a ternary.
function usedKeys() {
  const keys = new Set<string>();
  const collect = (n: ts.Node) => {
    if (ts.isStringLiteralLike(n)) keys.add(n.text);
    else if (ts.isConditionalExpression(n)) {
      collect(n.whenTrue);
      collect(n.whenFalse);
    } else if (ts.isParenthesizedExpression(n)) collect(n.expression);
  };
  for (const file of sources("src")) {
    const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ["t", "titled"].includes(n.expression.text) && n.arguments[0]) {
        collect(n.arguments[0]);
      }
      // Labels kept in constant tables are translated later through t(x.label).
      if (ts.isPropertyAssignment(n) && ["label", "nextLabel"].includes(n.name.getText()) && ts.isStringLiteralLike(n.initializer)) {
        if (!file.endsWith("i18n.ts")) keys.add(n.initializer.text);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return [...keys];
}

// Values that only reach t() through variables (enum labels, audit areas, periods).
const DYNAMIC = [
  "Owner", "Manager", "Cashier", "Cash", "Card", "Mobile", "Other", "Dine In", "Takeaway", "Delivery",
  "Rent", "Utilities", "Wages", "Supplies", "Misc", "Purchase", "Sale", "Adjustment", "Waste", "Void Return",
  "Order", "Menu Item", "Category", "Inventory Item", "Supplier", "Expense", "User", "Setting",
  "Today", "Yesterday", "This week", "This month", "Last 30 days", "Hour", "Date",
];

const placeholders = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();

describe("Bangla dictionary", () => {
  it("has a translation for every UI string", () => {
    const keys = usedKeys();
    expect(keys.length).toBeGreaterThan(400);
    expect([...keys, ...DYNAMIC].filter((k) => !Object.hasOwn(bn, k))).toEqual([]);
  });

  it("keeps the same placeholders as the English text", () => {
    const broken = Object.entries(bn).filter(([en, text]) => placeholders(en).join() !== placeholders(text).join());
    expect(broken).toEqual([]);
  });
});

describe("makeT", () => {
  it("translates and fills placeholders", () => {
    expect(makeT("bn")("Order #{n}", { n: 7 })).toBe("অর্ডার #7");
    expect(makeT("en")("Order #{n}", { n: 7 })).toBe("Order #7");
  });

  it("falls back to English, including for built-in object property names", () => {
    expect(makeT("bn")("Not in the dictionary")).toBe("Not in the dictionary");
    expect(makeT("bn")("constructor")).toBe("constructor");
  });
});
