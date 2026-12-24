import { PageWait } from "@/components/ui/Wait";

export default function Loading() {
  return (
    <PageWait
      className="mx-auto max-w-2xl px-4 pt-6 pb-24"
      parts={["text", "text"]}
    />
  );
}
