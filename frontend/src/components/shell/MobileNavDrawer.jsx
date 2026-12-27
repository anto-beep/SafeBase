import { useState } from "react";
import { List } from "@phosphor-icons/react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { NavGroups } from "./Sidebar";
import { BrandMark } from "./HeaderExtras";

// Phones and the SafeBase app: every category and item from the sidebar, in a slide-out menu.
export default function MobileNavDrawer() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button type="button" className="lg:hidden w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-md border border-border-subtle text-ink hover:bg-surface-hover" aria-label="Open menu" data-testid="mobile-nav-open">
          <List size={22} weight="bold" />
        </button>
      </SheetTrigger>
      <SheetContent side="left" className="w-[86vw] max-w-[340px] p-0 flex flex-col" data-testid="mobile-nav-drawer">
        <SheetHeader className="px-4 pt-4 pb-2 border-b border-border-subtle"><SheetTitle className="text-left"><span className="sr-only">SafeBase menu</span><BrandMark link={false} testid="drawer-brand" alwaysName /></SheetTitle></SheetHeader>
        <nav className="flex-1 overflow-y-auto p-3 space-y-2" aria-label="Main navigation">
          <NavGroups onNavigate={() => setOpen(false)} />
        </nav>
      </SheetContent>
    </Sheet>
  );
}
