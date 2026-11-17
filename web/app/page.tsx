"use client";
import { Provider } from "@/lib/store";
import { Shell } from "@/components/Shell";

export default function Page() {
  return (
    <Provider>
      <Shell />
    </Provider>
  );
}
