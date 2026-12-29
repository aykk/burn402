import type { Metadata } from "next";

/** The page is a client component, which cannot export metadata, so its title lives here. */
export const metadata: Metadata = {
  title: "Records",
  description: "Every payment, refusal and failure of the agent, signed and stored on Arweave.",
};

export default function RecordsLayout({ children }: LayoutProps<"/records">) {
  return children;
}
