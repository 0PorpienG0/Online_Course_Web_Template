// @vitest-environment jsdom
//
// Tabs — the shared tablist primitive behind the admin course-editor's
// Content / Details / Students / Danger tabs (and any future tabbed admin
// surface). Behavioral coverage per the ARIA tabs pattern: roles, roving
// tabindex, keyboard nav (automatic activation), controlled vs uncontrolled
// value, and the "content stays mounted" contract that protects per-tab form
// state. Class-name assertions are limited to the two places a DESIGN.md
// rule literally IS the class (the focus-ring idiom, and the Thai
// leading-normal/min-h-11 rule) — everything else is asserted by behavior.

import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Tabs, TabsList, TabsTrigger, TabsContent } from "./tabs";

afterEach(() => {
  cleanup();
});

function BasicTabs(props: Partial<React.ComponentProps<typeof Tabs>> = {}) {
  return (
    <Tabs defaultValue="content" {...props}>
      <TabsList>
        <TabsTrigger value="content">Content</TabsTrigger>
        <TabsTrigger value="details">Details</TabsTrigger>
        <TabsTrigger value="danger" disabled>
          Danger
        </TabsTrigger>
      </TabsList>
      <TabsContent value="content">Content panel</TabsContent>
      <TabsContent value="details">Details panel</TabsContent>
      <TabsContent value="danger">Danger panel</TabsContent>
    </Tabs>
  );
}

describe("Tabs — structure and roles", () => {
  it("renders a tablist with one tab per trigger and one tabpanel per content", () => {
    render(<BasicTabs />);

    expect(screen.getByRole("tablist")).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    // getByRole excludes the hidden panel by default; only the active one is
    // findable this way — that's expected and covered explicitly below.
    expect(screen.getByRole("tabpanel")).toBeInTheDocument();
  });

  it("wires aria-controls / aria-labelledby / id between each trigger and its panel", () => {
    render(<BasicTabs />);

    const trigger = screen.getByRole("tab", { name: "Content" });
    const panel = screen.getByText("Content panel");

    expect(trigger.getAttribute("aria-controls")).toBe(panel.id);
    expect(panel.getAttribute("aria-labelledby")).toBe(trigger.id);
  });

  it("gives the tablist an aria-orientation matching the prop", () => {
    render(<BasicTabs />);
    expect(screen.getByRole("tablist")).toHaveAttribute("aria-orientation", "horizontal");
  });
});

describe("Tabs — uncontrolled (defaultValue)", () => {
  it("activates defaultValue's tab and panel on first render", () => {
    render(<BasicTabs defaultValue="details" />);

    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Details panel")).not.toHaveAttribute("hidden");
  });

  it("switches the active tab and panel on click", async () => {
    const user = userEvent.setup();
    render(<BasicTabs />);

    await user.click(screen.getByRole("tab", { name: "Details" }));

    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Content" })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByText("Details panel")).not.toHaveAttribute("hidden");
    expect(screen.getByText("Content panel")).toHaveAttribute("hidden");
  });

  it("keeps inactive panels mounted in the DOM (hidden, not removed) — protects per-tab form state", async () => {
    const user = userEvent.setup();
    render(<BasicTabs />);

    await user.click(screen.getByRole("tab", { name: "Details" }));

    // Both panels' text is still queryable — proof neither was unmounted.
    expect(screen.getByText("Content panel")).toBeInTheDocument();
    expect(screen.getByText("Details panel")).toBeInTheDocument();
  });

  it("does not select a disabled tab on click", async () => {
    const user = userEvent.setup();
    render(<BasicTabs />);

    await user.click(screen.getByRole("tab", { name: "Danger" }));

    expect(screen.getByRole("tab", { name: "Content" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("Tabs — controlled (value)", () => {
  it("reflects the controlled value instead of internal state", () => {
    render(
      <Tabs value="details">
        <TabsList>
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
        </TabsList>
        <TabsContent value="content">Content panel</TabsContent>
        <TabsContent value="details">Details panel</TabsContent>
      </Tabs>,
    );

    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
  });

  it("does not change the active tab on click when the parent doesn't update `value`, but still reports onValueChange", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Tabs value="content" onValueChange={onValueChange}>
        <TabsList>
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
        </TabsList>
        <TabsContent value="content">Content panel</TabsContent>
        <TabsContent value="details">Details panel</TabsContent>
      </Tabs>,
    );

    await user.click(screen.getByRole("tab", { name: "Details" }));

    expect(onValueChange).toHaveBeenCalledWith("details");
    // Still "content" — the component is controlled and the parent (this
    // test) chose not to re-render with the new value.
    expect(screen.getByRole("tab", { name: "Content" })).toHaveAttribute("aria-selected", "true");
  });

  it("fires onValueChange in uncontrolled mode too", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<BasicTabs onValueChange={onValueChange} />);

    await user.click(screen.getByRole("tab", { name: "Details" }));

    expect(onValueChange).toHaveBeenCalledWith("details");
  });
});

describe("Tabs — roving tabindex", () => {
  it("only the active tab is in the tab order; inactive tabs are tabIndex=-1", () => {
    render(<BasicTabs />);

    expect(screen.getByRole("tab", { name: "Content" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("tabindex", "-1");
  });

  it("moves the roving tabindex when the active tab changes", async () => {
    const user = userEvent.setup();
    render(<BasicTabs />);

    await user.click(screen.getByRole("tab", { name: "Details" }));

    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: "Content" })).toHaveAttribute("tabindex", "-1");
  });
});

describe("Tabs — keyboard navigation (horizontal, automatic activation)", () => {
  it("ArrowRight moves focus to the next tab and activates it", async () => {
    const user = userEvent.setup();
    render(<BasicTabs />);

    screen.getByRole("tab", { name: "Content" }).focus();
    await user.keyboard("{ArrowRight}");

    expect(screen.getByRole("tab", { name: "Details" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
  });

  it("ArrowRight skips the disabled tab and wraps back to the first", async () => {
    const user = userEvent.setup();
    render(<BasicTabs />);

    screen.getByRole("tab", { name: "Details" }).focus();
    await user.keyboard("{ArrowRight}");

    expect(screen.getByRole("tab", { name: "Content" })).toHaveFocus();
  });

  it("ArrowLeft moves focus to the previous tab, wrapping to the last enabled tab", async () => {
    const user = userEvent.setup();
    render(<BasicTabs />);

    screen.getByRole("tab", { name: "Content" }).focus();
    await user.keyboard("{ArrowLeft}");

    // Danger is disabled, so wrapping backward from Content lands on Details.
    expect(screen.getByRole("tab", { name: "Details" })).toHaveFocus();
  });

  it("Home jumps to the first tab and End jumps to the last enabled tab", async () => {
    const user = userEvent.setup();
    render(<BasicTabs />);

    screen.getByRole("tab", { name: "Content" }).focus();
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Details" })).toHaveFocus();

    await user.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "Content" })).toHaveFocus();
  });
});

describe("Tabs — vertical orientation (smoke test)", () => {
  function VerticalTabs() {
    return (
      <Tabs defaultValue="a" orientation="vertical">
        <TabsList>
          <TabsTrigger value="a">A</TabsTrigger>
          <TabsTrigger value="b">B</TabsTrigger>
        </TabsList>
        <TabsContent value="a">Panel A</TabsContent>
        <TabsContent value="b">Panel B</TabsContent>
      </Tabs>
    );
  }

  it("sets aria-orientation=vertical and uses ArrowDown/ArrowUp instead of Left/Right", async () => {
    const user = userEvent.setup();
    render(<VerticalTabs />);

    expect(screen.getByRole("tablist")).toHaveAttribute("aria-orientation", "vertical");

    screen.getByRole("tab", { name: "A" }).focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("tab", { name: "B" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "B" })).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("tab", { name: "A" })).toHaveFocus();
  });

  it("ArrowRight/ArrowLeft are no-ops when vertical", async () => {
    const user = userEvent.setup();
    render(<VerticalTabs />);

    screen.getByRole("tab", { name: "A" }).focus();
    await user.keyboard("{ArrowRight}");

    expect(screen.getByRole("tab", { name: "A" })).toHaveFocus();
  });
});

describe("Tabs — className merging (every part accepts and merges className)", () => {
  it("merges a className onto Tabs, TabsList, TabsTrigger, and TabsContent without dropping the defaults", () => {
    const { container } = render(
      <Tabs defaultValue="a" className="tabs-root-mark">
        <TabsList className="tabs-list-mark">
          <TabsTrigger value="a" className="tabs-trigger-mark">
            A
          </TabsTrigger>
        </TabsList>
        <TabsContent value="a" className="tabs-content-mark">
          Panel A
        </TabsContent>
      </Tabs>,
    );

    const root = container.querySelector('[data-slot="tabs"]')!;
    const list = container.querySelector('[data-slot="tabs-list"]')!;
    const trigger = screen.getByRole("tab", { name: "A" });
    const content = container.querySelector('[data-slot="tabs-content"]')!;

    expect(root.className).toEqual(expect.stringContaining("tabs-root-mark"));
    expect(root.className).toEqual(expect.stringContaining("flex"));

    expect(list.className).toEqual(expect.stringContaining("tabs-list-mark"));
    expect(list.className).toEqual(expect.stringContaining("border-b"));

    expect(trigger.className).toEqual(expect.stringContaining("tabs-trigger-mark"));

    expect(content.className).toEqual(expect.stringContaining("tabs-content-mark"));
  });
});

describe("Tabs — DESIGN.md rules that literally are a class", () => {
  it("trigger uses the app's thin full-strength focus ring, not a translucent halo", () => {
    render(<BasicTabs />);
    const className = screen.getByRole("tab", { name: "Content" }).className;

    expect(className).toContain("focus-visible:ring-1");
    expect(className).toContain("focus-visible:ring-ring");
    expect(className).not.toContain("focus-visible:ring-3");
    expect(className).not.toContain("ring-ring/50");
  });

  it("never uses leading-none/leading-tight on trigger text — Thai vowel/tone marks clip", () => {
    render(<BasicTabs />);
    const className = screen.getByRole("tab", { name: "Content" }).className;

    expect(className).not.toContain("leading-none");
    expect(className).not.toContain("leading-tight");
    expect(className).toContain("leading-normal");
  });

  it("gives the trigger a min-h-11 touch target, not a fixed h-* that could shrink below it", () => {
    render(<BasicTabs />);
    expect(screen.getByRole("tab", { name: "Content" }).className).toContain("min-h-11");
  });
});

describe("Tabs — corner radius by orientation", () => {
  it("horizontal (underline) trigger has no rounded-* utility, so the square border-b-2 underline meets a square corner", () => {
    render(<BasicTabs />);
    const className = screen.getByRole("tab", { name: "Content" }).className;

    expect(className).not.toMatch(/\brounded-\S*/);
  });

  it("vertical (rail) trigger keeps rounded-md for its bg-ember-soft active fill", () => {
    function VerticalTabs() {
      return (
        <Tabs defaultValue="a" orientation="vertical">
          <TabsList>
            <TabsTrigger value="a">A</TabsTrigger>
            <TabsTrigger value="b">B</TabsTrigger>
          </TabsList>
          <TabsContent value="a">Panel A</TabsContent>
          <TabsContent value="b">Panel B</TabsContent>
        </Tabs>
      );
    }

    render(<VerticalTabs />);
    expect(screen.getByRole("tab", { name: "A" }).className).toContain("rounded-md");
  });
});

describe("Tabs — disabled tab", () => {
  it("marks a disabled tab with aria-disabled and excludes it from roving/arrow focus", () => {
    render(<BasicTabs />);
    const danger = screen.getByRole("tab", { name: "Danger" });

    expect(danger).toBeDisabled();
    expect(danger).toHaveAttribute("tabindex", "-1");
  });
});

describe("Tabs — errors when parts are used outside <Tabs>", () => {
  it("throws a clear error if TabsTrigger is rendered without a surrounding Tabs", () => {
    // Suppress React's console.error noise for the expected render throw.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<TabsTrigger value="x">x</TabsTrigger>)).toThrow(
      /must be rendered inside <Tabs>/,
    );
    spy.mockRestore();
  });
});
