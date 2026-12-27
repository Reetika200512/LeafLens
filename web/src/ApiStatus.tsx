import { useEffect, useState } from "react";
import { useText } from "./lang";
import {appRequest,hosted} from "./service";

export type Status = "checking" | "online" | "offline" | "unready";

export type Availability = { field: boolean; studio: boolean };
export function ApiStatus({ onStatus, onModels }: {
  onStatus: (status: Status) => void; onModels: (available: Availability) => void;
}) {
  const [status, setStatus] = useState<Status>("checking");
  const t=useText();
  useEffect(() => onStatus(status), [status, onStatus]);

  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      try {
        const response = await appRequest("/health", {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
          cache: "no-store",
        });
        const body = await response.json();
        if (controller.signal.aborted) return;
        onModels({ field: !!body.field, studio: !!body.studio });
        setStatus(response.ok && body.status === "ok" ? (body.model_ready ? "online" : "unready") : "offline");
      } catch {
        if (!controller.signal.aborted) setStatus("offline");
      }
    }
    void check();
    const timer = hosted?undefined:window.setInterval(check, 30000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [onModels]);

  return (
    <span className="api" data-status={status} role="status">
      {t({checking: "Checking|जाँच|తనిఖీ", online: "Model ready|मॉडल तैयार|మోడల్ సిద్ధం", offline: "API offline|API बंद|API ఆఫ్‌లైన్", unready: "Model not ready|मॉडल उपलब्ध नहीं|మోడల్ అందుబాటులో లేదు"}[status])}
    </span>
  );
}
