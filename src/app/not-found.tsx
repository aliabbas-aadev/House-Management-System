import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] p-4">
      <div className="bg-white rounded-3xl p-6 max-w-md w-full text-center space-y-4 border border-slate-100 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">Page Not Found</h2>
        <p className="text-sm text-slate-500">
          The page you are looking for does not exist.
        </p>
        <Link
          href="/"
          className="inline-block px-5 py-2.5 rounded-2xl bg-[#ff5a1f] hover:bg-[#e04810] text-white text-sm font-semibold"
        >
          Back to HousePay
        </Link>
      </div>
    </div>
  );
}
