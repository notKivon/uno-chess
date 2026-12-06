import type { Metadata } from "next";
import { ErrorScreen } from "@/components/ErrorScreen";

export const metadata: Metadata = { title: "Page not found · Uno Chess" };

export default function NotFound() {
  return (
    <ErrorScreen
      title="This page got skipped"
      body="There's nothing at this link. Check it with whoever sent it, or start a new game."
    />
  );
}
