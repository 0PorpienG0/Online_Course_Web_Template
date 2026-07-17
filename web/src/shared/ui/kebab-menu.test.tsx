// @vitest-environment jsdom
//
// KebabMenu — promoted from the tree-row kit board's v2 direction once it
// got its first real production consumer. Behavioral contract: closed by
// default, trigger toggles the menu open/closed, MenuItemButton exposes its
// label + role + destructive styling, and — the load-bearing new behavior —
// the trigger's click never propagates to an ancestor, since KebabMenu is
// designed to be nested inside other clickable regions (e.g. a whole-row
// collapse trigger).

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { KebabMenu, MenuItemButton } from "./kebab-menu";

const LABEL = 'ตัวเลือกเพิ่มเติมสำหรับบท "บทที่ 1: เริ่มต้น"';

describe("KebabMenu", () => {
  it("renders the trigger with the given label as its accessible name", () => {
    render(<KebabMenu label={LABEL}>{null}</KebabMenu>);
    expect(screen.getByLabelText(LABEL)).toBeInTheDocument();
  });

  it("is closed by default — no menu in the document", () => {
    render(
      <KebabMenu label={LABEL}>
        <MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>
      </KebabMenu>,
    );
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByLabelText(LABEL)).toHaveAttribute("aria-expanded", "false");
  });

  it("clicking the trigger opens the menu", () => {
    render(
      <KebabMenu label={LABEL}>
        <MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>
      </KebabMenu>,
    );
    fireEvent.click(screen.getByLabelText(LABEL));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByLabelText(LABEL)).toHaveAttribute("aria-expanded", "true");
  });

  it("clicking the trigger again closes the menu", () => {
    render(
      <KebabMenu label={LABEL}>
        <MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>
      </KebabMenu>,
    );
    const trigger = screen.getByLabelText(LABEL);
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("does not propagate the trigger's click to a parent element", () => {
    const onParentClick = vi.fn();
    render(
      <div onClick={onParentClick}>
        <KebabMenu label={LABEL}>
          <MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>
        </KebabMenu>
      </div>,
    );
    fireEvent.click(screen.getByLabelText(LABEL));
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("disables the trigger when disabled is passed", () => {
    render(
      <KebabMenu label={LABEL} disabled>
        <MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>
      </KebabMenu>,
    );
    expect(screen.getByLabelText(LABEL)).toBeDisabled();
  });

  it("clicking a menu item closes the menu", () => {
    render(
      <KebabMenu label={LABEL}>
        <MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>
      </KebabMenu>,
    );
    fireEvent.click(screen.getByLabelText(LABEL));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: "แก้ไขชื่อ" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("fires the clicked item's own onClick before the menu closes", () => {
    const onItemClick = vi.fn();
    render(
      <KebabMenu label={LABEL}>
        <MenuItemButton ariaLabel="แก้ไขชื่อ" onClick={onItemClick}>
          แก้ไขชื่อ
        </MenuItemButton>
      </KebabMenu>,
    );
    fireEvent.click(screen.getByLabelText(LABEL));
    fireEvent.click(screen.getByRole("menuitem", { name: "แก้ไขชื่อ" }));

    expect(onItemClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("does not propagate a menu item's click to an ancestor wrapping the whole KebabMenu", () => {
    const onParentClick = vi.fn();
    render(
      <div onClick={onParentClick}>
        <KebabMenu label={LABEL}>
          <MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>
        </KebabMenu>
      </div>,
    );
    fireEvent.click(screen.getByLabelText(LABEL));
    fireEvent.click(screen.getByRole("menuitem", { name: "แก้ไขชื่อ" }));
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("clicking outside the open menu closes it", () => {
    render(
      <div>
        <KebabMenu label={LABEL}>
          <MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>
        </KebabMenu>
        <button type="button">elsewhere</button>
      </div>,
    );
    fireEvent.click(screen.getByLabelText(LABEL));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByText("elsewhere"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByLabelText(LABEL)).toHaveAttribute("aria-expanded", "false");
  });

  it("clicking the trigger itself while open still just toggles closed once (no double-close/re-open from the outside listener)", () => {
    render(
      <KebabMenu label={LABEL}>
        <MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>
      </KebabMenu>,
    );
    const trigger = screen.getByLabelText(LABEL);
    fireEvent.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();

    fireEvent.mouseDown(trigger);
    fireEvent.click(trigger);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("clicking inside the panel on a menu item still closes it via the existing auto-close path", () => {
    render(
      <KebabMenu label={LABEL}>
        <MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>
      </KebabMenu>,
    );
    fireEvent.click(screen.getByLabelText(LABEL));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    const item = screen.getByRole("menuitem", { name: "แก้ไขชื่อ" });
    fireEvent.mouseDown(item);
    fireEvent.click(item);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

describe("MenuItemButton", () => {
  it("renders its label with role=menuitem", () => {
    render(<MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>);
    const item = screen.getByRole("menuitem", { name: "แก้ไขชื่อ" });
    expect(item).toBeInTheDocument();
    expect(item).toHaveTextContent("แก้ไขชื่อ");
  });

  it("applies destructive styling when destructive is passed", () => {
    render(
      <MenuItemButton ariaLabel="ลบ" destructive>
        ลบ
      </MenuItemButton>,
    );
    expect(screen.getByRole("menuitem", { name: "ลบ" }).className).toContain("text-destructive");
  });

  it("does not apply destructive styling by default", () => {
    render(<MenuItemButton ariaLabel="แก้ไขชื่อ">แก้ไขชื่อ</MenuItemButton>);
    expect(screen.getByRole("menuitem", { name: "แก้ไขชื่อ" }).className).not.toContain("text-destructive");
  });

  it("fires its onClick when clicked", () => {
    const onClick = vi.fn();
    render(
      <MenuItemButton ariaLabel="แก้ไขชื่อ" onClick={onClick}>
        แก้ไขชื่อ
      </MenuItemButton>,
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "แก้ไขชื่อ" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
