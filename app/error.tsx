"use client";

import { ErrorScreen } from "@/components/ErrorScreen";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorScreen
      title="Something broke"
      body="The page hit an error. Your game is saved on the server, so trying again usually gets you back in."
      retry={reset}
    />
  );
}
