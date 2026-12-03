"use client";

import * as React from "react";
import { Calculator, X } from "lucide-react";

/** Safe recursive-descent arithmetic evaluator (no eval / Function). */
function evaluateSafeExpression(expr: string): number | null {
  const tokens = expr
    .replace(/\s+/g, "")
    .match(/(\d+\.?\d*|\.\d+|[+\-*/()^])/g);
  if (!tokens || tokens.join("") !== expr.replace(/\s+/g, "")) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpr(): number {
    let left = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek() === "*" || peek() === "/") {
      const op = consume();
      const right = parsePower();
      left = op === "*" ? left * right : left / right;
    }
    return left;
  }

  function parsePower(): number {
    let base = parseUnary();
    while (peek() === "^") {
      consume();
      const exp = parseUnary();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === "-") {
      consume();
      return -parseUnary();
    }
    if (peek() === "+") {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (peek() === "(") {
      consume();
      const val = parseExpr();
      if (peek() === ")") consume();
      return val;
    }
    const tok = consume();
    const num = Number(tok);
    if (Number.isNaN(num)) throw new Error("NaN");
    return num;
  }

  try {
    const res = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(res)) return null;
    return Math.round(res * 1e10) / 1e10;
  } catch {
    return null;
  }
}

export function ScientificCalculator({ onClose }: { onClose: () => void }) {
  const [display, setDisplay] = React.useState("0");
  const [radMode, setRadMode] = React.useState(false);

  const append = (ch: string) => {
    setDisplay((prev) => (prev === "0" || prev === "Error" ? ch : prev + ch));
  };

  const applyUnary = (fn: (x: number) => number) => {
    const val = evaluateSafeExpression(display);
    if (val === null) {
      setDisplay("Error");
      return;
    }
    const out = fn(val);
    setDisplay(Number.isFinite(out) ? String(Math.round(out * 1e10) / 1e10) : "Error");
  };

  const toRad = (x: number) => (radMode ? x : (x * Math.PI) / 180);

  const handleEquals = () => {
    const val = evaluateSafeExpression(display);
    setDisplay(val === null ? "Error" : String(val));
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 w-72 rounded-2xl border border-border bg-card p-3.5 shadow-2xl">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Calculator className="h-3.5 w-3.5 text-primary" />
          CBT Calculator
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRadMode((r) => !r)}
            className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground hover:text-foreground"
          >
            {radMode ? "RAD" : "DEG"}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calculator"
            className="rounded p-0.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mb-2.5 overflow-x-auto rounded-xl border border-border bg-muted/50 px-3 py-2 text-right font-mono text-base font-bold text-foreground">
        {display}
      </div>

      <div className="grid grid-cols-4 gap-1.5 text-xs font-semibold">
        {[
          { label: "sin", onClick: () => applyUnary((x) => Math.sin(toRad(x))) },
          { label: "cos", onClick: () => applyUnary((x) => Math.cos(toRad(x))) },
          { label: "tan", onClick: () => applyUnary((x) => Math.tan(toRad(x))) },
          { label: "√", onClick: () => applyUnary((x) => Math.sqrt(x)) },
          { label: "x²", onClick: () => applyUnary((x) => x * x) },
          { label: "π", onClick: () => append(String(Math.round(Math.PI * 1e8) / 1e8)) },
          { label: "(", onClick: () => append("(") },
          { label: ")", onClick: () => append(")") },
          { label: "C", onClick: () => setDisplay("0"), accent: true },
          { label: "⌫", onClick: () => setDisplay((p) => (p.length <= 1 ? "0" : p.slice(0, -1))) },
          { label: "^", onClick: () => append("^") },
          { label: "÷", onClick: () => append("/") },
          { label: "7", onClick: () => append("7") },
          { label: "8", onClick: () => append("8") },
          { label: "9", onClick: () => append("9") },
          { label: "×", onClick: () => append("*") },
          { label: "4", onClick: () => append("4") },
          { label: "5", onClick: () => append("5") },
          { label: "6", onClick: () => append("6") },
          { label: "−", onClick: () => append("-") },
          { label: "1", onClick: () => append("1") },
          { label: "2", onClick: () => append("2") },
          { label: "3", onClick: () => append("3") },
          { label: "+", onClick: () => append("+") },
          { label: "0", onClick: () => append("0") },
          { label: ".", onClick: () => append(".") },
          { label: "log", onClick: () => applyUnary((x) => Math.log10(x)) },
          { label: "=", onClick: handleEquals, primary: true },
        ].map((btn) => (
          <button
            key={btn.label}
            type="button"
            onClick={btn.onClick}
            className={
              btn.primary
                ? "rounded-lg bg-primary py-2 font-mono text-primary-foreground hover:opacity-90 cursor-pointer"
                : btn.accent
                  ? "rounded-lg bg-rose-500/15 py-2 font-mono text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 cursor-pointer"
                  : "rounded-lg border border-border bg-background py-2 font-mono text-foreground hover:bg-muted cursor-pointer"
            }
          >
            {btn.label}
          </button>
        ))}
      </div>
    </div>
  );
}
