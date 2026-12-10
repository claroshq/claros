/**
 * Home: the overview in home/HomeOverview.tsx - what needs you (approvals,
 * failures, compile errors, ingestion and deliverability signals), the
 * week's numbers, recent activity, active flows, lifecycle movement, the
 * knowledge base and the MCP setup card.
 *
 * An install that is not set up yet goes to Getting started (/setup)
 * instead, unless the user chose "Skip for now" there; then a banner at the
 * top links back to it until every required step is done.
 */
import { Navigate, useNavigate } from "react-router-dom";
import { PageHeader } from "../components/page-header.js";
import { Button } from "../components/ui/button.js";
import { Skeleton } from "../components/ui/skeleton.js";
import { useFlows } from "../flows.js";
import { useSetupProgress } from "../setup-progress.js";
import { readSetupDismissed } from "../setup-dismissed.js";
import { HomeOverview } from "./home/HomeOverview.js";

/**
 * Setup banner - shown at the top of the overview while a required step of
 * Getting started is not done.
 */
function SetupBanner({
  doneCount,
  totalCount,
  onShowSetup,
}: {
  doneCount: number;
  totalCount: number;
  onShowSetup: () => void;
}) {
  const pct = Math.round((doneCount / totalCount) * 100);
  return (
    <div className="mb-6 flex flex-col gap-4 rounded-lg border border-border bg-card shadow-card p-5 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-lead font-medium text-foreground">Finish getting started</p>
        <p className="mt-0.5 text-small text-muted-foreground">
          {doneCount} of {totalCount} steps done. The rest gets your first
          welcome email out.
        </p>
        <div
          role="progressbar"
          aria-valuenow={doneCount}
          aria-valuemin={0}
          aria-valuemax={totalCount}
          aria-label="Setup progress"
          className="mt-3 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-sunken"
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-(--dur-med)"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <Button className="shrink-0" onClick={onShowSetup}>
        Continue
      </Button>
    </div>
  );
}

export default function HomePage() {
  const navigate = useNavigate();
  const { progress } = useSetupProgress();
  const flows = useFlows();

  if (!progress || flows.isLoading) {
    return (
      <div className="mx-auto max-w-[90rem]">
        <PageHeader title="Home" />
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </div>
      </div>
    );
  }

  if (!progress.complete && !readSetupDismissed()) return <Navigate to="/setup" replace />;

  return (
    <HomeOverview
      flows={flows.data?.flows ?? []}
      setupBanner={
        progress.complete ? undefined : (
          <SetupBanner
            doneCount={progress.doneCount}
            totalCount={progress.totalCount}
            onShowSetup={() => navigate("/setup")}
          />
        )
      }
    />
  );
}
