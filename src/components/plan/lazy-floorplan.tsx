"use client";

import dynamic from "next/dynamic";

/** The canvas needs a window, so it never renders on the server. */
export const LazyFloorplan = dynamic(() => import("./floorplan"), { ssr: false, loading: () => <p role="status" className="sr-only">Loading the plan</p> });
