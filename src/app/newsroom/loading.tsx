import { PageWait } from "@/components/ui/Wait";

export default function Loading() {
  return (
    <PageWait
      className="mx-auto max-w-2xl px-4 pt-4 pb-28 min-[1000px]:max-w-6xl"
      parts={["map", "tabs", "list"]}
    />
  );
}
