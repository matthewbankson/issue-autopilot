import { describe, expect, it } from "vitest";
import { Cart } from "../src/cart.ts";
import { lookupDiscount } from "../src/discounts.ts";

describe("Cart", () => {
  it("computes the subtotal across items", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 12, quantity: 2 });
    cart.addItem({ sku: "B", name: "Tee", price: 20, quantity: 1 });
    expect(cart.subtotal()).toBeCloseTo(44);
  });

  it("merges quantities when the same sku is added twice", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 12, quantity: 1 });
    cart.addItem({ sku: "A", name: "Mug", price: 12, quantity: 2 });
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]?.quantity).toBe(3);
  });

  it("rejects non-positive quantities", () => {
    const cart = new Cart();
    expect(() => cart.addItem({ sku: "A", name: "Mug", price: 12, quantity: 0 })).toThrow();
  });

  it("removes items by sku", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 12, quantity: 1 });
    cart.removeItem("A");
    expect(cart.items).toHaveLength(0);
  });

  it("applies a valid discount code to the total", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 50, quantity: 2 });
    cart.applyDiscount("SAVE10");
    expect(cart.total()).toBeCloseTo(90);
  });

  it("counts a discount code only once when applied repeatedly", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount("SAVE10");
    cart.applyDiscount(" save10 ");
    expect(cart.total()).toBeCloseTo(90);
  });

  it("rejects an invalid discount code", () => {
    const cart = new Cart();
    expect(() => cart.applyDiscount("BOGUS")).toThrow("invalid discount code");
  });
});

describe("lookupDiscount", () => {
  it("is case-insensitive and ignores surrounding whitespace", () => {
    expect(lookupDiscount(" save20 ")).toBe(20);
  });

  it("returns undefined for unknown codes", () => {
    expect(lookupDiscount("NOPE")).toBeUndefined();
  });
});
