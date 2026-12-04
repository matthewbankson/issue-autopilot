import { describe, expect, it } from "vitest";
import { Cart } from "../src/cart.ts";

describe("Cart discount stacking", () => {
  it("counts a discount code only once when applied twice", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount(" save10 ");
    expect(cart.total()).toBeCloseTo(90);
  });

  it("still stacks a different code after a duplicate", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    cart.applyDiscount("save10");
    cart.applyDiscount("SAVE20");
    expect(cart.total()).toBeCloseTo(70);
  });

  it("rejects an invalid code after a valid one without changing the total", () => {
    const cart = new Cart();
    cart.addItem({ sku: "A", name: "Mug", price: 100, quantity: 1 });
    cart.applyDiscount("SAVE10");
    expect(() => cart.applyDiscount("BOGUS")).toThrow();
    expect(cart.total()).toBeCloseTo(90);
  });
});
