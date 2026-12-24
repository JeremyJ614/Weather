import { PageWait } from "@/components/ui/Wait";

export default function Loading() {
  return (
    <PageWait
      className="mx-auto max-w-3xl px-4 pt-4 pb-28"
      parts={["tabs", "plate", "list"]}
    />
  );
}
