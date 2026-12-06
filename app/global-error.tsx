"use client";

// Last-resort fallback if the root layout itself fails. Keeps to inline styles on purpose.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeContent: "center", gap: 16, textAlign: "center",
        background: "#25304a", color: "#f4efe4", fontFamily: "system-ui, sans-serif", padding: 16 }}>
        <h1 style={{ margin: 0 }}>Something broke</h1>
        <p style={{ margin: 0, color: "#c9cfdc" }}>Uno Chess hit an error while loading.</p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
          <button onClick={reset} style={{ padding: "12px 20px", borderRadius: 10, border: 0, fontWeight: 600, cursor: "pointer" }}>Try again</button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full reload is the point here */}
          <a href="/" style={{ padding: "12px 20px", color: "#f4efe4" }}>Back to start</a>
        </div>
      </body>
    </html>
  );
}
