"use client";

import { useEffect, useState } from "react";

let pending: Promise<boolean> | null = null;

/** False until the server confirms email can be sent, so "Email me this" never promises a dead send. */
export function useEmailReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    pending ??= fetch("/api/email/status")
      .then((r) => r.json())
      .then((d) => d.ready === true)
      .catch(() => false);
    let alive = true;
    pending.then((r) => alive && setReady(r));
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}
