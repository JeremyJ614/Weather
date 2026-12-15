import { SswxNetwork } from "@/components/SswxNetwork";
import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Mail } from "lucide-react";
import { PageHero } from "@/components/ui/PageHero";
import { getContactForms } from "@/lib/help/forms";
import { ContactView } from "./ContactView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/contact",
    "Contact Us",
    "Questions, ideas or a problem with your account. We read every message and reply by email.",
  );

/** The owner's Contact Us forms (admin → Contact forms); messages land in admin → Contact inbox. */
export const revalidate = 3600;

export default async function Contact() {
  const forms = await getContactForms();
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Mail aria-hidden />}
        eyebrow={["Help"]}
        title="Contact Us"
        subtitle="Questions, ideas or a problem with your account. We read every message and reply by email."
      />
      <ContactView tabs={forms.tabs.filter((t) => t.on)} />
      <SswxNetwork />
    </main>
  );
}
