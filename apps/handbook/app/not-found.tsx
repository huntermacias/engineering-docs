import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-[36rem] flex-col items-start px-6 py-24">
      <p className="font-mono text-xs text-subtle">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">This page does not exist</h1>
      <p className="mt-2 text-muted">It may have been moved or renamed. Search usually finds it.</p>
      <Link href="/docs/" className="mt-6 text-sm font-medium text-accent-text hover:underline">
        Go to the documentation
      </Link>
    </div>
  );
}
