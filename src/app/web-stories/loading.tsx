import { PageWait } from "@/components/ui/Wait";

export default function Loading() {
  return <PageWait className="grid gap-4 pb-10" parts={["tiles", "tiles"]} />;
}
