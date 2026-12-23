"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-[#f4f6f9] p-4">
        <div className="bg-white rounded-3xl p-6 max-w-md w-full text-center space-y-4 border border-slate-100 shadow-xs">
          <h2 className="text-lg font-bold text-slate-900">
            Application Error
          </h2>
          <p className="text-sm text-slate-500">
            {error.message || "A critical error occurred."}
          </p>
          <button
            onClick={() => reset()}
            className="px-5 py-2.5 rounded-2xl bg-[#ff5a1f] text-white text-sm font-semibold cursor-pointer"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
