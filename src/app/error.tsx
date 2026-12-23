"use client";

import { useEffect } from "react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] p-4">
      <div className="bg-white rounded-3xl p-6 max-w-md w-full text-center space-y-4 border border-slate-100 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">
          Something went wrong
        </h2>
        <p className="text-sm text-slate-500">
          {error.message || "An unexpected error occurred."}
        </p>
        <button
          onClick={() => reset()}
          className="px-5 py-2.5 rounded-2xl bg-[#ff5a1f] hover:bg-[#e04810] text-white text-sm font-semibold cursor-pointer"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
