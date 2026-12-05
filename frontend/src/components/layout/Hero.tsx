import { motion } from "motion/react";
import type { ReactNode } from "react";
export type Art =
  | "home"
  | "funds"
  | "intelligence"
  | "compare"
  | "market"
  | "research";
export function Hero({
  title,
  description,
  art,
  eyebrow,
  children,
  home = false,
}: {
  title: ReactNode;
  description: string;
  art: Art;
  eyebrow?: string;
  children?: ReactNode;
  home?: boolean;
}) {
  return (
    <section className={"hero " + (home ? "hero-home" : "hero-compact")}>
      <div className="hero-inner wrap">
        <motion.div
          className="hero-copy"
          initial={{ opacity: 0, y: 7 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1>{title}</h1>
          <p>{description}</p>
          {children}
        </motion.div>
        <div className={"hero-visual art-" + art}>
          {home ? (
            <img src="/images/home.webp" alt="" fetchPriority="high" />
          ) : (
            <div className="tile" aria-hidden="true" />
          )}
        </div>
      </div>
    </section>
  );
}
