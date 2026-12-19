import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Check } from "lucide-react";
import { toast } from "sonner";

import { Logo, Pill } from "@/components/common";
import { useDesign } from "@/components/design";
import { HallPreview } from "@/components/floor-plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DESIGNS } from "@/lib/designs";

export const Route = createFileRoute("/designs")({
  head: () => ({
    meta: [
      { title: "Choose a design — Mandap" },
      { name: "description", content: "Four visual designs for the Mandap wedding seating planner, shown side by side." },
      { property: "og:title", content: "Choose a design — Mandap" },
      { property: "og:description", content: "Four visual designs for the Mandap wedding seating planner, shown side by side." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Designs,
});

function Designs() {
  const { design, setDesign } = useDesign();
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 pb-28">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/">
          <ArrowLeft /> Back to the app
        </Link>
      </Button>
      <h1 className="heading mt-4 text-4xl sm:text-5xl">Four designs, one app</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        Every page exists in all four designs. Pick one here, then walk through the app — you can switch at any time with the Design button in the bottom-left corner.
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {DESIGNS.map((d) => (
          <section
            key={d.id}
            data-design={d.id}
            aria-label={`${d.name} design`}
            className="overflow-hidden rounded-2xl border"
            style={{ background: "var(--page-bg)" }}
          >
            <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
              <Logo />
              <Pill tone="primary">Organiser</Pill>
            </div>
            <div className="grid gap-4 p-5">
              <div>
                <p className="eyebrow">{d.tagline}</p>
                <h2 className="heading mt-1 text-4xl">{d.name}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{d.description}</p>
                <p className="mt-1 text-xs text-muted-foreground">Fonts: {d.fonts}</p>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="surface p-3">
                  <p className="eyebrow">Families</p>
                  <p className="heading mt-1 text-2xl">16 / 20</p>
                </div>
                <div className="surface p-3">
                  <p className="eyebrow">Elders</p>
                  <p className="heading mt-1 text-2xl">11</p>
                </div>
                <div className="surface p-3">
                  <p className="eyebrow">Seats</p>
                  <p className="heading mt-1 text-2xl">89 / 400</p>
                </div>
              </div>
              <div className="surface overflow-hidden p-2">
                <HallPreview className="aspect-[5/4] w-full" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone="success">Coming</Pill>
                <Pill tone="warning">Draft v2</Pill>
                <Pill tone="highlight">Family head</Pill>
                <Pill tone="danger">Keep apart</Pill>
              </div>
              <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                <Input aria-label={`Sample field in the ${d.name} design`} placeholder="Family name" readOnly />
                <Button variant="outline" tabIndex={-1}>
                  Add family
                </Button>
              </div>
              <Button
                size="lg"
                onClick={() => {
                  setDesign(d.id);
                  toast.success(`${d.name} design applied`);
                }}
              >
                {design === d.id ? (
                  <>
                    <Check /> Using {d.name}
                  </>
                ) : (
                  `Use ${d.name}`
                )}
              </Button>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
