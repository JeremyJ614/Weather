import { PageWait } from "@/components/ui/Wait";

export default function Loading() {
  return (
    <PageWait
      className="mx-auto grid max-w-2xl gap-4 pb-28"
      parts={["text", "list"]}
    />
  );
}
