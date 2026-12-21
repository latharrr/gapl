import Link from "next/link";
import { Button } from "@/components/ui/Button";

/** The buy panel, shown on entry when the balance is empty and again if the server says so. */
export function OutOfCredits({ credits, uses, onDismiss }: { credits: number; uses: string; onDismiss: () => void }) {
  return (
    <div className="max-w-xl mx-auto w-full px-4 sm:px-6 pt-8 print:hidden">
      <div className="sheet rounded-[10px] overflow-hidden">
        <div className="p-5 sm:p-6">
          <h2 className="text-xl font-semibold tracking-[-0.015em]">You&apos;re out of credits</h2>
          <p className="mt-1 figure text-xs text-ink-muted">
            {credits} credit{credits === 1 ? "" : "s"} left
          </p>
          <p className="mt-2 text-[0.9375rem] text-ink-secondary">
            Each {uses}{" "}uses one credit. Packs start at ₹99 for 4 credits, paid once, and credits never expire.
            Your answers are kept, so you won&apos;t have to start over.
          </p>
          <div className="mt-5 flex flex-col sm:flex-row gap-2">
            <Link href="/dashboard/billing" className="sm:flex-1">
              <Button size="lg" className="w-full">Buy credits</Button>
            </Link>
            <Button variant="outline" size="lg" onClick={onDismiss}>
              Not now
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
