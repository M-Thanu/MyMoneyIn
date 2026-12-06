import { Hourglass } from "lucide-react";
import { useBackendStarting } from "../../hooks/startup";

export function StartingNotice() {
  if (!useBackendStarting()) return null;
  return (
    <div className="wrap">
      <div role="status" className="notice">
        <Hourglass size={19} />
        <span>
          The MyMoneyIn ML service is starting after a period of inactivity.
          This can take up to a minute, and the page will update automatically.
        </span>
      </div>
    </div>
  );
}
