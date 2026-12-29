import type { Metadata } from "next";

/** The page is a client component, which cannot export metadata, so its title lives here. */
export const metadata: Metadata = {
  title: "Overspend test",
  description: "A dishonest test seller tries five ways to make the agent spend more than its limits.",
};

export default function OverspendLayout({ children }: LayoutProps<"/audit">) {
  return children;
}
